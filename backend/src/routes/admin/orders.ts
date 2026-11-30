import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../../types/bindings.js';
import type { DbOrder } from '../../types/models.js';
import { resolveStorePolicy } from '../../config/policy.js';
import {
  getAllOrdersAdmin,
  getOrderById,
  getOrderItems,
  updateOrderStatus,
  updateOrderTracking,
} from '../../db/queries/orders.js';
import {
  getShiprocketToken,
  trackShiprocketShipment,
  checkShiprocketPincode,
  cancelShiprocketOrder,
  resolveShiprocketSettings,
} from '../../services/shiprocket.js';
import { bookShiprocketForOrder } from '../../services/orderFulfillment.js';
import { fetchRazorpayOrder, fetchRazorpayOrderPayments } from '../../services/razorpay.js';
import { fetchCashfreeOrder, resolveCashfreeConfig } from '../../services/cashfree.js';
import {
  appendOrderAuditLog,
  finalizePaidOrder,
  initiateOrderRefund,
  notifyOrderCancelled,
  releaseOrderHoldOnFailure,
} from '../../services/orderLifecycle.js';
import { recordAndSendEmail, sendOrderDeliveredEmail, sendOrderShippedEmail } from '../../services/resend.js';
import { restockCommittedStock, recordInventoryMovements } from '../../services/stockEngine.js';
import { formatPaiseToDisplay, paiseToRupeesFloat } from '../../services/money.js';
import { generateId } from '../../services/crypto.js';
import { nowIso } from '../../db/client.js';
import { requirePermission } from '../../middleware/adminAuth.js';

const adminOrders = new Hono<{ Bindings: Env }>();

async function logAdminOrderAction(
  db: D1Database,
  adminId: string,
  action: string,
  orderId: string,
  metadata: Record<string, unknown>,
  ip: string | null,
) {
  await db
    .prepare(
      `INSERT INTO admin_logs (id, admin_id, action, entity_type, entity_id, metadata, ip_address, created_at)
       VALUES (?1, ?2, ?3, 'order', ?4, ?5, ?6, ?7)`,
    )
    .bind(generateId('log_'), adminId, action, orderId, JSON.stringify(metadata), ip, nowIso())
    .run();
}

// ─── GET /api/admin/orders ───────────────────────────────────────────────────

adminOrders.get('/', requirePermission('orders.read'), async (c) => {
  const rawPage = Number(c.req.query('page') ?? '1');
  const rawLimit = Number(c.req.query('limit') ?? '20');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(50, Math.floor(rawLimit)) : 20;
  const status = c.req.query('status');
  const search = c.req.query('search') || c.req.query('q');

  const { orders, total } = await getAllOrdersAdmin(c.env.DB, page, limit, status, search);
  const items = orders.map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    status: o.status,
    paymentStatus: o.payment_status,
    totalPaise: o.total_paise,
    refundedPaise: o.refunded_paise ?? 0,
    disputeFrozen: o.dispute_frozen ?? 0,
    totalFormatted: formatPaiseToDisplay(o.total_paise),
    shippingName: o.shipping_name,
    shippingCity: o.shipping_city,
    courierPartner: o.courier_partner,
    trackingNumber: o.tracking_number,
    shiprocketAwb: o.shiprocket_awb,
    createdAt: o.created_at,
    paidAt: o.paid_at ?? null,
  }));

  return c.json({
    success: true,
    data: { items, total, page, limit, totalPages: Math.ceil(total / limit) },
  });
});

// ─── GET /api/admin/orders/:id ───────────────────────────────────────────────

