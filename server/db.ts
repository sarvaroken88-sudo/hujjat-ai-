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

const DATA_DIR = path.resolve(process.cwd(), 'data');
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
    priceMonthlyUzs: 99000,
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
    name: 'Business',
    audience: 'Kompaniyalar va yuridik bo‘limlar uchun',
    priceMonthlyUzs: 299000,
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

function createDefaultDb(): DbSchema {
  return {
    users: [],
    sessions: [],
    plans: DEFAULT_PLANS,
    documents: [],
    payments: [],
    auditLogs: [],
    settings: {
      platformName: 'Hujjat AI',
      supportEmail: 'support@hujjat-ai.uz',
      supportPhone: '+998 90 123 45 67',
      cardNumber: '8600 0000 0000 0000',
      cardHolder: 'HUJJAT AI MCHJ',
      bankDetails: 'Click / Payme / Uzcard / Humo orqali to‘lov qabul qilinadi',
      maintenanceMode: false,
      allowRegistrations: true,
      zeroRetentionNotice:
        'Yuklangan asl fayllar tahlil tugashi bilan operativ xotiradan darhol o‘chiriladi.',
      adminPasswordHash: null,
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
    cachedDb = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : defaults.plans,
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
    };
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
