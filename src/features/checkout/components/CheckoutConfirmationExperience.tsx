import React, { useEffect, useRef, useState } from 'react';
import {
  verifyPaymentApi,
  pollPaymentStatusApi,
  type VerifyPaymentResponse,
} from '../api/checkout.api';
import { clearCart } from '../../cart/store/cart.store';
import { ensureAuthenticatedSession, getAccessToken } from '../../../lib/api/client';

type ConfirmationViewState = 'verifying' | 'confirmed' | 'pending_settlement' | 'failed' | 'auth_required';

function extractOrderParamsFromLocation(): { orderId: string; orderNumber: string } {
  if (typeof window === 'undefined') return { orderId: '', orderNumber: '' };
  const params = new URLSearchParams(window.location.search);
  let orderId = (params.get('order_id') || params.get('orderId') || '').trim();
  const orderNumber = (params.get('order_number') || params.get('orderNumber') || '').trim();

  if (!orderId) {
    const match = /^\/checkout\/confirmation\/([^/]+)\/?$/i.exec(window.location.pathname);
    if (match?.[1]) {
      orderId = decodeURIComponent(match[1]);
    }
  }

  return { orderId, orderNumber };
}

function formatPaymentMethodLabel(method: string | null | undefined): string {
  if (!method) return 'Cashfree Payments';
  const map: Record<string, string> = {
    upi: 'UPI',
    credit_card: 'Credit Card',
    debit_card: 'Debit Card',
    net_banking: 'Net Banking',
    netbanking: 'Net Banking',
    wallet: 'Digital Wallet',
    card: 'Card',
    cashfree: 'Cashfree Payments',
    test_dev_sandbox: 'Sandbox Test',
  };
  return map[method.toLowerCase()] || method.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const CheckoutConfirmationExperience: React.FC = () => {
  const [viewState, setViewState] = useState<ConfirmationViewState>('verifying');
  const [orderSummary, setOrderSummary] = useState<VerifyPaymentResponse | null>(null);
  const [errorReason, setErrorReason] = useState<string>('');
  const [attemptCount, setAttemptCount] = useState<number>(1);
  const [manualChecking, setManualChecking] = useState<boolean>(false);

  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const cancelledRef = useRef<boolean>(false);
  const { orderId, orderNumber } = extractOrderParamsFromLocation();

  const applyConfirmed = (data: VerifyPaymentResponse) => {
    setOrderSummary(data);
    setViewState('confirmed');
    clearCart();
    try {
      if (typeof window !== 'undefined' && data.orderNumber) {
        localStorage.setItem('dd_last_order', data.orderNumber);
      }
    } catch {
      // Ignore storage restrictions
    }
  };

  const runVerificationSequence = async (isManualRetry = false) => {
    if (!orderId) {
      setErrorReason('Order reference is missing from the return URL. Check your Account Orders for your latest order status.');
      setViewState('failed');
      return;
    }

    if (isManualRetry) {
      setManualChecking(true);
    } else {
      setViewState('verifying');
    }

    const token = getAccessToken() || (await ensureAuthenticatedSession());
    if (!token) {
      setManualChecking(false);
      setViewState('auth_required');
      return;
    }

    // 1. Authoritative backend verification against Cashfree PG API 2023-08-01
    try {
      const verifyRes = await verifyPaymentApi({
        orderId,
        cfOrderId: orderNumber || undefined,
        orderNumber: orderNumber || undefined,
      });

      if (cancelledRef.current) return;

      if (
        verifyRes.success &&
        verifyRes.data &&
        (verifyRes.data.paymentStatus === 'paid' || verifyRes.data.paymentStatus === 'partially_refunded')
      ) {
        applyConfirmed(verifyRes.data);
        setManualChecking(false);
        return;
      }

      if (!verifyRes.success) {
        const code = verifyRes.error?.code;
        if (code === 'PAYMENT_EXPIRED' || code === 'PAYMENT_NOT_CONFIRMED' || code === 'PAYMENT_MISMATCH') {
          setErrorReason(
            verifyRes.error?.message ||
            'Payment could not be confirmed by your bank or UPI provider.',
          );
          setViewState('failed');
          setManualChecking(false);
          return;
        }
      }
    } catch {
      // Fall through to polling
    }

    // 2. Poll authoritative backend status for bank/UPI asynchronous settlement (up to 8 checks)
    const delaysMs = [1800, 2200, 2500, 3000, 3500, 4000, 4500, 5000];
    for (let i = 0; i < delaysMs.length; i++) {
      if (cancelledRef.current) return;
      setAttemptCount(i + 2);
      await new Promise((resolve) => setTimeout(resolve, delaysMs[i]));
      if (cancelledRef.current) return;

      try {
        const pollRes = await pollPaymentStatusApi(orderId);
        if (cancelledRef.current) return;

        if (pollRes.success && pollRes.data) {
          const d = pollRes.data;
          setOrderSummary(d);

          if (d.paymentStatus === 'paid' || d.paymentStatus === 'partially_refunded') {
            applyConfirmed(d);
            setManualChecking(false);
            return;
          }

          const latest = (d.latestPaymentStatus || '').toUpperCase();
          const gw = (d.gatewayStatus || '').toUpperCase();
          if (
            d.paymentStatus === 'failed' ||
            d.paymentStatus === 'user_dropped' ||
            gw === 'EXPIRED' ||
            gw === 'TERMINATED' ||
            gw === 'CANCELLED' ||
            latest === 'FAILED' ||
            latest === 'USER_DROPPED'
          ) {
            setErrorReason(
              d.failureMessage ||
              'Payment was cancelled, declined by your bank, or expired before confirmation.',
            );
            setViewState('failed');
            setManualChecking(false);
            return;
          }
        }
      } catch {
        // Keep polling on transient network blip
      }
    }

    if (!cancelledRef.current) {
      setViewState('pending_settlement');
      setManualChecking(false);
    }
  };

  useEffect(() => {
    cancelledRef.current = false;
    runVerificationSequence(false);
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  // Update page title & move focus cleanly on terminal state changes for assistive technologies
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (viewState === 'confirmed') {
      document.title = `Order Confirmed ${orderSummary?.orderNumber || ''} | DEYNOLD DANNY`.trim();
      headingRef.current?.focus();
    } else if (viewState === 'failed') {
      document.title = 'Payment Not Completed | DEYNOLD DANNY';
      headingRef.current?.focus();
    } else if (viewState === 'pending_settlement') {
      document.title = 'Awaiting Bank Confirmation | DEYNOLD DANNY';
      headingRef.current?.focus();
    } else if (viewState === 'auth_required') {
      document.title = 'Sign In to View Order | DEYNOLD DANNY';
      headingRef.current?.focus();
    } else {
      document.title = 'Verifying Payment | DEYNOLD DANNY';
    }
  }, [viewState, orderSummary?.orderNumber]);

  const refDisplay = orderSummary?.orderNumber || orderNumber || orderId;

  if (viewState === 'verifying') {
    return (
      <div className="max-w-xl mx-auto py-20 px-6 text-center font-montserrat space-y-6">
        <div className="w-14 h-14 mx-auto border border-neutral-200 rounded-full flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-neutral-900 border-t-transparent rounded-full animate-spin" aria-hidden="true" />
        </div>
        <p className="text-[11px] uppercase tracking-[0.25em] text-neutral-500">
          Authoritative Payment Verification
        </p>
        <h1 className="text-2xl sm:text-3xl font-light text-neutral-900">
          Confirming your transaction with Cashfree
        </h1>
        <p className="text-sm text-neutral-600 leading-relaxed">
          Please keep this page open while we verify your payment authorization with your bank and lock in your DEYNOLD DANNY reservation.
        </p>
        <div className="max-w-xs mx-auto pt-2">
          <progress
            aria-label="Verifying payment status"
            max={9}
            value={Math.min(attemptCount, 9)}
            className="w-full h-1.5 accent-neutral-900"
          />
        </div>
        {refDisplay && (
          <p className="text-xs text-neutral-500 font-mono uppercase tracking-wider">
            Reference: {refDisplay}
          </p>
        )}
      </div>
    );
  }

  if (viewState === 'confirmed' && orderSummary) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-6 text-center font-montserrat">
        <div className="w-16 h-16 bg-neutral-900 text-white rounded-full flex items-center justify-center mx-auto mb-6">
          <svg
            aria-hidden="true"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <span className="text-[11px] uppercase tracking-[0.25em] text-neutral-500 block mb-2">
          Sartorial Order Confirmed
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl font-light text-neutral-900 mb-3 focus:outline-none"
        >
          Thank you for choosing DEYNOLD DANNY
        </h1>
        <p className="text-base text-neutral-600 mb-8">
          Order Reference:{' '}
          <strong className="text-neutral-900 font-semibold">{orderSummary.orderNumber}</strong>
        </p>

        <div className="p-6 bg-neutral-50 border border-neutral-200/80 mb-8 text-left text-sm space-y-3">
          {orderSummary.totalFormatted && (
            <div className="flex justify-between gap-4">
              <span className="text-neutral-500">Total Paid</span>
              <span className="font-semibold text-neutral-900">{orderSummary.totalFormatted}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-neutral-500">Payment Method</span>
            <span className="font-medium text-neutral-900">
              {formatPaymentMethodLabel(orderSummary.paymentMethod)}
            </span>
          </div>
          {orderSummary.shippingName && (
            <div className="flex justify-between gap-4">
              <span className="text-neutral-500">Recipient</span>
              <span className="font-medium text-neutral-900">{orderSummary.shippingName}</span>
            </div>
          )}
          {orderSummary.shippingAddressSummary && (
            <div className="flex justify-between gap-4">
              <span className="text-neutral-500 shrink-0">Delivery Address</span>
              <span className="font-medium text-neutral-900 text-right">
                {orderSummary.shippingAddressSummary}
              </span>
            </div>
          )}
        </div>

        <p className="text-xs text-neutral-500 mb-8 leading-relaxed">
          An itemized order receipt and GST confirmation have been sent to your registered email.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href={`/orders/track?order=${encodeURIComponent(orderSummary.orderNumber)}`}
            className="inline-flex min-h-[44px] items-center justify-center bg-neutral-900 px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-black"
          >
            Track Order
          </a>
          <a
            href="/account"
            className="inline-flex min-h-[44px] items-center justify-center border border-neutral-300 bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.16em] text-neutral-900 transition-colors hover:border-black"
          >
            View My Orders
          </a>
          <a
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center border border-transparent px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-neutral-600 underline underline-offset-4 hover:text-black"
          >
            Continue Shopping
          </a>
        </div>
      </div>
    );
  }

  if (viewState === 'auth_required') {
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/account';
    return (
      <div className="max-w-xl mx-auto py-16 px-6 text-center font-montserrat space-y-6">
        <p className="text-[11px] uppercase tracking-[0.25em] text-neutral-500">
          Session Verification Required
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl sm:text-3xl font-light text-neutral-900 focus:outline-none"
        >
          Sign in to view your order confirmation
        </h1>
        <p className="text-sm text-neutral-600 leading-relaxed">
          To protect your order privacy, confirmation details are accessible only to the verified account owner. If your payment succeeded, your order is already recorded safely via Cashfree webhook and an email receipt is on its way.
        </p>
        {refDisplay && (
          <p className="text-xs font-mono uppercase tracking-wider text-neutral-600">
            Reference: {refDisplay}
          </p>
        )}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <a
            href={`/account/sign-in?returnTo=${encodeURIComponent(returnTo)}`}
            className="inline-flex min-h-[44px] items-center justify-center bg-neutral-900 px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-black"
          >
            Sign In to Confirm
          </a>
          <a
            href="/orders/track"
            className="inline-flex min-h-[44px] items-center justify-center border border-neutral-300 bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.16em] text-neutral-900 transition-colors hover:border-black"
          >
            Track Order
          </a>
        </div>
      </div>
    );
  }

  if (viewState === 'pending_settlement') {
    return (
      <div className="max-w-xl mx-auto py-16 px-6 text-center font-montserrat space-y-6">
        <p className="text-[11px] uppercase tracking-[0.25em] text-amber-700 font-semibold">
          Awaiting Bank Confirmation
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl sm:text-3xl font-light text-neutral-900 focus:outline-none"
        >
          Your payment is still processing
        </h1>
        <p className="text-sm text-neutral-600 leading-relaxed">
          Your bank or UPI provider has not finalized the settlement response yet. Do not pay a second time if your account was debited — Cashfree automatically reconciles confirmed payments and emails your receipt.
        </p>
        {refDisplay && (
          <div className="border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700">
            Order Reference: <span className="font-semibold text-neutral-900">{refDisplay}</span>
          </div>
        )}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={manualChecking}
            onClick={() => runVerificationSequence(true)}
            className="inline-flex min-h-[44px] items-center justify-center bg-neutral-900 px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-black disabled:opacity-50"
          >
            {manualChecking ? 'Checking Status...' : 'Check Status Again'}
          </button>
          <a
            href="/account"
            className="inline-flex min-h-[44px] items-center justify-center border border-neutral-300 bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.16em] text-neutral-900 transition-colors hover:border-black"
          >
            View My Orders
          </a>
          <a
            href="/contact"
            className="inline-flex min-h-[44px] items-center justify-center border border-transparent px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-neutral-600 underline underline-offset-4 hover:text-black"
          >
            Contact Concierge
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-16 px-6 text-center font-montserrat space-y-6">
      <div
        role="alert"
        className="border border-neutral-200 bg-white p-8 sm:p-10 space-y-5"
      >
        <p className="text-[11px] uppercase tracking-[0.25em] text-red-600 font-semibold">
          Payment Not Completed
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl sm:text-3xl font-light tracking-tight text-neutral-900 focus:outline-none"
        >
          We could not confirm your payment
        </h1>
        <p className="text-sm text-neutral-600 leading-relaxed">
          {errorReason ||
            'The payment session was cancelled, declined by your issuing bank, or timed out before confirmation.'}
        </p>
        {refDisplay && (
          <div className="border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700">
            Reference Order: <span className="font-semibold text-neutral-900">{refDisplay}</span>
          </div>
        )}
        <p className="text-xs text-neutral-500 leading-relaxed">
          If an amount was temporarily debited by your bank or UPI provider, uncaptured authorizations are automatically reversed within 5–7 business days. Your shopping bag items remain preserved.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <a
            href="/checkout"
            className="inline-flex min-h-[44px] items-center justify-center bg-neutral-900 px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-black"
          >
            Retry Checkout
          </a>
          <a
            href="/cart"
            className="inline-flex min-h-[44px] items-center justify-center border border-neutral-300 bg-white px-5 py-3 text-xs font-medium uppercase tracking-[0.16em] text-neutral-900 transition-colors hover:border-black"
          >
            Review Bag
          </a>
          <a
            href="/contact"
            className="inline-flex min-h-[44px] items-center justify-center border border-transparent px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-neutral-600 underline underline-offset-4 hover:text-black"
          >
            Contact Concierge
          </a>
        </div>
      </div>
    </div>
  );
};

export default CheckoutConfirmationExperience;
