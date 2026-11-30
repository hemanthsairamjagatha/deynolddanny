import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../types/bindings.js';
import { generateId } from '../services/crypto.js';
import { PREFIX_NEWSLETTER } from '../config/constants.js';
import { nowIso } from '../db/client.js';
import { checkD1RateLimit, createRateLimitResponse, getClientIp } from '../middleware/rateLimit.js';
import { authRequired } from '../middleware/auth.js';

const newsletter = new Hono<{ Bindings: Env }>();

const subscribeSchema = z.object({
  email: z.string().email().toLowerCase(),
});

const unsubscribeBodySchema = z.object({
  email: z.string().email().toLowerCase().optional(),
  token: z.string().min(4).max(120).optional(),
});

// ─── GET /api/newsletter/status (Authenticated owner-only status check; blocks PII enumeration) ──
newsletter.get('/status', authRequired, async (c) => {
  const ip = getClientIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_status:${ip}`, 10, 60);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many subscription status checks. Please wait a minute.'), 429);
  }

  const userEmail = c.get('userEmail').toLowerCase();
  const requestedEmail = (c.req.query('email') || userEmail).trim().toLowerCase();
  if (requestedEmail !== userEmail) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Cannot inspect newsletter status for another email.', status: 403 } },
      403,
    );
  }

  const row = await c.env.DB
    .prepare(`SELECT id, email, status, created_at FROM newsletter_subscribers WHERE email = ?1`)
    .bind(userEmail)
    .first<{ id: string; email: string; status: string; created_at: string }>();

  return c.json({
    success: true,
    data: {
      isSubscribed: row?.status === 'active',
      status: row?.status || 'none',
      email: userEmail,
      joinedAt: row?.created_at || null,
    },
  });
});

// ─── POST /api/newsletter/subscribe ─────────────────────────────────────────

newsletter.post('/subscribe', zValidator('json', subscribeSchema), async (c) => {
  const ip = getClientIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_sub:${ip}`, 10, 3600);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many newsletter requests. Please try again later.'), 429);
  }

  const { email } = c.req.valid('json');
  const id = generateId(PREFIX_NEWSLETTER);
  const unsubToken = generateId('ut_');
  const now = nowIso();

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
      message: 'Thank you. Your editorial subscription preferences have been recorded.',
    },
  });
});

// ─── POST /api/newsletter/unsubscribe (Requires valid unsub_token OR matching authenticated user) ──
newsletter.post('/unsubscribe', zValidator('json', unsubscribeBodySchema), async (c) => {
  const ip = getClientIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `nl_unsub:${ip}`, 10, 3600);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many unsubscribe requests. Please try again later.'), 429);
  }

  const { email, token } = c.req.valid('json');
  if (token) {
    const res = await c.env.DB
      .prepare(`UPDATE newsletter_subscribers SET status = 'unsubscribed' WHERE unsub_token = ?1`)
      .bind(token)
      .run();
    return c.json({
      success: true,
      data: { unsubscribed: true, updated: (res.meta.changes ?? 0) > 0 },
    });
  }

  // Fallback: allow signed-in user to unsubscribe their own email via authRequired equivalent check
  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const { verifyAccessToken } = await import('../services/jwt.js');
    try {
      const payload = await verifyAccessToken(authHeader.slice(7).trim(), c.env.JWT_SECRET, c.env.JWT_SECRET_PREV);
      if (payload.purpose !== 'mfa_challenge' && payload.email) {
        const target = email || payload.email.toLowerCase();
        if (target !== payload.email.toLowerCase()) {
          return c.json({ success: false, error: { code: 'FORBIDDEN', message: 'Cannot unsubscribe another account.', status: 403 } }, 403);
        }
        const res = await c.env.DB
          .prepare(`UPDATE newsletter_subscribers SET status = 'unsubscribed' WHERE email = ?1 COLLATE NOCASE`)
          .bind(target)
          .run();
        return c.json({ success: true, data: { unsubscribed: true, updated: (res.meta.changes ?? 0) > 0 } });
      }
    } catch {}
  }

  return c.json(
    {
      success: false,
      error: {
        code: 'TOKEN_REQUIRED',
        message: 'A valid unsubscribe token or authenticated account session is required.',
        status: 400,
      },
    },
    400,
  );
});

// ─── GET /api/newsletter/unsubscribe?token= ──────────────────────────────────

newsletter.get('/unsubscribe', async (c) => {
  const ip = getClientIp(c);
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