adminOrders.get('/:id', requirePermission('orders.read'), async (c) => {
  const id = c.req.param('id');
  const order = await getOrderById(c.env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  const [items, user, attempts, refunds, disputes, auditLogs] = await Promise.all([
    getOrderItems(c.env.DB, id),
    c.env.DB.prepare(`SELECT email, full_name FROM users WHERE id = ?1`).bind(order.user_id).first<{ email: string; full_name: string | null }>(),
    c.env.DB.prepare(`SELECT * FROM payment_attempts WHERE order_id = ?1 ORDER BY attempt_number DESC`).bind(id).all(),
    c.env.DB.prepare(`SELECT * FROM refunds WHERE order_id = ?1 ORDER BY created_at DESC`).bind(id).all(),
    c.env.DB.prepare(`SELECT * FROM payment_disputes WHERE order_id = ?1 ORDER BY created_at DESC`).bind(id).all(),
    c.env.DB.prepare(`SELECT * FROM order_audit_logs WHERE order_id = ?1 ORDER BY created_at DESC LIMIT 30`).bind(id).all(),
  ]);

  return c.json({
    success: true,
    data: {
      id: order.id,
      orderNumber: order.order_number,
      status: order.status,
      paymentStatus: order.payment_status,
      subtotalPaise: order.subtotal_paise,
      shippingPaise: order.shipping_paise,
      discountPaise: order.discount_paise,
      taxPaise: order.tax_paise,
      adminAdjustmentPaise: order.admin_adjustment_paise ?? 0,
      adminAdjustmentReason: order.admin_adjustment_reason ?? null,
      totalPaise: order.total_paise,
      refundedPaise: order.refunded_paise ?? 0,
      disputeFrozen: order.dispute_frozen ?? 0,
      paymentMethod: order.payment_method ?? null,
      cfOrderId: order.cf_order_id ?? null,
      cfPaymentId: order.cf_payment_id ?? null,
      totalFormatted: formatPaiseToDisplay(order.total_paise),
      items,
      shippingAddress: {
        fullName: order.shipping_name,
        phone: order.shipping_phone,
        line1: order.shipping_line1,
        line2: order.shipping_line2 ?? null,
        city: order.shipping_city,
        state: order.shipping_state,
        pincode: order.shipping_pincode,
        country: order.shipping_country,
      },
      couponCode: order.coupon_code ?? null,
      courierPartner: order.courier_partner ?? null,
      trackingNumber: order.tracking_number ?? null,
      shiprocketOrderId: order.shiprocket_order_id ?? null,
      shiprocketShipmentId: order.shiprocket_shipment_id ?? null,
      shiprocketAwb: order.shiprocket_awb ?? null,
      shiprocketCourier: order.shiprocket_courier ?? null,
      createdAt: order.created_at,
      paidAt: order.paid_at ?? null,
      shippedAt: order.shipped_at ?? null,
      deliveredAt: order.delivered_at ?? null,
      customer: user ?? null,
      paymentAttempts: attempts.results ?? [],
      refunds: refunds.results ?? [],
      disputes: disputes.results ?? [],
      auditLogs: auditLogs.results ?? [],
    },
  });
});

// ─── POST /api/admin/orders/:id/ship ────────────────────────────────────────

const shipSchema = z.object({
  courierId: z.number().optional(),
  lengthCm: z.number().positive().optional().default(30),
  breadthCm: z.number().positive().optional().default(25),
  heightCm: z.number().positive().optional().default(5),
  weightKg: z.number().positive().optional().default(0.5),
});

adminOrders.post('/:id/ship', requirePermission('orders.fulfill'), zValidator('json', shipSchema), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const body = c.req.valid('json');

  const result = await bookShiprocketForOrder(c.env, id, {
    actorId: adminId,
    courierId: body.courierId,
    lengthCm: body.lengthCm,
    breadthCm: body.breadthCm,
    heightCm: body.heightCm,
    weightKg: body.weightKg,
    mode: 'manual',
    executionCtx: c.executionCtx,
  });

  if (!result.ok) {
    return c.json(
      { success: false, error: { code: result.code, message: result.message, status: result.status } },
      result.status as 400 | 404 | 409 | 422 | 502 | 503,
    );
  }

  await logAdminOrderAction(
    c.env.DB,
    adminId,
    'FULFILL_SHIPROCKET',
    id,
    {
      shipmentId: result.data.shiprocketShipmentId,
      srOrderId: result.data.shiprocketOrderId,
      awbCode: result.data.shiprocketAwb,
      courierName: result.data.courierPartner,
      pickupScheduled: result.data.pickupScheduled,
      pickupWarning: result.data.pickupWarning,
    },
    ip,
  );

  return c.json({ success: true, data: result.data });
});

