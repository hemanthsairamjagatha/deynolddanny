import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../types/bindings.js';
import type { ApiCheckoutResponse } from '../types/api.js';
import { resolveStorePolicy } from '../config/policy.js';
import { STOCK_RESERVATION_MINUTES } from '../config/constants.js';
import { authRequired } from '../middleware/auth.js';
import { checkD1RateLimit, createRateLimitResponse, getClientIp } from '../middleware/rateLimit.js';
import {
  getOrCreateCart,
  getCartWithItems,
  addCartItem,
  clearCart,
  mergeGuestCart,
} from '../db/queries/cart.js';
import {
  createOrderWithItems,
  getOrderById,
  type CreateOrderItemInput,
} from '../db/queries/orders.js';
import { nowIso, runBatch } from '../db/client.js';
import { generateId } from '../services/crypto.js';
import { atomicHoldAllOrRollback, recordInventoryMovements } from '../services/stockEngine.js';
import {
  releaseOrderHoldOnFailure,
  appendOrderAuditLog,
  finalizePaidOrder,
} from '../services/orderLifecycle.js';
import { createRazorpayOrder } from '../services/razorpay.js';
import {
  createCashfreeOrder,
  fetchCashfreeOrder,
  resolveCashfreeConfig,
} from '../services/cashfree.js';
import { formatPaiseToDisplay, paiseToRupeesFloat } from '../services/money.js';

const checkout = new Hono<{ Bindings: Env }>();

function isPublicHttpsOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false;
  const clean = origin.trim().replace(/\/+$/, '');
  return (
    clean.startsWith('https://') &&
    !/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)
  );
}

function safeOriginFromUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function resolveAllowedReturnOrigins(env: Env): Set<string> {
  const origins = new Set<string>(
    [
      safeOriginFromUrl(env.FRONTEND_URL),
      safeOriginFromUrl(env.ADMIN_URL),
      safeOriginFromUrl(env.BACKEND_URL),
      'https://deynolddanny.com',
      'https://www.deynolddanny.com',
      'https://deynolddanny.co.in',
      'https://www.deynolddanny.co.in',
      'https://deynold-danny-backend.deynolddanny.workers.dev',
      ...(env.ALLOWED_ORIGINS
        ? env.ALLOWED_ORIGINS.split(',').map((s) => safeOriginFromUrl(s.trim()))
        : []),
    ].filter((u): u is string => Boolean(u)),
  );
  return origins;
}

