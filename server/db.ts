import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditLogRecord,
  DbSchema,
  PlanCode,
  PlanRecord,
  PublicUser,
  UserRecord,
} from './types.ts';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);
const DATA_DIR = IS_SERVERLESS
  ? path.join('/tmp', 'hujjat-data')
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'hujjat-db.json');

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

export const DEFAULT_PLANS: PlanRecord[] = [
  {
    id: 'free',
    name: 'Bepul',
    audience: 'Sinab ko‘rish va shaxsiy hujjatlar uchun',
    priceMonthlyUzs: 0,
    monthlyLimit: 5,
    maxFileSizeMb: 5,
    chatEnabled: false,
    prioritySupport: false,
    highlighted: false,
    features: [
      'Oyiga 5 ta hujjat tahlili',
      'Maksimal fayl hajmi 5 MB',
      'Xavfli bandlar va oddiy izoh',
      'PDF / DOCX / JPG / PNG / TXT',
      'Zero-Retention maxfiylik',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'Faol mutaxassislar va tadbirkorlar uchun',
    priceMonthlyUzs: 49000,
    monthlyLimit: 50,
    maxFileSizeMb: 15,
    chatEnabled: true,
    prioritySupport: false,
    highlighted: true,
    features: [
      'Oyiga 50 ta hujjat tahlili',
      'Maksimal fayl hajmi 15 MB',
      'Hujjat bo‘yicha AI bilan suhbat',
      'Batafsil jarima va majburiyatlar jadvali',
      'Saqlangan tahlillar va chop etish',
    ],
  },
  {
    id: 'business',
    name: 'Max',
    audience: 'Kompaniyalar va yuridik bo‘limlar uchun',
    priceMonthlyUzs: 99000,
    monthlyLimit: 300,
    maxFileSizeMb: 25,
    chatEnabled: true,
    prioritySupport: true,
    highlighted: false,
    features: [
      'Oyiga 300 ta hujjat tahlili',
      'Maksimal fayl hajmi 25 MB',
      'Cheksiz hujjat bo‘yicha AI suhbat',
      'Ustuvor texnik yordam',
      'Barcha tahlillarni eksport qilish',
    ],
  },
];

function hashDefaultPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export const DEFAULT_AI_CONFIG = {
  provider: 'gemini' as const,
  providerLabel: 'Google Gemini',
  model: 'gemini-3.5-flash-lite',
  baseUrl: '',
  apiKeyEnvVar: 'GEMINI_API_KEY',
  thinkingLevel: 'minimal' as const,
};

function createDemoUser(): UserRecord {
  const now = new Date().toISOString();
  return {
    id: 'user_demo_hujjat',
    fullName: 'Demo Foydalanuvchi',
    email: 'demo@hujjat-ai.uz',
    companyName: 'Hujjat AI Demo',
    passwordHash: hashDefaultPassword('demo12345'),
    role: 'user',
    planCode: 'pro',
    emailVerified: true,
    emailVerifyTokenHash: null,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    isBlocked: false,
    preferredDepth: 'standard',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };
}

export const DEFAULT_MARKET_CONFIG = {
  tamUsdMillions: 120,
  samUsdMillions: 38,
  somUsdMillions: 3.2,
  targetUsersCount: 250000,
  avgArpuUzs: 49000,
  annualGrowthPct: 34,
  note: 'O‘zbekiston bo‘yicha kichik biznes, yuridik xizmatlar va kredit/ijara hujjat aylanmasi asosida baholangan.',
};

function createDefaultDb(): DbSchema {
  return {
    users: [createDemoUser()],
    sessions: [],
    plans: DEFAULT_PLANS,
    documents: [],
    payments: [],
    auditLogs: [],
    settings: {
      platformName: 'Hujjat AI',
      supportEmail: 'support@hujjat-ai.uz',
      supportPhone: '+998 94 959 79 71',
      cardNumber: '5614 6835 8136 8842',
      cardHolder: 'HUJJAT AI MCHJ',
      bankDetails: 'Click / Payme / Uzcard / Humo orqali to‘lov qabul qilinadi',
      maintenanceMode: false,
      allowRegistrations: true,
      zeroRetentionNotice:
        'Yuklangan asl fayllar tahlil tugashi bilan operativ xotiradan darhol o‘chiriladi.',
      adminUsername: process.env.ADMIN_USERNAME?.trim() || 'admin123',
      adminPasswordHash: hashDefaultPassword(process.env.ADMIN_PASSWORD || '123admin'),
      snowEnabled: true,
      telegramBotUsername: '',
      aiConfig: { ...DEFAULT_AI_CONFIG },
      marketConfig: { ...DEFAULT_MARKET_CONFIG },
    },
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

let cachedDb: DbSchema | null = null;

export function getDb(): DbSchema {
  if (cachedDb) return cachedDb;
  ensureDataDir();

  if (!fs.existsSync(DB_PATH)) {
    cachedDb = createDefaultDb();
    saveDb(cachedDb);
    return cachedDb;
  }

  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DbSchema>;
    const defaults = createDefaultDb();
    const mergedSettings = {
      ...defaults.settings,
      ...(parsed.settings ?? {}),
      aiConfig: {
        ...defaults.settings.aiConfig,
        ...(parsed.settings?.aiConfig ?? {}),
      },
      marketConfig: {
        ...defaults.settings.marketConfig,
        ...(parsed.settings?.marketConfig ?? {}),
      },
    };
    let migrated = false;
    if (!parsed.settings?.adminUsername) {
      mergedSettings.adminUsername = defaults.settings.adminUsername;
      mergedSettings.adminPasswordHash = defaults.settings.adminPasswordHash;
      migrated = true;
    } else if (!parsed.settings?.adminPasswordHash) {
      mergedSettings.adminPasswordHash = defaults.settings.adminPasswordHash;
      migrated = true;
    }
    const usersList = Array.isArray(parsed.users) ? [...parsed.users] : [];
    if (!usersList.some((u) => u.email?.toLowerCase() === 'demo@hujjat-ai.uz')) {
      usersList.push(createDemoUser());
      migrated = true;
    }
    const plansList =
      Array.isArray(parsed.plans) && parsed.plans.length > 0 ? [...parsed.plans] : defaults.plans;
    for (const plan of plansList) {
      if (plan.id === 'pro' && plan.priceMonthlyUzs === 99000) {
        plan.priceMonthlyUzs = 49000;
        migrated = true;
      }
      if (plan.id === 'business' && (plan.priceMonthlyUzs === 299000 || plan.name === 'Business')) {
        plan.name = 'Max';
        if (plan.priceMonthlyUzs === 299000) plan.priceMonthlyUzs = 99000;
        migrated = true;
      }
    }
    cachedDb = {
      users: usersList,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      plans: plansList,
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      settings: mergedSettings,
    };
    if (migrated) saveDb(cachedDb);
    return cachedDb;
  } catch {
    cachedDb = createDefaultDb();
    saveDb(cachedDb);
    return cachedDb;
  }
}

export function saveDb(db: DbSchema): void {
  ensureDataDir();
  const tempPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_PATH);
  cachedDb = db;
}

export function getPlan(db: DbSchema, code: PlanCode): PlanRecord {
  return db.plans.find((p) => p.id === code) ?? db.plans[0] ?? DEFAULT_PLANS[0];
}

export function countUserMonthlyAnalyses(db: DbSchema, userId: string): number {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return db.documents.filter((doc) => {
    if (doc.userId !== userId) return false;
    const d = new Date(doc.createdAt);
    return d.getUTCFullYear() === year && d.getUTCMonth() === month;
  }).length;
}

export function toPublicUser(db: DbSchema, user: UserRecord): PublicUser {
  const plan = getPlan(db, user.planCode);
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    companyName: user.companyName,
    role: user.role,
    planCode: user.planCode,
    planName: plan.name,
    monthlyLimit: plan.monthlyLimit,
    maxFileSizeMb: plan.maxFileSizeMb,
    chatEnabled: plan.chatEnabled,
    usedThisMonth: countUserMonthlyAnalyses(db, user.id),
    emailVerified: user.emailVerified,
    isBlocked: user.isBlocked,
    preferredDepth: user.preferredDepth ?? 'standard',
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function recordAudit(
  db: DbSchema,
  entry: Omit<AuditLogRecord, 'id' | 'createdAt'>
): void {
  db.auditLogs.unshift({
    id: createId('log'),
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}