// ─── POST /api/admin/orders/:id/cancel-shipment ──────────────────────────────

adminOrders.post('/:id/cancel-shipment', requirePermission('orders.fulfill'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const env = c.env;

  const order = await getOrderById(env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }
  if (order.status !== 'shipped' && order.status !== 'ndr_pending') {
    return c.json(
      {
        success: false,
        error: {
          code: 'INVALID_ORDER_STATE',
          message: `Cannot cancel shipment when order status is '${order.status}'.`,
          status: 400,
        },
      },
      400,
    );
  }

  let shiprocketCancelled = false;
  let shiprocketWarning: string | undefined;
  if (order.shiprocket_order_id && env.SHIPROCKET_EMAIL && env.SHIPROCKET_PASSWORD) {
    try {
      const srToken = await getShiprocketToken(env.CATALOG_KV, env.SHIPROCKET_EMAIL, env.SHIPROCKET_PASSWORD);
      await cancelShiprocketOrder(srToken, [Number(order.shiprocket_order_id)]);
      shiprocketCancelled = true;
    } catch (err: unknown) {
      shiprocketWarning = err instanceof Error ? err.message : 'Shiprocket cancel call skipped';
    }
  }

  const now = nowIso();
  await env.DB
    .prepare(
      `UPDATE orders
       SET status = 'confirmed',
           courier_partner = NULL,
           tracking_number = NULL,
           shiprocket_order_id = NULL,
           shiprocket_shipment_id = NULL,
           shiprocket_awb = NULL,
           shiprocket_courier = NULL,
           shipped_at = NULL,
           updated_at = ?1
       WHERE id = ?2`,
    )
    .bind(now, order.id)
    .run();

  await appendOrderAuditLog(
    env.DB,
    order.id,
    'shipment_cancelled',
    `Shipment cancelled & returned to Ready-to-Ship queue (prev AWB: ${order.shiprocket_awb || order.tracking_number || 'none'}${shiprocketWarning ? `, note: ${shiprocketWarning}` : ''})`,
    adminId,
  );
  await logAdminOrderAction(
    env.DB,
    adminId,
    'CANCEL_SHIPMENT',
    id,
    { prevAwb: order.shiprocket_awb || order.tracking_number, shiprocketCancelled, shiprocketWarning },
    ip,
  );

  return c.json({
    success: true,
    data: { orderId: id, status: 'confirmed', shiprocketCancelled, shiprocketWarning },
  });
});

// ─── POST /api/admin/orders/:id/mark-delivered ───────────────────────────────

adminOrders.post('/:id/mark-delivered', requirePermission('orders.fulfill'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const env = c.env;

  const order = await getOrderById(env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }
  if (!['shipped', 'ndr_pending', 'confirmed', 'processing'].includes(order.status)) {
    return c.json(
      {
        success: false,
        error: {
          code: 'INVALID_ORDER_STATE',
          message: `Cannot mark order delivered from '${order.status}' status.`,
          status: 400,
        },
      },
      400,
    );
  }
  if (order.payment_status !== 'paid' && order.payment_status !== 'partially_refunded') {
    return c.json(
      {
        success: false,
        error: { code: 'UNPAID_ORDER', message: 'Cannot mark an unpaid order as delivered.', status: 400 },
      },
      400,
    );
  }

  const deliveredAt = nowIso();
  await env.DB
    .prepare(`UPDATE orders SET status = 'delivered', delivered_at = ?1, updated_at = ?1 WHERE id = ?2`)
    .bind(deliveredAt, order.id)
    .run();

  await appendOrderAuditLog(
    env.DB,
    order.id,
    'delivered',
    `Order marked delivered by admin (${order.courier_partner || 'Manual Delivery'})`,
    adminId,
  );
  await logAdminOrderAction(env.DB, adminId, 'MARK_DELIVERED', id, { deliveredAt }, ip);

  const userRow = await env.DB
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();
  if (userRow?.email) {
    c.executionCtx.waitUntil(
      recordAndSendEmail(
        env.DB,
        `order_delivered:${order.order_number}`,
        'order_delivered',
        userRow.email,
        { orderNumber: order.order_number },
        () => sendOrderDeliveredEmail(env.RESEND_API_KEY, userRow.email, order.order_number, env.RESEND_FROM_EMAIL),
      ).catch(() => {}),
    );
  }

  return c.json({ success: true, data: { orderId: id, status: 'delivered', deliveredAt } });
});

