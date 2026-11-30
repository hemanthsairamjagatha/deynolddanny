/**
 * DEYNOLD DANNY — Financial, Inventory & Order Lifecycle State Machine
 *
 * Centralizes paid-order finalization, late-capture safe allocation,
 * idempotent payment-failure stock rollback, duplicate-capture handling,
 * and refund accounting across client verify, webhooks, cron, and admin endpoints.
 */

import type { Env } from '../types/bindings.js';
import type { DbOrder } from '../types/models.js';
import { resolveStorePolicy } from '../config/policy.js';
import { nowIso, runBatch } from '../db/client.js';
import { generateId } from './crypto.js';
import { formatPaiseToDisplay, paiseToRupeesFloat } from './money.js';
import {
  commitHeldStock,
  commitUnreservedLateStock,
  recordInventoryMovements,
  restockCommittedStock,
  rollbackStock,
} from './stockEngine.js';
import {
  createRazorpayRefund,
} from './razorpay.js';
import { createCashfreeRefund, resolveCashfreeConfig } from './cashfree.js';
import { attemptAutoBookShiprocketOnPayment } from './orderFulfillment.js';
import {
  recordAndSendEmail,
  sendOrderCancelledEmail,
  sendOrderConfirmedEmail,
  sendRefundProcessedEmail,
  type OrderEmailItem,
} from './resend.js';

export async function appendOrderAuditLog(
  db: D1Database,
  orderId: string,
  action: string,
  detail: string,
  performedBy: string,
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO order_audit_logs (id, order_id, action, detail, performed_by, created_at)
         VALUES (hex(randomblob(8)), ?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(orderId, action, detail, performedBy, nowIso())
      .run();
  } catch {
    // Audit logging should never abort an already-committed state change
  }
}

/**
 * Transitions a pending/authorized/cancelled-by-timeout order to confirmed+paid
 * inside an atomic lock (`WHERE stock_committed = 0`) so stock is committed at most once.
 */
