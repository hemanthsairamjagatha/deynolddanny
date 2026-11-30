import { Hono } from 'hono';
import type { Env } from '../../types/bindings.js';
import { auditAdminAction, parseAdminAllowlist, requirePermission } from '../../middleware/adminAuth.js';
import { checkD1RateLimit, createRateLimitResponse, getClientIp } from '../../middleware/rateLimit.js';
import {
  generateBase32Secret,
  buildTotpUri,
  verifyTotpCodeWithStep,
  encryptMfaSecret,
  decryptMfaSecret,
  generateBackupCodes,
} from '../../services/mfa.js';
import { generateId, hashOtp } from '../../services/crypto.js';
import { getRefreshTokenFromCookie, signAccessToken } from '../../services/jwt.js';
import { nowIso } from '../../db/client.js';
import { invalidateStorefrontCache } from '../../services/storefrontCache.js';

const security = new Hono<{ Bindings: Env }>();

// ─── Staff Management ────────────────────────────────────────────────────────

// GET /staff — list users with admin grants
security.get('/staff', requirePermission('security.manage'), async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT
       u.id, u.email, u.full_name AS name, u.role, u.is_active, u.mfa_enabled, u.created_at,
       asg.role_id, asg.is_active AS grant_active,
       ar.slug AS role_slug, ar.name AS role_display_name
     FROM users u
     LEFT JOIN admin_staff_grants asg ON asg.user_id = u.id
     LEFT JOIN admin_roles ar ON ar.id = COALESCE(asg.role_id, u.admin_role_id)
     WHERE u.role IN ('admin', 'superadmin') OR asg.user_id IS NOT NULL
     ORDER BY u.created_at DESC`,
  ).all();
  return c.json({ success: true, data: rows.results });
});

// GET /roles — list seeded RBAC roles
security.get('/roles', requirePermission('security.manage'), async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT id, slug, name, description, mfa_required, is_system FROM admin_roles ORDER BY is_system DESC, name ASC`,
  ).all();
  return c.json({ success: true, data: rows.results });
});