// ─── GET /api/admin/orders/:id/tracking ──────────────────────────────────────

adminOrders.get('/:id/tracking', requirePermission('orders.read'), async (c) => {
  const id = c.req.param('id');
  const env = c.env;

  const order = await getOrderById(env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  const awb = order.shiprocket_awb || order.tracking_number;
  if (!awb) {
    return c.json(
      { success: false, error: { code: 'NO_TRACKING', message: 'No tracking or AWB code assigned.', status: 400 } },
      400,
    );
  }

  try {
    if (!env.SHIPROCKET_EMAIL || !env.SHIPROCKET_PASSWORD) {
      throw new Error('Shiprocket credentials not configured');
    }
    const srToken = await getShiprocketToken(env.CATALOG_KV, env.SHIPROCKET_EMAIL, env.SHIPROCKET_PASSWORD);
    const tracking = await trackShiprocketShipment(srToken, awb);

    if (tracking.currentStatus === 'DELIVERED' && order.status !== 'delivered') {
      const deliveredTime = tracking.deliveredAt || nowIso();
      await env.DB
        .prepare(`UPDATE orders SET status = 'delivered', delivered_at = ?1, updated_at = ?2 WHERE id = ?3`)
        .bind(deliveredTime, nowIso(), order.id)
        .run();
      await appendOrderAuditLog(env.DB, order.id, 'delivered', 'Synced DELIVERED from Shiprocket poll', 'admin_tracking_poll');

      const userRow = await env.DB.prepare(`SELECT email FROM users WHERE id = ?1`).bind(order.user_id).first<{ email: string }>();
      if (userRow?.email) {
        c.executionCtx.waitUntil(
          recordAndSendEmail(
            env.DB,
            `order_delivered:${order.order_number}`,
            'order_delivered',
            userRow.email,
            { orderNumber: order.order_number },
            () => sendOrderDeliveredEmail(env.RESEND_API_KEY, userRow.email, order.order_number, env.RESEND_FROM_EMAIL),
          ).catch(() => {}),
        );
      }
    }

    return c.json({
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.order_number,
        courierName: tracking.courierName,
        awbCode: tracking.awbCode,
        currentStatus: tracking.currentStatus,
        estimatedDeliveryDate: tracking.estimatedDeliveryDate,
        deliveredAt: tracking.deliveredAt,
        activityHistory: tracking.activityHistory,
      },
    });
  } catch (err: any) {
    return c.json({
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.order_number,
        courierName: order.courier_partner || 'Carrier',
        awbCode: awb,
        currentStatus: order.status.toUpperCase(),
        estimatedDeliveryDate: null,
        deliveredAt: order.delivered_at,
        activityHistory: [],
        note: `Real-time tracking unavailable: ${err.message}`,
      },
    });
  }
});

// ─── POST /api/admin/orders/pincode-check ────────────────────────────────────

const pincodeSchema = z.object({
  deliveryPincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
});

