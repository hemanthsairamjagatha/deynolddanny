import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createTestWorker,
  authenticateUser,
  getSeedVariant,
  signHmacSha256Hex,
  signCashfreeWebhook,
} from './helpers/miniflare-harness.mjs';

test('Fail-closed defaults: checkout & courier block when unconfigured in staging/production', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    COURIER_FAIL_OPEN: 'false',
  });
  try {
    const variant = await getSeedVariant(worker, 5);
    const user = await authenticateUser(worker, 'failclosed@deynolddanny.test');

    // Checkout must refuse when no payment gateway is configured in staging/prod
    const co = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Fail Closed Patron',
        shippingPhone: '9876543210',
        shippingLine1: '10 Apollo Bunder',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400001',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co.status, 503);

    // Pincode check must fail-closed with 503 when Shiprocket credentials are unset and COURIER_FAIL_OPEN=false
    const pin = await worker.request('/api/shipping/pincode-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryPincode: '400001' }),
    });
    assert.equal(pin.status, 503);
  } finally {
    await worker.dispose();
  }
});

test('Razorpay webhooks: signature verification, amount/currency match, webhook dedupe, late capture & duplicate capture', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'true',
    AUTO_REFUND_DUPLICATE_CAPTURE: 'true',
  });
  try {
    const variant = await getSeedVariant(worker, 2);
    const patron = await authenticateUser(worker, 'webhooks@deynolddanny.test');

    // Create order #1 cleanly via checkout
    const co1 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Webhook Patron',
        shippingPhone: '9876543210',
        shippingLine1: '21 Altamount Road',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400026',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co1.status, 201);
    const order1Id = co1.json.data.orderId;
    const totalPaise1 = co1.json.data.amount;

    // Bind gateway order id as Razorpay order for webhook testing
    await worker.db
      .prepare(`UPDATE orders SET cf_order_id = 'order_rzp_valid_1', payment_method = 'razorpay' WHERE id = ?1`)
      .bind(order1Id)
      .run();

    // 1. Tampered signature rejected
    const payload1 = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_1',
            order_id: 'order_rzp_valid_1',
            amount: totalPaise1,
            currency: 'INR',
            method: 'card',
          },
        },
      },
    });

    const badSig = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'deadbeef',
        'x-razorpay-event-id': 'evt_bad_1',
      },
      body: payload1,
    });
    assert.equal(badSig.status, 403);

    // 2. Amount mismatch is ignored safely without confirming order
    const mismatchPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_mismatch',
            order_id: 'order_rzp_valid_1',
            amount: 100, // INR 1.00 spoof!
            currency: 'INR',
            method: 'upi',
          },
        },
      },
    });
    const mismatchRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, mismatchPayload),
        'x-razorpay-event-id': 'evt_mismatch_1',
      },
      body: mismatchPayload,
    });
    assert.equal(mismatchRes.status, 200);
    assert.equal(mismatchRes.json.data.ignored, true);

    const orderStillPending = await worker.db
      .prepare('SELECT status, payment_status FROM orders WHERE id = ?1')
      .bind(order1Id)
      .first();
    assert.equal(orderStillPending.status, 'pending');
    assert.equal(orderStillPending.payment_status, 'pending');

    // 3. Valid capture commits stock atomically (stock 2 -> 1, reserved 1 -> 0)
    const validSig1 = signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, payload1);
    const capRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig1,
        'x-razorpay-event-id': 'evt_capture_1',
      },
      body: payload1,
    });
    assert.equal(capRes.status, 200);
    assert.equal(capRes.json.data.duplicate, undefined);

    const afterCapVar = await worker.db
      .prepare('SELECT stock, reserved_stock FROM product_variants WHERE id = ?1')
      .bind(variant.id)
      .first();
    assert.equal(afterCapVar.stock, 1);
    assert.equal(afterCapVar.reserved_stock, 0);

    const afterCapOrder = await worker.db
      .prepare('SELECT status, payment_status, stock_committed FROM orders WHERE id = ?1')
      .bind(order1Id)
      .first();
    assert.equal(afterCapOrder.status, 'confirmed');
    assert.equal(afterCapOrder.payment_status, 'paid');
    assert.equal(afterCapOrder.stock_committed, 1);

    // 4. Duplicate event-id is ignored idempotently without subtracting stock again
    const dupEventRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig1,
        'x-razorpay-event-id': 'evt_capture_1',
      },
      body: payload1,
    });
    assert.equal(dupEventRes.status, 200);
    assert.equal(dupEventRes.json.data.deduplicated, true);

    // 5. Duplicate capture with a DIFFERENT payment id records duplicate capture handling & preserves stock
    const dupPayPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_duplicate_2',
            order_id: 'order_rzp_valid_1',
            amount: totalPaise1,
            currency: 'INR',
            method: 'card',
          },
        },
      },
    });
    const dupPayRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, dupPayPayload),
        'x-razorpay-event-id': 'evt_capture_duplicate_pay',
      },
      body: dupPayPayload,
    });
    assert.equal(dupPayRes.status, 200);

    const dupHistory = await worker.db
      .prepare(`SELECT action, detail FROM order_audit_logs WHERE order_id = ?1 AND action IN ('duplicate_capture_manual_review', 'duplicate_capture_refunded')`)
      .bind(order1Id)
      .all();
    assert.equal(dupHistory.results.length, 1, 'Duplicate payment capture must be recorded in order_audit_logs');

    // 6. Late capture after hold expiry & zero remaining stock escalates to `confirmed_needs_allocation`
    const co2 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Late Capture Patron',
        shippingPhone: '9876543210',
        shippingLine1: '21 Altamount Road',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400026',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co2.status, 201);
    const order2Id = co2.json.data.orderId;
    const totalPaise2 = co2.json.data.amount;

    // Simulate hold timeout + stock sold out to 0
    await worker.db
      .prepare('UPDATE orders SET expires_epoch = 1000, cf_order_id = ?1, payment_method = ?2 WHERE id = ?3')
      .bind('order_rzp_late_2', 'razorpay', order2Id)
      .run();
    await worker.triggerCron();
    await worker.db
      .prepare('UPDATE product_variants SET stock = 0, reserved_stock = 0 WHERE id = ?1')
      .bind(variant.id)
      .run();

    const latePayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_late_2',
            order_id: 'order_rzp_late_2',
            amount: totalPaise2,
            currency: 'INR',
            method: 'upi',
          },
        },
      },
    });
    const lateRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, latePayload),
        'x-razorpay-event-id': 'evt_late_capture_2',
      },
      body: latePayload,
    });
    assert.equal(lateRes.status, 200);

    const lateOrder = await worker.db
      .prepare('SELECT status, payment_status FROM orders WHERE id = ?1')
      .bind(order2Id)
      .first();
    assert.equal(lateOrder.status, 'confirmed_needs_allocation');
    assert.equal(lateOrder.payment_status, 'paid');

    const varZero = await worker.db
      .prepare('SELECT stock, reserved_stock FROM product_variants WHERE id = ?1')
      .bind(variant.id)
      .first();
    assert.equal(varZero.stock, 0);
    assert.equal(varZero.reserved_stock, 0);
  } finally {
    await worker.dispose();
  }
});

