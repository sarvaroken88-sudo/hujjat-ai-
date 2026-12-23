import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  clearRefreshCookie,
  generateOpaqueToken,
  hashPassword,
  isValidEmail,
  issueSessionTokens,
  normalizeEmail,
  parseCookies,
  REFRESH_COOKIE_NAME,
  requireAdmin,
  requireAuth,
  sha256,
  signAdminPanelToken,
  verifyAdminPanelToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  countUserMonthlyAnalyses,
  createId,
  getDb,
  getPlan,
  recordAudit,
  saveDb,
  toPublicUser,
} from './server/db.ts';
import { analyzeDocumentWithGemini, chatWithDocumentGemini } from './server/gemini.ts';
import {
  answerTelegramCallback,
  editTelegramMessageText,
  getTelegramEnv,
  getTelegramStatus,
  notifyAdminPaymentViaTelegram,
  registerTelegramWebhook,
  sendTelegramMessage,
  sendTelegramTestMessage,
} from './server/telegram.ts';
import type { DocumentAnalysisRecord, PlanCode } from './server/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Zero-Retention: keep uploaded file strictly in RAM, never write to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // hard ceiling 25 MB; per-plan limit checked inside handler
  },
});

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({
    success: false,
    error: { code, message },
  });
}

function sendOk<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({
    success: true,
    data,
  });
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
app.get('/api/health', (_req: Request, res: Response) => {
  sendOk(res, {
    status: 'ok',
    service: 'hujjat-ai',
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Public Subscriptions & Payment Methods
// ---------------------------------------------------------------------------
app.get('/api/subscriptions/plans', (_req: Request, res: Response) => {
  const db = getDb();
  sendOk(res, { plans: db.plans });
});

app.get('/api/payments/methods', (_req: Request, res: Response) => {
  const db = getDb();
  sendOk(res, {
    methods: [
      { id: 'click', name: 'Click', description: 'Click ilovasi orqali tezkor o‘tkazma' },
      { id: 'payme', name: 'Payme', description: 'Payme ilovasi orqali karta to‘lovi' },
      { id: 'uzcard', name: 'Uzcard / Humo', description: 'Bank kartasidan to‘g‘ridan-to‘g‘ri o‘tkazma' },
    ],
    requisites: {
      cardNumber: db.settings.cardNumber,
      cardHolder: db.settings.cardHolder,
      bankDetails: db.settings.bankDetails,
      supportPhone: db.settings.supportPhone,
      telegramBotUsername: db.settings.telegramBotUsername || '',
      telegramBotEnabled: getTelegramStatus().ready,
    },
  });
});

// ---------------------------------------------------------------------------
// Auth Routes (Debugged Sign-Up & Session Management)
// ---------------------------------------------------------------------------
app.post('/api/auth/register', (req: Request, res: Response) => {
  try {
    const db = getDb();
    if (!db.settings.allowRegistrations) {
      sendError(
        res,
        403,
        'REGISTRATION_DISABLED',
        'Yangi foydalanuvchilarni ro‘yxatga olish vaqtincha to‘xtatilgan.'
      );
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const emailRaw = typeof body.email === 'string' ? body.email : '';
    const email = normalizeEmail(emailRaw);
    const password = typeof body.password === 'string' ? body.password : '';
    const companyName =
      typeof body.companyName === 'string' && body.companyName.trim().length > 0
        ? body.companyName.trim().slice(0, 120)
        : null;

    if (fullName.length < 2) {
      sendError(res, 400, 'INVALID_NAME', 'To‘liq ism kamida 2 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (fullName.length > 100) {
      sendError(res, 400, 'INVALID_NAME', 'To‘liq ism 100 ta belgidan oshmasligi kerak.');
      return;
    }
    if (!email || !isValidEmail(email)) {
      sendError(res, 400, 'INVALID_EMAIL', 'To‘g‘ri email manzil kiriting (masalan: ism@gmail.com).');
      return;
    }
    if (password.length < 8) {
      sendError(res, 400, 'WEAK_PASSWORD', 'Parol kamida 8 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (password.length > 128) {
      sendError(res, 400, 'WEAK_PASSWORD', 'Parol juda uzun (maksimal 128 ta belgi).');
      return;
    }

    const existing = db.users.find((u) => u.email === email);
    if (existing) {
      sendError(
        res,
        409,
        'EMAIL_EXISTS',
        'Bu email manzil bilan hisob allaqachon ro‘yxatdan o‘tgan. Iltimos, tizimga kiring.'
      );
      return;
    }

    const now = new Date().toISOString();
    const verifyToken = generateOpaqueToken();
    const userId = createId('usr');

    const newUser = {
      id: userId,
      fullName,
      email,
      passwordHash: hashPassword(password),
      companyName,
      role: 'user' as const,
      planCode: 'free' as const,
      emailVerified: false,
      emailVerifyTokenHash: sha256(verifyToken),
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      isBlocked: false,
      preferredDepth: 'standard' as const,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    db.users.push(newUser);
    recordAudit(db, {
      actorId: newUser.id,
      actorEmail: newUser.email,
      action: 'USER_REGISTERED',
      targetType: 'user',
      targetId: newUser.id,
      details: `${newUser.fullName} ro‘yxatdan o‘tdi`,
    });
    saveDb(db);

    const { accessToken } = issueSessionTokens(req, res, newUser);
    sendOk(
      res,
      {
        accessToken,
        user: toPublicUser(db, newUser),
        emailVerifyPreviewToken: verifyToken,
      },
      201
    );
  } catch (err) {
    console.error('Register error:', err);
    sendError(res, 500, 'REGISTER_FAILED', 'Ro‘yxatdan o‘tishda server xatoligi yuz berdi.');
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      sendError(res, 400, 'MISSING_CREDENTIALS', 'Email va parolni kiriting.');
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      sendError(res, 401, 'INVALID_CREDENTIALS', 'Email yoki parol noto‘g‘ri.');
      return;
    }
    if (user.isBlocked) {
      sendError(res, 403, 'ACCOUNT_BLOCKED', 'Hisobingiz bloklangan. Administrator bilan bog‘laning.');
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    user.updatedAt = user.lastLoginAt;
    recordAudit(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'USER_LOGIN',
      targetType: 'user',
      targetId: user.id,
      details: 'Tizimga kirdi',
    });
    saveDb(db);

    const { accessToken } = issueSessionTokens(req, res, user);
    sendOk(res, {
      accessToken,
      user: toPublicUser(db, user),
    });
  } catch (err) {
    console.error('Login error:', err);
    sendError(res, 500, 'LOGIN_FAILED', 'Tizimga kirishda server xatoligi yuz berdi.');
  }
});

app.post('/api/auth/refresh', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawRefresh = cookies[REFRESH_COOKIE_NAME];
  if (!rawRefresh) {
    sendError(res, 401, 'NO_REFRESH_TOKEN', 'Qayta avtorizatsiya talab qilinadi.');
    return;
  }

  const db = getDb();
  const tokenHash = sha256(rawRefresh);
  const sessionIdx = db.sessions.findIndex((s) => s.tokenHash === tokenHash);
  if (sessionIdx === -1) {
    clearRefreshCookie(req, res);
    sendError(res, 401, 'INVALID_REFRESH_TOKEN', 'Sessiya topilmadi.');
    return;
  }

  const session = db.sessions[sessionIdx];
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    db.sessions.splice(sessionIdx, 1);
    saveDb(db);
    clearRefreshCookie(req, res);
    sendError(res, 401, 'REFRESH_EXPIRED', 'Sessiya muddati tugagan.');
    return;
  }

  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.isBlocked) {
    db.sessions.splice(sessionIdx, 1);
    saveDb(db);
    clearRefreshCookie(req, res);
    sendError(res, 401, 'USER_UNAVAILABLE', 'Foydalanuvchi faol emas.');
    return;
  }

  // Rotate refresh token
  db.sessions.splice(sessionIdx, 1);
  saveDb(db);
  const { accessToken } = issueSessionTokens(req, res, user);
  sendOk(res, {
    accessToken,
    user: toPublicUser(db, user),
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawRefresh = cookies[REFRESH_COOKIE_NAME];
  if (rawRefresh) {
    const db = getDb();
    const tokenHash = sha256(rawRefresh);
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
    saveDb(db);
  }
  clearRefreshCookie(req, res);
  sendOk(res, { loggedOut: true });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  db.sessions = db.sessions.filter((s) => s.userId !== userId);
  saveDb(db);
  clearRefreshCookie(req, res);
  sendOk(res, { loggedOutAll: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  sendOk(res, { user: toPublicUser(db, req.user!) });
});

app.post('/api/auth/verify-email', (req: Request, res: Response) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    sendError(res, 400, 'MISSING_TOKEN', 'Tasdiqlash kodi kiritilmagan.');
    return;
  }
  const db = getDb();
  const tokenHash = sha256(token);
  const user = db.users.find((u) => u.emailVerifyTokenHash === tokenHash);
  if (!user) {
    sendError(res, 400, 'INVALID_TOKEN', 'Tasdiqlash kodi noto‘g‘ri yoki muddati o‘tgan.');
    return;
  }
  user.emailVerified = true;
  user.emailVerifyTokenHash = null;
  user.updatedAt = new Date().toISOString();
  recordAudit(db, {
    actorId: user.id,
    actorEmail: user.email,
    action: 'EMAIL_VERIFIED',
    targetType: 'user',
    targetId: user.id,
    details: 'Email tasdiqlandi',
  });
  saveDb(db);
  sendOk(res, { user: toPublicUser(db, user) });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const email = normalizeEmail(typeof req.body?.email === 'string' ? req.body.email : '');
  if (!email || !isValidEmail(email)) {
    sendError(res, 400, 'INVALID_EMAIL', 'To‘g‘ri email manzil kiriting.');
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    // Return clear notice without leaking sensitive internals
    sendOk(res, {
      message: 'Agar bu email ro‘yxatdan o‘tgan bo‘lsa, parolni tiklash ko‘rsatmasi tayyorlandi.',
      resetPreviewToken: null,
    });
    return;
  }
  const resetToken = generateOpaqueToken();
  user.passwordResetTokenHash = sha256(resetToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
  user.updatedAt = new Date().toISOString();
  saveDb(db);
  sendOk(res, {
    message: 'Parolni tiklash kodi yaratildi (30 daqiqa amal qiladi).',
    resetPreviewToken: resetToken,
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!token) {
    sendError(res, 400, 'MISSING_TOKEN', 'Tiklash kodini kiriting.');
    return;
  }
  if (newPassword.length < 8) {
    sendError(res, 400, 'WEAK_PASSWORD', 'Yangi parol kamida 8 ta belgidan iborat bo‘lishi kerak.');
    return;
  }
  const db = getDb();
  const tokenHash = sha256(token);
  const user = db.users.find((u) => u.passwordResetTokenHash === tokenHash);
  if (!user || !user.passwordResetExpiresAt || new Date(user.passwordResetExpiresAt).getTime() < Date.now()) {
    sendError(res, 400, 'INVALID_TOKEN', 'Tiklash kodi noto‘g‘ri yoki muddati tugagan.');
    return;
  }
  user.passwordHash = hashPassword(newPassword);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.updatedAt = new Date().toISOString();
  db.sessions = db.sessions.filter((s) => s.userId !== user.id);
  recordAudit(db, {
    actorId: user.id,
    actorEmail: user.email,
    action: 'PASSWORD_RESET',
    targetType: 'user',
    targetId: user.id,
    details: 'Parol tiklandi',
  });
  saveDb(db);
  sendOk(res, { message: 'Parol muvaffaqiyatli yangilandi. Endi tizimga kiring.' });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    sendError(res, 404, 'USER_NOT_FOUND', 'Foydalanuvchi topilmadi.');
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.fullName === 'string') {
    const trimmed = body.fullName.trim();
    if (trimmed.length < 2) {
      sendError(res, 400, 'INVALID_NAME', 'To‘liq ism kamida 2 ta belgi bo‘lishi kerak.');
      return;
    }
    user.fullName = trimmed.slice(0, 100);
  }
  if (body.companyName !== undefined) {
    user.companyName =
      typeof body.companyName === 'string' && body.companyName.trim().length > 0
        ? body.companyName.trim().slice(0, 120)
        : null;
  }
  if (body.preferredDepth === 'standard' || body.preferredDepth === 'detailed') {
    user.preferredDepth = body.preferredDepth;
  }
  user.updatedAt = new Date().toISOString();
  saveDb(db);
  sendOk(res, { user: toPublicUser(db, user) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!currentPassword || !newPassword) {
    sendError(res, 400, 'MISSING_FIELDS', 'Joriy va yangi parolni kiriting.');
    return;
  }
  if (newPassword.length < 8) {
    sendError(res, 400, 'WEAK_PASSWORD', 'Yangi parol kamida 8 ta belgi bo‘lishi kerak.');
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
    sendError(res, 400, 'WRONG_PASSWORD', 'Joriy parol noto‘g‘ri.');
    return;
  }
  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = new Date().toISOString();
  saveDb(db);
  sendOk(res, { message: 'Parol muvaffaqiyatli o‘zgartirildi.' });
});

// ---------------------------------------------------------------------------
// Document Analysis & Management Routes
// ---------------------------------------------------------------------------
app.get('/api/documents/stats', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const user = req.user!;
  const docs = db.documents.filter((d) => d.userId === user.id);
  const plan = getPlan(db, user.planCode);
  const usedThisMonth = countUserMonthlyAnalyses(db, user.id);

  const byRisk = {
    high: docs.filter((d) => d.riskLevel === 'high').length,
    medium: docs.filter((d) => d.riskLevel === 'medium').length,
    low: docs.filter((d) => d.riskLevel === 'low').length,
  };

  const categoryCounts: Record<string, number> = {};
  for (const d of docs) {
    categoryCounts[d.category] = (categoryCounts[d.category] ?? 0) + 1;
  }

  sendOk(res, {
    totalAnalyses: docs.length,
    savedCount: docs.filter((d) => d.isSaved).length,
    highRiskCount: byRisk.high,
    usedThisMonth,
    monthlyLimit: plan.monthlyLimit,
    remainingThisMonth: Math.max(0, plan.monthlyLimit - usedThisMonth),
    byRisk,
    categories: Object.entries(categoryCounts).map(([name, count]) => ({ name, count })),
    recent: docs.slice(0, 5),
  });
});

app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const search = String(req.query.search || '').trim().toLowerCase();
  const risk = String(req.query.risk || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const savedOnly = req.query.saved === 'true';

  let list = db.documents.filter((d) => d.userId === userId);
  if (savedOnly) list = list.filter((d) => d.isSaved);
  if (risk === 'low' || risk === 'medium' || risk === 'high') {
    list = list.filter((d) => d.riskLevel === risk);
  }
  if (category && category !== 'all') {
    list = list.filter((d) => d.category === category);
  }
  if (search) {
    list = list.filter(
      (d) =>
        d.title.toLowerCase().includes(search) ||
        d.fileName.toLowerCase().includes(search) ||
        d.summary.toLowerCase().includes(search) ||
        d.category.toLowerCase().includes(search)
    );
  }

  sendOk(res, { documents: list });
});

app.post(
  '/api/documents/analyze',
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Fayl hajmi maksimal chegaradan (25 MB) oshib ketdi.'
            : 'Faylni yuklashda xatolik yuz berdi.';
        sendError(res, 400, 'UPLOAD_ERROR', message);
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const user = req.user!;
      const plan = getPlan(db, user.planCode);
      const usedThisMonth = countUserMonthlyAnalyses(db, user.id);

      if (usedThisMonth >= plan.monthlyLimit) {
        sendError(
          res,
          403,
          'LIMIT_REACHED',
          `Sizning ${plan.name} tarifingizdagi oylik limit (${plan.monthlyLimit} ta) tugadi. Tarifni yangilang.`
        );
        return;
      }

      const file = req.file;
      const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
      const customTitle =
        typeof req.body?.title === 'string' && req.body.title.trim().length > 0
          ? req.body.title.trim()
          : '';
      const depth =
        req.body?.depth === 'detailed' || user.preferredDepth === 'detailed'
          ? 'detailed'
          : 'standard';

      if (!file && !rawText) {
        sendError(res, 400, 'NO_INPUT', 'Iltimos, fayl yuklang yoki hujjat matnini kiriting.');
        return;
      }

      if (file && file.size > plan.maxFileSizeMb * 1024 * 1024) {
        sendError(
          res,
          400,
          'FILE_TOO_LARGE',
          `Sizning tarifingiz uchun maksimal fayl hajmi ${plan.maxFileSizeMb} MB.`
        );
        return;
      }

      const fileName = file?.originalname || customTitle || 'Kiritilgan_hujjat.txt';
      const mimeType = file?.mimetype || 'text/plain';
      const fileSizeBytes = file?.size || Buffer.byteLength(rawText, 'utf8');

      const analysis = await analyzeDocumentWithGemini({
        fileBuffer: file?.buffer,
        fileName,
        mimeType,
        rawText: file ? undefined : rawText,
        depth,
      });

      const doc: DocumentAnalysisRecord = {
        id: createId('doc'),
        userId: user.id,
        fileName,
        mimeType,
        fileSizeBytes,
        category: analysis.category,
        title: customTitle || analysis.title,
        summary: analysis.summary,
        plainLanguageExplanation: analysis.plainLanguageExplanation,
        riskLevel: analysis.riskLevel,
        riskReason: analysis.riskReason,
        riskyClauses: analysis.riskyClauses,
        obligations: analysis.obligations,
        financialTerms: analysis.financialTerms,
        deadlines: analysis.deadlines,
        recommendations: analysis.recommendations,
        glossary: analysis.glossary,
        sourceTextExcerpt: analysis.sourceTextExcerpt,
        isSaved: false,
        chatMessages: [],
        modelUsed: analysis.modelUsed,
        createdAt: new Date().toISOString(),
      };

      // Raw buffer is discarded immediately after analysis (Zero-Retention).
      const freshDb = getDb();
      freshDb.documents.unshift(doc);
      recordAudit(freshDb, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'DOCUMENT_ANALYZED',
        targetType: 'document',
        targetId: doc.id,
        details: `${doc.fileName} (${doc.riskLevel})`,
      });
      saveDb(freshDb);

      sendOk(res, { document: doc }, 201);
    } catch (err) {
      console.error('Analyze error:', err);
      const message =
        err instanceof Error ? err.message : 'Hujjatni tahlil qilishda xatolik yuz berdi.';
      sendError(res, 500, 'ANALYSIS_FAILED', message);
    }
  }
);

app.get('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const doc = db.documents.find(
    (d) => d.id === req.params.id && (d.userId === req.user!.id || req.user!.role === 'admin')
  );
  if (!doc) {
    sendError(res, 404, 'NOT_FOUND', 'Hujjat tahlili topilmadi.');
    return;
  }
  sendOk(res, { document: doc });
});

app.patch('/api/documents/:id/save', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const doc = db.documents.find((d) => d.id === req.params.id && d.userId === req.user!.id);
  if (!doc) {
    sendError(res, 404, 'NOT_FOUND', 'Hujjat tahlili topilmadi.');
    return;
  }
  doc.isSaved = typeof req.body?.isSaved === 'boolean' ? req.body.isSaved : !doc.isSaved;
  saveDb(db);
  sendOk(res, { document: doc });
});