adminOrders.post('/pincode-check', requirePermission('orders.read', 'orders.fulfill'), zValidator('json', pincodeSchema), async (c) => {
  const { deliveryPincode } = c.req.valid('json');
  const env = c.env;
  const policy = resolveStorePolicy(env);
  const srSettings = await resolveShiprocketSettings(env.DB, env);
  const pickupPincode = srSettings.pickupPincode || policy.shiprocketPickupPincode;

  if (!pickupPincode || !env.SHIPROCKET_EMAIL || !env.SHIPROCKET_PASSWORD) {
    return c.json(
      {
        success: false,
        error: {
          code: 'SERVICEABILITY_UNCONFIGURED',
          message: 'Warehouse origin pincode (Admin Settings → Shiprocket Pickup PIN Code) or Shiprocket credentials missing.',
          status: 503,
        },
      },
      503,
    );
  }

  try {
    if (!env.SHIPROCKET_EMAIL || !env.SHIPROCKET_PASSWORD) {
      throw new Error('Shiprocket credentials not configured');
    }
    const srToken = await getShiprocketToken(env.CATALOG_KV, env.SHIPROCKET_EMAIL, env.SHIPROCKET_PASSWORD);
    const result = await checkShiprocketPincode(srToken, pickupPincode, deliveryPincode);
    await env.DB
      .prepare(
        `INSERT OR REPLACE INTO pincode_cache (pincode, serviceable, courier_data, cached_at)
         VALUES (?1, ?2, ?3, ?4)`,
      )
      .bind(
        deliveryPincode,
        result.serviceable ? 1 : 0,
        JSON.stringify({ courierName: result.courierName, estimatedDeliveryDays: result.estimatedDeliveryDays }),
        nowIso(),
      )
      .run();

    return c.json({
      success: true,
      data: {
        pincode: deliveryPincode,
        serviceable: result.serviceable,
        courierName: result.courierName,
        estimatedDeliveryDays: result.estimatedDeliveryDays,
      },
    });
  } catch (err: any) {
    if (policy.courierFailOpen) {
      return c.json({
        success: true,
        data: { pincode: deliveryPincode, serviceable: true, courierName: 'Standard Express', fallback: true },
      });
    }
    return c.json(
      {
        success: false,
        error: { code: 'COURIER_UNAVAILABLE', message: err.message, status: 502 },
      },
      502,
    );
  }
});

// ─── PATCH /api/admin/orders/:id/status ──────────────────────────────────────

const statusSchema = z.object({
  status: z.enum([
    'pending',
    'awaiting_capture',
    'confirmed',
    'confirmed_needs_allocation',
    'processing',
    'shipped',
    'ndr_pending',
    'delivered',
    'return_requested',
    'returned',
    'cancelled',
    'refunded',
  ]),
  reason: z.string().max(300).optional(),
});

adminOrders.patch('/:id/status', requirePermission('orders.fulfill'), zValidator('json', statusSchema), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const { status, reason } = c.req.valid('json');

  const order = await getOrderById(c.env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  const PAID_ONLY_STATUSES = ['confirmed', 'confirmed_needs_allocation', 'processing', 'shipped', 'delivered'];
  if (
    PAID_ONLY_STATUSES.includes(status) &&
    order.payment_status !== 'paid' &&
    order.payment_status !== 'partially_refunded'
  ) {
    return c.json(
      {
        success: false,
        error: {
          code: 'UNPAID_ORDER',
          message: `Cannot move an order with payment status '${order.payment_status}' to '${status}'.`,
          status: 400,
        },
      },
      400,
    );
  }

  if (status === 'cancelled' && (order.payment_status === 'pending' || order.payment_status === 'authorized')) {
    const released = await releaseOrderHoldOnFailure(
      c.env.DB,
      order.id,
      'cancelled',
      null,
      reason || 'Admin cancelled unpaid order',
      adminId,
    );
    if (!released) {
      return c.json(
        { success: false, error: { code: 'CANCEL_CONFLICT', message: 'Order state changed before cancellation completed.', status: 409 } },
        409,
      );
    }
  } else {
    await updateOrderStatus(c.env.DB, id, status);
    await appendOrderAuditLog(
      c.env.DB,
      id,
      'status_change',
      `Status changed from ${order.status} to ${status}${reason ? ` (${reason})` : ''}`,
      adminId,
    );
  }

  await logAdminOrderAction(
    c.env.DB,
    adminId,
    'UPDATE_ORDER_STATUS',
    id,
    { from: order.status, to: status, reason },
    ip,
  );

  return c.json({ success: true, data: { orderId: id, status } });
});