function isAllowedReturnOrigin(origin: string | null, env: Env): origin is string {
  if (!origin) return false;
  const allowed = resolveAllowedReturnOrigins(env);
  if (allowed.has(origin)) return true;
  if (
    (env.ENVIRONMENT === 'development' || !env.ENVIRONMENT) &&
    (/^http:\/\/localhost:\d+$/.test(origin) || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  ) {
    return true;
  }
  return false;
}

/**
 * Resolves live HTTPS callback URLs for Cashfree return_url & notify_url strictly
 * against allowlisted storefront origins (never reflecting arbitrary untrusted Referer hosts).
 */
function resolveCashfreeCallbackUrls(
  reqUrl: string,
  originHeader: string | undefined,
  refererHeader: string | undefined,
  env: Env,
  orderId: string,
  orderNumber: string,
): { returnUrl: string; notifyUrl: string } {
  const reqOrigin = safeOriginFromUrl(reqUrl) || 'https://deynold-danny-backend.deynolddanny.workers.dev';
  const envBackendOrigin = safeOriginFromUrl(env.BACKEND_URL);
  const envFrontendOrigin = safeOriginFromUrl(env.FRONTEND_URL) || 'https://www.deynolddanny.co.in';
  const candidateClientOrigin = safeOriginFromUrl(originHeader) || safeOriginFromUrl(refererHeader);

  // notify_url must always reach this exact backend Worker over public HTTPS without redirects
  const notifyOrigin = isPublicHttpsOrigin(reqOrigin)
    ? reqOrigin
    : isPublicHttpsOrigin(envBackendOrigin)
      ? envBackendOrigin
      : reqOrigin;

  // return_url sends the customer's browser ONLY to a strictly allowlisted storefront origin
  const returnOrigin =
    isPublicHttpsOrigin(candidateClientOrigin) && isAllowedReturnOrigin(candidateClientOrigin, env)
      ? candidateClientOrigin
      : isPublicHttpsOrigin(envFrontendOrigin)
        ? envFrontendOrigin
        : isPublicHttpsOrigin(reqOrigin) && isAllowedReturnOrigin(reqOrigin, env)
          ? reqOrigin
          : envFrontendOrigin;

  return {
    returnUrl: `${returnOrigin}/checkout/confirmation?order_id=${encodeURIComponent(orderId)}&order_number=${encodeURIComponent(orderNumber)}`,
    notifyUrl: `${notifyOrigin}/api/payments/webhook`,
  };
}

const checkoutItemSchema = z.object({
  variantId: z.string().min(1),
  productId: z.string().optional(),
  size: z.string().optional(),
  color: z.string().optional(),
  quantity: z.number().int().min(1).max(10).default(1),
});

const checkoutSchema = z.object({
  shippingAddressId: z.string().optional(),
  shippingName: z.string().min(2, 'Full name must be at least 2 characters').max(100),
  shippingPhone: z
    .string()
    .transform((val) => {
      let digits = val.replace(/\D/g, '');
      if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
      if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
      return digits;
    })
    .refine((val) => /^[6-9]\d{9}$/.test(val), {
      message: 'Invalid Indian mobile number. Please provide a 10-digit mobile number.',
    }),
  shippingLine1: z.string().min(3, 'Address line must be at least 3 characters').max(200),
  shippingLine2: z.string().max(200).optional(),
  shippingCity: z.string().min(2, 'City is required').max(100),
  shippingState: z.string().min(2, 'State is required').max(100),
  shippingPincode: z
    .string()
    .transform((val) => val.replace(/\D/g, ''))
    .refine((val) => /^\d{6}$/.test(val), {
      message: 'Pincode must be 6 digits',
    }),
  shippingCountry: z.string().default('India'),
  couponCode: z.string().max(50).optional(),
  customerNotes: z.string().max(500).optional(),
  sessionId: z.string().optional(),
  clientExpectedTotalPaise: z.number().int().nonnegative().optional(),
  items: z.array(checkoutItemSchema).max(25).optional(),
});

function canonicalizeEmailForCoupon(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) local = local.slice(0, plusIdx);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

checkout.post(
  '/',
  authRequired,
  zValidator('json', checkoutSchema, (result, c) => {
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      return c.json(
        {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: firstIssue?.message || 'Invalid checkout information provided.',
            status: 400,
            details: result.error.issues,
          },
        },
        400,
      );
    }
  }),
  async (c) => {
    const userId = c.get('userId');
    const userEmail = c.get('userEmail');
    const clientIp = getClientIp(c);

    const userRl = await checkD1RateLimit(c.env.DB, `checkout_user:${userId}`, 12, 300);
    if (!userRl.allowed) {
      return c.json(createRateLimitResponse('Too many checkout attempts. Please wait a few minutes.'), 429);
    }
    const ipRl = await checkD1RateLimit(c.env.DB, `checkout_ip:${clientIp}`, 25, 300);
    if (!ipRl.allowed) {
      return c.json(createRateLimitResponse('Too many checkout requests from this network. Please wait a few minutes.'), 429);
    }

    const body = c.req.valid('json');
    const env = c.env;
    const policy = resolveStorePolicy(env);
    const cfConfig = resolveCashfreeConfig(env);
    const rawIdempotencyKey = c.req.header('Idempotency-Key')?.trim() || null;
    const idempotencyKey = rawIdempotencyKey ? `${userId}:${rawIdempotencyKey}` : null;

    // 0. Idempotency check: return existing active pending order (with recovered paymentSessionId)
    //    or alreadyPaid confirmation if key matches; reject cleanly if expired/cancelled so client gets a fresh session.
    if (idempotencyKey) {
      const existingOrder = await env.DB
        .prepare(`SELECT * FROM orders WHERE idempotency_key = ?1 AND user_id = ?2 LIMIT 1`)
        .bind(idempotencyKey, userId)
        .first<any>();

      if (existingOrder) {
        const latestAttempt = await env.DB
          .prepare(
            `SELECT * FROM payment_attempts WHERE order_id = ?1 ORDER BY attempt_number DESC LIMIT 1`,
          )
          .bind(existingOrder.id)
          .first<any>();

        const gw = (latestAttempt?.gateway ?? 'cashfree') as 'razorpay' | 'cashfree' | 'test';

        if (
          existingOrder.payment_status === 'paid' ||
          existingOrder.payment_status === 'partially_refunded'
        ) {
          const paidResp: ApiCheckoutResponse = {
            orderId: existingOrder.id,
            orderNumber: existingOrder.order_number,
            totalPaise: existingOrder.total_paise,
            totalFormatted: formatPaiseToDisplay(existingOrder.total_paise),
            alreadyPaid: true,
            gateway: gw,
            amount: existingOrder.total_paise,
            currency: 'INR',
            cfOrderId: gw === 'cashfree' ? latestAttempt?.gateway_order_id : undefined,
            cashfreeEnvironment: cfConfig.environment,
          };
          return c.json({ success: true, data: paidResp }, 200);
        }

        const nowEpoch = Math.floor(Date.now() / 1000);
        const isExpiredOrDead =
          existingOrder.status === 'cancelled' ||
          existingOrder.payment_status === 'failed' ||
          existingOrder.payment_status === 'user_dropped' ||
          (existingOrder.expires_epoch > 0 && existingOrder.expires_epoch < nowEpoch);

        // Detect if the customer modified coupon, expected total, or delivery details on a retry.
        // Never silently replay an older Cashfree/Razorpay session for a different amount or coupon!
        const incomingCoupon = (body.couponCode || '').trim().toUpperCase() || null;
        const existingCoupon = (existingOrder.coupon_code || '').trim().toUpperCase() || null;
        const couponChanged = incomingCoupon !== existingCoupon;
        const totalChanged =
          body.clientExpectedTotalPaise !== undefined &&
          body.clientExpectedTotalPaise !== existingOrder.total_paise;
        const incomingPhone10 = body.shippingPhone.replace(/\D/g, '').slice(-10);
        const existingPhone10 = String(existingOrder.shipping_phone || '').replace(/\D/g, '').slice(-10);
        const shippingChanged =
          body.shippingLine1.trim() !== String(existingOrder.shipping_line1 || '').trim() ||
          body.shippingPincode.trim() !== String(existingOrder.shipping_pincode || '').trim() ||
          incomingPhone10 !== existingPhone10;
        const paramsChanged = couponChanged || totalChanged || shippingChanged;

        if (paramsChanged) {
          // Verify with Cashfree before superseding so a background-settled payment is never double-charged
          if (!isExpiredOrDead && gw === 'cashfree' && cfConfig.configured) {
            try {
              const liveCf = await fetchCashfreeOrder(
                existingOrder.order_number,
                cfConfig.appId,
                cfConfig.secretKey,
                cfConfig.apiUrl,
                cfConfig.apiVersion,
              );
              if (liveCf.status === 'PAID') {
                await finalizePaidOrder(
                  env,
                  existingOrder,
                  liveCf.paymentId || `cf_order_${existingOrder.order_number}`,
                  liveCf.paymentMethod || 'cashfree',
                  liveCf.cfOrderId || existingOrder.cf_order_id,
                  c.executionCtx,
                  'checkout_idempotency_verify',
                );
                return c.json(
                  {
                    success: true,
                    data: {
                      orderId: existingOrder.id,
                      orderNumber: existingOrder.order_number,
                      totalPaise: existingOrder.total_paise,
                      totalFormatted: formatPaiseToDisplay(existingOrder.total_paise),
                      alreadyPaid: true,
                      gateway: 'cashfree',
                      amount: existingOrder.total_paise,
                      currency: 'INR',
                      cfOrderId: latestAttempt?.gateway_order_id || existingOrder.cf_order_id,
                      cashfreeEnvironment: cfConfig.environment,
                    } satisfies ApiCheckoutResponse,
                  },
                  200,
                );
              }
            } catch {
              // Non-fatal: proceed to supersede unpaid pending order
            }
          }

          if (!isExpiredOrDead) {
            await releaseOrderHoldOnFailure(
              env.DB,
              existingOrder.id,
              'cancelled',
              null,
              'Superseded by updated checkout request (coupon, total, or delivery details changed)',
              'checkout',
            );
          }
          // Detach idempotency key from the superseded/cancelled row so the updated checkout creates a fresh order
          await env.DB
            .prepare(`UPDATE orders SET idempotency_key = NULL WHERE id = ?1`)
            .bind(existingOrder.id)
            .run();
          try {
            await env.CATALOG_KV.delete(`cf:session:${existingOrder.id}`);
          } catch {
            // Non-fatal
          }
        } else {
          if (isExpiredOrDead) {
            return c.json(
              {
                success: false,
                error: {
                  code: 'ORDER_EXPIRED',
                  message: 'Your previous checkout session expired or was cancelled. Please retry to start a fresh payment session.',
                  status: 409,
                },
              },
              409,
            );
          }

          let restoredSessionId: string | undefined;
          let restoredCfEnv: 'sandbox' | 'production' = cfConfig.environment;
          if (gw === 'cashfree') {
            try {
              const cached = await env.CATALOG_KV.get<{
                paymentSessionId?: string;
                environment?: 'sandbox' | 'production';
              }>(`cf:session:${existingOrder.id}`, 'json');
              if (cached?.paymentSessionId) {
                restoredSessionId = cached.paymentSessionId;
                if (cached.environment) restoredCfEnv = cached.environment;
              }
            } catch {
              // Fall through to Cashfree API lookup
            }

            if (!restoredSessionId && cfConfig.configured) {
              try {
                const liveCf = await fetchCashfreeOrder(
                  existingOrder.order_number,
                  cfConfig.appId,
                  cfConfig.secretKey,
                  cfConfig.apiUrl,
                  cfConfig.apiVersion,
                );
                if (liveCf.status === 'PAID') {
                  await finalizePaidOrder(
                    env,
                    existingOrder,
                    liveCf.paymentId || `cf_order_${existingOrder.order_number}`,
                    liveCf.paymentMethod || 'cashfree',
                    liveCf.cfOrderId || existingOrder.cf_order_id,
                    c.executionCtx,
                    'checkout_idempotency_verify',
                  );
                  return c.json(
                    {
                      success: true,
                      data: {
                        orderId: existingOrder.id,
                        orderNumber: existingOrder.order_number,
                        totalPaise: existingOrder.total_paise,
                        totalFormatted: formatPaiseToDisplay(existingOrder.total_paise),
                        alreadyPaid: true,
                        gateway: 'cashfree',
                        amount: existingOrder.total_paise,
                        currency: 'INR',
                        cfOrderId: latestAttempt?.gateway_order_id || existingOrder.cf_order_id,
                        cashfreeEnvironment: cfConfig.environment,
                      } satisfies ApiCheckoutResponse,
                    },
                    200,
                  );
                }
                if (liveCf.paymentSessionId) {
                  restoredSessionId = liveCf.paymentSessionId;
                }
              } catch {
                // Non-fatal
              }
            }
          }

          const response: ApiCheckoutResponse = {
            orderId: existingOrder.id,
            orderNumber: existingOrder.order_number,
            totalPaise: existingOrder.total_paise,
            totalFormatted: formatPaiseToDisplay(existingOrder.total_paise),
            gateway: gw,
            razorpayOrderId:
              gw === 'razorpay' ? latestAttempt?.gateway_order_id : undefined,
            razorpayKeyId: gw === 'razorpay' ? env.RAZORPAY_KEY_ID : undefined,
            amount: existingOrder.total_paise,
            currency: 'INR',
            cfOrderId:
              gw === 'cashfree' ? (latestAttempt?.gateway_order_id || existingOrder.cf_order_id) : undefined,
            paymentSessionId: gw === 'cashfree' ? restoredSessionId : undefined,
            cashfreeEnvironment: restoredCfEnv,
          };
          return c.json({ success: true, data: response }, 200);
        }
      }
    }

    // 1. Merge guest cart if x-session-id belongs to an anonymous guest cart
    const sessionId = c.req.header('x-session-id') || body.sessionId;
    if (sessionId && /^sess_[a-zA-Z0-9_-]{8,80}$/.test(sessionId)) {
      try {
        await mergeGuestCart(env.DB, sessionId, userId);
      } catch {
        // Non-fatal
      }
    }

    const cartRecord = await getOrCreateCart(env.DB, { userId });
    let cartData = await getCartWithItems(env.DB, cartRecord.id);

    // Sync exact client variant IDs into D1 cart whenever client submits checkout items
    // so stale abandoned D1 cart lines never cause phantom PRICE_CHANGED totals, while always
    // resolving prices, stock, GST, and discounts authoritatively from D1.
    if (body.items && body.items.length > 0) {
      const mergedByVariant = new Map<string, number>();
      for (const item of body.items) {
        let directMatch = await env.DB
          .prepare(`SELECT id FROM product_variants WHERE id = ?1 AND is_active = 1`)
          .bind(item.variantId)
          .first<{ id: string }>();

        // Fallback resolution by productId/slug + size (+ optional color) when client sends synthetic IDs
        if (!directMatch && item.productId) {
          const prodRow = await env.DB
            .prepare(`SELECT id FROM products WHERE (id = ?1 OR slug = ?1) AND is_active = 1 LIMIT 1`)
            .bind(item.productId)
            .first<{ id: string }>();
          if (prodRow) {
            if (item.size && item.color) {
              directMatch = await env.DB
                .prepare(
                  `SELECT id FROM product_variants
                   WHERE product_id = ?1 AND is_active = 1
                     AND LOWER(size) = LOWER(?2) AND LOWER(color_name) = LOWER(?3)
                   ORDER BY (stock - reserved_stock) DESC LIMIT 1`,
                )
                .bind(prodRow.id, item.size.trim(), item.color.trim())
                .first<{ id: string }>();
            }
            if (!directMatch && item.size) {
              directMatch = await env.DB
                .prepare(
                  `SELECT id FROM product_variants
                   WHERE product_id = ?1 AND is_active = 1 AND LOWER(size) = LOWER(?2)
                   ORDER BY (stock - reserved_stock) DESC LIMIT 1`,
                )
                .bind(prodRow.id, item.size.trim())
                .first<{ id: string }>();
            }
            if (!directMatch) {
              directMatch = await env.DB
                .prepare(
                  `SELECT id FROM product_variants
                   WHERE product_id = ?1 AND is_active = 1
                   ORDER BY (stock - reserved_stock) DESC, sort_order ASC LIMIT 1`,
                )
                .bind(prodRow.id)
                .first<{ id: string }>();
            }
          }
        }

        if (!directMatch) {
          return c.json(
            {
              success: false,
              error: {
                code: 'INVALID_VARIANT',
                message: `Selected garment variant "${item.variantId}" is unavailable or discontinued.`,
                status: 400,
              },
            },
            400,
          );
        }
        const combinedQty = (mergedByVariant.get(directMatch.id) ?? 0) + item.quantity;
        if (combinedQty > 10) {
          return c.json(
            {
              success: false,
              error: {
                code: 'MAX_ITEM_QUANTITY',
                message: 'Maximum quantity of 10 units per garment variant exceeded.',
                status: 400,
              },
            },
            400,
          );
        }
        mergedByVariant.set(directMatch.id, combinedQty);
      }

      const existingMap = new Map<string, number>();
      for (const existingItem of cartData?.items ?? []) {
        existingMap.set(existingItem.variantId, existingItem.qty);
      }
      const needsSync =
        existingMap.size !== mergedByVariant.size ||
        Array.from(mergedByVariant.entries()).some(([vid, qty]) => existingMap.get(vid) !== qty);

      if (needsSync) {
        if ((cartData?.items.length ?? 0) > 0) {
          await clearCart(env.DB, cartRecord.id);
        }
        for (const [variantId, qty] of mergedByVariant.entries()) {
          await addCartItem(env.DB, cartRecord.id, variantId, qty);
        }
        cartData = await getCartWithItems(env.DB, cartRecord.id);
      }
    }

    if (!cartData || cartData.items.length === 0) {
      return c.json(
        {
          success: false,
          error: {
            code: 'EMPTY_CART',
            message: 'Your wardrobe selection is empty. Please add garments before checking out.',
            status: 400,
          },
        },
        400,
      );
    }

    // 2. Fetch authoritative variant/product catalog rows directly from DB in a single query (eliminates N+1)
    const variantMetaMap = new Map<
      string,
      { sku: string; hsnCode: string | null; gstRateBps: number }
    >();
    const uniqueVariantIds = Array.from(new Set(cartData.items.map((it) => it.variantId)));
    if (uniqueVariantIds.length > 0) {
      const placeholders = uniqueVariantIds.map((_, i) => `?${i + 1}`).join(', ');
      const metaRes = await env.DB
        .prepare(
          `SELECT pv.id, pv.sku, p.hsn_code, p.gst_rate_bps
           FROM product_variants pv
           JOIN products p ON p.id = pv.product_id
           WHERE pv.id IN (${placeholders})`,
        )
        .bind(...uniqueVariantIds)
        .all<{ id: string; sku: string; hsn_code: string | null; gst_rate_bps: number | null }>();

      for (const row of metaRes.results ?? []) {
        variantMetaMap.set(row.id, {
          sku: row.sku || row.id,
          hsnCode: row.hsn_code ?? null,
          gstRateBps: row.gst_rate_bps ?? policy.defaultGstRateBps,
        });
      }
    }
    for (const item of cartData.items) {
      if (!variantMetaMap.has(item.variantId)) {
        variantMetaMap.set(item.variantId, {
          sku: item.variantId,
          hsnCode: null,
          gstRateBps: policy.defaultGstRateBps,
        });
      }
    }

    // Read live admin payment & shipping policy overrides from store_settings
    let storeSettings: Record<string, unknown> = {};
    try {
      const sRow = await env.DB
        .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
        .first<{ settings_json: string }>();
      if (sRow?.settings_json) storeSettings = JSON.parse(sRow.settings_json);
    } catch {}

    const effectiveFreeThresholdPaise =
      typeof storeSettings.freeShippingThresholdPaise === 'number' && storeSettings.freeShippingThresholdPaise >= 0
        ? storeSettings.freeShippingThresholdPaise
        : policy.freeShippingThresholdPaise;
    const effectiveStandardShippingPaise =
      typeof storeSettings.standardShippingPaise === 'number' && storeSettings.standardShippingPaise >= 0
        ? storeSettings.standardShippingPaise
        : policy.standardShippingPaise;

    const subtotalPaise = cartData.items.reduce(
      (sum, item) => sum + item.pricePaise * item.qty,
      0,
    );

    const shippingPaise =
      subtotalPaise >= effectiveFreeThresholdPaise ? 0 : effectiveStandardShippingPaise;

    // 3. Validate coupon eligibility & per-user limit WITHOUT mutating counts before stock hold
    let discountPaise = 0;
    let resolvedCoupon: { id: string; code: string } | null = null;

    if (body.couponCode) {
      const normalizedCode = body.couponCode.trim();

      // If this same customer has an abandoned unpaid pending order holding this coupon,
      // verify it wasn't paid on Cashfree and release its hold so retrying checkout never locks out their own coupon.
      const heldPendingOrders = await env.DB
        .prepare(
          `SELECT o.*
           FROM coupon_redemptions cr
           JOIN coupons cp ON cp.id = cr.coupon_id
           JOIN orders o ON o.id = cr.order_id
           WHERE cp.code = ?1 COLLATE NOCASE
             AND cr.user_id = ?2
             AND cr.status = 'held'
             AND o.status = 'pending'
             AND o.payment_status = 'pending'
             AND o.stock_released = 0`,
        )
        .bind(normalizedCode, userId)
        .all<any>();

      for (const staleOrd of heldPendingOrders.results ?? []) {
        let alreadySettled = false;
        if (cfConfig.configured) {
          try {
            const liveCf = await fetchCashfreeOrder(
              staleOrd.order_number,
              cfConfig.appId,
              cfConfig.secretKey,
              cfConfig.apiUrl,
              cfConfig.apiVersion,
            );
            if (liveCf.status === 'PAID') {
              await finalizePaidOrder(
                env,
                staleOrd,
                liveCf.paymentId || `cf_order_${staleOrd.order_number}`,
                liveCf.paymentMethod || 'cashfree',
                liveCf.cfOrderId || staleOrd.cf_order_id,
                c.executionCtx,
                'checkout_coupon_hold_verify',
              );
              alreadySettled = true;
            }
          } catch {
            // Unpaid or non-existent on gateway — safe to release pending hold
          }
        }
        if (!alreadySettled) {
          await releaseOrderHoldOnFailure(
            env.DB,
            staleOrd.id,
            'cancelled',
            null,
            'Superseded by fresh checkout attempt with same promotional code',
            'checkout',
          );
          try {
            await env.CATALOG_KV.delete(`cf:session:${staleOrd.id}`);
          } catch {}
        }
      }

      const coupon = await env.DB
        .prepare(
          `SELECT * FROM coupons
           WHERE code = ?1 COLLATE NOCASE
             AND is_active = 1
             AND (expires_at IS NULL OR expires_at > ?2)
             AND (usage_limit IS NULL OR used_count < usage_limit)`,
        )
        .bind(normalizedCode, nowIso())
        .first<{
          id: string;
          code: string;
          discount_type: 'percentage' | 'fixed_amount';
          discount_value: number;
          min_order_paise: number;
          max_discount_paise: number | null;
        }>();

      if (!coupon || subtotalPaise < coupon.min_order_paise) {
        return c.json(
          {
            success: false,
            error: {
              code: 'INVALID_COUPON',
              message: !coupon
                ? 'Promotional code is invalid or expired.'
                : `Minimum order value of ${formatPaiseToDisplay(coupon.min_order_paise)} required for this coupon.`,
              status: 400,
            },
          },
          400,
        );
      }

      if (policy.singleUseCouponsPerUser) {
        const directPrior = await env.DB
          .prepare(
            `SELECT 1 FROM coupon_redemptions
             WHERE coupon_id = ?1 AND user_id = ?2 AND status IN ('held', 'applied')
             LIMIT 1`,
          )
          .bind(coupon.id, userId)
          .first();

        let aliasPrior = false;
        if (!directPrior && userEmail) {
          const canonicalTarget = canonicalizeEmailForCoupon(userEmail);
          const [cLocal, cDomain] = canonicalTarget.split('@');
          const prefix = cLocal ? `${cLocal[0]}%` : '%';
          const candidateUsers = await env.DB
            .prepare(
              `SELECT DISTINCT u.email
               FROM coupon_redemptions cr
               JOIN users u ON u.id = cr.user_id
               WHERE cr.coupon_id = ?1
                 AND cr.status IN ('held', 'applied')
                 AND LOWER(u.email) LIKE ?2
                 AND (
                   LOWER(u.email) LIKE '%@' || ?3
                   OR (?3 IN ('gmail.com', 'googlemail.com') AND (LOWER(u.email) LIKE '%@gmail.com' OR LOWER(u.email) LIKE '%@googlemail.com'))
                 )
               LIMIT 50`,
            )
            .bind(coupon.id, prefix, cDomain || '')
            .all<{ email: string }>();
          aliasPrior = (candidateUsers.results ?? []).some(
            (row) => canonicalizeEmailForCoupon(row.email) === canonicalTarget,
          );
        }

        if (directPrior || aliasPrior) {
          return c.json(
            {
              success: false,
              error: {
                code: 'COUPON_ALREADY_USED',
                message: 'This promotional code has already been used on your account.',
                status: 400,
              },
            },
            400,
          );
        }
      }

      if (coupon.discount_type === 'percentage') {
        const cappedPct = Math.min(100, Math.max(0, coupon.discount_value));
        discountPaise = Math.round(subtotalPaise * (cappedPct / 100));
        if (coupon.max_discount_paise) {
          discountPaise = Math.min(discountPaise, coupon.max_discount_paise);
        }
      } else {
        discountPaise = Math.min(coupon.discount_value, subtotalPaise);
      }
      resolvedCoupon = { id: coupon.id, code: coupon.code };
    }

    // Cap concurrent active unpaid pending checkouts per patron to prevent inventory reservation exhaustion
    const activePendingRow = await env.DB
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM orders
         WHERE user_id = ?1
           AND status = 'pending'
           AND payment_status = 'pending'
           AND stock_released = 0
           AND expires_epoch > ?2`,
      )
      .bind(userId, Math.floor(Date.now() / 1000))
      .first<{ cnt: number }>();
    if (Number(activePendingRow?.cnt ?? 0) >= 3) {
      return c.json(
        {
          success: false,
          error: {
            code: 'TOO_MANY_PENDING_ORDERS',
            message: 'You already have multiple pending checkouts reserving stock. Please complete or cancel an existing pending order first.',
            status: 429,
          },
        },
        429,
      );
    }

    // 4. Pro-rata line-item allocation for discounts & configurable tax computation
    const postDiscountTotalPaise = Math.max(0, subtotalPaise - discountPaise);
    let distributedDiscount = 0;
    let totalTaxPaise = 0;

    const lineItemInputs: Array<Omit<CreateOrderItemInput, 'orderId'>> = cartData.items.map(
      (item, idx) => {
        const grossLine = item.pricePaise * item.qty;
        const lineDiscount =
          idx === cartData.items.length - 1
            ? Math.max(0, discountPaise - distributedDiscount)
            : subtotalPaise > 0
              ? Math.round((grossLine / subtotalPaise) * discountPaise)
              : 0;
        distributedDiscount += lineDiscount;

        const netLine = Math.max(0, grossLine - lineDiscount);
        const meta = variantMetaMap.get(item.variantId)!;
        const rate = meta.gstRateBps / 10_000;
        const lineTax = policy.taxInclusive
          ? Math.round(netLine * (rate / (1 + rate)))
          : Math.round(netLine * rate);
        const lineTaxable = policy.taxInclusive ? netLine - lineTax : netLine;
        totalTaxPaise += lineTax;

        return {
          variantId: item.variantId,
          productId: item.productId,
          titleSnapshot: item.title,
          skuSnapshot: meta.sku,
          sizeSnapshot: item.size,
          colorSnapshot: item.color || 'Default',
          imageSnapshot: item.img || '/logo.png',
          unitPricePaise: Math.max(1, item.pricePaise),
          quantity: Math.max(1, item.qty),
          discountPaise: lineDiscount,
          taxablePaise: lineTaxable,
          taxPaise: lineTax,
          hsnCode: meta.hsnCode,
          gstRateBps: meta.gstRateBps,
        };
      },
    );

    const totalPaise = policy.taxInclusive
      ? postDiscountTotalPaise + shippingPaise
      : postDiscountTotalPaise + totalTaxPaise + shippingPaise;

    if (
      body.clientExpectedTotalPaise !== undefined &&
      body.clientExpectedTotalPaise !== totalPaise
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: 'PRICE_CHANGED',
            message: 'Bag total changed based on latest catalog or discount rules. Please review your summary before paying.',
            status: 409,
          },
        },
        409,
      );
    }

    // 5. Verify gateway availability BEFORE mutating inventory (Cashfree-first default, respecting admin overrides)
    const allowCashfree = storeSettings.enableCashfree !== false;
    const allowRazorpay = storeSettings.enableRazorpay !== false;
    const primaryGateway =
      storeSettings.primaryGateway === 'razorpay' ? 'razorpay' : 'cashfree';

    const isCashfreeConfigured = Boolean(allowCashfree && cfConfig.configured);
    const isRazorpayConfigured = Boolean(
      allowRazorpay &&
      env.RAZORPAY_KEY_ID &&
      env.RAZORPAY_KEY_SECRET &&
      !env.RAZORPAY_KEY_ID.toLowerCase().includes('placeholder') &&
      env.RAZORPAY_KEY_SECRET.length > 5,
    );

    const allowTestCheckout =
      !policy.isProductionLike &&
      (storeSettings.enableTestCheckout !== undefined
        ? Boolean(storeSettings.enableTestCheckout)
        : policy.allowTestCheckoutFallback);

    if (!isCashfreeConfigured && !isRazorpayConfigured && !allowTestCheckout) {
      return c.json(
        {
          success: false,
          error: {
            code: 'PAYMENT_GATEWAY_UNAVAILABLE',
            message: 'Secure payment processing is temporarily unavailable. Please try again shortly or contact client concierge.',
            status: 503,
          },
        },
        503,
      );
    }

    // Cashfree / Indian payment gateways require a minimum payable amount of ₹1.00 (100 paise)
    if ((isCashfreeConfigured || isRazorpayConfigured) && totalPaise < 100) {
      return c.json(
        {
          success: false,
          error: {
            code: 'MINIMUM_ORDER_AMOUNT',
            message: 'Payable order total must be at least ₹1.00 to authorize online payment.',
            status: 400,
          },
        },
        400,
      );
    }

    // 6. Atomic all-or-nothing stock hold across ALL cart items
    let stockHoldResult = await atomicHoldAllOrRollback(
      env.DB,
      cartData.items.map((it) => ({ variantId: it.variantId, quantity: it.qty })),
    );

    // If stock is blocked solely by THIS SAME customer's own abandoned unpaid pending order,
    // verify it isn't paid on Cashfree, release that stale hold, and retry stock hold once.
    if (!stockHoldResult.success) {
      const failedVariantId = cartData.items[stockHoldResult.failedIndex]?.variantId;
      if (failedVariantId) {
        const ownPendingHolds = await env.DB
          .prepare(
            `SELECT DISTINCT o.*
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
             WHERE o.user_id = ?1
               AND o.status = 'pending'
               AND o.payment_status = 'pending'
               AND o.stock_released = 0
               AND oi.variant_id = ?2
             ORDER BY o.created_at ASC
             LIMIT 3`,
          )
          .bind(userId, failedVariantId)
          .all<any>();

        let releasedAny = false;
        for (const staleOrd of ownPendingHolds.results ?? []) {
          let alreadySettled = false;
          if (cfConfig.configured) {
            try {
              const liveCf = await fetchCashfreeOrder(
                staleOrd.order_number,
                cfConfig.appId,
                cfConfig.secretKey,
                cfConfig.apiUrl,
                cfConfig.apiVersion,
              );
              if (liveCf.status === 'PAID') {
                await finalizePaidOrder(
                  env,
                  staleOrd,
                  liveCf.paymentId || `cf_order_${staleOrd.order_number}`,
                  liveCf.paymentMethod || 'cashfree',
                  liveCf.cfOrderId || staleOrd.cf_order_id,
                  c.executionCtx,
                  'checkout_stock_hold_verify',
                );
                alreadySettled = true;
              }
            } catch {}
          }
          if (!alreadySettled) {
            const released = await releaseOrderHoldOnFailure(
              env.DB,
              staleOrd.id,
              'cancelled',
              null,
              'Superseded by fresh checkout attempt by same customer',
              'checkout',
            );
            if (released) {
              releasedAny = true;
              try {
                await env.CATALOG_KV.delete(`cf:session:${staleOrd.id}`);
              } catch {}
            }
          }
        }

        if (releasedAny) {
          stockHoldResult = await atomicHoldAllOrRollback(
            env.DB,
            cartData.items.map((it) => ({ variantId: it.variantId, quantity: it.qty })),
          );
        }
      }
    }

    if (!stockHoldResult.success) {
      const failedItem = cartData.items[stockHoldResult.failedIndex] ?? cartData.items[0];
      return c.json(
        {
          success: false,
          error: {
            code: 'OUT_OF_STOCK',
            message: `"${failedItem.title}" (${failedItem.size}) is no longer available in the requested quantity.`,
            status: 409,
          },
        },
        409,
      );
    }

    // 7. Create order & order_items BEFORE calling external gateway (eliminates F-MISS-002 missing items)
    let order;
    try {
      order = await createOrderWithItems(
        env.DB,
        {
          userId,
          subtotalPaise,
          shippingPaise,
          discountPaise,
          taxPaise: totalTaxPaise,
          totalPaise,
          idempotencyKey,
          shippingName: body.shippingName,
          shippingPhone: body.shippingPhone,
          shippingLine1: body.shippingLine1,
          shippingLine2: body.shippingLine2,
          shippingCity: body.shippingCity,
          shippingState: body.shippingState,
          shippingPincode: body.shippingPincode,
          shippingCountry: body.shippingCountry,
          couponCode: resolvedCoupon?.code,
          customerNotes: body.customerNotes,
        },
        lineItemInputs,
      );

      // Best-effort: backfill patron profile & delivery address book when blank or new
      if (userId && body.shippingName && body.shippingLine1) {
        try {
          const now = nowIso();
          await env.DB
            .prepare(
              `UPDATE users
               SET full_name = COALESCE(NULLIF(full_name, ''), ?1),
                   phone = COALESCE(NULLIF(phone, ''), ?2),
                   updated_at = ?3
               WHERE id = ?4`,
            )
            .bind(body.shippingName, body.shippingPhone || null, now, userId)
            .run();

          const existingAddr = await env.DB
            .prepare(
              `SELECT id FROM addresses
               WHERE user_id = ?1 AND LOWER(TRIM(line1)) = LOWER(TRIM(?2)) AND TRIM(pincode) = TRIM(?3)
               LIMIT 1`,
            )
            .bind(userId, body.shippingLine1, body.shippingPincode)
            .first<{ id: string }>();

          if (!existingAddr) {
            const addrCount = await env.DB
              .prepare(`SELECT COUNT(*) AS cnt FROM addresses WHERE user_id = ?1`)
              .bind(userId)
              .first<{ cnt: number }>();
            await env.DB
              .prepare(
                `INSERT INTO addresses (
                   id, user_id, address_type, full_name, phone, line1, line2,
                   city, state, pincode, country, is_default, created_at, updated_at
                 ) VALUES (?1,?2,'Home',?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12)`,
              )
              .bind(
                generateId('addr_'),
                userId,
                body.shippingName,
                body.shippingPhone || '',
                body.shippingLine1,
                body.shippingLine2 ?? null,
                body.shippingCity,
                body.shippingState,
                body.shippingPincode,
                body.shippingCountry || 'India',
                (addrCount?.cnt ?? 0) === 0 ? 1 : 0,
                now,
              )
              .run();
          }
        } catch {
          // Non-blocking profile/address sync
        }
      }
    } catch (err) {
      // Compensate held stock atomically in a single batch on DB write error
      if (cartData.items.length > 0) {
        await runBatch(
          env.DB,
          cartData.items.map((item) =>
            env.DB
              .prepare(`UPDATE product_variants SET reserved_stock = MAX(0, reserved_stock - ?1) WHERE id = ?2`)
              .bind(item.qty, item.variantId),
          ),
        );
      }
      if (err instanceof Error && err.message.toLowerCase().includes('idempotency_key')) {
        return c.json(
          {
            success: false,
            error: {
              code: 'CHECKOUT_IN_PROGRESS',
              message: 'Another checkout request with the same idempotency key is already in progress. Please retry.',
              status: 409,
            },
          },
          409,
        );
      }
      throw err;
    }

    await recordInventoryMovements(
      env.DB,
      cartData.items.map((it) => ({
        variantId: it.variantId,
        orderId: order.id,
        movementType: 'hold',
        qtyDelta: it.qty,
        actorId: userId,
        notes: `Checkout hold (${STOCK_RESERVATION_MINUTES}m) for ${order.order_number}`,
      })),
    );

    // 8. Atomically commit coupon hold (rolling back order+stock if coupon exhausted concurrently)
    if (resolvedCoupon) {
      const couponInc = await env.DB
        .prepare(
          `UPDATE coupons
           SET used_count = used_count + 1
           WHERE id = ?1 AND (usage_limit IS NULL OR used_count < usage_limit)`,
        )
        .bind(resolvedCoupon.id)
        .run();

      if ((couponInc.meta.changes ?? 0) === 0) {
        await releaseOrderHoldOnFailure(
          env.DB,
          order.id,
          'cancelled',
          null,
          'Coupon usage limit exhausted during checkout',
          userId,
        );
        return c.json(
          {
            success: false,
            error: {
              code: 'COUPON_EXHAUSTED',
              message: 'This promotional code has reached its redemption limit.',
              status: 409,
            },
          },
          409,
        );
      }

      try {
        await env.DB
          .prepare(
            `INSERT INTO coupon_redemptions (id, coupon_id, user_id, order_id, discount_paise, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'held', ?6)`,
          )
          .bind(generateId('crd_'), resolvedCoupon.id, userId, order.id, discountPaise, nowIso())
          .run();
      } catch {
        await env.DB
          .prepare(`UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?1`)
          .bind(resolvedCoupon.id)
          .run();
        await releaseOrderHoldOnFailure(
          env.DB,
          order.id,
          'cancelled',
          null,
          'Concurrent single-use coupon redemption rejected',
          userId,
        );
        return c.json(
          {
            success: false,
            error: {
              code: 'COUPON_ALREADY_USED',
              message: 'This promotional code has already been used or is currently held by another checkout.',
              status: 400,
            },
          },
          400,
        );
      }
    }

    // 9. Call external payment gateway (8s timeout) & record payment_attempt
    let razorpayOrderId: string | undefined;
    let cashfreeOrderId: string | undefined;
    let paymentSessionId: string | undefined;
    let gatewayFailureDetail: string | undefined;
    let activeGateway: 'razorpay' | 'cashfree' | 'test' = 'cashfree';
    const now = nowIso();

    const tryRazorpay = async () => {
      if (!isRazorpayConfigured || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return;
      try {
        const rzpResult = await createRazorpayOrder(
          {
            orderId: order.id,
            orderNumber: order.order_number,
            amountPaise: totalPaise,
            customerName: body.shippingName,
            customerEmail: userEmail || '',
            customerPhone: body.shippingPhone,
          },
          env.RAZORPAY_KEY_ID,
          env.RAZORPAY_KEY_SECRET,
        );
        razorpayOrderId = rzpResult.razorpayOrderId;
        activeGateway = 'razorpay';
      } catch (err) {
        console.error('Razorpay order creation failed:', err);
        gatewayFailureDetail = err instanceof Error ? err.message : 'Razorpay init failed';
        razorpayOrderId = undefined;
      }
    };

    const tryCashfree = async () => {
      if (!isCashfreeConfigured) return;
      try {
        const { returnUrl, notifyUrl } = resolveCashfreeCallbackUrls(
          c.req.url,
          c.req.header('Origin'),
          c.req.header('Referer'),
          env,
          order.id,
          order.order_number,
        );
        const cfResult = await createCashfreeOrder(
          {
            orderId: order.order_number,
            orderAmount: parseFloat(paiseToRupeesFloat(totalPaise)),
            customerId: userId,
            customerPhone: body.shippingPhone,
            customerEmail: userEmail || 'concierge@deynolddanny.com',
            customerName: body.shippingName,
            returnUrl,
            notifyUrl,
            orderNote: `DEYNOLD DANNY Order ${order.order_number}`,
          },
          cfConfig.appId,
          cfConfig.secretKey,
          cfConfig.apiUrl,
          cfConfig.apiVersion,
        );
        cashfreeOrderId = cfResult.cfOrderId;
        paymentSessionId = cfResult.paymentSessionId;
        activeGateway = 'cashfree';
      } catch (err) {
        console.error('Cashfree order creation failed:', err);
        gatewayFailureDetail = err instanceof Error ? err.message : 'Cashfree init failed';
        cashfreeOrderId = undefined;
      }
    };

    if (primaryGateway === 'razorpay') {
      await tryRazorpay();
      if (!razorpayOrderId) await tryCashfree();
    } else {
      await tryCashfree();
      if (!cashfreeOrderId) await tryRazorpay();
    }

    const gatewayOrderId = cashfreeOrderId || razorpayOrderId;
    if (!gatewayOrderId) {
      if (allowTestCheckout) {
        activeGateway = 'test';
        const testGwId = `test_order_${order.id}`;
        await runBatch(env.DB, [
          env.DB
            .prepare(`UPDATE orders SET cf_order_id = ?1, updated_at = ?2 WHERE id = ?3`)
            .bind(testGwId, now, order.id),
          env.DB
            .prepare(
              `INSERT INTO payment_attempts (id, order_id, attempt_number, gateway, gateway_order_id, amount_paise, currency, status, created_at, updated_at)
               VALUES (?1, ?2, 1, 'test', ?3, ?4, 'INR', 'created', ?5, ?5)`,
            )
            .bind(generateId('att_'), order.id, testGwId, totalPaise, now),
        ]);
      } else {
        await releaseOrderHoldOnFailure(
          env.DB,
          order.id,
          'failed',
          null,
          gatewayFailureDetail
            ? `Payment gateway initialization failed: ${gatewayFailureDetail.slice(0, 220)}`
            : 'Payment gateway order initialization failed or timed out',
          'checkout',
        );
        return c.json(
          {
            success: false,
            error: {
              code: 'PAYMENT_GATEWAY_ERROR',
              message: 'Unable to initialize payment gateway session. No amount was charged and stock was released.',
              status: 502,
            },
          },
          502,
        );
      }
    } else {
      await runBatch(env.DB, [
        env.DB
          .prepare(`UPDATE orders SET cf_order_id = ?1, updated_at = ?2 WHERE id = ?3`)
          .bind(gatewayOrderId, now, order.id),
        env.DB
          .prepare(
            `INSERT INTO payment_attempts (id, order_id, attempt_number, gateway, gateway_order_id, amount_paise, currency, status, created_at, updated_at)
             VALUES (?1, ?2, 1, ?3, ?4, ?5, 'INR', 'created', ?6, ?6)`,
          )
          .bind(generateId('att_'), order.id, activeGateway, gatewayOrderId, totalPaise, now),
      ]);

      if (activeGateway === 'cashfree' && paymentSessionId) {
        try {
          await env.CATALOG_KV.put(
            `cf:session:${order.id}`,
            JSON.stringify({
              paymentSessionId,
              cfOrderId: cashfreeOrderId,
              merchantOrderId: order.order_number,
              environment: cfConfig.environment,
            }),
            { expirationTtl: 1800 },
          );
        } catch {
          // Non-fatal in local/test runners without persistent KV
        }
      }

      await appendOrderAuditLog(
        env.DB,
        order.id,
        'checkout_initialized',
        `Created ${activeGateway} (${activeGateway === 'cashfree' ? cfConfig.environment : 'standard'}) session ${gatewayOrderId} for ${formatPaiseToDisplay(totalPaise)}`,
        userId,
      );
    }

    const freshOrder = (await getOrderById(env.DB, order.id)) ?? order;
    const resolvedGateway = activeGateway as 'razorpay' | 'cashfree' | 'test';
    const response: ApiCheckoutResponse = {
      orderId: freshOrder.id,
      orderNumber: freshOrder.order_number,
      totalPaise: freshOrder.total_paise,
      totalFormatted: formatPaiseToDisplay(freshOrder.total_paise),
      gateway: resolvedGateway,
      razorpayOrderId: resolvedGateway === 'razorpay' ? razorpayOrderId : undefined,
      razorpayKeyId: resolvedGateway === 'razorpay' ? env.RAZORPAY_KEY_ID : undefined,
      amount: freshOrder.total_paise,
      currency: 'INR',
      cfOrderId: resolvedGateway === 'cashfree' ? cashfreeOrderId : undefined,
      paymentSessionId: resolvedGateway === 'cashfree' ? paymentSessionId : undefined,
      cashfreeEnvironment: cfConfig.environment,
    };

    return c.json({ success: true, data: response }, 201);
  },
);

export default checkout;