app.delete('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const idx = db.documents.findIndex(
    (d) => d.id === req.params.id && (d.userId === req.user!.id || req.user!.role === 'admin')
  );
  if (idx === -1) {
    sendError(res, 404, 'NOT_FOUND', 'Hujjat tahlili topilmadi.');
    return;
  }
  const [removed] = db.documents.splice(idx, 1);
  recordAudit(db, {
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DOCUMENT_DELETED',
    targetType: 'document',
    targetId: removed.id,
    details: removed.fileName,
  });
  saveDb(db);
  sendOk(res, { deleted: true, id: removed.id });
});

app.post('/api/documents/:id/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const db = getDb();
    const user = req.user!;
    const doc = db.documents.find((d) => d.id === req.params.id && d.userId === user.id);
    if (!doc) {
      sendError(res, 404, 'NOT_FOUND', 'Hujjat tahlili topilmadi.');
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      sendError(res, 400, 'EMPTY_QUESTION', 'Savolingizni yozing.');
      return;
    }

    const answer = await chatWithDocumentGemini(doc, question.slice(0, 1500));
    const now = new Date().toISOString();
    const userMsg = { id: createId('msg'), role: 'user' as const, content: question, createdAt: now };
    const aiMsg = {
      id: createId('msg'),
      role: 'assistant' as const,
      content: answer,
      createdAt: new Date().toISOString(),
    };

    const freshDb = getDb();
    const freshDoc = freshDb.documents.find((d) => d.id === doc.id);
    if (freshDoc) {
      freshDoc.chatMessages.push(userMsg, aiMsg);
      saveDb(freshDb);
    }

    sendOk(res, {
      messages: freshDoc ? freshDoc.chatMessages : [userMsg, aiMsg],
      answer,
    });
  } catch (err) {
    console.error('Chat error:', err);
    const message = err instanceof Error ? err.message : 'Savolga javob berishda xatolik.';
    sendError(res, 500, 'CHAT_FAILED', message);
  }
});

