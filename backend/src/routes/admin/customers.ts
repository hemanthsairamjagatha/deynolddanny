import { Hono } from 'hono';
import type { Env } from '../../types/bindings.js';
import { generateId } from '../../services/crypto.js';
import { nowIso, runBatch } from '../../db/client.js';
import { requirePermission } from '../../middleware/adminAuth.js';
import { getClientIp } from '../../middleware/rateLimit.js';
import { sha256Hex } from '../../services/crypto.js';

const adminCustomers = new Hono<{ Bindings: Env }>();

adminCustomers.get('/', requirePermission('customers.read'), async (c) => {
  const rawPage = Number(c.req.query('page') ?? '1');
  const rawLimit = Number(c.req.query('limit') ?? '20');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(50, Math.floor(rawLimit)) : 20;
  const offset = (page - 1) * limit;
  const search = c.req.query('search')?.trim();

  let where = `WHERE role = 'customer' AND deleted_at IS NULL`;
  const bindings: (string | number)[] = [];

  if (search) {
    where += ` AND (email LIKE ?1 OR full_name LIKE ?1)`;
    bindings.push(`%${search}%`);
  }

  const [countRes, dataRes] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) as cnt FROM users ${where}`).bind(...bindings),
    c.env.DB
      .prepare(
        `SELECT id, email, full_name, phone, is_active, last_login_at, created_at,
                (SELECT COUNT(*) FROM orders o WHERE o.user_id = users.id) AS orders_count
         FROM users ${where}
         ORDER BY created_at DESC LIMIT ?${bindings.length + 1} OFFSET ?${bindings.length + 2}`,
      )
      .bind(...bindings, limit, offset),
  ]);

  const total = (countRes.results?.[0] as { cnt: number })?.cnt ?? 0;
  const items = dataRes.results ?? [];

  return c.json({
    success: true,
    data: { items, customers: items, total, page, limit, totalPages: Math.ceil(total / limit) },
  });
});

adminCustomers.get('/:id', requirePermission('customers.read'), async (c) => {
  const id = c.req.param('id');

  const [user, orders, addresses] = await c.env.DB.batch([
    c.env.DB
      .prepare(`SELECT id, email, full_name, phone, role, is_active, last_login_at, created_at FROM users WHERE id = ?1`)
      .bind(id),
    c.env.DB
      .prepare(
        `SELECT id, order_number, order_number AS display_id, status, payment_status, total_paise, created_at
         FROM orders WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 20`,
      )
      .bind(id),
    c.env.DB
      .prepare(
        `SELECT id, full_name AS name, phone, line1, line2, city, state, pincode, is_default
         FROM addresses WHERE user_id = ?1 ORDER BY is_default DESC, created_at DESC`,
      )
      .bind(id),
  ]);

  if (!user.results?.length) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Customer not found.', status: 404 } },
      404,
    );
  }

  const customerRecord = { ...(user.results[0] as Record<string, unknown>) };
  let addressList = addresses.results ?? [];

  if (!customerRecord.full_name || !customerRecord.phone || addressList.length === 0) {
    const latestOrder = await c.env.DB
      .prepare(
        `SELECT shipping_name, shipping_phone, shipping_line1, shipping_line2,
                shipping_city, shipping_state, shipping_pincode
         FROM orders
         WHERE user_id = ?1 AND shipping_line1 IS NOT NULL AND shipping_line1 != '[ERASED]'
           AND shipping_name != 'Erased Client'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(id)
      .first<Record<string, string | null>>();
    if (latestOrder) {
      if (!customerRecord.full_name && latestOrder.shipping_name) {
        customerRecord.full_name = latestOrder.shipping_name;
      }
      if (!customerRecord.phone && latestOrder.shipping_phone && latestOrder.shipping_phone !== '0000000000') {
        customerRecord.phone = latestOrder.shipping_phone;
      }
      if (addressList.length === 0 && latestOrder.shipping_line1) {
        addressList = [
          {
            id: 'order_latest',
            name: latestOrder.shipping_name,
            full_name: latestOrder.shipping_name,
            phone: latestOrder.shipping_phone,
            line1: latestOrder.shipping_line1,
            line2: latestOrder.shipping_line2,
            city: latestOrder.shipping_city,
            state: latestOrder.shipping_state,
            pincode: latestOrder.shipping_pincode,
            is_default: 1,
          },
        ];
      }
    }
  }

  return c.json({
    success: true,
    data: {
      customer: customerRecord,
      recentOrders: orders.results ?? [],
      orders: orders.results ?? [],
      addresses: addressList,
    },
  });
});

