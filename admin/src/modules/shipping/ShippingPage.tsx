import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PageHeader,
  Card,
  KpiCard,
  DataTable,
  Button,
  Badge,
  statusVariant,
  Tabs,
  Input,
  Select,
  Modal,
  ConfirmModal,
  Spinner,
  SectionHeader,
  AlertBanner,
  EmptyState,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { shipping as shippingApi, orders as ordersApi } from '../../lib/api';
import { humanizeStatus } from '../../lib/formatAudit';

interface PickupAddress {
  pickupLocation: string;
  pinCode: string;
  city: string;
  state: string;
  isPrimary: boolean;
  status: number;
}

interface AutomationConfig {
  autoBookShiprocketOnPayment: boolean;
  defaultParcelLengthCm: number;
  defaultParcelBreadthCm: number;
  defaultParcelHeightCm: number;
  defaultParcelWeightKg: number;
}

interface ShippingStatusData {
  credentialsConfigured: boolean;
  authHealthy: boolean;
  authError: string | null;
  pickupPincode: string | null;
  pickupLocation: string;
  channelId: string | null;
  webhookUrl: string;
  webhookSecretConfigured: boolean;
  pickupAddresses: PickupAddress[];
  automation?: AutomationConfig;
  queue: {
    readyToShip: number;
    inTransit: number;
    ndrPending: number;
    delivered: number;
    activeReturns: number;
  };
}

interface ShipmentRow extends Record<string, unknown> {
  id: string;
  order_number: string;
  status: string;
  total_paise: number;
  shipping_name: string;
  shipping_city: string;
  shipping_state: string;
  shipping_pincode: string;
  courier_partner?: string | null;
  tracking_number?: string | null;
  shiprocket_awb?: string | null;
  shiprocket_order_id?: string | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
}

const COURIER_PRESETS = [
  { value: 'BlueDart', label: 'BlueDart Express' },
  { value: 'Delhivery', label: 'Delhivery Surface / Air' },
  { value: 'DTDC', label: 'DTDC Courier' },
  { value: 'DHL Express', label: 'DHL Express (International)' },
  { value: 'FedEx', label: 'FedEx Priority' },
  { value: 'Xpressbees', label: 'Xpressbees' },
  { value: 'DEYNOLD DANNY Hand Delivery', label: 'Boutique / Hand Delivery' },
  { value: '__custom__', label: 'Other Courier…' },
];

