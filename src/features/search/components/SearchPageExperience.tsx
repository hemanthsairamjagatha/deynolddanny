import React, { useEffect, useMemo, useRef, useState } from 'react';
import { searchCatalogWithSuggestions, fetchProducts } from '../../catalog/api/catalog.api';
import { allProducts } from '../../catalog/data/products';
import type { ProductCardData } from '../../catalog/types/product.types';
import { ProductCard } from '../../catalog/components/ProductCard';
import { applyCoupon, openCart } from '../../cart/store/cart.store';
import { isProductAvailable, getProductDiscountPercent, matchesProductCategory, pickTailoredRemainingProducts, sortInStockFirst } from '../../catalog/utils/product.utils';

const SUGGESTED_QUERIES = ['Cashmere', 'Cady Trousers', 'Blazer', 'Silk', 'Wool', 'Shirts'];

const SEARCH_CATEGORIES = [
  { slug: 'all', label: 'All' },
  { slug: 'tailoring', label: 'Tailoring' },
  { slug: 'overcoats', label: 'Overcoats' },
  { slug: 'shirts', label: 'Shirts' },
  { slug: 'trousers', label: 'Trousers' },
  { slug: 'knitwear', label: 'Knitwear' },
  { slug: 'footwear', label: 'Footwear' },
  { slug: 'accessories', label: 'Accessories' },
] as const;

const PRICE_RANGES = [
  { id: 'all', label: 'All Prices' },
  { id: 'under-1000', label: 'Under ₹1,000' },
  { id: '1000-1500', label: '₹1,000 – ₹1,500' },
  { id: '1500-plus', label: '₹1,500+' },
] as const;

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest Arrivals' },
  { value: 'name-asc', label: 'A–Z' },
] as const;