// ─── PATCH /api/admin/orders/:id/tracking ────────────────────────────────────

const trackingSchema = z.object({
  courierPartner: z.string().min(1).max(100),
  trackingNumber: z.string().min(1).max(100),
});

adminOrders.patch('/:id/tracking', requirePermission('orders.fulfill'), zValidator('json', trackingSchema), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const { courierPartner, trackingNumber } = c.req.valid('json');

  const order = await getOrderById(c.env.DB, id);
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  if (order.payment_status !== 'paid' && order.payment_status !== 'partially_refunded') {
    return c.json(
      {
        success: false,
        error: { code: 'UNPAID_ORDER', message: 'Cannot dispatch an order whose payment is not verified/paid.', status: 400 },
      },
      400,
    );
  }

  const shippedAt = nowIso();
  await updateOrderTracking(c.env.DB, id, { courierPartner, trackingNumber, shippedAt });
  await appendOrderAuditLog(
    c.env.DB,
    id,
    'ship',
    `Dispatched via ${courierPartner} (AWB: ${trackingNumber})`,
    adminId,
  );

  const user = await c.env.DB
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();

  if (user?.email) {
    c.executionCtx.waitUntil(
      recordAndSendEmail(
        c.env.DB,
        `order_shipped:${order.order_number}:${trackingNumber}`,
        'order_shipped',
        user.email,
        { orderNumber: order.order_number, courierPartner, trackingNumber },
        () =>
          sendOrderShippedEmail(
            c.env.RESEND_API_KEY,
            user.email,
            order.order_number,
            courierPartner,
            trackingNumber,
            c.env.RESEND_FROM_EMAIL,
          ),
      ).catch(() => {}),
    );
  }

  await logAdminOrderAction(
    c.env.DB,
    adminId,
    'SHIP_ORDER_MANUAL',
    id,
    { courierPartner, trackingNumber },
    ip,
  );

  return c.json({ success: true, data: { orderId: id, courierPartner, trackingNumber } });
});

// ─── POST /api/admin/orders/:id/refund ───────────────────────────────────────

const refundSchema = z.object({
  amountPaise: z.number().int().positive(),
  reason: z.string().min(3).max(300),
  restockItems: z.boolean().optional().default(false),
});

adminOrders.post('/:id/refund', requirePermission('orders.refund'), zValidator('json', refundSchema), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const { amountPaise, reason, restockItems } = c.req.valid('json');

  const order = (await getOrderById(c.env.DB, id)) as DbOrder | null;
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  try {
    const result = await initiateOrderRefund(
      c.env,
      order,
      amountPaise,
      reason,
      restockItems,
      adminId,
      c.executionCtx,
    );

    await logAdminOrderAction(
      c.env.DB,
      adminId,
      'INITIATE_REFUND',
      id,
      { ...result, reason, restockItems },
      ip,
    );

    return c.json({ success: true, data: result });
  } catch (err: any) {
    const msg = err?.message || 'Refund failed';
    const status = msg.startsWith('INVALID_REFUND_AMOUNT')
      ? 400
      : msg.startsWith('DISPUTE_FROZEN') || msg.startsWith('ORDER_NOT_PAID')
        ? 409
        : 502;
    return c.json(
      { success: false, error: { code: 'REFUND_REJECTED', message: msg, status } },
      status,
    );
  }
});

// ─── POST /api/admin/orders/:id/reconcile — Manual gateway reconciliation ────

