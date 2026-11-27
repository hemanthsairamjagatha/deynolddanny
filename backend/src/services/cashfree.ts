// Cashfree Payment Gateway (PG API 2023-08-01) integration for DEYNOLD DANNY
// Auto-resolves Production vs Sandbox API URL strictly from the configured key prefix
// so only CASHFREE_APP_ID and CASHFREE_SECRET_KEY need to be provided.

import type { Env } from '../types/bindings.js';
import {
  CASHFREE_WEBHOOK_MAX_AGE_SECONDS,
  GATEWAY_FETCH_TIMEOUT_MS,
} from '../config/constants.js';
import { timingSafeEqualStrings } from './crypto.js';

export const CASHFREE_PRODUCTION_API_URL = 'https://api.cashfree.com/pg';
export const CASHFREE_SANDBOX_API_URL = 'https://sandbox.cashfree.com/pg';
export const CASHFREE_DEFAULT_API_VERSION = '2023-08-01';

export interface ResolvedCashfreeConfig {
  configured: boolean;
  appId: string;
  secretKey: string;
  environment: 'production' | 'sandbox';
  apiUrl: string;
  apiVersion: string;
}

/**
 * Resolves Cashfree credentials and target environment from Worker bindings.
 * Automatically infers production (`cfsk_ma_prod_*`) vs sandbox (`cfsk_ma_test_*` / `TEST*`)
 * from the API keys themselves so a key/URL mismatch can never occur.
 */
export function resolveCashfreeConfig(
  env: Partial<
    Pick<
      Env,
      'CASHFREE_APP_ID' | 'CASHFREE_SECRET_KEY' | 'CASHFREE_API_URL' | 'CASHFREE_API_VERSION' | 'ENVIRONMENT'
    >
  >,
): ResolvedCashfreeConfig {
  const appId = (env.CASHFREE_APP_ID || '').trim();
  const secretKey = (env.CASHFREE_SECRET_KEY || '').trim();
  const rawApiUrl = (env.CASHFREE_API_URL || '').trim().replace(/\/+$/, '');
  const apiVersion = (env.CASHFREE_API_VERSION || CASHFREE_DEFAULT_API_VERSION).trim();

  const lowerApp = appId.toLowerCase();
  const lowerSecret = secretKey.toLowerCase();
  const configured = Boolean(
    appId &&
      secretKey &&
      !lowerApp.includes('placeholder') &&
      !lowerSecret.includes('placeholder') &&
      secretKey.length > 5,
  );

  const isLocalMockUrl =
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(rawApiUrl);

  let environment: 'production' | 'sandbox';
  let apiUrl: string;

  if (lowerSecret.startsWith('cfsk_ma_prod_') || lowerSecret.includes('_prod_')) {
    environment = 'production';
    apiUrl = isLocalMockUrl ? rawApiUrl : CASHFREE_PRODUCTION_API_URL;
  } else if (
    lowerSecret.startsWith('cfsk_ma_test_') ||
    lowerSecret.includes('_test_') ||
    /^test/i.test(appId)
  ) {
    environment = 'sandbox';
    apiUrl = isLocalMockUrl ? rawApiUrl : CASHFREE_SANDBOX_API_URL;
  } else if (rawApiUrl) {
    environment = rawApiUrl.toLowerCase().includes('sandbox') ? 'sandbox' : 'production';
    apiUrl = rawApiUrl;
  } else if (env.ENVIRONMENT === 'production') {
    environment = 'production';
    apiUrl = CASHFREE_PRODUCTION_API_URL;
  } else {
    environment = 'sandbox';
    apiUrl = CASHFREE_SANDBOX_API_URL;
  }

  return {
    configured,
    appId,
    secretKey,
    environment,
    apiUrl,
    apiVersion,
  };
}

export interface CashfreeOrderPayload {
  orderId: string; // Merchant order_id (order.order_number)
  orderAmount: number; // Rupees (e.g. 1999.00)
  customerId?: string;
  customerPhone: string;
  customerEmail: string;
  customerName: string;
  returnUrl: string;
  notifyUrl: string;
  orderNote?: string;
}

interface CashfreeCreateResponse {
  cf_order_id?: string | number;
  order_id?: string;
  payment_session_id?: string;
  order_status?: string;
  [key: string]: unknown;
}

export interface CashfreePaymentRecord {
  cf_payment_id?: string | number;
  order_id?: string;
  payment_status?: string;
  payment_amount?: number;
  payment_currency?: string;
  payment_group?: string;
  payment_message?: string;
  bank_reference?: string;
  payment_time?: string;
  payment_method?: Record<string, unknown>;
  [key: string]: unknown;
}

