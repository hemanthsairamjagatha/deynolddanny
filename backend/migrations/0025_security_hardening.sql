-- =============================================================================
-- DEYNOLD DANNY — Security Hardening Schema Migration (Pre-Launch Audit)
-- Migration: 0025_security_hardening.sql
-- =============================================================================

PRAGMA foreign_keys = ON;

-- 1. Hide coupons by default unless explicitly marked public for storefront display
ALTER TABLE coupons ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1));
UPDATE coupons SET is_public = 1 WHERE id = 'coupon-welcome10' OR UPPER(code) = 'WELCOME10';

-- 2. Prevent concurrent same-user coupon TOCTOU double-redemption
-- Clean any hypothetical historical duplicate active redemptions safely before adding partial unique index
UPDATE coupon_redemptions
SET status = 'released'
WHERE status IN ('held', 'applied')
  AND rowid NOT IN (
    SELECT MIN(rowid)
    FROM coupon_redemptions
    WHERE status IN ('held', 'applied')
    GROUP BY coupon_id, user_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_coupon_user_active
  ON coupon_redemptions(coupon_id, user_id)
  WHERE status IN ('held', 'applied');

-- 3. Track last accepted TOTP time step per admin to prevent 90-second replay attacks
ALTER TABLE admin_mfa_secrets ADD COLUMN last_totp_step INTEGER;