export async function finalizePaidOrder(
  env: Env,
  order: DbOrder,
  paymentId: string,
  paymentMethod: string | null,
  gatewayOrderId: string | null,
  executionCtx: { waitUntil(p: Promise<unknown>): void },
  source: string,
): Promise<{ status: DbOrder['status']; paymentStatus: 'paid'; allocated: boolean }> {
  const db = env.DB;
  const now = nowIso();

  // Atomic commit claim prevents double stock deduction across verify + webhook races
  const claim = await db
    .prepare(
      `UPDATE orders
       SET payment_status = 'paid',
           cf_payment_id = COALESCE(?1, cf_payment_id),
           payment_method = COALESCE(?2, payment_method),
           paid_at = COALESCE(paid_at, ?3),
           stock_committed = 1,
           updated_at = ?3
       WHERE id = ?4
         AND stock_committed = 0`,
    )
    .bind(paymentId, paymentMethod ?? 'cashfree', now, order.id)
    .run();

  if ((claim.meta.changes ?? 0) === 0) {
    // Check for true duplicate capture of a different paymentId on an already-paid order
    if (
      order.cf_payment_id &&
      paymentId &&
      order.cf_payment_id !== paymentId
    ) {
      await handleDuplicateCapture(env, order, paymentId, executionCtx, source);
    }
    const fresh = await db
      .prepare(`SELECT status FROM orders WHERE id = ?1`)
      .bind(order.id)
      .first<{ status: DbOrder['status'] }>();
    return {
      status: fresh?.status ?? order.status,
      paymentStatus: 'paid',
      allocated: true,
    };
  }

  const orderItemsRes = await db
    .prepare(
      `SELECT variant_id, title_snapshot, size_snapshot, color_snapshot, unit_price_paise, quantity
       FROM order_items WHERE order_id = ?1`,
    )
    .bind(order.id)
    .all<{
      variant_id: string;
      title_snapshot: string;
      size_snapshot: string;
      color_snapshot: string;
      unit_price_paise: number;
      quantity: number;
    }>();

  const items = orderItemsRes.results ?? [];
  let allocated = true;
  let nextStatus: DbOrder['status'] = 'confirmed';

  const freshClaimRow = await db
    .prepare(`SELECT stock_released FROM orders WHERE id = ?1 LIMIT 1`)
    .bind(order.id)
    .first<{ stock_released: number }>();
  const effectiveStockReleased = freshClaimRow?.stock_released ?? order.stock_released;

  if (effectiveStockReleased === 1) {
    // Late capture after cron reaper released reservation: safely try unreserved stock only
    const committedLate: Array<{ variant_id: string; quantity: number }> = [];
    for (const item of items) {
      const ok = await commitUnreservedLateStock(db, item.variant_id, item.quantity);
      if (ok) {
        committedLate.push(item);
      } else {
        allocated = false;
        break;
      }
    }

    if (!allocated) {
      // Compensate any partial late commits and route to manual allocation queue
      for (const item of committedLate) {
        await restockCommittedStock(db, item.variant_id, item.quantity);
      }
      nextStatus = 'confirmed_needs_allocation';
      await db
        .prepare(`UPDATE orders SET status = 'confirmed_needs_allocation', stock_committed = 0, updated_at = ?1 WHERE id = ?2`)
        .bind(now, order.id)
        .run();
      await appendOrderAuditLog(
        db,
        order.id,
        'late_capture_needs_allocation',
        `Payment ${paymentId} captured after hold expiry; insufficient unreserved stock. Escalated for manual allocation or refund.`,
        source,
      );
    } else if (committedLate.length > 0) {
      await recordInventoryMovements(
        db,
        committedLate.map((item) => ({
          variantId: item.variant_id,
          orderId: order.id,
          movementType: 'commit',
          qtyDelta: -item.quantity,
          actorId: source,
          notes: 'Late capture allocated from unreserved stock',
        })),
      );
    }
  } else {
    // Normal reservation active: deduct held stock without touching other buyers' holds
    const committedItems: Array<{ variant_id: string; quantity: number }> = [];
    for (const item of items) {
      const ok = await commitHeldStock(db, item.variant_id, item.quantity);
      if (ok) {
        committedItems.push(item);
      } else {
        allocated = false;
        break;
      }
    }

    if (!allocated) {
      for (const item of committedItems) {
        await restockCommittedStock(db, item.variant_id, item.quantity);
      }
      nextStatus = 'confirmed_needs_allocation';
      await db
        .prepare(`UPDATE orders SET status = 'confirmed_needs_allocation', stock_committed = 0, updated_at = ?1 WHERE id = ?2`)
        .bind(now, order.id)
        .run();
      await appendOrderAuditLog(
        db,
        order.id,
        'allocation_drift',
        `Held stock mismatch while finalizing payment ${paymentId}; compensated partial commits and flagged for ops review.`,
        source,
      );
    } else if (committedItems.length > 0) {
      await recordInventoryMovements(
        db,
        committedItems.map((item) => ({
          variantId: item.variant_id,
          orderId: order.id,
          movementType: 'commit',
          qtyDelta: -item.quantity,
          actorId: source,
          notes: `Committed held stock on payment ${paymentId}`,
        })),
      );
    }
  }

  await runBatch(db, [
    db
      .prepare(`UPDATE orders SET status = ?1, updated_at = ?2 WHERE id = ?3`)
      .bind(nextStatus, now, order.id),
    db
      .prepare(
        `UPDATE payment_attempts
         SET status = 'captured', gateway_payment_id = COALESCE(?1, gateway_payment_id), updated_at = ?2
         WHERE order_id = ?3 AND (gateway_order_id = ?4 OR ?4 IS NULL)`,
      )
      .bind(paymentId, now, order.id, gatewayOrderId),
    db
      .prepare(
        `UPDATE coupons
         SET used_count = used_count + 1
         WHERE id IN (
           SELECT cr.coupon_id
           FROM coupon_redemptions cr
           WHERE cr.order_id = ?1
             AND cr.status = 'released'
             AND NOT EXISTS (
               SELECT 1 FROM coupon_redemptions cr2
               WHERE cr2.coupon_id = cr.coupon_id
                 AND cr2.user_id = cr.user_id
                 AND cr2.status IN ('held', 'applied')
                 AND cr2.id != cr.id
             )
         )`,
      )
      .bind(order.id),
    db
      .prepare(
        `UPDATE coupon_redemptions
         SET status = 'applied'
         WHERE order_id = ?1
           AND (
             status = 'held'
             OR (
               status = 'released'
               AND NOT EXISTS (
                 SELECT 1 FROM coupon_redemptions cr2
                 WHERE cr2.coupon_id = coupon_redemptions.coupon_id
                   AND cr2.user_id = coupon_redemptions.user_id
                   AND cr2.status IN ('held', 'applied')
                   AND cr2.id != coupon_redemptions.id
               )
             )
           )`,
      )
      .bind(order.id),
    // Clear user's persisted bag only AFTER payment is confirmed
    db
      .prepare(
        `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ?1)`,
      )
      .bind(order.user_id),
  ]);

  await appendOrderAuditLog(
    db,
    order.id,
    'payment_confirmed',
    `Payment ${paymentId} (${paymentMethod ?? 'gateway'}) verified -> status ${nextStatus}`,
    source,
  );

  // Dispatch confirmation email asynchronously (idempotent via email_outbox dedupe key)
  const userRow = await db
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();

  if (userRow?.email) {
    const emailItems: OrderEmailItem[] = items.map((r) => ({
      title: r.title_snapshot,
      size: r.size_snapshot,
      color: r.color_snapshot,
      quantity: r.quantity,
      unitPrice: formatPaiseToDisplay(r.unit_price_paise),
    }));
    const totalFormatted = formatPaiseToDisplay(order.total_paise);

    executionCtx.waitUntil(
      recordAndSendEmail(
        db,
        `order_confirmed:${order.order_number}`,
        'order_confirmed',
        userRow.email,
        { orderNumber: order.order_number, totalFormatted },
        () =>
          sendOrderConfirmedEmail(
            env.RESEND_API_KEY,
            userRow.email,
            order.order_number,
            totalFormatted,
            emailItems,
            env.RESEND_FROM_EMAIL,
          ),
      ).catch((err) => console.error('Order confirmation email failed:', err)),
    );
  }

  // Trigger fail-safe Automated Shiprocket booking if enabled in Admin Shipping Center
  if (nextStatus === 'confirmed') {
    executionCtx.waitUntil(
      attemptAutoBookShiprocketOnPayment(env, order.id, executionCtx).catch((err) =>
        console.error('Auto-Shiprocket fulfillment hook failed:', err),
      ),
    );
  }

  return { status: nextStatus, paymentStatus: 'paid', allocated };
}

