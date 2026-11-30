import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../../types/bindings.js';
import type { DbCoupon } from '../../types/models.js';
import { generateId } from '../../services/crypto.js';
import { nowIso } from '../../db/client.js';
import { requirePermission } from '../../middleware/adminAuth.js';
import { getClientIp } from '../../middleware/rateLimit.js';
import { invalidateStorefrontCache } from '../../services/storefrontCache.js';

const adminCoupons = new Hono<{ Bindings: Env }>();

const couponBaseSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(50)
    .toUpperCase()
    .regex(/^[A-Z0-9_-]+$/, 'Coupon code must be alphanumeric with - or _'),
  discountType: z.enum(['percentage', 'fixed_amount']),
  discountValue: z.number().int().positive(),
  minOrderPaise: z.number().int().min(0).default(0),
  maxDiscountPaise: z.number().int().positive().nullable().optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().default(true),
  isPublic: z.boolean().default(false),
});

const createCouponSchema = couponBaseSchema.refine(
  (data) => !(data.discountType === 'percentage' && data.discountValue > 100),
  { message: 'Percentage discount cannot exceed 100%', path: ['discountValue'] },
);

async function logCouponAction(
  db: D1Database,
  adminId: string,
  action: string,
  couponId: string,
  meta: Record<string, unknown>,
  ip: string | null,
) {
  await db
    .prepare(
      `INSERT INTO admin_logs (id, admin_id, action, entity_type, entity_id, metadata, ip_address, created_at)
       VALUES (?1, ?2, ?3, 'coupon', ?4, ?5, ?6, ?7)`,
    )
    .bind(generateId('log_'), adminId, action, couponId, JSON.stringify(meta), ip, nowIso())
    .run();
}

adminCoupons.get('/', requirePermission('coupons.read'), async (c) => {
  const result = await c.env.DB
    .prepare(
      `SELECT c.*,
              COALESCE((
                SELECT COUNT(*) FROM coupon_redemptions cr
                WHERE cr.coupon_id = c.id AND cr.status IN ('applied', 'held')
              ), 0) AS active_redemption_count,
              COALESCE((
                SELECT COUNT(*) FROM coupon_redemptions cr
                WHERE cr.coupon_id = c.id
              ), 0) AS total_redemption_records
       FROM coupons c
       ORDER BY c.created_at DESC`,
    )
    .all<DbCoupon & { active_redemption_count: number; total_redemption_records: number }>();
  const items = result.results ?? [];
  return c.json({ success: true, data: { items, coupons: items } });
});

adminCoupons.get('/:id', requirePermission('coupons.read'), async (c) => {
  const id = c.req.param('id');
  const coupon = await c.env.DB.prepare(`SELECT * FROM coupons WHERE id = ?1 LIMIT 1`).bind(id).first<DbCoupon>();
  if (!coupon) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Coupon not found.', status: 404 } }, 404);
  }
  return c.json({ success: true, data: coupon });
});

adminCoupons.get('/:id/redemptions', requirePermission('coupons.read'), async (c) => {
  const id = c.req.param('id');
  const coupon = await c.env.DB.prepare(`SELECT id, code FROM coupons WHERE id = ?1 LIMIT 1`).bind(id).first<{ id: string; code: string }>();
  if (!coupon) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Coupon not found.', status: 404 } }, 404);
  }
  const rows = await c.env.DB
    .prepare(
      `SELECT cr.id, cr.order_id, cr.user_id, cr.discount_paise, cr.status, cr.created_at,
              o.order_number, o.total_paise, o.payment_status, u.email AS customer_email, u.full_name AS customer_name
       FROM coupon_redemptions cr
       LEFT JOIN orders o ON o.id = cr.order_id
       LEFT JOIN users u ON u.id = cr.user_id
       WHERE cr.coupon_id = ?1
       ORDER BY cr.created_at DESC
       LIMIT 100`,
    )
    .bind(id)
    .all<Record<string, unknown>>();
  return c.json({
    success: true,
    data: { coupon, items: rows.results ?? [] },
  });
});

