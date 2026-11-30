// =============================================================================
// DEYNOLD DANNY — Backend API Entry Point (Hono + Cloudflare Workers)
// =============================================================================

import { Hono } from 'hono';
import type { Env } from './types/bindings.js';
import type { EmailJob } from './types/api.js';
import { assertSafeRuntimeSecrets, resolveStorePolicy } from './config/policy.js';
import { resolveCashfreeConfig } from './services/cashfree.js';
import { cors } from './middleware/cors.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { setupErrorHandler } from './middleware/errorHandler.js';
import { adminAuth, requirePermission } from './middleware/adminAuth.js';
import { releaseExpiredReservations } from './services/stockEngine.cron.js';
import { processEmailQueue } from './queues/emailConsumer.js';

import auth from './routes/auth.js';
import products from './routes/products.js';
import categories from './routes/categories.js';
import cart from './routes/cart.js';
import checkout from './routes/checkout.js';
import payments from './routes/payments.js';
import orders from './routes/orders.js';
import wishlist from './routes/wishlist.js';
import users from './routes/users.js';
import search from './routes/search.js';
import newsletter from './routes/newsletter.js';
import contact from './routes/contact.js';
import coupons from './routes/coupons.js';
import shipping from './routes/shipping.js';
import webhooks from './routes/webhooks.js';
import storefront from './routes/storefront.js';
import publicMedia from './routes/media.js';
import publicReviews from './routes/reviews.js';
import publicAnalytics from './routes/analytics.js';
import admin from './routes/admin/index.js';

const app = new Hono<{ Bindings: Env }>();

// Enforce single canonical flagship domain: redirect browser page visits on *.workers.dev
// and apex/secondary hosts (deynolddanny.co.in, deynolddanny.com) to https://www.deynolddanny.co.in,
// and once BLOCK_WORKERS_DEV_API="true" is set after Cloudflare Custom Domain cutover,
// block direct *.workers.dev /api/* and /media/* bypasses of edge WAF rules (while leaving /health reachable).
app.use('*', async (c, next) => {
  if (c.env.ENVIRONMENT === 'production') {
    const url = new URL(c.req.url);
    const p = url.pathname;
    const reqHost = url.hostname.toLowerCase();
    const isWorkersDev = reqHost.endsWith('.workers.dev');

    if (
      isWorkersDev &&
      c.env.BLOCK_WORKERS_DEV_API === 'true' &&
      (p.startsWith('/api/') || p === '/api' || p.startsWith('/media/') || p === '/media')
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: 'DIRECT_ORIGIN_DISABLED',
            message: 'Direct workers.dev API access is disabled; use the flagship domain.',
            status: 403,
          },
        },
        403,
      );
    }

    const isSecondaryBrandHost =
      reqHost === 'deynolddanny.co.in' ||
      reqHost === 'deynolddanny.com' ||
      reqHost === 'www.deynolddanny.com';

    if (isWorkersDev || isSecondaryBrandHost) {
      const isBackendEndpoint =
        p.startsWith('/api/') ||
        p === '/api' ||
        p.startsWith('/media/') ||
        p === '/media' ||
        p.startsWith('/health') ||
        p === '/robots.txt';
      if (!isBackendEndpoint) {
        const targetBase = (c.env.FRONTEND_URL || 'https://www.deynolddanny.co.in').replace(/\/+$/, '');
        if (targetBase.startsWith('https://') && !targetBase.includes('.workers.dev')) {
          const targetHost = new URL(targetBase).hostname.toLowerCase();
          if (reqHost !== targetHost) {
            return c.redirect(`${targetBase}${url.pathname}${url.search}`, 301);
          }
        }
      }
    }
  }
  await next();
});

// Apply strict API security headers & exact-origin CORS to API, media, and health routes
app.use('/api/*', securityHeaders);
app.use('/api/*', cors);
app.use('/media/*', securityHeaders);
app.use('/media/*', cors);
app.use('/health*', securityHeaders);
app.use('/health*', cors);