adminCustomers.patch('/:id/status', requirePermission('customers.write'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = getClientIp(c);

  let body: { isActive?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON.', status: 400 } },
      400,
    );
  }

  if (typeof body.isActive !== 'boolean') {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'isActive boolean is required.', status: 400 } },
      400,
    );
  }

  const now = nowIso();
  const updateRes = await c.env.DB
    .prepare(
      `UPDATE users
       SET is_active = ?1,
           token_version = token_version + 1,
           updated_at = ?2
       WHERE id = ?3 AND role = 'customer'`,
    )
    .bind(body.isActive ? 1 : 0, now, id)
    .run();

  if ((updateRes.meta.changes ?? 0) === 0) {
    return c.json(
      {
        success: false,
        error: {
          code: 'NOT_FOUND_OR_FORBIDDEN',
          message: 'Customer not found or cannot alter privileged staff status via this endpoint.',
          status: 404,
        },
      },
      404,
    );
  }

  if (!body.isActive) {
    await runBatch(c.env.DB, [
      c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?1`).bind(id),
    ]);
  }

  await c.env.DB
    .prepare(
      `INSERT INTO admin_logs (id, admin_id, action, entity_type, entity_id, metadata, ip_address, created_at)
       VALUES (?1, ?2, 'CUSTOMER_STATUS', 'user', ?3, ?4, ?5, ?6)`,
    )
    .bind(generateId('log_'), adminId, id, JSON.stringify({ isActive: body.isActive }), ip, now)
    .run();

  return c.json({ success: true, data: { id, isActive: body.isActive } });
});

adminCustomers.delete('/:id/erase', requirePermission('security.manage'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = getClientIp(c);

  const target = await c.env.DB
    .prepare(`SELECT id, email, role, deleted_at FROM users WHERE id = ?1 AND role = 'customer'`)
    .bind(id)
    .first<{ id: string; email: string; role: string; deleted_at: string | null }>();

  if (!target) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Customer not found.', status: 404 } },
      404,
    );
  }

  const activeOrders = await c.env.DB
    .prepare(
      `SELECT COUNT(*) AS cnt FROM orders
       WHERE user_id = ?1 AND (
         status IN ('pending', 'awaiting_capture', 'confirmed', 'confirmed_needs_allocation', 'processing', 'shipped', 'ndr_pending', 'return_requested')
         OR dispute_frozen = 1
         OR EXISTS (
           SELECT 1 FROM payment_disputes pd
           WHERE pd.order_id = orders.id AND pd.status IN ('open', 'under_review')
         )
       )`,
    )
    .bind(id)
    .first<{ cnt: number }>();

  if ((activeOrders?.cnt ?? 0) > 0) {
    return c.json(
      {
        success: false,
        error: {
          code: 'ACTIVE_ORDERS_PRESENT',
          message: 'Cannot erase customer PII while active shipments, returns, disputes, or pending orders are in progress.',
          status: 409,
        },
      },
      409,
    );
  }

  const now = nowIso();
  const anonymizedEmail = `erased_${id}@anonymized.invalid`;
  const emailHash = await sha256Hex(target.email.toLowerCase());

  await runBatch(c.env.DB, [
    c.env.DB
      .prepare(
        `UPDATE users
         SET email = ?1, full_name = NULL, phone = NULL, is_active = 0,
             token_version = token_version + 1, deleted_at = ?2, updated_at = ?2
         WHERE id = ?3 AND role = 'customer'`,
      )
      .bind(anonymizedEmail, now, id),
    c.env.DB.prepare(`DELETE FROM addresses WHERE user_id = ?1`).bind(id),
    c.env.DB.prepare(`DELETE FROM wishlists WHERE user_id = ?1`).bind(id),
    c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?1`).bind(id),
    c.env.DB.prepare(`DELETE FROM carts WHERE user_id = ?1`).bind(id),
    c.env.DB.prepare(`DELETE FROM otps WHERE email = ?1 COLLATE NOCASE`).bind(target.email),
    c.env.DB.prepare(`DELETE FROM restock_subscriptions WHERE email = ?1 COLLATE NOCASE`).bind(target.email),
    c.env.DB.prepare(`DELETE FROM newsletter_subscribers WHERE email = ?1 COLLATE NOCASE`).bind(target.email),
    c.env.DB
      .prepare(
        `UPDATE product_reviews
         SET user_id = NULL, author_name = 'Erased Client', author_email = ?1, updated_at = ?2
         WHERE user_id = ?3 OR author_email = ?4 COLLATE NOCASE`,
      )
      .bind(anonymizedEmail, now, id, target.email),
    c.env.DB
      .prepare(
        `UPDATE contact_inquiries
         SET name = 'Erased Client', email = ?1, phone = NULL, message = '[ERASED]', updated_at = ?2
         WHERE email = ?3 COLLATE NOCASE`,
      )
      .bind(anonymizedEmail, now, target.email),
    c.env.DB
      .prepare(
        `UPDATE email_outbox
         SET recipient = ?1, payload_json = '{}'
         WHERE recipient = ?2 COLLATE NOCASE`,
      )
      .bind(anonymizedEmail, target.email),
    c.env.DB
      .prepare(
        `UPDATE orders
         SET shipping_name = 'Erased Client', shipping_phone = '0000000000', shipping_line1 = '[ERASED]', shipping_line2 = NULL
         WHERE user_id = ?1`,
      )
      .bind(id),
  ]);

  await c.env.DB
    .prepare(
      `INSERT INTO admin_logs (id, admin_id, action, entity_type, entity_id, metadata, ip_address, created_at)
       VALUES (?1, ?2, 'CUSTOMER_ERASURE_DPDP', 'user', ?3, ?4, ?5, ?6)`,
    )
    .bind(generateId('log_'), adminId, id, JSON.stringify({ erasedEmailSha256: emailHash }), ip, now)
    .run();

  return c.json({
    success: true,
    data: { id, erased: true, message: 'Customer PII erased and anonymized per DPDP compliance.' },
  });
});

export default adminCustomers;
