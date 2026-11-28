import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { $isSearchOpen, openSearch, closeSearch } from '../store/search.store';
import { searchCatalog } from '../../catalog/api/catalog.api';
import type { ProductCardData } from '../../catalog/types/product.types';
import { $fxSnapshot, $selectedCountry, formatInrDisplayString } from '../../../lib/currency/currency.store';
import { applyCoupon, openCart } from '../../cart/store/cart.store';

export const SearchDialog: React.FC = () => {
  const isOpen = useStore($isSearchOpen);
  const selectedCountry = useStore($selectedCountry);
  const fx = useStore($fxSnapshot);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductCardData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [promoAppliedNotice, setPromoAppliedNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [isOpen]);

  // Footer / global custom event listener for opening search
  useEffect(() => {
    const handleOpen = () => openSearch();
    window.addEventListener('open-search-modal', handleOpen);
    return () => window.removeEventListener('open-search-modal', handleOpen);
  }, []);

  // Escape key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        closeSearch();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Debounced search against Cloudflare Worker backend
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await searchCatalog(query.trim());
        setResults(data);
      } catch {
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  if (!isOpen) return null;

  const trimmed = query.trim();
  const orderMatch = trimmed.match(/^#?(DD-\d{4}-[\w-]+|DD-[\w-]+)$/i);
  const matchedOrderNumber = orderMatch
    ? (orderMatch[1].toUpperCase().startsWith('DD-') ? orderMatch[1].toUpperCase() : `DD-${orderMatch[1].toUpperCase()}`)
    : null;
  const emailMatch = trimmed.match(/^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/i);
  const matchedEmail = emailMatch ? emailMatch[0].toLowerCase() : null;

  const popularSearches = ['Cashmere', 'Virgin Wool', 'Trousers', 'Overcoat', 'Silk', 'Oxford'];

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col bg-white/98 backdrop-blur-md transition-opacity duration-300"
      role="dialog"
      aria-modal="true"
      aria-label="Search Catalog"
    >
      {/* Top Header Bar */}
      <div className="max-w-5xl w-full mx-auto px-6 py-6 sm:py-8 flex items-center justify-between border-b border-neutral-100">
        <span className="text-[11px] uppercase tracking-[0.25em] font-mono text-neutral-400">
          Search the Flagship
        </span>
        <button
          type="button"
          onClick={closeSearch}
          className="p-2 text-neutral-500 hover:text-neutral-900 transition-colors uppercase text-xs tracking-widest font-mono flex items-center gap-2"
          aria-label="Close search"
        >
          <span>Close</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Main Search Input */}
      <div className="max-w-5xl w-full mx-auto px-6 pt-8 pb-4 flex-1 overflow-y-auto">
        <div className="relative border-b-2 border-neutral-900 pb-3 flex items-center">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-neutral-400 mr-4 shrink-0"
          >
            <circle cx="10.5" cy="10.5" r="7.5" />
            <line x1="21" y1="21" x2="16" y2="16" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by garment, fabric, or color..."
            className="w-full bg-transparent text-xl sm:text-2xl font-light tracking-wide text-neutral-900 placeholder:text-neutral-300 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs uppercase tracking-widest text-neutral-400 hover:text-neutral-900 font-mono ml-3"
            >
              Clear
            </button>
          )}
        </div>

        {/* Order Reference Commission Match */}
        {matchedOrderNumber && (
          <div className="my-6 p-5 sm:p-6 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Artisanal Commission Reference
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight">
                Order #{matchedOrderNumber}
              </h3>
              <p className="text-xs text-neutral-500 font-light leading-relaxed">
                Live milestone tracking, tailoring verification, and insured courier dispatch status.
              </p>
            </div>
            <a
              href={`/orders/track?order=${encodeURIComponent(matchedOrderNumber)}`}
              onClick={closeSearch}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              <span>Track Order</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </a>
          </div>
        )}

        {/* Customer Account / Order History Lookup */}
        {matchedEmail && (
          <div className="my-6 p-5 sm:p-6 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Registered Client Account
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight">
                {matchedEmail}
              </h3>
              <p className="text-xs text-neutral-500 font-light leading-relaxed">
                Direct access to client orders, bespoke tailoring commissions, and account profile management.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/orders/track?email=${encodeURIComponent(matchedEmail)}`}
                onClick={closeSearch}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
              >
                <span>Track Orders</span>
              </a>
              <a
                href="/account"
                onClick={closeSearch}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-neutral-900 text-neutral-900 hover:bg-neutral-900 hover:text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
              >
                <span>Client Portal</span>
              </a>
            </div>
          </div>
        )}

        {/* Privilege Promotional Offer Lookup */}
        {(trimmed.toUpperCase() === 'WELCOME10' || /^(COUPON|PROMO|DISCOUNT|PRIVILEGE)$/i.test(trimmed)) && (
          <div className="my-6 p-5 sm:p-6 bg-gold-50/50 border border-gold-300/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-gold-700 block">
                Privilege Promotional Offer
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight flex items-center gap-2">
                <span className="font-mono font-bold tracking-wider text-gold-800">WELCOME10</span>
                <span className="text-xs bg-gold-200/80 text-gold-900 font-mono px-2 py-0.5 rounded font-medium">₹500 OFF</span>
              </h3>
              <p className="text-xs text-neutral-600 font-light leading-relaxed">
                Enjoy ₹500 off your sartorial order. Valid for signature tailoring, outerwear, and knitwear.
              </p>
              {promoAppliedNotice && (
                <p className="text-xs text-emerald-700 font-medium font-mono pt-1">
                  ✓ {promoAppliedNotice}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                applyCoupon({
                  code: 'WELCOME10',
                  discountType: 'fixed_amount',
                  discountValue: 50000,
                  discountPaise: 50000,
                  discountNum: 500,
                });
                setPromoAppliedNotice('Coupon WELCOME10 applied to your bag!');
                setTimeout(() => {
                  closeSearch();
                  openCart();
                }, 400);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              <span>Apply to Shopping Bag</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </button>
          </div>
        )}

        {/* Popular Tags when query is empty */}
        {!query.trim() && (
          <div className="pt-8">
            <p className="text-[10px] uppercase tracking-[0.2em] font-mono text-neutral-400 mb-4">
              Trending Sartorial Searches
            </p>
            <div className="flex flex-wrap gap-2">
              {popularSearches.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="px-3.5 py-1.5 border border-neutral-200 text-xs tracking-wider uppercase text-neutral-700 hover:border-neutral-900 hover:text-neutral-900 transition-colors rounded-none font-mono"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Loading Spinner */}
        {isLoading && (
          <div className="py-16 text-center text-xs tracking-widest uppercase text-neutral-400 font-mono">
            Searching Cloudflare catalog...
          </div>
        )}

        {/* Results List */}
        {!isLoading && query.trim() && results.length > 0 && (
          <div className="pt-8 pb-16">
            <p className="text-[10px] uppercase tracking-[0.2em] font-mono text-neutral-400 mb-6">
              Found {results.length} garment{results.length > 1 ? 's' : ''} matching "{query}"
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6 sm:gap-8">
              {results.map((product) => {
                const link = product.id
                  ? `/products/${encodeURIComponent(product.id)}`
                  : product.link || `/products/${product.slug}`;
                return (
                  <a
                    key={product.id}
                    href={link}
                    onClick={closeSearch}
                    className="group flex flex-col text-neutral-900 text-left"
                  >
                    <div className="aspect-[3/4] w-full bg-neutral-100 overflow-hidden relative mb-3">
                      <img
                        src={product.defaultImg}
                        alt={product.title}
                        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    </div>
                    <span className="text-[10px] uppercase tracking-[0.15em] font-mono text-neutral-400 mb-1">
                      {product.tag || 'Sartorial'}
                    </span>
                    <h4 className="text-xs font-medium tracking-wide uppercase line-clamp-1 mb-1">
                      {product.title}
                    </h4>
                    <p className="text-xs text-neutral-600 font-light font-mono">
                      {formatInrDisplayString(product.price, selectedCountry, fx)}
                    </p>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && query.trim() && results.length === 0 && (
          <div className="py-20 text-center">
            <p className="text-sm font-light text-neutral-500 mb-2 font-serif italic text-lg">
              No bespoke garments found matching "{query}".
            </p>
            <p className="text-xs text-neutral-400 font-mono">
              Try searching for a broader term such as "cashmere", "wool", or "trousers".
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchDialog;