// ---------------------------------------------------------------------------
// Subscriptions & Payments
// ---------------------------------------------------------------------------
app.get('/api/payments/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const payments = db.payments.filter((p) => p.userId === req.user!.id);
  sendOk(res, { payments });
});

app.post('/api/subscriptions/checkout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    sendError(res, 404, 'USER_NOT_FOUND', 'Foydalanuvchi topilmadi.');
    return;
  }
  const planCode = String(req.body?.planCode || '') as PlanCode;
  const method = String(req.body?.method || 'click').trim();
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : null;

  const plan = db.plans.find((p) => p.id === planCode);
  if (!plan) {
    sendError(res, 400, 'INVALID_PLAN', 'Noto‘g‘ri tarif tanlandi.');
    return;
  }
  if (plan.id === 'free') {
    user.planCode = 'free';
    user.updatedAt = new Date().toISOString();
    saveDb(db);
    sendOk(res, { user: toPublicUser(db, user), payment: null, telegramNotified: false, message: 'Bepul tarif faollashtirildi.' });
    return;
  }

  const now = new Date().toISOString();
  const payment = {
    id: createId('pay'),
    userId: user.id,
    userEmail: user.email,
    userName: user.fullName,
    planCode: plan.id,
    amountUzs: plan.priceMonthlyUzs,
    method,
    status: 'pending' as const,
    referenceCode: `HJ-${Date.now().toString().slice(-6)}`,
    note,
    createdAt: now,
    updatedAt: now,
  };
  db.payments.unshift(payment);
  recordAudit(db, {
    actorId: user.id,
    actorEmail: user.email,
    action: 'PAYMENT_REQUESTED',
    targetType: 'payment',
    targetId: payment.id,
    details: `${plan.name} tarifi — ${plan.priceMonthlyUzs} so‘m (${method})`,
  });
  saveDb(db);

  const telegramNotified = await notifyAdminPaymentViaTelegram(payment, plan.name).catch(() => false);

  sendOk(
    res,
    {
      payment,
      telegramNotified,
      message: telegramNotified
        ? `To‘lov kodi (${payment.referenceCode}) yaratildi va Telegram botga yuborildi. Tasdiqlangach tarif avtomatik faollashadi!`
        : `To‘lov kodi (${payment.referenceCode}) yaratildi. Kartaga o‘tkazib bo‘lgach, tasdiqlash kutilmoqda.`,
    },
    201
  );
});