/**
 * Releases reserved stock once for failed / user-dropped checkout attempts.
 */
export async function releaseOrderHoldOnFailure(
  db: D1Database,
  orderId: string,
  paymentStatus: 'failed' | 'user_dropped' | 'cancelled',
  gatewayPaymentId: string | null,
  reason: string,
  source: string,
): Promise<boolean> {
  const now = nowIso();
  const targetPayStatus = paymentStatus === 'cancelled' ? 'failed' : paymentStatus;

  const claim = await db
    .prepare(
      `UPDATE orders
       SET status = 'cancelled',
           payment_status = ?1,
           cf_payment_id = COALESCE(?2, cf_payment_id),
           cancellation_reason = ?3,
           cancelled_at = ?4,
           stock_released = 1,
           updated_at = ?4
       WHERE id = ?5
         AND payment_status NOT IN ('paid', 'partially_refunded', 'refunded')
         AND stock_released = 0`,
    )
    .bind(targetPayStatus, gatewayPaymentId, reason, now, orderId)
    .run();

  if ((claim.meta.changes ?? 0) === 0) {
    return false;
  }

  const itemsRes = await db
    .prepare(`SELECT variant_id, quantity FROM order_items WHERE order_id = ?1`)
    .bind(orderId)
    .all<{ variant_id: string; quantity: number }>();

  const items = itemsRes.results ?? [];
  for (const item of items) {
    await rollbackStock(db, item.variant_id, item.quantity);
  }

  if (items.length > 0) {
    await recordInventoryMovements(
      db,
      items.map((item) => ({
        variantId: item.variant_id,
        orderId,
        movementType: 'release',
        qtyDelta: -item.quantity,
        actorId: source,
        notes: reason,
      })),
    );
  }

  await runBatch(db, [
    db
      .prepare(
        `UPDATE payment_attempts
         SET status = 'failed', failure_reason = ?1, updated_at = ?2
         WHERE order_id = ?3 AND status IN ('created', 'authorized')`,
      )
      .bind(reason, now, orderId),
    db
      .prepare(
        `UPDATE coupons
         SET used_count = MAX(0, used_count - 1)
         WHERE id IN (
           SELECT coupon_id FROM coupon_redemptions WHERE order_id = ?1 AND status = 'held'
         )`,
      )
      .bind(orderId),
    db
      .prepare(`UPDATE coupon_redemptions SET status = 'released' WHERE order_id = ?1 AND status = 'held'`)
      .bind(orderId),
  ]);

  await appendOrderAuditLog(db, orderId, 'cancel', reason, source);
  return true;
}

