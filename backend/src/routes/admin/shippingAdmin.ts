import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../../types/bindings.js';
import { auditAdminAction, requirePermission } from '../../middleware/adminAuth.js';
import {
  getShiprocketToken,
  listShiprocketPickupLocations,
  resolveShiprocketSettings,
  type ShiprocketPickupAddress,
} from '../../services/shiprocket.js';
import { getShippingAutomationConfig } from '../../services/orderFulfillment.js';
import { invalidateStorefrontCache } from '../../services/storefrontCache.js';

const shippingAdmin = new Hono<{ Bindings: Env }>();

// ─── GET /api/admin/shipping/status ──────────────────────────────────────────
shippingAdmin.get(
  '/status',
  requirePermission('orders.read', 'orders.fulfill', 'settings.write'),
  async (c) => {
    const env = c.env;
    const [srSettings, automation] = await Promise.all([
      resolveShiprocketSettings(env.DB, env),
      getShippingAutomationConfig(env.DB),
    ]);
    const credentialsConfigured = Boolean(env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD);

    let authHealthy = false;
    let authError: string | null = null;
    let pickupAddresses: ShiprocketPickupAddress[] = [];

    if (credentialsConfigured) {
      try {
        const token = await getShiprocketToken(
          env.CATALOG_KV,
          env.SHIPROCKET_EMAIL!,
          env.SHIPROCKET_PASSWORD!,
        );
        authHealthy = true;
        try {
          pickupAddresses = await listShiprocketPickupLocations(token);
        } catch (pickupErr) {
          authError =
            pickupErr instanceof Error ? pickupErr.message : 'Unable to fetch Shiprocket pickup locations.';
        }
      } catch {
        authHealthy = false;
        authError = 'Shiprocket authentication failed. Verify SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD secrets.';
      }
    }

    const counts = await env.DB
      .batch([
        env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM orders WHERE payment_status = 'paid' AND status IN ('confirmed', 'processing')`,
        ),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE status = 'shipped'`),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE status = 'ndr_pending'`),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE status = 'delivered'`),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM return_requests WHERE status IN ('requested', 'approved')`),
      ])
      .catch(() => []);

    const pick = (i: number) =>
      Number(((counts[i]?.results?.[0] as { cnt?: number } | undefined)?.cnt) ?? 0);

    const originBase = (env.FRONTEND_URL || 'https://www.deynolddanny.co.in').replace(/\/+$/, '');
    const primaryPickup =
      (srSettings.pickupLocation
        ? pickupAddresses.find((p) => p.pickupLocation.toLowerCase() === srSettings.pickupLocation!.toLowerCase())
        : undefined) ||
      pickupAddresses.find((p) => p.isPrimary) ||
      pickupAddresses[0];

    return c.json({
      success: true,
      data: {
        credentialsConfigured,
        authHealthy,
        authError,
        pickupPincode: srSettings.pickupPincode || primaryPickup?.pinCode || null,
        pickupLocation: srSettings.pickupLocation || primaryPickup?.pickupLocation || 'Primary',
        channelId: srSettings.channelId || null,
        webhookUrl: `${originBase}/api/webhooks/shiprocket`,
        webhookSecretConfigured: Boolean(env.SHIPROCKET_WEBHOOK_TOKEN),
        pickupAddresses,
        automation,
        queue: {
          readyToShip: pick(0),
          inTransit: pick(1),
          ndrPending: pick(2),
          delivered: pick(3),
          activeReturns: pick(4),
        },
      },
    });
  },
);

// ─── PATCH /api/admin/shipping/settings ──────────────────────────────────────
const shippingSettingsSchema = z.object({
  autoBookShiprocketOnPayment: z.boolean().optional(),
  defaultParcelLengthCm: z.number().positive().max(200).optional(),
  defaultParcelBreadthCm: z.number().positive().max(200).optional(),
  defaultParcelHeightCm: z.number().positive().max(200).optional(),
  defaultParcelWeightKg: z.number().positive().max(50).optional(),
});

shippingAdmin.patch(
  '/settings',
  requirePermission('orders.fulfill', 'settings.write'),
  zValidator('json', shippingSettingsSchema),
  async (c) => {
    const body = c.req.valid('json');
    const actor = c.get('userEmail') ?? c.get('userId') ?? 'admin';
    const row = await c.env.DB
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first<{ settings_json: string }>();
    const existing = row ? JSON.parse(row.settings_json) : {};
    const merged = { ...existing, ...body };
    await c.env.DB
      .prepare(
        `INSERT INTO store_settings (id, settings_json, updated_by, updated_at)
         VALUES ('default', ?1, ?2, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET settings_json = excluded.settings_json, updated_by = excluded.updated_by, updated_at = datetime('now')`,
      )
      .bind(JSON.stringify(merged), actor)
      .run();
    await invalidateStorefrontCache(c.env);
    await auditAdminAction(c, 'UPDATE_SHIPPING_AUTOMATION', 'store_settings', 'shipping', body);
    const updated = await getShippingAutomationConfig(c.env.DB);
    return c.json({ success: true, data: updated });
  },
);

// ─── GET /api/admin/shipping/shipments ───────────────────────────────────────
shippingAdmin.get(
  '/shipments',
  requirePermission('orders.read', 'orders.fulfill'),
  async (c) => {
    const stage = (c.req.query('stage') || 'all').trim().toLowerCase();

    let where = `WHERE o.payment_status IN ('paid', 'partially_refunded')`;
    if (stage === 'ready') {
      where += ` AND o.status IN ('confirmed', 'processing')`;
    } else if (stage === 'shipped') {
      where += ` AND o.status = 'shipped'`;
    } else if (stage === 'ndr') {
      where += ` AND o.status = 'ndr_pending'`;
    } else if (stage === 'delivered') {
      where += ` AND o.status = 'delivered'`;
    }

    const rows = await c.env.DB
      .prepare(
        `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_paise,
                o.shipping_name, o.shipping_city, o.shipping_state, o.shipping_pincode, o.shipping_phone,
                o.courier_partner, o.tracking_number, o.shiprocket_order_id, o.shiprocket_shipment_id,
                o.shiprocket_awb, o.shipped_at, o.delivered_at, o.created_at,
                u.email AS customer_email
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         ${where}
         ORDER BY o.created_at DESC
         LIMIT 100`,
      )
      .all<Record<string, unknown>>();

    return c.json({
      success: true,
      data: { items: rows.results ?? [] },
    });
  },
);

export default shippingAdmin;
