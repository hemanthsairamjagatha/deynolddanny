/**
 * DEYNOLD DANNY — Automated & Manual Order Fulfillment Engine
 *
 * Shared fulfillment service supporting:
 * 1. Automated Shiprocket booking immediately on payment verification
 *    (gated by store_settings.autoBookShiprocketOnPayment, fail-safe fallback
 *    to Ready-to-Ship queue so payment confirmation never breaks).
 * 2. Manual Shiprocket booking from Admin Orders / Shipping Center with
 *    customizable parcel dimensions and courier selection.
 */

import type { Env } from '../types/bindings.js';
import { getOrderById } from '../db/queries/orders.js';
import {
  assignShiprocketAWB,
  cancelShiprocketOrder,
  createShiprocketOrder,
  generateShiprocketPickup,
  getShiprocketToken,
  listShiprocketPickupLocations,
  resolveShiprocketSettings,
} from './shiprocket.js';
import { recordAndSendEmail, sendOrderShippedEmail } from './resend.js';
import { paiseToRupeesFloat } from './money.js';
import { nowIso } from '../db/client.js';

export interface ShippingAutomationConfig {
  autoBookShiprocketOnPayment: boolean;
  defaultParcelLengthCm: number;
  defaultParcelBreadthCm: number;
  defaultParcelHeightCm: number;
  defaultParcelWeightKg: number;
}

export async function getShippingAutomationConfig(db: D1Database): Promise<ShippingAutomationConfig> {
  const defaults: ShippingAutomationConfig = {
    autoBookShiprocketOnPayment: false,
    defaultParcelLengthCm: 30,
    defaultParcelBreadthCm: 25,
    defaultParcelHeightCm: 5,
    defaultParcelWeightKg: 0.5,
  };
  try {
    const row = await db
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first<{ settings_json: string }>();
    if (!row?.settings_json) return defaults;
    const parsed = JSON.parse(row.settings_json) as Record<string, unknown>;
    return {
      autoBookShiprocketOnPayment: Boolean(parsed.autoBookShiprocketOnPayment),
      defaultParcelLengthCm:
        Number(parsed.defaultParcelLengthCm) > 0 ? Number(parsed.defaultParcelLengthCm) : defaults.defaultParcelLengthCm,
      defaultParcelBreadthCm:
        Number(parsed.defaultParcelBreadthCm) > 0 ? Number(parsed.defaultParcelBreadthCm) : defaults.defaultParcelBreadthCm,
      defaultParcelHeightCm:
        Number(parsed.defaultParcelHeightCm) > 0 ? Number(parsed.defaultParcelHeightCm) : defaults.defaultParcelHeightCm,
      defaultParcelWeightKg:
        Number(parsed.defaultParcelWeightKg) > 0 ? Number(parsed.defaultParcelWeightKg) : defaults.defaultParcelWeightKg,
    };
  } catch {
    return defaults;
  }
}

export interface BookShiprocketInput {
  actorId: string;
  courierId?: number;
  lengthCm?: number;
  breadthCm?: number;
  heightCm?: number;
  weightKg?: number;
  mode?: 'auto' | 'manual';
  executionCtx: { waitUntil(p: Promise<unknown>): void };
}