export const SearchPageExperience: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductCardData[]>([]);
  const [suggestions, setSuggestions] = useState<ProductCardData[]>([]);
  const [catalogBrowse, setCatalogBrowse] = useState<ProductCardData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Comfortable filter controls
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPrice, setSelectedPrice] = useState<string>('all');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'price-asc' | 'price-desc' | 'newest' | 'name-asc'>('relevance');
  const [offersOnly, setOffersOnly] = useState<boolean>(false);
  const [inStockOnly, setInStockOnly] = useState<boolean>(true);
  const [isModelView, setIsModelView] = useState<boolean>(true);
  const skipFirstDebounceRef = useRef(true);

  const syncUrlParams = (qVal: string, catVal: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (qVal.trim()) url.searchParams.set('q', qVal.trim());
    else url.searchParams.delete('q');
    if (catVal && catVal !== 'all') url.searchParams.set('cat', catVal);
    else url.searchParams.delete('cat');
    window.history.replaceState({}, '', url.toString());
  };

  const runSearch = async (rawQuery: string, syncUrl = true) => {
    const clean = rawQuery.trim();
    if (syncUrl) syncUrlParams(clean, selectedCategory);

    if (!clean) {
      setResults([]);
      setHasSearched(false);
      return;
    }

    setIsLoading(true);
    setHasSearched(true);
    try {
      const { items, suggestions: recs } = await searchCatalogWithSuggestions(clean, 36);
      setResults(items);
      if (recs.length > 0) setSuggestions(recs);
    } catch {
      const q = clean.toLowerCase();
      setResults(
        sortInStockFirst(
          allProducts.filter(
            (p) =>
              p.title.toLowerCase().includes(q) ||
              (p.description && p.description.toLowerCase().includes(q)) ||
              (p.category && p.category.toLowerCase().includes(q)),
          ),
        ),
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qs = new URLSearchParams(window.location.search);
    const initialQ = qs.get('q') || '';
    const initialCat = qs.get('cat') || 'all';
    if (initialCat) setSelectedCategory(initialCat);
    if (initialQ.trim()) {
      setQuery(initialQ);
      runSearch(initialQ, false);
    }
    fetchProducts({ limit: 48 })
      .then((items) => {
        const sorted = sortInStockFirst(items);
        setCatalogBrowse(sorted);
        setSuggestions((prev) => (prev.length > 0 ? prev : sorted.filter(isProductAvailable).slice(0, 12)));
      })
      .catch(() => {});
  }, []);

  // Debounced live search on typing after initial mount
  useEffect(() => {
    if (skipFirstDebounceRef.current) {
      skipFirstDebounceRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      runSearch(query, true);
    }, 260);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    syncUrlParams(query, selectedCategory);
  }, [selectedCategory]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query, true);
  };

  const hasFilterActive =
    selectedCategory !== 'all' || selectedPrice !== 'all' || selectedSize !== 'all' || offersOnly;

  const baseSource = useMemo(() => {
    if (hasSearched && query.trim()) return results;
    if (hasFilterActive && catalogBrowse.length > 0) return catalogBrowse;
    return catalogBrowse.length > 0 ? catalogBrowse : suggestions;
  }, [hasSearched, query, results, hasFilterActive, catalogBrowse, suggestions]);

  const availableSizes = useMemo(
    () => Array.from(new Set(baseSource.flatMap((p) => p.sizes || []))).filter(Boolean).slice(0, 12),
    [baseSource],
  );

  const filteredProducts = useMemo(() => {
    const filtered = baseSource.filter((p) => {
      if (inStockOnly && !isProductAvailable(p)) return false;
      if (!matchesProductCategory(p, selectedCategory)) return false;
      if (selectedPrice === 'under-1000' && p.priceNum >= 1000) return false;
      if (selectedPrice === '1000-1500' && (p.priceNum < 1000 || p.priceNum > 1500)) return false;
      if (selectedPrice === '1500-plus' && p.priceNum < 1500) return false;
      if (selectedSize !== 'all' && (!p.sizes || !p.sizes.includes(selectedSize))) return false;
      if (offersOnly && getProductDiscountPercent(p) <= 0) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum;
      if (sortBy === 'name-asc') return a.title.localeCompare(b.title);
      if (sortBy === 'newest') {
        const aNew = a.sectionGroup === 'style_space' || a.sectionGroup === 'news' ? 0 : 1;
        const bNew = b.sectionGroup === 'style_space' || b.sectionGroup === 'news' ? 0 : 1;
        return aNew - bNew;
      }
      return 0;
    });

    return sortInStockFirst(sorted);
  }, [baseSource, inStockOnly, selectedCategory, selectedPrice, selectedSize, offersOnly, sortBy]);

  const [recSeed, setRecSeed] = useState(1);

  useEffect(() => {
    setRecSeed((s) => s + 1);
  }, [selectedCategory, selectedPrice, selectedSize, offersOnly, query]);

  const fallbackRecommendations = useMemo(() => {
    const pool = catalogBrowse.length > 0 ? catalogBrowse : (suggestions.length > 0 ? suggestions : allProducts);
    const bounds =
      selectedPrice === 'under-1000'
        ? { minPrice: 0, maxPrice: 999 }
        : selectedPrice === '1000-1500'
          ? { minPrice: 1000, maxPrice: 1500 }
          : selectedPrice === '1500-plus'
            ? { minPrice: 1500 }
            : {};
    return pickTailoredRemainingProducts({
      shown: filteredProducts,
      catalog: pool,
      category: selectedCategory,
      size: selectedSize,
      offersOnly,
      ...bounds,
      seed: recSeed,
      limit: 8,
    });
  }, [catalogBrowse, suggestions, filteredProducts, selectedCategory, selectedPrice, selectedSize, offersOnly, recSeed]);

  const resetAllFilters = () => {
    setSelectedCategory('all');
    setSelectedPrice('all');
    setSelectedSize('all');
    setOffersOnly(false);
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
        <label htmlFor="storefront-search-input" className="sr-only">
          Search collection
        </label>
        <div className="flex items-center border-b-2 border-neutral-900 pb-3 gap-3">
          <input
            id="storefront-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tailoring, fabrics, colours, or order #DD-..."
            className="w-full bg-transparent text-lg sm:text-xl font-light text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs font-mono uppercase tracking-wider text-neutral-500 hover:text-black shrink-0"
            >
              Clear
            </button>
          )}
          <button
            type="submit"
            className="px-6 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-medium rounded-full transition-colors shrink-0"
          >
            Search
          </button>
        </div>
      </form>

      {/* Comfortable Interactive Search Filter Toolbar */}
      <section aria-label="Search Filters" className="bg-neutral-50/90 border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
          <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 mr-1 shrink-0">
            Category:
          </span>
          {SEARCH_CATEGORIES.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-montserrat whitespace-nowrap transition-all border shrink-0 ${
                selectedCategory === cat.slug
                  ? 'bg-neutral-900 text-white border-neutral-900 font-medium'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-500'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-200/80">
          <div className="flex flex-wrap items-center gap-2">
            {PRICE_RANGES.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => setSelectedPrice(pr.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                  selectedPrice === pr.id
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                }`}
              >
                {pr.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOffersOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                offersOnly
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
              }`}
            >
              % Offers
            </button>

            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-[11px] font-mono transition-colors border ${
                inStockOnly
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
              }`}
            >
              {inStockOnly ? '✓ In Stock Priority' : 'Include Out of Stock'}
            </button>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-neutral-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isModelView}
                onChange={(e) => setIsModelView(e.target.checked)}
                className="accent-neutral-900 cursor-pointer"
              />
              <span>Model View</span>
            </label>

            <select
              aria-label="Sort search results"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-1.5 text-xs font-mono uppercase tracking-wider bg-white border border-neutral-300 rounded-lg text-neutral-900"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {availableSizes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-200/70">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 mr-1">
              Size:
            </span>
            <button
              type="button"
              onClick={() => setSelectedSize('all')}
              className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors ${
                selectedSize === 'all'
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
              }`}
            >
              All
            </button>
            {availableSizes.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSelectedSize(selectedSize === sz ? 'all' : sz)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors ${
                  selectedSize === sz
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
                }`}
              >
                {sz}
              </button>
            ))}
            {hasFilterActive && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-auto text-[11px] font-mono uppercase tracking-wider text-neutral-600 underline hover:text-black"
              >
                Reset All Filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Order Reference Commission Match */}
      {(() => {
        const trimmed = query.trim();
        const orderMatch = trimmed.match(/^#?(DD-\d{4}-[\w-]+|DD-[\w-]+)$/i);
        const matchedOrderNumber = orderMatch
          ? (orderMatch[1].toUpperCase().startsWith('DD-') ? orderMatch[1].toUpperCase() : `DD-${orderMatch[1].toUpperCase()}`)
          : null;
        if (!matchedOrderNumber) return null;
        return (
          <div className="max-w-2xl mx-auto p-6 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Artisanal Commission Reference
              </span>
              <h3 className="text-lg font-serif font-medium text-neutral-900 tracking-tight">
                Order #{matchedOrderNumber}
              </h3>
            </div>
            <a
              href={`/orders/track?order=${encodeURIComponent(matchedOrderNumber)}`}
              className="px-6 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              Track Order →
            </a>
          </div>
        );
      })()}

      {/* Customer Account / Order History Lookup */}
      {(() => {
        const trimmed = query.trim();
        const emailMatch = trimmed.match(/^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/i);
        const matchedEmail = emailMatch ? emailMatch[0].toLowerCase() : null;
        if (!matchedEmail) return null;
        return (
          <div className="max-w-2xl mx-auto p-6 bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-neutral-400 block">
                Registered Client Account
              </span>
              <h3 className="text-lg font-serif font-medium text-neutral-900 tracking-tight">{matchedEmail}</h3>
            </div>
            <div className="flex items-center gap-2">
              <a href={`/orders/track?email=${encodeURIComponent(matchedEmail)}`} className="px-4 py-2 bg-neutral-900 text-white text-xs uppercase tracking-widest font-mono">
                Track Orders
              </a>
              <a href="/account" className="px-4 py-2 border border-neutral-900 text-neutral-900 text-xs uppercase tracking-widest font-mono">
                Client Portal
              </a>
            </div>
          </div>
        );
      })()}

      {/* Privilege Promotional Offer Lookup */}
      {(() => {
        const trimmed = query.trim();
        const isPromoMatch = trimmed.toUpperCase() === 'WELCOME10' || /^(COUPON|PROMO|DISCOUNT|PRIVILEGE)$/i.test(trimmed);
        if (!isPromoMatch) return null;
        return (
          <div className="max-w-2xl mx-auto p-6 bg-gold-50/50 border border-gold-300/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-[0.22em] font-mono text-gold-700 block">
                Privilege Promotional Offer
              </span>
              <h3 className="text-lg font-serif font-medium text-neutral-900 tracking-tight flex items-center gap-2">
                <span className="font-mono font-bold tracking-wider text-gold-800">WELCOME10</span>
                <span className="text-xs bg-gold-200/80 text-gold-900 font-mono px-2 py-0.5 rounded font-medium">₹500 OFF</span>
              </h3>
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
                openCart();
              }}
              className="px-6 py-2.5 bg-neutral-900 hover:bg-black text-white text-xs uppercase tracking-widest font-mono transition-colors shrink-0"
            >
              Apply to Shopping Bag →
            </button>
          </div>
        );
      })()}

      {!hasSearched && (
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <p className="text-[11px] uppercase tracking-[0.2em] font-mono text-neutral-500">
            Trending Searches
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {SUGGESTED_QUERIES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  runSearch(term, true);
                }}
                className="px-4 py-1.5 border border-neutral-300 text-xs uppercase tracking-wider font-mono text-neutral-800 hover:border-black hover:bg-neutral-50 transition-colors rounded-full"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      )}

      {isLoading && (
        <div className="py-14 text-center text-xs uppercase tracking-[0.2em] font-mono text-neutral-500">
          Searching collection...
        </div>
      )}

      {/* Results Grid */}
      {!isLoading && filteredProducts.length > 0 && (
        <div className="space-y-6">
          <p className="text-xs font-mono uppercase tracking-[0.18em] text-neutral-500">
            {query.trim()
              ? `${filteredProducts.length} garment${filteredProducts.length === 1 ? '' : 's'} matching "${query.trim()}"`
              : hasFilterActive
                ? `${filteredProducts.length} filtered garment${filteredProducts.length === 1 ? '' : 's'}`
                : `Curated In-Stock Pieces (${filteredProducts.length})`}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-7">
            {filteredProducts.map((product) => (
              <div key={product.id} className="w-full">
                <ProductCard product={product} isModelView={isModelView} />
              </div>
            ))}
          </div>

          {(hasSearched || hasFilterActive) && fallbackRecommendations.length > 0 && (
            <div className="pt-8 mt-8 border-t border-neutral-200 space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-xs font-mono uppercase tracking-[0.18em] text-neutral-500">
                  More Pieces Tailored to Your Selection
                </p>
                <button
                  type="button"
                  onClick={() => setRecSeed((s) => s + 1)}
                  className="px-4 py-1.5 text-[11px] font-mono uppercase tracking-widest border border-neutral-300 text-neutral-800 hover:border-neutral-900 rounded-full transition-colors"
                >
                  Shuffle Picks ↻
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-7">
                {fallbackRecommendations.map((product) => (
                  <div key={`tailored-${product.id}`} className="w-full">
                    <ProductCard product={product} isModelView={isModelView} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Zero Match Fallback + Recommended Products */}
      {!isLoading && (hasSearched || hasFilterActive) && filteredProducts.length === 0 && (
        <div className="space-y-10">
          <div className="max-w-xl mx-auto border border-neutral-200 bg-neutral-50/70 rounded-2xl p-8 text-center space-y-4">
            <h2 className="text-lg font-serif text-neutral-900">
              No exact garments found{query.trim() ? ` matching "${query.trim()}"` : ''}
            </h2>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Try a broader term or reset filters — explore our recommended in-stock pieces below.
            </p>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              {hasFilterActive && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-5 py-2.5 border border-neutral-900 text-neutral-900 text-xs uppercase tracking-widest rounded-full hover:bg-neutral-900 hover:text-white transition-colors"
                >
                  Reset Filters
                </button>
              )}
              <a
                href="/categories/all"
                className="px-6 py-2.5 bg-neutral-900 text-white text-xs uppercase tracking-widest rounded-full hover:bg-black transition-colors"
              >
                Explore All Products
              </a>
            </div>
          </div>

          {fallbackRecommendations.length > 0 && (
            <div className="space-y-6">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-neutral-500">
                Recommended Pieces You May Like
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-7">
                {fallbackRecommendations.map((product) => (
                  <div key={product.id} className="w-full">
                    <ProductCard product={product} isModelView={isModelView} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchPageExperience;