// POST /staff — invite/upsert admin user with role
security.post('/staff', requirePermission('security.manage'), async (c) => {
  const body = await c.req.json<{ email?: string; name?: string; fullName?: string; role_id?: string; roleId?: string }>();
  const email = body.email?.toLowerCase().trim();
  const displayName = (body.fullName ?? body.name)?.trim() || null;
  const roleRef = (body.role_id ?? body.roleId ?? '').trim();
  if (!email || !roleRef) {
    return c.json(
      { success: false, error: { message: 'email and roleId are required' } },
      400,
    );
  }

  const allowlist = parseAdminAllowlist(c.env);
  if (allowlist.includes(email)) {
    return c.json(
      {
        success: false,
        error: {
          code: 'IMMUTABLE_OWNER',
          message: 'Founding super-admin accounts managed via ADMIN_EMAILS cannot be modified or reassigned here.',
          status: 403,
        },
      },
      403,
    );
  }

  // Resolve role by id or slug
  const roleRow = await c.env.DB.prepare(
    `SELECT id, slug FROM admin_roles WHERE id = ? OR slug = ? LIMIT 1`,
  ).bind(roleRef, roleRef).first<{ id: string; slug: string }>();

  if (!roleRow) {
    return c.json({ success: false, error: { message: `Unknown role: ${roleRef}` } }, 400);
  }

  if (roleRow.slug === 'super_admin' && c.get('adminRoleSlug') !== 'super_admin') {
    return c.json(
      {
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Only an active Super Admin may grant the Super Admin role.',
          status: 403,
        },
      },
      403,
    );
  }

  const actor = c.get('userEmail') ?? c.get('userId') ?? 'super_admin';
  let user = await c.env.DB.prepare(
    `SELECT id FROM users WHERE email = ? LIMIT 1`,
  ).bind(email).first<{ id: string }>();

  const targetUserRole = roleRow.slug === 'super_admin' ? 'superadmin' : 'admin';

  if (!user) {
    const newId = generateId('usr_');
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, full_name, role, admin_role_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, datetime('now'))`,
    ).bind(newId, email, displayName, targetUserRole, roleRow.id).run();
    user = { id: newId };
  } else {
    await c.env.DB.prepare(
      `UPDATE users SET role = ?, admin_role_id = ?, full_name = COALESCE(?, full_name), updated_at = datetime('now') WHERE id = ?`,
    ).bind(targetUserRole, roleRow.id, displayName, user.id).run();
  }

  await c.env.DB.prepare(
    `INSERT INTO admin_staff_grants (user_id, role_id, granted_by, is_active, created_at, updated_at)
     VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET role_id = excluded.role_id, granted_by = excluded.granted_by, is_active = 1, updated_at = datetime('now')`,
  ).bind(user.id, roleRow.id, actor).run();

  await auditAdminAction(c, 'INVITE_ADMIN_STAFF', 'user', user.id, { email, roleId: roleRow.id, roleSlug: roleRow.slug });
  await invalidateStorefrontCache(c.env);

  return c.json({ success: true, data: { userId: user.id, roleId: roleRow.id } }, 201);
});

// PATCH /staff/:userId/role — change role & force token refresh
security.patch('/staff/:userId/role', requirePermission('security.manage'), async (c) => {
  const { userId } = c.req.param();
  if (userId === c.get('userId')) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'You cannot alter your own administrator role.', status: 403 } },
      403,
    );
  }

  const body = await c.req.json<{ role_id?: string; roleId?: string }>();
  const roleRef = (body.role_id ?? body.roleId ?? '').trim();
  if (!roleRef) {
    return c.json({ success: false, error: { message: 'roleId is required' } }, 400);
  }

  const targetUser = await c.env.DB
    .prepare(`SELECT id, email, role, admin_role_id FROM users WHERE id = ?1 LIMIT 1`)
    .bind(userId)
    .first<{ id: string; email: string; role: string; admin_role_id: string | null }>();

  if (!targetUser) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Staff user not found.', status: 404 } }, 404);
  }

  const allowlist = parseAdminAllowlist(c.env);
  if (allowlist.includes(targetUser.email.toLowerCase())) {
    return c.json(
      {
        success: false,
        error: {
          code: 'IMMUTABLE_OWNER',
          message: 'Founding super-admin accounts managed via ADMIN_EMAILS cannot be demoted or reassigned.',
          status: 403,
        },
      },
      403,
    );
  }

  const roleRow = await c.env.DB.prepare(
    `SELECT id, slug FROM admin_roles WHERE id = ? OR slug = ? LIMIT 1`,
  ).bind(roleRef, roleRef).first<{ id: string; slug: string }>();
  if (!roleRow) {
    return c.json({ success: false, error: { message: `Unknown role: ${roleRef}` } }, 400);
  }

  const callerIsSuperAdmin = c.get('adminRoleSlug') === 'super_admin';
  const targetWasSuperAdmin = targetUser.role === 'superadmin' || targetUser.admin_role_id === 'role_super_admin';
  if ((roleRow.slug === 'super_admin' || targetWasSuperAdmin) && !callerIsSuperAdmin) {
    return c.json(
      {
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Only a Super Admin may assign or modify Super Admin access.',
          status: 403,
        },
      },
      403,
    );
  }

  const actor = c.get('userEmail') ?? c.get('userId') ?? 'super_admin';
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO admin_staff_grants (user_id, role_id, granted_by, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET role_id = excluded.role_id, granted_by = excluded.granted_by, is_active = 1, updated_at = datetime('now')`,
    ).bind(userId, roleRow.id, actor),
    c.env.DB.prepare(
      `UPDATE users SET admin_role_id = ?, role = ?, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`,
    ).bind(roleRow.id, roleRow.slug === 'super_admin' ? 'superadmin' : 'admin', userId),
  ]);

  await auditAdminAction(c, 'UPDATE_STAFF_ROLE', 'user', userId, { roleId: roleRow.id, roleSlug: roleRow.slug });
  await invalidateStorefrontCache(c.env);

  return c.json({ success: true });
});