adminOrders.post('/:id/reconcile', requirePermission('orders.fulfill', 'orders.refund'), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const env = c.env;

  const order = (await getOrderById(env.DB, id)) as DbOrder | null;
  if (!order) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } },
      404,
    );
  }

  if (order.payment_status === 'paid') {
    return c.json({ success: true, data: { reconciled: false, reason: 'Already paid', status: order.status } });
  }

  if (order.cf_order_id && order.cf_order_id.startsWith('order_') && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    const rzpOrder = await fetchRazorpayOrder(order.cf_order_id, env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET);
    if (rzpOrder.status === 'paid' && rzpOrder.amount === order.total_paise && rzpOrder.currency === 'INR') {
      const payments = await fetchRazorpayOrderPayments(order.cf_order_id, env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET);
      const captured = payments.find((p) => p.status === 'captured');
      const res = await finalizePaidOrder(
        env,
        order,
        captured?.id || order.cf_order_id,
        captured?.method || 'razorpay',
        order.cf_order_id,
        c.executionCtx,
        `admin_reconcile:${adminId}`,
      );
      await logAdminOrderAction(env.DB, adminId, 'RECONCILE_ORDER', id, res, ip);
      return c.json({ success: true, data: { reconciled: true, ...res } });
    }
    return c.json({ success: true, data: { reconciled: false, gatewayStatus: rzpOrder.status } });
  }

  const cfConfig = resolveCashfreeConfig(env);
  if (
    cfConfig.configured &&
    !order.cf_order_id?.startsWith('order_') &&
    !order.cf_order_id?.startsWith('test_order_')
  ) {
    const cf = await fetchCashfreeOrder(
      order.order_number,
      cfConfig.appId,
      cfConfig.secretKey,
      cfConfig.apiUrl,
      cfConfig.apiVersion,
    );
    if (
      cf.status === 'PAID' &&
      cf.amountPaise === order.total_paise &&
      cf.currency === 'INR'
    ) {
      const gatewayRef = cf.cfOrderId || order.cf_order_id || order.order_number;
      const res = await finalizePaidOrder(
        env,
        order,
        cf.paymentId || gatewayRef,
        cf.paymentMethod || 'cashfree',
        gatewayRef,
        c.executionCtx,
        `admin_reconcile:${adminId}`,
      );
      await logAdminOrderAction(env.DB, adminId, 'RECONCILE_ORDER', id, res, ip);
      return c.json({ success: true, data: { reconciled: true, ...res } });
    }
    return c.json({
      success: true,
      data: {
        reconciled: false,
        gatewayStatus: cf.status,
        latestPaymentStatus: cf.latestPaymentStatus,
        detail: cf.paymentMessage,
      },
    });
  }

  return c.json({ success: true, data: { reconciled: false, reason: 'No active gateway session found' } });
});

// ─── PATCH /api/admin/orders/:id/returns/:returnId ──────────────────────────

const returnReviewSchema = z.object({
  status: z.enum(['approved', 'rejected', 'pickup_scheduled', 'received', 'inspected', 'refunded', 'closed']),
  adminNotes: z.string().max(400).optional(),
  restockItems: z.boolean().optional().default(false),
});

