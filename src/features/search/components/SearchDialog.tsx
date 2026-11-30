import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { $isSearchOpen, openSearch, closeSearch } from '../store/search.store';
import { searchCatalogWithSuggestions, fetchProducts } from '../../catalog/api/catalog.api';
import type { ProductCardData } from '../../catalog/types/product.types';
import { $fxSnapshot, $selectedCountry, formatInrDisplayString } from '../../../lib/currency/currency.store';
import { applyCoupon, openCart } from '../../cart/store/cart.store';
import { isProductAvailable, getProductDiscountPercent, matchesProductCategory, pickTailoredRemainingProducts, sortInStockFirst } from '../../catalog/utils/product.utils';

const MODAL_CATEGORY_CHIPS = [
  { slug: 'all', label: 'All' },
  { slug: 'tailoring', label: 'Tailoring' },
  { slug: 'overcoats', label: 'Overcoats' },
  { slug: 'shirts', label: 'Shirts' },
  { slug: 'trousers', label: 'Trousers' },
  { slug: 'knitwear', label: 'Knitwear' },
  { slug: 'footwear', label: 'Footwear' },
  { slug: 'accessories', label: 'Accessories' },
] as const;

const PRICE_CHIPS = [
  { id: 'all', label: 'All Prices' },
  { id: 'under-1200', label: 'Under ₹1,200' },
  { id: '1200-1800', label: '₹1,200 – ₹1,800' },
  { id: '1800-plus', label: '₹1,800+' },
] as const;

