import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { operations as opsApi } from '../lib/api';
import { describeAdminAction, fmtRelativeTime } from '../lib/formatAudit';

interface NavItem { label: string; path: string; permissions?: string[]; icon: React.ReactNode; }
interface NavGroup { group: string; items: NavItem[]; }

function NavIcon({ children }: { children: React.ReactNode }) {
  return <span className="w-4 h-4 flex items-center justify-center flex-shrink-0">{children}</span>;
}

const NAV: NavGroup[] = [
  {
    group: 'Overview',
    items: [
      { label: 'Dashboard', path: '/dashboard', permissions: ['dashboard.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg></NavIcon> },
      { label: 'Live Operations', path: '/operations', permissions: ['dashboard.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'Storefront',
    items: [
      { label: 'Visual Studio', path: '/studio', permissions: ['cms.read', 'cms.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg></NavIcon> },
      { label: 'Style Layering', path: '/style-layering', permissions: ['cms.read', 'cms.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg></NavIcon> },
      { label: 'Brand Identity', path: '/brand', permissions: ['brand.write', 'cms.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" /></svg></NavIcon> },
      { label: 'Navigation', path: '/navigation', permissions: ['navigation.write', 'cms.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg></NavIcon> },
      { label: 'Media Library', path: '/media', permissions: ['media.read', 'media.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'Catalogue',
    items: [
      { label: 'Products', path: '/catalog/products', permissions: ['catalog.read', 'catalog.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg></NavIcon> },
      { label: 'Categories', path: '/catalog/categories', permissions: ['catalog.read', 'cms.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg></NavIcon> },
      { label: 'Collections', path: '/catalog/collections', permissions: ['catalog.read', 'cms.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg></NavIcon> },
      { label: 'Size Guides', path: '/catalog/size-guides', permissions: ['catalog.read', 'catalog.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'Operations',
    items: [
      { label: 'Inventory', path: '/inventory', permissions: ['inventory.read', 'inventory.adjust'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg></NavIcon> },
      { label: 'Orders', path: '/orders', permissions: ['orders.read', 'orders.fulfill'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg></NavIcon> },
      { label: 'Shipping & Shiprocket', path: '/shipping', permissions: ['orders.read', 'orders.fulfill', 'settings.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" /></svg></NavIcon> },
      { label: 'Payments & Check-Up', path: '/payments', permissions: ['orders.read', 'orders.refund', 'disputes.manage'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg></NavIcon> },
      { label: 'Customers', path: '/customers', permissions: ['customers.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg></NavIcon> },
      { label: 'Returns', path: '/returns', permissions: ['returns.manage', 'orders.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg></NavIcon> },
      { label: 'Disputes', path: '/disputes', permissions: ['disputes.manage', 'orders.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'Marketing',
    items: [
      { label: 'Coupons', path: '/promotions/coupons', permissions: ['coupons.read', 'coupons.write'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" /></svg></NavIcon> },
      { label: 'Newsletter', path: '/marketing/newsletter', permissions: ['customers.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg></NavIcon> },
      { label: 'Reviews', path: '/reviews', permissions: ['reviews.moderate'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg></NavIcon> },
      { label: 'Concierge', path: '/concierge', permissions: ['inquiries.manage'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'Insights',
    items: [
      { label: 'Analytics', path: '/analytics', permissions: ['analytics.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg></NavIcon> },
      { label: 'Messaging', path: '/messaging/templates', permissions: ['templates.write', 'logs.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg></NavIcon> },
    ],
  },
  {
    group: 'System',
    items: [
      { label: 'Settings', path: '/settings', permissions: ['settings.write', 'dashboard.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg></NavIcon> },
      { label: 'Security', path: '/security', permissions: ['security.manage', 'logs.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg></NavIcon> },
      { label: 'System Health', path: '/system/health', permissions: ['health.read', 'settings.write', 'logs.read'], icon: <NavIcon><svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></NavIcon> },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [opsDrawerOpen, setOpsDrawerOpen] = useState(false);
  const [hubSummary, setHubSummary] = useState<{
    counts: Record<string, number>;
    adminLogs: Record<string, unknown>[];
  } | null>(null);

  const actionCount = Number(hubSummary?.counts?.totalActionItems ?? 0);

  const refreshHubSummary = useCallback(() => {
    if (!user || !hasPermission('dashboard.read')) return;
    opsApi
      .hub()
      .then((res) => {
        if (res.success && res.data) {
          const d = res.data as Record<string, any>;
          setHubSummary({
            counts: (d.counts ?? {}) as Record<string, number>,
            adminLogs: Array.isArray(d.activity?.adminLogs) ? (d.activity.adminLogs as Record<string, unknown>[]) : [],
          });
        }
      })
      .catch(() => { /* ignore */ });
  }, [user]);

  useEffect(() => {
    refreshHubSummary();
  }, [refreshHubSummary, location.pathname]);

  useEffect(() => {
    if (!opsDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpsDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [opsDrawerOpen]);

  const visibleNav = useMemo(
    () =>
      NAV.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.permissions || item.permissions.length === 0 || item.permissions.some((p) => hasPermission(p)),
        ),
      })).filter((g) => g.items.length > 0),
    [user, hasPermission],
  );

  const breadcrumbs = useMemo(() => {
    const path = location.pathname.replace(/\/+$/, '') || '/dashboard';
    const crumbs: Array<{ label: string; to?: string }> = [{ label: 'Admin', to: '/dashboard' }];
    for (const g of NAV) {
      for (const item of g.items) {
        if (path === item.path) {
          crumbs.push({ label: g.group });
          crumbs.push({ label: item.label });
          return crumbs;
        }
        if (path.startsWith(`${item.path}/`)) {
          const tail = path.slice(item.path.length + 1);
          crumbs.push({ label: g.group });
          crumbs.push({ label: item.label, to: item.path });
          crumbs.push({ label: tail === 'new' ? 'Create New' : 'Detail / Edit' });
          return crumbs;
        }
      }
    }
    return crumbs;
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/sign-in');
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-ink-100">
        <Link to="/dashboard" onClick={() => setSidebarOpen(false)} className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="DEYNOLD DANNY"
            width={36}
            height={32}
            className="w-9 h-8 object-contain shrink-0"
          />
          <div>
            <p className="text-sm font-display font-semibold text-ink-900 leading-none">Deynold Danny</p>
            <p className="text-xs text-ink-400 mt-0.5">Commerce OS</p>
          </div>
        </Link>
      </div>

      {/* Nav */}
      <nav aria-label="Admin sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4 scrollbar-thin">
        {visibleNav.map(group => (
          <div key={group.group} className="mb-5">
            <p className="px-3 mb-1.5 text-xs font-semibold text-ink-400 uppercase tracking-widest">{group.group}</p>
            <div className="space-y-0.5">
              {group.items.map(item => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all ${
                      isActive
                        ? 'bg-ink-900 text-white font-medium'
                        : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
                    }`
                  }
                >
                  {item.icon}
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.path === '/operations' && actionCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500 text-white leading-none">
                      {actionCount > 99 ? '99+' : actionCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* User */}
      <div className="px-3 py-4 border-t border-ink-100">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-ink-50">
          <div className="w-7 h-7 rounded-full bg-gold-100 border border-gold-200 flex items-center justify-center flex-shrink-0">
            <span className="text-xs font-semibold text-gold-800">
              {(user?.name ?? user?.email ?? 'A')[0].toUpperCase()}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-ink-900 truncate">{user?.name ?? user?.email}</p>
            <p className="text-xs text-ink-400 capitalize">{user?.role?.replace('_', ' ')}</p>
          </div>
          <button onClick={handleLogout} title="Sign out" className="p-1 rounded-md hover:bg-ink-200 text-ink-400 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-ink-50 overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 min-w-[16rem] bg-white border-r border-ink-200 flex-shrink-0 overflow-x-hidden">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/50 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 bg-white h-full shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-ink-200 flex items-center px-4 lg:px-6 gap-4 flex-shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-lg hover:bg-ink-100 text-ink-500"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {/* Breadcrumbs */}
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-ink-500 min-w-0">
            {breadcrumbs.map((crumb, idx) => (
              <span key={`${crumb.label}-${idx}`} className="flex items-center gap-1.5 truncate">
                {idx > 0 && <span className="text-ink-300">/</span>}
                {crumb.to && idx < breadcrumbs.length - 1 ? (
                  <Link to={crumb.to} className="hover:text-ink-900 transition-colors">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={idx === breadcrumbs.length - 1 ? 'font-medium text-ink-900' : ''}>
                    {crumb.label}
                  </span>
                )}
              </span>
            ))}
          </nav>

          <div className="flex-1" />

          {/* Direct Live Operations Drawer & Quick Activity Check (Never discards unsaved form edits) */}
          {hasPermission('dashboard.read') && (
            <button
              type="button"
              onClick={() => {
                setOpsDrawerOpen(true);
                refreshHubSummary();
              }}
              aria-label="Open Live Operations & Activity Drawer"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                location.pathname.startsWith('/operations')
                  ? 'bg-ink-900 text-white border-ink-900'
                  : actionCount > 0
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-ink-50 text-ink-700 border-ink-200 hover:bg-ink-100'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${actionCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
              <span>{actionCount > 0 ? `${actionCount} Pending` : 'All Clear'}</span>
            </button>
          )}

          {/* Quick Operational Shortcuts */}
          <div className="hidden md:flex items-center gap-1.5">
            {hasPermission('catalog.write') && (
              <Link
                to="/catalog/products/new"
                className="px-2.5 py-1.5 text-xs font-medium bg-ink-900 text-white rounded-lg hover:bg-ink-800 transition-colors"
              >
                + Product
              </Link>
            )}
            {hasPermission('orders.read') && (
              <Link
                to="/orders"
                className="px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:text-ink-900 hover:bg-ink-100 rounded-lg transition-colors"
              >
                Orders
              </Link>
            )}
            {(hasPermission('orders.read') || hasPermission('orders.fulfill')) && (
              <Link
                to="/shipping"
                className="px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:text-ink-900 hover:bg-ink-100 rounded-lg transition-colors"
              >
                Shipping
              </Link>
            )}
            {(hasPermission('orders.read') || hasPermission('orders.refund')) && (
              <Link
                to="/payments"
                className="px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:text-ink-900 hover:bg-ink-100 rounded-lg transition-colors"
              >
                Payments
              </Link>
            )}
            {hasPermission('inventory.read') && (
              <Link
                to="/inventory"
                className="px-2.5 py-1.5 text-xs font-medium text-ink-600 hover:text-ink-900 hover:bg-ink-100 rounded-lg transition-colors"
              >
                Inventory
              </Link>
            )}
          </div>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            View Storefront
          </a>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8">
            {children}
          </div>
        </main>
      </div>

      {/* Live Operations & Admin Activity Quick Slide-Over Drawer */}
      {opsDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-ink-900/40 backdrop-blur-[1px]" onClick={() => setOpsDrawerOpen(false)} />
          <aside
            aria-label="Live Operations and Activity Drawer"
            className="relative w-full max-w-md bg-white h-full shadow-2xl border-l border-ink-200 flex flex-col"
          >
            <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">Live Operations &amp; Activity</h2>
                <p className="text-xs text-ink-500">Quick overview without leaving your current page.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpsDrawerOpen(false)}
                aria-label="Close drawer"
                className="p-1.5 rounded-lg text-ink-400 hover:text-ink-800 hover:bg-ink-100"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Store Action Checklist */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400 mb-2.5">
                  Store Action Checklist
                </p>
                <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 overflow-hidden">
                  {[
                    { label: 'Orders Ready to Ship', count: Number(hubSummary?.counts?.readyToShip ?? 0), to: '/operations?tab=orders' },
                    { label: 'Pending Payment / NDR', count: Number(hubSummary?.counts?.pendingOrders ?? 0), to: '/operations?tab=orders' },
                    {
                      label: 'Returns & Disputes',
                      count: Number(hubSummary?.counts?.pendingReturns ?? 0) + Number(hubSummary?.counts?.openDisputes ?? 0),
                      to: '/operations?tab=aftercare',
                    },
                    {
                      label: 'Concierge & Reviews',
                      count: Number(hubSummary?.counts?.openInquiries ?? 0) + Number(hubSummary?.counts?.pendingReviews ?? 0),
                      to: '/operations?tab=clients',
                    },
                    { label: 'Low Stock & Waitlist', count: Number(hubSummary?.counts?.lowStock ?? 0), to: '/operations?tab=inventory' },
                    { label: 'Unpublished Drafts', count: Number(hubSummary?.counts?.unpublishedDrafts ?? 0), to: '/operations?tab=queue' },
                  ].map((row) => (
                    <button
                      key={row.label}
                      type="button"
                      onClick={() => {
                        setOpsDrawerOpen(false);
                        navigate(row.to);
                      }}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-ink-50 transition-colors"
                    >
                      <span className="text-xs font-medium text-ink-800">{row.label}</span>
                      {row.count > 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          {row.count}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-700">✓ Clear</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Plain-English Admin Activity */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                    Recent Admin Activity
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsDrawerOpen(false);
                      navigate('/operations?tab=logs');
                    }}
                    className="text-xs text-gold-700 hover:text-gold-900 font-medium"
                  >
                    Full Log →
                  </button>
                </div>
                {!hubSummary || hubSummary.adminLogs.length === 0 ? (
                  <p className="text-xs text-ink-400 py-6 text-center border border-dashed border-ink-200 rounded-xl">
                    No recent admin actions logged yet.
                  </p>
                ) : (
                  <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 overflow-hidden">
                    {hubSummary.adminLogs.slice(0, 6).map((log, idx) => {
                      const desc = describeAdminAction(log);
                      return (
                        <div key={String(log.id ?? idx)} className="px-3.5 py-2.5 text-xs bg-white">
                          <p className="font-medium text-ink-900 leading-snug">{desc.title}</p>
                          <p className="text-[11px] text-ink-500 mt-0.5">
                            {String(log.admin_name || log.admin_email || 'Admin')} · {fmtRelativeTime(log.created_at)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-ink-100 bg-ink-50">
              <Link
                to="/operations"
                onClick={() => setOpsDrawerOpen(false)}
                className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-ink-900 text-white text-xs font-semibold hover:bg-ink-800 transition-colors"
              >
                Open Live Operations Workspace →
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
