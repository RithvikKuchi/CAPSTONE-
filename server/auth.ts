import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, getAccountSummary } from './db';
import type { AccountSummary, AuthUser } from '../src/types';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionId?: number;
  activeAccount?: AccountSummary;
  isReadOnlyViewer?: boolean;
  linkId?: number;
}

const RATE_BUCKETS = new Map<string, { count: number; resetAt: number }>();

export function authRateLimit(maxRequests: number = 30, windowMs: number = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = RATE_BUCKETS.get(key);
    if (!bucket || bucket.resetAt < now) {
      RATE_BUCKETS.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' },
      });
    }
    next();
  };
}

export function sha256(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number, activeAccountId: number | null): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (user_id, token_hash, active_account_id, expires_at) VALUES (?, ?, ?, ?)').run(
    userId,
    sha256(token),
    activeAccountId,
    expiresAt
  );
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, req: Request, token: string) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https' || req.hostname === 'localhost';
  const parts = [
    `nc_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    isSecure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https' || req.hostname === 'localhost';
  const parts = [
    'nc_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isSecure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  const cookieToken = req.cookies?.nc_session;
  if (typeof cookieToken === 'string' && cookieToken.length > 10) {
    return cookieToken;
  }
  return null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  // Basic Origin/CSRF defense when authenticated purely via cookie on mutating requests
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasBearer && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.cookies?.nc_session) {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return res.status(403).json({ error: { code: 'CSRF_BLOCKED', message: 'Cross-origin mutation blocked.' } });
        }
      } catch {
        return res.status(403).json({ error: { code: 'CSRF_BLOCKED', message: 'Invalid origin.' } });
      }
    }
  }

  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please sign in to continue.' } });
  }

  const sess = db
    .prepare("SELECT * FROM sessions WHERE token_hash = ? AND expires_at > datetime('now')")
    .get(sha256(token)) as { id: number; user_id: number; active_account_id: number | null } | undefined;

  if (!sess) {
    // Also check ISO string expiry (SQLite datetime('now') uses space, ISO uses T)
    const fallback = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha256(token)) as
      | { id: number; user_id: number; active_account_id: number | null; expires_at: string }
      | undefined;
    if (!fallback || new Date(fallback.expires_at).getTime() <= Date.now()) {
      return res.status(401).json({ error: { code: 'SESSION_EXPIRED', message: 'Session expired. Please sign in again.' } });
    }
    return attachSession(req, res, next, fallback);
  }
  return attachSession(req, res, next, sess);
}

function attachSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  sess: { id: number; user_id: number; active_account_id: number | null }
) {
  const userRow = db
    .prepare('SELECT id, email, full_name, unique_id, avatar_path, email_verified, is_demo, created_at FROM users WHERE id = ?')
    .get(sess.user_id) as Record<string, unknown> | undefined;

  if (!userRow) {
    return res.status(401).json({ error: { code: 'USER_NOT_FOUND', message: 'Account not found.' } });
  }

  req.user = {
    id: Number(userRow.id),
    email: String(userRow.email),
    fullName: String(userRow.full_name),
    uniqueId: String(userRow.unique_id || ''),
    avatarUrl: userRow.avatar_path ? `/api/profile/avatar/${Number(userRow.id)}` : null,
    emailVerified: Boolean(userRow.email_verified),
    isDemo: Boolean(userRow.is_demo),
    createdAt: String(userRow.created_at),
  };
  req.sessionId = sess.id;
  req.isReadOnlyViewer = false;

  // Enforce ownership or view-only link check on requested account header or session active account
  const requestedHeader = req.headers['x-account-id'];
  let targetAccountId = sess.active_account_id;
  if (typeof requestedHeader === 'string' && /^\d+$/.test(requestedHeader)) {
    targetAccountId = Number(requestedHeader);
  }

  if (targetAccountId) {
    const acc = getAccountSummary(targetAccountId);
    if (acc && acc.userId === req.user.id) {
      req.activeAccount = acc;
    } else if (acc) {
      const link = db
        .prepare('SELECT id, owner_user_id FROM linked_accounts WHERE viewer_user_id = ? AND owner_account_id = ?')
        .get(req.user.id, acc.id) as { id: number; owner_user_id: number } | undefined;
      if (link) {
        const ownerRow = db.prepare('SELECT full_name FROM users WHERE id = ?').get(link.owner_user_id) as { full_name: string } | undefined;
        req.activeAccount = {
          ...acc,
          isViewOnly: true,
          linkId: Number(link.id),
          ownerUserId: Number(link.owner_user_id),
          ownerName: ownerRow?.full_name || acc.displayName,
        };
        req.isReadOnlyViewer = true;
        req.linkId = Number(link.id);
      }
    }
  }
  if (!req.activeAccount) {
    const first = db
      .prepare('SELECT id FROM accounts WHERE user_id = ? ORDER BY id ASC LIMIT 1')
      .get(req.user.id) as { id: number } | undefined;
    if (first) {
      req.activeAccount = getAccountSummary(first.id) ?? undefined;
    }
  }

  // Server-side enforcement for view-only linked accounts
  if (req.isReadOnlyViewer) {
    const fullPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+/g, '/');
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isAllowedMutation =
      (req.method === 'POST' && /^\/api\/(auth\/logout|accounts\/switch|accounts\/link|profile\/avatar)$/.test(fullPath)) ||
      (req.method === 'PUT' && /^\/api\/settings$/.test(fullPath)) ||
      (req.method === 'DELETE' && /^\/api\/(accounts\/linked\/\d+|profile\/avatar)$/.test(fullPath));

    if (isMutating && !isAllowedMutation) {
      return res.status(403).json({
        error: {
          code: 'READ_ONLY_LINK',
          message: 'This account is linked as view-only. You cannot modify or log data on it.',
        },
      });
    }
    if (/^\/api\/reports(\/|$)/.test(fullPath)) {
      return res.status(403).json({
        error: {
          code: 'READ_ONLY_REPORTS_RESTRICTED',
          message: 'Raw health reports are restricted for view-only linked accounts.',
        },
      });
    }
  }

  next();
}