// DELETE /staff/:userId — deactivate grant, demote role, revoke refresh tokens & invalidate JWTs
security.delete('/staff/:userId', requirePermission('security.manage'), async (c) => {
  const { userId } = c.req.param();
  if (userId === c.get('userId')) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'You cannot revoke your own administrator access.', status: 400 } },
      400,
    );
  }

  const targetUser = await c.env.DB
    .prepare(`SELECT id, email, role, admin_role_id FROM users WHERE id = ?1 LIMIT 1`)
    .bind(userId)
    .first<{ id: string; email: string; role: string; admin_role_id: string | null }>();

  if (targetUser) {
    const allowlist = parseAdminAllowlist(c.env);
    if (allowlist.includes(targetUser.email.toLowerCase())) {
      return c.json(
        {
          success: false,
          error: {
            code: 'IMMUTABLE_OWNER',
            message: 'Founding super-admin accounts managed via ADMIN_EMAILS cannot be revoked here.',
            status: 403,
          },
        },
        403,
      );
    }
    const targetIsSuperAdmin = targetUser.role === 'superadmin' || targetUser.admin_role_id === 'role_super_admin';
    if (targetIsSuperAdmin && c.get('adminRoleSlug') !== 'super_admin') {
      return c.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Only a Super Admin may revoke another Super Admin.',
            status: 403,
          },
        },
        403,
      );
    }
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE admin_staff_grants SET is_active = 0, updated_at = datetime('now') WHERE user_id = ?`,
    ).bind(userId),
    c.env.DB.prepare(
      `UPDATE users SET role = 'customer', admin_role_id = NULL, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`,
    ).bind(userId),
    c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?`).bind(userId),
  ]);
  await auditAdminAction(c, 'REVOKE_ADMIN_STAFF', 'user', userId);
  await invalidateStorefrontCache(c.env);
  return c.json({ success: true });
});

// ─── MFA (uses admin_mfa_secrets table from migration 0006) ──────────────────

// GET /mfa/status — current user's MFA status
security.get('/mfa/status', async (c) => {
  const userId = c.get('userId');
  const row = await c.env.DB.prepare(
    `SELECT u.mfa_enabled, m.verified_at
     FROM users u
     LEFT JOIN admin_mfa_secrets m ON m.user_id = u.id
     WHERE u.id = ? LIMIT 1`,
  ).bind(userId).first<{ mfa_enabled: number; verified_at: string | null }>();
  const enabled = row?.mfa_enabled === 1;
  return c.json({
    success: true,
    data: { enabled, mfaEnabled: enabled, verified: Boolean(row?.verified_at) },
  });
});

// POST /mfa/setup — creates encrypted unverified TOTP secret in admin_mfa_secrets
security.post('/mfa/setup', async (c) => {
  const userId = c.get('userId');
  const userEmail = c.get('userEmail');

  // Prevent overwriting an already-active TOTP secret without first disabling MFA via current TOTP verification
  const existingUser = await c.env.DB
    .prepare(`SELECT mfa_enabled FROM users WHERE id = ?1 LIMIT 1`)
    .bind(userId)
    .first<{ mfa_enabled: number }>();

  if (existingUser?.mfa_enabled === 1) {
    return c.json(
      {
        success: false,
        error: {
          code: 'MFA_ALREADY_ENABLED',
          message: 'MFA is already active. Disable existing MFA with your authenticator code before re-enrolling.',
          status: 409,
        },
      },
      409,
    );
  }

  const secret = generateBase32Secret();
  const uri = buildTotpUri(secret, userEmail);
  const encrypted = await encryptMfaSecret(secret, c.env.JWT_SECRET);

  await c.env.DB.prepare(
    `INSERT INTO admin_mfa_secrets (user_id, totp_secret_enc, backup_hashes_json, verified_at, created_at, updated_at)
     VALUES (?, ?, '[]', NULL, datetime('now'), datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET totp_secret_enc = excluded.totp_secret_enc, verified_at = NULL, updated_at = datetime('now')`,
  ).bind(userId, encrypted).run();

  return c.json({ success: true, data: { secret, uri, qrDataUrl: '' } });
});

