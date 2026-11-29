import { Hono } from 'hono';
import type { Env } from '../../types/bindings.js';
import { hasAdminPermission, requirePermission } from '../../middleware/adminAuth.js';
import { formatPaiseToDisplay } from '../../services/money.js';
import { getShippingAutomationConfig } from '../../services/orderFulfillment.js';
import { safeJsonParse } from '../../services/storefrontCache.js';

const adminOperations = new Hono<{ Bindings: Env }>();

async function safeAll<T = Record<string, unknown>>(
  db: D1Database,
  sql: string,
  ...bindings: unknown[]
): Promise<T[]> {
  try {
    const stmt = bindings.length > 0 ? db.prepare(sql).bind(...bindings) : db.prepare(sql);
    const res = await stmt.all<T>();
    return res.results ?? [];
  } catch {
    return [];
  }
}

async function safeCount(
  db: D1Database,
  sql: string,
  ...bindings: unknown[]
): Promise<number> {
  try {
    const stmt = bindings.length > 0 ? db.prepare(sql).bind(...bindings) : db.prepare(sql);
    const row = await stmt.first<{ cnt: number }>();
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

/**
 * GET /api/admin/operations/hub
 * Unified RBAC-filtered operational queue + recent admin audit activity.
 * Powers the landing Command Hub and dedicated Operations Center so admins can see and manage
 * every pending workflow directly without clicking notifications or hunting across sidebar pages.
 */
adminOperations.get('/hub', requirePermission('dashboard.read'), async (c) => {
  const db = c.env.DB;
  const perms = c.get('adminPermissions') ?? [];

  const canOrders = hasAdminPermission(perms, 'orders.read') || hasAdminPermission(perms, 'orders.fulfill');
  const canReturns = hasAdminPermission(perms, 'returns.manage') || hasAdminPermission(perms, 'orders.read');
  const canDisputes = hasAdminPermission(perms, 'disputes.manage') || hasAdminPermission(perms, 'orders.read');
  const canInquiries = hasAdminPermission(perms, 'inquiries.manage');
  const canReviews = hasAdminPermission(perms, 'reviews.moderate');
  const canInventory = hasAdminPermission(perms, 'inventory.read');
  const canLogs = hasAdminPermission(perms, 'logs.read');
  const canSystem = hasAdminPermission(perms, 'health.read') || hasAdminPermission(perms, 'settings.write');
  const canCms = hasAdminPermission(perms, 'cms.read');

  const nowEpoch = Math.floor(Date.now() / 1000);

  const [
    readyToShipOrders,
    readyToShipCount,
    pendingOrders,
    pendingOrderCount,
    pendingReturns,
    pendingReturnsCount,
    openDisputes,
    openDisputesCount,
    openInquiries,
    openInquiriesCount,
    pendingReviews,
    pendingReviewsCount,
    lowStockItems,
    lowStockCount,
    outOfStockCount,
    restockWaitlist,
    recentAdminLogs,
    recentOrderEvents,
    recentWebhooks,
    failedWebhooksCount,
    failedEmails,
    failedEmailsCount,
    expiredHoldsCount,
    cmsPagesRows,
    brandDraftRow,
    navMenusRows,
    shippingDefaults,
  ] = await Promise.all([
    canOrders
      ? safeAll(
          db,
          `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_paise, o.payment_method,
                  o.shipping_name, o.shipping_city, o.shipping_pincode, o.courier_partner,
                  o.tracking_number, o.shiprocket_awb, o.shiprocket_order_id, o.created_at, u.email AS customer_email
           FROM orders o
           LEFT JOIN users u ON u.id = o.user_id
           WHERE o.payment_status IN ('paid', 'partially_refunded')
             AND o.status IN ('confirmed', 'confirmed_needs_allocation', 'processing')
           ORDER BY o.created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canOrders
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt FROM orders
           WHERE payment_status IN ('paid', 'partially_refunded')
             AND status IN ('confirmed', 'confirmed_needs_allocation', 'processing')`,
        )
      : Promise.resolve(0),
    canOrders
      ? safeAll(
          db,
          `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_paise, o.payment_method,
                  o.shipping_name, o.shipping_city, o.cf_order_id, o.created_at, u.email AS customer_email
           FROM orders o
           LEFT JOIN users u ON u.id = o.user_id
           WHERE o.status IN ('pending', 'awaiting_capture', 'ndr_pending')
           ORDER BY o.created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canOrders
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt FROM orders WHERE status IN ('pending', 'awaiting_capture', 'ndr_pending')`,
        )
      : Promise.resolve(0),
    canReturns
      ? safeAll(
          db,
          `SELECT rr.*, o.order_number, o.shipping_name, o.total_paise, u.email AS customer_email
           FROM return_requests rr
           INNER JOIN orders o ON o.id = rr.order_id
           LEFT JOIN users u ON u.id = o.user_id
           WHERE rr.status IN ('requested', 'approved', 'pickup_scheduled', 'received', 'inspected')
           ORDER BY rr.created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canReturns
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt FROM return_requests
           WHERE status IN ('requested', 'approved', 'pickup_scheduled', 'received', 'inspected')`,
        )
      : Promise.resolve(0),
    canDisputes
      ? safeAll(
          db,
          `SELECT pd.*, o.order_number, o.shipping_name, o.total_paise, u.email AS customer_email
           FROM payment_disputes pd
           INNER JOIN orders o ON o.id = pd.order_id
           LEFT JOIN users u ON u.id = o.user_id
           WHERE pd.status IN ('open', 'under_review')
           ORDER BY pd.created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canDisputes
      ? safeCount(db, `SELECT COUNT(*) AS cnt FROM payment_disputes WHERE status IN ('open', 'under_review')`)
      : Promise.resolve(0),
    canInquiries
      ? safeAll(
          db,
          `SELECT id, name, email, phone, subject, message, status, internal_notes, created_at, updated_at
           FROM contact_inquiries
           WHERE status IN ('new', 'in_progress')
           ORDER BY created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canInquiries
      ? safeCount(db, `SELECT COUNT(*) AS cnt FROM contact_inquiries WHERE status IN ('new', 'in_progress')`)
      : Promise.resolve(0),
    canReviews
      ? safeAll(
          db,
          `SELECT pr.id, pr.product_id, pr.author_name, pr.author_email, pr.rating, pr.title, pr.body,
                  pr.verified_purchase, pr.status, pr.is_featured, pr.admin_reply, pr.created_at,
                  p.title AS product_name, p.slug AS product_slug
           FROM product_reviews pr
           INNER JOIN products p ON p.id = pr.product_id
           WHERE pr.status = 'pending'
           ORDER BY pr.created_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canReviews
      ? safeCount(db, `SELECT COUNT(*) AS cnt FROM product_reviews WHERE status = 'pending'`)
      : Promise.resolve(0),
    canInventory
      ? safeAll(
          db,
          `SELECT pv.id AS variant_id, pv.product_id, pv.sku, pv.size, pv.color_name, pv.stock, pv.reserved_stock,
                  (pv.stock - pv.reserved_stock) AS net_available,
                  p.title AS product_name, p.slug AS product_slug
           FROM product_variants pv
           INNER JOIN products p ON p.id = pv.product_id
           WHERE pv.is_active = 1 AND p.is_active = 1 AND (pv.stock - pv.reserved_stock) <= 5
           ORDER BY (pv.stock - pv.reserved_stock) ASC, pv.sku ASC
           LIMIT 25`,
        )
      : Promise.resolve([]),
    canInventory
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt
           FROM product_variants pv
           INNER JOIN products p ON p.id = pv.product_id
           WHERE pv.is_active = 1 AND p.is_active = 1 AND (pv.stock - pv.reserved_stock) <= 5`,
        )
      : Promise.resolve(0),
    canInventory
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt
           FROM product_variants pv
           INNER JOIN products p ON p.id = pv.product_id
           WHERE pv.is_active = 1 AND p.is_active = 1 AND (pv.stock - pv.reserved_stock) <= 0`,
        )
      : Promise.resolve(0),
    canInventory
      ? safeAll(
          db,
          `SELECT rs.variant_id, COUNT(*) AS subscriber_count, pv.sku, pv.size, pv.color_name,
                  pv.stock, pv.reserved_stock, p.title AS product_title, p.slug AS product_slug
           FROM restock_subscriptions rs
           INNER JOIN product_variants pv ON pv.id = rs.variant_id
           INNER JOIN products p ON p.id = pv.product_id
           WHERE rs.status = 'active'
           GROUP BY rs.variant_id
           ORDER BY subscriber_count DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
    canLogs
      ? safeAll(
          db,
          `SELECT l.id, l.admin_id, l.action, l.entity_type, l.entity_id, l.metadata, l.ip_address, l.created_at,
                  u.email AS admin_email, u.full_name AS admin_name
           FROM admin_logs l
           LEFT JOIN users u ON u.id = l.admin_id
           ORDER BY l.created_at DESC
           LIMIT 30`,
        )
      : Promise.resolve([]),
    canLogs || canOrders
      ? safeAll(
          db,
          `SELECT l.id, l.order_id, l.action, l.detail, l.performed_by, l.created_at, o.order_number
           FROM order_audit_logs l
           LEFT JOIN orders o ON o.id = l.order_id
           ORDER BY l.created_at DESC
           LIMIT 25`,
        )
      : Promise.resolve([]),
    canLogs || canSystem
      ? safeAll(
          db,
          `SELECT id, gateway, event_id, event_type, order_id, status, error_message, received_at, processed_at
           FROM webhook_events
           ORDER BY received_at DESC
           LIMIT 20`,
        )
      : Promise.resolve([]),
    canLogs || canSystem
      ? safeCount(db, `SELECT COUNT(*) AS cnt FROM webhook_events WHERE status = 'failed'`)
      : Promise.resolve(0),
    canLogs || canSystem
      ? safeAll(
          db,
          `SELECT id, recipient, email_type, status, attempts, last_error, created_at
           FROM email_outbox
           WHERE status = 'failed'
           ORDER BY created_at DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
    canLogs || canSystem
      ? safeCount(db, `SELECT COUNT(*) AS cnt FROM email_outbox WHERE status = 'failed'`)
      : Promise.resolve(0),
    canSystem || canOrders
      ? safeCount(
          db,
          `SELECT COUNT(*) AS cnt FROM orders
           WHERE status = 'pending' AND payment_status = 'pending' AND stock_released = 0 AND expires_epoch > 0 AND expires_epoch < ?1`,
          nowEpoch,
        )
      : Promise.resolve(0),
    canCms
      ? safeAll(
          db,
          `SELECT id, title, slug, route_path, status, updated_at
           FROM cms_pages
           WHERE status = 'draft'
           ORDER BY updated_at DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
    canCms
      ? db
          .prepare(`SELECT draft_version, published_version, updated_at FROM brand_settings WHERE id = 'default' LIMIT 1`)
          .first<{ draft_version: number; published_version: number; updated_at: string }>()
          .catch(() => null)
      : Promise.resolve(null),
    canCms
      ? safeAll<{ id: string; menu_key: string; title: string; draft_items_json: string; published_items_json: string }>(
          db,
          `SELECT id, menu_key, title, draft_items_json, published_items_json FROM navigation_menus`,
        )
      : Promise.resolve([]),
    getShippingAutomationConfig(db),
  ]);

  const unpublishedDrafts: Array<{ kind: string; title: string; href: string; detail: string }> = [];
  if (brandDraftRow && Number(brandDraftRow.draft_version) > Number(brandDraftRow.published_version)) {
    unpublishedDrafts.push({
      kind: 'brand',
      title: 'Brand Identity Draft Changes',
      href: '/brand',
      detail: `v${brandDraftRow.draft_version} saved · published v${brandDraftRow.published_version}`,
    });
  }
  for (const m of navMenusRows) {
    if (String(m.draft_items_json) !== String(m.published_items_json)) {
      unpublishedDrafts.push({
        kind: 'navigation',
        title: `Navigation: ${m.title || m.menu_key}`,
        href: '/navigation',
        detail: 'Unpublished menu changes',
      });
    }
  }
  for (const p of cmsPagesRows) {
    unpublishedDrafts.push({
      kind: 'cms_page',
      title: `Page: ${String(p.title)}`,
      href: `/studio/${String(p.id)}`,
      detail: `Draft at ${String(p.route_path)}`,
    });
  }

  const totalActionItems =
    readyToShipCount +
    pendingOrderCount +
    pendingReturnsCount +
    openDisputesCount +
    openInquiriesCount +
    pendingReviewsCount +
    lowStockCount +
    failedWebhooksCount +
    failedEmailsCount;

  return c.json({
    success: true,
    data: {
      generatedAt: new Date().toISOString(),
      permissions: {
        orders: canOrders,
        returns: canReturns,
        disputes: canDisputes,
        inquiries: canInquiries,
        reviews: canReviews,
        inventory: canInventory,
        logs: canLogs,
        system: canSystem,
        cms: canCms,
      },
      counts: {
        readyToShip: readyToShipCount,
        pendingOrders: pendingOrderCount,
        pendingReturns: pendingReturnsCount,
        openDisputes: openDisputesCount,
        openInquiries: openInquiriesCount,
        pendingReviews: pendingReviewsCount,
        lowStock: lowStockCount,
        outOfStock: outOfStockCount,
        restockWaitlist: restockWaitlist.length,
        failedWebhooks: failedWebhooksCount,
        failedEmails: failedEmailsCount,
        expiredHolds: expiredHoldsCount,
        unpublishedDrafts: unpublishedDrafts.length,
        totalActionItems,
      },
      shippingDefaults,
      queues: {
        readyToShipOrders: readyToShipOrders.map((o) => ({
          ...o,
          totalFormatted: formatPaiseToDisplay(Number(o.total_paise ?? 0)),
        })),
        pendingOrders: pendingOrders.map((o) => ({
          ...o,
          totalFormatted: formatPaiseToDisplay(Number(o.total_paise ?? 0)),
        })),
        pendingReturns: pendingReturns.map((r) => ({
          ...r,
          items: safeJsonParse(String(r.items_json ?? '[]'), []),
        })),
        openDisputes,
        openInquiries,
        pendingReviews,
        lowStockItems,
        restockWaitlist,
        unpublishedDrafts,
      },
      activity: {
        adminLogs: recentAdminLogs,
        orderEvents: recentOrderEvents,
        webhooks: recentWebhooks,
        failedEmails,
      },
    },
  });
});

export default adminOperations;
