---
name: deynold-security-audit
description: End-to-end defensive security audit playbook for deynold-danny-ecommerce (Astro + React storefront, Vite React Admin OS SPA, and Hono + Cloudflare Workers/D1/KV/R2 backend). Use whenever the user asks for a security audit, pre-release security check, vulnerability scan, dependency CVE check, secret scan, or security hardening of this website.
---

# Deynold Danny — Permanent Security Audit Playbook

This workspace skill permanently wires together our installed best-fit open-source defensive security stack so every future audit is repeatable, thorough, and `$0` cost.

## Installed Tooling & Skills Map

| Layer | Tool / Skill | Location | When & Where to Use |
|---|---|---|---|
| **Deep SAST & Architecture Audit** | `cloudflare/security-audit-skill` (`security-audit`) | `.agents/skills/security-audit/SKILL.md` (also `~/.gemini/config/skills/security-audit/`) | Source-grounded 6-phase audit across auth, RBAC, MFA, payments, webhooks, SQL/D1, XSS/DOM, SSRF, CSP/headers, and Cloudflare Workers trust boundaries. |
| **Secret Scanning (FS + Git History)** | `trufflesecurity/trufflehog` | `C:\Users\heman\.local\bin\trufflehog.exe` | Scan working tree and full Git commit history for leaked API keys, JWT secrets, Cashfree/Razorpay/Resend/Cloudflare tokens. |
| **SCA (CVEs) + Misconfig + Secrets** | `aquasecurity/trivy` | `D:\Tools\Security\trivy\trivy.exe` (cache: `D:\Tools\Security\trivy-cache`) | Scan `package-lock.json` across root, `backend/`, and `admin/`, plus configs/IaC (`wrangler.toml`, `public/_headers`, GitHub Actions). |
| **NPM Package Audit** | `npm audit` | Built-in (`root`, `backend/`, `admin/`) | Fast dependency advisory verification alongside Trivy. |
| **AI Skill & MCP Vetting** | `NVIDIA/SkillSpector` (`skill-inspector`) | `.agents/skills/skill-inspector/SKILL.md` (also `~/.gemini/config/skills/skill-inspector/`) | Vet any new third-party agent skill or MCP configuration before installing it. |
| **Cloudflare Edge Best Practices** | `workers-best-practices` | Built-in Cloudflare plugin | Verify Workers bindings, headers, rate limiting, and deployment hygiene. |
| **Automated Security Regression Tests** | Node test suites | `backend/tests/payment-security.test.mjs`, `backend/tests/admin-parity-and-security.test.mjs`, `backend/tests/db-and-worker.test.mjs`, `tests/frontend-unit.test.mjs` | Verify auth, RBAC, MFA, CSRF/CORS, Cashfree/Razorpay/Shiprocket signatures, pricing/stock invariants, and frontend sanitizers after every fix. |

> **Storage Rule (Windows):** Always set `$env:TRIVY_CACHE_DIR = "D:\Tools\Security\trivy-cache"` before running `trivy.exe` so vulnerability DB caches stay on `D:` and never fill `C:`.

## Standard Audit Procedure (Run in Order)

### 1. Secret & Credential Scan (TruffleHog)
```powershell
& "C:\Users\heman\.local\bin\trufflehog.exe" git "file://d:/Denold Danny" --no-verification --json
& "C:\Users\heman\.local\bin\trufflehog.exe" filesystem "d:\Denold Danny" --exclude-paths="d:\Denold Danny\.agents\skills\deynold-security-audit\trufflehog-exclude.txt" --no-verification --json
```
*Never print raw discovered secret values in chat or logs — report only file path, line/commit, detector name, and remediation status.*

### 2. Dependency CVE & Misconfiguration Scan (Trivy + npm audit)
```powershell
$env:TRIVY_CACHE_DIR = "D:\Tools\Security\trivy-cache"
& "D:\Tools\Security\trivy\trivy.exe" fs --scanners vuln,secret,misconfig --severity CRITICAL,HIGH,MEDIUM --skip-dirs node_modules,dist,.astro,.git "d:\Denold Danny"
npm audit --omit=dev
npm --prefix backend audit --omit=dev
npm --prefix admin audit --omit=dev
```