// POST /mfa/enable — verify TOTP code and mark admin_mfa_secrets verified + revoke pre-MFA sessions + generate backup codes
security.post('/mfa/enable', async (c) => {
  const userId = c.get('userId');
  const ip = getClientIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `mfa_enable:${userId}:${ip}`, 8, 900);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many MFA verification attempts. Try again later.'), 429);
  }

  const { code } = await c.req.json<{ code: string }>();
  if (!code) {
    return c.json({ success: false, error: { message: 'code is required' } }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT totp_secret_enc, last_totp_step FROM admin_mfa_secrets WHERE user_id = ? LIMIT 1`,
  ).bind(userId).first<{ totp_secret_enc: string; last_totp_step: number | null }>();

  if (!row?.totp_secret_enc) {
    return c.json(
      { success: false, error: { message: 'No MFA setup in progress. Call /mfa/setup first.' } },
      400,
    );
  }

  const secret = await decryptMfaSecret(row.totp_secret_enc, c.env.JWT_SECRET, c.env.JWT_SECRET_PREV);
  const check = await verifyTotpCodeWithStep(secret, code, Date.now(), 1, row.last_totp_step ?? null);
  if (!check.valid || check.matchedStep === null) {
    return c.json({ success: false, error: { message: 'Invalid TOTP code' } }, 400);
  }

  const { codes, hashes } = await generateBackupCodes(c.env.JWT_SECRET);

  const rawCookie = getRefreshTokenFromCookie(c);
  let currentRefreshHash: string | null = null;
  if (rawCookie) {
    const primaryHash = await hashOtp(rawCookie, c.env.JWT_SECRET);
    const hit = await c.env.DB
      .prepare(`SELECT token_hash FROM refresh_tokens WHERE token_hash = ?1 AND user_id = ?2 LIMIT 1`)
      .bind(primaryHash, userId)
      .first<{ token_hash: string }>();
    if (hit) {
      currentRefreshHash = hit.token_hash;
    } else if (c.env.JWT_SECRET_PREV) {
      const prevHash = await hashOtp(rawCookie, c.env.JWT_SECRET_PREV);
      const prevHit = await c.env.DB
        .prepare(`SELECT token_hash FROM refresh_tokens WHERE token_hash = ?1 AND user_id = ?2 LIMIT 1`)
        .bind(prevHash, userId)
        .first<{ token_hash: string }>();
      if (prevHit) currentRefreshHash = prevHit.token_hash;
    }
  }

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE admin_mfa_secrets SET backup_hashes_json = ?, last_totp_step = ?, verified_at = datetime('now'), updated_at = datetime('now') WHERE user_id = ?`,
    ).bind(JSON.stringify(hashes), check.matchedStep, userId),
    c.env.DB.prepare(
      `UPDATE users SET mfa_enabled = 1, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`,
    ).bind(userId),
  ];

  if (currentRefreshHash) {
    stmts.push(
      c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?1 AND token_hash != ?2`).bind(userId, currentRefreshHash),
      c.env.DB.prepare(`UPDATE refresh_tokens SET mfa_verified = 1 WHERE token_hash = ?1 AND user_id = ?2`).bind(currentRefreshHash, userId),
    );
  } else {
    stmts.push(c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?1`).bind(userId));
  }

  await c.env.DB.batch(stmts);

  const freshUser = await c.env.DB
    .prepare(`SELECT id, email, role, token_version FROM users WHERE id = ?1 LIMIT 1`)
    .bind(userId)
    .first<{ id: string; email: string; role: string; token_version: number }>();

  const freshAccessToken = freshUser
    ? await signAccessToken(
        {
          sub: freshUser.id,
          email: freshUser.email,
          role: freshUser.role,
          ver: freshUser.token_version,
          mfa: true,
          adminRole: c.get('adminRoleSlug'),
        },
        c.env.JWT_SECRET,
      )
    : undefined;

  await auditAdminAction(c, 'MFA_ENABLED', 'user', userId);
  return c.json({ success: true, data: { backupCodes: codes, ...(freshAccessToken ? { accessToken: freshAccessToken } : {}) } });
});