/**
 * Handles secondary captured payments for the same order under BD-13 rules.
 */
async function handleDuplicateCapture(
  env: Env,
  order: DbOrder,
  duplicatePaymentId: string,
  executionCtx: { waitUntil(p: Promise<unknown>): void },
  source: string,
): Promise<void> {
  const existingRefund = await env.DB
    .prepare(`SELECT id FROM refunds WHERE order_id = ?1 AND payment_id = ?2 LIMIT 1`)
    .bind(order.id, duplicatePaymentId)
    .first();
  if (existingRefund) return;

  const policy = resolveStorePolicy(env);
  const cfConfig = resolveCashfreeConfig(env);

  if (
    policy.autoRefundDuplicateCapture &&
    duplicatePaymentId.startsWith('pay_') &&
    env.RAZORPAY_KEY_ID &&
    env.RAZORPAY_KEY_SECRET
  ) {
    try {
      const rzpRefund = await createRazorpayRefund(
        duplicatePaymentId,
        order.total_paise,
        { reason: 'duplicate_capture_auto_refund', orderId: order.id },
        env.RAZORPAY_KEY_ID,
        env.RAZORPAY_KEY_SECRET,
      );
      await env.DB
        .prepare(
          `INSERT INTO refunds (id, order_id, payment_id, gateway, gateway_refund_id, amount_paise, reason, status, initiated_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, 'razorpay', ?4, ?5, 'Duplicate payment capture auto-refund', 'pending', ?6, ?7, ?7)`,
        )
        .bind(
          generateId('rfnd_'),
          order.id,
          duplicatePaymentId,
          rzpRefund.id,
          order.total_paise,
          source,
          nowIso(),
        )
        .run();

      await appendOrderAuditLog(
        env.DB,
        order.id,
        'duplicate_capture_refunded',
        `Duplicate capture ${duplicatePaymentId} auto-refunded (${rzpRefund.id})`,
        source,
      );
      return;
    } catch (err) {
      console.error('Auto-refund duplicate capture failed:', err);
    }
  } else if (
    policy.autoRefundDuplicateCapture &&
    !duplicatePaymentId.startsWith('pay_') &&
    !order.cf_order_id?.startsWith('test_') &&
    cfConfig.configured
  ) {
    try {
      const refundId = generateId('rfnd_');
      const cfRefund = await createCashfreeRefund(
        order.order_number,
        refundId,
        paiseToRupeesFloat(order.total_paise),
        'Duplicate payment capture auto-refund',
        cfConfig.appId,
        cfConfig.secretKey,
        cfConfig.apiUrl,
        cfConfig.apiVersion,
      );
      await env.DB
        .prepare(
          `INSERT INTO refunds (id, order_id, payment_id, gateway, gateway_refund_id, amount_paise, reason, status, initiated_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, 'cashfree', ?4, ?5, 'Duplicate payment capture auto-refund', 'pending', ?6, ?7, ?7)`,
        )
        .bind(
          refundId,
          order.id,
          duplicatePaymentId,
          cfRefund.cfRefundId,
          order.total_paise,
          source,
          nowIso(),
        )
        .run();

      await appendOrderAuditLog(
        env.DB,
        order.id,
        'duplicate_capture_refunded',
        `Duplicate Cashfree capture ${duplicatePaymentId} auto-refunded (${cfRefund.cfRefundId})`,
        source,
      );
      return;
    } catch (err) {
      console.error('Auto-refund duplicate Cashfree capture failed:', err);
    }
  }

  // Safe default pending BD-13 approval: hold in manual finance review queue
  await appendOrderAuditLog(
    env.DB,
    order.id,
    'duplicate_capture_manual_review',
    `Secondary payment ${duplicatePaymentId} captured on already-paid order (primary: ${order.cf_payment_id}). Awaiting manual refund or BD-13 auto-refund enablement.`,
    source,
  );
  void executionCtx;
}

/**
 * Initiates and records a partial or full refund against a paid order, enforcing
 * total_paise >= refunded_paise + amountPaise and active-dispute freeze protections.
 */