test('Cashfree webhook 300s timestamp replay guard', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'true',
  });
  try {
    const variant = await getSeedVariant(worker, 3);
    const patron = await authenticateUser(worker, 'cashfree@deynolddanny.test');

    const co = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Cashfree Patron',
        shippingPhone: '9876543210',
        shippingLine1: '5 Cuffe Parade',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400005',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co.status, 201);
    const orderId = co.json.data.orderId;
    const totalPaise = co.json.data.amount;

    await worker.db
      .prepare(`UPDATE orders SET cf_order_id = 'cf_ord_test_1', payment_method = 'cashfree' WHERE id = ?1`)
      .bind(orderId)
      .run();

    const cfBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: 'cf_ord_test_1',
          order_amount: Number((totalPaise / 100).toFixed(2)),
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_1',
          payment_method: { upi: {} },
        },
      },
    });

    // Stale timestamp (10 minutes old) must be rejected even with mathematically valid HMAC
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig = signCashfreeWebhook(staleTs, cfBody, worker.bindings.CASHFREE_SECRET_KEY);
    const staleRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': staleTs,
        'x-webhook-signature': staleSig,
      },
      body: cfBody,
    });
    assert.equal(staleRes.status, 403);

    // Fresh timestamp passes and confirms order
    const freshTs = String(Math.floor(Date.now() / 1000));
    const freshSig = signCashfreeWebhook(freshTs, cfBody, worker.bindings.CASHFREE_SECRET_KEY);
    const freshRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': freshTs,
        'x-webhook-signature': freshSig,
      },
      body: cfBody,
    });
    assert.equal(freshRes.status, 200);

    const updatedOrder = await worker.db
      .prepare('SELECT status, payment_status FROM orders WHERE id = ?1')
      .bind(orderId)
      .first();
    assert.equal(updatedOrder.status, 'confirmed');
    assert.equal(updatedOrder.payment_status, 'paid');
  } finally {
    await worker.dispose();
  }
});

