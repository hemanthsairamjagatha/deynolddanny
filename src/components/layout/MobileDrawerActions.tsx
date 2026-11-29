import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  getStoredClientEmail,
  hasSessionHint,
} from '../../lib/api/client';
import { $wishlistCount } from '../../features/wishlist/store/wishlist.store';

export const MobileDrawerActions: React.FC = () => {
  const [email, setEmail] = useState<string | null>(null);
  const wishlistCount = useStore($wishlistCount);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      if (hasSessionHint()) {
        setEmail(getStoredClientEmail());
      } else {
        setEmail(null);
      }
    };
    sync();

    window.addEventListener('dd:session-cleared', sync);
    window.addEventListener('dd:client-profile-updated', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('dd:session-cleared', sync);
      window.removeEventListener('dd:client-profile-updated', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  const handleLinkClick = () => {
    const navToggle = document.getElementById('nav-toggle') as HTMLInputElement | null;
    if (navToggle && navToggle.checked) {
      navToggle.checked = false;
      navToggle.dispatchEvent(new Event('change'));
    }
  };

  const accountHref = email ? '/account' : '/account/sign-in';

  return (
    <div
      className="drawer-bottom-actions"
      data-testid="mobile-drawer-actions"
      data-account-href={accountHref}
    >
      {/* 1. Contact Us Action (Phone Icon 24x24 + Label) */}
      <a
        href="/contact"
        onClick={handleLinkClick}
        className="drawer-action-link"
        aria-label="Contact us"
      >
        <span className="drawer-action-icon-wrap">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
        </span>
        <span className="drawer-action-label">Contact us</span>
      </a>

      {/* 2. Orders Action (Package Icon 24x24 + Label) */}
      <a
        href="/orders/track"
        onClick={handleLinkClick}
        className="drawer-action-link"
        aria-label="Orders"
      >
        <span className="drawer-action-icon-wrap">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
            <line x1="12" y1="22.08" x2="12" y2="12" />
          </svg>
        </span>
        <span className="drawer-action-label">Orders</span>
      </a>

      {/* 3. Wishlist Action (Heart Icon 24x24 + Live Badge + Label) */}
      <a
        href="/wishlist"
        onClick={handleLinkClick}
        className="drawer-action-link"
        aria-label="Wishlist"
      >
        <span className="drawer-action-icon-wrap">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
          {wishlistCount > 0 && (
            <span className="drawer-action-badge" aria-label={`${wishlistCount} saved items`}>
              {wishlistCount}
            </span>
          )}
        </span>
        <span className="drawer-action-label">Wishlist</span>
      </a>
    </div>
  );
};

export default MobileDrawerActions;
