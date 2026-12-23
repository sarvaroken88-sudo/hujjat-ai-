import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import { getDb } from './db.ts';
import type {
  DocumentAnalysisRecord,
  DocumentCategory,
  FinancialTerm,
  GlossaryItem,
  KeyObligation,
  RiskClause,
  RiskLevel,
} from './types.ts';

const ALLOWED_GEMINI_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
] as const;

function resolveActiveAi() {
  const cfg = getDb().settings.aiConfig;
  const geminiModel = ALLOWED_GEMINI_MODELS.includes(
    cfg.model as (typeof ALLOWED_GEMINI_MODELS)[number]
  )
    ? cfg.model
    : 'gemini-helium';
  const thinkingLevel =
    cfg.thinkingLevel === 'low' || cfg.thinkingLevel === 'medium'
      ? cfg.thinkingLevel
      : 'minimal';
  return {
    provider: cfg.provider,
    providerLabel: cfg.providerLabel || 'Google Gemini',
    model: cfg.provider === 'gemini' ? geminiModel : cfg.model || 'gpt-4o-mini',
    baseUrl: (cfg.baseUrl || '').replace(/\/+$/, ''),
    apiKeyEnvVar: (cfg.apiKeyEnvVar || 'CUSTOM_AI_API_KEY').trim(),
    thinkingLevel,
  };
}

async function callOpenAiCompatible(params: {
  baseUrl: string;
  apiKeyEnvVar: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  jsonMode?: boolean;
}): Promise<string> {
  const apiKey = process.env[params.apiKeyEnvVar];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      `Serverda "${params.apiKeyEnvVar}" muhit o‘zgaruvchisi topilmadi. Settings > Secrets bo‘limiga qo‘shing yoki Google Gemini’ga qayting.`
    );
  }
  if (!params.baseUrl || !/^https?:\/\//i.test(params.baseUrl)) {
    throw new Error('Boshqa AI uchun to‘g‘ri Base URL kiriting (masalan: https://api.openai.com/v1).');
  }
  const res = await fetch(`${params.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.userPrompt },
      ],
      ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(`Tashqi AI xatolik qaytardi (HTTP ${res.status}): ${bodyText.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Tashqi AI bo‘sh javob qaytardi.');
  return text;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error('GEMINI_API_KEY serverda sozlanmagan.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AnalysisOutput {
  title: string;
  category: DocumentCategory;
  summary: string;
  plainLanguageExplanation: string;
  riskLevel: RiskLevel;
  riskReason: string;
  riskyClauses: RiskClause[];
  obligations: KeyObligation[];
  financialTerms: FinancialTerm[];
  deadlines: string[];
  recommendations: string[];
  glossary: GlossaryItem[];
  sourceTextExcerpt: string;
  modelUsed: string;
}

const VALID_CATEGORIES: DocumentCategory[] = [
  'Shartnoma',
  'Bank / Kredit',
  'Soliq',
  'Mehnat / Ish',
  'Ijara',
  'Savdo / Xizmat',
  'Boshqa',
];

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Hujjatning qisqa va aniq nomi (o‘zbek tilida)' },
    category: {
      type: 'string',
      description:
        'Faqat quyidagilardan biri: Shartnoma, Bank / Kredit, Soliq, Mehnat / Ish, Ijara, Savdo / Xizmat, Boshqa',
    },
    summary: { type: 'string', description: '2-3 jumlalik umumiy xulosa (sodda o‘zbek tilida)' },
    plainLanguageExplanation: {
      type: 'string',
      description: 'Hujjatning ma’nosini yuridik atamalarsiz, oddiy o‘zbek tilida tushuntirish',
    },
    riskLevel: {
      type: 'string',
      description: 'Faqat low, medium yoki high',
    },
    riskReason: {
      type: 'string',
      description: 'Nima uchun bunday xavf darajasi berilgani haqida qisqa asos',
    },
    riskyClauses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', description: 'low, medium yoki high' },
          pageRef: { type: 'string', description: 'Masalan: 2-sahifa, 4.3-band' },
          quote: { type: 'string', description: 'Hujjatdan olingan aniq iqtibos' },
          explanation: { type: 'string', description: 'Bu band nima uchun xavfli' },
          suggestion: { type: 'string', description: 'Qanday o‘zgartirish yoki aniqlashtirish kerak' },
        },
        required: ['title', 'severity', 'pageRef', 'quote', 'explanation', 'suggestion'],
      },
    },
    obligations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          party: { type: 'string' },
          obligation: { type: 'string' },
          deadline: { type: 'string' },
        },
        required: ['party', 'obligation', 'deadline'],
      },
    },
    financialTerms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['label', 'value', 'note'],
      },
    },
    deadlines: {
      type: 'array',
      items: { type: 'string' },
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
    },
    glossary: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          meaning: { type: 'string' },
        },
        required: ['term', 'meaning'],
      },
    },
    sourceTextExcerpt: {
      type: 'string',
      description: 'Hujjat matnidan qisqa asosiy parcha (maksimal 1200 belgi)',
    },
  },
  required: [
    'title',
    'category',
    'summary',
    'plainLanguageExplanation',
    'riskLevel',
    'riskReason',
    'riskyClauses',
    'obligations',
    'financialTerms',
    'deadlines',
    'recommendations',
    'glossary',
    'sourceTextExcerpt',
  ],
};

