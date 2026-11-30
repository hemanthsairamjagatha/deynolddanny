import { createMiddleware } from 'hono/factory';

/**
 * Applies security-hardening HTTP response headers to every API response.
 * Supports Razorpay and Cashfree gateway hosts in CSP and stamps X-Request-ID.
 */
export const securityHeaders = createMiddleware(async (c, next) => {
  const requestId = c.req.header('x-request-id') || crypto.randomUUID();
  c.set('requestId' as any, requestId);

  await next();

  c.header('X-Request-ID', requestId);
  c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!c.res.headers.has('Content-Security-Policy')) {
    c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }
  c.header(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(self "https://api.cashfree.com" "https://sandbox.cashfree.com" "https://sdk.cashfree.com" "https://payments.cashfree.com" "https://payments-test.cashfree.com" "https://checkout.razorpay.com")',
  );
  c.header('X-Powered-By', 'DEYNOLD DANNY');
});