export type BookShiprocketResult =
  | {
      ok: true;
      data: {
        orderId: string;
        orderNumber: string;
        status: 'shipped';
        courierPartner: string;
        trackingNumber: string;
        shiprocketOrderId: string;
        shiprocketShipmentId: string;
        shiprocketAwb: string;
        pickupScheduled: boolean;
        pickupWarning?: string;
        shippedAt: string;
        mode: 'auto' | 'manual';
      };
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

async function writeOrderAudit(
  db: D1Database,
  orderId: string,
  action: string,
  detail: string,
  performedBy: string,
) {
  try {
    await db
      .prepare(
        `INSERT INTO order_audit_logs (id, order_id, action, detail, performed_by, created_at)
         VALUES (hex(randomblob(8)), ?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(orderId, action, detail, performedBy, nowIso())
      .run();
  } catch {
    // Non-fatal
  }
}

export async function bookShiprocketForOrder(
  env: Env,
  orderId: string,
  input: BookShiprocketInput,
): Promise<BookShiprocketResult> {
  const mode = input.mode ?? 'manual';
  const order = await getOrderById(env.DB, orderId);
  if (!order) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Order not found.' };
  }

  if (order.status !== 'confirmed' && order.status !== 'processing') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_ORDER_STATE',
      message: `Cannot ship an order in '${order.status}' status.`,
    };
  }

  if (order.payment_status !== 'paid' && order.payment_status !== 'partially_refunded') {
    return {
      ok: false,
      status: 400,
      code: 'UNPAID_ORDER',
      message: 'Cannot dispatch an order whose payment is not verified/paid.',
    };
  }

  if (order.dispute_frozen === 1) {
    return {
      ok: false,
      status: 409,
      code: 'DISPUTE_FROZEN',
      message: 'Cannot dispatch an order frozen by an active payment dispute.',
    };
  }

  if (order.shiprocket_awb) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_BOOKED',
      message: `Order already has Shiprocket AWB ${order.shiprocket_awb}.`,
    };
  }

  if (!env.SHIPROCKET_EMAIL || !env.SHIPROCKET_PASSWORD) {
    return {
      ok: false,
      status: 503,
      code: 'SHIPROCKET_UNCONFIGURED',
      message: 'Shiprocket credentials are not configured.',
    };
  }

  // Atomically claim processing state so concurrent cancellation or duplicate dispatch cannot race mid-flight
  const preClaim = await env.DB
    .prepare(
      `UPDATE orders
       SET status = 'processing', updated_at = ?1
       WHERE id = ?2
         AND status IN ('confirmed', 'processing')
         AND payment_status IN ('paid', 'partially_refunded')
         AND dispute_frozen = 0
         AND (shiprocket_awb IS NULL OR shiprocket_awb = '')`,
    )
    .bind(nowIso(), order.id)
    .run();

  if ((preClaim.meta.changes ?? 0) === 0) {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_STATE_CHANGED',
      message: 'Order state changed or shipment booking is already in progress.',
    };
  }

  const rawItemsRes = await env.DB
    .prepare(`SELECT * FROM order_items WHERE order_id = ?1`)
    .bind(orderId)
    .all<Record<string, unknown>>();
  const rawItems = rawItemsRes.results ?? [];

  const user = await env.DB
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();

  if (!user) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', message: 'Order customer not found.' };
  }

  let srToken: string;
  try {
    srToken = await getShiprocketToken(env.CATALOG_KV, env.SHIPROCKET_EMAIL, env.SHIPROCKET_PASSWORD);
  } catch (err: unknown) {
    return {
      ok: false,
      status: 502,
      code: 'SHIPROCKET_AUTH_FAILED',
      message: err instanceof Error ? err.message : 'Shiprocket authentication failed.',
    };
  }

  const cfg = await getShippingAutomationConfig(env.DB);
  const lengthCm = input.lengthCm ?? cfg.defaultParcelLengthCm;
  const breadthCm = input.breadthCm ?? cfg.defaultParcelBreadthCm;
  const heightCm = input.heightCm ?? cfg.defaultParcelHeightCm;
  const weightKg = input.weightKg ?? cfg.defaultParcelWeightKg;

  const netMerchandisePaise = Math.max(
    100,
    Number(order.subtotal_paise ?? 0) - Number(order.discount_paise ?? 0),
  );

  const shiprocketItems =
    rawItems.length > 0
      ? rawItems.map((it) => {
          const qty = Math.max(1, Number(it.quantity ?? 1));
          const lineGross = Number(it.total_paise ?? Number(it.unit_price_paise ?? 0) * qty);
          const lineDiscount = Number(it.discount_paise ?? 0);
          const netUnitPaise = Math.max(100, Math.round((lineGross - lineDiscount) / qty));
          return {
            name: String(it.title_snapshot ?? 'Garment').slice(0, 120),
            sku: String(it.sku_snapshot || it.id).slice(0, 60),
            units: qty,
            selling_price: parseFloat(paiseToRupeesFloat(netUnitPaise)),
            discount: 0,
            hsn: it.hsn_code ? String(it.hsn_code) : '6203',
          };
        })
      : [
          {
            name: `DEYNOLD DANNY Order #${order.order_number}`,
            sku: `DD-${order.order_number}`,
            units: 1,
            selling_price: parseFloat(paiseToRupeesFloat(netMerchandisePaise)),
            discount: 0,
            hsn: '6203',
          },
        ];

  const itemsSubTotalRupees = Number(
    shiprocketItems.reduce((sum, item) => sum + item.selling_price * item.units, 0).toFixed(2),
  );

  const fullCustomerName = (order.shipping_name || 'Valued Client').trim();
  const nameTokens = fullCustomerName.split(/\s+/);
  const firstName = nameTokens[0] || 'Client';
  const lastName = nameTokens.slice(1).join(' ');
  const safeAddressLine1 =
    (order.shipping_line1 || '').trim().length >= 3
      ? order.shipping_line1.trim()
      : `${(order.shipping_line1 || 'Atelier Address').trim()}, ${order.shipping_city || 'India'}`;

  const srSettings = await resolveShiprocketSettings(env.DB, env);

  let resolvedPickupLocation = srSettings.pickupLocation || 'Primary';
  try {
    const pickups = await listShiprocketPickupLocations(srToken);
    if (pickups.length === 0) {
      await env.DB
        .prepare(`UPDATE orders SET status = ?1, updated_at = ?2 WHERE id = ?3 AND status = 'processing' AND (shiprocket_order_id IS NULL OR shiprocket_order_id = '')`)
        .bind(order.status, nowIso(), order.id)
        .run();
      return {
        ok: false,
        status: 422,
        code: 'SHIPROCKET_PICKUP_MISSING',
        message:
          'No pickup address is configured in your Shiprocket account yet. Add a Pickup Address in Shiprocket Dashboard → Settings → Pickup Address, then retry.',
      };
    }
    const configuredLower = (srSettings.pickupLocation || '').toLowerCase();
    const matched =
      (configuredLower
        ? pickups.find((p) => p.pickupLocation.toLowerCase() === configuredLower)
        : undefined) ||
      pickups.find((p) => p.isPrimary) ||
      pickups[0];
    if (matched?.pickupLocation) {
      resolvedPickupLocation = matched.pickupLocation;
    }
  } catch {
    // Non-fatal fallback
  }

  let shipmentId: number;
  let srOrderId: number;
  try {
    const srOrder = await createShiprocketOrder(srToken, {
      orderId: order.id,
      orderNumber: order.order_number,
      orderDate: new Date(order.created_at).toISOString().replace('T', ' ').substring(0, 16),
      channelId: srSettings.channelId || env.SHIPROCKET_CHANNEL_ID,
      pickupLocation: resolvedPickupLocation,
      billingCustomerName: firstName,
      billingLastName: lastName,
      billingAddress: safeAddressLine1,
      billingAddress2: order.shipping_line2 || undefined,
      billingCity: order.shipping_city,
      billingPincode: order.shipping_pincode,
      billingState: order.shipping_state,
      billingCountry: order.shipping_country || 'India',
      billingEmail: user.email,
      billingPhone: order.shipping_phone,
      shippingCustomerName: firstName,
      shippingLastName: lastName,
      shippingAddress: safeAddressLine1,
      shippingAddress2: order.shipping_line2 || undefined,
      shippingCity: order.shipping_city,
      shippingPincode: order.shipping_pincode,
      shippingState: order.shipping_state,
      shippingCountry: order.shipping_country || 'India',
      shippingEmail: user.email,
      shippingPhone: order.shipping_phone,
      orderItems: shiprocketItems,
      paymentMethod: 'Prepaid',
      subTotalRupees: itemsSubTotalRupees,
      totalDiscountRupees: 0,
      shippingChargesRupees: parseFloat(paiseToRupeesFloat(order.shipping_paise)),
      lengthCm,
      breadthCm,
      heightCm,
      weightKg,
    });
    shipmentId = srOrder.shipmentId;
    srOrderId = srOrder.orderId;
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : 'Unknown error';
    if (order.status === 'confirmed') {
      await env.DB
        .prepare(`UPDATE orders SET status = 'confirmed', updated_at = ?1 WHERE id = ?2 AND status = 'processing' AND (shiprocket_order_id IS NULL OR shiprocket_order_id = '')`)
        .bind(nowIso(), order.id)
        .run();
    }
    await writeOrderAudit(env.DB, order.id, 'shiprocket_error', `Shiprocket booking failed: ${detail}`, input.actorId);
    return {
      ok: false,
      status: 502,
      code: 'SHIPROCKET_ORDER_FAILED',
      message: `Shiprocket createOrder failed (${detail})`,
    };
  }

  let awbCode: string;
  let courierName: string;
  try {
    const awbRes = await assignShiprocketAWB(srToken, shipmentId, input.courierId);
    awbCode = awbRes.awbCode;
    courierName = awbRes.courierName;
  } catch (err: unknown) {
    return {
      ok: false,
      status: 502,
      code: 'SHIPROCKET_AWB_FAILED',
      message: `Shipment ${shipmentId} created but AWB assignment failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }

  let pickupScheduled = true;
  let pickupWarning: string | undefined;
  try {
    await generateShiprocketPickup(srToken, [shipmentId]);
  } catch (err: unknown) {
    pickupScheduled = false;
    pickupWarning = err instanceof Error ? err.message : 'Pickup scheduling deferred';
  }

  const shippedAt = nowIso();
  const shipWrite = await env.DB
    .prepare(
      `UPDATE orders SET
         status = 'shipped',
         courier_partner = ?1,
         tracking_number = ?2,
         shiprocket_order_id = ?3,
         shiprocket_shipment_id = ?4,
         shiprocket_awb = ?5,
         shiprocket_courier = ?6,
         shipped_at = ?7,
         updated_at = ?7
       WHERE id = ?8
         AND status IN ('confirmed', 'processing')
         AND payment_status IN ('paid', 'partially_refunded')
         AND dispute_frozen = 0`,
    )
    .bind(
      courierName,
      awbCode,
      String(srOrderId),
      String(shipmentId),
      awbCode,
      courierName,
      shippedAt,
      order.id,
    )
    .run();

  if ((shipWrite.meta.changes ?? 0) === 0) {
    try {
      await cancelShiprocketOrder(srToken, [srOrderId]);
    } catch {
      // Best-effort void on Shiprocket if order was cancelled/refunded/frozen mid-flight
    }
    return {
      ok: false,
      status: 409,
      code: 'ORDER_CANCELLED_MID_FLIGHT',
      message: 'Order was cancelled before dispatch completed; shipment voided.',
    };
  }

  await writeOrderAudit(
    env.DB,
    order.id,
    mode === 'auto' ? 'auto_ship' : 'ship',
    `${mode === 'auto' ? 'Auto-booked' : 'Booked'} via ${courierName} (AWB: ${awbCode}, pickupScheduled=${pickupScheduled}${pickupWarning ? `, warning=${pickupWarning}` : ''})`,
    input.actorId,
  );

  input.executionCtx.waitUntil(
    recordAndSendEmail(
      env.DB,
      `order_shipped:${order.order_number}:${awbCode}`,
      'order_shipped',
      user.email,
      { orderNumber: order.order_number, courierName, awbCode },
      () =>
        sendOrderShippedEmail(
          env.RESEND_API_KEY,
          user.email,
          order.order_number,
          courierName,
          awbCode,
          env.RESEND_FROM_EMAIL,
        ),
    ).catch((err) => console.error('Ship email fail:', err)),
  );

  return {
    ok: true,
    data: {
      orderId: order.id,
      orderNumber: order.order_number,
      status: 'shipped',
      courierPartner: courierName,
      trackingNumber: awbCode,
      shiprocketOrderId: String(srOrderId),
      shiprocketShipmentId: String(shipmentId),
      shiprocketAwb: awbCode,
      pickupScheduled,
      pickupWarning,
      shippedAt,
      mode,
    },
  };
}

/**
 * Fail-safe hook called right after payment verification.
 * If store_settings.autoBookShiprocketOnPayment is enabled, attempts to auto-book
 * Shiprocket immediately; any failure is logged cleanly as `auto_ship_deferred`
 * so the order stays in Ready-to-Ship for manual dispatch.
 */
export async function attemptAutoBookShiprocketOnPayment(
  env: Env,
  orderId: string,
  executionCtx: { waitUntil(p: Promise<unknown>): void },
): Promise<void> {
  const cfg = await getShippingAutomationConfig(env.DB);
  if (!cfg.autoBookShiprocketOnPayment) return;

  const result = await bookShiprocketForOrder(env, orderId, {
    actorId: 'auto_shiprocket_on_payment',
    mode: 'auto',
    lengthCm: cfg.defaultParcelLengthCm,
    breadthCm: cfg.defaultParcelBreadthCm,
    heightCm: cfg.defaultParcelHeightCm,
    weightKg: cfg.defaultParcelWeightKg,
    executionCtx,
  });

  if (!result.ok) {
    await writeOrderAudit(
      env.DB,
      orderId,
      'auto_ship_deferred',
      `Auto-Shiprocket skipped (${result.code}): ${result.message} — Ready for manual dispatch in Admin Shipping Center.`,
      'auto_shiprocket_on_payment',
    );
  }
}