adminCoupons.post('/:id/duplicate', requirePermission('coupons.write'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = getClientIp(c);

  const src = await c.env.DB.prepare(`SELECT * FROM coupons WHERE id = ?1 LIMIT 1`).bind(id).first<DbCoupon>();
  if (!src) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Coupon not found.', status: 404 } }, 404);
  }

  let nextCode = `${src.code.slice(0, 42)}_COPY`;
  for (let i = 2; i <= 20; i++) {
    const clash = await c.env.DB
      .prepare(`SELECT id FROM coupons WHERE code = ?1 COLLATE NOCASE LIMIT 1`)
      .bind(nextCode)
      .first<{ id: string }>();
    if (!clash) break;
    nextCode = `${src.code.slice(0, 40)}_COPY${i}`;
  }

  const newId = generateId('cpn_');
  const now = nowIso();
  await c.env.DB
    .prepare(
      `INSERT INTO coupons (
         id, code, discount_type, discount_value, min_order_paise,
         max_discount_paise, usage_limit, used_count, is_active, expires_at, created_at
       ) VALUES (?1,?2,?3,?4,?5,?6,?7,0,0,?8,?9)`,
    )
    .bind(
      newId,
      nextCode,
      src.discount_type,
      src.discount_value,
      src.min_order_paise,
      src.max_discount_paise ?? null,
      src.usage_limit ?? null,
      src.expires_at ?? null,
      now,
    )
    .run();

  await logCouponAction(c.env.DB, adminId, 'DUPLICATE_COUPON', newId, { sourceId: id, code: nextCode }, ip);
  await invalidateStorefrontCache(c.env);

  const created = await c.env.DB.prepare(`SELECT * FROM coupons WHERE id = ?1`).bind(newId).first<DbCoupon>();
  return c.json({ success: true, data: created }, 201);
});

adminCoupons.post('/', requirePermission('coupons.write'), zValidator('json', createCouponSchema), async (c) => {
  const body = c.req.valid('json');
  const adminId = c.get('userId');
  const ip = getClientIp(c);
  const id = generateId('cpn_');
  const now = nowIso();

  const existing = await c.env.DB
    .prepare(`SELECT id FROM coupons WHERE code = ?1 COLLATE NOCASE`)
    .bind(body.code)
    .first<{ id: string }>();

  if (existing) {
    return c.json(
      { success: false, error: { code: 'CONFLICT', message: 'Coupon code already exists.', status: 409 } },
      409,
    );
  }

  await c.env.DB
    .prepare(
      `INSERT INTO coupons (
         id, code, discount_type, discount_value, min_order_paise,
         max_discount_paise, usage_limit, used_count, is_active, is_public, expires_at, created_at
       ) VALUES (?1,?2,?3,?4,?5,?6,?7,0,?8,?9,?10,?11)`,
    )
    .bind(
      id,
      body.code,
      body.discountType,
      body.discountValue,
      body.minOrderPaise,
      body.maxDiscountPaise ?? null,
      body.usageLimit ?? null,
      body.isActive ? 1 : 0,
      body.isPublic ? 1 : 0,
      body.expiresAt ?? null,
      now,
    )
    .run();

  await logCouponAction(c.env.DB, adminId, 'CREATE_COUPON', id, body, ip);
  await invalidateStorefrontCache(c.env);

  const coupon = await c.env.DB.prepare(`SELECT * FROM coupons WHERE id = ?1`).bind(id).first<DbCoupon>();
  return c.json({ success: true, data: coupon }, 201);
});