// Shared helper to finalize a pending payment and upgrade user plan automatically
function finalizePayment(
  paymentId: string,
  status: 'approved' | 'rejected',
  actorEmail: string,
  actionNote: string
) {
  const db = getDb();
  const payment = db.payments.find((p) => p.id === paymentId);
  if (!payment) return null;
  if (payment.status !== 'pending') return { payment, alreadyProcessed: true };

  payment.status = status;
  payment.updatedAt = new Date().toISOString();
  let upgradedUserEmail = payment.userEmail;
  if (status === 'approved') {
    const user = db.users.find((u) => u.id === payment.userId);
    if (user) {
      user.planCode = payment.planCode;
      user.updatedAt = payment.updatedAt;
      upgradedUserEmail = user.email;
    }
  }
  recordAudit(db, {
    actorId: null,
    actorEmail,
    action: status === 'approved' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
    targetType: 'payment',
    targetId: payment.id,
    details: `${payment.referenceCode} (${upgradedUserEmail}) — ${actionNote}`,
  });
  saveDb(db);
  return { payment, alreadyProcessed: false };
}

// ---------------------------------------------------------------------------
// Telegram Bot Webhook & Auto-Payment Confirmation Webhook
// ---------------------------------------------------------------------------
app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
  const env = getTelegramEnv();
  if (env.webhookSecret) {
    const headerSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const a = Buffer.from(headerSecret);
    const b = Buffer.from(env.webhookSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ ok: false, error: 'INVALID_WEBHOOK_SECRET' });
      return;
    }
  }

  const update = (req.body ?? {}) as Record<string, unknown>;

  // Handle inline approve/reject button clicks from admin
  const cb = update.callback_query as
    | {
        id?: string;
        data?: string;
        from?: { id?: number; username?: string };
        message?: { chat?: { id?: number }; message_id?: number };
      }
    | undefined;

  if (cb && cb.id && cb.data && cb.message?.chat?.id && cb.message.message_id) {
    const chatId = String(cb.message.chat.id);
    if (!env.adminChatId || chatId !== env.adminChatId) {
      await answerTelegramCallback(cb.id, 'Ruxsat yo‘q: faqat admin tasdiqlay oladi.');
      res.json({ ok: true });
      return;
    }

    const match = /^(approve|reject):([a-zA-Z0-9_-]+)$/.exec(cb.data);
    if (match) {
      const action = match[1] === 'approve' ? 'approved' : 'rejected';
      const paymentId = match[2];
      const actor = cb.from?.username ? `tg:@${cb.from.username}` : `tg:${chatId}`;
      const result = finalizePayment(paymentId, action, actor, `Telegram bot orqali (${action})`);
      if (!result) {
        await answerTelegramCallback(cb.id, 'To‘lov topilmadi.');
      } else if (result.alreadyProcessed) {
        await answerTelegramCallback(cb.id, `Bu to‘lov allaqachon: ${result.payment.status}`);
      } else {
        const p = result.payment;
        const plan = getPlan(getDb(), p.planCode);
        const statusLine =
          action === 'approved'
            ? `<b>✅ Tasdiqlandi va ${plan.name} tarifi faollashdi!</b>`
            : `<b>❌ To‘lov rad etildi.</b>`;
        await answerTelegramCallback(
          cb.id,
          action === 'approved' ? 'Tasdiqlandi! Tarif faollashdi.' : 'Rad etildi.'
        );
        await editTelegramMessageText(
          chatId,
          cb.message.message_id,
          `${statusLine}\n\n<b>Kod:</b> <code>${p.referenceCode}</code>\n<b>Foydalanuvchi:</b> ${p.userName} (${p.userEmail})\n<b>Summa:</b> ${p.amountUzs.toLocaleString('uz-UZ')} so‘m`
        );
      }
    }
    res.json({ ok: true });
    return;
  }

  // Handle /start commands from users checking their payment status
  const msg = update.message as
    | { text?: string; chat?: { id?: number } }
    | undefined;
  if (msg?.text && msg.chat?.id) {
    const trimmed = msg.text.trim();
    const startMatch = /^\/start(?:\s+(HJ-\d+))?/i.exec(trimmed);
    if (startMatch) {
      const refCode = startMatch[1]?.toUpperCase();
      if (refCode) {
        const db = getDb();
        const payment = db.payments.find((p) => p.referenceCode.toUpperCase() === refCode);
        if (payment) {
          const plan = getPlan(db, payment.planCode);
          const statusUz =
            payment.status === 'approved'
              ? 'Tasdiqlangan ✅ (tarif faol!)'
              : payment.status === 'rejected'
                ? 'Rad etilgan ❌'
                : 'Kutilmoqda ⏳ (pul tushgach avtomatik faollashadi)';
          await sendTelegramMessage(
            msg.chat.id,
            `<b>Hujjat AI — To‘lov holati</b>\n\n<b>Kod:</b> <code>${payment.referenceCode}</code>\n<b>Tarif:</b> ${plan.name}\n<b>Summa:</b> ${payment.amountUzs.toLocaleString('uz-UZ')} so‘m\n<b>Holat:</b> ${statusUz}\n\nKarta: <code>${db.settings.cardNumber}</code>\nAloqa: ${db.settings.supportPhone}`
          );
        } else {
          await sendTelegramMessage(
            msg.chat.id,
            `Kod <code>${refCode}</code> topilmadi. Saytdagi To‘lovlar sahifasidan tekshirib ko‘ring.`
          );
        }
      } else {
        await sendTelegramMessage(
          msg.chat.id,
          `<b>Hujjat AI Telegram Botga xush kelibsiz!</b>\n\nTarif to‘lovlari holatini tekshirish uchun saytdagi “Telegram botda ochish” tugmasini bosing yoki <code>/start HJ-XXXXXX</code> yuboring.`
        );
      }
    }
  }

  res.json({ ok: true });
});