export const SearchDialog: React.FC = () => {
  const isOpen = useStore($isSearchOpen);
  const selectedCountry = useStore($selectedCountry);
  const fx = useStore($fxSnapshot);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductCardData[]>([]);
  const [suggestions, setSuggestions] = useState<ProductCardData[]>([]);
  const [browseCatalog, setBrowseCatalog] = useState<ProductCardData[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPrice, setSelectedPrice] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'price-asc' | 'price-desc' | 'newest'>('relevance');
  const [offersOnly, setOffersOnly] = useState<boolean>(false);
  const [inStockOnly, setInStockOnly] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState(false);
  const [promoAppliedNotice, setPromoAppliedNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 80);
      if (browseCatalog.length === 0) {
        fetchProducts({ limit: 48 })
          .then((items) => setBrowseCatalog(sortInStockFirst(items)))
          .catch(() => {});
      }
    } else {
      setQuery('');
      setResults([]);
      setSelectedCategory('all');
      setSelectedPrice('all');
      setSortBy('relevance');
      setOffersOnly(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleOpen = () => openSearch();
    window.addEventListener('open-search-modal', handleOpen);
    return () => window.removeEventListener('open-search-modal', handleOpen);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        closeSearch();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(true);
      searchCatalogWithSuggestions('', 12)
        .then(({ suggestions: recs }) => setSuggestions(recs))
        .catch(() => {})
        .finally(() => setIsLoading(false));
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { items, suggestions: recs } = await searchCatalogWithSuggestions(trimmed, 36);
        setResults(items);
        setSuggestions(recs);
      } catch {
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const hasActiveFilter = selectedCategory !== 'all' || selectedPrice !== 'all' || offersOnly;

  const baseSource = useMemo(() => {
    if (query.trim()) return results;
    if (hasActiveFilter && browseCatalog.length > 0) return browseCatalog;
    return suggestions.length > 0 ? suggestions : browseCatalog;
  }, [query, hasActiveFilter, results, suggestions, browseCatalog]);

  const filteredItems = useMemo(() => {
    const filtered = baseSource.filter((p) => {
      if (inStockOnly && !isProductAvailable(p)) return false;
      if (!matchesProductCategory(p, selectedCategory)) return false;
      if (selectedPrice === 'under-1200' && p.priceNum >= 1200) return false;
      if (selectedPrice === '1200-1800' && (p.priceNum < 1200 || p.priceNum > 1800)) return false;
      if (selectedPrice === '1800-plus' && p.priceNum < 1800) return false;
      if (offersOnly && getProductDiscountPercent(p) <= 0) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum;
      if (sortBy === 'newest') {
        const aNew = a.sectionGroup === 'style_space' || a.sectionGroup === 'news' ? 0 : 1;
        const bNew = b.sectionGroup === 'style_space' || b.sectionGroup === 'news' ? 0 : 1;
        return aNew - bNew;
      }
      return 0;
    });

    return sortInStockFirst(sorted);
  }, [baseSource, inStockOnly, selectedCategory, selectedPrice, offersOnly, sortBy]);

  const [recSeed, setRecSeed] = useState(1);

  useEffect(() => {
    setRecSeed((s) => s + 1);
  }, [selectedCategory, selectedPrice, offersOnly, query]);

  const fallbackPool = useMemo(() => {
    const pool = browseCatalog.length > 0 ? browseCatalog : suggestions;
    const bounds =
      selectedPrice === 'under-1200'
        ? { minPrice: 0, maxPrice: 1199 }
        : selectedPrice === '1200-1800'
          ? { minPrice: 1200, maxPrice: 1800 }
          : selectedPrice === '1800-plus'
            ? { minPrice: 1800 }
            : {};
    return pickTailoredRemainingProducts({
      shown: filteredItems,
      catalog: pool,
      category: selectedCategory,
      offersOnly,
      ...bounds,
      seed: recSeed,
      limit: 8,
    });
  }, [suggestions, browseCatalog, filteredItems, selectedCategory, selectedPrice, offersOnly, recSeed]);

  if (!isOpen) return null;

  const trimmed = query.trim();
  const orderMatch = trimmed.match(/^#?(DD-\d{4}-[\w-]+|DD-[\w-]+)$/i);
  const matchedOrderNumber = orderMatch
    ? (orderMatch[1].toUpperCase().startsWith('DD-') ? orderMatch[1].toUpperCase() : `DD-${orderMatch[1].toUpperCase()}`)
    : null;
  const emailMatch = trimmed.match(/^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/i);
  const matchedEmail = emailMatch ? emailMatch[0].toLowerCase() : null;

  const popularSearches = ['Cashmere', 'Virgin Wool', 'Trousers', 'Overcoat', 'Silk', 'Shirts'];
  const fullSearchHref = `/search${trimmed || selectedCategory !== 'all' ? `?${new URLSearchParams({ ...(trimmed ? { q: trimmed } : {}), ...(selectedCategory !== 'all' ? { cat: selectedCategory } : {}) }).toString()}` : ''}`;

  const renderCardGrid = (items: ProductCardData[]) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5 sm:gap-6">
      {items.map((product) => {
        const link = product.id
          ? `/products/${encodeURIComponent(product.id)}`
          : product.link || `/products/${product.slug}`;
        const pctOff = getProductDiscountPercent(product);
        const hasDiscount = pctOff > 0;
        return (
          <a
            key={product.id}
            href={link}
            onClick={closeSearch}
            className="group flex flex-col text-neutral-900 text-left"
          >
            <div className="aspect-[3/4] w-full bg-neutral-100 overflow-hidden relative mb-2.5">
              <img
                src={product.defaultImg}
                alt={product.title}
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                loading="lazy"
              />
              {pctOff >= 1 && pctOff < 100 && (
                <span className="absolute top-2 left-2 rounded-full bg-black text-white px-2.5 py-0.5 text-[10px] font-bold tracking-wide font-montserrat">
                  {pctOff}% off
                </span>
              )}
            </div>
            <span className="text-[10px] uppercase tracking-[0.15em] font-mono text-neutral-400 mb-0.5">
              {product.category || product.tag || 'Sartorial'}
            </span>
            <h4 className="text-xs font-medium tracking-wide uppercase line-clamp-1 mb-1">
              {product.title}
            </h4>
            <p className="text-xs text-neutral-800 font-medium font-mono flex items-baseline gap-1.5 flex-wrap">
              {hasDiscount && product.comparePrice && (
                <span className="text-[11px] line-through text-neutral-400">
                  {formatInrDisplayString(product.comparePrice, selectedCountry, fx)}
                </span>
              )}
              <span>{formatInrDisplayString(product.price, selectedCountry, fx)}</span>
            </p>
          </a>
        );
      })}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col bg-white/98 backdrop-blur-md transition-opacity duration-300"
      role="dialog"
      aria-modal="true"
      aria-label="Search Catalog"
    >
      {/* Top Header Bar */}
      <div className="max-w-6xl w-full mx-auto px-5 sm:px-6 py-5 sm:py-6 flex items-center justify-between border-b border-neutral-100">
        <span className="text-[11px] uppercase tracking-[0.25em] font-mono text-neutral-500">
          Search &amp; Filter Collection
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

      {/* Main Scroll Area */}
      <div className="max-w-6xl w-full mx-auto px-5 sm:px-6 pt-6 pb-12 flex-1 overflow-y-auto space-y-5">
        {/* Search Form Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            closeSearch();
            window.location.href = fullSearchHref;
          }}
          className="relative border-b-2 border-neutral-900 pb-3 flex items-center gap-3"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-neutral-400 shrink-0"
          >
            <circle cx="10.5" cy="10.5" r="7.5" />
            <line x1="21" y1="21" x2="16" y2="16" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search garment, fabric, colour, or order #DD-..."
            className="w-full bg-transparent text-lg sm:text-2xl font-light tracking-wide text-neutral-900 placeholder:text-neutral-300 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs uppercase tracking-widest text-neutral-500 hover:text-neutral-900 font-mono shrink-0"
            >
              Clear
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 bg-neutral-900 hover:bg-black text-white text-[10px] sm:text-[11px] uppercase tracking-widest font-mono rounded-full shrink-0"
          >
            <span className="sm:hidden">Search</span>
            <span className="hidden sm:inline">View Page →</span>
          </button>
        </form>

        {/* Comfortable Interactive Filter Strip (Category + Price + Sort + In Stock + Offers) */}
        <div className="bg-neutral-50/80 border border-neutral-200/80 rounded-xl p-3.5 sm:p-4 space-y-3">
          {/* Row 1: Category Quick Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mr-1 shrink-0">
              Category:
            </span>
            {MODAL_CATEGORY_CHIPS.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-montserrat tracking-wide whitespace-nowrap transition-all shrink-0 border ${
                  selectedCategory === cat.slug
                    ? 'bg-neutral-900 text-white border-neutral-900 font-medium'
                    : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-500'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Row 2: Price Range, Offer, Stock & Sort */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200/70">
            <div className="flex flex-wrap items-center gap-1.5">
              {PRICE_CHIPS.map((pChip) => (
                <button
                  key={pChip.id}
                  type="button"
                  onClick={() => setSelectedPrice(pChip.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                    selectedPrice === pChip.id
                      ? 'bg-neutral-900 text-white border-neutral-900'
                      : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  {pChip.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOffersOnly((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                  offersOnly
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
                }`}
              >
                % Offers Only
              </button>
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                  inStockOnly
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
                }`}
              >
                {inStockOnly ? '✓ In Stock First' : 'Include Out of Stock'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSelectedPrice('all');
                    setOffersOnly(false);
                  }}
                  className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 hover:text-black underline"
                >
                  Reset Filters
                </button>
              )}
              <select
                aria-label="Sort search results"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider bg-white border border-neutral-300 rounded-md text-neutral-800"
              >
                <option value="relevance">Sort: Best Match</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="newest">Newest Arrivals</option>
              </select>
            </div>
          </div>
        </div>

        {/* Order Reference Commission Match */}
        {matchedOrderNumber && (
          <div className="p-5 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Artisanal Commission Reference
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight">
                Order #{matchedOrderNumber}
              </h3>
              <p className="text-xs text-neutral-500 font-light">
                Live milestone tracking and insured courier dispatch status.
              </p>
            </div>
            <a
              href={`/orders/track?order=${encodeURIComponent(matchedOrderNumber)}`}
              onClick={closeSearch}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              Track Order →
            </a>
          </div>
        )}

        {/* Customer Account Lookup */}
        {matchedEmail && (
          <div className="p-5 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Registered Client Account
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight">
                {matchedEmail}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/orders/track?email=${encodeURIComponent(matchedEmail)}`}
                onClick={closeSearch}
                className="px-4 py-2 bg-neutral-900 text-white text-xs uppercase tracking-widest font-mono"
              >
                Track Orders
              </a>
              <a
                href="/account"
                onClick={closeSearch}
                className="px-4 py-2 border border-neutral-900 text-neutral-900 text-xs uppercase tracking-widest font-mono"
              >
                Client Portal
              </a>
            </div>
          </div>
        )}

        {/* Privilege Promotional Offer Lookup */}
        {(trimmed.toUpperCase() === 'WELCOME10' || /^(COUPON|PROMO|DISCOUNT|PRIVILEGE)$/i.test(trimmed)) && (
          <div className="p-5 bg-gold-50/50 border border-gold-300/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-gold-700 block">
                Privilege Promotional Offer
              </span>
              <h3 className="text-base sm:text-lg font-serif font-medium text-neutral-900 tracking-tight flex items-center gap-2">
                <span className="font-mono font-bold tracking-wider text-gold-800">WELCOME10</span>
                <span className="text-xs bg-gold-200/80 text-gold-900 font-mono px-2 py-0.5 rounded font-medium">₹500 OFF</span>
              </h3>
              {promoAppliedNotice && (
                <p className="text-xs text-emerald-700 font-medium font-mono pt-1">✓ {promoAppliedNotice}</p>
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
              className="px-5 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              Apply to Bag →
            </button>
          </div>
        )}

        {/* Trending Searches */}
        {!trimmed && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] uppercase tracking-[0.2em] font-mono text-neutral-400 mr-1">
              Trending:
            </span>
            {popularSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="px-3 py-1 border border-neutral-200 text-xs tracking-wider uppercase text-neutral-700 hover:border-neutral-900 hover:text-neutral-900 transition-colors font-mono"
              >
                {term}
              </button>
            ))}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="py-12 text-center text-xs tracking-widest uppercase text-neutral-400 font-mono">
            Searching collection...
          </div>
        )}

        {/* Active Filtered / Matched Results */}
        {!isLoading && filteredItems.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px] uppercase tracking-[0.18em] font-mono text-neutral-500">
                {trimmed
                  ? `${filteredItems.length} garment${filteredItems.length === 1 ? '' : 's'} matching "${trimmed}"`
                  : hasActiveFilter
                    ? `${filteredItems.length} filtered garment${filteredItems.length === 1 ? '' : 's'}`
                    : 'Recommended Pieces Ready to Ship'}
              </p>
              <a
                href={fullSearchHref}
                onClick={closeSearch}
                className="text-[11px] font-mono uppercase tracking-wider text-neutral-900 underline hover:opacity-75"
              >
                Open Full Filter View →
              </a>
            </div>
            {renderCardGrid(filteredItems)}

            {(trimmed || hasActiveFilter) && fallbackPool.length > 0 && (
              <div className="pt-5 mt-5 border-t border-neutral-200 space-y-3">
                <p className="text-[11px] uppercase tracking-[0.2em] font-mono text-neutral-500">
                  More Pieces Tailored to Your Selection
                </p>
                {renderCardGrid(fallbackPool)}
              </div>
            )}
          </div>
        )}

        {/* Zero Matches State + Curated Recommendations Fallback */}
        {!isLoading && (trimmed || hasActiveFilter) && filteredItems.length === 0 && (
          <div className="space-y-8">
            <div className="py-6 px-5 border border-neutral-200 bg-neutral-50/70 rounded-xl text-center space-y-3">
              <p className="text-base font-serif text-neutral-900">
                No exact garments found{trimmed ? ` for "${trimmed}"` : ' with the current filters'}.
              </p>
              <p className="text-xs text-neutral-500">
                Try a broader term or reset filters — meanwhile, explore curated in-stock pieces below.
              </p>
              <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      setSelectedPrice('all');
                      setOffersOnly(false);
                    }}
                    className="px-4 py-2 border border-neutral-900 text-neutral-900 text-xs uppercase tracking-widest font-mono rounded-full hover:bg-neutral-900 hover:text-white transition-colors"
                  >
                    Clear Filters
                  </button>
                )}
                <a
                  href="/categories/all"
                  onClick={closeSearch}
                  className="px-5 py-2 bg-neutral-900 text-white text-xs uppercase tracking-widest font-mono rounded-full hover:bg-black transition-colors"
                >
                  Browse All Garments →
                </a>
              </div>
            </div>

            {fallbackPool.length > 0 && (
              <div className="space-y-4">
                <p className="text-[11px] uppercase tracking-[0.2em] font-mono text-neutral-500">
                  Recommended Pieces You May Like
                </p>
                {renderCardGrid(fallbackPool)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchDialog;
