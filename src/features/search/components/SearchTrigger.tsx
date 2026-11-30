import React, { useEffect } from 'react';
import { openSearch } from '../store/search.store';
import { fetchProducts } from '../../catalog/api/catalog.api';

let searchCatalogWarmed = false;
function warmSearchCatalogOnce() {
  if (searchCatalogWarmed) return;
  searchCatalogWarmed = true;
  void fetchProducts({ limit: 48 }).catch(() => {
    searchCatalogWarmed = false;
  });
}

export const SearchTrigger: React.FC = () => {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        warmSearchCatalogOnce();
        openSearch();
        return;
      }
      if (!isEditable && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        warmSearchCatalogOnce();
        openSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <button
      type="button"
      className="header-icon-link dd-search-trigger bg-transparent border-0 cursor-pointer p-0 text-current inline-flex items-center justify-center md:!w-auto md:!h-9 md:!px-3.5 md:!rounded-full md:gap-2 md:border md:border-neutral-200 md:bg-neutral-50/80 md:hover:border-neutral-900 md:hover:bg-white transition-all"
      aria-label="Search Collection (Shortcut: / or Ctrl+K)"
      title="Search collection (Press / or Ctrl+K)"
      onMouseEnter={warmSearchCatalogOnce}
      onFocus={warmSearchCatalogOnce}
      onClick={(e) => {
        e.preventDefault();
        warmSearchCatalogOnce();
        openSearch();
      }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="10.5" cy="10.5" r="7.5"></circle>
        <line x1="21" y1="21" x2="16" y2="16"></line>
      </svg>
      <span className="hidden md:inline text-[11px] font-montserrat uppercase tracking-[0.14em] text-neutral-700">
        Search
      </span>
      <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono text-neutral-400 bg-white border border-neutral-200 rounded">
        /
      </kbd>
    </button>
  );
};

export default SearchTrigger;