// Automated payment confirmation endpoint for bank/SMS/Click/Payme forwarders
app.post('/api/payments/auto-confirm', (req: Request, res: Response) => {
  const env = getTelegramEnv();
  if (!env.autoPaymentSecret) {
    sendError(
      res,
      503,
      'AUTO_PAYMENT_DISABLED',
      'PAYMENT_WEBHOOK_SECRET serverda sozlanmagan.'
    );
    return;
  }

  const provided = String(req.headers['x-payment-secret'] || '');
  const a = Buffer.from(provided);
  const b = Buffer.from(env.autoPaymentSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    sendError(res, 403, 'INVALID_PAYMENT_SECRET', 'Noto‘g‘ri webhook kaliti.');
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const refCode = typeof body.referenceCode === 'string' ? body.referenceCode.trim().toUpperCase() : '';
  const amountUzs = typeof body.amountUzs === 'number' ? Math.round(body.amountUzs) : 0;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : 'Avto-to‘lov';

  const db = getDb();
  let matched = refCode
    ? db.payments.find((p) => p.status === 'pending' && p.referenceCode.toUpperCase() === refCode)
    : undefined;

  // Fallback: exact amount match only if there is a single pending payment with that exact sum
  if (!matched && amountUzs > 0) {
    const candidates = db.payments.filter(
      (p) => p.status === 'pending' && p.amountUzs === amountUzs
    );
    if (candidates.length === 1) {
      matched = candidates[0];
    }
  }

  if (!matched) {
    sendError(res, 404, 'PAYMENT_NOT_MATCHED', 'Mos kutilayotgan to‘lov topilmadi.');
    return;
  }

  const result = finalizePayment(matched.id, 'approved', 'auto-webhook', `Avto-tasdiq: ${note}`);
  if (!result) {
    sendError(res, 404, 'NOT_FOUND', 'To‘lov topilmadi.');
    return;
  }

  sendOk(res, {
    payment: result.payment,
    autoConfirmed: true,
  });
});

// ---------------------------------------------------------------------------
// Admin Routes
// ---------------------------------------------------------------------------
app.get('/api/admin/bootstrap-status', (req: Request, res: Response) => {
  const db = getDb();
  const hasAdmin = db.users.some((u) => u.role === 'admin');
  const adminTokenHeader = req.headers['x-admin-token'];
  const adminToken = typeof adminTokenHeader === 'string' ? adminTokenHeader.trim() : undefined;
  const unlocked = verifyAdminPanelToken(adminToken);
  sendOk(res, {
    hasAdmin,
    passwordProtected: true,
    unlocked,
    snowEnabled: db.settings.snowEnabled,
  });
});

app.post('/api/admin/unlock', (req: Request, res: Response) => {
  const db = getDb();
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedUser = db.settings.adminUsername || 'admin123';

  if (
    !username ||
    !password ||
    username.toLowerCase() !== expectedUser.toLowerCase() ||
    !db.settings.adminPasswordHash ||
    !verifyPassword(password, db.settings.adminPasswordHash)
  ) {
    sendError(res, 401, 'INVALID_ADMIN_CREDENTIALS', 'Login yoki parol noto‘g‘ri.');
    return;
  }
  recordAudit(db, {
    actorId: null,
    actorEmail: expectedUser,
    action: 'ADMIN_LOGIN',
    targetType: 'admin',
    targetId: expectedUser,
    details: 'Admin panelga kirdi',
  });
  saveDb(db);
  sendOk(res, {
    adminToken: signAdminPanelToken(),
    adminUsername: expectedUser,
    passwordProtected: true,
  });
});

app.post('/api/admin/password', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const newUsername = typeof req.body?.newUsername === 'string' ? req.body.newUsername.trim() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (newUsername && newUsername.length < 3) {
    sendError(res, 400, 'INVALID_USERNAME', 'Login kamida 3 ta belgidan iborat bo‘lishi kerak.');
    return;
  }
  if (newPassword && newPassword.length < 6) {
    sendError(res, 400, 'WEAK_ADMIN_PASSWORD', 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
    return;
  }
  if (!newUsername && !newPassword) {
    sendError(res, 400, 'NO_CHANGES', 'Yangi login yoki parolni kiriting.');
    return;
  }

  if (newUsername) db.settings.adminUsername = newUsername;
  if (newPassword) db.settings.adminPasswordHash = hashPassword(newPassword);

  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? db.settings.adminUsername,
    action: 'ADMIN_CREDENTIALS_UPDATED',
    targetType: 'settings',
    targetId: 'global',
    details: `Admin login/parol yangilandi (${db.settings.adminUsername})`,
  });
  saveDb(db);
  sendOk(res, {
    adminUsername: db.settings.adminUsername,
    passwordProtected: true,
    adminToken: signAdminPanelToken(),
    message: 'Admin login va parol muvaffaqiyatli yangilandi.',
  });
});

