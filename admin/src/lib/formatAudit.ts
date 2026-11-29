/**
 * Shared plain-English formatters for Commerce OS order statuses, admin audit actions,
 * and human-friendly relative timestamps.
 */

export type AuditCategory = 'orders' | 'catalog' | 'storefront' | 'system' | 'security';

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'Ready to Ship',
  confirmed_needs_allocation: 'Needs Stock Allocation',
  processing: 'Packing in Progress',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  partially_refunded: 'Partially Refunded',
  pending: 'Awaiting Payment',
  awaiting_capture: 'Awaiting Payment',
  paid: 'Paid',
  failed: 'Failed',
  ndr_pending: 'Delivery Retry (NDR)',
  return_requested: 'Return Requested',
  returned: 'Returned',
  requested: 'Requested',
  approved: 'Approved',
  rejected: 'Rejected',
  completed: 'Completed',
  pickup_scheduled: 'Pickup Scheduled',
  received: 'Received',
  inspected: 'Inspected',
  open: 'Open',
  under_review: 'Under Review',
  won: 'Won',
  lost: 'Lost',
  closed: 'Closed',
  new: 'New Message',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  active: 'Active',
  draft: 'Draft',
  published: 'Published',
};

export function humanizeStatus(status: unknown): string {
  if (!status) return '—';
  const raw = String(status).trim();
  const key = raw.toLowerCase();
  if (STATUS_LABELS[key]) return STATUS_LABELS[key];
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseMeta(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, any>;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function describeAdminAction(log: Record<string, unknown>): {
  title: string;
  badge: string;
  category: AuditCategory;
} {
  const action = String(log.action ?? '').toUpperCase();
  const entityType = String(log.entity_type ?? '').toLowerCase();
  const entityId = log.entity_id ? String(log.entity_id) : '';
  const shortId = entityId ? `#${entityId.slice(-8)}` : '';
  const meta = parseMeta(log.metadata);

  switch (action) {
    case 'FULFILL_SHIPROCKET':
    case 'AUTO_SHIP_SHIPROCKET':
      return {
        title: `Booked Shiprocket${meta.courierName ? ` via ${meta.courierName}` : ''}${meta.awbCode ? ` (AWB: ${meta.awbCode})` : ''}`,
        badge: 'Shipped',
        category: 'orders',
      };
    case 'UPDATE_ORDER_STATUS': {
      const next = meta.to || meta.status;
      if (String(next).toLowerCase() === 'processing') {
        return { title: `Marked order ${shortId} as Packing in Progress`, badge: 'Packing', category: 'orders' };
      }
      return {
        title: `Changed order ${shortId} status${next ? ` to ${humanizeStatus(next)}` : ''}`,
        badge: 'Order Status',
        category: 'orders',
      };
    }
    case 'UPDATE_ORDER_TRACKING':
      return {
        title: `Dispatched order ${shortId}${meta.courierPartner ? ` via ${meta.courierPartner}` : ''}${meta.trackingNumber ? ` (${meta.trackingNumber})` : ''}`,
        badge: 'Dispatched',
        category: 'orders',
      };
    case 'MARK_DELIVERED':
      return { title: `Marked order ${shortId} as Delivered`, badge: 'Delivered', category: 'orders' };
    case 'CANCEL_SHIPMENT':
      return { title: `Cancelled Shiprocket shipment for order ${shortId}`, badge: 'Shipment Cancelled', category: 'orders' };
    case 'MARK_ORDER_PAID':
    case 'STATUS_OVERRIDE':
      return {
        title: `Updated payment status on order ${shortId}${meta.referenceNumber ? ` (Ref: ${meta.referenceNumber})` : ''}`,
        badge: 'Payment Verified',
        category: 'orders',
      };
    case 'REFUND_ORDER':
      return { title: `Issued customer refund for order ${shortId}`, badge: 'Refunded', category: 'orders' };
    case 'REVIEW_RETURN':
      return {
        title: `Updated return request ${shortId}${meta.status ? ` to ${humanizeStatus(meta.status)}` : ''}`,
        badge: 'Return Reviewed',
        category: 'orders',
      };
    case 'RESOLVE_DISPUTE':
      return {
        title: `Resolved payment dispute ${shortId}${meta.status ? ` (${humanizeStatus(meta.status)})` : ''}`,
        badge: 'Dispute',
        category: 'orders',
      };
    case 'ADJUST_STOCK':
      return {
        title: `Adjusted inventory stock${meta.stock !== undefined ? ` to ${meta.stock} units` : ''}${meta.reason ? ` (${meta.reason})` : ''}`,
        badge: 'Stock Updated',
        category: 'catalog',
      };
    case 'BULK_ADJUST_STOCK':
      return { title: 'Applied bulk inventory stock update', badge: 'Bulk Stock', category: 'catalog' };
    case 'CREATE_PRODUCT':
      return {
        title: `Created product${meta.title ? ` "${meta.title}"` : ` ${shortId}`}`,
        badge: 'New Product',
        category: 'catalog',
      };
    case 'UPDATE_PRODUCT':
      return {
        title: `Updated product${meta.title ? ` "${meta.title}"` : ` ${shortId}`}`,
        badge: 'Product Saved',
        category: 'catalog',
      };
    case 'DELETE_PRODUCT':
      return { title: `Removed product ${shortId}`, badge: 'Product Deleted', category: 'catalog' };
    case 'MODERATE_REVIEW':
      return {
        title: `Moderated customer review ${shortId}${meta.status ? ` -> ${humanizeStatus(meta.status)}` : ''}`,
        badge: 'Review',
        category: 'catalog',
      };
    case 'REPLY_INQUIRY':
      return { title: `Sent concierge reply to inquiry ${shortId}`, badge: 'Concierge Reply', category: 'storefront' };
    case 'UPDATE_BRAND_DRAFT':
      return { title: 'Saved Brand Identity draft changes', badge: 'Brand Draft', category: 'storefront' };
    case 'PUBLISH_BRAND':
      return { title: 'Published Brand Identity live to storefront', badge: 'Brand Published', category: 'storefront' };
    case 'PUBLISH_CMS_PAGE':
      return { title: `Published storefront page ${shortId}`, badge: 'Page Published', category: 'storefront' };
    case 'PUBLISH_NAVIGATION':
      return { title: `Published menu navigation ${shortId}`, badge: 'Menu Published', category: 'storefront' };
    case 'FLUSH_CACHE':
      return { title: 'Refreshed live storefront & catalogue cache', badge: 'Cache Refreshed', category: 'system' };
    case 'REAP_EXPIRED_HOLDS':
      return {
        title: `Released unpaid cart stock holds${meta.releasedItems ? ` (${meta.releasedItems} items)` : ''}`,
        badge: 'Stock Released',
        category: 'system',
      };
    case 'UPDATE_SHIPPING_SETTINGS':
      return {
        title:
          meta.autoBookShiprocketOnPayment !== undefined
            ? `Switched Shiprocket to ${meta.autoBookShiprocketOnPayment ? 'Automated Dispatch' : 'Manual Dispatch'} mode`
            : 'Updated parcel & Shiprocket dispatch defaults',
        badge: 'Shipping Config',
        category: 'system',
      };
    case 'UPDATE_SETTINGS':
      return { title: 'Updated global store configuration', badge: 'Store Settings', category: 'system' };
    default: {
      let category: AuditCategory = 'system';
      if (entityType.includes('order') || entityType.includes('return') || entityType.includes('dispute')) category = 'orders';
      else if (entityType.includes('product') || entityType.includes('variant') || entityType.includes('category')) category = 'catalog';
      else if (entityType.includes('brand') || entityType.includes('cms') || entityType.includes('nav') || entityType.includes('inquiry')) category = 'storefront';
      else if (action.includes('STAFF') || action.includes('MFA') || action.includes('SESSION') || action.includes('LOGIN')) category = 'security';
      return {
        title: `${humanizeStatus(action)}${entityType ? ` on ${humanizeStatus(entityType)}` : ''}${shortId ? ` ${shortId}` : ''}`,
        badge: humanizeStatus(action),
        category,
      };
    }
  }
}

export function fmtRelativeTime(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  const ms = d.getTime();
  if (Number.isNaN(ms)) return String(val);
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)}d ago`;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function fmtFullIst(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString('en-IN');
}