interface CashfreeOrderResponse {
  cf_order_id?: string | number;
  order_id?: string;
  order_status?: string;
  order_amount?: number;
  order_currency?: string;
  payment_session_id?: string;
  payments?: CashfreePaymentRecord[] | { url?: string };
  [key: string]: unknown;
}

export interface CashfreeOrderStatusResult {
  cfOrderId: string | null;
  merchantOrderId: string;
  status: string; // ACTIVE | PAID | EXPIRED | TERMINATED | CANCELLED | UNKNOWN
  paymentSessionId: string | null;
  paymentId: string | null;
  paymentMethod: string | null;
  latestPaymentStatus: string | null;
  paymentMessage: string | null;
  bankReference: string | null;
  amountPaise: number | null;
  currency: string | null;
}

function buildHeaders(appId: string, secretKey: string, apiVersion: string): Headers {
  const headers = new Headers();
  headers.set('x-client-id', appId);
  headers.set('x-client-secret', secretKey);
  headers.set('x-api-version', apiVersion);
  headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  return headers;
}

function sanitizeCustomerId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50);
  return cleaned || 'dd_patron';
}

export function extractCashfreePaymentMethod(
  payment: Pick<CashfreePaymentRecord, 'payment_group' | 'payment_method'> | null | undefined,
): string | null {
  if (!payment) return null;
  if (typeof payment.payment_group === 'string' && payment.payment_group.trim()) {
    return payment.payment_group.trim().toLowerCase();
  }
  if (payment.payment_method && typeof payment.payment_method === 'object') {
    const keys = Object.keys(payment.payment_method);
    if (keys.length > 0 && keys[0]) {
      return keys[0].trim().toLowerCase();
    }
  }
  return null;
}

export async function createCashfreeOrder(
  payload: CashfreeOrderPayload,
  appId: string,
  secretKey: string,
  apiUrl: string,
  apiVersion: string,
): Promise<{
  cfOrderId: string;
  merchantOrderId: string;
  paymentSessionId: string;
  orderStatus: string;
}> {
  const cleanPhone = payload.customerPhone.replace(/\D/g, '').slice(-10);
  const body = {
    order_id: payload.orderId,
    order_amount: Number(payload.orderAmount.toFixed(2)),
    order_currency: 'INR',
    customer_details: {
      customer_id: sanitizeCustomerId(payload.customerId || payload.orderId),
      customer_phone: cleanPhone || '9999999999',
      customer_email: payload.customerEmail,
      customer_name: payload.customerName.trim().slice(0, 100),
    },
    order_meta: {
      return_url: payload.returnUrl,
      notify_url: payload.notifyUrl,
    },
    ...(payload.orderNote ? { order_note: payload.orderNote.slice(0, 200) } : {}),
  };

  const response = await fetch(`${apiUrl}/orders`, {
    method: 'POST',
    signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
    headers: buildHeaders(appId, secretKey, apiVersion),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Cashfree createOrder error ${response.status}: ${text}`);
  }

  const data = (await response.json()) as CashfreeCreateResponse;

  if (!data.cf_order_id || !data.payment_session_id) {
    throw new Error('Cashfree createOrder: missing cf_order_id or payment_session_id in response');
  }

  return {
    cfOrderId: String(data.cf_order_id),
    merchantOrderId: String(data.order_id || payload.orderId),
    paymentSessionId: String(data.payment_session_id),
    orderStatus: String(data.order_status || 'ACTIVE'),
  };
}

/**
 * Fetches all payment attempts for an order using Cashfree PG API 2023-08-01
 * (`GET /orders/{order_id}/payments`, where `{order_id}` is the merchant order_number).
 */
export async function fetchCashfreeOrderPayments(
  merchantOrderId: string,
  appId: string,
  secretKey: string,
  apiUrl: string,
  apiVersion: string,
): Promise<CashfreePaymentRecord[]> {
  const response = await fetch(
    `${apiUrl}/orders/${encodeURIComponent(merchantOrderId)}/payments`,
    {
      method: 'GET',
      signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
      headers: buildHeaders(appId, secretKey, apiVersion),
    },
  );

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as CashfreePaymentRecord[]) : [];
}

/**
 * Authoritatively fetches a Cashfree order AND its payment attempts (PG 2023-08-01).
 * `merchantOrderId` MUST be the merchant-generated `order_id` (`order.order_number`).
 */
export async function fetchCashfreeOrder(
  merchantOrderId: string,
  appId: string,
  secretKey: string,
  apiUrl: string,
  apiVersion: string,
): Promise<CashfreeOrderStatusResult> {
  const response = await fetch(`${apiUrl}/orders/${encodeURIComponent(merchantOrderId)}`, {
    method: 'GET',
    signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
    headers: buildHeaders(appId, secretKey, apiVersion),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Cashfree fetchOrder error ${response.status}: ${text}`);
  }

  const data = (await response.json()) as CashfreeOrderResponse;

  // Cashfree 2023-08-01 removed embedded payments array from GET /orders/{order_id};
  // fetch GET /orders/{order_id}/payments while gracefully supporting inline arrays in legacy mocks.
  let payments: CashfreePaymentRecord[] = Array.isArray(data.payments) ? data.payments : [];
  if (payments.length === 0) {
    try {
      payments = await fetchCashfreeOrderPayments(
        merchantOrderId,
        appId,
        secretKey,
        apiUrl,
        apiVersion,
      );
    } catch {
      payments = [];
    }
  }

  const successfulPayment =
    payments.find((p) => String(p.payment_status || '').toUpperCase() === 'SUCCESS') ?? null;
  const latestPayment =
    successfulPayment ?? (payments.length > 0 ? payments[payments.length - 1] : null);

  const amountNum =
    typeof successfulPayment?.payment_amount === 'number'
      ? successfulPayment.payment_amount
      : typeof data.order_amount === 'number'
        ? data.order_amount
        : typeof latestPayment?.payment_amount === 'number'
          ? latestPayment.payment_amount
          : null;

  return {
    cfOrderId: data.cf_order_id ? String(data.cf_order_id) : null,
    merchantOrderId: String(data.order_id || merchantOrderId),
    status: String(data.order_status ?? 'UNKNOWN').toUpperCase(),
    paymentSessionId: data.payment_session_id ? String(data.payment_session_id) : null,
    paymentId: latestPayment?.cf_payment_id ? String(latestPayment.cf_payment_id) : null,
    paymentMethod: extractCashfreePaymentMethod(latestPayment),
    latestPaymentStatus: latestPayment?.payment_status
      ? String(latestPayment.payment_status).toUpperCase()
      : null,
    paymentMessage: latestPayment?.payment_message ? String(latestPayment.payment_message) : null,
    bankReference: latestPayment?.bank_reference ? String(latestPayment.bank_reference) : null,
    amountPaise: amountNum !== null ? Math.round(amountNum * 100) : null,
    currency: String(
      successfulPayment?.payment_currency ??
        data.order_currency ??
        latestPayment?.payment_currency ??
        'INR',
    ).toUpperCase(),
  };
}

