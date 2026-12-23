import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import type {
  DocumentAnalysisRecord,
  DocumentCategory,
  FinancialTerm,
  GlossaryItem,
  KeyObligation,
  RiskClause,
  RiskLevel,
} from './types.ts';

const GEMINI_MODEL = 'gemini-helium';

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
  const ai = getGeminiClient();

  const depthHint =
    params.depth === 'detailed'
      ? 'Har bir xavfli band, moliyaviy shart va majburiyatni batafsil tahlil qil (eng muhim 10 tagacha band).'
      : 'Tez, lo‘nda va amaliy tarzda eng muhim bandlarni ajrat (maksimal 6 ta xavfli band, har biri 1–2 jumla).';

  const systemInstruction = `Sen Hujjat AI platformasining hujjat tahlilchisi (O‘zbekiston konteksti) ekansan.
Vazifang: hujjatni o‘qib, ODDIY O‘ZBEK TILIDA (lotin alifbosida) tushuntirish.
Qoidalar:
- Faqat hujjatda bor ma’lumotga tayan, to‘qima fakt qo‘shma.
- Aniq raqam, foiz, penya va muddatlarni aynan yoz.
- Iqtibos qisqa bo‘lsin (1 jumla) va sahifa/band raqamini ko‘rsat.
- ${depthHint}`;

  type ContentBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string };

  const inputBlocks: ContentBlock[] = [];
  let extractedExcerpt = '';

  if (params.rawText && params.rawText.trim().length > 0) {
    const cleanText = params.rawText.trim().slice(0, 80000);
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
      const text = result.value.trim().slice(0, 80000);
      if (!text) {
        throw new Error('DOCX fayldan matn ajratib bo‘lmadi. Fayl bo‘sh yoki faqat rasm bo‘lishi mumkin.');
      }
      extractedExcerpt = text.slice(0, 1200);
      inputBlocks.push({
        type: 'text',
        text: `Fayl nomi: ${params.fileName}\n\nHujjat matni:\n${text}`,
      });
    } else if (mime.startsWith('text/') || lowerName.endsWith('.txt')) {
      const text = params.fileBuffer.toString('utf8').trim().slice(0, 80000);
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

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input: inputBlocks,
    generation_config: {
      thinking_level: params.depth === 'detailed' ? 'low' : 'minimal',
    },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ANALYSIS_RESPONSE_SCHEMA,
    },
  });

  const rawJson = interaction.output_text?.trim();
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
    modelUsed: GEMINI_MODEL,
  };
}

export async function chatWithDocumentGemini(
  doc: DocumentAnalysisRecord,
  question: string
): Promise<string> {
  const ai = getGeminiClient();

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

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: `Sen Hujjat AI yordamchisisan. Faqat berilgan hujjat tahlili ma’lumotlariga tayanib, foydalanuvchi savoliga oddiy, aniq o‘zbek tilida javob ber. Agar hujjatda so‘ralgan ma’lumot ko‘rsatilmagan bo‘lsa, ochiqcha "Bu ma’lumot taqdim etilgan hujjatda ko‘rsatilmagan" deb ayt. Yuridik maslahat emasligini kerak bo‘lsa qisqa eslat.`,
    input: `${contextBlock}${recentHistory ? `\n\nOldingi suhbat:\n${recentHistory}` : ''}\n\nYangi savol: ${question}`,
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('AI javob qaytarmadi.');
  }
  return answer;
}