app.get('/api/admin/ai-config', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const cfg = db.settings.aiConfig;
  const geminiEnvOk = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const customEnvName = (cfg.apiKeyEnvVar || 'CUSTOM_AI_API_KEY').trim();
  const customEnvOk = Boolean(process.env[customEnvName] && process.env[customEnvName]?.trim());

  sendOk(res, {
    aiConfig: cfg,
    status: {
      geminiConfigured: geminiEnvOk,
      customEnvConfigured: customEnvOk,
      activeReady: cfg.provider === 'gemini' ? geminiEnvOk : customEnvOk && Boolean(cfg.baseUrl),
    },
    presets: [
      {
        id: 'gemini-helium',
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        model: 'gemini-helium',
        baseUrl: '',
        apiKeyEnvVar: 'GEMINI_API_KEY',
        description: 'Tezkor, kundalik hujjat tahlili va o‘zbek tili uchun asosiy model',
      },
      {
        id: 'gemini-3.5-flash-lite',
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        model: 'gemini-3.5-flash-lite',
        baseUrl: '',
        apiKeyEnvVar: 'GEMINI_API_KEY',
        description: 'Eng yengil va eng tezkor rejim',
      },
      {
        id: 'gemini-4-neon',
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        model: 'gemini-4-neon',
        baseUrl: '',
        apiKeyEnvVar: 'GEMINI_API_KEY',
        description: 'Murakkab yuridik va moliyaviy tahlil uchun kuchli model',
      },
      {
        id: 'gemini-4-carbon',
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        model: 'gemini-4-carbon',
        baseUrl: '',
        apiKeyEnvVar: 'GEMINI_API_KEY',
        description: 'Chuqur mantiqiy tekshiruv va keng shartnomalar uchun',
      },
      {
        id: 'openai-gpt4o-mini',
        provider: 'openai_compatible',
        providerLabel: 'OpenAI (GPT)',
        model: 'gpt-4o-mini',
        baseUrl: 'https://api.openai.com/v1',
        apiKeyEnvVar: 'OPENAI_API_KEY',
        description: 'OpenAI API orqali ulash (serverda OPENAI_API_KEY talab etiladi)',
      },
      {
        id: 'openrouter-custom',
        provider: 'openai_compatible',
        providerLabel: 'OpenRouter / DeepSeek / Groq',
        model: 'deepseek/deepseek-chat',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKeyEnvVar: 'OPENROUTER_API_KEY',
        description: 'Ixtiyoriy OpenAI-mos AI provayder (OPENROUTER_API_KEY)',
      },
    ],
  });
});

app.patch('/api/admin/ai-config', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  const provider =
    body.provider === 'openai_compatible' ? 'openai_compatible' : 'gemini';
  const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 120) : db.settings.aiConfig.model;
  const providerLabel =
    typeof body.providerLabel === 'string' && body.providerLabel.trim()
      ? body.providerLabel.trim().slice(0, 80)
      : provider === 'gemini'
        ? 'Google Gemini'
        : 'Tashqi AI';
  const baseUrl =
    provider === 'gemini'
      ? ''
      : typeof body.baseUrl === 'string'
        ? body.baseUrl.trim().slice(0, 200)
        : db.settings.aiConfig.baseUrl;
  const apiKeyEnvVar =
    provider === 'gemini'
      ? 'GEMINI_API_KEY'
      : typeof body.apiKeyEnvVar === 'string' && /^[A-Z0-9_]{3,64}$/.test(body.apiKeyEnvVar.trim())
        ? body.apiKeyEnvVar.trim()
        : 'CUSTOM_AI_API_KEY';
  const thinkingLevel =
    body.thinkingLevel === 'low' || body.thinkingLevel === 'medium'
      ? body.thinkingLevel
      : 'minimal';

  db.settings.aiConfig = {
    provider,
    providerLabel,
    model,
    baseUrl,
    apiKeyEnvVar,
    thinkingLevel,
  };

  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? db.settings.adminUsername,
    action: 'AI_CONFIG_UPDATED',
    targetType: 'settings',
    targetId: 'ai',
    details: `${providerLabel} · ${model} (${thinkingLevel})`,
  });
  saveDb(db);
  sendOk(res, { aiConfig: db.settings.aiConfig });
});