### 3. Source-Grounded Trust Boundary Audit (`security-audit` skill)
Read `.agents/skills/security-audit/SKILL.md` and inspect every trust boundary in `deynold-danny-ecommerce`:
1. **Authentication, Sessions, MFA & RBAC:**
   - `backend/src/routes/auth.ts`, `backend/src/middleware/auth.ts`, `backend/src/middleware/adminAuth.ts`, `backend/src/services/jwt.ts`, `backend/src/services/mfa.ts`, `backend/src/services/crypto.ts`
   - `admin/src/contexts/AuthContext.tsx`, `src/lib/api/client.ts`
   - Verify: HttpOnly + Secure + SameSite refresh cookies, token rotation & reuse detection, `token_version` revocation, fail-closed `ADMIN_EMAILS` / `admin_staff_grants` RBAC, MFA enforcement on every privileged route, no `localStorage` session token storage.
2. **Payments, Checkout, Coupons & Inventory Integrity:**
   - `backend/src/routes/checkout.ts`, `backend/src/routes/payments.ts`, `backend/src/routes/webhooks.ts`, `backend/src/routes/coupons.ts`, `backend/src/services/cashfree.ts`, `backend/src/services/razorpay.ts`, `backend/src/services/orderLifecycle.ts`, `backend/src/services/stockEngine.ts`
   - Verify: server-authoritative totals, constant-time HMAC webhook signature & timestamp replay checks, idempotency key isolation by `user_id`, atomic stock holds, fail-closed production gateway checks, no open redirect in `return_url`.
3. **Injection, XSS, SSRF & File Uploads:**
   - All `backend/src/db/queries/*.ts` and `backend/src/routes/**/*.ts` (strict parameterized `?1` D1 bindings; no string-concatenated SQL).
   - `backend/src/routes/admin/uploads.ts`, `backend/src/routes/admin/media.ts`, `backend/src/routes/media.ts`, `backend/src/services/r2Storage.ts` (magic-byte/MIME allowlist, no active HTML/SVG script execution on same origin, path traversal prevention).
   - `backend/src/index.ts` (HTML meta injection, `cms_redirects` open-redirect validation, `JSON-LD` escaping, response headers on HTML/static/dynamic routes).
   - `src/lib/storefront/live-cms.ts`, `src/pages/**/*.astro`, `src/features/**/*.tsx`, `admin/src/**/*.tsx` (no unsafe `innerHTML`, `dangerouslySetInnerHTML`, `set:html`, `javascript:` URLs, CSS injection, or `cssText` interpolation).
4. **Edge Headers, CORS, CSRF, Rate Limiting & Privacy (DPDP):**
   - `backend/src/middleware/securityHeaders.ts`, `backend/src/middleware/cors.ts`, `backend/src/middleware/rateLimit.ts`, `backend/src/middleware/errorHandler.ts`, `public/_headers`, `backend/wrangler.toml`.
   - Verify: strict exact-origin CORS, CSRF origin check on cookie-authenticated mutations (`/api/auth/refresh`, `/api/auth/logout`), HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag` on `/admin/*`, PII-safe order tracking & error masking.

### 4. Verification Gate (Must Pass After Every Fix)
```powershell
node --test tests/frontend-unit.test.mjs
npx astro check
npm --prefix backend run type-check
npm --prefix backend test
npm run build
```

## Safety Guardrails
- **Defensive only:** Never run active offensive exploitation tools or send exploit payloads against live production servers.
- **No false positives:** Every reported finding must cite exact `file:line`, trust boundary crossed, and concrete impact (per `security-audit` skill rules).
- **Mandatory docs sync:** After fixing code/config, update both root `AGENTS.md` and `GEMINI.md` per repository rules.