export async function initiateOrderRefund(
  env: Env,
  order: DbOrder,
  amountPaise: number,
  reason: string,
  restockItems: boolean,
  actorId: string,
  executionCtx: { waitUntil(p: Promise<unknown>): void },
): Promise<{
  refundId: string;
  gatewayRefundId: string;
  amountPaise: number;
  newRefundedPaise: number;
  paymentStatus: 'partially_refunded' | 'refunded';
}> {
  if (order.dispute_frozen === 1 || order.payment_status === 'disputed') {
    throw new Error('DISPUTE_FROZEN: Cannot refund order while an active payment dispute or chargeback is open.');
  }
  if (!['paid', 'partially_refunded'].includes(order.payment_status)) {
    throw new Error('ORDER_NOT_PAID: Only paid or partially refunded orders can be refunded.');
  }

  const alreadyRefunded = order.refunded_paise ?? 0;
  const maxRefundable = order.total_paise - alreadyRefunded;
  if (amountPaise <= 0 || amountPaise > maxRefundable) {
    throw new Error(
      `INVALID_REFUND_AMOUNT: Requested ${amountPaise} paise exceeds remaining refundable balance of ${maxRefundable} paise.`,
    );
  }

  // Atomically reserve the refundable balance in D1 BEFORE invoking external payment gateways
  // to prevent concurrent double-refund TOCTOU races.
  const claimNow = nowIso();
  const claimRes = await env.DB
    .prepare(
      `UPDATE orders
       SET refunded_paise = COALESCE(refunded_paise, 0) + ?1,
           updated_at = ?2
       WHERE id = ?3
         AND dispute_frozen = 0
         AND payment_status IN ('paid', 'partially_refunded')
         AND (total_paise - COALESCE(refunded_paise, 0)) >= ?1`,
    )
    .bind(amountPaise, claimNow, order.id)
    .run();

  if ((claimRes.meta.changes ?? 0) !== 1) {
    throw new Error(
      'INVALID_REFUND_AMOUNT: Concurrent or duplicate refund blocked — remaining refundable balance exceeded or order frozen.',
    );
  }

  const refundId = generateId('rfnd_');
  let gatewayRefundId = refundId;
  let gateway: 'razorpay' | 'cashfree' | 'manual' = 'manual';
  const paymentId = order.cf_payment_id || '';
  const cfConfig = resolveCashfreeConfig(env);

  try {
    if (paymentId.startsWith('pay_') && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
      const res = await createRazorpayRefund(
        paymentId,
        amountPaise,
        { orderId: order.id, orderNumber: order.order_number, reason },
        env.RAZORPAY_KEY_ID,
        env.RAZORPAY_KEY_SECRET,
      );
      gatewayRefundId = res.id;
      gateway = 'razorpay';
    } else if (
      order.cf_order_id &&
      !order.cf_order_id.startsWith('test_') &&
      !order.cf_order_id.startsWith('order_') &&
      cfConfig.configured
    ) {
      const res = await createCashfreeRefund(
        order.order_number,
        refundId,
        paiseToRupeesFloat(amountPaise),
        reason,
        cfConfig.appId,
        cfConfig.secretKey,
        cfConfig.apiUrl,
        cfConfig.apiVersion,
      );
      gatewayRefundId = res.cfRefundId;
      gateway = 'cashfree';
    }
  } catch (gatewayErr) {
    // Roll back atomic refund reservation if the external gateway rejected or failed
    await env.DB
      .prepare(
        `UPDATE orders
         SET refunded_paise = MAX(0, COALESCE(refunded_paise, 0) - ?1),
             updated_at = ?2
         WHERE id = ?3`,
      )
      .bind(amountPaise, nowIso(), order.id)
      .run()
      .catch((rollbackErr) => console.error('Failed to rollback refund reservation:', rollbackErr));
    throw gatewayErr;
  }

  const freshOrderRow = await env.DB
    .prepare(`SELECT refunded_paise, total_paise FROM orders WHERE id = ?1 LIMIT 1`)
    .bind(order.id)
    .first<{ refunded_paise: number; total_paise: number }>();

  const newRefundedPaise = freshOrderRow?.refunded_paise ?? alreadyRefunded + amountPaise;
  const isFullRefund = newRefundedPaise >= (freshOrderRow?.total_paise ?? order.total_paise);
  const nextPayStatus: 'partially_refunded' | 'refunded' = isFullRefund
    ? 'refunded'
    : 'partially_refunded';
  const now = nowIso();

  await runBatch(env.DB, [
    env.DB
      .prepare(
        `INSERT INTO refunds (id, order_id, payment_id, gateway, gateway_refund_id, amount_paise, reason, status, initiated_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)`,
      )
      .bind(
        refundId,
        order.id,
        paymentId || null,
        gateway,
        gatewayRefundId,
        amountPaise,
        reason,
        gateway === 'manual' ? 'processed' : 'pending',
        actorId,
        now,
      ),
    env.DB
      .prepare(
        `UPDATE orders
         SET payment_status = ?1,
             status = CASE WHEN ?2 = 1 THEN 'refunded' ELSE status END,
             updated_at = ?3
         WHERE id = ?4`,
      )
      .bind(nextPayStatus, isFullRefund ? 1 : 0, now, order.id),
  ]);

  if (restockItems && isFullRefund && order.stock_committed === 1) {
    const restockClaim = await env.DB
      .prepare(`UPDATE orders SET stock_committed = 0, updated_at = ?1 WHERE id = ?2 AND stock_committed = 1`)
      .bind(now, order.id)
      .run();

    if ((restockClaim.meta.changes ?? 0) === 1) {
      const itemsRes = await env.DB
        .prepare(`SELECT id, variant_id, quantity, COALESCE(refunded_qty, 0) AS refunded_qty FROM order_items WHERE order_id = ?1`)
        .bind(order.id)
        .all<{ id: string; variant_id: string; quantity: number; refunded_qty: number }>();

      const restockedItems: Array<{ variantId: string; qty: number }> = [];
      for (const item of itemsRes.results ?? []) {
        const remainingQty = Math.max(0, Number(item.quantity) - Number(item.refunded_qty || 0));
        if (remainingQty <= 0) continue;
        const itemClaim = await env.DB
          .prepare(
            `UPDATE order_items
             SET refunded_qty = COALESCE(refunded_qty, 0) + ?1
             WHERE id = ?2 AND (quantity - COALESCE(refunded_qty, 0)) >= ?1`,
          )
          .bind(remainingQty, item.id)
          .run();
        if ((itemClaim.meta.changes ?? 0) === 1) {
          await restockCommittedStock(env.DB, item.variant_id, remainingQty);
          restockedItems.push({ variantId: item.variant_id, qty: remainingQty });
        }
      }
      if (restockedItems.length > 0) {
        await recordInventoryMovements(
          env.DB,
          restockedItems.map((item) => ({
            variantId: item.variantId,
            orderId: order.id,
            movementType: 'return_restock',
            qtyDelta: item.qty,
            actorId,
            notes: `Restocked on refund ${refundId}`,
          })),
        );
      }
    }
  }

  await appendOrderAuditLog(
    env.DB,
    order.id,
    'refund',
    `Refund ${gatewayRefundId} (${formatPaiseToDisplay(amountPaise)}): ${reason}`,
    actorId,
  );

  const userRow = await env.DB
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();

  if (userRow?.email) {
    const amountFormatted = formatPaiseToDisplay(amountPaise);
    executionCtx.waitUntil(
      recordAndSendEmail(
        env.DB,
        `refund:${refundId}`,
        'refund_processed',
        userRow.email,
        { orderNumber: order.order_number, amountFormatted },
        () =>
          sendRefundProcessedEmail(
            env.RESEND_API_KEY,
            userRow.email,
            order.order_number,
            amountFormatted,
            env.RESEND_FROM_EMAIL,
          ),
      ).catch((err) => console.error('Refund notification email failed:', err)),
    );
  }

  return {
    refundId,
    gatewayRefundId,
    amountPaise,
    newRefundedPaise,
    paymentStatus: nextPayStatus,
  };
}

export async function notifyOrderCancelled(
  env: Env,
  order: DbOrder,
  reason: string,
  executionCtx: { waitUntil(p: Promise<unknown>): void },
): Promise<void> {
  const userRow = await env.DB
    .prepare(`SELECT email FROM users WHERE id = ?1`)
    .bind(order.user_id)
    .first<{ email: string }>();
  if (!userRow?.email) return;

  executionCtx.waitUntil(
    recordAndSendEmail(
      env.DB,
      `order_cancelled:${order.order_number}`,
      'order_cancelled',
      userRow.email,
      { orderNumber: order.order_number, reason },
      () =>
        sendOrderCancelledEmail(
          env.RESEND_API_KEY,
          userRow.email,
          order.order_number,
          reason,
          env.RESEND_FROM_EMAIL,
        ),
    ).catch((err) => console.error('Order cancelled email failed:', err)),
  );
}