app.patch('/api/admin/market', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  const num = (val: unknown, fallback: number, min = 0) =>
    typeof val === 'number' && Number.isFinite(val) && val >= min ? val : fallback;

  db.settings.marketConfig = {
    tamUsdMillions: num(body.tamUsdMillions, db.settings.marketConfig.tamUsdMillions, 0.1),
    samUsdMillions: num(body.samUsdMillions, db.settings.marketConfig.samUsdMillions, 0.1),
    somUsdMillions: num(body.somUsdMillions, db.settings.marketConfig.somUsdMillions, 0.01),
    targetUsersCount: Math.round(num(body.targetUsersCount, db.settings.marketConfig.targetUsersCount, 1)),
    avgArpuUzs: Math.round(num(body.avgArpuUzs, db.settings.marketConfig.avgArpuUzs, 0)),
    annualGrowthPct: num(body.annualGrowthPct, db.settings.marketConfig.annualGrowthPct, 0),
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 400) : db.settings.marketConfig.note,
  };

  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? db.settings.adminUsername,
    action: 'MARKET_CONFIG_UPDATED',
    targetType: 'settings',
    targetId: 'market',
    details: `TAM $${db.settings.marketConfig.tamUsdMillions}M · SAM $${db.settings.marketConfig.samUsdMillions}M · SOM $${db.settings.marketConfig.somUsdMillions}M`,
  });
  saveDb(db);
  sendOk(res, { marketConfig: db.settings.marketConfig });
});

app.post('/api/admin/claim', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  if (db.users.some((u) => u.role === 'admin')) {
    sendError(res, 409, 'ADMIN_EXISTS', 'Tizimda administrator allaqachon mavjud.');
    return;
  }
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    sendError(res, 404, 'USER_NOT_FOUND', 'Foydalanuvchi topilmadi.');
    return;
  }
  user.role = 'admin';
  user.updatedAt = new Date().toISOString();
  recordAudit(db, {
    actorId: user.id,
    actorEmail: user.email,
    action: 'ADMIN_CLAIMED',
    targetType: 'user',
    targetId: user.id,
    details: 'Birinchi administrator huquqi biriktirildi',
  });
  saveDb(db);
  sendOk(res, { user: toPublicUser(db, user) });
});

app.get('/api/admin/dashboard', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const totalRevenueUzs = db.payments
    .filter((p) => p.status === 'approved')
    .reduce((sum, p) => sum + p.amountUzs, 0);
  sendOk(res, {
    stats: {
      totalUsers: db.users.length,
      totalDocuments: db.documents.length,
      pendingPayments: db.payments.filter((p) => p.status === 'pending').length,
      totalRevenueUzs,
      highRiskDocuments: db.documents.filter((d) => d.riskLevel === 'high').length,
      proAndBusinessUsers: db.users.filter((u) => u.planCode !== 'free').length,
    },
    recentUsers: db.users.slice(-8).reverse().map((u) => toPublicUser(db, u)),
    recentPayments: db.payments.slice(0, 8),
  });
});

app.get('/api/admin/analytics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const byCategory: Record<string, number> = {};
  for (const d of db.documents) {
    byCategory[d.category] = (byCategory[d.category] ?? 0) + 1;
  }

  // Last 7 days series for dual-curve overview chart
  const dayNames = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
  const weeklySeries = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - i);
    const next = new Date(day);
    next.setDate(day.getDate() + 1);
    const docsCount = db.documents.filter((d) => {
      const t = new Date(d.createdAt).getTime();
      return t >= day.getTime() && t < next.getTime();
    }).length;
    const usersCount = db.users.filter((u) => {
      const t = new Date(u.createdAt).getTime();
      return t >= day.getTime() && t < next.getTime();
    }).length;
    weeklySeries.push({
      label: dayNames[day.getDay()],
      analyses: docsCount,
      users: usersCount,
    });
  }

  // Last 6 months series for bar chart
  const monthNames = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
  const monthlySeries = [];
  for (let i = 5; i >= 0; i--) {
    const mDate = new Date();
    mDate.setDate(1);
    mDate.setMonth(mDate.getMonth() - i);
    const y = mDate.getUTCFullYear();
    const m = mDate.getUTCMonth();
    const docsCount = db.documents.filter((d) => {
      const t = new Date(d.createdAt);
      return t.getUTCFullYear() === y && t.getUTCMonth() === m;
    }).length;
    const revenueUzs = db.payments
      .filter((p) => {
        if (p.status !== 'approved') return false;
        const t = new Date(p.createdAt);
        return t.getUTCFullYear() === y && t.getUTCMonth() === m;
      })
      .reduce((sum, p) => sum + p.amountUzs, 0);
    monthlySeries.push({
      label: monthNames[m],
      analyses: docsCount,
      revenueUzs,
    });
  }

  sendOk(res, {
    byRisk: {
      high: db.documents.filter((d) => d.riskLevel === 'high').length,
      medium: db.documents.filter((d) => d.riskLevel === 'medium').length,
      low: db.documents.filter((d) => d.riskLevel === 'low').length,
    },
    byCategory: Object.entries(byCategory).map(([name, count]) => ({ name, count })),
    byPlan: {
      free: db.users.filter((u) => u.planCode === 'free').length,
      pro: db.users.filter((u) => u.planCode === 'pro').length,
      business: db.users.filter((u) => u.planCode === 'business').length,
    },
    weeklySeries,
    monthlySeries,
    marketConfig: db.settings.marketConfig,
  });
});

app.get('/api/admin/users', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  sendOk(res, {
    users: db.users.map((u) => toPublicUser(db, u)),
  });
});

