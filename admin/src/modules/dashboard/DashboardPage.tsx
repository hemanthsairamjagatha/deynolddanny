import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Skeleton,
  statusVariant,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { describeAdminAction, fmtFullIst, fmtRelativeTime, humanizeStatus } from '../../lib/formatAudit';
import {
  dashboard as dashApi,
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

function fmt(paise: number) {
  return '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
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
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ');
    } catch {
      return raw.slice(0, 90);
    }
  }
  return JSON.stringify(raw).slice(0, 90);
}

function BarChart({ data, days }: { data: Array<{ date: string; revenue: number }>; days: number }) {
  const hasAnyRevenue = data.some((d) => Number(d.revenue) > 0);
  if (!data.length || !hasAnyRevenue) {
    return (
      <div className="h-28 flex flex-col items-center justify-center rounded-lg border border-dashed border-ink-200 bg-ink-50/50 text-center px-4">
        <p className="text-xs font-medium text-ink-600">No paid revenue recorded in the last {days} days</p>
        <p className="text-[11px] text-ink-400 mt-0.5">Confirmed paid orders will plot automatically by day.</p>
      </div>
    );
  }
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const H = 100;
  return (
    <div>
      <div className="flex items-end gap-0.5 h-28 w-full overflow-hidden">
        {data.map((d, i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-1 group" title={`${d.date}: ${fmt(d.revenue)}`}>
            <div
              className="w-full bg-gold-400 rounded-t-sm group-hover:bg-gold-500 transition-colors"
              style={{ height: `${Math.max(d.revenue > 0 ? 4 : 2, (d.revenue / max) * H)}px` }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px] text-ink-400 mt-2">
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [hub, setHub] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [hubLoading, setHubLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [workspaceTab, setWorkspaceTab] = useState<'actions' | 'activity' | 'segments'>('actions');
  const [activityFeed, setActivityFeed] = useState<'admin' | 'orders'>('admin');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [shipTarget, setShipTarget] = useState<{
    order: Record<string, any>;
    lengthCm: string;
    breadthCm: string;
    heightCm: string;
    weightKg: string;
  } | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await dashApi.get(days);
      if (res.success && res.data) setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [days]);

  const loadHub = useCallback(async (silent = false) => {
    if (!silent) setHubLoading(true);
    try {
      const res = await opsApi.hub();
      if (res.success && res.data) {
        setHub(res.data);
        return;
      }
      // Graceful fallback using per-segment endpoints if unified hub endpoint is temporarily unavailable
      const [ordRes, retRes, disRes, inqRes, revRes, invRes, logRes] = await Promise.all([
        hasPermission('orders.read') ? ordersApi.list({ limit: 25 }).catch(() => null) : Promise.resolve(null),
        hasPermission('returns.manage') ? returnsApi.list('requested').catch(() => null) : Promise.resolve(null),
        hasPermission('disputes.manage') ? disputesApi.list('open').catch(() => null) : Promise.resolve(null),
        hasPermission('inquiries.manage') ? inquiriesApi.list('new').catch(() => null) : Promise.resolve(null),
        hasPermission('reviews.moderate') ? reviewsApi.list('pending').catch(() => null) : Promise.resolve(null),
        hasPermission('inventory.read') ? inventoryApi.lowStock(5).catch(() => null) : Promise.resolve(null),
        hasPermission('logs.read') ? logsApi.list('admin', 15).catch(() => null) : Promise.resolve(null),
      ]);
      const pick = (r: { success?: boolean; data?: Record<string, any> } | null, ...keys: string[]): any[] => {
        if (!r?.success || !r.data) return [];
        if (Array.isArray(r.data)) return r.data;
        for (const k of keys) if (Array.isArray(r.data[k])) return r.data[k];
        return [];
      };
      const allOrders = pick(ordRes as any, 'items', 'orders');
      const readyToShipOrders = allOrders.filter(
        (o) => ['paid', 'partially_refunded'].includes(String(o.payment_status ?? o.paymentStatus)) &&
               ['confirmed', 'confirmed_needs_allocation', 'processing'].includes(String(o.status)),
      );
      const pendingOrders = allOrders.filter((o) => ['pending', 'awaiting_capture', 'ndr_pending'].includes(String(o.status)));
      const pendingReturns = pick(retRes as any, 'items', 'returns');
      const openDisputes = pick(disRes as any, 'items', 'disputes');
      const openInquiries = pick(inqRes as any, 'items', 'inquiries');
      const pendingReviews = pick(revRes as any, 'items', 'reviews');
      const lowStockItems = pick(invRes as any, 'items', 'variants');
      const adminLogs = pick(logRes as any, 'items', 'logs');
      setHub({
        counts: {
          readyToShip: readyToShipOrders.length,
          pendingOrders: pendingOrders.length,
          pendingReturns: pendingReturns.length,
          openDisputes: openDisputes.length,
          openInquiries: openInquiries.length,
          pendingReviews: pendingReviews.length,
          lowStock: lowStockItems.length,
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
          unpublishedDrafts: [],
        },
        activity: { adminLogs, orderEvents: [] },
      });
    } catch {
      /* ignore */
    } finally {
      setHubLoading(false);
    }
  }, [hasPermission]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  useEffect(() => {
    loadHub();
  }, [loadHub]);

  const overview = (data?.overview ?? {}) as Record<string, number>;
  const revenue = (data?.revenue ?? []) as Array<{ date: string; revenue: number }>;
  const topProducts = (data?.topProducts ?? []) as Array<Record<string, unknown>>;
  const recentOrders = (data?.recentOrders ?? []) as Array<Record<string, unknown>>;
  const lowStock = (data?.lowStock ?? []) as Array<Record<string, unknown>>;

  const counts = (hub?.counts ?? {}) as Record<string, number>;
  const perms = {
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
  const unpublishedDrafts = queues.unpublishedDrafts ?? [];
  const adminLogs = activity.adminLogs ?? [];
  const orderEvents = activity.orderEvents ?? [];

  const totalActionItems = Number(counts.totalActionItems ?? 0);

  async function runQuickAction(key: string, fn: () => Promise<{ success: boolean; error?: { message: string } }>, okMsg: string) {
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      const res = await fn();
      if (!res.success) {
        setError(res.error?.message ?? 'Action failed.');
        return;
      }
      setNotice(okMsg);
      await Promise.all([loadHub(true), loadMetrics()]);
    } finally {
      setBusyKey(null);
    }
  }

  function openShipModal(order: Record<string, any>) {
    const defaults = (hub?.shippingDefaults ?? {}) as Record<string, unknown>;
    setError('');
    setWarning('');
    setShipTarget({
      order,
      lengthCm: String(defaults.defaultParcelLengthCm ?? 30),
      breadthCm: String(defaults.defaultParcelBreadthCm ?? 25),
      heightCm: String(defaults.defaultParcelHeightCm ?? 5),
      weightKg: String(defaults.defaultParcelWeightKg ?? 0.5),
    });
  }

  async function submitShipModal() {
    if (!shipTarget) return;
    const { order, lengthCm, breadthCm, heightCm, weightKg } = shipTarget;
    setBusyKey(`ship:${order.id}`);
    setError('');
    setWarning('');
    setNotice('');
    try {
      const res = await ordersApi.ship(String(order.id), {
        lengthCm: Math.max(1, Number(lengthCm) || 30),
        breadthCm: Math.max(1, Number(breadthCm) || 25),
        heightCm: Math.max(1, Number(heightCm) || 5),
        weightKg: Math.max(0.1, Number(weightKg) || 0.5),
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Shiprocket booking failed.');
        return;
      }
      const d = (res.data ?? {}) as Record<string, any>;
      const awb = d.shiprocketAwb ?? d.trackingNumber ?? 'Assigned';
      const courier = d.courierPartner ?? 'Shiprocket';
      setShipTarget(null);
      if (d.pickupScheduled === false) {
        setWarning(
          `Order #${order.order_number} booked via ${courier} (AWB: ${awb}), but courier pickup needs confirmation in Shiprocket${d.pickupWarning ? `: ${d.pickupWarning}` : '.'}`,
        );
      } else {
        setNotice(
          `Order #${order.order_number} booked via ${courier} (AWB: ${awb}). Courier pickup scheduled and tracking emailed to customer.`,
        );
      }
      await Promise.all([loadHub(true), loadMetrics()]);
    } finally {
      setBusyKey(null);
    }
  }

  const segments = useMemo(
    () =>
      [
        {
          title: 'Live Operations',
          desc: 'Unified action queue & plain-English audit log',
          path: '/operations',
          show: true,
          badge: totalActionItems > 0 ? `${totalActionItems} open` : 'Clear',
          variant: totalActionItems > 0 ? ('warning' as const) : ('success' as const),
        },
        {
          title: 'Orders & Fulfillment',
          desc: 'Confirm, pack, AWBs, invoices & refunds',
          path: '/orders',
          show: hasPermission('orders.read'),
          badge: Number(counts.readyToShip ?? 0) > 0 ? `${counts.readyToShip} to ship` : undefined,
          variant: 'info' as const,
        },
        {
          title: 'Shipping & Courier',
          desc: 'Shiprocket auto-booking & live AWBs',
          path: '/shipping',
          show: hasPermission('orders.read'),
        },
        {
          title: 'Payments & Gateways',
          desc: 'Cashfree / Razorpay verification & payouts',
          path: '/payments',
          show: hasPermission('orders.read'),
        },
        {
          title: 'Returns & Exchanges',
          desc: 'Approve requests, inspect & restock',
          path: '/returns',
          show: hasPermission('returns.manage'),
          badge: Number(counts.pendingReturns ?? 0) > 0 ? `${counts.pendingReturns} active` : undefined,
          variant: 'warning' as const,
        },
        {
          title: 'Disputes & Chargebacks',
          desc: 'Evidence submission & refund resolutions',
          path: '/disputes',
          show: hasPermission('disputes.manage'),
          badge: Number(counts.openDisputes ?? 0) > 0 ? `${counts.openDisputes} open` : undefined,
          variant: 'danger' as const,
        },
        {
          title: 'Products & Pricing',
          desc: 'Catalogue, colour swatches & variant prices',
          path: '/catalog/products',
          show: hasPermission('catalog.read'),
        },
        {
          title: 'Inventory & Waitlist',
          desc: 'Stock counts, reservations & restock alerts',
          path: '/inventory',
          show: hasPermission('inventory.read'),
          badge: Number(counts.lowStock ?? 0) > 0 ? `${counts.lowStock} low` : undefined,
          variant: 'warning' as const,
        },
        {
          title: 'Visual Studio & CMS',
          desc: 'Homepage sections, legal pages & drafts',
          path: '/studio',
          show: hasPermission('cms.read'),
          badge: Number(counts.unpublishedDrafts ?? 0) > 0 ? `${counts.unpublishedDrafts} drafts` : undefined,
          variant: 'info' as const,
        },
        {
          title: 'Customer Reviews',
          desc: 'Moderate ratings & publish official replies',
          path: '/reviews',
          show: hasPermission('reviews.moderate'),
          badge: Number(counts.pendingReviews ?? 0) > 0 ? `${counts.pendingReviews} pending` : undefined,
          variant: 'warning' as const,
        },
        {
          title: 'Concierge Inquiries',
          desc: 'Reply directly to VIP & styling requests',
          path: '/concierge',
          show: hasPermission('inquiries.manage'),
          badge: Number(counts.openInquiries ?? 0) > 0 ? `${counts.openInquiries} open` : undefined,
          variant: 'info' as const,
        },
        {
          title: 'Staff, Roles & Logs',
          desc: 'Permissions, MFA, sessions & security log',
          path: '/security',
          show: hasPermission('staff.manage'),
        },
      ].filter((s) => s.show),
    [counts, hasPermission, totalActionItems],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''}`}
        description="Direct live workspace — manage pending operations, monitor logged admin actions, and oversee store performance from one screen."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 p-1 bg-ink-100 rounded-lg">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                    days === d ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" loading={hubLoading || loading} onClick={() => { loadMetrics(); loadHub(true); }}>
              Refresh Live
            </Button>
            <Button size="sm" onClick={() => navigate('/operations')}>
              Open Live Operations →
            </Button>
          </div>
        }
      />

      {notice && <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />}
      {warning && <AlertBanner variant="warning" message={warning} onDismiss={() => setWarning('')} />}
      {error && <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />}

      {/* Clean Signed-In Admin & Store Pulse Bar */}
      <Card className="p-4 sm:p-5 bg-ink-950 text-white border-ink-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Signed in as {user?.name || user?.email}
              </span>
              <span className="text-xs text-ink-300 uppercase tracking-wider">
                {user?.role?.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-sm text-ink-200 mt-1.5">
              {totalActionItems > 0
                ? `${totalActionItems} live item${totalActionItems === 1 ? '' : 's'} need attention across your store — manage them directly below.`
                : 'All store queues are clear ✓ Your recent admin activity log is visible below without clicking notifications.'}
              {Number(counts.unpublishedDrafts ?? 0) > 0 ? ` · ${counts.unpublishedDrafts} unpublished draft(s).` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                totalActionItems > 0
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
              }`}
            >
              {totalActionItems > 0 ? `${totalActionItems} Action Items Ready` : 'All Queues Clear ✓'}
            </span>
            <Button size="sm" variant="secondary" onClick={() => navigate('/operations')}>
              Live Operations →
            </Button>
          </div>
        </div>
      </Card>

      {/* KPIs */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Total Revenue" value={fmt(overview.totalRevenuePaise ?? 0)} sub={`Last ${days} days`} />
          <KpiCard label="Orders" value={(overview.totalOrders ?? 0).toString()} sub={`Last ${days} days`} />
          <KpiCard
            label="Avg Order Value"
            value={fmt(overview.totalOrders ? Math.round((overview.totalRevenuePaise ?? 0) / (overview.totalOrders as number)) : 0)}
          />
          <KpiCard
            label="Active Products"
            value={(overview.activeProducts ?? 0).toString()}
            sub={`${counts.lowStock ?? lowStock.length} low stock`}
            trend={
              (counts.lowStock ?? lowStock.length) > 0
                ? { value: `${counts.lowStock ?? lowStock.length} need restock`, positive: false }
                : undefined
            }
          />
        </div>
      )}

      {/* Direct Management & Admin Logged Activity Workspace */}
      <Card className="p-0 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-ink-100 flex flex-wrap items-center justify-between gap-3 bg-ink-50/40">
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'actions' as const, label: `Direct Action Desk (${totalActionItems})` },
              { id: 'activity' as const, label: `Admin Activity Log (${adminLogs.length})` },
              { id: 'segments' as const, label: `All Segments (${segments.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setWorkspaceTab(t.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  workspaceTab === t.id
                    ? 'bg-ink-900 text-white shadow-sm'
                    : 'text-ink-600 hover:text-ink-900 hover:bg-ink-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {Number(counts.expiredHolds ?? 0) > 0 && perms.system && (
              <Button
                size="sm"
                variant="outline"
                loading={busyKey === 'reap'}
                onClick={() =>
                  runQuickAction('reap', () => systemApi.reapHolds(), 'Released expired inventory stock holds.')
                }
              >
                Release {counts.expiredHolds} Expired Holds
              </Button>
            )}
            <button
              onClick={() => navigate(workspaceTab === 'activity' ? '/operations?tab=logs' : '/operations')}
              className="text-xs font-medium text-gold-700 hover:text-gold-900"
            >
              Open Full Workspace →
            </button>
          </div>
        </div>

        <div className="p-5">
          {hubLoading && !hub ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : workspaceTab === 'actions' ? (
            totalActionItems === 0 && unpublishedDrafts.length === 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-emerald-950">All Store Operations Healthy ✓</h3>
                      <p className="text-xs text-emerald-800">Every live storefront &amp; fulfilment queue is currently up to date.</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/operations')}>
                      Live Operations →
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {[
                      { label: 'Orders Ready to Ship', to: '/operations?tab=orders' },
                      { label: 'Payments & NDR Checks', to: '/operations?tab=orders' },
                      { label: 'Returns & Disputes', to: '/operations?tab=aftercare' },
                      { label: 'Concierge & Reviews', to: '/operations?tab=clients' },
                      { label: 'Stock & Waitlist', to: '/operations?tab=inventory' },
                      { label: 'Storefront Drafts', to: '/studio' },
                    ].map((pillar) => (
                      <button
                        key={pillar.label}
                        type="button"
                        onClick={() => navigate(pillar.to)}
                        className="px-3 py-2 rounded-lg bg-white border border-emerald-200/80 flex items-center justify-between text-left hover:border-emerald-400 transition-colors"
                      >
                        <span className="font-medium text-ink-800">{pillar.label}</span>
                        <span className="text-[11px] font-semibold text-emerald-700">✓ Clear</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-ink-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-ink-50 border-b border-ink-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-900 uppercase tracking-wider">
                      Recent Admin Activity ({adminLogs.length})
                    </span>
                    <button onClick={() => navigate('/operations?tab=logs')} className="text-xs text-gold-700 font-medium">
                      Full Log →
                    </button>
                  </div>
                  {adminLogs.length === 0 ? (
                    <p className="p-4 text-xs text-ink-500">No admin actions recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-ink-100">
                      {adminLogs.slice(0, 5).map((log, idx) => {
                        const desc = describeAdminAction(log);
                        return (
                          <div key={String(log.id ?? idx)} className="px-4 py-2.5 flex items-center justify-between gap-2 bg-white text-xs">
                            <div className="min-w-0">
                              <p className="font-medium text-ink-900 truncate">{desc.title}</p>
                              <p className="text-[11px] text-ink-500 truncate">
                                By {String(log.admin_name || log.admin_email || 'Admin')}
                              </p>
                            </div>
                            <span className="text-[11px] text-ink-400 shrink-0" title={fmtFullIst(log.created_at)}>
                              {fmtRelativeTime(log.created_at)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Column 1: Orders + Returns/Disputes */}
              <div className="space-y-4">
                {perms.orders && (
                  <div className="rounded-xl border border-ink-200 overflow-hidden">
                    <div className="px-4 py-2.5 bg-ink-50 border-b border-ink-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-900 uppercase tracking-wider">
                        Orders Ready to Fulfill ({readyToShipOrders.length})
                      </span>
                      <button onClick={() => navigate('/operations?tab=orders')} className="text-xs text-gold-700 font-medium">
                        Manage Queue →
                      </button>
                    </div>
                    {readyToShipOrders.length === 0 && pendingOrders.length === 0 ? (
                      <p className="p-4 text-xs text-ink-500">All paid orders have been dispatched.</p>
                    ) : (
                      <div className="divide-y divide-ink-100">
                        {readyToShipOrders.slice(0, 4).map((o) => (
                          <div key={String(o.id)} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => navigate(`/orders/${o.id}`)}
                                  className="text-sm font-semibold text-ink-900 hover:underline"
                                >
                                  #{String(o.order_number)}
                                </button>
                                <Badge variant={statusVariant(String(o.status))}>{humanizeStatus(o.status)}</Badge>
                              </div>
                              <p className="text-xs text-ink-500 truncate">
                                {String(o.shipping_name || o.customer_email || 'Guest')} · {String(o.shipping_city || '—')} ·{' '}
                                {String(o.totalFormatted || fmt(Number(o.total_paise ?? 0)))}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {String(o.status) === 'confirmed' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyKey === `proc:${o.id}`}
                                  tooltip="Optional internal status while packing the parcel. Does not contact Shiprocket."
                                  onClick={() =>
                                    runQuickAction(
                                      `proc:${o.id}`,
                                      () => ordersApi.updateStatus(String(o.id), 'processing', 'Marked Packing in Progress on Dashboard'),
                                      `Order #${o.order_number} marked Packing in Progress.`,
                                    )
                                  }
                                >
                                  Mark &ldquo;Packing&rdquo;
                                </Button>
                              )}
                              <Button
                                size="sm"
                                loading={busyKey === `ship:${o.id}`}
                                onClick={() => openShipModal(o)}
                              >
                                Ship via Shiprocket
                              </Button>
                            </div>
                          </div>
                        ))}
                        {readyToShipOrders.length === 0 &&
                          pendingOrders.slice(0, 3).map((o) => (
                            <div key={String(o.id)} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-amber-50/30">
                              <div className="min-w-0">
                                <button onClick={() => navigate(`/orders/${o.id}`)} className="text-sm font-semibold text-ink-900 hover:underline">
                                  #{String(o.order_number)}
                                </button>
                                <span className="ml-2 text-xs text-ink-500">
                                  {humanizeStatus(o.status)} · {String(o.totalFormatted || fmt(Number(o.total_paise ?? 0)))}
                                </span>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyKey === `rec:${o.id}`}
                                onClick={() =>
                                  runQuickAction(
                                    `rec:${o.id}`,
                                    () => ordersApi.reconcile(String(o.id)),
                                    `Verified payment status for #${o.order_number}.`,
                                  )
                                }
                              >
                                Verify Payment Status
                              </Button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {(perms.returns || perms.disputes) && (
                  <div className="rounded-xl border border-ink-200 overflow-hidden">
                    <div className="px-4 py-2.5 bg-ink-50 border-b border-ink-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-900 uppercase tracking-wider">
                        Returns ({pendingReturns.length}) & Disputes ({openDisputes.length})
                      </span>
                      <button
                        onClick={() => navigate(openDisputes.length > 0 ? '/operations?tab=disputes' : '/operations?tab=returns')}
                        className="text-xs text-gold-700 font-medium"
                      >
                        Handle Directly →
                      </button>
                    </div>
                    {pendingReturns.length === 0 && openDisputes.length === 0 ? (
                      <p className="p-4 text-xs text-ink-500">No open return requests or payment disputes.</p>
                    ) : (
                      <div className="divide-y divide-ink-100">
                        {openDisputes.slice(0, 3).map((d) => (
                          <div key={String(d.id)} className="px-4 py-2.5 flex items-center justify-between gap-2 bg-red-50/40">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-red-900 truncate">
                                Dispute on #{String(d.order_number)} · {fmt(Number(d.amount_paise ?? d.total_paise ?? 0))}
                              </p>
                              <p className="text-[11px] text-red-700 truncate">{String(d.reason || d.status)}</p>
                            </div>
                            <Button size="sm" variant="outline" onClick={() => navigate('/operations?tab=aftercare')}>
                              Resolve
                            </Button>
                          </div>
                        ))}
                        {pendingReturns.slice(0, 3).map((r) => (
                          <div key={String(r.id)} className="px-4 py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-ink-900 truncate">
                                Return #{String(r.order_number)} · <Badge variant={statusVariant(String(r.status))}>{String(r.status)}</Badge>
                              </p>
                              <p className="text-[11px] text-ink-500 truncate">{String(r.reason || r.customer_email || 'Customer return')}</p>
                            </div>
                            <Button size="sm" variant="outline" onClick={() => navigate('/operations?tab=aftercare')}>
                              Review
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Column 2: Concierge, Reviews, Low Stock, Drafts */}
              <div className="space-y-4">
                {(perms.inquiries || perms.reviews) && (
                  <div className="rounded-xl border border-ink-200 overflow-hidden">
                    <div className="px-4 py-2.5 bg-ink-50 border-b border-ink-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-900 uppercase tracking-wider">
                        Concierge ({openInquiries.length}) & Reviews ({pendingReviews.length})
                      </span>
                      <button
                        onClick={() => navigate(openInquiries.length > 0 ? '/operations?tab=inquiries' : '/operations?tab=reviews')}
                        className="text-xs text-gold-700 font-medium"
                      >
                        Moderate All →
                      </button>
                    </div>
                    {openInquiries.length === 0 && pendingReviews.length === 0 ? (
                      <p className="p-4 text-xs text-ink-500">All concierge threads and customer reviews are up to date.</p>
                    ) : (
                      <div className="divide-y divide-ink-100">
                        {openInquiries.slice(0, 3).map((inq) => (
                          <div key={String(inq.id)} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-ink-900 truncate">
                                Concierge: {String(inq.subject || 'Client Inquiry')} · {String(inq.name || inq.email)}
                              </p>
                              <p className="text-[11px] text-ink-500 truncate">{String(inq.message || '')}</p>
                            </div>
                            <div className="flex gap-1.5 shrink-0">
                              <Button size="sm" variant="outline" onClick={() => navigate('/operations?tab=clients')}>
                                Reply
                              </Button>
                              {String(inq.status) === 'new' && (
                                <Button
                                  size="sm"
                                  loading={busyKey === `inq:${inq.id}`}
                                  onClick={() =>
                                    runQuickAction(
                                      `inq:${inq.id}`,
                                      () => inquiriesApi.update(String(inq.id), { status: 'in_progress' }),
                                      'Marked inquiry In Progress.',
                                    )
                                  }
                                >
                                  Claim
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                        {pendingReviews.slice(0, 3).map((rev) => (
                          <div key={String(rev.id)} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-ink-900 truncate">
                                ★{String(rev.rating)} · {String(rev.product_name || 'Product')} — {String(rev.author_name)}
                              </p>
                              <p className="text-[11px] text-ink-500 truncate">{String(rev.title || rev.body || '')}</p>
                            </div>
                            <div className="flex gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                loading={busyKey === `revok:${rev.id}`}
                                onClick={() =>
                                  runQuickAction(
                                    `revok:${rev.id}`,
                                    () => reviewsApi.moderate(String(rev.id), 'approved'),
                                    'Review approved and published to storefront.',
                                  )
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyKey === `revno:${rev.id}`}
                                onClick={() =>
                                  runQuickAction(
                                    `revno:${rev.id}`,
                                    () => reviewsApi.moderate(String(rev.id), 'rejected'),
                                    'Review rejected.',
                                  )
                                }
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {perms.inventory && (
                  <div className="rounded-xl border border-ink-200 overflow-hidden">
                    <div className="px-4 py-2.5 bg-ink-50 border-b border-ink-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-900 uppercase tracking-wider">
                        Immediate Stock Restock ({counts.lowStock ?? lowStockItems.length})
                      </span>
                      <button onClick={() => navigate('/inventory')} className="text-xs text-gold-700 font-medium">
                        Inventory Matrix →
                      </button>
                    </div>
                    {lowStockItems.length === 0 ? (
                      <p className="p-4 text-xs text-ink-500">Every active SKU has healthy stock (&gt;5 units).</p>
                    ) : (
                      <div className="divide-y divide-ink-100">
                        {lowStockItems.slice(0, 4).map((v) => (
                          <div key={String(v.variant_id)} className="px-4 py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-ink-900 truncate">{String(v.product_name)}</p>
                              <p className="text-[11px] text-ink-500">
                                {String(v.sku)} · {String(v.color_name || '—')} / {String(v.size || '—')} · Net:{' '}
                                <strong className={Number(v.net_available) <= 0 ? 'text-red-600' : 'text-amber-700'}>
                                  {Number(v.net_available)}
                                </strong>
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyKey === `stk:${v.variant_id}`}
                              onClick={() =>
                                runQuickAction(
                                  `stk:${v.variant_id}`,
                                  () => inventoryApi.adjust(String(v.variant_id), 10, 'Dashboard quick +10 restock'),
                                  `Added +10 units to ${v.sku}.`,
                                )
                              }
                            >
                              +10 Stock
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {perms.cms && unpublishedDrafts.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-amber-900">
                        {unpublishedDrafts.length} Unpublished Draft{unpublishedDrafts.length === 1 ? '' : 's'}
                      </p>
                      <p className="text-[11px] text-amber-800">{unpublishedDrafts.map((d) => d.title).slice(0, 2).join(' · ')}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate(String(unpublishedDrafts[0].href))}>
                      Review & Publish
                    </Button>
                  </div>
                )}
              </div>
            </div>
            )
          ) : workspaceTab === 'activity' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setActivityFeed('admin')}
                    className={`px-3 py-1 rounded-md text-xs font-medium border ${
                      activityFeed === 'admin'
                        ? 'bg-ink-900 text-white border-ink-900'
                        : 'bg-white text-ink-600 border-ink-200 hover:bg-ink-50'
                    }`}
                  >
                    Admin Staff Audit ({adminLogs.length})
                  </button>
                  <button
                    onClick={() => setActivityFeed('orders')}
                    className={`px-3 py-1 rounded-md text-xs font-medium border ${
                      activityFeed === 'orders'
                        ? 'bg-ink-900 text-white border-ink-900'
                        : 'bg-white text-ink-600 border-ink-200 hover:bg-ink-50'
                    }`}
                  >
                    Order & Payment Audit ({orderEvents.length})
                  </button>
                </div>
                <button
                  onClick={() => navigate('/operations?tab=logs')}
                  className="text-xs text-gold-700 hover:text-gold-900 font-medium"
                >
                  Open Complete Searchable Audit Logs →
                </button>
              </div>

              {activityFeed === 'admin' ? (
                adminLogs.length === 0 ? (
                  <p className="text-xs text-ink-500 py-6 text-center">No admin audit logs recorded yet.</p>
                ) : (
                  <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 overflow-hidden">
                    {adminLogs.slice(0, 10).map((log) => {
                      const desc = describeAdminAction(log);
                      return (
                        <div key={String(log.id)} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-white">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="info">{desc.badge}</Badge>
                              <span className="text-xs font-semibold text-ink-900">{desc.title}</span>
                              <span className="text-xs text-ink-500">
                                by {String(log.admin_name || log.admin_email || log.admin_id || 'Admin')}
                              </span>
                            </div>
                            {Boolean(log.metadata) && (
                              <p className="text-[11px] text-ink-500 truncate mt-0.5">{summarizeMeta(log.metadata)}</p>
                            )}
                          </div>
                          <span className="text-[11px] text-ink-400 shrink-0" title={fmtFullIst(log.created_at)}>
                            {fmtRelativeTime(log.created_at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : orderEvents.length === 0 ? (
                <p className="text-xs text-ink-500 py-6 text-center">No order events recorded yet.</p>
              ) : (
                <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 overflow-hidden">
                  {orderEvents.slice(0, 10).map((ev) => (
                    <div key={String(ev.id)} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-white">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => navigate(`/orders/${ev.order_id}`)}
                            className="text-xs font-semibold text-ink-900 hover:underline"
                          >
                            #{String(ev.order_number || String(ev.order_id).slice(0, 8))}
                          </button>
                          <Badge variant="default">{humanizeStatus(ev.action)}</Badge>
                          {Boolean(ev.performed_by) && <span className="text-xs text-ink-500">by {String(ev.performed_by)}</span>}
                        </div>
                        {Boolean(ev.detail) && <p className="text-[11px] text-ink-600 truncate mt-0.5">{String(ev.detail)}</p>}
                      </div>
                      <span className="text-[11px] text-ink-400 shrink-0" title={fmtFullIst(ev.created_at)}>
                        {fmtRelativeTime(ev.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {segments.map((seg) => (
                <button
                  key={seg.path}
                  onClick={() => navigate(seg.path)}
                  className="text-left p-4 rounded-xl border border-ink-200 hover:border-gold-400 hover:bg-gold-50/20 transition-all group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-ink-900 group-hover:text-gold-800">{seg.title}</span>
                    {seg.badge && <Badge variant={seg.variant ?? 'default'}>{seg.badge}</Badge>}
                  </div>
                  <p className="text-xs text-ink-500 mt-1 leading-relaxed">{seg.desc}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue Chart */}
        <Card className="lg:col-span-2 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-ink-900">Revenue</h2>
              <p className="text-xs text-ink-500">Daily revenue over {days} days</p>
            </div>
            <span className="text-xs font-medium text-gold-600">{fmt(overview.totalRevenuePaise ?? 0)}</span>
          </div>
          {loading ? <Skeleton className="h-28" /> : <BarChart data={revenue} days={days} />}
        </Card>

        {/* Quick Actions */}
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-ink-900 mb-4">Fast Launch</h2>
          <div className="space-y-1.5">
            {[
              { label: 'Live Operations & Logs', path: '/operations', color: 'text-ink-900' },
              { label: 'Orders & Shiprocket', path: '/orders', color: 'text-blue-600' },
              { label: 'Payments & Refunds', path: '/payments', color: 'text-emerald-600' },
              { label: 'Inventory & Restock', path: '/inventory', color: 'text-amber-600' },
              { label: 'Visual Studio & CMS', path: '/studio', color: 'text-gold-600' },
              { label: 'Brand & Storefront Identity', path: '/brand', color: 'text-ink-600' },
            ].map((a) => (
              <button
                key={a.path}
                onClick={() => navigate(a.path)}
                className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-ink-50 transition-colors group text-left"
              >
                <span className={`text-sm font-medium ${a.color}`}>{a.label}</span>
                <svg
                  className="w-4 h-4 text-ink-400 group-hover:text-ink-600 transition-colors"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Orders */}
        <Card className="p-0 overflow-hidden">
          <div className="p-5 border-b border-ink-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-900">Recent Orders</h2>
            <button onClick={() => navigate('/orders')} className="text-xs text-gold-600 hover:text-gold-800 font-medium">
              View all →
            </button>
          </div>
          {loading ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8" />
              ))}
            </div>
          ) : recentOrders.length === 0 ? (
            <p className="p-6 text-sm text-ink-400 text-center">No orders yet</p>
          ) : (
            <div className="divide-y divide-ink-100">
              {recentOrders.slice(0, 5).map((o, i) => (
                <div
                  key={i}
                  className="px-5 py-3 flex items-center justify-between hover:bg-ink-50 cursor-pointer transition-colors"
                  onClick={() => navigate(`/orders/${o.id}`)}
                >
                  <div>
                    <p className="text-sm font-medium text-ink-900">
                      {(o.order_number as string) ?? (o.display_id as string) ?? (o.id as string)?.slice(0, 8)}
                    </p>
                    <p className="text-xs text-ink-400">{(o.customer_email as string) ?? 'Guest'}</p>
                  </div>
                  <div className="text-right">
                    <Badge variant={statusVariant(o.status as string)}>{humanizeStatus(o.status)}</Badge>
                    <p className="text-xs text-ink-500 mt-1">{fmt((o.total_paise as number) ?? 0)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Low Stock */}
        <Card className="p-0 overflow-hidden">
          <div className="p-5 border-b border-ink-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-900">Low Stock Alerts</h2>
            <button onClick={() => navigate('/inventory')} className="text-xs text-gold-600 hover:text-gold-800 font-medium">
              View all →
            </button>
          </div>
          {loading ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8" />
              ))}
            </div>
          ) : lowStock.length === 0 ? (
            <p className="p-6 text-sm text-ink-400 text-center">All inventory levels are healthy ✓</p>
          ) : (
            <div className="divide-y divide-ink-100">
              {lowStock.map((v, i) => (
                <div key={i} className="px-5 py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-ink-900">{(v.product_name as string) ?? 'Unknown'}</p>
                    <p className="text-xs text-ink-400">
                      {v.sku as string} · {v.color as string} · {v.size as string}
                    </p>
                  </div>
                  <Badge variant={(v.stock as number) === 0 ? 'danger' : 'warning'}>{v.stock as number} left</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Top Products */}
        {topProducts.length > 0 && (
          <Card className="p-0 overflow-hidden lg:col-span-2">
            <div className="p-5 border-b border-ink-100">
              <h2 className="text-sm font-semibold text-ink-900">Top Products</h2>
              <p className="text-xs text-ink-500 mt-0.5">By revenue in last {days} days</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-ink-50 border-b border-ink-100">
                    {['#', 'Product', 'Units Sold', 'Revenue'].map((h) => (
                      <th key={h} className="text-left py-2.5 px-5 text-xs font-semibold text-ink-500 uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {topProducts.slice(0, 5).map((p, i) => (
                    <tr key={i} className="hover:bg-ink-50/50 transition-colors">
                      <td className="py-3 px-5 text-xs font-bold text-ink-400">#{i + 1}</td>
                      <td className="py-3 px-5 font-medium text-ink-900">{p.name as string}</td>
                      <td className="py-3 px-5 text-ink-600">{p.units_sold as number}</td>
                      <td className="py-3 px-5 text-ink-900 font-medium">{fmt((p.revenue_paise as number) ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {/* Guided Shiprocket Pickup Confirmation Modal */}
      <Modal
        open={Boolean(shipTarget)}
        onClose={() => setShipTarget(null)}
        title={`Ship Order #${shipTarget?.order.order_number ?? ''} via Shiprocket`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setShipTarget(null)}>Cancel</Button>
            <Button
              loading={Boolean(shipTarget && busyKey === `ship:${shipTarget.order.id}`)}
              onClick={submitShipModal}
            >
              Confirm &amp; Schedule Courier Pickup
            </Button>
          </>
        }
      >
        {shipTarget && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-ink-50 border border-ink-200 text-xs space-y-1">
              <p className="font-semibold text-ink-900">
                {String(shipTarget.order.shipping_name || 'Customer')} — {String(shipTarget.order.shipping_city || '—')}
              </p>
              <p className="text-ink-500">
                Order Total: {String(shipTarget.order.totalFormatted || fmt(Number(shipTarget.order.total_paise ?? 0)))}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-950 space-y-1">
              <p className="font-semibold">What happens automatically:</p>
              <ul className="list-disc pl-4 space-y-0.5 text-emerald-900">
                <li>Creates the order inside your Shiprocket dashboard</li>
                <li>Assigns a courier partner &amp; AWB tracking code</li>
                <li>Schedules courier pickup at your primary Shiprocket pickup address</li>
                <li>Emails tracking directly to the customer</li>
              </ul>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input
                label="Length (cm)"
                type="number"
                value={shipTarget.lengthCm}
                onChange={(e) => setShipTarget((s) => (s ? { ...s, lengthCm: e.target.value } : null))}
              />
              <Input
                label="Breadth (cm)"
                type="number"
                value={shipTarget.breadthCm}
                onChange={(e) => setShipTarget((s) => (s ? { ...s, breadthCm: e.target.value } : null))}
              />
              <Input
                label="Height (cm)"
                type="number"
                value={shipTarget.heightCm}
                onChange={(e) => setShipTarget((s) => (s ? { ...s, heightCm: e.target.value } : null))}
              />
              <Input
                label="Weight (kg)"
                type="number"
                step="0.1"
                value={shipTarget.weightKg}
                onChange={(e) => setShipTarget((s) => (s ? { ...s, weightKg: e.target.value } : null))}
              />
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
