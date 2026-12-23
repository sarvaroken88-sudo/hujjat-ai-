import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { createId, getDb, saveDb } from './db.ts';
import type { UserRecord } from './types.ts';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);
const SECRET_FILE = IS_SERVERLESS
  ? path.join('/tmp', 'hujjat-data', '.auth-secret')
  : path.resolve(process.cwd(), 'data', '.auth-secret');
export const REFRESH_COOKIE_NAME = 'hujjat_refresh';
const ACCESS_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const REFRESH_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

let cachedSecret: string | null = null;

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  if (cachedSecret) return cachedSecret;

  try {
    const dir = path.dirname(SECRET_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
    cachedSecret = generated;
    return generated;
  } catch {
    const fallback = crypto.randomBytes(48).toString('hex');
    cachedSecret = fallback;
    return fallback;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

interface AccessTokenPayload {
  sub: string;
  role: 'user' | 'admin';
  email?: string;
  fullName?: string;
  planCode?: 'free' | 'pro' | 'business';
  iat: number;
  exp: number;
}

export function signAccessToken(
  user: Pick<UserRecord, 'id' | 'role'> & Partial<Pick<UserRecord, 'email' | 'fullName' | 'planCode'>>
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: user.id,
    role: user.role,
    email: user.email,
    fullName: user.fullName,
    planCode: user.planCode,
    iat: now,
    exp: now + ACCESS_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getAuthSecret())
      .update(`${header}.${body}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AccessTokenPayload;
    if (!payload.sub || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isSecureRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') return proto.split(',')[0].trim() === 'https';
  return req.secure;
}

export function setRefreshCookie(req: Request, res: Response, rawToken: string): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(REFRESH_TTL_MS / 1000)}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearRefreshCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function issueSessionTokens(
  req: Request,
  res: Response,
  user: UserRecord
): { accessToken: string; refreshToken: string } {
  const db = getDb();
  const accessToken = signAccessToken(user);
  const refreshToken = generateOpaqueToken();
  const tokenHash = sha256(refreshToken);

  // Prune expired sessions opportunistically
  const nowMs = Date.now();
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > nowMs);

  db.sessions.push({
    id: createId('ses'),
    userId: user.id,
    tokenHash,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(nowMs + REFRESH_TTL_MS).toISOString(),
  });
  saveDb(db);
  setRefreshCookie(req, res, refreshToken);
  return { accessToken, refreshToken };
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Tizimga kirish talab etiladi.',
      },
    });
    return;
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({
      success: false,
      error: {
        code: 'TOKEN_EXPIRED',
        message: 'Sessiya muddati tugagan. Iltimos, qayta kiring.',
      },
    });
    return;
  }

  const db = getDb();
  let user = db.users.find((u) => u.id === payload.sub);
  // On serverless hosts (/tmp resets across cold starts), recover verified session user from signed JWT claims.
  if (!user && IS_SERVERLESS && payload.email) {
    const nowIso = new Date().toISOString();
    user = {
      id: payload.sub,
      fullName: payload.fullName || payload.email.split('@')[0] || 'Foydalanuvchi',
      email: payload.email,
      companyName: null,
      passwordHash: '',
      role: payload.role === 'admin' ? 'admin' : 'user',
      planCode: payload.planCode || 'free',
      emailVerified: true,
      emailVerifyTokenHash: null,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      isBlocked: false,
      preferredDepth: 'standard',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };
    db.users.push(user);
    saveDb(db);
  }
  if (!user) {
    res.status(401).json({
      success: false,
      error: {
        code: 'USER_NOT_FOUND',
        message: 'Foydalanuvchi topilmadi.',
      },
    });
    return;
  }

  if (user.isBlocked) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ACCOUNT_BLOCKED',
        message: 'Sizning hisobingiz vaqtincha bloklangan.',
      },
    });
    return;
  }

  req.user = user;
  next();
}

export function signAdminPanelToken(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = { scope: 'admin_panel', iat: now, exp: now + ACCESS_TTL_SECONDS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyAdminPanelToken(token: string | undefined): boolean {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getAuthSecret())
      .update(`${header}.${body}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      scope?: string;
      exp?: number;
    };
    if (payload.scope !== 'admin_panel' || typeof payload.exp !== 'number') return false;
    return payload.exp >= Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  // Primary: admin panel login token issued by /api/admin/unlock.
  const adminTokenHeader = req.headers['x-admin-token'];
  const adminToken = typeof adminTokenHeader === 'string' ? adminTokenHeader.trim() : undefined;
  if (verifyAdminPanelToken(adminToken)) {
    next();
    return;
  }

  // Fallback: authenticated user with admin role.
  const bearer = extractBearerToken(req);
  if (bearer) {
    const payload = verifyAccessToken(bearer);
    if (payload && payload.role === 'admin') {
      const db = getDb();
      const user = db.users.find((u) => u.id === payload.sub && !u.isBlocked && u.role === 'admin');
      if (user) {
        req.user = user;
        next();
        return;
      }
    }
  }

  res.status(401).json({
    success: false,
    error: {
      code: 'ADMIN_LOCKED',
      message: 'Admin panelga kirish uchun login va parolni kiriting.',
    },
  });
}