app.patch('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    sendError(res, 404, 'USER_NOT_FOUND', 'Foydalanuvchi topilmadi.');
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.planCode === 'free' || body.planCode === 'pro' || body.planCode === 'business') {
    target.planCode = body.planCode;
  }
  if (typeof body.isBlocked === 'boolean') {
    target.isBlocked = body.isBlocked;
  }
  if (body.role === 'user' || body.role === 'admin') {
    target.role = body.role;
  }
  if (typeof body.emailVerified === 'boolean') {
    target.emailVerified = body.emailVerified;
  }
  target.updatedAt = new Date().toISOString();
  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? 'open-admin',
    action: 'ADMIN_USER_UPDATED',
    targetType: 'user',
    targetId: target.id,
    details: `Foydalanuvchi yangilandi (${target.email})`,
  });
  saveDb(db);
  sendOk(res, { user: toPublicUser(db, target) });
});

app.get('/api/admin/payments', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  sendOk(res, { payments: db.payments });
});

app.patch('/api/admin/payments/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    sendError(res, 404, 'PAYMENT_NOT_FOUND', 'To‘lov topilmadi.');
    return;
  }
  const status = req.body?.status;
  if (status !== 'approved' && status !== 'rejected') {
    sendError(res, 400, 'INVALID_STATUS', 'Holat approved yoki rejected bo‘lishi kerak.');
    return;
  }
  payment.status = status;
  payment.updatedAt = new Date().toISOString();
  if (status === 'approved') {
    const user = db.users.find((u) => u.id === payment.userId);
    if (user) {
      user.planCode = payment.planCode;
      user.updatedAt = payment.updatedAt;
    }
  }
  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? 'open-admin',
    action: status === 'approved' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
    targetType: 'payment',
    targetId: payment.id,
    details: `${payment.referenceCode} (${payment.userEmail}) — ${status}`,
  });
  saveDb(db);
  sendOk(res, { payment });
});

app.patch('/api/admin/plans/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const plan = db.plans.find((p) => p.id === req.params.id);
  if (!plan) {
    sendError(res, 404, 'PLAN_NOT_FOUND', 'Tarif topilmadi.');
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.priceMonthlyUzs === 'number' && body.priceMonthlyUzs >= 0) {
    plan.priceMonthlyUzs = body.priceMonthlyUzs;
  }
  if (typeof body.monthlyLimit === 'number' && body.monthlyLimit >= 1) {
    plan.monthlyLimit = body.monthlyLimit;
  }
  saveDb(db);
  sendOk(res, { plan });
});

app.get('/api/admin/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const { adminPasswordHash, ...publicSettings } = db.settings;
  sendOk(res, {
    settings: publicSettings,
    passwordProtected: Boolean(adminPasswordHash),
  });
});

app.patch('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  db.settings = {
    ...db.settings,
    ...(typeof body.cardNumber === 'string' ? { cardNumber: body.cardNumber.trim() } : {}),
    ...(typeof body.cardHolder === 'string' ? { cardHolder: body.cardHolder.trim() } : {}),
    ...(typeof body.bankDetails === 'string' ? { bankDetails: body.bankDetails.trim() } : {}),
    ...(typeof body.supportEmail === 'string' ? { supportEmail: body.supportEmail.trim() } : {}),
    ...(typeof body.supportPhone === 'string' ? { supportPhone: body.supportPhone.trim() } : {}),
    ...(typeof body.allowRegistrations === 'boolean'
      ? { allowRegistrations: body.allowRegistrations }
      : {}),
    ...(typeof body.snowEnabled === 'boolean' ? { snowEnabled: body.snowEnabled } : {}),
    ...(typeof body.telegramBotUsername === 'string'
      ? {
          telegramBotUsername: body.telegramBotUsername
            .trim()
            .replace(/^@+/, '')
            .replace(/[^a-zA-Z0-9_]/g, '')
            .slice(0, 64),
        }
      : {}),
  };
  recordAudit(db, {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? db.settings.adminUsername,
    action: 'SETTINGS_UPDATED',
    targetType: 'settings',
    targetId: 'global',
    details: 'Platforma sozlamalari yangilandi',
  });
  saveDb(db);
  const { adminPasswordHash, ...publicSettings } = db.settings;
  sendOk(res, { settings: publicSettings, passwordProtected: Boolean(adminPasswordHash) });
});

app.get('/api/admin/telegram/status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  sendOk(res, {
    status: getTelegramStatus(),
    telegramBotUsername: db.settings.telegramBotUsername || '',
  });
});

app.post('/api/admin/telegram/test', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  const result = await sendTelegramTestMessage();
  if (!result.ok) {
    sendError(
      res,
      400,
      'TELEGRAM_TEST_FAILED',
      result.description || 'Telegram botga test xabar yuborib bo‘lmadi.'
    );
    return;
  }
  sendOk(res, { sent: true, message: 'Test xabar Telegram adminga yuborildi!' });
});

app.post('/api/admin/telegram/set-webhook', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const originFromBody = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl.trim() : '';
  const appUrl = (originFromBody || process.env.APP_URL || '').replace(/\/+$/, '');
  if (!appUrl || !/^https:\/\//i.test(appUrl)) {
    sendError(
      res,
      400,
      'INVALID_WEBHOOK_URL',
      'Telegram webhook uchun https:// bilan boshlanadigan sayt manzilini kiriting.'
    );
    return;
  }
  const webhookUrl = `${appUrl}/api/telegram/webhook`;
  const result = await registerTelegramWebhook(webhookUrl);
  if (!result.ok) {
    sendError(
      res,
      400,
      'TELEGRAM_WEBHOOK_FAILED',
      result.description || 'Webhookni ulab bo‘lmadi.'
    );
    return;
  }
  sendOk(res, { webhookUrl, message: 'Telegram webhook muvaffaqiyatli ulandi!' });
});

app.get('/api/admin/audit-logs', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  sendOk(res, { logs: db.auditLogs.slice(0, 100) });
});

// JSON 404 for unknown /api routes (never serve HTML)
app.all('/api/*', (_req: Request, res: Response) => {
  sendError(res, 404, 'API_NOT_FOUND', 'So‘ralgan API manzili topilmadi.');
});

// ---------------------------------------------------------------------------
// Frontend Hosting (Vite dev middleware or built dist/) — skipped on Vercel
// ---------------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Ilova hali build qilinmagan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hujjat AI server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start Hujjat AI server:', err);
    process.exit(1);
  });
}

export { app };
export default app;
