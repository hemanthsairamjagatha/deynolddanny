import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, Card, DataTable, Button, Badge, statusVariant, Spinner, Tabs, SearchBar, EmptyState, Modal, AlertBanner } from '../../components/ui';
import type { Column } from '../../components/ui';
import { orders as ordersApi } from '../../lib/api';
import { humanizeStatus } from '../../lib/formatAudit';

interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totalPaise: number;
  refundedPaise: number;
  shippingName: string;
  shippingCity: string;
  courierPartner?: string | null;
  trackingNumber?: string | null;
  shiprocketAwb?: string | null;
  createdAt: string;
}

const STATUS_TABS = [
  { id: 'all', label: 'All Orders' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'processing', label: 'Processing' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function OrdersListPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [trackModal, setTrackModal] = useState<{
    orderId: string;
    orderNumber: string;
    loading: boolean;
    data: Record<string, any> | null;
    error: string | null;
  } | null>(null);

  async function openTrackModal(row: AdminOrderRow) {
    setTrackModal({
      orderId: row.id,
      orderNumber: row.orderNumber,
      loading: true,
      data: null,
      error: null,
    });
    try {
      const res = await ordersApi.track(row.id);
      if (res.success && res.data) {
        setTrackModal({
          orderId: row.id,
          orderNumber: row.orderNumber,
          loading: false,
          data: res.data,
          error: null,
        });
      } else {
        setTrackModal({
          orderId: row.id,
          orderNumber: row.orderNumber,
          loading: false,
          data: null,
          error: res.error?.message ?? 'Unable to load tracking.',
        });
      }
    } catch {
      setTrackModal({
        orderId: row.id,
        orderNumber: row.orderNumber,
        loading: false,
        data: null,
        error: 'Network error loading live tracking.',
      });
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  async function load() {
    setLoading(true);
    try {
      const res = await ordersApi.list({
        status: tab === 'all' ? undefined : tab,
        search: debouncedSearch || undefined,
        page,
        limit: 20,
      });
      const raw = (res.data ?? {}) as { items?: AdminOrderRow[]; total?: number; totalPages?: number };
      const rows = Array.isArray(raw.items) ? raw.items : [];
      setData(rows);
      setTotal(Number(raw.total ?? rows.length));
      setTotalPages(Math.max(1, Number(raw.totalPages ?? 1)));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { setPage(1); }, [tab]);
  useEffect(() => { load(); }, [tab, page, debouncedSearch]);

  const fmt = (paise: number) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const filtered = data;

  const columns: Column<AdminOrderRow>[] = [
    {
      key: 'orderNumber',
      header: 'Order',
      render: (r) => <span className="font-mono font-semibold text-ink-900">#{r.orderNumber}</span>,
    },
    {
      key: 'customer',
      header: 'Recipient',
      render: (r) => (
        <div>
          <p className="text-ink-900 font-medium">{r.shippingName || '—'}</p>
          <p className="text-xs text-ink-400">{r.shippingCity || ''}</p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date',
      render: (r) => (
        <span className="text-ink-500 text-xs">
          {new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
        </span>
      ),
    },
    { key: 'status', header: 'Fulfilment', render: (r) => <Badge variant={statusVariant(r.status)}>{humanizeStatus(r.status)}</Badge> },
    { key: 'paymentStatus', header: 'Payment', render: (r) => <Badge variant={statusVariant(r.paymentStatus)}>{humanizeStatus(r.paymentStatus)}</Badge> },
    {
      key: 'tracking',
      header: 'Tracking',
      render: (r) => {
        const awb = r.shiprocketAwb || r.trackingNumber;
        return awb ? (
          <div>
            <p className="text-xs font-medium text-ink-800">{r.courierPartner || 'Courier'}</p>
            <code className="text-[11px] font-mono text-ink-500">{awb}</code>
          </div>
        ) : (
          <span className="text-xs text-ink-400">—</span>
        );
      },
    },
    {
      key: 'total',
      header: 'Total',
      render: (r) => (
        <div className="text-right">
          <p className="font-semibold text-ink-900">{fmt(r.totalPaise)}</p>
          {r.refundedPaise > 0 && <p className="text-[11px] text-red-600">Refunded {fmt(r.refundedPaise)}</p>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          {(r.trackingNumber || r.shiprocketAwb) && (
            <Button size="sm" variant="outline" onClick={() => openTrackModal(r)}>Track</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${r.id}`)}>Manage →</Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description={`${total} orders total`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/shipping')}>
              Shipping &amp; Pickup →
            </Button>
            <Button variant="outline" onClick={() => navigate('/payments')}>
              Payments Desk →
            </Button>
          </div>
        }
      />
      <div className="flex flex-col sm:flex-row gap-3">
        <Tabs active={tab} onChange={(t) => setTab(t)} tabs={STATUS_TABS} />
        <div className="ml-auto">
          <SearchBar value={search} onChange={setSearch} placeholder="Search order #, recipient, AWB…" />
        </div>
      </div>
      <Card padding={false}>
        {loading ? (
          <div className="flex justify-center py-16"><Spinner /></div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No orders found" description="Orders will appear here once customers begin placing them." />
        ) : (
          <>
            <DataTable columns={columns} data={filtered} onRowClick={(r) => navigate(`/orders/${r.id}`)} />
            <div className="flex justify-between items-center px-4 py-3 border-t border-ink-100">
              <span className="text-sm text-ink-500">Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</Button>
                <Button size="sm" variant="ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next →</Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Quick Live Package Tracking Modal */}
      <Modal
        open={Boolean(trackModal)}
        onClose={() => setTrackModal(null)}
        title={`Live Package Tracking — #${trackModal?.orderNumber ?? ''}`}
        wide
      >
        {trackModal?.loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : trackModal?.error ? (
          <AlertBanner variant="error" message={trackModal.error} />
        ) : trackModal?.data ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-ink-50 p-3.5 rounded-xl border border-ink-100 text-xs">
              <div><p className="text-ink-500">Courier</p><p className="font-semibold text-ink-900">{String(trackModal.data.courierName ?? '—')}</p></div>
              <div><p className="text-ink-500">AWB</p><p className="font-mono font-semibold text-ink-900">{String(trackModal.data.awbCode ?? '—')}</p></div>
              <div><p className="text-ink-500">Current Status</p><p className="font-semibold text-ink-900">{String(trackModal.data.currentStatus ?? '—')}</p></div>
            </div>
            {Boolean(trackModal.data.note) && (
              <AlertBanner variant="info" message={String(trackModal.data.note)} />
            )}
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {((trackModal.data.activityHistory as Array<Record<string, string>>) ?? []).length === 0 ? (
                <p className="text-xs text-ink-500">No courier scan events yet.</p>
              ) : (
                ((trackModal.data.activityHistory as Array<Record<string, string>>) ?? []).map((act, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg border border-ink-100 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-ink-900">{act.activity || act.status}</span>
                      <span className="text-ink-400">{act.date}</span>
                    </div>
                    {act.location && <p className="text-ink-500 mt-0.5">{act.location}</p>}
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
              <Button variant="ghost" onClick={() => setTrackModal(null)}>Close</Button>
              <Button onClick={() => {
                const targetId = trackModal.orderId;
                setTrackModal(null);
                navigate(`/orders/${targetId}`);
              }}>
                Open Order Detail →
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
