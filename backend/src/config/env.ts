import type { Env } from '../types/bindings.d.ts';
import { resolveCashfreeConfig } from '../services/cashfree.js';

// Type-safe env accessor with fallback defaults
export function getEnv(env: Env) {
  const cf = resolveCashfreeConfig(env);
  return {
    db: env.DB,
    kv: env.CATALOG_KV,
    r2: env.MEDIA_BUCKET,
    emailQueue: env.EMAIL_QUEUE,
    jwtSecret: env.JWT_SECRET,
    resendApiKey: env.RESEND_API_KEY,
    cashfreeAppId: cf.appId,
    cashfreeSecretKey: cf.secretKey,
    cashfreeEnvironment: cf.environment,
    adminEmails: env.ADMIN_EMAILS?.split(',').map(e => e.trim().toLowerCase()) ?? [],
    frontendUrl: env.FRONTEND_URL ?? 'https://deynolddanny.com',
    adminUrl: env.ADMIN_URL ?? 'https://deynolddanny.com',
    cashfreeApiUrl: cf.apiUrl,
    cashfreeApiVersion: cf.apiVersion,
    isProduction: env.ENVIRONMENT === 'production',
  } as const;
}

export type AppEnv = ReturnType<typeof getEnv>;