// Request body size limits (mitigates oversized JSON / Zod DoS while permitting up to 15 MB video/media uploads)
app.use('/api/*', async (c, next) => {
  const method = c.req.method;
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    const contentLengthHeader = c.req.header('content-length');
    const contentLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
    const isUploadRoute =
      c.req.path.startsWith('/api/admin/media/library/upload') ||
      c.req.path.startsWith('/api/admin/media/upload') ||
      c.req.path.startsWith('/api/admin/uploads');
    const maxBytes = isUploadRoute ? 16 * 1024 * 1024 : 256 * 1024;
    let bodyTooLarge = Number.isFinite(contentLength) && contentLength > maxBytes;
    if (!bodyTooLarge && !isUploadRoute && !Number.isFinite(contentLength)) {
      try {
        const cloned = c.req.raw.clone();
        const buf = await cloned.arrayBuffer();
        if (buf.byteLength > maxBytes) {
          bodyTooLarge = true;
        }
      } catch {
        // Ignore stream clone failures; downstream parser will handle
      }
    }
    if (bodyTooLarge) {
      return c.json(
        {
          success: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds maximum allowed size (${isUploadRoute ? '16 MB' : '256 KB'}).`,
            status: 413,
          },
        },
        413,
      );
    }
  }
  await next();
});

// Runtime secret hygiene guard in staging/production
app.use('/api/*', async (c, next) => {
  const configIssues = assertSafeRuntimeSecrets(c.env);
  if (configIssues.length > 0 && c.env.ENVIRONMENT !== 'development') {
    console.error('[Config Guard] Blocked unsafe production config:', configIssues);
    return c.json(
      {
        success: false,
        error: {
          code: 'CONFIGURATION_ERROR',
          message: 'Service configuration incomplete for live environment.',
          status: 503,
        },
      },
      503,
    );
  }
  await next();
});

// ─── Health & Storefront Safe Config Endpoints ──────────────────────────────

app.get('/health', (c) => {
  return c.json({
    success: true,
    data: {
      status: 'ok',
      service: 'deynold-danny-api',
      environment: c.env.ENVIRONMENT ?? 'production',
      timestamp: new Date().toISOString(),
    },
  });
});

app.get('/health/deep', adminAuth, requirePermission('health.read', 'settings.write'), async (c) => {
  const issues = assertSafeRuntimeSecrets(c.env);
  let dbOk = false;
  let kvOk = false;

  try {
    const r = await c.env.DB.prepare(`SELECT 1 AS ok`).first<{ ok: number }>();
    dbOk = r?.ok === 1;
  } catch { }

  try {
    await c.env.CATALOG_KV.get('catalog:version', 'text');
    kvOk = true;
  } catch { }

  const ok = dbOk && kvOk && issues.length === 0;
  return c.json(
    {
      success: ok,
      data: {
        dbOk,
        kvOk,
        configIssues: issues,
        r2Bound: Boolean(c.env.MEDIA_BUCKET),
        queueBound: Boolean(c.env.EMAIL_QUEUE),
        shiprocketWebhookTokenSet: Boolean(c.env.SHIPROCKET_WEBHOOK_TOKEN),
      },
    },
    ok ? 200 : 503,
  );
});

app.get('/api/config/storefront', async (c) => {
  const policy = resolveStorePolicy(c.env);
  let dbSettings: Record<string, unknown> = {};
  try {
    const row = await c.env.DB
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first<{ settings_json: string }>();
    if (row?.settings_json) {
      dbSettings = JSON.parse(row.settings_json) as Record<string, unknown>;
    }
  } catch {
    // Fallback to env policy
  }

  const pickupPin = String(dbSettings.shiprocketPickupPincode || policy.shiprocketPickupPincode || '').trim();
  const cfConfig = resolveCashfreeConfig(c.env);
  const cashfreeEnabled = dbSettings.enableCashfree !== false && cfConfig.configured;
  const razorpayEnabled = Boolean(
    dbSettings.enableRazorpay !== false &&
      c.env.RAZORPAY_KEY_ID &&
      c.env.RAZORPAY_KEY_SECRET &&
      !c.env.RAZORPAY_KEY_ID.toLowerCase().includes('placeholder'),
  );
  const primaryGateway = dbSettings.primaryGateway === 'razorpay' ? 'razorpay' : 'cashfree';

  return c.json(
    {
      success: true,
      data: {
        currency: 'INR',
        freeShippingThresholdPaise: Number(
          dbSettings.freeShippingThresholdPaise ?? policy.freeShippingThresholdPaise,
        ),
        standardShippingPaise: Number(
          dbSettings.standardShippingPaise ?? policy.standardShippingPaise,
        ),
        taxInclusive:
          dbSettings.taxInclusive !== undefined ? Boolean(dbSettings.taxInclusive) : policy.taxInclusive,
        returnWindowDays: Number(dbSettings.returnWindowDays ?? policy.returnWindowDays),
        upiMaxPaise:
          dbSettings.upiMaxPaise !== undefined ? Number(dbSettings.upiMaxPaise) : policy.upiMaxPaise,
        panVerificationThresholdPaise:
          dbSettings.panVerificationThresholdPaise !== undefined
            ? Number(dbSettings.panVerificationThresholdPaise)
            : policy.panVerificationThresholdPaise,
        enableFitFinder:
          dbSettings.enableFitFinder !== undefined ? Boolean(dbSettings.enableFitFinder) : true,
        enableReviewsOnPdp:
          dbSettings.enableReviewsOnPdp !== undefined ? Boolean(dbSettings.enableReviewsOnPdp) : true,
        courierCheckEnabled: Boolean(
          pickupPin && c.env.SHIPROCKET_EMAIL && c.env.SHIPROCKET_PASSWORD,
        ),
        primaryGateway,
        cashfreeEnabled,
        cashfreeEnvironment: cfConfig.environment,
        razorpayEnabled,
        testFallbackEnabled:
          !policy.isProductionLike &&
          !cashfreeEnabled &&
          !razorpayEnabled &&
          (dbSettings.enableTestCheckout !== undefined
            ? Boolean(dbSettings.enableTestCheckout)
            : policy.allowTestCheckoutFallback),
      },
    },
    200,
    { 'Cache-Control': 'public, max-age=0, must-revalidate' },
  );
});

// ─── Public API Routes ──────────────────────────────────────────────────────

app.route('/api/auth', auth);
app.route('/api/products', products);
app.route('/api/categories', categories);
app.route('/api/cart', cart);
app.route('/api/checkout', checkout);
app.route('/api/payments', payments);
app.route('/api/orders', orders);
app.route('/api/wishlist', wishlist);
app.route('/api/users', users);
app.route('/api/search', search);
app.route('/api/newsletter', newsletter);
app.route('/api/contact', contact);
app.route('/api/coupons', coupons);
app.route('/api/shipping', shipping);
app.route('/api/webhooks', webhooks);
app.route('/api/storefront', storefront);
app.route('/media', publicMedia);
app.route('/api/media/file', publicMedia);
app.route('/api/media', publicMedia);
app.route('/api/reviews', publicReviews);
app.route('/api/analytics', publicAnalytics);

// ─── Protected Admin API Routes ─────────────────────────────────────────────

app.route('/api/admin', admin);

// ─── Unified Cloudflare Workers Static Assets (Storefront + /admin SPA) ─────

const STOREFRONT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://sdk.cashfree.com https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://www.deynolddanny.co.in https://api.cashfree.com https://sandbox.cashfree.com https://sdk.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com https://*.cashfree.com https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com",
  "frame-src 'self' https://api.cashfree.com https://sandbox.cashfree.com https://sdk.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com https://*.cashfree.com https://api.razorpay.com https://checkout.razorpay.com",
  "form-action 'self' https://api.cashfree.com https://sandbox.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com https://*.cashfree.com https://api.razorpay.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

const ADMIN_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://www.deynolddanny.co.in",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const STOREFRONT_HTML_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(self "https://api.cashfree.com" "https://sandbox.cashfree.com" "https://sdk.cashfree.com" "https://payments.cashfree.com" "https://payments-test.cashfree.com" "https://checkout.razorpay.com")',
  'Content-Security-Policy': STOREFRONT_CSP,
};

const ADMIN_HTML_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy': ADMIN_CSP,
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

function applyStorefrontSecurityHeaders(headers: Headers): Headers {
  for (const [k, v] of Object.entries(STOREFRONT_HTML_HEADERS)) {
    headers.set(k, v);
  }
  return headers;
}

const RESERVED_REDIRECT_SOURCES = [
  '/api',
  '/admin',
  '/media',
  '/checkout',
  '/cart',
  '/account',
  '/login',
  '/signup',
  '/orders',
  '/track',
  '/wishlist',
  '/search',
  '/legal',
  '/robots.txt',
  '/sitemap.xml',
];

function isReservedRedirectSource(path: string): boolean {
  const clean = path.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/') return true;
  return RESERVED_REDIRECT_SOURCES.some((p) => clean === p || clean.startsWith(`${p}/`));
}

function isSafeRedirectTarget(target: string): boolean {
  const trimmed = target.trim();
  if (!trimmed || /[\r\n\x00-\x1f\x7f\\]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\') && !trimmed.includes('\\');
  }
  try {
    const parsed = new URL(trimmed);
    const allowedHosts = new Set([
      'deynolddanny.co.in',
      'www.deynolddanny.co.in',
      'deynolddanny.com',
      'www.deynolddanny.com',
    ]);
    return parsed.protocol === 'https:' && allowedHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function serveAdminSpa(c: any) {
  if (!c.env.ASSETS) return c.notFound();
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/admin/assets/')) {
    const assetRes = await c.env.ASSETS.fetch(c.req.raw);
    const headers = new Headers(assetRes.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (assetRes.status === 200) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }
    return new Response(assetRes.body, { status: assetRes.status, headers });
  }
  const indexRes = await c.env.ASSETS.fetch(new Request(new URL('/admin/index.html', url.origin)));
  const headers = new Headers(indexRes.headers);
  for (const [k, v] of Object.entries(ADMIN_HTML_HEADERS)) headers.set(k, v);
  return new Response(indexRes.body, { status: indexRes.status, headers });
}

app.get('/admin', serveAdminSpa);
app.get('/admin/*', serveAdminSpa);

const ALIAS_TO_CANONICAL_CATEGORY: Record<string, string> = {
  abiti: 'tailoring',
  camicie: 'shirts',
  capispalla: 'overcoats',
  maglieria: 'knitwear',
  pantaloni: 'trousers',
  scarpe: 'footwear',
  accessori: 'accessories',
  borse: 'accessories',
  felpe: 'knitwear',
  outerwear: 'overcoats',
  coats: 'overcoats',
  suits: 'tailoring',
  sweaters: 'knitwear',
  jackets: 'denim-sweatshirts',
  'denim-jackets': 'denim-sweatshirts',
  'leather-jackets': 'overcoats',
  't-shirts': 'polo-t-shirts',
};

const NON_CANONICAL_CATEGORY_SLUGS = new Set(Object.keys(ALIAS_TO_CANONICAL_CATEGORY));

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlText(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function enrichLiveShellHtml(
  html: string,
  meta: {
    title: string;
    description: string;
    canonicalUrl: string;
    ogImageUrl?: string;
    noindex?: boolean;
    jsonLd?: Array<Record<string, unknown>>;
  },
): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeCanonical = escapeHtmlAttr(meta.canonicalUrl);
  const robotsValue = meta.noindex ? 'noindex, nofollow' : 'index, follow';

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${robotsValue}" />`)
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${safeCanonical}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${safeDesc}" />`)
    .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${safeCanonical}" />`)
    .replace(/<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:alt" content="${safeTitle}" />`)
    .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${safeTitle}" />`)
    .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${safeDesc}" />`)
    .replace(/<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image:alt" content="${safeTitle}" />`);

  if (meta.ogImageUrl) {
    const safeImg = escapeHtmlAttr(meta.ogImageUrl);
    out = out
      .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeImg}" />`)
      .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${safeImg}" />`);
  }

  if (meta.jsonLd && meta.jsonLd.length > 0) {
    const scripts = meta.jsonLd
      .map((item) => `<script type="application/ld+json">${JSON.stringify(item).replace(/</g, '\\u003c')}</script>`)
      .join('\n');
    out = out.replace('</head>', `${scripts}\n</head>`);
  }

  return out;
}

function resolveCanonicalSiteOrigin(env: Env): string {
  const raw = (env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
  if (raw.startsWith('https://') && !raw.includes('.workers.dev')) {
    return raw;
  }
  return 'https://www.deynolddanny.co.in';
}

// ─── Environment-Aware Dynamic /robots.txt ───────────────────────────────────
app.get('/robots.txt', async (c) => {
  const reqHost = new URL(c.req.url).hostname;
  if (c.env.ENVIRONMENT === 'staging' || reqHost.endsWith('.workers.dev')) {
    return new Response(['User-agent: *', 'Disallow: /', ''].join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  const siteOrigin = resolveCanonicalSiteOrigin(c.env);
  const defaultDisallows = [
    '/api/',
    '/admin',
    '/admin/',
    '/account',
    '/account/',
    '/cart',
    '/checkout',
    '/checkout/',
    '/wishlist',
    '/search',
    '/orders/',
    '/track',
    '/login',
    '/signup',
    '/products/live',
    '/categories/live',
    '/collections/live',
    '/pages/live',
  ];

  const disallowSet = new Set<string>(defaultDisallows);
  try {
    const row = await c.env.DB
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first<{ settings_json: string }>();
    if (row?.settings_json) {
      const parsed = JSON.parse(row.settings_json) as { robotsDisallowPaths?: unknown };
      if (Array.isArray(parsed.robotsDisallowPaths)) {
        for (const p of parsed.robotsDisallowPaths) {
          if (typeof p === 'string' && p.trim().startsWith('/')) {
            disallowSet.add(p.trim());
          }
        }
      }
    }
  } catch {
    // Fallback to default disallows
  }

  const body = [
    'User-agent: *',
    'Allow: /',
    ...Array.from(disallowSet).map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${siteOrigin}/sitemap.xml`,
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
});

// ─── Live-Enriched /sitemap.xml (Static Build + Dynamic D1 Catalog/CMS) ──────
app.get('/sitemap.xml', async (c) => {
  const siteOrigin = resolveCanonicalSiteOrigin(c.env);
  let baseXml = '';
  if (c.env.ASSETS) {
    try {
      const staticRes = await c.env.ASSETS.fetch(new Request(new URL('/sitemap.xml', c.req.url)));
      if (staticRes.status === 200) {
        baseXml = await staticRes.text();
      }
    } catch {
      // Fallback to D1-compiled sitemap below
    }
  }

  const existingLocs = new Set<string>();
  const locRegex = /<loc>([^<]+)<\/loc>/g;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(baseXml)) !== null) {
    existingLocs.add(match[1].trim());
  }

  const extraUrls: Array<{ loc: string; changefreq: string; priority: string }> = [];
  const pushUrl = (path: string, changefreq: string, priority: string) => {
    const clean = path === '/' ? '/' : path.replace(/\/+$/, '');
    const loc = `${siteOrigin}${clean.startsWith('/') ? '' : '/'}${clean}`;
    if (existingLocs.has(loc)) return;
    existingLocs.add(loc);
    extraUrls.push({ loc, changefreq, priority });
  };

  if (!baseXml) {
    for (const p of [
      '/',
      '/about',
      '/categories',
      '/collections',
      '/size-guide',
      '/contact',
      '/legal/privacy-policy',
      '/legal/shipping-returns',
      '/legal/terms',
      '/legal/cookie-policy',
    ]) {
      pushUrl(p, p === '/' ? 'daily' : 'monthly', p === '/' ? '1.0' : '0.7');
    }
  }

  try {
    const [prodRows, catRows, colRows, pageRows] = await Promise.all([
      c.env.DB.prepare(`SELECT slug FROM products WHERE is_active = 1`).all<{ slug: string }>(),
      c.env.DB.prepare(`SELECT slug FROM categories WHERE is_active = 1`).all<{ slug: string }>(),
      c.env.DB.prepare(`SELECT slug FROM collections WHERE is_active = 1`).all<{ slug: string }>(),
      c.env.DB
        .prepare(`SELECT slug, is_system_route FROM cms_pages WHERE status = 'published' AND is_system_route = 0`)
        .all<{ slug: string; is_system_route: number }>(),
    ]);

    for (const cat of catRows.results ?? []) {
      const s = (cat.slug || '').toLowerCase().trim();
      if (s && s !== 'live' && !NON_CANONICAL_CATEGORY_SLUGS.has(s)) {
        pushUrl(`/categories/${encodeURIComponent(s)}`, 'weekly', '0.8');
      }
    }
    for (const col of colRows.results ?? []) {
      const s = (col.slug || '').toLowerCase().trim();
      if (s && s !== 'live') {
        pushUrl(`/collections/${encodeURIComponent(s)}`, 'weekly', '0.8');
      }
    }
    for (const prod of prodRows.results ?? []) {
      const s = (prod.slug || '').toLowerCase().trim();
      if (s && s !== 'live') {
        pushUrl(`/products/${encodeURIComponent(s)}`, 'weekly', '0.9');
      }
    }
    for (const pg of pageRows.results ?? []) {
      const s = (pg.slug || '').toLowerCase().trim();
      if (s && s !== 'live') {
        pushUrl(`/pages/${encodeURIComponent(s)}`, 'monthly', '0.6');
      }
    }
  } catch {
    // Non-fatal if D1 unavailable
  }

  const extraNodes = extraUrls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXmlText(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
    )
    .join('\n');

  const finalXml = baseXml && baseXml.includes('</urlset>')
    ? extraNodes
      ? baseXml.replace('</urlset>', `${extraNodes}\n</urlset>`)
      : baseXml
    : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${extraNodes}\n</urlset>\n`;

  return new Response(finalXml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=900',
    },
  });
});

app.get('*', async (c, next) => {
  const path = c.req.path;
  if (!c.env.ASSETS || path.startsWith('/api/') || path.startsWith('/media/') || path.startsWith('/health')) {
    return next();
  }

  const cleanPath = path.replace(/\/+$/, '') || '/';

  // Prevent direct indexing or Soft-404 access to internal dynamic shell templates
  if (
    cleanPath === '/products/live' ||
    cleanPath === '/categories/live' ||
    cleanPath === '/collections/live' ||
    cleanPath === '/pages/live'
  ) {
    const notFoundRes = await c.env.ASSETS.fetch(new Request(new URL('/404.html', c.req.url)));
    const headers = applyStorefrontSecurityHeaders(new Headers(notFoundRes.headers));
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(notFoundRes.body, { status: 404, headers });
  }

  // 1. Resolve active D1 SEO redirects FIRST (skipping reserved system/auth/checkout paths)
  if (cleanPath !== '/' && !isReservedRedirectSource(cleanPath)) {
    try {
      const redirect = await c.env.DB
        .prepare(
          `SELECT id, target_path, status_code FROM cms_redirects WHERE source_path = ?1 AND is_active = 1 LIMIT 1`,
        )
        .bind(cleanPath)
        .first<{ id: string; target_path: string; status_code: number }>();

      if (redirect && isSafeRedirectTarget(redirect.target_path)) {
        c.executionCtx.waitUntil(
          c.env.DB.prepare(`UPDATE cms_redirects SET hits = hits + 1 WHERE id = ?1`).bind(redirect.id).run().catch(() => {}),
        );
        return c.redirect(redirect.target_path, (redirect.status_code === 302 ? 302 : 301) as 301 | 302);
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Bare /products and /product index redirects: route visitors cleanly to /categories
  if (cleanPath === '/products' || cleanPath === '/product') {
    return c.redirect('/categories', 301);
  }

  // Handle singular /product/:id by redirecting to canonical /products/:id
  const singularProductMatch = /^\/product\/([a-z0-9_-]+)$/i.exec(cleanPath);
  if (singularProductMatch) {
    return c.redirect(`/products/${singularProductMatch[1]}`, 301);
  }

  // Handle direct product ID paths (e.g. /prod_...) by redirecting to canonical /products/:id
  const directProductMatch = /^\/(prod_[a-z0-9_]+)$/i.exec(cleanPath);
  if (directProductMatch) {
    return c.redirect(`/products/${directProductMatch[1]}`, 301);
  }

  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  if (assetRes.status !== 404) {
    const ct = (assetRes.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      const headers = applyStorefrontSecurityHeaders(new Headers(assetRes.headers));
      const isPrivateHtml =
        cleanPath === '/cart' ||
        cleanPath === '/wishlist' ||
        cleanPath === '/search' ||
        cleanPath === '/login' ||
        cleanPath === '/signup' ||
        cleanPath === '/track' ||
        cleanPath.startsWith('/checkout') ||
        cleanPath.startsWith('/account') ||
        cleanPath.startsWith('/orders');
      if (isPrivateHtml) {
        headers.set('X-Robots-Tag', 'noindex, nofollow');
        headers.set('Cache-Control', 'no-store, private');
      } else {
        headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      }
      return new Response(assetRes.body, { status: assetRes.status, headers });
    }
    const headers = new Headers(assetRes.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    if (cleanPath.startsWith('/_astro/') || cleanPath.startsWith('/admin/assets/')) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (
      cleanPath.startsWith('/images/') ||
      cleanPath.startsWith('/fonts/') ||
      cleanPath === '/hero-runway-cinema.mp4' ||
      cleanPath.startsWith('/hero-banner.') ||
      cleanPath === '/logo.png' ||
      cleanPath === '/favicon.svg'
    ) {
      headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    }
    return new Response(assetRes.body, { status: assetRes.status, headers });
  }

  // Serve static checkout confirmation shell for path-param links (/checkout/confirmation/:orderId)
  if (/^\/checkout\/confirmation\/[^/]+$/i.test(cleanPath)) {
    const confirmRes = await c.env.ASSETS.fetch(
      new Request(new URL('/checkout/confirmation/index.html', c.req.url)),
    );
    if (confirmRes.status === 200) {
      const headers = applyStorefrontSecurityHeaders(new Headers(confirmRes.headers));
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      headers.set('Cache-Control', 'no-store, private');
      return new Response(confirmRes.body, { status: 200, headers });
    }
  }

  // Dynamic live-shell routing for products, categories, collections, and custom CMS pages created in Admin OS
  const siteOrigin = resolveCanonicalSiteOrigin(c.env);
  try {
    const productMatch = /^\/products\/([a-z0-9_-]+)$/i.exec(cleanPath);
    if (productMatch) {
      const liveProd = await c.env.DB
        .prepare(
          `SELECT id, slug, sku_prefix, title, description, material, price_paise, default_img, badge
           FROM products WHERE (slug = ?1 OR id = ?1) AND is_active = 1 LIMIT 1`,
        )
        .bind(productMatch[1])
        .first<{
          id: string;
          slug: string;
          sku_prefix: string;
          title: string;
          description: string | null;
          material: string | null;
          price_paise: number;
          default_img: string;
          badge: string | null;
        }>();
      if (liveProd) {
        const shellRes = await c.env.ASSETS.fetch(new Request(new URL('/products/live/index.html', c.req.url)));
        if (shellRes.status === 200) {
          const rawHtml = await shellRes.text();
          const canonicalUrl = `${siteOrigin}/products/${liveProd.slug}`;
          const ogImg = liveProd.default_img?.startsWith('http')
            ? liveProd.default_img
            : `${siteOrigin}${liveProd.default_img?.startsWith('/') ? '' : '/'}${liveProd.default_img || 'hero-banner.jpg'}`;
          const pageTitle = `${liveProd.title} | DEYNOLD DANNY`;
          const pageDesc =
            liveProd.description ||
            `Shop ${liveProd.title} from the DEYNOLD DANNY online flagship. Handcrafted in India with complimentary express shipping.`;
          const priceRupees = Math.round((liveProd.price_paise || 0) / 100);
          const enriched = enrichLiveShellHtml(rawHtml, {
            title: pageTitle,
            description: pageDesc,
            canonicalUrl,
            ogImageUrl: ogImg,
            noindex: false,
            jsonLd: [
              {
                '@context': 'https://schema.org',
                '@type': 'Product',
                name: liveProd.title,
                image: [ogImg],
                description: pageDesc,
                sku: liveProd.sku_prefix || liveProd.id,
                url: canonicalUrl,
                ...(liveProd.material ? { material: liveProd.material } : {}),
                brand: { '@type': 'Brand', name: 'DEYNOLD DANNY' },
                offers: {
                  '@type': 'Offer',
                  url: canonicalUrl,
                  priceCurrency: 'INR',
                  price: priceRupees,
                  availability:
                    liveProd.badge === 'SOLD OUT'
                      ? 'https://schema.org/OutOfStock'
                      : 'https://schema.org/InStock',
                  itemCondition: 'https://schema.org/NewCondition',
                },
              },
              {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
                  { '@type': 'ListItem', position: 2, name: 'Categories', item: `${siteOrigin}/categories` },
                  { '@type': 'ListItem', position: 3, name: liveProd.title, item: canonicalUrl },
                ],
              },
            ],
          });
          const headers = applyStorefrontSecurityHeaders(new Headers(shellRes.headers));
          headers.set('Content-Type', 'text/html; charset=utf-8');
          return new Response(enriched, { status: 200, headers });
        }
      }
    }

    const categoryMatch = /^\/categories\/([a-z0-9_-]+)$/i.exec(cleanPath);
    if (categoryMatch) {
      const liveCat = await c.env.DB
        .prepare(`SELECT id, slug, title, subtitle, image_url FROM categories WHERE (slug = ?1 OR id = ?1) AND is_active = 1 LIMIT 1`)
        .bind(categoryMatch[1])
        .first<{ id: string; slug: string; title: string; subtitle: string | null; image_url: string | null }>();
      if (liveCat) {
        const shellRes = await c.env.ASSETS.fetch(new Request(new URL('/categories/live/index.html', c.req.url)));
        if (shellRes.status === 200) {
          const rawHtml = await shellRes.text();
          const lowerSlug = liveCat.slug.toLowerCase();
          const canonicalSlug = ALIAS_TO_CANONICAL_CATEGORY[lowerSlug] || liveCat.slug;
          const isAlias = Boolean(ALIAS_TO_CANONICAL_CATEGORY[lowerSlug]);
          const canonicalUrl = `${siteOrigin}/categories/${canonicalSlug}`;
          const ogImg = liveCat.image_url?.startsWith('http')
            ? liveCat.image_url
            : `${siteOrigin}${liveCat.image_url?.startsWith('/') ? '' : '/'}${liveCat.image_url || 'hero-banner.jpg'}`;
          const pageTitle = `${liveCat.title} | DEYNOLD DANNY`;
          const pageDesc =
            liveCat.subtitle ||
            `Explore ${liveCat.title} in the DEYNOLD DANNY luxury collection. Handcrafted in India.`;
          const enriched = enrichLiveShellHtml(rawHtml, {
            title: pageTitle,
            description: pageDesc,
            canonicalUrl,
            ogImageUrl: ogImg,
            noindex: isAlias,
            jsonLd: [
              {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
                  { '@type': 'ListItem', position: 2, name: 'Categories', item: `${siteOrigin}/categories` },
                  { '@type': 'ListItem', position: 3, name: liveCat.title, item: canonicalUrl },
                ],
              },
            ],
          });
          const headers = applyStorefrontSecurityHeaders(new Headers(shellRes.headers));
          headers.set('Content-Type', 'text/html; charset=utf-8');
          return new Response(enriched, { status: 200, headers });
        }
      }
    }

    const collectionMatch = /^\/collections\/([a-z0-9_-]+)$/i.exec(cleanPath);
    if (collectionMatch) {
      const liveCol = await c.env.DB
        .prepare(`SELECT id, slug, title, description, hero_image FROM collections WHERE (slug = ?1 OR id = ?1) AND is_active = 1 LIMIT 1`)
        .bind(collectionMatch[1])
        .first<{ id: string; slug: string; title: string; description: string | null; hero_image: string | null }>();
      if (liveCol) {
        const shellRes = await c.env.ASSETS.fetch(new Request(new URL('/collections/live/index.html', c.req.url)));
        if (shellRes.status === 200) {
          const rawHtml = await shellRes.text();
          const canonicalUrl = `${siteOrigin}/collections/${liveCol.slug}`;
          const ogImg = liveCol.hero_image?.startsWith('http')
            ? liveCol.hero_image
            : `${siteOrigin}${liveCol.hero_image?.startsWith('/') ? '' : '/'}${liveCol.hero_image || 'hero-banner.jpg'}`;
          const pageTitle = `${liveCol.title} | DEYNOLD DANNY`;
          const pageDesc =
            liveCol.description ||
            `Discover the ${liveCol.title} seasonal capsule from the house of DEYNOLD DANNY.`;
          const enriched = enrichLiveShellHtml(rawHtml, {
            title: pageTitle,
            description: pageDesc,
            canonicalUrl,
            ogImageUrl: ogImg,
            noindex: false,
            jsonLd: [
              {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
                  { '@type': 'ListItem', position: 2, name: 'Collections', item: `${siteOrigin}/collections` },
                  { '@type': 'ListItem', position: 3, name: liveCol.title, item: canonicalUrl },
                ],
              },
            ],
          });
          const headers = applyStorefrontSecurityHeaders(new Headers(shellRes.headers));
          headers.set('Content-Type', 'text/html; charset=utf-8');
          return new Response(enriched, { status: 200, headers });
        }
      }
    }

    const cmsPageMatch = /^\/pages\/([a-z0-9-]+)$/i.exec(cleanPath);
    if (cmsPageMatch) {
      const livePage = await c.env.DB
        .prepare(`SELECT id, slug, title, published_seo_json FROM cms_pages WHERE slug = ?1 AND status IN ('published', 'scheduled') LIMIT 1`)
        .bind(cmsPageMatch[1])
        .first<{ id: string; slug: string; title: string; published_seo_json: string | null }>();
      if (livePage) {
        const shellRes = await c.env.ASSETS.fetch(new Request(new URL('/pages/live/index.html', c.req.url)));
        if (shellRes.status === 200) {
          const rawHtml = await shellRes.text();
          let seoObj: { title?: string; description?: string } = {};
          try {
            if (livePage.published_seo_json) seoObj = JSON.parse(livePage.published_seo_json);
          } catch { }
          const canonicalUrl = `${siteOrigin}/pages/${livePage.slug}`;
          const pageTitle = seoObj.title || `${livePage.title} | DEYNOLD DANNY`;
          const pageDesc = seoObj.description || `Explore ${livePage.title} at DEYNOLD DANNY.`;
          const enriched = enrichLiveShellHtml(rawHtml, {
            title: pageTitle,
            description: pageDesc,
            canonicalUrl,
            noindex: false,
          });
          const headers = applyStorefrontSecurityHeaders(new Headers(shellRes.headers));
          headers.set('Content-Type', 'text/html; charset=utf-8');
          return new Response(enriched, { status: 200, headers });
        }
      }
    }
  } catch {
    // Non-fatal fallback to redirect/404 resolution
  }

  // Resolve active D1 SEO redirects before falling back to branded 404 page
  try {
    const redirect = await c.env.DB
      .prepare(
        `SELECT id, target_path, status_code FROM cms_redirects WHERE source_path = ?1 AND is_active = 1 LIMIT 1`,
      )
      .bind(cleanPath)
      .first<{ id: string; target_path: string; status_code: number }>();

    if (redirect && isSafeRedirectTarget(redirect.target_path)) {
      c.executionCtx.waitUntil(
        c.env.DB.prepare(`UPDATE cms_redirects SET hits = hits + 1 WHERE id = ?1`).bind(redirect.id).run().catch(() => { }),
      );
      return c.redirect(redirect.target_path, (redirect.status_code === 302 ? 302 : 301) as 301 | 302);
    }
  } catch {
    // Non-fatal fallback to 404 page
  }

  const notFoundRes = await c.env.ASSETS.fetch(new Request(new URL('/404.html', c.req.url)));
  const notFoundHeaders = applyStorefrontSecurityHeaders(new Headers(notFoundRes.headers));
  return new Response(notFoundRes.body, { status: 404, headers: notFoundHeaders });
});

setupErrorHandler(app);

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(releaseExpiredReservations(event, env, ctx));
  },
  async queue(batch: MessageBatch<EmailJob>, env: Env): Promise<void> {
    await processEmailQueue(batch, env);
  },
};
