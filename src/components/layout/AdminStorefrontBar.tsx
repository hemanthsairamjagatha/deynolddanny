import React, { useState, useEffect } from 'react';
import { getAccessToken, getStoredClientEmail, getStoredClientName, hasSessionHint, ensureAuthenticatedSession } from '../../lib/api/client';
import { getProfileApi } from '../../features/auth/api/auth.api';

export const AdminStorefrontBar: React.FC = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isFlushing, setIsFlushing] = useState(false);

  const handleFlushCache = async () => {
    setIsFlushing(true);
    try {
      const token = getAccessToken() || (await ensureAuthenticatedSession());
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      await fetch('/api/admin/system/flush-cache', { method: 'POST', credentials: 'include', headers });
      const liveCmsModule = await import('../../lib/storefront/live-cms');
      await liveCmsModule.hydrateLiveStorefront();
    } catch {
      // Fallback: reload page
      window.location.reload();
    } finally {
      setIsFlushing(false);
    }
  };

  useEffect(() => {
    let active = true;

    const checkAdmin = async () => {
      if (!hasSessionHint()) return;
      let token = getAccessToken();
      if (!token) {
        token = await ensureAuthenticatedSession();
      }
      if (!token || !active) return;

      try {
        const res = await getProfileApi();
        if (active && res.success && res.data) {
          const userRole = res.data.role?.toLowerCase().trim();
          if (userRole && ['role_super_admin', 'superadmin', 'admin', 'staff', 'super_admin'].includes(userRole)) {
            setIsAdmin(true);
            setRole(res.data.role || 'Super Admin');
            setEmail(res.data.email || getStoredClientEmail());
            setName(res.data.fullName || getStoredClientName());
          }
        }
      } catch {
        // Not admin or unauthenticated
      }
    };

    checkAdmin();

    const handleAdminEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ role?: string; email?: string; name?: string }>).detail;
      if (detail?.role && ['role_super_admin', 'superadmin', 'admin', 'staff', 'super_admin'].includes(detail.role.toLowerCase().trim())) {
        setIsAdmin(true);
        setRole(detail.role);
        if (detail.email) setEmail(detail.email);
        if (detail.name) setName(detail.name);
      }
    };

    window.addEventListener('dd:admin-session', handleAdminEvent);
    return () => {
      active = false;
      window.removeEventListener('dd:admin-session', handleAdminEvent);
    };
  }, []);

  // Modify Mode DOM Badges Injector / Highlighter for Main Homepage
  useEffect(() => {
    if (!isAdmin) return;

    const sectionConfigs = [
      { id: 'hero', label: 'Modify Runway Hero Banner', href: '/admin/studio' },
      { id: 'thread-of-mastery', label: 'Modify Best Sellers & Inventory', href: '/admin/inventory' },
      { id: 'categories', label: 'Modify Category 3x2 Grid', href: '/admin/catalog/categories' },
      { id: 'new-arrival', label: 'Modify New Arrival & Catalog', href: '/admin/catalog/products' },
      { id: 'bottom-categories', label: 'Modify Curated Capsules & Collections', href: '/admin/catalog/collections' },
      { id: 'latest-news', label: 'Modify Style Layering Lookbook', href: '/admin/studio' },
      { id: 'footer', label: 'Modify Brand Identity & Navigation', href: '/admin/brand' },
    ];

    if (isEditMode) {
      document.body.classList.add('dd-admin-edit-mode-active');
      for (const sc of sectionConfigs) {
        const el = document.getElementById(sc.id);
        if (el) {
          el.style.position = 'relative';
          if (!el.querySelector('.dd-live-modify-badge')) {
            const badge = document.createElement('a');
            badge.className = 'dd-live-modify-badge';
            badge.href = sc.href;
            badge.target = '_blank';
            badge.rel = 'noopener noreferrer';
            badge.style.cssText = `
              position: absolute;
              top: 14px;
              right: 18px;
              z-index: 40;
              background-color: #171717;
              color: #f5f5f5;
              border: 1px solid #d97706;
              border-radius: 9999px;
              padding: 6px 14px;
              font-size: 10px;
              font-family: 'Montserrat', monospace, sans-serif;
              text-transform: uppercase;
              letter-spacing: 0.14em;
              font-weight: 600;
              text-decoration: none;
              box-shadow: 0 4px 14px rgba(0,0,0,0.35);
              display: flex;
              align-items: center;
              gap: 6px;
              transition: all 0.2s ease;
            `;
            const iconSpan = document.createElement('span');
            iconSpan.style.color = '#fbbf24';
            iconSpan.textContent = '✎';
            const labelSpan = document.createElement('span');
            labelSpan.textContent = sc.label;
            const arrowSpan = document.createElement('span');
            arrowSpan.style.opacity = '0.7';
            arrowSpan.textContent = '↗';
            badge.appendChild(iconSpan);
            badge.appendChild(labelSpan);
            badge.appendChild(arrowSpan);
            badge.onmouseenter = () => { badge.style.backgroundColor = '#d97706'; badge.style.color = '#ffffff'; };
            badge.onmouseleave = () => { badge.style.backgroundColor = '#171717'; badge.style.color = '#f5f5f5'; };
            el.appendChild(badge);
          }
        }
      }
    } else {
      document.body.classList.remove('dd-admin-edit-mode-active');
      document.querySelectorAll('.dd-live-modify-badge').forEach((el) => el.remove());
    }

    return () => {
      document.querySelectorAll('.dd-live-modify-badge').forEach((el) => el.remove());
    };
  }, [isAdmin, isEditMode]);

  if (!isAdmin) return null;

  const fontStyle = {
    fontFamily: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  };

  if (isCollapsed) {
    return (
      <div className="fixed bottom-5 left-5 z-[100]" style={fontStyle}>
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className="flex items-center gap-2 px-3.5 py-2 bg-neutral-950 text-amber-400 border border-amber-600/60 rounded-full shadow-2xl hover:bg-neutral-900 transition-all text-xs font-mono font-medium group"
          title="Expand Commerce OS Staff Bar"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[11px] uppercase tracking-wider font-semibold text-white">Commerce OS</span>
          <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 rounded text-[9px]">
            {role?.replace(/_/g, ' ').toUpperCase() || 'ADMIN'}
          </span>
          <span className="text-neutral-400 group-hover:text-white transition-colors ml-1">▲</span>
        </button>
      </div>
    );
  }

  return (
    <aside
      className="bg-neutral-950 text-neutral-200 border-b border-amber-900/40 px-3 sm:px-6 py-2 text-xs relative z-[99] shadow-xl"
      style={fontStyle}
      aria-label="Commerce OS Storefront Management Bar"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Left: Identity & Live Connection Status */}
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono tracking-widest uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Commerce OS Active
          </span>
          <span className="text-[11px] font-mono text-neutral-300 hidden md:inline">
            <span className="font-semibold text-white">{name || email || 'Staff'}</span>
            <span className="text-amber-500/90 ml-1.5 font-sans uppercase text-[10px] tracking-wider px-1.5 py-0.5 bg-neutral-900 rounded">
              {role?.replace(/_/g, ' ') || 'Super Admin'}
            </span>
          </span>
        </div>

        {/* Center: Live Action Gateway Links */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setIsEditMode((prev) => !prev)}
            className={`px-3 py-1 rounded text-[11px] font-semibold tracking-wider uppercase transition-all flex items-center gap-1.5 ${
              isEditMode
                ? 'bg-amber-500 text-black shadow-md'
                : 'bg-neutral-800 text-amber-400 hover:bg-neutral-700 border border-amber-500/40'
            }`}
            title="Toggle Visual In-Page Edit Badges on Homepage"
          >
            <span>✎</span>
            <span>{isEditMode ? 'Modify Mode: ON' : 'Modify Mode: OFF'}</span>
          </button>

          <a
            href="/admin/operations"
            className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 rounded text-[11px] border border-amber-500/30 transition-colors inline-flex items-center gap-1 font-medium"
          >
            <span>Command Hub</span>
          </a>

          <a
            href="/admin/studio"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors hidden lg:inline-flex items-center gap-1"
          >
            <span>Studio</span>
          </a>

          <a
            href="/admin/inventory"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors inline-flex items-center gap-1"
          >
            <span>Inventory</span>
          </a>

          <a
            href="/admin/orders"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors inline-flex items-center gap-1"
          >
            <span>Orders</span>
          </a>

          <a
            href="/admin/promotions/coupons"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors hidden sm:inline-flex items-center gap-1"
          >
            <span>Coupons</span>
          </a>

          <a
            href="/admin/settings"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors hidden md:inline-flex items-center gap-1"
          >
            <span>Settings</span>
          </a>

          <a
            href="/admin/security"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors hidden sm:inline-flex items-center gap-1"
          >
            <span>Security</span>
          </a>

          <a
            href="/admin/system/health"
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded text-[11px] border border-neutral-800 transition-colors hidden xl:inline-flex items-center gap-1"
          >
            <span>Health</span>
          </a>

          <button
            type="button"
            onClick={handleFlushCache}
            disabled={isFlushing}
            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-amber-400 hover:text-amber-300 rounded text-[11px] border border-neutral-800 transition-colors inline-flex items-center gap-1 disabled:opacity-50"
            title="Flush Edge KV and Re-Hydrate Storefront Live"
          >
            <span>⚡</span>
            <span>{isFlushing ? 'Flushing…' : 'Flush Cache'}</span>
          </button>

          <a
            href="/admin"
            className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-medium tracking-wide transition-colors inline-flex items-center gap-1 shadow-sm"
          >
            <span>Admin Console</span>
            <span>↗</span>
          </a>
        </div>

        {/* Right: Minimize button */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className="text-neutral-400 hover:text-white text-xs px-2 py-0.5 rounded hover:bg-neutral-900 transition-colors"
            title="Minimize Bar"
          >
            Collapse ▼
          </button>
        </div>
      </div>
    </aside>
  );
};
