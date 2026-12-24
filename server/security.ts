import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.ts';
import { db } from './db.ts';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  preferred_language: string;
  preferred_currency: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  let str = input.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

export function signJwt(payload: Record<string, unknown>, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const data = `${header}.${body}`;
  const signature = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(signature)}`;
}

export function verifyJwt(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const data = `${header}.${body}`;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', config.jwtSecret).update(data).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(base64UrlDecode(body)) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== 'number' || parsed.exp < now) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createRefreshToken(userId: string): string {
  const raw = crypto.randomBytes(32).toString('base64url');
  const hash = hashToken(raw);
  const now = new Date();
  const expires = new Date(now.getTime() + config.refreshTokenTtlSeconds * 1000);
  db.prepare(
    `INSERT INTO refresh_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).run(hash, userId, expires.toISOString(), now.toISOString());
  return raw;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setRefreshCookie(res: Response, rawToken: string): void {
  const maxAge = config.refreshTokenTtlSeconds;
  res.setHeader(
    'Set-Cookie',
    `tripmate_rt=${encodeURIComponent(rawToken)}; Path=/api/v1/auth; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearRefreshCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `tripmate_rt=; Path=/api/v1/auth; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function verifyCookieCsrf(req: Request): boolean {
  const customHeader = req.header('X-Requested-With');
  if (customHeader === 'TripMate') return true;
  const origin = req.header('Origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = req.header('X-Forwarded-Host') || req.header('Host') || '';
    return originHost === forwardedHost;
  } catch {
    return false;
  }
}

function loadUserFromBearer(req: Request): AuthUser | undefined {
  const auth = req.header('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  const token = auth.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload || payload.typ !== 'access' || typeof payload.sub !== 'string') {
    return undefined;
  }
  const row = db
    .prepare(
      `SELECT id, name, email, role, preferred_language, preferred_currency FROM users WHERE id = ?`
    )
    .get(payload.sub) as AuthUser | undefined;
  return row;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = loadUserFromBearer(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = user;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  req.authUser = loadUserFromBearer(req);
  next();
}