adminOrders.patch('/:id/returns/:returnId', requirePermission('returns.manage'), zValidator('json', returnReviewSchema), async (c) => {
  const orderId = c.req.param('id');
  const returnId = c.req.param('returnId');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const body = c.req.valid('json');

  const ret = await c.env.DB
    .prepare(`SELECT * FROM return_requests WHERE id = ?1 AND order_id = ?2 LIMIT 1`)
    .bind(returnId, orderId)
    .first<Record<string, unknown>>();
  if (!ret) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Return request not found.', status: 404 } }, 404);
  }

  await c.env.DB
    .prepare(`UPDATE return_requests SET status = ?1, admin_notes = COALESCE(?2, admin_notes), updated_at = ?3 WHERE id = ?4`)
    .bind(body.status, body.adminNotes ?? null, nowIso(), returnId)
    .run();

  if (body.restockItems && (body.status === 'inspected' || body.status === 'refunded')) {
    const items = await c.env.DB
      .prepare(`SELECT id, variant_id, quantity, COALESCE(refunded_qty, 0) AS refunded_qty FROM order_items WHERE order_id = ?1`)
      .bind(orderId)
      .all<{ id: string; variant_id: string; quantity: number; refunded_qty: number }>();

    const restockedItems: Array<{ variant_id: string; qty: number }> = [];
    for (const item of items.results ?? []) {
      const remaining = Math.max(0, Number(item.quantity) - Number(item.refunded_qty || 0));
      if (remaining <= 0) continue;
      const claim = await c.env.DB
        .prepare(
          `UPDATE order_items
           SET refunded_qty = COALESCE(refunded_qty, 0) + ?1
           WHERE id = ?2 AND (quantity - COALESCE(refunded_qty, 0)) >= ?1`,
        )
        .bind(remaining, item.id)
        .run();
      if ((claim.meta.changes ?? 0) === 1) {
        await restockCommittedStock(c.env.DB, item.variant_id, remaining);
        restockedItems.push({ variant_id: item.variant_id, qty: remaining });
      }
    }
    if (restockedItems.length > 0) {
      await recordInventoryMovements(
        c.env.DB,
        restockedItems.map((item) => ({
          variantId: item.variant_id,
          orderId,
          movementType: 'return_restock',
          qtyDelta: item.qty,
          actorId: adminId,
          notes: `Return ${returnId} inspected & restocked`,
        })),
      );
    }
  }

  await logAdminOrderAction(c.env.DB, adminId, 'REVIEW_RETURN', orderId, { returnId, ...body }, ip);
  return c.json({ success: true, data: { returnId, status: body.status } });
});

// ─── POST /api/admin/orders/:id/cancel ───────────────────────────────────────

adminOrders.post('/:id/cancel', requirePermission('orders.cancel'), zValidator('json', z.object({ reason: z.string().min(3).max(300) })), async (c) => {
  const id = c.req.param('id');
  const adminId = c.get('userId');
  const ip = c.req.header('CF-Connecting-IP') ?? null;
  const { reason } = c.req.valid('json');

  const order = await getOrderById(c.env.DB, id);
  if (!order) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Order not found.', status: 404 } }, 404);
  }

  if (order.shiprocket_order_id && c.env.SHIPROCKET_EMAIL && c.env.SHIPROCKET_PASSWORD) {
    try {
      const srId = Number(order.shiprocket_order_id);
      if (Number.isInteger(srId) && srId > 0) {
        const srToken = await getShiprocketToken(c.env.CATALOG_KV, c.env.SHIPROCKET_EMAIL, c.env.SHIPROCKET_PASSWORD);
        await cancelShiprocketOrder(srToken, [srId]);
      }
    } catch {}
  }

  if (order.payment_status === 'paid' || order.payment_status === 'partially_refunded') {
    const refundable = Math.max(0, order.total_paise - (order.refunded_paise ?? 0));
    if (refundable > 0) {
      await initiateOrderRefund(c.env, order, refundable, reason, true, adminId, c.executionCtx);
    }
    await c.env.DB
      .prepare(`UPDATE orders SET status = 'cancelled', cancellation_reason = ?1, cancelled_at = ?2, updated_at = ?2 WHERE id = ?3`)
      .bind(reason, nowIso(), order.id)
      .run();
  } else {
    const released = await releaseOrderHoldOnFailure(c.env.DB, order.id, 'cancelled', null, reason, adminId);
    if (!released) {
      return c.json(
        { success: false, error: { code: 'CANCEL_CONFLICT', message: 'Order state changed before cancellation completed.', status: 409 } },
        409,
      );
    }
  }

  await notifyOrderCancelled(c.env, order, reason, c.executionCtx);
  await logAdminOrderAction(c.env.DB, adminId, 'ADMIN_CANCEL_ORDER', id, { reason }, ip);
  return c.json({ success: true, data: { orderId: id, status: 'cancelled' } });
});

export default adminOrders;