// POST /mfa/disable — disable MFA (requires TOTP verification & checks global MFA policy)
security.post('/mfa/disable', async (c) => {
  const userId = c.get('userId');
  const ip = getClientIp(c);
  const rl = await checkD1RateLimit(c.env.DB, `mfa_disable:${userId}:${ip}`, 8, 900);
  if (!rl.allowed) {
    return c.json(createRateLimitResponse('Too many MFA verification attempts. Try again later.'), 429);
  }

  try {
    const settingsRow = await c.env.DB
      .prepare(`SELECT settings_json FROM store_settings WHERE id = 'default' LIMIT 1`)
      .first<{ settings_json: string }>();
    if (settingsRow?.settings_json) {
      const parsed = JSON.parse(settingsRow.settings_json) as { requireMfaForStaff?: boolean };
      if (parsed.requireMfaForStaff === true) {
        return c.json(
          {
            success: false,
            error: {
              code: 'MFA_POLICY_REQUIRED',
              message: 'Store security policy requires active MFA on all staff accounts. Disable policy in Settings first.',
              status: 403,
            },
          },
          403,
        );
      }
    }
  } catch {
    // Non-fatal fallback
  }

  const { code } = await c.req.json<{ code: string }>();
  if (!code) {
    return c.json({ success: false, error: { message: 'code is required' } }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT totp_secret_enc, last_totp_step FROM admin_mfa_secrets WHERE user_id = ? LIMIT 1`,
  ).bind(userId).first<{ totp_secret_enc: string; last_totp_step: number | null }>();

  if (!row?.totp_secret_enc) {
    return c.json({ success: false, error: { message: 'MFA is not enabled' } }, 400);
  }

  const secret = await decryptMfaSecret(row.totp_secret_enc, c.env.JWT_SECRET, c.env.JWT_SECRET_PREV);
  const check = await verifyTotpCodeWithStep(secret, code, Date.now(), 1, row.last_totp_step ?? null);
  if (!check.valid) {
    return c.json({ success: false, error: { message: 'Invalid or already used TOTP code' } }, 400);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM admin_mfa_secrets WHERE user_id = ?`).bind(userId),
    c.env.DB.prepare(`UPDATE refresh_tokens SET mfa_verified = 0 WHERE user_id = ?`).bind(userId),
    c.env.DB.prepare(`UPDATE users SET mfa_enabled = 0, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`).bind(userId),
  ]);

  const freshUser = await c.env.DB
    .prepare(`SELECT id, email, role, token_version FROM users WHERE id = ?1 LIMIT 1`)
    .bind(userId)
    .first<{ id: string; email: string; role: string; token_version: number }>();

  const freshAccessToken = freshUser
    ? await signAccessToken(
        {
          sub: freshUser.id,
          email: freshUser.email,
          role: freshUser.role,
          ver: freshUser.token_version,
          mfa: true,
          adminRole: c.get('adminRoleSlug'),
        },
        c.env.JWT_SECRET,
      )
    : undefined;

  await auditAdminAction(c, 'MFA_DISABLED', 'user', userId);
  return c.json({ success: true, ...(freshAccessToken ? { data: { accessToken: freshAccessToken } } : {}) });
});

// ─── Sessions (uses refresh_tokens.token_hash) ───────────────────────────────

// GET /sessions — list current user's active refresh_tokens
security.get('/sessions', async (c) => {
  const userId = c.get('userId');
  const rows = await c.env.DB.prepare(
    `SELECT token_hash AS jti, created_at, expires_at, mfa_verified
     FROM refresh_tokens
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > datetime('now')
     ORDER BY created_at DESC`,
  ).bind(userId).all();
  return c.json({ success: true, data: rows.results });
});

// DELETE /sessions/:jti — revoke specific session by token_hash
security.delete('/sessions/:jti', async (c) => {
  const userId = c.get('userId');
  const { jti } = c.req.param();
  await c.env.DB.prepare(
    `DELETE FROM refresh_tokens WHERE token_hash = ? AND user_id = ?`,
  ).bind(jti, userId).run();
  return c.json({ success: true });
});

// DELETE /sessions — revoke all sessions and bump token_version for current user
security.delete('/sessions', async (c) => {
  const userId = c.get('userId');
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM refresh_tokens WHERE user_id = ?`).bind(userId),
    c.env.DB.prepare(`UPDATE users SET token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`).bind(userId),
  ]);
  await auditAdminAction(c, 'REVOKE_ALL_SESSIONS', 'user', userId);
  return c.json({ success: true });
});

// ─── Audit Logs ──────────────────────────────────────────────────────────────

// GET /audit-logs — query admin_logs table joined with users
security.get('/audit-logs', requirePermission('logs.read'), async (c) => {
  const {
    admin_id,
    action,
    entity_type,
    limit = '50',
    page = '1',
    offset,
  } = c.req.query();

  const lim = Math.min(100, Math.max(1, Number(limit) || 50));
  const off = offset !== undefined ? Number(offset) || 0 : (Math.max(1, Number(page) || 1) - 1) * lim;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (admin_id) { conditions.push('l.admin_id = ?'); params.push(admin_id); }
  if (action) { conditions.push('l.action = ?'); params.push(action); }
  if (entity_type) { conditions.push('l.entity_type = ?'); params.push(entity_type); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT l.*, u.email AS admin_email
               FROM admin_logs l
               LEFT JOIN users u ON u.id = l.admin_id
               ${where}
               ORDER BY l.created_at DESC
               LIMIT ? OFFSET ?`;
  params.push(lim, off);

  const rows = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json({ success: true, data: rows.results });
});

export default security;