adminCoupons.patch('/:id', requirePermission('coupons.write'), zValidator('json', couponBaseSchema.partial()), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = getClientIp(c);
  const body = c.req.valid('json');

  const existing = await c.env.DB
    .prepare(`SELECT id, code, discount_type, discount_value FROM coupons WHERE id = ?1`)
    .bind(id)
    .first<{ id: string; code: string; discount_type: string; discount_value: number }>();

  if (!existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Coupon not found.', status: 404 } },
      404,
    );
  }

  if (body.code && body.code.toUpperCase() !== existing.code.toUpperCase()) {
    const dupCode = await c.env.DB
      .prepare(`SELECT id FROM coupons WHERE code = ?1 COLLATE NOCASE AND id != ?2 LIMIT 1`)
      .bind(body.code, id)
      .first<{ id: string }>();
    if (dupCode) {
      return c.json(
        { success: false, error: { code: 'CONFLICT', message: `Coupon code "${body.code}" already exists.`, status: 409 } },
        409,
      );
    }
  }

  const effectiveType = body.discountType ?? existing.discount_type;
  const effectiveValue = body.discountValue ?? existing.discount_value;
  if (effectiveType === 'percentage' && effectiveValue > 100) {
    return c.json(
      {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Percentage discount cannot exceed 100%', status: 400 },
      },
      400,
    );
  }

  const fieldMap: Record<string, string> = {
    discountType: 'discount_type',
    discountValue: 'discount_value',
    minOrderPaise: 'min_order_paise',
    maxDiscountPaise: 'max_discount_paise',
    usageLimit: 'usage_limit',
    expiresAt: 'expires_at',
    isActive: 'is_active',
    isPublic: 'is_public',
    code: 'code',
  };

  const fields: string[] = [];
  const bindings: (string | number | null)[] = [];
  let idx = 1;

  for (const [key, value] of Object.entries(body)) {
    if (value !== undefined && fieldMap[key]) {
      let dbValue: string | number | null = value as string | number | null;
      if (key === 'isActive' || key === 'isPublic') dbValue = value ? 1 : 0;
      fields.push(`${fieldMap[key]} = ?${idx}`);
      bindings.push(dbValue);
      idx++;
    }
  }

  if (!fields.length) {
    return c.json({ success: true, data: { updated: false } });
  }

  bindings.push(id);
  await c.env.DB
    .prepare(`UPDATE coupons SET ${fields.join(', ')} WHERE id = ?${idx}`)
    .bind(...bindings)
    .run();

  await logCouponAction(c.env.DB, adminId, 'UPDATE_COUPON', id, body, ip);
  await invalidateStorefrontCache(c.env);

  const updated = await c.env.DB.prepare(`SELECT * FROM coupons WHERE id = ?1`).bind(id).first<DbCoupon>();
  return c.json({ success: true, data: updated });
});

adminCoupons.delete('/:id', requirePermission('coupons.write'), async (c) => {
  const id = c.req.param('id');
  const force = c.req.query('force') === 'true' || c.req.query('force') === '1';
  const adminId = c.get('userId');
  const ip = getClientIp(c);

  const existing = await c.env.DB
    .prepare(`SELECT id, code, used_count FROM coupons WHERE id = ?1 LIMIT 1`)
    .bind(id)
    .first<{ id: string; code: string; used_count: number }>();

  if (!existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Coupon not found.', status: 404 } },
      404,
    );
  }

  const redemptionRow = await c.env.DB
    .prepare(
      `SELECT COUNT(*) AS cnt FROM coupon_redemptions
       WHERE coupon_id = ?1 AND status IN ('applied', 'held')`,
    )
    .bind(id)
    .first<{ cnt: number }>();

  const activeRedemptions = Math.max(Number(redemptionRow?.cnt ?? 0), Number(existing.used_count ?? 0));

  if (activeRedemptions > 0 && !force) {
    return c.json(
      {
        success: false,
        error: {
          code: 'COUPON_HAS_REDEMPTIONS',
          message: `Coupon "${existing.code}" has ${activeRedemptions} historical redemption(s). Deactivate it to preserve analytics, or confirm permanent deletion (order coupon snapshots remain intact).`,
          status: 409,
          activeRedemptions,
        },
      },
      409,
    );
  }

  await c.env.DB.prepare(`DELETE FROM coupons WHERE id = ?1`).bind(id).run();
  await logCouponAction(
    c.env.DB,
    adminId,
    activeRedemptions > 0 ? 'FORCE_DELETE_COUPON' : 'DELETE_COUPON',
    id,
    { code: existing.code, activeRedemptions, force },
    ip,
  );
  await invalidateStorefrontCache(c.env);

  return c.json({ success: true, data: { deleted: true, code: existing.code, forced: force && activeRedemptions > 0 } });
});

export default adminCoupons;
