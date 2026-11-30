import { useEffect, useMemo, useState } from 'react';
import {
  PageHeader,
  Card,
  KpiCard,
  DataTable,
  Button,
  Badge,
  statusVariant,
  Modal,
  ConfirmModal,
  AlertBanner,
  Input,
  Select,
  SearchBar,
  Tabs,
  Spinner,
  InfoTooltip,
  EmptyState,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { coupons as couponsApi } from '../../lib/api';
import type { Coupon } from '../../lib/types';

interface CouponRow extends Coupon {
  active_redemption_count: number;
  total_redemption_records: number;
}

interface RedemptionRecord {
  id: string;
  order_id: string;
  order_number?: string;
  customer_email?: string;
  customer_name?: string;
  discount_paise: number;
  total_paise?: number;
  payment_status?: string;
  status: string;
  created_at: string;
}

interface CouponForm {
  code: string;
  discount_type: 'flat' | 'percent';
  discount_value: string;
  min_order_rupees: string;
  max_discount_rupees: string;
  max_uses: string;
  expires_at: string;
  is_active: boolean;
  is_public: boolean;
}

const emptyForm: CouponForm = {
  code: '',
  discount_type: 'percent',
  discount_value: '10',
  min_order_rupees: '',
  max_discount_rupees: '',
  max_uses: '',
  expires_at: '',
  is_active: true,
  is_public: false,
};

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isCouponExpired(c: CouponRow): boolean {
  if (!c.expires_at) return false;
  const ts = new Date(c.expires_at).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

function isCouponExhausted(c: CouponRow): boolean {
  return c.max_uses != null && c.max_uses > 0 && (c.used_count ?? 0) >= c.max_uses;
}

export default function CouponsPage() {
  const [list, setList] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CouponRow | null>(null);
  const [form, setForm] = useState<CouponForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<CouponRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [redemptionModal, setRedemptionModal] = useState<{ coupon: CouponRow; items: RedemptionRecord[]; loading: boolean } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await couponsApi.list();
      if (!res.success) {
        setPageError(res.error?.message ?? 'Failed to load coupons.');
        return;
      }
      const raw = res.data as unknown;
      const arr = (Array.isArray(raw)
        ? raw
        : ((raw as { items?: Record<string, unknown>[]; coupons?: Record<string, unknown>[] })?.items ??
          (raw as { coupons?: Record<string, unknown>[] })?.coupons ??
          [])) as Record<string, unknown>[];
      setList(
        arr.map((c) => {
          const rawType = String(c.discount_type ?? c.discountType ?? 'percentage');
          const normType: 'flat' | 'percent' = rawType === 'fixed_amount' || rawType === 'flat' ? 'flat' : 'percent';
          return {
            id: String(c.id ?? ''),
            code: String(c.code ?? ''),
            discount_type: normType,
            discount_value: Number(c.discount_value ?? c.discountValue ?? 0),
            min_order_paise: c.min_order_paise != null ? Number(c.min_order_paise) : null,
            max_discount_paise: c.max_discount_paise != null ? Number(c.max_discount_paise) : null,
            max_uses: c.usage_limit != null ? Number(c.usage_limit) : (c.max_uses != null ? Number(c.max_uses) : null),
            used_count: Number(c.used_count ?? 0),
            expires_at: c.expires_at ? String(c.expires_at) : null,
            is_active: Number(c.is_active ?? 1),
            is_public: Number(c.is_public ?? c.isPublic ?? 0),
            active_redemption_count: Number(c.active_redemption_count ?? c.used_count ?? 0),
            total_redemption_records: Number(c.total_redemption_records ?? 0),
          };
        }),
      );
    } catch (e: unknown) {
      setPageError(e instanceof Error ? e.message : 'Failed to load coupons.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const active = list.filter((c) => Boolean(c.is_active) && !isCouponExpired(c) && !isCouponExhausted(c)).length;
    const expired = list.filter((c) => isCouponExpired(c)).length;
    const inactive = list.filter((c) => !c.is_active && !isCouponExpired(c)).length;
    const totalUses = list.reduce((sum, c) => sum + (c.used_count ?? 0), 0);
    return { total: list.length, active, expired, inactive, totalUses };
  }, [list]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (q && !c.code.toLowerCase().includes(q)) return false;
      const exp = isCouponExpired(c);
      if (tab === 'active') return Boolean(c.is_active) && !exp && !isCouponExhausted(c);
      if (tab === 'inactive') return !c.is_active && !exp;
      if (tab === 'expired') return exp || isCouponExhausted(c);
      return true;
    });
  }, [list, tab, search]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(c: CouponRow) {
    setEditing(c);
    setForm({
      code: c.code,
      discount_type: c.discount_type,
      discount_value: c.discount_type === 'flat' ? String((c.discount_value ?? 0) / 100) : String(c.discount_value ?? 0),
      min_order_rupees: c.min_order_paise ? String(c.min_order_paise / 100) : '',
      max_discount_rupees: c.max_discount_paise ? String(c.max_discount_paise / 100) : '',
      max_uses: c.max_uses ? String(c.max_uses) : '',
      expires_at: toLocalDateTimeInput(c.expires_at),
      is_active: Boolean(c.is_active),
      is_public: Boolean(c.is_public),
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave() {
    setFormError('');
    setPageError('');
    const code = form.code.trim().toUpperCase();
    if (code.length < 3 || !/^[A-Z0-9_-]+$/.test(code)) {
      setFormError('Coupon code must be at least 3 characters using A-Z, 0-9, hyphens, or underscores.');
      return;
    }
    const valNum = Number(form.discount_value);
    if (Number.isNaN(valNum) || valNum <= 0) {
      setFormError('Discount value must be greater than 0.');
      return;
    }
    if (form.discount_type === 'percent' && valNum > 100) {
      setFormError('Percentage cannot exceed 100%.');
      return;
    }
    const minRupees = form.min_order_rupees.trim() ? Number(form.min_order_rupees) : 0;
    if (Number.isNaN(minRupees) || minRupees < 0) {
      setFormError('Minimum order must be 0 or greater.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code,
        discountType: form.discount_type === 'flat' ? 'fixed_amount' : 'percentage',
        discountValue: form.discount_type === 'flat' ? Math.round(valNum * 100) : Math.round(valNum),
        minOrderPaise: Math.round(minRupees * 100),
        maxDiscountPaise:
          form.discount_type === 'percent' && form.max_discount_rupees.trim()
            ? Math.round(Number(form.max_discount_rupees) * 100)
            : null,
        usageLimit: form.max_uses.trim() ? Number(form.max_uses) : null,
        expiresAt: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        isActive: Boolean(form.is_active),
        isPublic: Boolean(form.is_public),
      };
      const res = editing ? await couponsApi.update(editing.id, payload) : await couponsApi.create(payload);
      if (!res.success) {
        setFormError(res.error?.message ?? 'Failed to save coupon.');
        return;
      }
      setModalOpen(false);
      setNotice(editing ? `Coupon ${code} updated.` : `Coupon ${code} created.`);
      await load();
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : 'Failed to save coupon');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(c: CouponRow) {
    setPageError('');
    setNotice('');
    setBusyId(c.id);
    try {
      const nextActive = !c.is_active;
      const res = await couponsApi.update(c.id, { isActive: nextActive });
      if (!res.success) {
        setPageError(res.error?.message ?? `Failed to update ${c.code}.`);
        return;
      }
      const expWarning =
        nextActive && isCouponExpired(c)
          ? ' Note: its expiry date is in the past — click Edit to extend the expiry date so customers can apply it.'
          : '';
      setNotice(`Coupon ${c.code} ${nextActive ? 'activated' : 'paused'}.${expWarning}`);
      await load();
    } catch (e: unknown) {
      setPageError(e instanceof Error ? e.message : `Failed to update ${c.code}.`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(c: CouponRow) {
    setPageError('');
    setNotice('');
    setBusyId(c.id);
    try {
      const res = await couponsApi.duplicate(c.id);
      if (!res.success) {
        setPageError(res.error?.message ?? `Failed to duplicate ${c.code}.`);
        return;
      }
      const newCode = (res.data as Record<string, unknown> | undefined)?.code ?? `${c.code}_COPY`;
      setNotice(`Duplicated ${c.code} as ${String(newCode)} (paused until you activate it).`);
      await load();
    } catch (e: unknown) {
      setPageError(e instanceof Error ? e.message : `Failed to duplicate ${c.code}.`);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(force: boolean) {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError('');
    setNotice('');
    try {
      const res = await couponsApi.delete(deleteTarget.id, force);
      if (!res.success) {
        setPageError(res.error?.message ?? `Failed to delete ${deleteTarget.code}.`);
        return;
      }
      const deletedCode = deleteTarget.code;
      setDeleteTarget(null);
      setNotice(`Coupon ${deletedCode} permanently deleted.`);
      await load();
    } catch (e: unknown) {
      setPageError(e instanceof Error ? e.message : `Failed to delete ${deleteTarget.code}.`);
    } finally {
      setDeleting(false);
    }
  }

  async function deactivateFromDeleteModal() {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError('');
    setNotice('');
    try {
      const res = await couponsApi.update(deleteTarget.id, { isActive: false });
      if (!res.success) {
        setPageError(res.error?.message ?? `Failed to deactivate ${deleteTarget.code}.`);
        return;
      }
      const code = deleteTarget.code;
      setDeleteTarget(null);
      setNotice(`Coupon ${code} deactivated while preserving historical redemption metrics.`);
      await load();
    } finally {
      setDeleting(false);
    }
  }

  async function openRedemptions(c: CouponRow) {
    setRedemptionModal({ coupon: c, items: [], loading: true });
    try {
      const res = await couponsApi.redemptions(c.id);
      if (!res.success) {
        setPageError(res.error?.message ?? 'Failed to load redemptions.');
        setRedemptionModal(null);
        return;
      }
      setRedemptionModal({
        coupon: c,
        items: (res.data?.items ?? []) as unknown as RedemptionRecord[],
        loading: false,
      });
    } catch (e: unknown) {
      setPageError(e instanceof Error ? e.message : 'Failed to load redemptions.');
      setRedemptionModal(null);
    }
  }

  function copyCode(code: string) {
    navigator.clipboard?.writeText(code).then(
      () => setNotice(`Copied "${code}" to clipboard.`),
      () => setNotice(`Coupon code: ${code}`),
    );
  }

  const fmtInr = (paise: number | null) =>
    paise ? `₹${(paise / 100).toLocaleString('en-IN')}` : '—';

  const columns: Column<CouponRow & Record<string, unknown>>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (r) => (
        <div className="flex items-center gap-2">
          <code className="font-mono font-semibold text-ink-900 bg-ink-100 px-2 py-0.5 rounded">{r.code}</code>
          <button
            type="button"
            onClick={() => copyCode(r.code)}
            title="Copy coupon code"
            className="text-[11px] text-ink-400 hover:text-ink-900 transition-colors"
          >
            Copy
          </button>
        </div>
      ),
    },
    {
      key: 'discount',
      header: 'Benefit',
      render: (r) => (
        <span className="font-medium text-ink-900">
          {r.discount_type === 'percent'
            ? `${r.discount_value}% off${r.max_discount_paise ? ` (up to ${fmtInr(r.max_discount_paise)})` : ''}`
            : `${fmtInr(r.discount_value)} off`}
        </span>
      ),
    },
    { key: 'min_order', header: 'Min Order', render: (r) => <span className="text-ink-600">{fmtInr(r.min_order_paise)}</span> },
    {
      key: 'uses',
      header: 'Redemptions',
      render: (r) => (
        <button
          type="button"
          onClick={() => openRedemptions(r)}
          className="text-ink-700 hover:text-gold-700 underline decoration-dotted underline-offset-2 text-xs font-medium"
          title="Inspect redemption history"
        >
          {r.used_count ?? 0} / {r.max_uses ?? '∞'}
        </button>
      ),
    },
    {
      key: 'expires_at',
      header: 'Expires',
      render: (r) => {
        const exp = isCouponExpired(r);
        return (
          <span className={`text-xs ${exp ? 'text-red-600 font-medium' : 'text-ink-500'}`}>
            {r.expires_at
              ? new Date(r.expires_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
              : 'Never'}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => {
        if (isCouponExpired(r)) return <Badge variant="danger">Expired</Badge>;
        if (isCouponExhausted(r)) return <Badge variant="warning">Limit Reached</Badge>;
        return <Badge variant={r.is_active ? 'success' : 'default'}>{r.is_active ? 'Active' : 'Inactive'}</Badge>;
      },
    },
    {
      key: 'visibility',
      header: 'Visibility',
      render: (r) => (
        <Badge variant={r.is_public ? 'gold' : 'default'}>
          {r.is_public ? 'Public' : 'Private'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="flex justify-end gap-1.5 flex-wrap">
          <Button size="sm" variant="ghost" loading={busyId === r.id} onClick={() => handleToggle(r)}>
            {r.is_active ? 'Pause' : 'Activate'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
            Edit
          </Button>
          <Button size="sm" variant="ghost" loading={busyId === r.id} onClick={() => handleDuplicate(r)}>
            Clone
          </Button>
          <Button size="sm" variant="danger" onClick={() => setDeleteTarget(r)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const deleteHasHistory = Boolean(
    deleteTarget && Math.max(deleteTarget.active_redemption_count ?? 0, deleteTarget.used_count ?? 0) > 0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promotions & Coupons"
        description="Create server-validated discount codes with minimum order rules, redemption caps, audit history, and scheduled expiry."
        feedback={
          pageError
            ? { type: 'error', message: pageError, onDismiss: () => setPageError('') }
            : notice
              ? { type: 'success', message: notice, onDismiss: () => setNotice('') }
              : null
        }
        actions={<Button onClick={openCreate}>+ New Coupon</Button>}
      />

      <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />
      <AlertBanner variant="error" message={pageError} onDismiss={() => setPageError('')} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Coupons" value={stats.total} />
        <KpiCard label="Active & Live" value={stats.active} />
        <KpiCard label="Expired / Paused" value={stats.expired + stats.inactive} sub={`${stats.expired} expired · ${stats.inactive} paused`} />
        <KpiCard label="Total Redemptions" value={stats.totalUses} />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { id: 'all', label: 'All', count: stats.total },
            { id: 'active', label: 'Active', count: stats.active },
            { id: 'inactive', label: 'Inactive', count: stats.inactive },
            { id: 'expired', label: 'Expired', count: stats.expired },
          ]}
        />
        <div className="sm:ml-auto w-full sm:w-64">
          <SearchBar value={search} onChange={setSearch} placeholder="Filter by code…" />
        </div>
      </div>

      <Card padding={false}>
        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title={list.length === 0 ? 'No coupons configured' : 'No matching coupons'}
            description={
              list.length === 0
                ? 'Launch a private client discount or seasonal promotion code.'
                : 'Try switching tabs or clearing the search filter.'
            }
            action={list.length === 0 ? <Button onClick={openCreate}>Create Coupon</Button> : undefined}
          />
        ) : (
          <DataTable columns={columns} data={filtered as (CouponRow & Record<string, unknown>)[]} />
        )}
      </Card>

      {/* Create / Edit Coupon Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Coupon — ${editing.code}` : 'Create Promotional Coupon'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={handleSave}>
              {editing ? 'Save Changes' : 'Create Coupon'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Coupon Code"
            tooltip="Unique code customers enter at checkout. Automatically normalised to UPPERCASE."
            value={form.code}
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
            placeholder="DEYNOLD DANNY15"
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Discount Type"
              tooltip="Flat = fixed INR amount off; Percent = percentage of eligible order subtotal."
              value={form.discount_type}
              onChange={(e) => setForm((f) => ({ ...f, discount_type: e.target.value as 'flat' | 'percent' }))}
              options={[
                { value: 'percent', label: 'Percentage (%)' },
                { value: 'flat', label: 'Flat Amount (₹)' },
              ]}
            />
            <Input
              label={form.discount_type === 'flat' ? 'Amount Off (₹)' : 'Percentage Off (%)'}
              tooltip="For flat discounts enter whole Rupees; for percent enter 1 to 100."
              type="number"
              value={form.discount_value}
              onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
            />
          </div>
          {form.discount_type === 'percent' && (
            <Input
              label="Maximum Discount Cap (₹, optional)"
              tooltip="Caps the maximum Rupee discount granted by this percentage code."
              type="number"
              value={form.max_discount_rupees}
              onChange={(e) => setForm((f) => ({ ...f, max_discount_rupees: e.target.value }))}
              placeholder="e.g. 2500 (leave blank for no cap)"
            />
          )}
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Minimum Order (₹)"
              tooltip="Minimum bag total in Rupees required before this coupon can be applied."
              type="number"
              value={form.min_order_rupees}
              onChange={(e) => setForm((f) => ({ ...f, min_order_rupees: e.target.value }))}
              placeholder="e.g. 5000"
            />
            <Input
              label="Max Redemptions"
              tooltip="Total global uses allowed. Leave blank for unlimited redemptions."
              type="number"
              value={form.max_uses}
              onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))}
              placeholder="Unlimited"
            />
          </div>
          <Input
            label="Expiry Date & Time (Local)"
            tooltip="Coupon automatically expires after this timestamp. Leave blank for no expiry."
            type="datetime-local"
            value={form.expires_at}
            onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm text-ink-800 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              className="rounded text-gold-600 focus:ring-gold-400"
            />
            Active immediately
            <InfoTooltip text="Inactive coupons are rejected at checkout while preserving usage records." />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-800 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_public}
              onChange={(e) => setForm((f) => ({ ...f, is_public: e.target.checked }))}
              className="rounded text-gold-600 focus:ring-gold-400"
            />
            Show publicly on storefront (Announcement / Bag offers)
            <InfoTooltip text="Leave unchecked for invite-only, ambassador, or VIP codes so shoppers cannot discover them in public storefront endpoints." />
          </label>
          {formError && <AlertBanner variant="error" message={formError} />}
        </div>
      </Modal>

      {/* Delete Confirmation Modal (handles both clean delete and force-delete for redeemed coupons) */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete Coupon ${deleteTarget?.code ?? ''}`}
        description={
          deleteHasHistory ? (
            <div className="space-y-2">
              <p>
                Coupon <strong>{deleteTarget?.code}</strong> has{' '}
                <strong>{Math.max(deleteTarget?.active_redemption_count ?? 0, deleteTarget?.used_count ?? 0)}</strong>{' '}
                historical redemption(s).
              </p>
              <p className="text-xs text-ink-500">
                Permanently deleting it removes the coupon and its redemption join records from this list, while past
                orders keep their immutable coupon code &amp; discount totals intact.
              </p>
            </div>
          ) : (
            <p>
              Permanently delete coupon <strong>{deleteTarget?.code}</strong>? This action cannot be undone and is
              recorded in the security audit log.
            </p>
          )
        }
        confirmLabel={deleteHasHistory ? 'Permanently Delete' : 'Delete Coupon'}
        variant="danger"
        loading={deleting}
        secondaryAction={
          deleteHasHistory && deleteTarget?.is_active
            ? { label: 'Deactivate Instead', onClick: deactivateFromDeleteModal, loading: deleting }
            : undefined
        }
        onConfirm={() => confirmDelete(deleteHasHistory)}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Redemption Audit History Modal */}
      <Modal
        open={Boolean(redemptionModal)}
        onClose={() => setRedemptionModal(null)}
        title={`Redemptions — ${redemptionModal?.coupon.code ?? ''}`}
        wide
      >
        {redemptionModal?.loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (redemptionModal?.items ?? []).length === 0 ? (
          <EmptyState
            title="No redemptions recorded"
            description="Orders that apply this promotional code will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-ink-50 border-b border-ink-200 text-ink-500 uppercase">
                  <th className="text-left py-2.5 px-3">Order</th>
                  <th className="text-left py-2.5 px-3">Customer</th>
                  <th className="text-left py-2.5 px-3">Discount</th>
                  <th className="text-left py-2.5 px-3">Status</th>
                  <th className="text-left py-2.5 px-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {(redemptionModal?.items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-ink-900">
                      {item.order_number || item.order_id.slice(-8)}
                    </td>
                    <td className="py-2.5 px-3 text-ink-700">
                      {item.customer_email || item.customer_name || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-emerald-700">{fmtInr(item.discount_paise)}</td>
                    <td className="py-2.5 px-3">
                      <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                    </td>
                    <td className="py-2.5 px-3 text-ink-500">
                      {new Date(item.created_at).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