export default function ShippingPage() {
  const [status, setStatus] = useState<ShippingStatusData | null>(null);
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [stage, setStage] = useState('ready');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingAuto, setSavingAuto] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');

  // Automation settings form
  const [autoForm, setAutoForm] = useState({
    autoBookShiprocketOnPayment: false,
    defaultParcelLengthCm: '30',
    defaultParcelBreadthCm: '25',
    defaultParcelHeightCm: '5',
    defaultParcelWeightKg: '0.5',
  });

  // Pincode tester
  const [testPin, setTestPin] = useState('400001');
  const [testingPin, setTestingPin] = useState(false);
  const [pinResult, setPinResult] = useState<Record<string, unknown> | null>(null);

  // Modals
  const [trackModal, setTrackModal] = useState<{ orderNumber: string; data: Record<string, unknown> | null; loading: boolean } | null>(null);
  const [bookModal, setBookModal] = useState<{ row: ShipmentRow; lengthCm: string; breadthCm: string; heightCm: string; weightKg: string } | null>(null);
  const [manualModal, setManualModal] = useState<{ row: ShipmentRow; preset: string; customCourier: string; trackingNumber: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'cancel' | 'deliver'; row: ShipmentRow } | null>(null);

  async function loadAll(selectedStage = stage) {
    setLoading(true);
    setError('');
    try {
      const [sRes, listRes] = await Promise.all([
        shippingApi.status(),
        shippingApi.shipments(selectedStage),
      ]);
      if (sRes.success && sRes.data) {
        const d = sRes.data as unknown as ShippingStatusData;
        setStatus(d);
        if (d.automation) {
          setAutoForm({
            autoBookShiprocketOnPayment: Boolean(d.automation.autoBookShiprocketOnPayment),
            defaultParcelLengthCm: String(d.automation.defaultParcelLengthCm ?? 30),
            defaultParcelBreadthCm: String(d.automation.defaultParcelBreadthCm ?? 25),
            defaultParcelHeightCm: String(d.automation.defaultParcelHeightCm ?? 5),
            defaultParcelWeightKg: String(d.automation.defaultParcelWeightKg ?? 0.5),
          });
        }
      } else if (!sRes.success) {
        setError(sRes.error?.message ?? 'Failed to load Shiprocket status.');
      }
      if (listRes.success && listRes.data) {
        setShipments((listRes.data.items ?? []) as unknown as ShipmentRow[]);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load shipping center.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll(stage);
  }, [stage]);

  async function handleSaveAutomation(nextAutoFlag?: boolean) {
    setSavingAuto(true);
    setError('');
    setNotice('');
    try {
      const autoFlag = nextAutoFlag !== undefined ? nextAutoFlag : autoForm.autoBookShiprocketOnPayment;
      const res = await shippingApi.updateSettings({
        autoBookShiprocketOnPayment: autoFlag,
        defaultParcelLengthCm: Math.max(1, Number(autoForm.defaultParcelLengthCm) || 30),
        defaultParcelBreadthCm: Math.max(1, Number(autoForm.defaultParcelBreadthCm) || 25),
        defaultParcelHeightCm: Math.max(1, Number(autoForm.defaultParcelHeightCm) || 5),
        defaultParcelWeightKg: Math.max(0.1, Number(autoForm.defaultParcelWeightKg) || 0.5),
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to save shipping automation settings.');
        return;
      }
      setAutoForm((f) => ({ ...f, autoBookShiprocketOnPayment: autoFlag }));
      setNotice(
        autoFlag
          ? 'Automated Shiprocket Mode ENABLED — paid orders will auto-book Shiprocket on payment (with safe fallback to Manual Queue).'
          : 'Manual Dispatch Mode ENABLED — paid orders wait in Ready to Ship for manual Shiprocket or custom courier dispatch.',
      );
      await loadAll(stage);
    } finally {
      setSavingAuto(false);
    }
  }

  async function handleConfirmBookShiprocket() {
    if (!bookModal) return;
    const { row, lengthCm, breadthCm, heightCm, weightKg } = bookModal;
    setBusyId(row.id);
    setError('');
    setWarning('');
    setNotice('');
    try {
      const res = await ordersApi.ship(row.id, {
        lengthCm: Math.max(1, Number(lengthCm) || 30),
        breadthCm: Math.max(1, Number(breadthCm) || 25),
        heightCm: Math.max(1, Number(heightCm) || 5),
        weightKg: Math.max(0.1, Number(weightKg) || 0.5),
      });
      if (!res.success) {
        setError(res.error?.message ?? 'Shiprocket booking failed.');
        return;
      }
      const d = (res.data ?? {}) as Record<string, unknown>;
      const awb = d.shiprocketAwb ?? d.trackingNumber ?? 'Assigned';
      const courier = String(d.courierPartner ?? 'Shiprocket');
      setBookModal(null);
      if (d.pickupScheduled === false) {
        setWarning(
          `Booked #${row.order_number} via ${courier} (AWB: ${String(awb)}), but courier pickup needs confirmation in Shiprocket${d.pickupWarning ? `: ${String(d.pickupWarning)}` : '.'}`,
        );
      } else {
        setNotice(
          `Booked Shiprocket for #${row.order_number} via ${courier} (AWB: ${String(awb)}). Courier pickup scheduled and tracking emailed to customer.`,
        );
      }
      await loadAll(stage);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Shiprocket booking failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmManualDispatch() {
    if (!manualModal) return;
    const courier = manualModal.preset === '__custom__' ? manualModal.customCourier.trim() : manualModal.preset;
    const tracking = manualModal.trackingNumber.trim();
    if (!courier || !tracking) {
      setError('Enter both Courier Partner and AWB / Tracking Number.');
      return;
    }
    setBusyId(manualModal.row.id);
    setError('');
    setNotice('');
    try {
      const res = await ordersApi.updateTracking(manualModal.row.id, courier, tracking);
      if (!res.success) {
        setError(res.error?.message ?? 'Manual dispatch failed.');
        return;
      }
      setManualModal(null);
      setNotice(`Dispatched #${manualModal.row.order_number} manually via ${courier} (${tracking}) — customer notified.`);
      await loadAll(stage);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Manual dispatch failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExecuteConfirmAction() {
    if (!confirmAction) return;
    const { type, row } = confirmAction;
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      const res =
        type === 'deliver'
          ? await ordersApi.markDelivered(row.id)
          : await ordersApi.cancelShipment(row.id);
      if (!res.success) {
        setError(res.error?.message ?? `Failed to ${type === 'deliver' ? 'mark delivered' : 'cancel shipment'}.`);
        return;
      }
      setConfirmAction(null);
      setNotice(
        type === 'deliver'
          ? `Order #${row.order_number} marked DELIVERED and customer notified.`
          : `Shipment cancelled for #${row.order_number} — moved back to Ready to Ship.`,
      );
      await loadAll(stage);
    } finally {
      setBusyId(null);
    }
  }

  async function handleTrack(row: ShipmentRow) {
    setTrackModal({ orderNumber: row.order_number, data: null, loading: true });
    setError('');
    try {
      const res = await ordersApi.track(row.id);
      if (!res.success) {
        setError(res.error?.message ?? 'Unable to fetch live tracking.');
        setTrackModal(null);
        return;
      }
      setTrackModal({ orderNumber: row.order_number, data: res.data ?? null, loading: false });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Tracking fetch failed.');
      setTrackModal(null);
    }
  }

  async function handleTestPincode() {
    const clean = testPin.replace(/\D/g, '');
    if (clean.length !== 6) {
      setError('Enter a valid 6-digit Indian destination PIN code.');
      return;
    }
    setTestingPin(true);
    setError('');
    setPinResult(null);
    try {
      const res = await ordersApi.pincodeCheck(clean);
      if (!res.success) {
        setError(res.error?.message ?? 'Pincode serviceability check failed.');
        return;
      }
      setPinResult(res.data ?? null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Serviceability check failed.');
    } finally {
      setTestingPin(false);
    }
  }

  const columns: Column<ShipmentRow>[] = [
    {
      key: 'order_number',
      header: 'Order',
      render: (r) => (
        <Link to={`/orders/${r.id}`} className="font-mono font-semibold text-ink-900 hover:text-gold-700 underline decoration-dotted">
          #{r.order_number}
        </Link>
      ),
    },
    {
      key: 'shipping_name',
      header: 'Destination',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-ink-900">{r.shipping_name}</p>
          <p className="text-ink-500">
            {r.shipping_city}, {r.shipping_state} · {r.shipping_pincode}
          </p>
        </div>
      ),
    },
    {
      key: 'courier',
      header: 'Courier & AWB',
      render: (r) => {
        const awb = r.shiprocket_awb || r.tracking_number;
        return awb ? (
          <div className="text-xs">
            <p className="font-medium text-ink-800">{r.courier_partner || 'Shiprocket'}</p>
            <code className="font-mono text-ink-600">{awb}</code>
            <span className="ml-1.5 text-[10px] uppercase tracking-wider text-ink-400">
              {r.shiprocket_order_id ? 'Shiprocket' : 'Manual'}
            </span>
          </div>
        ) : (
          <span className="text-xs text-ink-400">Awaiting dispatch</span>
        );
      },
    },
    {
      key: 'status',
      header: 'Stage',
      render: (r) => <Badge variant={statusVariant(r.status)}>{humanizeStatus(r.status)}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {['confirmed', 'processing'].includes(r.status) && (
            <>
              <Button
                size="sm"
                loading={busyId === r.id}
                onClick={() =>
                  setBookModal({
                    row: r,
                    lengthCm: autoForm.defaultParcelLengthCm,
                    breadthCm: autoForm.defaultParcelBreadthCm,
                    heightCm: autoForm.defaultParcelHeightCm,
                    weightKg: autoForm.defaultParcelWeightKg,
                  })
                }
              >
                Book Shiprocket
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setManualModal({
                    row: r,
                    preset: 'BlueDart',
                    customCourier: '',
                    trackingNumber: '',
                  })
                }
              >
                Manual Dispatch
              </Button>
            </>
          )}
          {['shipped', 'ndr_pending'].includes(r.status) && (
            <>
              {(r.shiprocket_awb || r.tracking_number) && (
                <Button size="sm" variant="outline" onClick={() => handleTrack(r)}>
                  Track
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setConfirmAction({ type: 'deliver', row: r })}>
                Delivered
              </Button>
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setConfirmAction({ type: 'cancel', row: r })}>
                Cancel
              </Button>
            </>
          )}
          {r.status === 'delivered' && (r.shiprocket_awb || r.tracking_number) && (
            <Button size="sm" variant="outline" onClick={() => handleTrack(r)}>
              History
            </Button>
          )}
          <Link
            to={`/orders/${r.id}`}
            className="px-2.5 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-100 rounded-lg transition-colors"
          >
            Open
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipping & Shiprocket Logistics"
        description="Run automated Shiprocket dispatch on payment or manually book Shiprocket / custom couriers with full AWB tracking and delivery controls."
        feedback={
          error
            ? { type: 'error', message: error, onDismiss: () => setError('') }
            : warning
              ? { type: 'warning', message: warning, onDismiss: () => setWarning('') }
              : notice
                ? { type: 'success', message: notice, onDismiss: () => setNotice('') }
                : null
        }
        actions={
          <div className="flex gap-2">
            <Link to="/settings" className="px-3.5 py-2 text-xs font-medium border border-ink-300 rounded-lg bg-white text-ink-700 hover:bg-ink-50">
              Pickup Settings
            </Link>
            <Button variant="outline" onClick={() => loadAll(stage)}>
              Refresh Status
            </Button>
          </div>
        }
      />

      <AlertBanner variant="success" message={notice} onDismiss={() => setNotice('')} />
      <AlertBanner variant="warning" message={warning} onDismiss={() => setWarning('')} />
      <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />

      {status && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard label="Ready to Ship" value={status.queue.readyToShip} />
            <KpiCard label="In Transit" value={status.queue.inTransit} />
            <KpiCard label="NDR Attention" value={status.queue.ndrPending} />
            <KpiCard label="Delivered" value={status.queue.delivered} />
            <KpiCard label="Open Returns" value={status.queue.activeReturns} />
          </div>

          {/* Automated vs Manual Shipping Mode Control */}
          <Card>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-ink-100">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-semibold text-ink-900">Fulfillment Dispatch Mode</h2>
                  <Badge variant={autoForm.autoBookShiprocketOnPayment ? 'success' : 'info'}>
                    {autoForm.autoBookShiprocketOnPayment ? 'Automated + Manual Fallback' : 'Manual Review Before Dispatch'}
                  </Badge>
                </div>
                <p className="text-xs text-ink-500 mt-1">
                  In <strong>Automated Mode</strong>, verified Cashfree/paid orders immediately book Shiprocket AWB + pickup (falling back safely to Ready to Ship if pickup/courier is unavailable). In <strong>Manual Mode</strong>, every paid order waits in Ready to Ship for one-click Shiprocket or custom courier dispatch.
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  size="sm"
                  variant={autoForm.autoBookShiprocketOnPayment ? 'primary' : 'outline'}
                  loading={savingAuto}
                  onClick={() => handleSaveAutomation(true)}
                >
                  Automated Mode
                </Button>
                <Button
                  size="sm"
                  variant={!autoForm.autoBookShiprocketOnPayment ? 'primary' : 'outline'}
                  loading={savingAuto}
                  onClick={() => handleSaveAutomation(false)}
                >
                  Manual Mode
                </Button>
              </div>
            </div>

            <div className="pt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <Input
                label="Default Length (cm)"
                type="number"
                value={autoForm.defaultParcelLengthCm}
                onChange={(e) => setAutoForm((f) => ({ ...f, defaultParcelLengthCm: e.target.value }))}
              />
              <Input
                label="Default Breadth (cm)"
                type="number"
                value={autoForm.defaultParcelBreadthCm}
                onChange={(e) => setAutoForm((f) => ({ ...f, defaultParcelBreadthCm: e.target.value }))}
              />
              <Input
                label="Default Height (cm)"
                type="number"
                value={autoForm.defaultParcelHeightCm}
                onChange={(e) => setAutoForm((f) => ({ ...f, defaultParcelHeightCm: e.target.value }))}
              />
              <Input
                label="Default Weight (kg)"
                type="number"
                step="0.1"
                value={autoForm.defaultParcelWeightKg}
                onChange={(e) => setAutoForm((f) => ({ ...f, defaultParcelWeightKg: e.target.value }))}
              />
              <Button variant="outline" loading={savingAuto} onClick={() => handleSaveAutomation()}>
                Save Parcel Defaults
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <SectionHeader
                title="Shiprocket API & Pickup Health"
                description="Live connection check against Shiprocket external API v1"
              />
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-ink-100">
                  <dt className="text-ink-500">API Credentials</dt>
                  <dd>
                    <Badge variant={status.authHealthy ? 'success' : status.credentialsConfigured ? 'warning' : 'danger'}>
                      {status.authHealthy ? 'Authenticated' : status.credentialsConfigured ? 'Auth Error' : 'Not Configured'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-ink-100">
                  <dt className="text-ink-500">Active Channel ID</dt>
                  <dd className="font-mono text-xs text-ink-900">{status.channelId || 'Default Custom'}</dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-ink-100">
                  <dt className="text-ink-500">Configured Origin PIN / Nickname</dt>
                  <dd className="font-mono text-xs text-ink-900">
                    {status.pickupPincode || 'Not set'} · {status.pickupLocation}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-ink-100">
                  <dt className="text-ink-500">Inbound Webhook Secret</dt>
                  <dd>
                    <Badge variant={status.webhookSecretConfigured ? 'success' : 'warning'}>
                      {status.webhookSecretConfigured ? 'Secured (x-api-key)' : 'Not Set'}
                    </Badge>
                  </dd>
                </div>
                <div className="pt-1">
                  <dt className="text-xs text-ink-500 mb-1">Shiprocket Webhook Endpoint</dt>
                  <dd className="font-mono text-xs bg-ink-50 border border-ink-200 rounded-lg px-3 py-2 text-ink-800 break-all">
                    {status.webhookUrl}
                  </dd>
                </div>
              </dl>

              {status.authError && (
                <div className="mt-3">
                  <AlertBanner variant="warning" message={status.authError} />
                </div>
              )}

              <div className="mt-4 pt-4 border-t border-ink-100">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500 mb-2">
                  Shiprocket Account Pickup Addresses ({status.pickupAddresses.length})
                </p>
                {status.pickupAddresses.length === 0 ? (
                  <AlertBanner
                    variant="warning"
                    message="No pickup address found in your Shiprocket account yet. Add one in Shiprocket Dashboard → Settings → Pickup Address, then save its PIN code in Admin → Settings. Meanwhile you can still use Manual Dispatch for any courier."
                  />
                ) : (
                  <div className="space-y-2">
                    {status.pickupAddresses.map((p) => (
                      <div key={`${p.pickupLocation}-${p.pinCode}`} className="p-2.5 rounded-lg bg-ink-50 border border-ink-100 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-ink-900">{p.pickupLocation}</span>
                          <span className="text-ink-500 ml-2">{p.city}, {p.state} · {p.pinCode}</span>
                        </div>
                        {p.isPrimary && <Badge variant="gold">Primary</Badge>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <SectionHeader
                title="Live Pincode Serviceability Tester"
                description="Verify Shiprocket courier availability & estimated delivery days from your configured pickup PIN."
              />
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label="Destination PIN Code (6 digits)"
                    value={testPin}
                    onChange={(e) => setTestPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="400001"
                  />
                </div>
                <Button loading={testingPin} onClick={handleTestPincode}>
                  Check Courier
                </Button>
              </div>
              {pinResult && (
                <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-1">
                  <p className="font-semibold">
                    {pinResult.serviceable ? 'Serviceable' : 'Not Serviceable'} — PIN {String(pinResult.pincode ?? testPin)}
                  </p>
                  {Boolean(pinResult.courierName) && (
                    <p className="text-xs">Recommended Courier: <strong>{String(pinResult.courierName)}</strong></p>
                  )}
                  {Boolean(pinResult.estimatedDeliveryDays) && (
                    <p className="text-xs">Estimated Delivery: <strong>{String(pinResult.estimatedDeliveryDays)} day(s)</strong></p>
                  )}
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      <div className="space-y-4">
        <Tabs
          active={stage}
          onChange={setStage}
          tabs={[
            { id: 'ready', label: 'Ready to Ship', count: status?.queue.readyToShip },
            { id: 'shipped', label: 'In Transit', count: status?.queue.inTransit },
            { id: 'ndr', label: 'NDR Attention', count: status?.queue.ndrPending },
            { id: 'delivered', label: 'Delivered', count: status?.queue.delivered },
            { id: 'all', label: 'All Paid Orders' },
          ]}
        />

        <Card padding={false}>
          {loading ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : shipments.length === 0 ? (
            <EmptyState
              title="No shipments in this queue"
              description="Paid orders awaiting dispatch or currently in transit will appear here."
            />
          ) : (
            <DataTable columns={columns} data={shipments} />
          )}
        </Card>
      </div>

      {/* Book Shiprocket Parcel Modal */}
      <Modal
        open={Boolean(bookModal)}
        onClose={() => setBookModal(null)}
        title={`Book Shiprocket — #${bookModal?.row.order_number ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBookModal(null)}>Cancel</Button>
            <Button loading={busyId === bookModal?.row.id} onClick={handleConfirmBookShiprocket}>
              Confirm &amp; Assign AWB
            </Button>
          </>
        }
      >
        {bookModal && (
          <div className="space-y-4">
            <p className="text-xs text-ink-600">
              Destination: <strong>{bookModal.row.shipping_name}</strong> — {bookModal.row.shipping_city}, {bookModal.row.shipping_state} ({bookModal.row.shipping_pincode})
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Length (cm)"
                type="number"
                value={bookModal.lengthCm}
                onChange={(e) => setBookModal((m) => (m ? { ...m, lengthCm: e.target.value } : null))}
              />
              <Input
                label="Breadth (cm)"
                type="number"
                value={bookModal.breadthCm}
                onChange={(e) => setBookModal((m) => (m ? { ...m, breadthCm: e.target.value } : null))}
              />
              <Input
                label="Height (cm)"
                type="number"
                value={bookModal.heightCm}
                onChange={(e) => setBookModal((m) => (m ? { ...m, heightCm: e.target.value } : null))}
              />
              <Input
                label="Weight (kg)"
                type="number"
                step="0.1"
                value={bookModal.weightKg}
                onChange={(e) => setBookModal((m) => (m ? { ...m, weightKg: e.target.value } : null))}
              />
            </div>
            {error && <AlertBanner variant="error" message={error} onDismiss={() => setError('')} />}
          </div>
        )}
      </Modal>

      {/* Manual / Custom Courier Dispatch Modal */}
      <Modal
        open={Boolean(manualModal)}
        onClose={() => setManualModal(null)}
        title={`Manual Courier Dispatch — #${manualModal?.row.order_number ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setManualModal(null)}>Cancel</Button>
            <Button loading={busyId === manualModal?.row.id} onClick={handleConfirmManualDispatch}>
              Mark Shipped &amp; Notify Customer
            </Button>
          </>
        }
      >
        {manualModal && (
          <div className="space-y-4">
            <p className="text-xs text-ink-600">
              Dispatch outside Shiprocket using any courier partner or hand delivery. The customer receives an automated dispatch email with the AWB and live status updates on <code className="font-mono">/orders/track</code>.
            </p>
            <Select
              label="Courier Partner"
              value={manualModal.preset}
              onChange={(e) => setManualModal((m) => (m ? { ...m, preset: e.target.value } : null))}
              options={COURIER_PRESETS}
            />
            {manualModal.preset === '__custom__' && (
              <Input
                label="Custom Courier Name"
                value={manualModal.customCourier}
                onChange={(e) => setManualModal((m) => (m ? { ...m, customCourier: e.target.value } : null))}
                placeholder="e.g. Professional Couriers"
              />
            )}
            <Input
              label="AWB / Tracking Reference"
              value={manualModal.trackingNumber}
              onChange={(e) => setManualModal((m) => (m ? { ...m, trackingNumber: e.target.value } : null))}
              placeholder="e.g. BD9482019384IN or HAND-DEL-001"
            />
          </div>
        )}
      </Modal>

      {/* Confirm Cancel Shipment / Mark Delivered */}
      <ConfirmModal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.type === 'deliver'
            ? `Mark Order #${confirmAction.row.order_number} Delivered?`
            : `Cancel Shipment for #${confirmAction?.row.order_number ?? ''}?`
        }
        description={
          confirmAction?.type === 'deliver'
            ? 'This marks the order as Delivered, records the delivery timestamp, and sends a delivery confirmation email to the customer.'
            : 'This cancels the Shiprocket shipment (if booked), clears the AWB/tracking number, and moves the order back to Ready to Ship so you can re-book or dispatch manually.'
        }
        variant={confirmAction?.type === 'deliver' ? 'primary' : 'danger'}
        confirmLabel={confirmAction?.type === 'deliver' ? 'Confirm Delivered' : 'Cancel Shipment'}
        loading={busyId === confirmAction?.row.id}
        onConfirm={handleExecuteConfirmAction}
      />

      {/* Live Tracking Modal */}
      <Modal
        open={Boolean(trackModal)}
        onClose={() => setTrackModal(null)}
        title={`Live Shipment Tracking — #${trackModal?.orderNumber ?? ''}`}
        wide
      >
        {trackModal?.loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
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
            <div className="space-y-2 max-h-72 overflow-y-auto">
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
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
