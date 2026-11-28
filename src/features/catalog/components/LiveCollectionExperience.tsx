import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../lib/api/client';
import type { ProductCardData } from '../types/product.types';
import { ProductCard } from './ProductCard';

interface CollectionSummary {
  id: string;
  slug: string;
  title: string;
  eyebrow?: string;
  description?: string;
  heroImage?: string;
  mobileImage?: string;
}

interface CollectionProductItem {
  id: string;
  slug: string;
  sku?: string;
  title: string;
  badge?: string | null;
  defaultImg: string;
  hoverImg: string;
  link: string;
  price: string;
  priceNum: number;
  comparePrice?: string | null;
  sizes?: string[];
  colors?: Array<{ name: string; hex: string }>;
  sectionGroup?: string | null;
}

interface CollectionDetail extends CollectionSummary {
  products: CollectionProductItem[];
}

interface Props {
  mode: 'index' | 'detail';
  initialCollections?: CollectionSummary[];
  initialDetail?: CollectionDetail | null;
}

const FEATURED_EDITS: CollectionSummary[] = [
  {
    id: 'col_best_sellers',
    slug: 'best-sellers',
    title: 'Best Sellers',
    eyebrow: 'Most Coveted Signatures',
    description: 'Signature full-canvas tailoring, cashmere knitwear, and handcrafted leather.',
    heroImage: '/images/mastery-1-model.jpg',
  },
  {
    id: 'col_new_arrivals',
    slug: 'new-arrivals',
    title: 'New Arrivals',
    eyebrow: 'Autumn / Winter 2026 Drops',
    description: 'The latest seasonal atelier releases crafted in virgin wool, Giza cotton & selvedge denim.',
    heroImage: '/images/style-2-model.jpg',
  },
];

const QUICK_COLLECTION_LINKS = [
  { slug: 'best-sellers', label: 'Best Sellers' },
  { slug: 'new-arrivals', label: 'New Arrivals' },
  { slug: 'aw26-architectural', label: 'AW26 Tailoring' },
  { slug: 'quiet-luxury-cashmere', label: 'Quiet Cashmere' },
  { slug: 'sartorial-shirting', label: 'Shirting & Denim' },
  { slug: 'evening-atelier', label: 'Evening Atelier' },
  { slug: 'modern-leisure', label: 'Modern Leisure' },
  { slug: 'archival-accessories', label: 'Footwear & Leather' },
];