test('Refunds, over-refund protection, dispute freeze & Shiprocket logistics webhooks', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'true',
    ADMIN_EMAILS: 'admin@deynolddanny.test',
  });
  try {
    const variant = await getSeedVariant(worker, 5);
    // Verify admin allowlist enforcement: DB role=admin outside ADMIN_EMAILS gets 403
    const rogueAdmin = await authenticateUser(worker, 'rogue-admin@deynolddanny.test', {
      role: 'admin',
      fullName: 'Unlisted Admin',
    });
    const blockedPing = await worker.request('/api/admin/ping', {
      headers: { Authorization: `Bearer ${rogueAdmin.accessToken}` },
    });
    assert.equal(blockedPing.status, 403);

    const admin = await authenticateUser(worker, 'admin@deynolddanny.test', {
      role: 'admin',
      fullName: 'DEYNOLD DANNY Admin',
    });

    // Place a test order and mark it paid via Razorpay webhook
    const co = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Refund Patron',
        shippingPhone: '9876543210',
        shippingLine1: '18Worli Sea Face',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400018',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co.status, 201);
    const orderId = co.json.data.orderId;
    const totalPaise = co.json.data.amount;

    await worker.db
      .prepare(
        `UPDATE orders
         SET cf_order_id = 'order_rzp_ref_1',
             cf_payment_id = 'pay_rzp_ref_1',
             payment_method = 'razorpay',
             status = 'confirmed',
             payment_status = 'paid',
             stock_committed = 1,
             tracking_number = 'AWB999888777'
         WHERE id = ?1`,
      )
      .bind(orderId)
      .run();

    // Mark cf_order_id as test_ to avoid external Razorpay HTTP call during partial refund test OR test dispute lock cleanly:
    // First test dispute lock via Razorpay dispute webhook!
    const disputeOpenBody = JSON.stringify({
      event: 'payment.dispute.created',
      payload: {
        dispute: {
          entity: {
            id: 'disp_1',
            payment_id: 'pay_rzp_ref_1',
            amount: totalPaise,
            reason_code: 'fraud',
            phase: 'chargeback',
          },
        },
      },
    });
    const d1 = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, disputeOpenBody),
        'x-razorpay-event-id': 'evt_disp_open_1',
      },
      body: disputeOpenBody,
    });
    assert.equal(d1.status, 200);

    const frozenOrder = await worker.db
      .prepare('SELECT dispute_frozen, payment_status FROM orders WHERE id = ?1')
      .bind(orderId)
      .first();
    assert.equal(frozenOrder.dispute_frozen, 1);
    assert.equal(frozenOrder.payment_status, 'disputed');

    // Admin refund MUST be blocked while dispute_frozen = 1
    const blockedRefund = await worker.request(`/api/admin/orders/${orderId}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ amountPaise: 1000, reason: 'Attempt refund during active chargeback' }),
    });
    assert.ok(blockedRefund.status === 409 || blockedRefund.status === 400);

    // Resolve dispute as WON -> unfreezes order
    const disputeWonBody = JSON.stringify({
      event: 'payment.dispute.won',
      payload: {
        dispute: {
          entity: {
            id: 'disp_1',
            payment_id: 'pay_rzp_ref_1',
            amount: totalPaise,
            status: 'won',
          },
        },
      },
    });
    const d2 = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signHmacSha256Hex(worker.bindings.RAZORPAY_WEBHOOK_SECRET, disputeWonBody),
        'x-razorpay-event-id': 'evt_disp_won_1',
      },
      body: disputeWonBody,
    });
    assert.equal(d2.status, 200);

    // Switch cf_order_id to simulated prefix to test partial + over-refund math deterministically
    await worker.db
      .prepare(`UPDATE orders SET cf_order_id = 'test_ref_order_1', payment_status = 'paid' WHERE id = ?1`)
      .bind(orderId)
      .run();

    const partialAmt = Math.floor(totalPaise / 2);
    const partialRes = await worker.request(`/api/admin/orders/${orderId}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ amountPaise: partialAmt, reason: 'Partial sleeve alteration adjustment' }),
    });
    assert.equal(partialRes.status, 200);
    assert.equal(partialRes.json.data.paymentStatus, 'partially_refunded');

    // Over-refund exceeding remaining balance must fail
    const overRes = await worker.request(`/api/admin/orders/${orderId}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ amountPaise: totalPaise, reason: 'Over refund attempt' }),
    });
    assert.equal(overRes.status, 400);

    // Shiprocket webhook requires valid x-api-key; wrong key gets 403
    const srPayload = JSON.stringify({
      awb: 'AWB999888777',
      current_status: 'IN TRANSIT',
    });
    const badSr = await worker.request('/api/webhooks/shiprocket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'wrong-token',
      },
      body: srPayload,
    });
    assert.equal(badSr.status, 403);

    const goodSrTransit = await worker.request('/api/webhooks/shiprocket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': worker.bindings.SHIPROCKET_WEBHOOK_TOKEN,
      },
      body: srPayload,
    });
    assert.equal(goodSrTransit.status, 200);

    // NDR update moves shipped -> ndr_pending
    const ndrRes = await worker.request('/api/webhooks/shiprocket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': worker.bindings.SHIPROCKET_WEBHOOK_TOKEN,
      },
      body: JSON.stringify({ awb: 'AWB999888777', current_status: 'NDR' }),
    });
    assert.equal(ndrRes.status, 200);

    const ndrOrder = await worker.db
      .prepare('SELECT status FROM orders WHERE id = ?1')
      .bind(orderId)
      .first();
    assert.equal(ndrOrder.status, 'ndr_pending');

    // Delivered update closes shipment cleanly
    const delivRes = await worker.request('/api/webhooks/shiprocket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': worker.bindings.SHIPROCKET_WEBHOOK_TOKEN,
      },
      body: JSON.stringify({ awb: 'AWB999888777', current_status: 'DELIVERED' }),
    });
    assert.equal(delivRes.status, 200);

    const deliveredOrder = await worker.db
      .prepare('SELECT status, delivered_at FROM orders WHERE id = ?1')
      .bind(orderId)
      .first();
    assert.equal(deliveredOrder.status, 'delivered');
    assert.ok(deliveredOrder.delivered_at);
  } finally {
    await worker.dispose();
  }
});

test('Cashfree PG 2023-08-01 full lifecycle: key-based env auto-resolution, checkout, idempotency, verify, polling, reconcile, refunds & all webhooks', async () => {
  // Spin up an authoritative local Cashfree PG 2023-08-01 mock server
  const cfOrders = new Map();
  const cfPayments = new Map();
  let lastCreateBody = null;
  let lastRefundOrderId = null;
  let cfOrderSeq = 214900000;

  const mockServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const clientId = req.headers['x-client-id'];
      const clientSecret = req.headers['x-client-secret'];
      const apiVersion = req.headers['x-api-version'];

      if (clientId !== '9988776655' || clientSecret !== 'cfsk_ma_prod_mock_secret_key_999' || apiVersion !== '2023-08-01') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Invalid credentials or API version' }));
        return;
      }

      // POST /orders
      if (req.method === 'POST' && url.pathname === '/orders') {
        const body = JSON.parse(raw);
        lastCreateBody = body;
        cfOrderSeq += 1;
        const cfOrderId = String(cfOrderSeq);
        const sessionId = `session_cf_${cfOrderSeq}`;
        cfOrders.set(body.order_id, {
          cf_order_id: cfOrderId,
          order_id: body.order_id,
          order_amount: body.order_amount,
          order_currency: body.order_currency,
          order_status: 'ACTIVE',
          payment_session_id: sessionId,
        });
        cfPayments.set(body.order_id, []);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cfOrders.get(body.order_id)));
        return;
      }

      // GET /orders/:orderId/payments (2023-08-01 dedicated sub-resource)
      const payMatch = /^\/orders\/([^/]+)\/payments$/.exec(url.pathname);
      if (req.method === 'GET' && payMatch) {
        const merchantOrderId = decodeURIComponent(payMatch[1]);
        if (!cfOrders.has(merchantOrderId)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Order not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cfPayments.get(merchantOrderId) || []));
        return;
      }

      // POST /orders/:orderId/refunds
      const refMatch = /^\/orders\/([^/]+)\/refunds$/.exec(url.pathname);
      if (req.method === 'POST' && refMatch) {
        const merchantOrderId = decodeURIComponent(refMatch[1]);
        if (!cfOrders.has(merchantOrderId)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Order not found' }));
          return;
        }
        const body = JSON.parse(raw);
        lastRefundOrderId = merchantOrderId;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ cf_refund_id: `cf_ref_${body.refund_id}`, refund_status: 'PENDING' }));
        return;
      }

      // GET /orders/:orderId (strictly 2023-08-01: NO embedded payments array!)
      const ordMatch = /^\/orders\/([^/]+)$/.exec(url.pathname);
      if (req.method === 'GET' && ordMatch) {
        const merchantOrderId = decodeURIComponent(ordMatch[1]);
        const record = cfOrders.get(merchantOrderId);
        if (!record) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Order not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(record));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Unknown route' }));
    });
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();
  const mockApiUrl = `http://127.0.0.1:${port}`;

  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    CASHFREE_APP_ID: '9988776655',
    CASHFREE_SECRET_KEY: 'cfsk_ma_prod_mock_secret_key_999',
    CASHFREE_API_URL: mockApiUrl,
    CASHFREE_API_VERSION: '2023-08-01',
    ADMIN_EMAILS: 'cf-admin@deynolddanny.test',
  });

  try {
    const variant = await getSeedVariant(worker, 10);
    const patron = await authenticateUser(worker, 'cf-patron@deynolddanny.test', { fullName: 'Aarav Rao' });
    const admin = await authenticateUser(worker, 'cf-admin@deynolddanny.test', { role: 'admin', fullName: 'CF Admin' });

    // 1. /api/config/storefront reports Cashfree as enabled primary gateway in production mode
    const cfgRes = await worker.request('/api/config/storefront');
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.json.data.primaryGateway, 'cashfree');
    assert.equal(cfgRes.json.data.cashfreeEnabled, true);
    assert.equal(cfgRes.json.data.cashfreeEnvironment, 'production');
    assert.equal(cfgRes.json.data.testFallbackEnabled, false);

    // 2. Admin /payments/health achieves 100% pass without Razorpay keys configured
    const healthRes = await worker.request('/api/admin/payments/health', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.data.gateways.cashfree.configured, true);
    assert.equal(healthRes.json.data.gateways.cashfree.environment, 'production');
    assert.equal(healthRes.json.data.healthScore, 100);

    // 3. Checkout creates Cashfree session + returns paymentSessionId + valid confirmation return_url
    const idempKey = 'cf-idem-key-001';
    const checkoutBody = JSON.stringify({
      shippingName: 'Aarav Rao',
      shippingPhone: '9876543210',
      shippingLine1: '14 Banjara Hills',
      shippingCity: 'Hyderabad',
      shippingState: 'Telangana',
      shippingPincode: '500034',
      items: [{ variantId: variant.id, quantity: 1 }],
    });

    const co1 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        'Idempotency-Key': idempKey,
      },
      body: checkoutBody,
    });
    assert.equal(co1.status, 201);
    assert.equal(co1.json.data.gateway, 'cashfree');
    assert.equal(co1.json.data.cashfreeEnvironment, 'production');
    assert.ok(co1.json.data.paymentSessionId.startsWith('session_cf_'));
    assert.ok(lastCreateBody.order_meta.return_url.includes('/checkout/confirmation?order_id='));
    assert.ok(lastCreateBody.order_meta.notify_url.endsWith('/api/payments/webhook'));

    const order1Id = co1.json.data.orderId;
    const order1Number = co1.json.data.orderNumber;
    const totalPaise1 = co1.json.data.totalPaise;

    // 4. Idempotency retry returns exact same order AND restores paymentSessionId
    const co1Retry = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        'Idempotency-Key': idempKey,
      },
      body: checkoutBody,
    });
    assert.equal(co1Retry.status, 200);
    assert.equal(co1Retry.json.data.orderId, order1Id);
    assert.equal(co1Retry.json.data.paymentSessionId, co1.json.data.paymentSessionId);

    // 5. While Cashfree order is ACTIVE with no payment yet, POST /api/payments/verify returns 202 pending
    const pendingVerify = await worker.request('/api/payments/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({ orderId: order1Id, cfOrderId: co1.json.data.cfOrderId }),
    });
    assert.equal(pendingVerify.status, 202);
    assert.equal(pendingVerify.json.data.paymentStatus, 'pending');

    // 6. Simulate Cashfree payment success (PAID + /orders/{order_number}/payments returning UPI)
    cfOrders.get(order1Number).order_status = 'PAID';
    cfPayments.set(order1Number, [
      {
        cf_payment_id: 'cf_pay_upi_777',
        order_id: order1Number,
        payment_status: 'SUCCESS',
        payment_amount: Number((totalPaise1 / 100).toFixed(2)),
        payment_currency: 'INR',
        payment_group: 'upi',
        payment_message: 'Transaction success',
      },
    ]);

    const verifyOk = await worker.request('/api/payments/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({ orderId: order1Id, cfOrderId: co1.json.data.cfOrderId }),
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.json.data.paymentStatus, 'paid');
    assert.equal(verifyOk.json.data.status, 'confirmed');
    assert.equal(verifyOk.json.data.paymentMethod, 'upi');

    // Verify D1 recorded real cf_payment_id & payment_method
    const dbOrd1 = await worker.db
      .prepare('SELECT cf_payment_id, payment_method, stock_committed FROM orders WHERE id = ?1')
      .bind(order1Id)
      .first();
    assert.equal(dbOrd1.cf_payment_id, 'cf_pay_upi_777');
    assert.equal(dbOrd1.payment_method, 'upi');
    assert.equal(dbOrd1.stock_committed, 1);

    // 7. Admin partial refund calls Cashfree POST /orders/{order_number}/refunds
    const halfPaise = Math.floor(totalPaise1 / 2);
    const refRes = await worker.request(`/api/admin/orders/${order1Id}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ amountPaise: halfPaise, reason: 'Cashfree partial refund test' }),
    });
    assert.equal(refRes.status, 200);
    assert.equal(lastRefundOrderId, order1Number);
    assert.equal(refRes.json.data.paymentStatus, 'partially_refunded');

    // 8. Cashfree Dashboard test webhook ping returns 200 OK
    const testPingBody = JSON.stringify({
      type: 'WEBHOOK',
      data: { test_object: { test_key: 'test_value' } },
    });
    const tsNow = String(Date.now());
    const pingRes = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsNow,
        'x-webhook-signature': signCashfreeWebhook(tsNow, testPingBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: testPingBody,
    });
    assert.equal(pingRes.status, 200);
    assert.equal(pingRes.json.data.test, true);

    // 9. Order #2: Webhook using ONLY merchant order_id (NO cf_order_id in data.order, matching real 2023-08-01!)
    const co2 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: checkoutBody,
    });
    assert.equal(co2.status, 201);
    const order2Id = co2.json.data.orderId;
    const order2Number = co2.json.data.orderNumber;
    const totalPaise2 = co2.json.data.totalPaise;

    // First send PAYMENT_FAILED_WEBHOOK -> cancels & releases hold
    const failWhBody = JSON.stringify({
      type: 'PAYMENT_FAILED_WEBHOOK',
      data: {
        order: { order_id: order2Number, order_amount: Number((totalPaise2 / 100).toFixed(2)), order_currency: 'INR' },
        payment: { cf_payment_id: 'cf_pay_fail_2', payment_message: 'UPI PIN incorrect' },
      },
    });
    const tsFail = String(Date.now());
    const failWh = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsFail,
        'x-webhook-signature': signCashfreeWebhook(tsFail, failWhBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: failWhBody,
    });
    assert.equal(failWh.status, 200);
    const ord2Failed = await worker.db.prepare('SELECT status, stock_released FROM orders WHERE id = ?1').bind(order2Id).first();
    assert.equal(ord2Failed.status, 'cancelled');
    assert.equal(ord2Failed.stock_released, 1);

    // Next attempt succeeds -> PAYMENT_SUCCESS_WEBHOOK recovers order cleanly via late-capture allocation!
    const okWhBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: order2Number, order_amount: Number((totalPaise2 / 100).toFixed(2)), order_currency: 'INR' },
        payment: {
          cf_payment_id: 'cf_pay_ok_2',
          payment_status: 'SUCCESS',
          payment_amount: Number((totalPaise2 / 100).toFixed(2)),
          payment_currency: 'INR',
          payment_group: 'credit_card',
        },
      },
    });
    const tsOk = String(Date.now());
    const okWh = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsOk,
        'x-webhook-signature': signCashfreeWebhook(tsOk, okWhBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: okWhBody,
    });
    assert.equal(okWh.status, 200);
    assert.equal(okWh.json.data.processed, true);

    const ord2Confirmed = await worker.db
      .prepare('SELECT status, payment_status, payment_method, cf_payment_id FROM orders WHERE id = ?1')
      .bind(order2Id)
      .first();
    assert.equal(ord2Confirmed.status, 'confirmed');
    assert.equal(ord2Confirmed.payment_status, 'paid');
    assert.equal(ord2Confirmed.payment_method, 'credit_card');
    assert.equal(ord2Confirmed.cf_payment_id, 'cf_pay_ok_2');

    // 10. Cashfree DISPUTE_CREATED freezes order & DISPUTE_CLOSED unfreezes it
    const dispOpenBody = JSON.stringify({
      type: 'DISPUTE_CREATED',
      data: {
        order: { order_id: order2Number },
        dispute: { dispute_id: 'cf_disp_99', cf_payment_id: 'cf_pay_ok_2', dispute_amount: Number((totalPaise2 / 100).toFixed(2)), dispute_status: 'OPEN', reason_code: 'fraud' },
      },
    });
    const tsD1 = String(Date.now());
    const dOpen = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsD1,
        'x-webhook-signature': signCashfreeWebhook(tsD1, dispOpenBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: dispOpenBody,
    });
    assert.equal(dOpen.status, 200);
    const frozen2 = await worker.db.prepare('SELECT dispute_frozen, payment_status FROM orders WHERE id = ?1').bind(order2Id).first();
    assert.equal(frozen2.dispute_frozen, 1);
    assert.equal(frozen2.payment_status, 'disputed');

    const dispClosedBody = JSON.stringify({
      type: 'DISPUTE_CLOSED',
      data: {
        order: { order_id: order2Number },
        dispute: { dispute_id: 'cf_disp_99', dispute_status: 'WON' },
      },
    });
    const tsD2 = String(Date.now());
    const dClose = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsD2,
        'x-webhook-signature': signCashfreeWebhook(tsD2, dispClosedBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: dispClosedBody,
    });
    assert.equal(dClose.status, 200);
    const unfrozen2 = await worker.db.prepare('SELECT dispute_frozen, payment_status FROM orders WHERE id = ?1').bind(order2Id).first();
    assert.equal(unfrozen2.dispute_frozen, 0);
    assert.equal(unfrozen2.payment_status, 'paid');

    // 11. Cashfree REFUND_STATUS_WEBHOOK (dashboard-initiated full refund) reconciles orders.refunded_paise & status
    const refWhBody = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: {
        order: { order_id: order2Number },
        refund: {
          cf_refund_id: 'cf_dash_ref_2',
          refund_id: 'dash_ref_2',
          cf_payment_id: 'cf_pay_ok_2',
          refund_amount: Number((totalPaise2 / 100).toFixed(2)),
          refund_status: 'SUCCESS',
        },
      },
    });
    const tsRef = String(Date.now());
    const refWh = await worker.request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': tsRef,
        'x-webhook-signature': signCashfreeWebhook(tsRef, refWhBody, 'cfsk_ma_prod_mock_secret_key_999'),
      },
      body: refWhBody,
    });
    assert.equal(refWh.status, 200);
    const refunded2 = await worker.db
      .prepare('SELECT status, payment_status, refunded_paise FROM orders WHERE id = ?1')
      .bind(order2Id)
      .first();
    assert.equal(refunded2.status, 'refunded');
    assert.equal(refunded2.payment_status, 'refunded');
    assert.equal(refunded2.refunded_paise, totalPaise2);

    // 12. Order #3: GET /api/payments/verify/:orderId live Cashfree polling confirms paid order
    const co3 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: checkoutBody,
    });
    assert.equal(co3.status, 201);
    const order3Id = co3.json.data.orderId;
    const order3Number = co3.json.data.orderNumber;
    const totalPaise3 = co3.json.data.totalPaise;

    cfOrders.get(order3Number).order_status = 'PAID';
    cfPayments.set(order3Number, [
      {
        cf_payment_id: 'cf_pay_poll_3',
        order_id: order3Number,
        payment_status: 'SUCCESS',
        payment_amount: Number((totalPaise3 / 100).toFixed(2)),
        payment_currency: 'INR',
        payment_group: 'net_banking',
      },
    ]);

    const pollConfirm = await worker.request(`/api/payments/verify/${order3Id}`, {
      headers: { Authorization: `Bearer ${patron.accessToken}` },
    });
    assert.equal(pollConfirm.status, 200);
    assert.equal(pollConfirm.json.data.paymentStatus, 'paid');
    assert.equal(pollConfirm.json.data.status, 'confirmed');
    assert.equal(pollConfirm.json.data.paymentMethod, 'net_banking');
  } finally {
    await worker.dispose();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('Cashfree key prefix auto-resolves Production vs Sandbox API URL even if CASHFREE_API_URL is stale', async () => {
  const prodWorker = await createTestWorker({
    ENVIRONMENT: 'development',
    CASHFREE_APP_ID: '11223344',
    CASHFREE_SECRET_KEY: 'cfsk_ma_prod_auto_detect_key_123',
    CASHFREE_API_URL: 'https://sandbox.cashfree.com/pg', // intentionally stale sandbox URL!
    ADMIN_EMAILS: 'env-admin@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(prodWorker, 'env-admin@deynolddanny.test', { role: 'admin' });
    const h = await prodWorker.request('/api/admin/payments/health', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(h.status, 200);
    assert.equal(h.json.data.gateways.cashfree.environment, 'production');
    assert.equal(h.json.data.gateways.cashfree.apiUrl, 'https://api.cashfree.com/pg');
  } finally {
    await prodWorker.dispose();
  }

  const testWorker = await createTestWorker({
    ENVIRONMENT: 'production',
    CASHFREE_APP_ID: 'TEST123456',
    CASHFREE_SECRET_KEY: 'cfsk_ma_test_auto_detect_key_123',
    CASHFREE_API_URL: 'https://api.cashfree.com/pg', // intentionally stale prod URL!
    ADMIN_EMAILS: 'env-admin@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(testWorker, 'env-admin@deynolddanny.test', { role: 'admin' });
    const h = await testWorker.request('/api/admin/payments/health', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(h.status, 200);
    assert.equal(h.json.data.gateways.cashfree.environment, 'sandbox');
    assert.equal(h.json.data.gateways.cashfree.apiUrl, 'https://sandbox.cashfree.com/pg');
  } finally {
    await testWorker.dispose();
  }
});

test('Cashfree test-gateway surfaces 401 reason and detects swapped/quoted keys without leaking secrets', async () => {
  const mockServer = http.createServer((_req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'authentication_failed', message: 'Authentication Failed', type: 'authentication_error' }));
  });
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const secretValue = '1546386000000000000000000000000001';
  const swappedAppId = 'cfsk_ma_prod_SUPER_SECRET_NEVER_LEAK_987654';
  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    CASHFREE_APP_ID: swappedAppId,
    CASHFREE_SECRET_KEY: secretValue,
    CASHFREE_API_URL: `http://127.0.0.1:${port}/pg`,
    ADMIN_EMAILS: 'diag-admin@deynolddanny.test',
  });

  try {
    const admin = await authenticateUser(worker, 'diag-admin@deynolddanny.test', { role: 'admin' });
    const h = await worker.request('/api/admin/payments/health', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(h.status, 200);
    const cfCheck = h.json.data.checks.find((c) => c.id === 'cashfree_status');
    assert.equal(cfCheck.status, 'fail');
    assert.match(cfCheck.detail, /swapped/i);

    const ping = await worker.request('/api/admin/payments/test-gateway', {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(ping.status, 200);
    const cfRes = ping.json.data.results.cashfree;
    assert.equal(cfRes.ok, false);
    assert.equal(cfRes.status, 'HTTP_401');
    assert.match(cfRes.detail, /authentication_failed/i);
    assert.match(cfRes.detail, /SWAPPED/i);
    assert.equal(cfRes.detail.includes('SUPER_SECRET_NEVER_LEAK'), false, 'Must never leak secret key contents');
    assert.equal(cfRes.detail.includes(secretValue), false, 'Must never leak secret value');
  } finally {
    await worker.dispose();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('Applying a coupon after an aborted checkout supersedes stale Idempotency-Key and charges the discounted amount', async () => {
  const cfOrders = new Map();
  const createdAmounts = [];

  const mockServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const rawBody = Buffer.concat(chunks).toString('utf8');

    if (req.method === 'POST' && url.pathname === '/pg/orders') {
      const payload = JSON.parse(rawBody);
      createdAmounts.push(payload.order_amount);
      const record = {
        cf_order_id: `cf_cpn_${cfOrders.size + 1}`,
        order_id: payload.order_id,
        order_amount: payload.order_amount,
        order_currency: payload.order_currency,
        order_status: 'ACTIVE',
        payment_session_id: `session_cpn_${cfOrders.size + 1}`,
      };
      cfOrders.set(payload.order_id, record);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(record));
      return;
    }

    const orderMatch = url.pathname.match(/^\/pg\/orders\/([^/]+)$/);
    if (req.method === 'GET' && orderMatch) {
      const rec = cfOrders.get(decodeURIComponent(orderMatch[1]));
      if (!rec) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Not found' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(rec));
      return;
    }

    const payMatch = url.pathname.match(/^\/pg\/orders\/([^/]+)\/payments$/);
    if (req.method === 'GET' && payMatch) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Not found' }));
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    CASHFREE_APP_ID: '1546386001',
    CASHFREE_SECRET_KEY: 'cfsk_ma_prod_coupon_test_secret_123',
    CASHFREE_API_URL: `http://127.0.0.1:${port}/pg`,
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    SINGLE_USE_COUPONS_PER_USER: 'true',
  });

  try {
    const patron = await authenticateUser(worker, 'coupon-retry@deynolddanny.test', { fullName: 'Hemanth Vemu' });
    const variant = await getSeedVariant(worker, 2); // Only 2 units in stock — tests own-hold release too!
    const unitPricePaise = 180000;
    await worker.db
      .prepare('UPDATE product_variants SET price_paise = ?1 WHERE id = ?2')
      .bind(unitPricePaise, variant.id)
      .run();
    await worker.db
      .prepare(
        `UPDATE store_settings
         SET settings_json = json_set(settings_json, '$.freeShippingThresholdPaise', 150000, '$.standardShippingPaise', 15000)
         WHERE id = 'default'`,
      )
      .run();
    await worker.db
      .prepare(
        `INSERT INTO coupons (id, code, discount_type, discount_value, min_order_paise, max_discount_paise, usage_limit, used_count, is_active, created_at)
         VALUES ('cpn_pix_1', 'PIXENOXTEST', 'fixed_amount', 359900, 101000, NULL, 1, 0, 1, datetime('now'))`,
      )
      .run();

    // Step 1: Checkout WITHOUT coupon (qty 2 = ₹3,600) using Idempotency-Key k1
    const basePayload = {
      shippingName: 'Hemanth Vemu',
      shippingPhone: '9876543210',
      shippingLine1: 'Kakinada Main Road',
      shippingCity: 'Kakinada',
      shippingState: 'Andhra Pradesh',
      shippingPincode: '533001',
      items: [{ variantId: variant.id, quantity: 2 }],
    };

    const co1 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        'Idempotency-Key': 'idem-coupon-bug-repro-1',
      },
      body: JSON.stringify({ ...basePayload, clientExpectedTotalPaise: 360000 }),
    });
    assert.equal(co1.status, 201);
    assert.equal(co1.json.data.totalPaise, 360000);
    assert.equal(createdAmounts[0], 3600);
    const firstOrderId = co1.json.data.orderId;

    // Step 2: Shopper closes Cashfree modal, applies PIXENOXTEST (-₹3,599 -> ₹1.00), and retries
    // even if a stale client sends the EXACT SAME Idempotency-Key!
    const co2 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        'Idempotency-Key': 'idem-coupon-bug-repro-1',
      },
      body: JSON.stringify({
        ...basePayload,
        couponCode: 'PIXENOXTEST',
        clientExpectedTotalPaise: 100,
      }),
    });
    assert.equal(co2.status, 201, `Expected fresh ₹1.00 order, got ${co2.status}: ${JSON.stringify(co2.json)}`);
    assert.notEqual(co2.json.data.orderId, firstOrderId);
    assert.equal(co2.json.data.totalPaise, 100, 'Discounted total must be ₹1.00 (100 paise)');
    assert.equal(createdAmounts[1], 1, 'Cashfree order_amount MUST be ₹1, not ₹3,600');
    assert.equal(co2.json.data.paymentSessionId, 'session_cpn_2');

    // Old ₹3,600 order must be cancelled & stock cleanly transferred to the new ₹1.00 order
    const oldOrd = await worker.db
      .prepare('SELECT status, stock_released FROM orders WHERE id = ?1')
      .bind(firstOrderId)
      .first();
    assert.equal(oldOrd.status, 'cancelled');
    assert.equal(oldOrd.stock_released, 1);

    const varAfter2 = await worker.db
      .prepare('SELECT stock, reserved_stock FROM product_variants WHERE id = ?1')
      .bind(variant.id)
      .first();
    assert.equal(varAfter2.reserved_stock, 2, 'Only the new ₹1 order should hold the 2 units');

    // Step 3: Shopper aborts ₹1.00 modal, edits phone (NEW Idempotency-Key), and retries with same usage_limit=1 coupon!
    const co3 = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        'Idempotency-Key': 'idem-coupon-bug-repro-2',
      },
      body: JSON.stringify({
        ...basePayload,
        shippingPhone: '9876543219',
        couponCode: 'PIXENOXTEST',
        clientExpectedTotalPaise: 100,
      }),
    });
    assert.equal(co3.status, 201, `Expected single-use coupon retry by same user to succeed, got ${co3.status}: ${JSON.stringify(co3.json)}`);
    assert.equal(co3.json.data.totalPaise, 100);
    assert.equal(createdAmounts[2], 1);
  } finally {
    await worker.dispose();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('Security audit regressions: atomic refund race guard & Cashfree returnUrl origin allowlist', async () => {
  let capturedReturnUrl = null;
  let cfSeq = 0;

  const mockServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.method === 'POST' && url.pathname === '/orders') {
        const body = JSON.parse(raw);
        capturedReturnUrl = body?.order_meta?.return_url || null;
        cfSeq += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            cf_order_id: `cf_sec_${cfSeq}`,
            order_id: body.order_id,
            order_amount: body.order_amount,
            order_currency: 'INR',
            order_status: 'ACTIVE',
            payment_session_id: `session_sec_${cfSeq}`,
          }),
        );
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Not found' }));
    });
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    FRONTEND_URL: 'https://www.deynolddanny.co.in',
    ALLOWED_ORIGINS: 'https://www.deynolddanny.co.in',
    CASHFREE_APP_ID: '9988776655',
    CASHFREE_SECRET_KEY: 'cfsk_ma_prod_mock_secret_key_999',
    CASHFREE_API_URL: `http://127.0.0.1:${port}`,
    CASHFREE_API_VERSION: '2023-08-01',
    ADMIN_EMAILS: 'race-admin@deynolddanny.test',
  });

  try {
    const variant = await getSeedVariant(worker, 5);
    const patron = await authenticateUser(worker, 'race-patron@deynolddanny.test', { fullName: 'Race Patron' });
    const admin = await authenticateUser(worker, 'race-admin@deynolddanny.test', { role: 'admin', fullName: 'Race Admin' });

    // 1. Spoofed Referer header must NEVER hijack Cashfree return_url
    const co = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
        Origin: 'https://www.deynolddanny.co.in',
        Referer: 'https://evil.attacker.example/checkout',
      },
      body: JSON.stringify({
        shippingName: 'Race Patron',
        shippingPhone: '9876543210',
        shippingLine1: '10 Lutyens Lane',
        shippingCity: 'New Delhi',
        shippingState: 'Delhi',
        shippingPincode: '110001',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co.status, 201);
    assert.ok(capturedReturnUrl, 'Expected Cashfree return_url to be set');
    assert.ok(
      capturedReturnUrl.startsWith('https://www.deynolddanny.co.in/checkout/confirmation?order_id='),
      `Expected allowlisted return_url, got ${capturedReturnUrl}`,
    );
    assert.equal(capturedReturnUrl.includes('evil.attacker.example'), false);

    // 2. Concurrent full refund race: only ONE refund may succeed and restock stock ONCE
    const orderId = co.json.data.orderId;
    const totalPaise = co.json.data.totalPaise;

    await worker.db
      .prepare(
        `UPDATE orders
         SET cf_order_id = 'test_race_order_1',
             cf_payment_id = 'test_pay_race_1',
             status = 'confirmed',
             payment_status = 'paid',
             stock_committed = 1,
             refunded_paise = 0
         WHERE id = ?1`,
      )
      .bind(orderId)
      .run();

    const stockBefore = (
      await worker.db.prepare('SELECT stock FROM product_variants WHERE id = ?1').bind(variant.id).first()
    ).stock;

    const [refA, refB] = await Promise.all([
      worker.request(`/api/admin/orders/${orderId}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.accessToken}`,
        },
        body: JSON.stringify({ amountPaise: totalPaise, reason: 'Concurrent refund A', restockItems: true }),
      }),
      worker.request(`/api/admin/orders/${orderId}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.accessToken}`,
        },
        body: JSON.stringify({ amountPaise: totalPaise, reason: 'Concurrent refund B', restockItems: true }),
      }),
    ]);

    const statuses = [refA.status, refB.status].sort((a, b) => a - b);
    assert.equal(statuses[0], 200, `Expected exactly one concurrent refund to succeed, got ${statuses.join(',')}`);
    assert.ok(
      statuses[1] === 400 || statuses[1] === 409,
      `Expected second concurrent refund to be rejected with 400/409, got ${statuses[1]}`,
    );

    const ordAfter = await worker.db
      .prepare('SELECT refunded_paise, payment_status, stock_committed FROM orders WHERE id = ?1')
      .bind(orderId)
      .first();
    assert.equal(ordAfter.refunded_paise, totalPaise, 'Total refunded_paise must never exceed order total');
    assert.equal(ordAfter.payment_status, 'refunded');
    assert.equal(ordAfter.stock_committed, 0);

    const stockAfter = (
      await worker.db.prepare('SELECT stock FROM product_variants WHERE id = ?1').bind(variant.id).first()
    ).stock;
    assert.equal(stockAfter, stockBefore + 1, 'Concurrent refunds must restock inventory at most once');
  } finally {
    await worker.dispose();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('Checkout reconciles stale D1 cart items when client submits authoritative variant list', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'true',
  });
  try {
    const vars = await worker.db
      .prepare(
        `SELECT pv.id, COALESCE(pv.price_paise, p.price_paise) AS price_paise
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.is_active = 1 AND p.is_active = 1
         ORDER BY pv.id ASC
         LIMIT 2`,
      )
      .all();
    assert.ok((vars.results?.length ?? 0) >= 2, 'Expected at least 2 active variants in seed data');
    const [staleVar, activeVar] = vars.results;
    await worker.db
      .prepare(`UPDATE product_variants SET stock = 10, reserved_stock = 0 WHERE id IN (?1, ?2)`)
      .bind(staleVar.id, activeVar.id)
      .run();

    const patron = await authenticateUser(worker, 'reconcile@deynolddanny.test');

    // Simulate a leftover abandoned item in D1 cart from an earlier session
    const addRes = await worker.request('/api/cart/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({ variantId: staleVar.id, quantity: 1 }),
    });
    assert.equal(addRes.status, 201);

    // At checkout, patron only has activeVar in their Checkout Order Summary
    const policyRow = await worker.db
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first();
    const parsedSettings = policyRow?.settings_json ? JSON.parse(policyRow.settings_json) : {};
    const freeThreshold = Number(parsedSettings.freeShippingThresholdPaise ?? 500000);
    const stdShipping = Number(parsedSettings.standardShippingPaise ?? 0);
    const expectedShipping = activeVar.price_paise >= freeThreshold ? 0 : stdShipping;
    const expectedTotal = activeVar.price_paise + expectedShipping;

    const coRes = await worker.request('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patron.accessToken}`,
      },
      body: JSON.stringify({
        shippingName: 'Hemanth Sai',
        shippingPhone: '9876543210',
        shippingLine1: 'Chanda Naik Thanda, HITEC City',
        shippingCity: 'Hyderabad',
        shippingState: 'Telangana',
        shippingPincode: '500081',
        clientExpectedTotalPaise: expectedTotal,
        items: [{ variantId: activeVar.id, quantity: 1 }],
      }),
    });
    assert.equal(coRes.status, 201, `Expected 201 after cart reconciliation, got ${coRes.status}: ${JSON.stringify(coRes.json)}`);
    assert.equal(coRes.json.data.totalPaise, expectedTotal);

    const ordItems = await worker.db
      .prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?1')
      .bind(coRes.json.data.orderId)
      .all();
    assert.equal(ordItems.results.length, 1);
    assert.equal(ordItems.results[0].variant_id, activeVar.id);
  } finally {
    await worker.dispose();
  }
});