export async function createCashfreeRefund(
  merchantOrderId: string,
  refundId: string,
  amountRupeesFloat: string,
  note: string,
  appId: string,
  secretKey: string,
  apiUrl: string,
  apiVersion: string,
): Promise<{ cfRefundId: string; status: string }> {
  const response = await fetch(
    `${apiUrl}/orders/${encodeURIComponent(merchantOrderId)}/refunds`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
      headers: buildHeaders(appId, secretKey, apiVersion),
      body: JSON.stringify({
        refund_amount: Number(parseFloat(amountRupeesFloat).toFixed(2)),
        refund_id: refundId,
        refund_note: note.slice(0, 100),
      }),
    },
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Cashfree createRefund error ${response.status}: ${text}`);
  }

  const data = (await response.json()) as {
    cf_refund_id?: string | number;
    refund_status?: string;
  };
  return {
    cfRefundId: String(data.cf_refund_id || refundId),
    status: String(data.refund_status || 'PENDING').toUpperCase(),
  };
}

/**
 * Verifies a Cashfree webhook signature AND enforces replay freshness (<= 300s).
 * Signature: Base64( HMAC-SHA256( timestamp + rawBody, CASHFREE_SECRET_KEY ) )
 */
export async function verifyCashfreeSignature(
  rawBody: string,
  timestamp: string,
  receivedSignature: string,
  secretKey: string,
): Promise<boolean> {
  if (!timestamp || !receivedSignature || !secretKey) return false;

  const rawTs = Number(timestamp);
  if (!Number.isFinite(rawTs) || rawTs <= 0) return false;
  // Support Cashfree seconds (10-digit) or milliseconds (13-digit) epochs
  const tsSeconds = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > CASHFREE_WEBHOOK_MAX_AGE_SECONDS) {
    return false;
  }

  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    encoder.encode(timestamp + rawBody),
  );

  const signatureBytes = new Uint8Array(signatureBuffer);
  const base64Signature = btoa(String.fromCharCode(...signatureBytes));
  return timingSafeEqualStrings(base64Signature, receivedSignature);
}
