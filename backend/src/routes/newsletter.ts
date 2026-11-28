import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../types/bindings.js';
import { generateId } from '../services/crypto.js';
import { PREFIX_NEWSLETTER } from '../config/constants.js';
import { nowIso } from '../db/client.js';
import { checkD1RateLimit, createRateLimitResponse } from '../middleware/rateLimit.js';

const newsletter = new Hono<{ Bindings: Env }>();

function resolveNewsletterIp(c: { req: { header: (name: string) => string | undefined }; env: Env }): string {
  const cfIp = c.req.header('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  if (c.env.ENVIRONMENT === 'development') {
    const xff = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (xff) return xff;
  }
  return 'unknown';
}

const subscribeSchema = z.object({
  email: z.string().email().toLowerCase(),
});

// ─── GET /api/newsletter/status?email= ────────────────────────────────────────
newsletter.get('/status', async (c) => {
  const ip = resolveNewsletterIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_status:${ip}`, 10, 60);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many subscription status checks. Please wait a minute.'), 429);
  }

  const email = c.req.query('email')?.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return c.json({ success: false, error: { message: 'Valid email required' } }, 400);
  }
  const row = await c.env.DB
    .prepare(`SELECT id, email, status, created_at FROM newsletter_subscribers WHERE email = ?1`)
    .bind(email)
    .first<{ id: string; email: string; status: string; created_at: string }>();

  return c.json({
    success: true,
    data: {
      isSubscribed: row?.status === 'active',
      status: row?.status || 'none',
      email,
      joinedAt: row?.created_at || null,
    },
  });
});

// ─── POST /api/newsletter/subscribe ─────────────────────────────────────────

newsletter.post('/subscribe', zValidator('json', subscribeSchema), async (c) => {
  const ip = resolveNewsletterIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_sub:${ip}`, 10, 3600);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many newsletter requests. Please try again later.'), 429);
  }

  const { email } = c.req.valid('json');
  const id = generateId(PREFIX_NEWSLETTER);
  const unsubToken = generateId('ut_');
  const now = nowIso();

  const existing = await c.env.DB
    .prepare(`SELECT id, status FROM newsletter_subscribers WHERE email = ?1`)
    .bind(email)
    .first<{ id: string; status: string }>();

  const isAlreadyActive = existing?.status === 'active';
  const isResubscribe = existing?.status === 'unsubscribed';

  await c.env.DB
    .prepare(
      `INSERT INTO newsletter_subscribers (id, email, status, unsub_token, created_at)
       VALUES (?1, ?2, 'active', ?3, ?4)
       ON CONFLICT(email) DO UPDATE SET
         status = 'active',
         unsub_token = excluded.unsub_token`,
    )
    .bind(id, email, unsubToken, now)
    .run();

  return c.json({
    success: true,
    data: {
      subscribed: true,
      email,
      alreadySubscribed: isAlreadyActive,
      isResubscribe,
    },
  });
});

// ─── POST /api/newsletter/unsubscribe ────────────────────────────────────────
newsletter.post('/unsubscribe', zValidator('json', subscribeSchema), async (c) => {
  const ip = resolveNewsletterIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_unsub:${ip}`, 10, 3600);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many unsubscribe requests. Please try again later.'), 429);
  }

  const { email } = c.req.valid('json');
  const res = await c.env.DB
    .prepare(`UPDATE newsletter_subscribers SET status = 'unsubscribed' WHERE email = ?1`)
    .bind(email)
    .run();

  return c.json({
    success: true,
    data: { unsubscribed: true, email, updated: (res.meta.changes ?? 0) > 0 },
  });
});

// ─── GET /api/newsletter/unsubscribe?token= ──────────────────────────────────

newsletter.get('/unsubscribe', async (c) => {
  const ip = resolveNewsletterIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_unsub_tok:${ip}`, 15, 3600);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many unsubscribe attempts. Please try again later.'), 429);
  }

  const token = c.req.query('token');
  if (!token) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Token is required.', status: 400 } },
      400,
    );
  }

  const result = await c.env.DB
    .prepare(
      `UPDATE newsletter_subscribers SET status = 'unsubscribed' WHERE unsub_token = ?1`,
    )
    .bind(token)
    .run();

  if (!result.meta.changes) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Invalid unsubscribe token.', status: 404 } },
      404,
    );
  }

  return c.json({ success: true, data: { unsubscribed: true } });
});

export default newsletter;