function sanitizeRiskLevel(value: unknown): RiskLevel {
  const s = String(value || '').toLowerCase().trim();
  if (s === 'high' || s === 'yuqori') return 'high';
  if (s === 'medium' || s === "o'rta" || s === 'o‘rta') return 'medium';
  return 'low';
}

function sanitizeCategory(value: unknown): DocumentCategory {
  const s = String(value || '').trim();
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  if (s.toLowerCase().includes('kredit') || s.toLowerCase().includes('bank')) return 'Bank / Kredit';
  if (s.toLowerCase().includes('soliq')) return 'Soliq';
  if (s.toLowerCase().includes('mehnat') || s.toLowerCase().includes('ish')) return 'Mehnat / Ish';
  if (s.toLowerCase().includes('ijara')) return 'Ijara';
  if (s.toLowerCase().includes('savdo') || s.toLowerCase().includes('xizmat')) return 'Savdo / Xizmat';
  if (s.toLowerCase().includes('shartnoma')) return 'Shartnoma';
  return 'Boshqa';
}

export async function analyzeDocumentWithGemini(params: {
  fileBuffer?: Buffer;
  fileName: string;
  mimeType: string;
  rawText?: string;
  depth?: 'standard' | 'detailed';
}): Promise<AnalysisOutput> {
  const depthHint =
    params.depth === 'detailed'
      ? 'Har bir xavfli band, moliyaviy shart va majburiyatni batafsil tahlil qil (eng muhim 10 tagacha band).'
      : 'Juda tez va lo‘nda javob ber: maksimal 5 ta xavfli band, 4 ta majburiyat, 4 ta moliyaviy shart, 4 ta tavsiya va 4 ta atama. Har biri 1 qisqa jumla bo‘lsin.';

  const systemInstruction = `Sen Hujjat AI platformasining hujjat tahlilchisi (O‘zbekiston konteksti) ekansan.
Vazifang: hujjatni o‘qib, ODDIY O‘ZBEK TILIDA (lotin alifbosida) tushuntirish.
Qoidalar:
- Faqat hujjatda bor ma’lumotga tayan, to‘qima fakt qo‘shma.
- Aniq raqam, foiz, penya va muddatlarni aynan yoz.
- Iqtibos qisqa bo‘lsin (1 jumla) va sahifa/band raqamini ko‘rsat.
- ${depthHint}`;

  const textCharLimit = params.depth === 'detailed' ? 70000 : 35000;

  type ContentBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string };

  const inputBlocks: ContentBlock[] = [];
  let extractedExcerpt = '';

  if (params.rawText && params.rawText.trim().length > 0) {
    const cleanText = params.rawText.trim().slice(0, textCharLimit);
    extractedExcerpt = cleanText.slice(0, 1200);
    inputBlocks.push({
      type: 'text',
      text: `Fayl nomi: ${params.fileName}\n\nHujjat matni:\n${cleanText}`,
    });
  } else if (params.fileBuffer) {
    const lowerName = params.fileName.toLowerCase();
    const mime = params.mimeType || 'application/octet-stream';

    if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lowerName.endsWith('.docx')
    ) {
      const result = await mammoth.extractRawText({ buffer: params.fileBuffer });
      const text = result.value.trim().slice(0, textCharLimit);
      if (!text) {
        throw new Error('DOCX fayldan matn ajratib bo‘lmadi. Fayl bo‘sh yoki faqat rasm bo‘lishi mumkin.');
      }
      extractedExcerpt = text.slice(0, 1200);
      inputBlocks.push({
        type: 'text',
        text: `Fayl nomi: ${params.fileName}\n\nHujjat matni:\n${text}`,
      });
    } else if (mime.startsWith('text/') || lowerName.endsWith('.txt')) {
      const text = params.fileBuffer.toString('utf8').trim().slice(0, textCharLimit);
      if (!text) {
        throw new Error('Matn fayli bo‘sh.');
      }
      extractedExcerpt = text.slice(0, 1200);
      inputBlocks.push({
        type: 'text',
        text: `Fayl nomi: ${params.fileName}\n\nHujjat matni:\n${text}`,
      });
    } else if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      inputBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: params.fileBuffer.toString('base64'),
      });
      inputBlocks.push({
        type: 'text',
        text: `Fayl nomi: ${params.fileName}. Ushbu PDF hujjatni to‘liq o‘qib, JSON formatda o‘zbek tilida tahlil qil.`,
      });
    } else if (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lowerName)) {
      const resolvedMime = mime.startsWith('image/')
        ? mime
        : lowerName.endsWith('.png')
          ? 'image/png'
          : lowerName.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
      inputBlocks.push({
        type: 'image',
        mime_type: resolvedMime,
        data: params.fileBuffer.toString('base64'),
      });
      inputBlocks.push({
        type: 'text',
        text: `Fayl nomi: ${params.fileName}. Rasmdagi hujjat matnini o‘qib, JSON formatda o‘zbek tilida tahlil qil.`,
      });
    } else {
      throw new Error('Qo‘llab-quvvatlanmaydigan fayl formati. PDF, DOCX, JPG, PNG yoki TXT yuklang.');
    }
  } else {
    throw new Error('Tahlil qilish uchun fayl yoki matn yuboring.');
  }

  const activeAi = resolveActiveAi();
  let rawJson: string | undefined;

  if (activeAi.provider === 'openai_compatible') {
    const textOnly = inputBlocks
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n\n');
    const hasBinary = inputBlocks.some((b) => b.type !== 'text');
    if (hasBinary) {
      throw new Error(
        `Tanlangan tashqi AI (${activeAi.providerLabel}) hozircha faqat matn / DOCX / TXT bilan ishlaydi. PDF va rasm uchun Google Gemini’ni tanlang.`
      );
    }
    rawJson = await callOpenAiCompatible({
      baseUrl: activeAi.baseUrl,
      apiKeyEnvVar: activeAi.apiKeyEnvVar,
      model: activeAi.model,
      systemInstruction: `${systemInstruction}\nFaqat valid JSON obyekt qaytar (kalitlar: title, category, summary, plainLanguageExplanation, riskLevel, riskReason, riskyClauses, obligations, financialTerms, deadlines, recommendations, glossary, sourceTextExcerpt).`,
      userPrompt: textOnly,
      jsonMode: true,
    });
  } else {
    const ai = getGeminiClient();
    const resolvedThinking =
      params.depth === 'detailed'
        ? activeAi.thinkingLevel === 'medium'
          ? 'medium'
          : 'low'
        : activeAi.thinkingLevel;
    const interaction = await ai.interactions.create({
      model: activeAi.model,
      system_instruction: systemInstruction,
      input: inputBlocks,
      generation_config: {
        thinking_level: resolvedThinking,
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_RESPONSE_SCHEMA,
      },
    });
    rawJson = interaction.output_text?.trim();
  }

  if (!rawJson) {
    throw new Error('AI tahlil javobi bo‘sh qaytdi. Iltimos, qayta urinib ko‘ring.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  }

  const riskyClauses: RiskClause[] = Array.isArray(parsed.riskyClauses)
    ? parsed.riskyClauses.slice(0, 20).map((item) => {
        const c = (item ?? {}) as Record<string, unknown>;
        return {
          title: String(c.title || 'E’tibor talab qiluvchi band'),
          severity: sanitizeRiskLevel(c.severity),
          pageRef: String(c.pageRef || 'Ko‘rsatilmagan'),
          quote: String(c.quote || ''),
          explanation: String(c.explanation || ''),
          suggestion: String(c.suggestion || ''),
        };
      })
    : [];

  const obligations: KeyObligation[] = Array.isArray(parsed.obligations)
    ? parsed.obligations.slice(0, 20).map((item) => {
        const o = (item ?? {}) as Record<string, unknown>;
        return {
          party: String(o.party || 'Tomonlar'),
          obligation: String(o.obligation || ''),
          deadline: String(o.deadline || 'Ko‘rsatilmagan'),
        };
      })
    : [];

  const financialTerms: FinancialTerm[] = Array.isArray(parsed.financialTerms)
    ? parsed.financialTerms.slice(0, 20).map((item) => {
        const f = (item ?? {}) as Record<string, unknown>;
        return {
          label: String(f.label || 'Moliyaviy shart'),
          value: String(f.value || '—'),
          note: String(f.note || ''),
        };
      })
    : [];

  const glossary: GlossaryItem[] = Array.isArray(parsed.glossary)
    ? parsed.glossary.slice(0, 15).map((item) => {
        const g = (item ?? {}) as Record<string, unknown>;
        return {
          term: String(g.term || ''),
          meaning: String(g.meaning || ''),
        };
      })
    : [];

  return {
    title: String(parsed.title || params.fileName),
    category: sanitizeCategory(parsed.category),
    summary: String(parsed.summary || 'Tahlil yakunlandi.'),
    plainLanguageExplanation: String(parsed.plainLanguageExplanation || ''),
    riskLevel: sanitizeRiskLevel(parsed.riskLevel),
    riskReason: String(parsed.riskReason || ''),
    riskyClauses,
    obligations,
    financialTerms,
    deadlines: Array.isArray(parsed.deadlines) ? parsed.deadlines.map(String).slice(0, 15) : [],
    recommendations: Array.isArray(parsed.recommendations)
      ? parsed.recommendations.map(String).slice(0, 15)
      : [],
    glossary,
    sourceTextExcerpt: extractedExcerpt || String(parsed.sourceTextExcerpt || '').slice(0, 1200),
    modelUsed: `${activeAi.providerLabel} · ${activeAi.model}`,
  };
}

export async function chatWithDocumentGemini(
  doc: DocumentAnalysisRecord,
  question: string
): Promise<string> {
  const contextBlock = [
    `Hujjat nomi: ${doc.title} (${doc.fileName})`,
    `Turi: ${doc.category}`,
    `Xavf darajasi: ${doc.riskLevel} — ${doc.riskReason}`,
    `Umumiy xulosa: ${doc.summary}`,
    `Oddiy tilda tushuntirish: ${doc.plainLanguageExplanation}`,
    `Xavfli bandlar:\n${doc.riskyClauses
      .map((c, i) => `${i + 1}. [${c.severity}] ${c.title} (${c.pageRef}): "${c.quote}" — ${c.explanation}`)
      .join('\n')}`,
    `Moliyaviy shartlar:\n${doc.financialTerms.map((f) => `- ${f.label}: ${f.value} (${f.note})`).join('\n')}`,
    `Majburiyatlar:\n${doc.obligations.map((o) => `- ${o.party}: ${o.obligation} (${o.deadline})`).join('\n')}`,
    doc.sourceTextExcerpt ? `Matndan parcha:\n${doc.sourceTextExcerpt}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const recentHistory = doc.chatMessages
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Foydalanuvchi' : 'Hujjat AI'}: ${m.content}`)
    .join('\n');

  const activeAi = resolveActiveAi();
  const sysPrompt = `Sen Hujjat AI yordamchisisan. Faqat berilgan hujjat tahlili ma’lumotlariga tayanib, foydalanuvchi savoliga oddiy, aniq o‘zbek tilida javob ber. Agar hujjatda so‘ralgan ma’lumot ko‘rsatilmagan bo‘lsa, ochiqcha "Bu ma’lumot taqdim etilgan hujjatda ko‘rsatilmagan" deb ayt. Yuridik maslahat emasligini kerak bo‘lsa qisqa eslat.`;
  const userInput = `${contextBlock}${recentHistory ? `\n\nOldingi suhbat:\n${recentHistory}` : ''}\n\nYangi savol: ${question}`;

  if (activeAi.provider === 'openai_compatible') {
    return callOpenAiCompatible({
      baseUrl: activeAi.baseUrl,
      apiKeyEnvVar: activeAi.apiKeyEnvVar,
      model: activeAi.model,
      systemInstruction: sysPrompt,
      userPrompt: userInput,
    });
  }

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: activeAi.model,
    system_instruction: sysPrompt,
    input: userInput,
    generation_config: { thinking_level: activeAi.thinkingLevel },
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('AI javob qaytarmadi.');
  }
  return answer;
}
