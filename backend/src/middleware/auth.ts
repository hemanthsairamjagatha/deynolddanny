import { createMiddleware } from 'hono/factory';
import { verifyAccessToken } from '../services/jwt.js';
import type { Env } from '../types/bindings.js';

declare module 'hono' {
  interface ContextVariableMap {
    userId: string;
    userEmail: string;
    userRole: string;
    requestId: string;
  }
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies JWT signature (supporting dual-key rotation via JWT_SECRET_PREV) AND validates
 * against D1 `users.is_active` and `users.token_version` so revoked/deleted users are blocked immediately.
 * Rejects pre-MFA challenge tokens unless `allowMfaChallenge` is explicitly opted in (exclusively for `/api/auth/admin/mfa/verify`).
 */
async function authenticateToken(
  env: Env,
  token: string,
  opts: { allowMfaChallenge?: boolean } = {},
) {
  const payload = await verifyAccessToken(token, env.JWT_SECRET, env.JWT_SECRET_PREV);

  if (payload.purpose === 'mfa_challenge' && !opts.allowMfaChallenge) {
    throw new Error('MFA_CHALLENGE_ONLY');
  }

  const user = await env.DB
    .prepare(`SELECT id, email, role, is_active, token_version FROM users WHERE id = ?1 LIMIT 1`)
    .bind(payload.sub)
    .first<{
      id: string;
      email: string;
      role: string;
      is_active: number;
      token_version: number;
    }>();

  if (!user || user.is_active !== 1) {
    throw new Error('USER_INACTIVE_OR_MISSING');
  }

  // Fail-closed token_version check: missing or mismatched `ver` is always rejected
  if (typeof payload.ver !== 'number' || payload.ver !== user.token_version) {
    throw new Error('TOKEN_REVOKED');
  }

  return {
    sub: user.id,
    email: user.email,
    role: user.role,
    mfaVerified: payload.purpose !== 'mfa_challenge' && payload.mfa === true,
    purpose: payload.purpose ?? 'access',
  };
}

export const authRequired = createMiddleware(async (c, next) => {
  const env = c.env as Env;
  const token = extractBearerToken(c.req.header('Authorization'));

  if (!token) {
    return c.json(
      {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication token is missing.', status: 401 },
      },
      401,
    );
  }

  const reqPath = new URL(c.req.url).pathname;
  const allowMfaChallenge = reqPath === '/api/auth/admin/mfa/verify';

  try {
    const authUser = await authenticateToken(env, token, { allowMfaChallenge });
    c.set('userId', authUser.sub);
    c.set('userEmail', authUser.email);
    c.set('userRole', authUser.role);
    c.set('mfaVerified', authUser.mfaVerified);
  } catch (err) {
    const isChallengeBlocked = err instanceof Error && err.message === 'MFA_CHALLENGE_ONLY';
    return c.json(
      {
        success: false,
        error: {
          code: isChallengeBlocked ? 'MFA_REQUIRED' : 'UNAUTHORIZED',
          message: isChallengeBlocked
            ? 'Multi-factor authentication verification is required before accessing this endpoint.'
            : 'Authentication token is invalid, revoked, or has expired.',
          status: isChallengeBlocked ? 403 : 401,
        },
      },
      isChallengeBlocked ? 403 : 401,
    );
  }

  await next();
});

export const authOptional = createMiddleware(async (c, next) => {
  const env = c.env as Env;
  const token = extractBearerToken(c.req.header('Authorization'));

  if (token) {
    try {
      const authUser = await authenticateToken(env, token, { allowMfaChallenge: false });
      c.set('userId', authUser.sub);
      c.set('userEmail', authUser.email);
      c.set('userRole', authUser.role);
      c.set('mfaVerified', authUser.mfaVerified);
    } catch {
      // Invalid/revoked/pre-MFA token in optional mode falls back to guest
    }
  }

  await next();
});