export const LiveCollectionExperience: React.FC<Props> = ({
  mode,
  initialCollections = [],
  initialDetail = null,
}) => {
  const [collections, setCollections] = useState<CollectionSummary[]>(initialCollections);
  const [detail, setDetail] = useState<CollectionDetail | null>(initialDetail);
  const [loading, setLoading] = useState(
    mode === 'index' ? initialCollections.length === 0 : !initialDetail,
  );
  const [notFound, setNotFound] = useState(false);

  // Luxury Collection Merchandising Controls
  const [isModelView, setIsModelView] = useState(true);
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'price-asc' | 'price-desc' | 'name-asc'>('featured');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [priceFilter, setPriceFilter] = useState<string>('all');

  useEffect(() => {
    let active = true;
    if (mode === 'index') {
      apiFetch<{ items?: CollectionSummary[] }>('/api/storefront/collections', { skipAuthRefresh: true })
        .then((res) => {
          if (!active) return;
          if (res.success && res.data?.items && res.data.items.length > 0) {
            setCollections(res.data.items);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      const pathSlug =
        typeof window !== 'undefined'
          ? decodeURIComponent(window.location.pathname.replace(/^\/collections\//, '').replace(/\/+$/, ''))
          : '';
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const effectiveSlug = pathSlug && pathSlug !== 'live' ? pathSlug : (urlParams?.get('slug') || initialDetail?.slug || '');
      if (!effectiveSlug) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      if (effectiveSlug === 'new-arrivals') {
        setSortBy('newest');
      }
      apiFetch<CollectionDetail>(`/api/storefront/collections/${encodeURIComponent(effectiveSlug)}`, {
        skipAuthRefresh: true,
      })
        .then((res) => {
          if (!active) return;
          if (res.success && res.data) {
            setDetail((prev) => {
              const liveProds = Array.isArray(res.data!.products) ? res.data!.products : [];
              return {
                ...res.data!,
                products: liveProds.length > 0 ? liveProds : (prev?.products ?? []),
              };
            });
            if (typeof document !== 'undefined') {
              document.title = `${res.data.title} | DEYNOLD DANNY`;
            }
          } else if (!initialDetail) {
            setNotFound(true);
          }
        })
        .catch(() => {
          if (active && !initialDetail) setNotFound(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, initialDetail?.slug]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of detail?.products ?? []) {
      for (const s of p.sizes ?? []) {
        if (s) set.add(s);
      }
    }
    return Array.from(set);
  }, [detail?.products]);

  const displayedProducts = useMemo(() => {
    const raw = detail?.products ?? [];
    const filtered = raw.filter((p) => {
      if (selectedSize !== 'all' && !(p.sizes ?? []).includes(selectedSize)) return false;
      if (priceFilter === 'under-1200' && p.priceNum >= 1200) return false;
      if (priceFilter === '1200-1600' && (p.priceNum < 1200 || p.priceNum > 1600)) return false;
      if (priceFilter === 'above-1600' && p.priceNum <= 1600) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum;
      if (sortBy === 'name-asc') return a.title.localeCompare(b.title);
      if (sortBy === 'newest') {
        const aNew = a.badge === 'NEW ARRIVAL' || a.sectionGroup === 'style_space' ? 1 : 0;
        const bNew = b.badge === 'NEW ARRIVAL' || b.sectionGroup === 'style_space' ? 1 : 0;
        if (aNew !== bNew) return bNew - aNew;
      }
      return 0;
    });
  }, [detail?.products, selectedSize, priceFilter, sortBy]);

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 py-20 animate-pulse space-y-6">
        <div className="h-8 w-64 bg-neutral-200 mx-auto rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="aspect-[4/5] bg-neutral-100 rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'index') {
    return (
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 pt-8 pb-24">
        <nav aria-label="Breadcrumb" className="mb-8">
          <ol className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-neutral-400 font-mono">
            <li><a href="/" className="hover:text-black underline underline-offset-4">Home</a></li>
            <li className="select-none text-neutral-300">/</li>
            <li className="text-neutral-900 font-medium" aria-current="page">Collections</li>
          </ol>
        </nav>

        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-[11px] uppercase tracking-[0.3em] font-mono text-neutral-500 block mb-2">
            Curated Worlds &amp; Seasonal Capsules
          </span>
          <h1 className="text-[34px] sm:text-[38px] font-normal tracking-wider text-neutral-900 uppercase font-montserrat mb-4">
            Collections
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 font-light leading-relaxed">
            Explore curated DEYNOLD DANNY worlds celebrating architectural tailoring, Mongolian cashmere, selvedge denim, and timeless Indian craftsmanship.
          </p>
        </div>

        {/* Featured Merchandising Edits: Best Sellers & New Arrivals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
          {FEATURED_EDITS.map((edit) => (
            <a
              key={edit.slug}
              href={`/collections/${edit.slug}`}
              className="group relative block aspect-[16/9] overflow-hidden bg-neutral-900"
            >
              <img
                src={edit.heroImage || '/hero-banner.jpg'}
                alt={edit.title}
                loading="eager"
                className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                <span className="text-[10px] font-mono uppercase tracking-[0.26em] text-white/80 block mb-1">
                  {edit.eyebrow}
                </span>
                <h2 className="text-2xl sm:text-3xl font-normal uppercase tracking-[0.12em] mb-1.5">{edit.title}</h2>
                <p className="text-xs text-white/80 max-w-md mb-3 hidden sm:block">{edit.description}</p>
                <span className="text-[11px] font-mono uppercase tracking-widest border-b border-white/70 pb-0.5">
                  Shop Edit &rarr;
                </span>
              </div>
            </a>
          ))}
        </div>

        {/* 6 Curated Editorial Collections Grid */}
        <div className="flex items-end justify-between mb-6 border-b border-neutral-200 pb-3">
          <h2 className="text-sm font-mono uppercase tracking-[0.22em] text-neutral-900">
            Seasonal Capsules ({collections.length})
          </h2>
          <a
            href="/categories"
            className="text-[11px] font-mono uppercase tracking-[0.2em] text-neutral-600 hover:text-black underline underline-offset-4"
          >
            Browse by Garment Category &rarr;
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {collections.map((c) => (
            <a
              key={c.id}
              href={`/collections/${c.slug}`}
              className="group relative block aspect-[4/5] overflow-hidden bg-neutral-100"
            >
              <img
                src={c.heroImage || '/images/category-abiti.jpg'}
                alt={c.title}
                loading="lazy"
                className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                {c.eyebrow && (
                  <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-white/80 block mb-1">
                    {c.eyebrow}
                  </span>
                )}
                <h3 className="text-2xl font-serif uppercase tracking-wide mb-2">{c.title}</h3>
                <span className="text-[11px] font-mono uppercase tracking-widest group-hover:underline">
                  Explore Capsule &rarr;
                </span>
              </div>
            </a>
          ))}
        </div>
      </div>
    );
  }

  if (notFound || !detail) {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <p className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 mb-2">
          Atelier Capsule
        </p>
        <h1 className="text-2xl font-serif uppercase tracking-wider mb-3">Collection Not Found</h1>
        <p className="text-xs text-neutral-600 mb-6">This curated collection is no longer active.</p>
        <a
          href="/collections"
          className="inline-block px-8 py-3 bg-black text-white text-xs uppercase tracking-widest rounded-full"
        >
          View All Collections
        </a>
      </div>
    );
  }

  return (
    <div className="pb-24">
      {/* Editorial Hero Banner */}
      <div className="relative h-[44vh] min-h-[300px] max-h-[500px] w-full overflow-hidden bg-neutral-900">
        <img
          src={detail.heroImage || '/hero-banner.jpg'}
          alt={detail.title}
          fetchPriority="high"
          className="w-full h-full object-cover object-top opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-end">
          <div className="max-w-[1520px] w-full mx-auto px-4 sm:px-6 lg:px-12 pb-10 text-white">
            <nav aria-label="Breadcrumb" className="mb-3">
              <ol className="flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-white/70 font-mono">
                <li><a href="/" className="hover:text-white underline underline-offset-4">Home</a></li>
                <li>/</li>
                <li><a href="/collections" className="hover:text-white underline underline-offset-4">Collections</a></li>
                <li>/</li>
                <li className="text-white">{detail.title}</li>
              </ol>
            </nav>
            {detail.eyebrow && (
              <span className="text-[10px] font-mono uppercase tracking-[0.28em] text-white/80 block mb-2">
                {detail.eyebrow}
              </span>
            )}
            <h1 className="text-3xl sm:text-5xl font-serif font-normal uppercase tracking-wider mb-2">
              {detail.title}
            </h1>
            {detail.description && (
              <p className="text-xs sm:text-sm text-white/85 max-w-2xl font-light leading-relaxed">
                {detail.description}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Sibling Collections Ribbon */}
      <div className="border-b border-neutral-200 bg-neutral-50/70">
        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {QUICK_COLLECTION_LINKS.map((item) => {
            const active = item.slug === detail.slug;
            return (
              <a
                key={item.slug}
                href={`/collections/${item.slug}`}
                className={`whitespace-nowrap px-3.5 py-1.5 text-[11px] uppercase tracking-[0.16em] rounded-full border transition-colors ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-neutral-700 border-neutral-200 hover:border-black'
                }`}
              >
                {item.label}
              </a>
            );
          })}
          <a
            href="/categories"
            className="whitespace-nowrap px-3.5 py-1.5 text-[11px] uppercase tracking-[0.16em] text-neutral-500 hover:text-black ml-auto"
          >
            All Categories &rarr;
          </a>
        </div>
      </div>

      {/* Merchandising Toolbar (Count, Filters, View Toggle, Sort) */}
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-neutral-200">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono uppercase tracking-[0.18em] text-neutral-500">
              {displayedProducts.length} {displayedProducts.length === 1 ? 'Piece' : 'Pieces'}
            </span>
            {availableSizes.length > 0 && (
              <select
                aria-label="Filter by size"
                value={selectedSize}
                onChange={(e) => setSelectedSize(e.target.value)}
                className="text-xs uppercase tracking-wider border border-neutral-200 bg-white px-3 py-1.5 rounded-none focus:outline-none focus:border-black"
              >
                <option value="all">All Sizes</option>
                {availableSizes.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter by price"
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value)}
              className="text-xs uppercase tracking-wider border border-neutral-200 bg-white px-3 py-1.5 rounded-none focus:outline-none focus:border-black"
            >
              <option value="all">All Prices</option>
              <option value="under-1200">Under ₹1,200</option>
              <option value="1200-1600">₹1,200 – ₹1,600</option>
              <option value="above-1600">Above ₹1,600</option>
            </select>
            {(selectedSize !== 'all' || priceFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSize('all');
                  setPriceFilter('all');
                }}
                className="text-[11px] uppercase tracking-wider text-neutral-500 hover:text-black underline"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="inline-flex border border-neutral-200 text-[11px] uppercase tracking-wider">
              <button
                type="button"
                onClick={() => setIsModelView(true)}
                className={`px-3 py-1.5 transition-colors ${isModelView ? 'bg-black text-white' : 'bg-white text-neutral-600'}`}
              >
                Model
              </button>
              <button
                type="button"
                onClick={() => setIsModelView(false)}
                className={`px-3 py-1.5 transition-colors ${!isModelView ? 'bg-black text-white' : 'bg-white text-neutral-600'}`}
              >
                Product
              </button>
            </div>
            <select
              aria-label="Sort collection pieces"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="text-xs uppercase tracking-wider border border-neutral-200 bg-white px-3 py-1.5 rounded-none focus:outline-none focus:border-black"
            >
              <option value="featured">Sort: Featured</option>
              <option value="newest">Sort: Newest</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="name-asc">Alphabetical: A–Z</option>
            </select>
          </div>
        </div>

        {/* Product Grid */}
        {displayedProducts.length === 0 ? (
          <div className="text-center py-16 border border-neutral-200">
            <p className="text-sm text-neutral-600 mb-5">No pieces match the selected filters in this collection.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedSize('all');
                setPriceFilter('all');
              }}
              className="inline-block px-7 py-2.5 bg-black text-white text-xs uppercase tracking-widest rounded-full"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            {displayedProducts.map((p) => {
              const cardData: ProductCardData = {
                id: p.id,
                slug: p.slug,
                sku: p.sku,
                title: p.title,
                badge: p.badge ?? undefined,
                defaultImg: p.defaultImg,
                hoverImg: p.hoverImg || p.defaultImg,
                link: `/products/${p.id}`,
                price: p.price,
                priceNum: p.priceNum,
                sizes: p.sizes ?? [],
                colors: p.colors ?? [],
              };
              return <ProductCard key={p.id} product={cardData} isModelView={isModelView} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
};
