import React, { useState, useEffect } from 'react';
import {
  getStoredClientEmail,
  setStoredClientName,
  hasSessionHint,
  ensureAuthenticatedSession,
} from '../../../lib/api/client';
import {
  logoutApi,
  getProfileApi,
  updateProfileApi,
  type UserProfile,
} from '../../auth/api/auth.api';
import {
  fetchMyOrdersApi,
  cancelOrderApi,
  requestReturnApi,
  fetchOrderInvoiceApi,
  type PatronOrderSummary,
} from '../../orders/api/orders.api';
import {
  listAddressesApi,
  createAddressApi,
  deleteAddressApi,
  exportPersonalDataApi,
  deleteAccountApi,
  type PatronAddress,
} from '../api/account.api';

export const AccountExperience: React.FC = () => {
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<PatronOrderSummary[]>([]);
  const [addresses, setAddresses] = useState<PatronAddress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile editor state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Add address state
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    addressType: 'Home' as 'Home' | 'Office' | 'Other',
    fullName: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [isSavingAddr, setIsSavingAddr] = useState(false);

  // Cancel / Return / Invoice / Erasure state
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnResolution, setReturnResolution] = useState<'refund' | 'exchange'>('refund');
  const [invoiceData, setInvoiceData] = useState<any | null>(null);
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Orders filter & search state
  const [orderSearchInput, setOrderSearchInput] = useState('');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilters, setOrderStatusFilters] = useState<string[]>([]);
  const [orderTimeFilters, setOrderTimeFilters] = useState<string[]>([]);

  const toggleOrderStatusFilter = (key: string) => {
    setOrderStatusFilters((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const toggleOrderTimeFilter = (key: string) => {
    setOrderTimeFilters((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const filteredOrders = orders.filter((order) => {
    const q = orderSearchQuery.trim().toLowerCase();
    if (q) {
      const matchesOrderNo = order.orderNumber.toLowerCase().includes(q);
      const matchesItem = (order.items || []).some((it) =>
        (it.title || '').toLowerCase().includes(q),
      );
      if (!matchesOrderNo && !matchesItem) return false;
    }

    if (orderStatusFilters.length > 0) {
      const st = (order.status || '').toLowerCase();
      const bucket =
        st === 'delivered'
          ? 'delivered'
          : st === 'cancelled'
            ? 'cancelled'
            : st === 'returned' || st === 'return_requested' || st === 'refunded'
              ? 'returned'
              : 'on_the_way';
      if (!orderStatusFilters.includes(bucket)) return false;
    }

    if (orderTimeFilters.length > 0) {
      const created = new Date(order.createdAt);
      const ageDays = (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24);
      const year = created.getFullYear();
      const matchesTime = orderTimeFilters.some((tf) => {
        if (tf === 'last_30_days') return ageDays <= 30;
        if (tf === '2026') return year === 2026;
        if (tf === '2025') return year === 2025;
        if (tf === 'older') return year < 2025;
        return true;
      });
      if (!matchesTime) return false;
    }

    return true;
  });

  const fontStyle = {
    fontFamily: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  };

  const loadAccountData = async () => {
    setIsLoading(true);
    try {
      if (!hasSessionHint()) {
        setProfile(null);
        setEmail(null);
        setIsLoading(false);
        return;
      }

      const token = await ensureAuthenticatedSession();
      if (!token) {
        setProfile(null);
        setEmail(null);
        setIsLoading(false);
        return;
      }

      const [profileRes, ordersRes, addrRes] = await Promise.all([
        getProfileApi(),
        fetchMyOrdersApi(1, 20),
        listAddressesApi(),
      ]);

      if (profileRes.success && profileRes.data) {
        setProfile(profileRes.data);
        setEmail(profileRes.data.email || getStoredClientEmail());
        setEditName(profileRes.data.fullName || '');
        setEditPhone(profileRes.data.phone || '');
        if (profileRes.data.fullName) {
          setStoredClientName(profileRes.data.fullName);
        }
      }

      if (ordersRes.success && ordersRes.data?.items) {
        setOrders(ordersRes.data.items);
      }

      if (addrRes.success && addrRes.data?.items) {
        setAddresses(addrRes.data.items);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Unable to load your profile at this moment.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAccountData();
    const handleCleared = () => {
      setProfile(null);
      setEmail(null);
      setOrders([]);
      setAddresses([]);
    };
    window.addEventListener('dd:session-cleared', handleCleared);
    return () => window.removeEventListener('dd:session-cleared', handleCleared);
  }, []);

  const handleLogout = async () => {
    await logoutApi();
    window.location.href = '/';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSavingProfile(true);
    try {
      const res = await updateProfileApi({
        fullName: editName.trim() || undefined,
        phone: editPhone.trim() || undefined,
      });
      if (res.success && res.data) {
        setProfile(res.data);
        if (res.data.fullName) {
          setStoredClientName(res.data.fullName);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('dd:client-profile-updated', { detail: res.data }));
          }
        }
        setFeedback({ type: 'success', text: 'Profile updated successfully.' });
      } else {
        setFeedback({ type: 'error', text: res.error?.message || 'Unable to update profile.' });
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSavingAddr(true);
    try {
      const res = await createAddressApi({
        ...addrForm,
        line2: addrForm.line2.trim() || undefined,
        country: 'India',
      });
      if (res.success && res.data) {
        setAddresses((prev) => [res.data!, ...prev]);
        setShowAddressForm(false);
        setAddrForm({
          addressType: 'Home',
          fullName: '',
          phone: '',
          line1: '',
          line2: '',
          city: '',
          state: '',
          pincode: '',
        });
        setFeedback({ type: 'success', text: 'Address saved to your delivery book.' });
      } else {
        setFeedback({ type: 'error', text: res.error?.message || 'Could not save address.' });
      }
    } finally {
      setIsSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    const res = await deleteAddressApi(addressId);
    if (res.success) {
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      setFeedback({ type: 'success', text: 'Address removed.' });
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelOrderId || cancelReason.trim().length < 3) {
      setFeedback({ type: 'error', text: 'Please provide a brief cancellation reason (min 3 characters).' });
      return;
    }
    const res = await cancelOrderApi(cancelOrderId, cancelReason.trim());
    if (res.success) {
      setCancelOrderId(null);
      setCancelReason('');
      setFeedback({
        type: 'success',
        text: 'Order cancellation recorded cleanly. Eligible refunds will reflect to the original payment method.',
      });
      await loadAccountData();
    } else {
      setFeedback({ type: 'error', text: res.error?.message || 'Order cannot be cancelled at this stage.' });
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrderId || returnReason.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Please describe the reason for return (min 5 characters).' });
      return;
    }
    const res = await requestReturnApi(returnOrderId, {
      reason: returnReason.trim(),
      resolution: returnResolution,
    });
    if (res.success) {
      setReturnOrderId(null);
      setReturnReason('');
      setFeedback({
        type: 'success',
        text: 'Return request registered. Our concierge will arrange pickup inspection.',
      });
      await loadAccountData();
    } else {
      setFeedback({ type: 'error', text: res.error?.message || 'Return request could not be submitted.' });
    }
  };

  const handleViewInvoice = async (orderId: string) => {
    const res = await fetchOrderInvoiceApi(orderId);
    if (res.success && res.data) {
      setInvoiceData(res.data);
    } else {
      setFeedback({ type: 'error', text: res.error?.message || 'Invoice unavailable for this order.' });
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    setFeedback(null);
    try {
      const res = await exportPersonalDataApi();
      if (res.success && res.data) {
        const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `deynold-danny-data-export-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setFeedback({ type: 'success', text: 'Your personal data export has been downloaded.' });
      } else {
        setFeedback({ type: 'error', text: res.error?.message || 'Unable to export data.' });
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleEraseAccount = async () => {
    setIsDeleting(true);
    setFeedback(null);
    try {
      const res = await deleteAccountApi();
      if (res.success && res.data?.deleted) {
        window.location.href = '/';
      } else {
        setFeedback({
          type: 'error',
          text: res.error?.message || 'Account deletion is blocked while orders remain active.',
        });
        setConfirmDeleteStep(false);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-20 text-center" style={fontStyle}>
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Loading your client dossier...</p>
      </div>
    );
  }

  if (!email && !profile) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center" style={fontStyle}>
        <div className="bg-white border border-neutral-200/80 p-8 sm:p-12 shadow-sm rounded-sm">
          <span className="text-[11px] uppercase tracking-[0.25em] font-mono text-neutral-400 block mb-2">
            Client Dossier
          </span>
          <h1 className="text-2xl sm:text-3xl font-light text-neutral-900 font-serif mb-3">
            Sign In to Your Profile
          </h1>
          <p className="text-xs text-neutral-600 leading-relaxed mb-8">
            Access your bespoke wardrobe orders, live shipment tracking, saved addresses, and private client privileges.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a
              href="/account/sign-in?redirect=/account"
              className="px-8 py-3.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-medium rounded-full transition-colors"
            >
              Sign In
            </a>
            <a
              href="/account/sign-up"
              className="px-8 py-3.5 border border-neutral-300 hover:border-black text-neutral-800 text-xs uppercase tracking-widest font-medium rounded-full transition-colors"
            >
              Register Client
            </a>
          </div>
        </div>
      </div>
    );
  }

  const formatMoney = (paise?: number, formatted?: string) => {
    if (formatted) return formatted;
    if (typeof paise === 'number') {
      return `₹ ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })} INR`;
    }
    return '₹ 0.00 INR';
  };

  const isAdmin = Boolean(
    profile?.role &&
      ['role_super_admin', 'superadmin', 'admin', 'staff', 'super_admin'].includes(
        profile.role.toLowerCase().trim(),
      ),
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16" style={fontStyle}>
      {/* Profile Header */}
      <div className="bg-white border border-neutral-200/90 rounded-2xl p-6 sm:p-8 shadow-sm mb-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`text-[11px] uppercase tracking-[0.25em] font-mono font-semibold block ${
                isAdmin ? 'text-amber-700' : 'text-neutral-400'
              }`}
            >
              {isAdmin ? `${profile?.role?.replace(/_/g, ' ').toUpperCase()} PROFILE` : 'Private Client Profile'}
            </span>
            {isAdmin && (
              <span className="px-2 py-0.5 text-[9px] font-mono tracking-wider bg-amber-100 text-amber-900 rounded font-bold uppercase">
                Staff Grant
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-light text-neutral-900 font-serif">
            {profile?.fullName || 'Valued Client'}
          </h1>
          <p className="text-xs text-neutral-500 font-mono mt-1">{email || profile?.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <a
              href="/admin"
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs uppercase tracking-widest font-semibold transition-colors flex items-center gap-2 shadow-sm"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
              <span>Commerce OS</span>
            </a>
          )}
          <a
            href="/orders/track"
            className="px-5 py-2.5 border border-neutral-300 text-neutral-800 hover:border-black hover:text-black rounded-lg text-xs uppercase tracking-widest font-medium transition-colors"
          >
            Track Shipment
          </a>
          <a
            href="/wishlist"
            className="px-5 py-2.5 border border-neutral-300 text-neutral-800 hover:border-black hover:text-black rounded-lg text-xs uppercase tracking-widest font-medium transition-colors"
          >
            Wishlist
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="px-5 py-2.5 bg-neutral-900 hover:bg-black text-white rounded-lg text-xs uppercase tracking-widest font-medium transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Executive Commerce OS Station */}
      {isAdmin && (
        <div className="bg-neutral-950 border border-amber-500/40 text-white rounded-2xl p-6 sm:p-7 shadow-lg mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-amber-400 font-semibold">
                  Executive Privilege Active · {profile?.role?.replace(/_/g, ' ').toUpperCase()}
                </span>
              </div>
              <h3 className="text-xl font-serif text-white tracking-wide">
                Commerce OS Command Station
              </h3>
              <p className="text-xs text-neutral-400 mt-1">
                Your credentials authorize live storefront layout control, inventory adjustments, orders fulfillment, and staff RBAC grants.
              </p>
            </div>
            <a
              href="/admin"
              className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs uppercase tracking-widest rounded-lg transition-colors whitespace-nowrap shadow"
            >
              Open Admin Console ↗
            </a>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 mt-4 text-xs font-mono">
            <a
              href="/admin/studio"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Storefront</span>
              <span className="text-white font-medium mt-1">Visual Studio</span>
            </a>
            <a
              href="/admin/inventory"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Catalog</span>
              <span className="text-white font-medium mt-1">Inventory Matrix</span>
            </a>
            <a
              href="/admin/orders"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Operations</span>
              <span className="text-white font-medium mt-1">Orders ({orders.length})</span>
            </a>
            <a
              href="/admin/promotions/coupons"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Marketing</span>
              <span className="text-white font-medium mt-1">Coupons</span>
            </a>
            <a
              href="/admin/settings"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Global</span>
              <span className="text-white font-medium mt-1">Store Config</span>
            </a>
            <a
              href="/admin/security"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">System</span>
              <span className="text-white font-medium mt-1">Security</span>
            </a>
            <a
              href="/admin/system/health"
              className="p-3 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-800 rounded-xl transition-all hover:border-amber-500/50 flex flex-col justify-between"
            >
              <span className="text-neutral-400 text-[10px] uppercase">Edge Ops</span>
              <span className="text-white font-medium mt-1">System Health</span>
            </a>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mb-8 p-4 rounded-lg border text-xs ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Orders Section (Reference 2-Column Layout with Montserrat Typography) */}
      <section
        aria-label="My Orders"
        className="bg-[#f1f3f6] border border-[#e0e0e0] rounded-[2px] p-4 sm:p-5"
        style={fontStyle}
      >
        {/* Breadcrumb */}
        <nav aria-label="Orders breadcrumb" className="text-[12px] text-[#878787] mb-3 flex items-center gap-1.5 flex-wrap">
          <a href="/" className="hover:text-[#212121] transition-colors">Home</a>
          <span>&rsaquo;</span>
          <a href="/account" className="hover:text-[#212121] transition-colors">My Account</a>
          <span>&rsaquo;</span>
          <span className="text-[#212121] font-medium">My Orders</span>
        </nav>

        <div className="flex flex-col lg:flex-row gap-4 items-start">
          {/* Left Sidebar: Filters */}
          <aside className="w-full lg:w-[250px] flex-shrink-0 bg-white border border-[#e0e0e0] rounded-[2px] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="px-4 py-3.5 border-b border-[#f0f0f0] flex items-center justify-between">
              <h2 className="text-[18px] font-medium text-[#212121] m-0">Filters</h2>
              {(orderStatusFilters.length > 0 || orderTimeFilters.length > 0 || orderSearchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilters([]);
                    setOrderTimeFilters([]);
                    setOrderSearchInput('');
                    setOrderSearchQuery('');
                  }}
                  className="text-[11px] uppercase tracking-wider text-[#2874f0] hover:underline font-medium"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="px-4 py-3.5 border-b border-[#f0f0f0]">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#212121] mb-2.5">
                ORDER STATUS
              </h3>
              <div className="space-y-2 text-[13px] text-[#212121]">
                {[
                  { key: 'on_the_way', label: 'On the way' },
                  { key: 'delivered', label: 'Delivered' },
                  { key: 'cancelled', label: 'Cancelled' },
                  { key: 'returned', label: 'Returned' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={orderStatusFilters.includes(opt.key)}
                      onChange={() => toggleOrderStatusFilter(opt.key)}
                      className="w-3.5 h-3.5 rounded-[2px] border-[#c2c2c2] accent-[#2874f0] cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#212121] mb-2.5">
                ORDER TIME
              </h3>
              <div className="space-y-2 text-[13px] text-[#212121]">
                {[
                  { key: 'last_30_days', label: 'Last 30 days' },
                  { key: '2026', label: '2026' },
                  { key: '2025', label: '2025' },
                  { key: 'older', label: 'Older' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={orderTimeFilters.includes(opt.key)}
                      onChange={() => toggleOrderTimeFilter(opt.key)}
                      className="w-3.5 h-3.5 rounded-[2px] border-[#c2c2c2] accent-[#2874f0] cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </aside>

          {/* Right Column: Search Bar + Order Cards */}
          <div className="flex-1 min-w-0 w-full">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setOrderSearchQuery(orderSearchInput);
              }}
              className="flex w-full mb-4 bg-white border border-[#dbdbdb] rounded-[2px] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
            >
              <input
                type="text"
                value={orderSearchInput}
                onChange={(e) => {
                  setOrderSearchInput(e.target.value);
                  setOrderSearchQuery(e.target.value);
                }}
                placeholder="Search your orders here"
                aria-label="Search your orders here"
                className="flex-1 px-4 py-2.5 text-[14px] text-[#212121] placeholder-[#878787] bg-white focus:outline-none min-w-0"
              />
              <button
                type="submit"
                className="px-4 sm:px-5 py-2.5 bg-[#2874f0] hover:bg-[#1e60d5] text-white text-[13px] font-medium flex items-center gap-2 flex-shrink-0 transition-colors cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <span>Search Orders</span>
              </button>
            </form>

            {orders.length === 0 ? (
              <div className="bg-white border border-[#dbdbdb] p-10 text-center rounded-[2px]">
                <p className="text-[14px] text-[#878787] mb-4">
                  You have not placed any wardrobe orders yet.
                </p>
                <a
                  href="/#mastery"
                  className="inline-block px-7 py-2.5 bg-[#2874f0] text-white text-[13px] font-medium rounded-[2px] hover:bg-[#1e60d5] transition-colors"
                >
                  Explore Tailoring
                </a>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bg-white border border-[#dbdbdb] p-8 text-center rounded-[2px]">
                <p className="text-[14px] text-[#212121] mb-2">No matching orders found.</p>
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilters([]);
                    setOrderTimeFilters([]);
                    setOrderSearchInput('');
                    setOrderSearchQuery('');
                  }}
                  className="text-[13px] text-[#2874f0] hover:underline font-medium"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div>
                {filteredOrders.map((order) => {
                  const canCancel = ['pending', 'awaiting_capture', 'confirmed', 'processing'].includes(order.status);
                  const canReturn = order.status === 'delivered';
                  const leadItem = order.items && order.items.length > 0 ? order.items[0] : null;
                  const extraCount = order.items && order.items.length > 1 ? order.items.length - 1 : 0;
                  const trackHref = `/orders/track?order=${encodeURIComponent(order.orderNumber)}${email ? `&email=${encodeURIComponent(email)}` : ''}`;

                  const isDelivered = order.status === 'delivered';
                  const isCancelled = order.status === 'cancelled';
                  const isReturned = ['returned', 'return_requested', 'refunded'].includes(order.status);

                  const deliveredDateStr = order.deliveredAt
                    ? new Date(order.deliveredAt).toLocaleDateString('en-IN', { month: 'short', day: '2-digit' })
                    : '';
                  const placedDateStr = new Date(order.createdAt).toLocaleDateString('en-IN', {
                    weekday: 'short',
                    month: 'short',
                    day: '2-digit',
                  });

                  const statusHeading = isDelivered
                    ? `Delivered${deliveredDateStr ? ` on ${deliveredDateStr}` : ''}`
                    : isCancelled
                      ? 'Cancelled'
                      : isReturned
                        ? 'Returned / Refunded'
                        : `Order placed on ${placedDateStr}`;

                  const statusSubtext = isDelivered
                    ? 'Your item has been delivered'
                    : isCancelled
                      ? 'Your order has been cancelled.'
                      : isReturned
                        ? 'Return / refund is being processed.'
                        : 'Your Order has been placed.';

                  const dotClass = isDelivered
                    ? 'bg-[#26a541]'
                    : isCancelled
                      ? 'bg-[#ff6161]'
                      : isReturned
                        ? 'bg-[#ff9f00]'
                        : 'border-2 border-[#26a541] bg-white';

                  return (
                    <div
                      key={order.id}
                      className="orders-item-card bg-white border border-[#dbdbdb] rounded-[2px] hover:shadow-md transition-shadow"
                      style={{ margin: '0px 0px 8px', padding: '16px', backgroundColor: '#FFFFFF', minHeight: '108.6px' }}
                    >
                      <div className="flex flex-col md:flex-row md:items-start gap-4">
                        {/* Left: Thumbnail + Product Title & Variant */}
                        <div className="flex items-start flex-1 min-w-0">
                          <a
                            href={trackHref}
                            className="flex items-center justify-center flex-shrink-0"
                            style={{ width: '148.65px', height: '75px', maxWidth: '38%' }}
                          >
                            {leadItem?.image ? (
                              <img
                                src={leadItem.image}
                                alt={leadItem.title || order.orderNumber}
                                style={{ width: '56.25px', height: '75px', margin: '0px 9.375px' }}
                                className="object-cover object-top flex-shrink-0"
                                loading="lazy"
                              />
                            ) : (
                              <div
                                style={{ width: '56.25px', height: '75px', margin: '0px 9.375px' }}
                                className="bg-[#f5f3ee] border border-[#e5e5e5] flex items-center justify-center text-[11px] font-semibold text-[#212121]"
                              >
                                DD
                              </div>
                            )}
                          </a>

                          <div className="flex-1 min-w-0" style={{ minHeight: '75px', maxWidth: '396.35px' }}>
                            <a
                              href={trackHref}
                              className="block text-[#212121] hover:text-[#2874f0] transition-colors truncate"
                              style={{ fontSize: '14px', lineHeight: '19.6px', margin: '0px 0px 10px' }}
                            >
                              {leadItem?.title || `Order ${order.orderNumber}`}
                              {extraCount > 0 ? ` (+${extraCount} more)` : ''}
                            </a>

                            <div
                              className="flex flex-wrap items-center text-[#878787]"
                              style={{ fontSize: '12px', lineHeight: '16.8px', margin: '0px 0px 5px' }}
                            >
                              {leadItem?.color && (
                                <span style={{ padding: '0px 8px 0px 0px' }}>
                                  Color: {leadItem.color}
                                </span>
                              )}
                              {leadItem?.size && (
                                <span style={{ padding: '0px 8px 0px 0px' }}>
                                  Size: {leadItem.size}
                                </span>
                              )}
                              <span>Order #{order.orderNumber}</span>
                            </div>
                          </div>
                        </div>

                        {/* Middle: Price */}
                        <div
                          className="w-full md:w-[198.11px] flex-shrink-0 text-[#212121]"
                          style={{ fontSize: '14px', minHeight: '24px' }}
                        >
                          {formatMoney(order.totalPaise, order.totalFormatted)}
                        </div>

                        {/* Right: Status & Actions */}
                        <div
                          className="w-full md:w-[320px] xl:w-[396.35px] flex-shrink-0"
                          style={{ minHeight: '75px' }}
                        >
                          <div className="flex items-center">
                            <span
                              className={`inline-block rounded-full flex-shrink-0 ${dotClass}`}
                              style={{ width: '10px', height: '10px', margin: '0px 8px 0px 0px' }}
                              aria-hidden="true"
                            />
                            <span
                              className="font-medium text-[#212121]"
                              style={{ fontSize: '14px', lineHeight: '16px' }}
                            >
                              {statusHeading}
                            </span>
                          </div>

                          <div
                            className="text-[#212121]"
                            style={{ fontSize: '12px', lineHeight: '16.8px', margin: '8px 0px 0px' }}
                          >
                            {statusSubtext}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-3.5 text-[12px]">
                            <a
                              href={trackHref}
                              className="text-[#2874f0] hover:underline font-medium"
                            >
                              Track Live
                            </a>
                            <button
                              type="button"
                              onClick={() => handleViewInvoice(order.id)}
                              className="text-[#2874f0] hover:underline font-medium cursor-pointer"
                            >
                              Invoice
                            </button>
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelOrderId(order.id);
                                  setReturnOrderId(null);
                                }}
                                className="text-red-600 hover:underline font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            {canReturn && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReturnOrderId(order.id);
                                  setCancelOrderId(null);
                                }}
                                className="text-[#2874f0] hover:underline font-medium cursor-pointer"
                              >
                                Request Return
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {cancelOrderId === order.id && (
                        <form onSubmit={handleConfirmCancel} className="mt-4 pt-3 border-t border-neutral-100 space-y-2">
                          <label htmlFor={`cancel-reason-${order.id}`} className="block text-[11px] font-medium uppercase text-[#212121]">
                            Cancellation Reason
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              id={`cancel-reason-${order.id}`}
                              type="text"
                              required
                              value={cancelReason}
                              onChange={(e) => setCancelReason(e.target.value)}
                              placeholder="Size adjustment / change of plans"
                              className="flex-1 border border-[#dbdbdb] px-3 py-2 text-xs rounded-[2px] focus:outline-none focus:border-[#2874f0]"
                            />
                            <button
                              type="submit"
                              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs uppercase tracking-wider rounded-[2px]"
                            >
                              Confirm Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelOrderId(null)}
                              className="px-3 py-2 text-xs text-[#878787] hover:text-[#212121]"
                            >
                              Dismiss
                            </button>
                          </div>
                        </form>
                      )}

                      {returnOrderId === order.id && (
                        <form onSubmit={handleConfirmReturn} className="mt-4 pt-3 border-t border-neutral-100 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              required
                              aria-label="Return reason"
                              value={returnReason}
                              onChange={(e) => setReturnReason(e.target.value)}
                              placeholder="Describe fit or garment concern..."
                              className="sm:col-span-2 border border-[#dbdbdb] px-3 py-2 text-xs rounded-[2px] focus:outline-none focus:border-[#2874f0]"
                            />
                            <select
                              aria-label="Return resolution"
                              value={returnResolution}
                              onChange={(e) => setReturnResolution(e.target.value as 'refund' | 'exchange')}
                              className="border border-[#dbdbdb] px-3 py-2 text-xs rounded-[2px] bg-white"
                            >
                              <option value="refund">Refund to Source</option>
                              <option value="exchange">Size Exchange</option>
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              className="px-4 py-2 bg-[#2874f0] hover:bg-[#1e60d5] text-white text-xs uppercase tracking-wider rounded-[2px]"
                            >
                              Submit Return Request
                            </button>
                            <button
                              type="button"
                              onClick={() => setReturnOrderId(null)}
                              className="px-3 py-2 text-xs text-[#878787] hover:text-[#212121]"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Grid: Invoice & Profile / Address Book */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">

          {/* Invoice Modal */}
          {invoiceData && (
            <div className="bg-neutral-50 border border-neutral-300 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase text-neutral-500 block">Tax Invoice Summary</span>
                  <h3 className="text-sm font-semibold text-neutral-900 font-mono">{invoiceData.invoiceNumber}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInvoiceData(null)}
                  className="text-xs underline text-neutral-600 hover:text-black"
                >
                  Close Invoice
                </button>
              </div>
              <div className="text-xs text-neutral-700 space-y-1">
                <p><strong>Billed To:</strong> {invoiceData.billingName}</p>
                <p>
                  <strong>Destination:</strong> {invoiceData.shippingAddress?.line1}, {invoiceData.shippingAddress?.city}, {invoiceData.shippingAddress?.state} - {invoiceData.shippingAddress?.pincode}
                </p>
              </div>
              <div className="divide-y divide-neutral-200 text-xs">
                {(invoiceData.items || []).map((item: any, idx: number) => (
                  <div key={idx} className="py-2 flex justify-between">
                    <span>
                      {item.title} &times; {item.quantity} {item.hsnCode ? `(HSN ${item.hsnCode})` : ''}
                    </span>
                    <span className="font-mono">
                      ₹ {((item.totalPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
              <div className="border-t border-neutral-200 pt-3 text-xs space-y-1">
                <div className="flex justify-between text-neutral-600">
                  <span>GST Included:</span>
                  <span className="font-mono">
                    ₹ {((invoiceData.taxPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-neutral-900">
                  <span>Invoice Total:</span>
                  <span className="font-mono">
                    ₹ {((invoiceData.totalPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Col: Profile Edit, Addresses, Privacy (DPDP) */}
        <div className="space-y-8">
          {/* Profile Settings */}
          <section className="bg-white border border-neutral-200/90 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-900">Profile Details</h2>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label htmlFor="profile-name" className="block text-[11px] font-mono text-neutral-500 uppercase mb-1">
                  Full Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3 border border-neutral-300 rounded text-xs focus:outline-none focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="profile-phone" className="block text-[11px] font-mono text-neutral-500 uppercase mb-1">
                  Mobile Number
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full h-10 px-3 border border-neutral-300 rounded text-xs focus:outline-none focus:border-black"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest rounded transition-colors disabled:opacity-50"
              >
                {isSavingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </section>

          {/* Delivery Address Book */}
          <section className="space-y-4">
            <div className="pb-2 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="text-base font-medium text-neutral-900">Delivery Address Book</h2>
              <button
                type="button"
                onClick={() => setShowAddressForm((v) => !v)}
                className="text-xs underline text-neutral-700 hover:text-black"
              >
                {showAddressForm ? 'Close' : '+ Add New'}
              </button>
            </div>

            {showAddressForm && (
              <form onSubmit={handleCreateAddress} className="bg-white border border-neutral-200 rounded-xl p-4 space-y-2.5">
                <input
                  type="text"
                  required
                  placeholder="Recipient Full Name"
                  value={addrForm.fullName}
                  onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })}
                  className="w-full h-9 px-3 border border-neutral-300 rounded text-xs"
                />
                <input
                  type="tel"
                  required
                  placeholder="10-digit Mobile"
                  value={addrForm.phone}
                  onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                  className="w-full h-9 px-3 border border-neutral-300 rounded text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Street Address Line 1"
                  value={addrForm.line1}
                  onChange={(e) => setAddrForm({ ...addrForm, line1: e.target.value })}
                  className="w-full h-9 px-3 border border-neutral-300 rounded text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="City"
                    value={addrForm.city}
                    onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                    className="h-9 px-3 border border-neutral-300 rounded text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="6-digit Pincode"
                    value={addrForm.pincode}
                    onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })}
                    className="h-9 px-3 border border-neutral-300 rounded text-xs"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="State"
                  value={addrForm.state}
                  onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                  className="w-full h-9 px-3 border border-neutral-300 rounded text-xs"
                />
                <button
                  type="submit"
                  disabled={isSavingAddr}
                  className="w-full py-2 bg-neutral-900 text-white text-xs uppercase tracking-wider rounded"
                >
                  {isSavingAddr ? 'Saving...' : 'Save Address'}
                </button>
              </form>
            )}

            {addresses.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 p-5 rounded-xl text-center">
                <p className="text-xs text-neutral-500">No saved delivery addresses yet.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {addresses.map((addr) => (
                  <div key={addr.id} className="bg-white border border-neutral-200/90 rounded-xl p-4 text-xs space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-neutral-900">{addr.full_name}</p>
                      <button
                        type="button"
                        onClick={() => handleDeleteAddress(addr.id)}
                        className="text-[11px] text-neutral-400 hover:text-red-600 underline"
                      >
                        Remove
                      </button>
                    </div>
                    <p className="text-neutral-600">
                      {addr.line1}
                      {addr.line2 ? `, ${addr.line2}` : ''}
                    </p>
                    <p className="text-neutral-600">
                      {addr.city}, {addr.state} {addr.pincode}
                    </p>
                    <p className="text-neutral-500 font-mono">{addr.phone}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Privacy & DPDP Controls */}
          <section className="bg-neutral-50 border border-neutral-200 rounded-xl p-5 space-y-3">
            <h2 className="text-xs font-mono uppercase tracking-widest text-neutral-500">
              Data Privacy &amp; Governance
            </h2>
            <button
              type="button"
              onClick={handleExportData}
              disabled={isExporting}
              className="w-full py-2.5 border border-neutral-300 bg-white hover:border-black text-neutral-800 text-xs uppercase tracking-wider rounded transition-colors"
            >
              {isExporting ? 'Preparing Archive...' : 'Download Personal Data (JSON)'}
            </button>

            {!confirmDeleteStep ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteStep(true)}
                className="w-full py-2.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs uppercase tracking-wider rounded transition-colors"
              >
                Request Account Erasure
              </button>
            ) : (
              <div className="p-3 bg-red-50 border border-red-200 rounded space-y-2 text-xs text-red-800">
                <p>This permanently anonymizes your profile &amp; saved addresses. Active in-flight orders must complete first.</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleEraseAccount}
                    className="flex-1 py-2 bg-red-700 text-white rounded text-[11px] uppercase tracking-wider"
                  >
                    {isDeleting ? 'Erasing...' : 'Confirm Erase'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteStep(false)}
                    className="px-3 py-2 border border-neutral-300 bg-white text-neutral-700 rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default AccountExperience;
