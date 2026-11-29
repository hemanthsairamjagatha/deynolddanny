import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  SearchBar,
  Select,
  Spinner,
  Tabs,
  Textarea,
  statusVariant,
} from '../../components/ui';
import {
  disputes as disputesApi,
  inquiries as inquiriesApi,
  inventory as inventoryApi,
  logs as logsApi,
  operations as opsApi,
  orders as ordersApi,
  returns as returnsApi,
  reviews as reviewsApi,
  system as systemApi,
} from '../../lib/api';

interface OpsCounts {
  readyToShip: number;
  pendingOrders: number;
  pendingReturns: number;
  openDisputes: number;
  openInquiries: number;
  pendingReviews: number;
  lowStock: number;
  outOfStock: number;
  restockWaitlist: number;
  failedWebhooks: number;
  failedEmails: number;
  expiredHolds: number;
  unpublishedDrafts: number;
  totalActionItems: number;
}

interface OpsPermissions {
  orders?: boolean;
  returns?: boolean;
  disputes?: boolean;
  inquiries?: boolean;
  reviews?: boolean;
  inventory?: boolean;
  logs?: boolean;
  system?: boolean;
  cms?: boolean;
}

function fmtInr(paise: unknown): string {
  const num = Number(paise ?? 0);
  return `₹${(num / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDateTime(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString('en-IN');
}

function summarizeMeta(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Object.entries(parsed)
        .slice(0, 4)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ');
    } catch {
      return raw.slice(0, 120);
    }
  }
  return JSON.stringify(raw).slice(0, 120);
}

function normalizeTab(raw: string | null): string {
  if (!raw) return 'queue';
  if (raw === 'returns' || raw === 'disputes') return 'aftercare';
  if (raw === 'inquiries' || raw === 'reviews') return 'clients';
  if (['queue', 'orders', 'aftercare', 'clients', 'inventory', 'logs'].includes(raw)) return raw;
  return 'queue';
}

export default function OperationsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = normalizeTab(searchParams.get('tab'));

  const [tab, setTabState] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [hub, setHub] = useState<Record<string, any> | null>(null);

  // Full Log Stream Explorer state
  const [logStream, setLogStream] = useState<'admin' | 'orders' | 'webhooks' | 'inventory'>('admin');
  const [streamItems, setStreamItems] = useState<Record<string, unknown>[]>([]);
  const [streamLoading, setStreamLoading] = useState(false);
  const [logSearch, setLogSearch] = useState('');

  // Inline Action Modals (no page switching required!)
  const [replyTarget, setReplyTarget] = useState<Record<string, any> | null>(null);
  const [replyText, setReplyText] = useState('');
  const [returnTarget, setReturnTarget] = useState<{ item: Record<string, any>; action: 'approve' | 'reject' | 'complete' } | null>(null);
  const [returnNote, setReturnNote] = useState('');
  const [returnRestock, setReturnRestock] = useState(true);
  const [disputeTarget, setDisputeTarget] = useState<Record<string, any> | null>(null);
  const [disputeForm, setDisputeForm] = useState({ outcome: 'won' as 'under_review' | 'won' | 'lost' | 'closed', resolution: '', refundRupees: '' });
  const [stockTarget, setStockTarget] = useState<Record<string, any> | null>(null);
  const [stockDelta, setStockDelta] = useState('10');
  const [stockReason, setStockReason] = useState('restock');

  const setTab = (next: string) => {
    setTabState(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  async function loadFallbackHub() {
    const canOrd = hasPermission('orders.read') || hasPermission('orders.fulfill');
    const canRet = hasPermission('returns.manage') || hasPermission('orders.read');
    const canDis = hasPermission('disputes.manage') || hasPermission('orders.read');
    const canInq = hasPermission('inquiries.manage');
    const canRev = hasPermission('reviews.moderate');
    const canInv = hasPermission('inventory.read');
    const canLog = hasPermission('logs.read');

    const [ordRes, retRes, disRes, inqRes, revRes, invRes, logRes] = await Promise.all([
      canOrd ? ordersApi.list({ limit: 30 }).catch(() => null) : Promise.resolve(null),
      canRet ? returnsApi.list('requested').catch(() => null) : Promise.resolve(null),
      canDis ? disputesApi.list('open').catch(() => null) : Promise.resolve(null),
      canInq ? inquiriesApi.list('new').catch(() => null) : Promise.resolve(null),
      canRev ? reviewsApi.list('pending').catch(() => null) : Promise.resolve(null),
      canInv ? inventoryApi.lowStock(5).catch(() => null) : Promise.resolve(null),
      canLog ? logsApi.list('admin', 25).catch(() => null) : Promise.resolve(null),
    ]);

    const extract = (res: { success?: boolean; data?: Record<string, any> } | null, ...keys: string[]): any[] => {
      if (!res?.success || !res.data) return [];
      if (Array.isArray(res.data)) return res.data;
      for (const k of keys) {
        if (Array.isArray((res.data as Record<string, unknown>)[k])) {
          return (res.data as Record<string, unknown>)[k] as any[];
        }
      }
      return [];
    };

    const allOrders = extract(ordRes as any, 'items', 'orders');
    const readyToShipOrders = allOrders.filter(
      (o) => ['paid', 'partially_refunded'].includes(String(o.payment_status ?? o.paymentStatus)) &&
             ['confirmed', 'confirmed_needs_allocation', 'processing'].includes(String(o.status)),
    );
    const pendingOrders = allOrders.filter((o) => ['pending', 'awaiting_capture', 'ndr_pending'].includes(String(o.status)));
    const pendingReturns = extract(retRes as any, 'items', 'returns');
    const openDisputes = extract(disRes as any, 'items', 'disputes');
    const openInquiries = extract(inqRes as any, 'items', 'inquiries');
    const pendingReviews = extract(revRes as any, 'items', 'reviews');
    const lowStockItems = extract(invRes as any, 'items', 'variants');
    const adminLogs = extract(logRes as any, 'items', 'logs');

    setHub({
      generatedAt: new Date().toISOString(),
      permissions: {
        orders: canOrd,
        returns: canRet,
        disputes: canDis,
        inquiries: canInq,
        reviews: canRev,
        inventory: canInv,
        logs: canLog,
        system: hasPermission('health.read') || hasPermission('settings.write'),
        cms: hasPermission('cms.read'),
      },
      counts: {
        readyToShip: readyToShipOrders.length,
        pendingOrders: pendingOrders.length,
        pendingReturns: pendingReturns.length,
        openDisputes: openDisputes.length,
        openInquiries: openInquiries.length,
        pendingReviews: pendingReviews.length,
        lowStock: lowStockItems.length,
        outOfStock: lowStockItems.filter((v) => Number(v.stock ?? 0) <= 0).length,
        restockWaitlist: 0,
        failedWebhooks: 0,
        failedEmails: 0,
        expiredHolds: 0,
        unpublishedDrafts: 0,
        totalActionItems:
          readyToShipOrders.length +
          pendingOrders.length +
          pendingReturns.length +
          openDisputes.length +
          openInquiries.length +
          pendingReviews.length +
          lowStockItems.length,
      },
      queues: {
        readyToShipOrders,
        pendingOrders,
        pendingReturns,
        openDisputes,
        openInquiries,
        pendingReviews,
        lowStockItems,
        restockWaitlist: [],
        unpublishedDrafts: [],
      },
      activity: {
        adminLogs,
        orderEvents: [],
        webhooks: [],
        failedEmails: [],
      },
    });
  }

  async function loadHub(silent = false) {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await opsApi.hub();
      if (res.success && res.data) {
        setHub(res.data);
      } else {
        await loadFallbackHub();
      }
    } catch {
      await loadFallbackHub();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function loadLogStream(type = logStream) {
    setStreamLoading(true);
    try {
      const res = await logsApi.list(type, 80);
      if (res.success && res.data) {
        setStreamItems(res.data.items ?? []);
      }
    } finally {
      setStreamLoading(false);
    }
  }

  useEffect(() => {
    loadHub();
  }, []);

  useEffect(() => {
    if (tab === 'logs') {
      loadLogStream(logStream);
    }
  }, [tab, logStream]);

  const counts = (hub?.counts ?? {}) as Partial<OpsCounts>;
  const perms: OpsPermissions = {
    orders: Boolean(hub?.permissions?.orders ?? (hasPermission('orders.read') || hasPermission('orders.fulfill'))),
    returns: Boolean(hub?.permissions?.returns ?? (hasPermission('returns.manage') || hasPermission('orders.read'))),
    disputes: Boolean(hub?.permissions?.disputes ?? (hasPermission('disputes.manage') || hasPermission('orders.read'))),
    inquiries: Boolean(hub?.permissions?.inquiries ?? hasPermission('inquiries.manage')),
    reviews: Boolean(hub?.permissions?.reviews ?? hasPermission('reviews.moderate')),
    inventory: Boolean(hub?.permissions?.inventory ?? hasPermission('inventory.read')),
    logs: Boolean(hub?.permissions?.logs ?? hasPermission('logs.read')),
    system: Boolean(hub?.permissions?.system ?? (hasPermission('health.read') || hasPermission('settings.write'))),
    cms: Boolean(hub?.permissions?.cms ?? hasPermission('cms.read')),
  };
  const queues = (hub?.queues ?? {}) as Record<string, any[]>;
  const activity = (hub?.activity ?? {}) as Record<string, any[]>;

  const readyToShipOrders = queues.readyToShipOrders ?? [];
  const pendingOrders = queues.pendingOrders ?? [];
  const pendingReturns = queues.pendingReturns ?? [];
  const openDisputes = queues.openDisputes ?? [];
  const openInquiries = queues.openInquiries ?? [];
  const pendingReviews = queues.pendingReviews ?? [];
  const lowStockItems = queues.lowStockItems ?? [];
  const restockWaitlist = queues.restockWaitlist ?? [];
  const unpublishedDrafts = queues.unpublishedDrafts ?? [];
  const failedEmails = activity.failedEmails ?? [];

  const filteredStreamItems = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return streamItems;
    return streamItems.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [streamItems, logSearch]);

  // ─── Direct Inline Action Handlers ──────────────────────────────────────────

  async function handleOrderMoveProcessing(order: Record<string, any>) {
    setBusyKey(`proc:${order.id}`);
    setError('');
    setNotice('');
    try {
      const res = await ordersApi.updateStatus(order.id, 'processing', 'Started processing in Operations Command Center');
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to update order status.');
        return;
      }
      setNotice(`Order #${order.order_number} moved to Processing.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOrderBookShiprocket(order: Record<string, any>) {
    setBusyKey(`ship:${order.id}`);
    setError('');
    setNotice('');
    try {
      const res = await ordersApi.ship(order.id);
      if (!res.success) {
        setError(res.error?.message ?? 'Shiprocket booking failed. Check Shipping / Order detail.');
        return;
      }
      const awb = (res.data as Record<string, any> | undefined)?.shiprocketAwb ?? 'Assigned';
      setNotice(`Order #${order.order_number} booked on Shiprocket (AWB: ${awb}).`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOrderReconcile(order: Record<string, any>) {
    setBusyKey(`rec:${order.id}`);
    setError('');
    setNotice('');
    try {
      const res = await ordersApi.reconcile(order.id);
      if (!res.success) {
        setError(res.error?.message ?? 'Gateway reconciliation failed.');
        return;
      }
      const d = (res.data ?? {}) as Record<string, any>;
      setNotice(
        d.reconciled
          ? `Order #${order.order_number} verified as PAID with gateway and stock committed.`
          : `Order #${order.order_number}: ${d.gatewayStatus ?? d.reason ?? 'Still unpaid on gateway.'}`,
      );
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReviewModerate(rev: Record<string, any>, status: 'approved' | 'rejected') {
    setBusyKey(`rev:${rev.id}`);
    setError('');
    setNotice('');
    try {
      const res = await reviewsApi.moderate(rev.id, status);
      if (!res.success) {
        setError(res.error?.message ?? 'Review moderation failed.');
        return;
      }
      setNotice(`Review by ${rev.author_name || 'customer'} marked as ${status}.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleInquiryQuickResolve(inq: Record<string, any>) {
    setBusyKey(`inq:${inq.id}`);
    setError('');
    setNotice('');
    try {
      const res = await inquiriesApi.update(inq.id, { status: 'resolved' });
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to resolve inquiry.');
        return;
      }
      setNotice(`Concierge inquiry from ${inq.name} marked Resolved.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function submitInquiryReply() {
    if (!replyTarget || !replyText.trim()) return;
    setBusyKey(`reply:${replyTarget.id}`);
    setError('');
    setNotice('');
    try {
      const res = await inquiriesApi.reply(replyTarget.id, replyText.trim());
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to send reply.');
        return;
      }
      const name = replyTarget.name;
      setReplyTarget(null);
      setReplyText('');
      setNotice(`Email reply sent to ${name} and inquiry resolved.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function submitReturnReview() {
    if (!returnTarget) return;
    setBusyKey(`ret:${returnTarget.item.id}`);
    setError('');
    setNotice('');
    try {
      const res = await returnsApi.review(
        returnTarget.item.id,
        returnTarget.action,
        returnNote.trim() || undefined,
        returnTarget.action === 'complete' ? returnRestock : false,
      );
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to process return.');
        return;
      }
      const orderNum = returnTarget.item.order_number || String(returnTarget.item.order_id).slice(-6).toUpperCase();
      setReturnTarget(null);
      setReturnNote('');
      setNotice(`Return for #${orderNum} updated (${returnTarget.action}).`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function submitDisputeResolve() {
    if (!disputeTarget || !disputeForm.resolution.trim()) return;
    setBusyKey(`disp:${disputeTarget.id}`);
    setError('');
    setNotice('');
    try {
      const refundPaise = disputeForm.refundRupees ? Math.round(Number(disputeForm.refundRupees) * 100) : undefined;
      const res = await disputesApi.resolve(disputeTarget.id, disputeForm.resolution.trim(), refundPaise, disputeForm.outcome);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to update dispute.');
        return;
      }
      setDisputeTarget(null);
      setNotice(`Dispute updated (${disputeForm.outcome}).`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleQuickRestock(item: Record<string, any>, delta = 10) {
    setBusyKey(`stk:${item.variant_id}`);
    setError('');
    setNotice('');
    try {
      const res = await inventoryApi.adjust(item.variant_id, delta, 'restock');
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to restock variant.');
        return;
      }
      setNotice(`Added +${delta} units to ${item.sku} (${item.product_name}).`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function submitCustomStockAdjust() {
    if (!stockTarget || !stockDelta.trim()) return;
    setBusyKey(`stkmod:${stockTarget.variant_id}`);
    setError('');
    setNotice('');
    try {
      const res = await inventoryApi.adjust(stockTarget.variant_id, Number(stockDelta), stockReason);
      if (!res.success) {
        setError(res.error?.message ?? 'Stock adjustment failed.');
        return;
      }
      setStockTarget(null);
      setNotice(`Inventory adjusted for ${stockTarget.sku}.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleNotifyWaitlist(w: Record<string, any>) {
    setBusyKey(`wl:${w.variant_id}`);
    setError('');
    setNotice('');
    try {
      const res = await inventoryApi.notifyRestock(w.variant_id);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to notify waitlist.');
        return;
      }
      setNotice(`Notified ${res.data?.notifiedCount ?? 0} subscriber(s) for ${w.sku}.`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleFlushCache() {
    setBusyKey('sys:flush');
    setError('');
    setNotice('');
    try {
      const res = await systemApi.flushCache();
      if (!res.success) {
        setError(res.error?.message ?? 'Cache flush failed.');
        return;
      }
      setNotice('Edge storefront & catalog KV cache flushed live.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReapHolds() {
    setBusyKey('sys:reap');
    setError('');
    setNotice('');
    try {
      const res = await systemApi.reapHolds();
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to release expired holds.');
        return;
      }
      setNotice(`Released ${res.data?.releasedItems ?? 0} held unit(s) across ${res.data?.cancelledOrders ?? 0} expired checkout(s).`);
      await loadHub(true);
    } finally {
      setBusyKey(null);
    }
  }

  const tabsList = [
    { id: 'queue', label: 'All Action Items', count: counts.totalActionItems ?? 0 },
    ...(perms.orders ? [{ id: 'orders', label: 'Orders & Payments', count: (counts.readyToShip ?? 0) + (counts.pendingOrders ?? 0) }] : []),
    ...(perms.returns || perms.disputes
      ? [{ id: 'aftercare', label: 'Returns & Disputes', count: (counts.pendingReturns ?? 0) + (counts.openDisputes ?? 0) }]
      : []),
    ...(perms.inquiries || perms.reviews
      ? [{ id: 'clients', label: 'Concierge & Reviews', count: (counts.openInquiries ?? 0) + (counts.pendingReviews ?? 0) }]
      : []),
    ...(perms.inventory ? [{ id: 'inventory', label: 'Stock & Waitlist', count: counts.lowStock ?? 0 }] : []),
    { id: 'logs', label: 'Admin Logged & System' },
  ];

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command Center & Admin Activity"
        description="Every pending order, return, dispute, customer message, review, low-stock alert, unpublished draft, and admin audit log in one place — manage directly without hunting."
        actions={
          <div className="flex flex-wrap gap-2">
            {perms.system && (
              <>
                <Button size="sm" variant="outline" loading={busyKey === 'sys:reap'} onClick={handleReapHolds}>
                  Release Expired Holds
                </Button>
                <Button size="sm" variant="outline" loading={busyKey === 'sys:flush'} onClick={handleFlushCache}>
                  Flush Edge Cache
                </Button>
              </>
            )}
            <Button size="sm" loading={refreshing} onClick={() => loadHub(true)}>
              Refresh Live Queue
            </Button>
          </div>
        }
      />

      <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />
      <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />

      {/* Segment Pulse Strip — Clear Counts Across Every Operations Pillar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Ready to Ship',
            count: counts.readyToShip ?? 0,
            hint: 'Paid, awaiting dispatch',
            targetTab: 'orders',
            urgent: (counts.readyToShip ?? 0) > 0,
            allowed: perms.orders,
          },
          {
            label: 'Pending Orders',
            count: counts.pendingOrders ?? 0,
            hint: 'Unpaid / capture / NDR',
            targetTab: 'orders',
            urgent: false,
            allowed: perms.orders,
          },
          {
            label: 'Returns & Disputes',
            count: (counts.pendingReturns ?? 0) + (counts.openDisputes ?? 0),
            hint: `${counts.pendingReturns ?? 0} returns · ${counts.openDisputes ?? 0} disputes`,
            targetTab: 'aftercare',
            urgent: (counts.openDisputes ?? 0) > 0 || (counts.pendingReturns ?? 0) > 0,
            allowed: perms.returns || perms.disputes,
          },
          {
            label: 'Concierge & Reviews',
            count: (counts.openInquiries ?? 0) + (counts.pendingReviews ?? 0),
            hint: `${counts.openInquiries ?? 0} messages · ${counts.pendingReviews ?? 0} reviews`,
            targetTab: 'clients',
            urgent: (counts.openInquiries ?? 0) > 0 || (counts.pendingReviews ?? 0) > 0,
            allowed: perms.inquiries || perms.reviews,
          },
          {
            label: 'Low / Out of Stock',
            count: counts.lowStock ?? 0,
            hint: `${counts.outOfStock ?? 0} out of stock`,
            targetTab: 'inventory',
            urgent: (counts.outOfStock ?? 0) > 0,
            allowed: perms.inventory,
          },
          {
            label: 'System & Drafts',
            count: (counts.failedEmails ?? 0) + (counts.failedWebhooks ?? 0) + (counts.unpublishedDrafts ?? 0),
            hint: `${counts.unpublishedDrafts ?? 0} drafts · ${(counts.failedEmails ?? 0) + (counts.failedWebhooks ?? 0)} alerts`,
            targetTab: 'logs',
            urgent: (counts.failedEmails ?? 0) + (counts.failedWebhooks ?? 0) > 0,
            allowed: true,
          },
        ]
          .filter((card) => card.allowed)
          .map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => setTab(card.targetTab)}
              className={`text-left p-4 rounded-xl border transition-all bg-white hover:shadow-sm ${
                card.urgent ? 'border-amber-300 ring-1 ring-amber-200/70' : 'border-ink-200 hover:border-ink-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">{card.label}</span>
                {card.urgent && <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />}
              </div>
              <p className="text-2xl font-display font-semibold text-ink-900 mt-1">{card.count}</p>
              <p className="text-[11px] text-ink-500 mt-0.5 truncate">{card.hint}</p>
            </button>
          ))}
      </div>

      <Tabs active={tab} onChange={setTab} tabs={tabsList} />

      {/* TAB 1: UNIFIED ACTION QUEUE */}
      {tab === 'queue' && (
        <div className="space-y-6">
          {(counts.totalActionItems ?? 0) === 0 && unpublishedDrafts.length === 0 ? (
            <Card>
              <EmptyState
                title="All store operations are clear"
                description="No pending orders to fulfil, returns, disputes, unmoderated reviews, open inquiries, or low-stock alerts."
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Ready to Ship Orders */}
              {perms.orders && (
                <Card padding={false}>
                  <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-ink-900">Ready to Ship &amp; Confirmed Orders ({readyToShipOrders.length})</h2>
                      <p className="text-xs text-ink-500">Paid orders ready for workshop preparation or Shiprocket dispatch.</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/orders')}>
                      All Orders →
                    </Button>
                  </div>
                  {readyToShipOrders.length === 0 ? (
                    <p className="p-6 text-xs text-ink-400 text-center">No paid orders awaiting fulfilment.</p>
                  ) : (
                    <div className="divide-y divide-ink-100">
                      {readyToShipOrders.slice(0, 6).map((o) => (
                        <div key={o.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-ink-50/40">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => navigate(`/orders/${o.id}`)}
                                className="font-mono font-semibold text-sm text-ink-900 hover:underline"
                              >
                                #{o.order_number}
                              </button>
                              <Badge variant={statusVariant(o.status)}>{o.status}</Badge>
                            </div>
                            <p className="text-xs text-ink-500 truncate mt-0.5">
                              {o.shipping_name || 'Client'} · {o.shipping_city || '—'} · {o.totalFormatted || fmtInr(o.total_paise)}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {o.status === 'confirmed' && (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyKey === `proc:${o.id}`}
                                onClick={() => handleOrderMoveProcessing(o)}
                              >
                                Processing
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="primary"
                              loading={busyKey === `ship:${o.id}`}
                              onClick={() => handleOrderBookShiprocket(o)}
                            >
                              Book Shiprocket
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${o.id}`)}>
                              Manage
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* Open Disputes & Pending Returns */}
              {(perms.returns || perms.disputes) && (
                <Card padding={false}>
                  <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-ink-900">
                        Returns &amp; Disputes ({pendingReturns.length + openDisputes.length})
                      </h2>
                      <p className="text-xs text-ink-500">Review return inspections or resolve payment chargebacks directly.</p>
                    </div>
                    <div className="flex gap-2">
                      {perms.returns && (
                        <Button size="sm" variant="ghost" onClick={() => navigate('/returns')}>
                          Returns →
                        </Button>
                      )}
                      {perms.disputes && (
                        <Button size="sm" variant="ghost" onClick={() => navigate('/disputes')}>
                          Disputes →
                        </Button>
                      )}
                    </div>
                  </div>
                  {pendingReturns.length === 0 && openDisputes.length === 0 ? (
                    <p className="p-6 text-xs text-ink-400 text-center">No pending returns or open disputes.</p>
                  ) : (
                    <div className="divide-y divide-ink-100">
                      {openDisputes.slice(0, 4).map((d) => (
                        <div key={d.id} className="px-5 py-3.5 bg-red-50/30 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Badge variant="danger">Dispute</Badge>
                              <button
                                type="button"
                                onClick={() => navigate(`/orders/${d.order_id}`)}
                                className="font-mono text-xs font-semibold text-ink-900 hover:underline"
                              >
                                #{d.order_number || String(d.order_id).slice(-6).toUpperCase()}
                              </button>
                            </div>
                            <p className="text-xs text-ink-600 mt-0.5 truncate">
                              {d.reason_code || 'Payment dispute'} · {fmtInr(d.amount_paise)}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setDisputeTarget(d);
                              setDisputeForm({ outcome: 'won', resolution: '', refundRupees: '' });
                            }}
                          >
                            Resolve
                          </Button>
                        </div>
                      ))}
                      {pendingReturns.slice(0, 5).map((r) => (
                        <div key={r.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-ink-50/40">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                              <button
                                type="button"
                                onClick={() => navigate(`/orders/${r.order_id}`)}
                                className="font-mono text-xs font-semibold text-ink-900 hover:underline"
                              >
                                #{r.order_number || String(r.order_id).slice(-6).toUpperCase()}
                              </button>
                            </div>
                            <p className="text-xs text-ink-600 mt-0.5 truncate">{r.reason || 'Return requested'}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {r.status === 'requested' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => {
                                    setReturnTarget({ item: r, action: 'approve' });
                                    setReturnNote('');
                                  }}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => {
                                    setReturnTarget({ item: r, action: 'reject' });
                                    setReturnNote('');
                                  }}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {r.status === 'approved' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setReturnTarget({ item: r, action: 'complete' });
                                  setReturnRestock(true);
                                  setReturnNote('');
                                }}
                              >
                                Mark Received &amp; Restock
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* Concierge Inquiries & Customer Reviews */}
              {(perms.inquiries || perms.reviews) && (
                <Card padding={false}>
                  <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-ink-900">
                        Client Desk ({openInquiries.length} Inquiries · {pendingReviews.length} Reviews)
                      </h2>
                      <p className="text-xs text-ink-500">Reply to customer messages or approve reviews straight from here.</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setTab('clients')}>
                      View All →
                    </Button>
                  </div>
                  {openInquiries.length === 0 && pendingReviews.length === 0 ? (
                    <p className="p-6 text-xs text-ink-400 text-center">No unread inquiries or pending reviews.</p>
                  ) : (
                    <div className="divide-y divide-ink-100">
                      {openInquiries.slice(0, 4).map((inq) => (
                        <div key={inq.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="info">Inquiry</Badge>
                              <span className="text-xs font-semibold text-ink-900 truncate">{inq.name}</span>
                              <span className="text-[11px] text-ink-400 truncate">{inq.email}</span>
                            </div>
                            <p className="text-xs text-ink-600 mt-0.5 truncate">{inq.subject || inq.message}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setReplyTarget(inq);
                                setReplyText('');
                              }}
                            >
                              Reply
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyKey === `inq:${inq.id}`}
                              onClick={() => handleInquiryQuickResolve(inq)}
                            >
                              Resolve
                            </Button>
                          </div>
                        </div>
                      ))}
                      {pendingReviews.slice(0, 4).map((rev) => (
                        <div key={rev.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="warning">{'★'.repeat(Number(rev.rating ?? 5))}</Badge>
                              <span className="text-xs font-semibold text-ink-900 truncate">{rev.product_name}</span>
                            </div>
                            <p className="text-xs text-ink-600 mt-0.5 truncate">
                              {rev.author_name}: {rev.title || rev.body}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="primary"
                              loading={busyKey === `rev:${rev.id}`}
                              onClick={() => handleReviewModerate(rev, 'approved')}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600"
                              loading={busyKey === `rev:${rev.id}`}
                              onClick={() => handleReviewModerate(rev, 'rejected')}
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* Low Stock & Quick Restock */}
              {perms.inventory && (
                <Card padding={false}>
                  <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-ink-900">Critical &amp; Low Stock ({counts.lowStock ?? lowStockItems.length})</h2>
                      <p className="text-xs text-ink-500">Quick-restock depleted SKUs or notify waiting shoppers.</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/inventory')}>
                      Inventory Matrix →
                    </Button>
                  </div>
                  {lowStockItems.length === 0 ? (
                    <p className="p-6 text-xs text-ink-400 text-center">All active variants have healthy stock levels.</p>
                  ) : (
                    <div className="divide-y divide-ink-100">
                      {lowStockItems.slice(0, 6).map((item) => (
                        <div key={item.variant_id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink-900 truncate">{item.product_name}</p>
                            <p className="text-[11px] text-ink-500 font-mono">
                              {item.sku} · {item.color_name || '—'} / {item.size}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={Number(item.net_available) <= 0 ? 'danger' : 'warning'}>
                              {item.net_available} left
                            </Badge>
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={busyKey === `stk:${item.variant_id}`}
                              onClick={() => handleQuickRestock(item, 10)}
                            >
                              +10 Stock
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setStockTarget(item);
                                setStockDelta('10');
                                setStockReason('restock');
                              }}
                            >
                              Custom
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}

          {/* Recent Admin Activity ("Admin Logged") + Unpublished Drafts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card padding={false} className="lg:col-span-2">
              <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-ink-900">Recent Admin Activity (Logged Actions)</h2>
                  <p className="text-xs text-ink-500">Live audit stream of edits, approvals, order dispatches, and system actions by staff.</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setTab('logs')}>
                  Full Activity Log →
                </Button>
              </div>
              {(activity.adminLogs ?? []).length === 0 ? (
                <p className="p-6 text-xs text-ink-400 text-center">No logged admin actions yet (or insufficient log permissions).</p>
              ) : (
                <div className="divide-y divide-ink-100 max-h-80 overflow-y-auto">
                  {(activity.adminLogs ?? []).slice(0, 10).map((log) => (
                    <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-ink-900">{log.admin_name || log.admin_email || 'Admin'}</span>
                          <code className="px-1.5 py-0.5 rounded bg-ink-100 text-ink-800 text-[11px]">{log.action}</code>
                          <span className="text-ink-500">
                            {log.entity_type} {log.entity_id ? `· ${String(log.entity_id).slice(0, 14)}` : ''}
                          </span>
                        </div>
                        {log.metadata && (
                          <p className="text-[11px] text-ink-400 truncate mt-0.5 max-w-xl">{summarizeMeta(log.metadata)}</p>
                        )}
                      </div>
                      <span className="text-[11px] text-ink-400 whitespace-nowrap">{fmtDateTime(log.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padding={false}>
              <div className="px-5 py-4 border-b border-ink-100">
                <h2 className="text-sm font-semibold text-ink-900">Unpublished Drafts &amp; Holds</h2>
                <p className="text-xs text-ink-500">Storefront edits saved in draft or expired checkout reservations.</p>
              </div>
              <div className="p-4 space-y-2.5">
                {unpublishedDrafts.length === 0 && (counts.expiredHolds ?? 0) === 0 ? (
                  <p className="text-xs text-ink-400 py-4 text-center">Everything is published and stock holds are clean.</p>
                ) : (
                  <>
                    {(counts.expiredHolds ?? 0) > 0 && (
                      <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-amber-900">{counts.expiredHolds} Expired Stock Hold(s)</p>
                          <p className="text-[11px] text-amber-700">Reclaim locked units back to storefront stock.</p>
                        </div>
                        <Button size="sm" variant="secondary" loading={busyKey === 'sys:reap'} onClick={handleReapHolds}>
                          Release
                        </Button>
                      </div>
                    )}
                    {unpublishedDrafts.map((d, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => navigate(d.href)}
                        className="w-full text-left p-3 rounded-lg border border-ink-200 hover:border-gold-400 bg-ink-50/40 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink-900 truncate">{d.title}</p>
                          <p className="text-[11px] text-ink-500 truncate">{d.detail}</p>
                        </div>
                        <span className="text-xs text-gold-700 shrink-0">Open →</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: ORDERS & PAYMENTS */}
      {tab === 'orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">Paid &amp; Ready to Fulfil ({readyToShipOrders.length})</h2>
                <p className="text-xs text-ink-500">Dispatch with Shiprocket or move into workshop preparation.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => navigate('/shipping')}>
                Shipping Center →
              </Button>
            </div>
            {readyToShipOrders.length === 0 ? (
              <EmptyState title="No paid orders waiting dispatch" />
            ) : (
              <div className="divide-y divide-ink-100">
                {readyToShipOrders.map((o) => (
                  <div key={o.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => navigate(`/orders/${o.id}`)} className="font-mono font-semibold text-sm text-ink-900 hover:underline">
                          #{o.order_number}
                        </button>
                        <Badge variant={statusVariant(o.status)}>{o.status}</Badge>
                      </div>
                      <p className="text-xs text-ink-500 mt-0.5">
                        {o.shipping_name} · {o.shipping_city} ({o.shipping_pincode}) · {fmtInr(o.total_paise)}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {o.status === 'confirmed' && (
                        <Button size="sm" variant="outline" loading={busyKey === `proc:${o.id}`} onClick={() => handleOrderMoveProcessing(o)}>
                          Start Processing
                        </Button>
                      )}
                      <Button size="sm" loading={busyKey === `ship:${o.id}`} onClick={() => handleOrderBookShiprocket(o)}>
                        Book Shiprocket
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${o.id}`)}>
                        Manage
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">Pending Payment / Capture / NDR ({pendingOrders.length})</h2>
                <p className="text-xs text-ink-500">Check live payment status with Cashfree or handle delivery exceptions.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => navigate('/payments')}>
                Payments Desk →
              </Button>
            </div>
            {pendingOrders.length === 0 ? (
              <EmptyState title="No pending orders" />
            ) : (
              <div className="divide-y divide-ink-100">
                {pendingOrders.map((o) => (
                  <div key={o.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => navigate(`/orders/${o.id}`)} className="font-mono font-semibold text-sm text-ink-900 hover:underline">
                          #{o.order_number}
                        </button>
                        <Badge variant={statusVariant(o.status)}>{o.status}</Badge>
                        <Badge variant={statusVariant(o.payment_status)}>{o.payment_status}</Badge>
                      </div>
                      <p className="text-xs text-ink-500 mt-0.5">
                        {o.shipping_name || o.customer_email || 'Client'} · {fmtInr(o.total_paise)} · {fmtDateTime(o.created_at)}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" loading={busyKey === `rec:${o.id}`} onClick={() => handleOrderReconcile(o)}>
                        Reconcile
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${o.id}`)}>
                        Inspect
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: RETURNS & DISPUTES */}
      {tab === 'aftercare' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-900">Active Return Requests ({pendingReturns.length})</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate('/returns')}>Full Returns →</Button>
            </div>
            {pendingReturns.length === 0 ? (
              <EmptyState title="No pending return requests" />
            ) : (
              <div className="divide-y divide-ink-100">
                {pendingReturns.map((r) => (
                  <div key={r.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <button onClick={() => navigate(`/orders/${r.order_id}`)} className="font-mono text-xs font-semibold text-ink-900 hover:underline">
                          Order #{r.order_number}
                        </button>
                        <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                      </div>
                      <p className="text-xs text-ink-600 mt-0.5">{r.reason}</p>
                      <p className="text-[11px] text-ink-400">{r.customer_email || r.shipping_name} · {fmtDateTime(r.created_at)}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {r.status === 'requested' && (
                        <>
                          <Button size="sm" onClick={() => { setReturnTarget({ item: r, action: 'approve' }); setReturnNote(''); }}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => { setReturnTarget({ item: r, action: 'reject' }); setReturnNote(''); }}>Reject</Button>
                        </>
                      )}
                      {r.status === 'approved' && (
                        <Button size="sm" variant="secondary" onClick={() => { setReturnTarget({ item: r, action: 'complete' }); setReturnRestock(true); setReturnNote(''); }}>
                          Receive &amp; Restock
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-900">Open Payment Disputes ({openDisputes.length})</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate('/disputes')}>Full Disputes →</Button>
            </div>
            {openDisputes.length === 0 ? (
              <EmptyState title="No open disputes" />
            ) : (
              <div className="divide-y divide-ink-100">
                {openDisputes.map((d) => (
                  <div key={d.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <button onClick={() => navigate(`/orders/${d.order_id}`)} className="font-mono text-xs font-semibold text-ink-900 hover:underline">
                          Order #{d.order_number}
                        </button>
                        <Badge variant="danger">{d.status}</Badge>
                      </div>
                      <p className="text-xs text-ink-600 mt-0.5">{d.gateway?.toUpperCase()} · {d.reason_code || 'Chargeback'}</p>
                      <p className="text-[11px] text-ink-400">{fmtInr(d.amount_paise)} · {fmtDateTime(d.created_at)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setDisputeTarget(d);
                        setDisputeForm({ outcome: 'won', resolution: '', refundRupees: '' });
                      }}
                    >
                      Resolve
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: CONCIERGE & REVIEWS */}
      {tab === 'clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-900">Open Concierge Inquiries ({openInquiries.length})</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate('/concierge')}>Concierge Desk →</Button>
            </div>
            {openInquiries.length === 0 ? (
              <EmptyState title="No open client inquiries" />
            ) : (
              <div className="divide-y divide-ink-100">
                {openInquiries.map((inq) => (
                  <div key={inq.id} className="px-5 py-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink-900">{inq.name} <span className="font-normal text-xs text-ink-500">({inq.email})</span></p>
                        <p className="text-xs font-medium text-ink-700 mt-0.5">{inq.subject || 'Concierge Message'}</p>
                      </div>
                      <Badge variant={statusVariant(inq.status)}>{inq.status}</Badge>
                    </div>
                    <p className="text-xs text-ink-600 bg-ink-50 p-2.5 rounded-lg whitespace-pre-wrap">{inq.message}</p>
                    <div className="flex gap-2 justify-end">
                      <Button size="sm" variant="outline" loading={busyKey === `inq:${inq.id}`} onClick={() => handleInquiryQuickResolve(inq)}>
                        Mark Resolved
                      </Button>
                      <Button size="sm" onClick={() => { setReplyTarget(inq); setReplyText(''); }}>
                        Send Email Reply
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-900">Pending Product Reviews ({pendingReviews.length})</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate('/reviews')}>All Reviews →</Button>
            </div>
            {pendingReviews.length === 0 ? (
              <EmptyState title="No pending reviews awaiting moderation" />
            ) : (
              <div className="divide-y divide-ink-100">
                {pendingReviews.map((rev) => (
                  <div key={rev.id} className="px-5 py-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate(`/catalog/products/${rev.product_id}`)}
                          className="text-sm font-semibold text-ink-900 hover:underline text-left"
                        >
                          {rev.product_name}
                        </button>
                        <p className="text-xs text-ink-500">{rev.author_name} · {rev.author_email}</p>
                      </div>
                      <span className="text-gold-500 text-sm shrink-0">{'★'.repeat(Number(rev.rating ?? 5))}</span>
                    </div>
                    {rev.title && <p className="text-xs font-semibold text-ink-800">{rev.title}</p>}
                    <p className="text-xs text-ink-600">{rev.body}</p>
                    <div className="flex gap-2 justify-end">
                      <Button size="sm" variant="ghost" className="text-red-600" loading={busyKey === `rev:${rev.id}`} onClick={() => handleReviewModerate(rev, 'rejected')}>
                        Reject
                      </Button>
                      <Button size="sm" loading={busyKey === `rev:${rev.id}`} onClick={() => handleReviewModerate(rev, 'approved')}>
                        Approve Review
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: STOCK & WAITLIST */}
      {tab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-900">Low &amp; Out-of-Stock Variants ({lowStockItems.length})</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate('/inventory')}>Full Inventory →</Button>
            </div>
            {lowStockItems.length === 0 ? (
              <EmptyState title="All active stock levels are healthy" />
            ) : (
              <div className="divide-y divide-ink-100">
                {lowStockItems.map((item) => (
                  <div key={item.variant_id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/catalog/products/${item.product_id}`)}
                        className="text-xs font-semibold text-ink-900 hover:underline text-left"
                      >
                        {item.product_name}
                      </button>
                      <p className="text-[11px] font-mono text-ink-500">
                        {item.sku} · {item.color_name} / {item.size} (Reserved: {item.reserved_stock})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={Number(item.net_available) <= 0 ? 'danger' : 'warning'}>{item.net_available} available</Badge>
                      <Button size="sm" variant="secondary" loading={busyKey === `stk:${item.variant_id}`} onClick={() => handleQuickRestock(item, 10)}>
                        +10
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setStockTarget(item);
                          setStockDelta('10');
                          setStockReason('restock');
                        }}
                      >
                        Adjust
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card padding={false}>
            <div className="px-5 py-4 border-b border-ink-100">
              <h2 className="text-sm font-semibold text-ink-900">Active Customer Restock Waitlist ({restockWaitlist.length})</h2>
              <p className="text-xs text-ink-500">Shoppers waiting for out-of-stock sizes. Restock first, then dispatch alert.</p>
            </div>
            {restockWaitlist.length === 0 ? (
              <EmptyState title="No customers on restock waitlist" />
            ) : (
              <div className="divide-y divide-ink-100">
                {restockWaitlist.map((w) => {
                  const avail = Math.max(0, Number(w.stock ?? 0) - Number(w.reserved_stock ?? 0));
                  return (
                    <div key={w.variant_id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-900 truncate">{w.product_title}</p>
                        <p className="text-[11px] text-ink-500 font-mono">
                          {w.sku} · {w.color_name} / {w.size}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="gold">{w.subscriber_count} waiting</Badge>
                        <Badge variant={avail > 0 ? 'success' : 'danger'}>{avail} in stock</Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={avail <= 0}
                          loading={busyKey === `wl:${w.variant_id}`}
                          onClick={() => handleNotifyWaitlist(w)}
                        >
                          Notify Waitlist
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 6: ADMIN LOGGED & SYSTEM LOGS */}
      {tab === 'logs' && (
        <div className="space-y-6">
          {(failedEmails.length > 0 || (counts.failedWebhooks ?? 0) > 0) && (
            <Card>
              <h2 className="text-sm font-semibold text-red-700 mb-3">
                Delivery &amp; Webhook Alerts ({failedEmails.length} failed emails · {counts.failedWebhooks ?? 0} failed webhooks)
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {failedEmails.map((em) => (
                  <div key={em.id} className="p-2.5 rounded-lg border border-red-200 bg-red-50/40 text-xs flex justify-between gap-2">
                    <div>
                      <span className="font-semibold text-ink-900">{em.recipient}</span> · <code>{em.email_type}</code>
                      {em.last_error && <p className="text-red-700 mt-0.5">{em.last_error}</p>}
                    </div>
                    <span className="text-ink-500 shrink-0">{fmtDateTime(em.created_at)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card padding={false}>
            <div className="p-4 border-b border-ink-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'admin', label: 'Admin Logged Actions' },
                  { id: 'orders', label: 'Order Audit Logs' },
                  { id: 'webhooks', label: 'Gateway Webhooks' },
                  { id: 'inventory', label: 'Stock Movements' },
                ].map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant={logStream === s.id ? 'primary' : 'outline'}
                    onClick={() => setLogStream(s.id as typeof logStream)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
              <SearchBar value={logSearch} onChange={setLogSearch} placeholder="Filter by admin email, action, order, SKU…" className="w-72" />
            </div>

            {streamLoading ? (
              <div className="flex justify-center py-16">
                <Spinner />
              </div>
            ) : filteredStreamItems.length === 0 ? (
              <EmptyState title="No log records found" description="Try switching log streams or clearing your filter." />
            ) : (
              <div className="divide-y divide-ink-100 max-h-[560px] overflow-y-auto">
                {filteredStreamItems.map((row, idx) => (
                  <div key={String(row.id ?? idx)} className="px-5 py-3 text-xs flex flex-wrap items-start justify-between gap-3 hover:bg-ink-50/40">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {logStream === 'admin' && (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-ink-900">{String(row.admin_name || row.admin_email || row.admin_id || 'Admin')}</span>
                            <code className="px-1.5 py-0.5 rounded bg-ink-100 text-ink-900">{String(row.action ?? '')}</code>
                            <span className="text-ink-600">{String(row.entity_type ?? '')}{row.entity_id ? ` · ${String(row.entity_id)}` : ''}</span>
                          </div>
                          {Boolean(row.metadata) && <p className="text-[11px] text-ink-500 break-all">{summarizeMeta(row.metadata)}</p>}
                        </>
                      )}
                      {logStream === 'orders' && (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => navigate(`/orders/${row.order_id}`)}
                              className="font-mono font-semibold text-ink-900 hover:underline"
                            >
                              #{String(row.order_number || row.order_id)}
                            </button>
                            <Badge variant="info">{String(row.action ?? '')}</Badge>
                            {Boolean(row.performed_by) && <span className="text-ink-500">by {String(row.performed_by)}</span>}
                          </div>
                          {Boolean(row.detail) && <p className="text-ink-600">{String(row.detail)}</p>}
                        </>
                      )}
                      {logStream === 'webhooks' && (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="gold">{String(row.gateway ?? '').toUpperCase()}</Badge>
                            <code className="text-ink-900 font-semibold">{String(row.event_type ?? '')}</code>
                            <Badge variant={statusVariant(String(row.status ?? ''))}>{String(row.status ?? '')}</Badge>
                          </div>
                          <p className="text-[11px] text-ink-500 font-mono">
                            Event: {String(row.event_id ?? '—')}{row.order_id ? ` · Order ID: ${String(row.order_id)}` : ''}
                          </p>
                          {Boolean(row.error_message) && <p className="text-red-600">{String(row.error_message)}</p>}
                        </>
                      )}
                      {logStream === 'inventory' && (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-ink-900">{String(row.product_title || 'Variant')}</span>
                            <code className="px-1.5 py-0.5 rounded bg-ink-100">{String(row.sku ?? row.variant_id)}</code>
                            <Badge variant={Number(row.qty_delta ?? row.delta ?? 0) >= 0 ? 'success' : 'warning'}>
                              {Number(row.qty_delta ?? row.delta ?? 0) >= 0 ? '+' : ''}
                              {String(row.qty_delta ?? row.delta ?? 0)}
                            </Badge>
                            <span className="text-ink-500">{String(row.movement_type ?? '')}</span>
                          </div>
                          {Boolean(row.notes) && <p className="text-ink-500">{String(row.notes)}</p>}
                        </>
                      )}
                    </div>
                    <span className="text-[11px] text-ink-400 shrink-0">
                      {fmtDateTime(row.created_at ?? row.received_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* INLINE MODALS */}
      <Modal
        open={Boolean(replyTarget)}
        onClose={() => setReplyTarget(null)}
        title={`Reply to ${replyTarget?.name ?? 'Client'}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReplyTarget(null)}>Cancel</Button>
            <Button loading={Boolean(replyTarget && busyKey === `reply:${replyTarget.id}`)} disabled={!replyText.trim()} onClick={submitInquiryReply}>
              Send Email Reply
            </Button>
          </>
        }
      >
        {replyTarget && (
          <div className="space-y-4">
            <div className="p-3 bg-ink-50 rounded-lg border border-ink-100 text-xs space-y-1">
              <p className="font-semibold text-ink-900">{replyTarget.subject || 'Client Inquiry'}</p>
              <p className="text-ink-600 whitespace-pre-wrap">{replyTarget.message}</p>
            </div>
            <Textarea label="Email Reply" rows={5} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Dear Client, thank you for reaching out..." />
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={returnTarget?.action === 'approve' ? 'Approve Return' : returnTarget?.action === 'reject' ? 'Reject Return' : 'Complete Return & Restock'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReturnTarget(null)}>Cancel</Button>
            <Button
              variant={returnTarget?.action === 'reject' ? 'danger' : 'primary'}
              loading={Boolean(returnTarget && busyKey === `ret:${returnTarget.item.id}`)}
              onClick={submitReturnReview}
            >
              Confirm
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {returnTarget?.action === 'complete' && (
            <label className="flex items-center gap-2 text-sm text-ink-900 font-medium cursor-pointer p-3 bg-ink-50 rounded-lg border border-ink-200">
              <input type="checkbox" checked={returnRestock} onChange={(e) => setReturnRestock(e.target.checked)} className="accent-gold-500" />
              Automatically restock inspected items back into available inventory
            </label>
          )}
          <Textarea label="Inspection / Admin Note (optional)" rows={3} value={returnNote} onChange={(e) => setReturnNote(e.target.value)} placeholder="Garment inspected, tags intact..." />
        </div>
      </Modal>

      <Modal
        open={Boolean(disputeTarget)}
        onClose={() => setDisputeTarget(null)}
        title={`Resolve Dispute — Order #${disputeTarget?.order_number ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDisputeTarget(null)}>Cancel</Button>
            <Button loading={Boolean(disputeTarget && busyKey === `disp:${disputeTarget.id}`)} disabled={!disputeForm.resolution.trim()} onClick={submitDisputeResolve}>
              Save Resolution
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Resolution Outcome"
            value={disputeForm.outcome}
            onChange={(e) => setDisputeForm((f) => ({ ...f, outcome: e.target.value as typeof f.outcome }))}
            options={[
              { value: 'won', label: 'Won — Merchant Evidence Accepted' },
              { value: 'lost', label: 'Lost — Chargeback Upheld' },
              { value: 'closed', label: 'Closed — Settled Directly' },
              { value: 'under_review', label: 'Under Review — Keep Frozen' },
            ]}
          />
          <Textarea label="Resolution Summary" rows={3} value={disputeForm.resolution} onChange={(e) => setDisputeForm((f) => ({ ...f, resolution: e.target.value }))} placeholder="Courier POD verified..." />
          <Input label="Concession / Refund Amount (₹, optional)" type="number" value={disputeForm.refundRupees} onChange={(e) => setDisputeForm((f) => ({ ...f, refundRupees: e.target.value }))} placeholder="0.00" />
        </div>
      </Modal>

      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={`Adjust Stock — ${stockTarget?.sku ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setStockTarget(null)}>Cancel</Button>
            <Button loading={Boolean(stockTarget && busyKey === `stkmod:${stockTarget.variant_id}`)} disabled={!stockDelta.trim()} onClick={submitCustomStockAdjust}>
              Apply Stock Adjustment
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-ink-600">
            {stockTarget?.product_name} ({stockTarget?.color_name} / {stockTarget?.size}) · Currently{' '}
            <strong>{stockTarget?.net_available ?? 0} available</strong> (Reserved: {stockTarget?.reserved_stock ?? 0})
          </p>
          <Input label="Quantity Change (+ to add, - to subtract)" type="number" value={stockDelta} onChange={(e) => setStockDelta(e.target.value)} />
          <Select
            label="Movement Reason"
            value={stockReason}
            onChange={(e) => setStockReason(e.target.value)}
            options={[
              { value: 'restock', label: 'Restock Receipt' },
              { value: 'adjustment', label: 'Manual Adjustment' },
              { value: 'correction', label: 'Cycle Count Correction' },
            ]}
          />
        </div>
      </Modal>
    </div>
  );
}
