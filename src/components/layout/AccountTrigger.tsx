import React, { useState, useEffect, useRef } from 'react';
import {
  getStoredClientEmail,
  getStoredClientName,
  setStoredClientName,
  getAccessToken,
  hasSessionHint,
  ensureAuthenticatedSession,
} from '../../lib/api/client';
import { logoutApi, getProfileApi } from '../../features/auth/api/auth.api';

export const AccountTrigger: React.FC = () => {
  const [email, setEmail] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const syncSession = async () => {
      const stored = getStoredClientEmail();
      const storedName = getStoredClientName();
      if (storedName && active) setClientName(storedName);

      if (!hasSessionHint()) {
        if (active) {
          setEmail(null);
          setClientName(null);
          setUserRole(null);
        }
        return;
      }
      if (getAccessToken() && stored) {
        if (active) setEmail(stored);
        getProfileApi()
          .then((res) => {
            if (active && res.success && res.data) {
              if (res.data.fullName) {
                setClientName(res.data.fullName);
                setStoredClientName(res.data.fullName);
              }
              if (res.data.role) {
                setUserRole(res.data.role);
                window.dispatchEvent(new CustomEvent('dd:admin-session', { detail: { role: res.data.role, email: stored } }));
              }
            }
          })
          .catch(() => {});
        return;
      }
      const token = await ensureAuthenticatedSession();
      if (!active) return;
      if (token) {
        const userEmail = getStoredClientEmail() || stored;
        setEmail(userEmail);
        getProfileApi()
          .then((res) => {
            if (active && res.success && res.data) {
              if (res.data.fullName) {
                setClientName(res.data.fullName);
                setStoredClientName(res.data.fullName);
              }
              if (res.data.role) {
                setUserRole(res.data.role);
                window.dispatchEvent(new CustomEvent('dd:admin-session', { detail: { role: res.data.role, email: userEmail } }));
              }
            }
          })
          .catch(() => {});
      } else {
        setEmail(null);
        setClientName(null);
        setUserRole(null);
      }
    };

    syncSession();

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleCleared = () => {
      setEmail(null);
      setClientName(null);
      setUserRole(null);
    };
    const handleProfileUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ fullName?: string; role?: string }>).detail;
      if (detail?.fullName) {
        setClientName(detail.fullName);
      }
      if (detail?.role) {
        setUserRole(detail.role);
      }
    };
    const handlePageShow = () => {
      syncSession();
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('dd:session-cleared', handleCleared);
    window.addEventListener('dd:client-profile-updated', handleProfileUpdated);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      active = false;
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('dd:session-cleared', handleCleared);
      window.removeEventListener('dd:client-profile-updated', handleProfileUpdated);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  const handleLogout = async () => {
    await logoutApi();
    setEmail(null);
    setClientName(null);
    setUserRole(null);
    setIsOpen(false);
    window.location.href = '/';
  };

  const fontStyle = {
    fontFamily: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  };

  // If user is not logged in, render standard sign-in link
  if (!email) {
    return (
      <a
        href="/account/sign-in"
        className="header-icon-link relative flex items-center justify-center text-neutral-800 hover:text-black transition-colors"
        aria-label="Client Sign In"
        title="Sign In"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="7" r="4" />
          <path d="M5.5 21a6.5 6.5 0 0 1 13 0" />
        </svg>
      </a>
    );
  }

  const isAdmin = Boolean(
    userRole &&
      ['role_super_admin', 'superadmin', 'admin', 'staff', 'super_admin'].includes(
        userRole.toLowerCase().trim(),
      ),
  );

  // If user is logged in, render interactive account badge with dropdown
  return (
    <div className="relative inline-block text-left" ref={dropdownRef} style={fontStyle}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="header-icon-link relative flex items-center justify-center text-neutral-900 hover:text-black transition-colors cursor-pointer group"
        aria-label="Client Account Options"
        title={`Signed in as ${clientName || email}${isAdmin ? ' (Administrator)' : ''}`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="7" r="4" />
          <path d="M5.5 21a6.5 6.5 0 0 1 13 0" />
        </svg>
        {/* Active Session Indicator Dot: Gold for Admin, Emerald for Patron */}
        <span
          className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-white ${
            isAdmin ? 'bg-amber-500 shadow-sm animate-pulse' : 'bg-emerald-600'
          }`}
          title={isAdmin ? `Commerce OS Administrator (${userRole})` : 'Active Session'}
        />
        {clientName && (
          <span className="hidden xl:inline-block text-[10px] font-mono uppercase tracking-wider text-neutral-700 ml-1.5 max-w-[100px] truncate">
            {clientName.split(' ')[0]}
          </span>
        )}
      </button>

      {/* Luxury Account Dropdown Menu */}
      {isOpen && (
        <div
          className="absolute right-0 mt-3 w-72 bg-white border border-neutral-200/90 shadow-2xl rounded-md p-4 z-50 text-left animate-in fade-in slide-in-from-top-2 duration-150"
          style={fontStyle}
        >
          <div className="pb-3 border-b border-neutral-100">
            <div className="flex items-center justify-between gap-1 mb-1">
              <span
                className={`text-[10px] uppercase tracking-[0.2em] font-mono font-semibold block ${
                  isAdmin ? 'text-amber-700' : 'text-neutral-400'
                }`}
              >
                {isAdmin ? (userRole?.replace(/_/g, ' ').toUpperCase() || 'SUPER ADMIN') : 'Private Client'}
              </span>
              {isAdmin && (
                <span className="px-1.5 py-0.5 text-[9px] font-mono tracking-wider bg-amber-100 text-amber-800 rounded font-medium">
                  COMMERCE OS
                </span>
              )}
            </div>
            <h4 className="text-xs font-serif font-semibold text-neutral-900 tracking-wide truncate mb-0.5">
              {clientName || 'Valued Patron'}
            </h4>
            <p className="text-[11px] font-mono text-neutral-500 truncate" title={email}>
              {email}
            </p>
          </div>

          {/* Commerce OS Executive Gateway for Staff & Super Admins */}
          {isAdmin && (
            <div className="py-2.5 border-b border-neutral-100 space-y-2">
              <a
                href="/admin"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between px-3 py-2 text-xs font-medium text-amber-950 bg-amber-50 hover:bg-amber-100/90 rounded border border-amber-200/80 transition-colors group"
              >
                <div className="flex items-center gap-2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-700">
                    <path d="M12 2L2 7l10 5 10-5-10-5z" />
                    <path d="M2 17l10 5 10-5" />
                    <path d="M2 12l10 5 10-5" />
                  </svg>
                  <span>Commerce OS Admin</span>
                </div>
                <span className="text-[10px] font-mono text-amber-700 group-hover:translate-x-0.5 transition-transform">
                  Launch ↗
                </span>
              </a>

              <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
                <a
                  href="/admin/studio"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 hover:text-black rounded transition-colors text-center truncate"
                >
                  Visual Studio
                </a>
                <a
                  href="/admin/inventory"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 hover:text-black rounded transition-colors text-center truncate"
                >
                  Inventory
                </a>
                <a
                  href="/admin/orders"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 hover:text-black rounded transition-colors text-center truncate"
                >
                  Orders
                </a>
                <a
                  href="/admin/promotions/coupons"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 hover:text-black rounded transition-colors text-center truncate"
                >
                  Coupons
                </a>
              </div>
            </div>
          )}

          <div className="py-2 space-y-1">
            <a
              href="/account"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-2.5 py-2 text-xs text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              <span>Client Dashboard</span>
            </a>

            <a
              href="/orders/track"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-2.5 py-2 text-xs text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 22s-8-4.5-8-11.8A8 8 0 0 1 12 2a8 8 0 0 1 8 8.2c0 7.3-8 11.8-8 11.8z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>Track Orders</span>
            </a>

            <a
              href="/wishlist"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-2.5 py-2 text-xs text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              <span>Saved Wishlist</span>
            </a>
          </div>

          <div className="pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full text-left px-2.5 py-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 rounded transition-colors flex items-center gap-2"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
