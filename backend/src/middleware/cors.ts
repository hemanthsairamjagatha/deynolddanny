import { createMiddleware } from 'hono/factory';
import type { Env } from '../types/bindings.js';

const ALLOWED_HEADERS =
  'Content-Type, Authorization, x-session-id, Idempotency-Key, X-Request-Id, X-CSRF-Token, X-Requested-With';
const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';

/**
 * Strict exact-origin CORS middleware.
 * Wildcard hosting suffixes (e.g. `*.pages.dev` or wildcard subdomains) are forbidden.
 */
export const cors = createMiddleware(async (c, next) => {
  const env = c.env as Env;
  const origin = c.req.header('Origin') ?? '';

  const exactAllowed = new Set<string>(
    [
      env.FRONTEND_URL,
      env.ADMIN_URL,
      'https://deynolddanny.com',
      'https://www.deynolddanny.com',
      'https://deynolddanny.co.in',
      'https://www.deynolddanny.co.in',
      'https://deynold-danny-backend.deynolddanny.workers.dev',
      ...(env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : []),
    ]
      .filter(Boolean)
      .map((u) => u.replace(/\/$/, '')),
  );

  const normalizedOrigin = origin.replace(/\/$/, '');
  const isLocalDevOrigin =
    (env.ENVIRONMENT === 'development' || !env.ENVIRONMENT) &&
    (/^http:\/\/localhost:\d+$/.test(normalizedOrigin) ||
      /^http:\/\/127\.0\.0\.1:\d+$/.test(normalizedOrigin));

  const isAllowed = !origin || exactAllowed.has(normalizedOrigin) || isLocalDevOrigin;

  if (c.req.method === 'OPTIONS') {
    if (origin && isAllowed) {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': ALLOWED_METHODS,
          'Access-Control-Allow-Headers': ALLOWED_HEADERS,
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        },
      });
    }
    return c.json(
      {
        success: false,
        error: { code: 'FORBIDDEN', message: 'Origin not permitted.', status: 403 },
      },
      403,
    );
  }

  if (origin && !isAllowed) {
    return c.json(
      {
        success: false,
        error: { code: 'FORBIDDEN', message: 'Origin not permitted.', status: 403 },
      },
      403,
    );
  }

  // Defense-in-depth CSRF protection: reject cross-site Fetch Metadata mutations
  // and unverified Originless / Referer-mismatched cookie-authenticated auth mutations.
  const method = c.req.method.toUpperCase();
  const isStateChanging = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const reqPath = c.req.path;
  const isExternalWebhook =
    reqPath === '/api/payments/webhook' || reqPath.startsWith('/api/webhooks/');
  const secFetchSite = (c.req.header('Sec-Fetch-Site') ?? '').trim().toLowerCase();

  if (
    isStateChanging &&
    !isExternalWebhook &&
    secFetchSite === 'cross-site' &&
    (!origin || !exactAllowed.has(normalizedOrigin))
  ) {
    return c.json(
      {
        success: false,
        error: { code: 'CSRF_BLOCKED', message: 'Cross-site state-changing request rejected.', status: 403 },
      },
      403,
    );
  }

  const isCookieAuthMutation =
    isStateChanging && (reqPath === '/api/auth/refresh' || reqPath === '/api/auth/logout');
  if (isCookieAuthMutation) {
    if (secFetchSite === 'cross-site') {
      return c.json(
        {
          success: false,
          error: { code: 'CSRF_BLOCKED', message: 'Cross-site authentication request rejected.', status: 403 },
        },
        403,
      );
    }

    const referer = c.req.header('Referer') ?? '';
    let refererOrigin = '';
    if (referer) {
      try {
        refererOrigin = new URL(referer).origin;
      } catch {
        refererOrigin = 'invalid';
      }
    }
    const isRefererAllowed =
      refererOrigin !== 'invalid' &&
      (!refererOrigin ||
        exactAllowed.has(refererOrigin) ||
        ((env.ENVIRONMENT === 'development' || !env.ENVIRONMENT) &&
          (/^http:\/\/localhost:\d+$/.test(refererOrigin) || /^http:\/\/127\.0\.0\.1:\d+$/.test(refererOrigin))));

    if (!isRefererAllowed) {
      return c.json(
        {
          success: false,
          error: { code: 'CSRF_BLOCKED', message: 'Untrusted Referer origin rejected.', status: 403 },
        },
        403,
      );
    }

    // If neither Origin nor Referer is supplied alongside a session cookie in prod/staging,
    // require a non-simple header (Content-Type: application/json or X-Requested-With) so form/navigation CSRF cannot fire.
    const cookieHeader = c.req.header('Cookie') ?? '';
    if (!origin && !referer && cookieHeader.includes('dd_refresh=')) {
      const ct = (c.req.header('Content-Type') ?? '').toLowerCase();
      const xrw = c.req.header('X-Requested-With');
      if (!ct.includes('application/json') && !xrw) {
        return c.json(
          {
            success: false,
            error: { code: 'CSRF_BLOCKED', message: 'Missing origin or CSRF header on cookie request.', status: 403 },
          },
          403,
        );
      }
    }
  }

  await next();

  if (origin && isAllowed) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Methods', ALLOWED_METHODS);
    c.header('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Vary', 'Origin');
  }
});
