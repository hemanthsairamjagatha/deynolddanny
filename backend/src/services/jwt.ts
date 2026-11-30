import { SignJWT, jwtVerify } from 'jose';
import type { Context } from 'hono';
import type { Env } from '../types/bindings.js';
import {
  ACCESS_TOKEN_EXPIRY,
  COOKIE_REFRESH_TOKEN,
  COOKIE_PATH,
  REFRESH_TOKEN_EXPIRY_SECONDS,
} from '../config/constants.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  ver?: number;
  mfa?: boolean;
  adminRole?: string;
  purpose?: 'access' | 'mfa_challenge';
}

/**
 * Signs a short-lived HS256 access token (15 minutes).
 */
export async function signAccessToken(payload: JwtPayload, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  const claims: Record<string, unknown> = {
    sub: payload.sub,
    email: payload.email,
    role: payload.role,
    ver: payload.ver ?? 1,
    purpose: payload.purpose ?? 'access',
  };
  if (typeof payload.mfa === 'boolean') claims.mfa = payload.mfa;
  if (payload.adminRole) claims.adminRole = payload.adminRole;

  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(payload.purpose === 'mfa_challenge' ? '5m' : ACCESS_TOKEN_EXPIRY)
    .setIssuer('deynold-danny')
    .sign(key);
}

/**
 * Signs an isolated 5-minute pre-MFA challenge token restricted exclusively to MFA completion.
 */
export async function signMfaChallengeToken(
  payload: Omit<JwtPayload, 'purpose' | 'mfa'>,
  secret: string,
): Promise<string> {
  return signAccessToken(
    {
      ...payload,
      mfa: false,
      purpose: 'mfa_challenge',
    },
    secret,
  );
}

/**
 * Verifies an access token against primary JWT_SECRET and optional rotation secret JWT_SECRET_PREV.
 * Pins HS256 algorithm explicitly. Throws on invalid/expired tokens.
 */
export async function verifyAccessToken(
  token: string,
  secret: string,
  prevSecret?: string,
): Promise<JwtPayload> {
  const key = new TextEncoder().encode(secret);
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: 'deynold-danny',
      algorithms: ['HS256'],
    });
    return payload as unknown as JwtPayload;
  } catch (err) {
    if (prevSecret && prevSecret.length >= 16) {
      const prevKey = new TextEncoder().encode(prevSecret);
      const { payload } = await jwtVerify(token, prevKey, {
        issuer: 'deynold-danny',
        algorithms: ['HS256'],
      });
      return payload as unknown as JwtPayload;
    }
    throw err;
  }
}

function buildCookieAttributes(c: Context<{ Bindings: Env }>, maxAge: number): string[] {
  const reqUrl = new URL(c.req.url);
  const isHttps =
    reqUrl.protocol === 'https:' ||
    c.req.header('x-forwarded-proto') === 'https';

  const env = c.env as Env;
  const originHeader = c.req.header('Origin');
  let isCrossSite = false;
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host;
      const forwardedHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
      const firstPartyHosts = new Set<string>(
        [
          reqUrl.host,
          forwardedHost,
          env.FRONTEND_URL ? new URL(env.FRONTEND_URL).host : '',
          env.ADMIN_URL ? new URL(env.ADMIN_URL).host : '',
          'deynolddanny.co.in',
          'www.deynolddanny.co.in',
          'deynolddanny.com',
          'www.deynolddanny.com',
        ].filter((h): h is string => Boolean(h)),
      );
      // Treat requests arriving from first-party domains (whether direct Custom Domain or same-origin proxy)
      // as first-party SameSite=Lax; only true cross-domain origins require SameSite=None.
      if (originHost !== reqUrl.host && !firstPartyHosts.has(originHost)) {
        isCrossSite = true;
      }
    } catch {
      isCrossSite = true;
    }
  }

  const attrs = ['HttpOnly', `Max-Age=${maxAge}`, `Path=${COOKIE_PATH}`];

  if (isHttps) {
    attrs.push('Secure');
    attrs.push(isCrossSite ? 'SameSite=None' : 'SameSite=Lax');
  } else {
    // Local plain-HTTP dev: SameSite=Lax without Secure so http://localhost preserves cookies
    attrs.push('SameSite=Lax');
  }

  return attrs;
}

/**
 * Sets an HttpOnly refresh-token cookie compatible with both same-origin BFF proxy (SameSite=Lax)
 * and explicit cross-origin HTTPS admin dashboards (SameSite=None; Secure).
 */
export function setRefreshCookie(c: Context<{ Bindings: Env }>, token: string): void {
  const attrs = buildCookieAttributes(c, REFRESH_TOKEN_EXPIRY_SECONDS);
  c.header('Set-Cookie', [`${COOKIE_REFRESH_TOKEN}=${token}`, ...attrs].join('; '));
}

/**
 * Clears the refresh-token cookie by setting Max-Age=0.
 */
export function clearRefreshCookie(c: Context<{ Bindings: Env }>): void {
  const attrs = buildCookieAttributes(c, 0);
  c.header('Set-Cookie', [`${COOKIE_REFRESH_TOKEN}=`, ...attrs].join('; '));
}

/**
 * Extracts the refresh token value from the Cookie header.
 */
export function getRefreshTokenFromCookie(c: Context): string | null {
  const cookieHeader = c.req.header('Cookie') ?? '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_REFRESH_TOKEN}=([^;]+)`));
  return match?.[1] ?? null;
}
