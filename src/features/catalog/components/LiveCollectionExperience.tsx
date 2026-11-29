import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../lib/api/client';
import type { ProductCardData } from '../types/product.types';
import { ProductCard } from './ProductCard';
import { SUBCATEGORIES_BY_CATEGORY, type SubcategoryItem } from '../data/subcategories.data';
import { getCuratedCategoryProducts } from '../data/category-catalog';

const COLLECTION_CURATED_CATEGORIES: Record<string, string[]> = {
  'best-sellers': ['tailoring', 'knitwear', 'shirts', 'trousers', 'footwear', 'overcoats'],
  'new-arrivals': ['overcoats', 'shirts', 'knitwear', 'accessories', 'footwear', 'tailoring'],
  'aw26-architectural': ['tailoring', 'overcoats', 'trousers'],
  'quiet-luxury-cashmere': ['knitwear', 'overcoats'],
  'sartorial-shirting': ['shirts', 'trousers'],
  'evening-DEYNOLD DANNY': ['tailoring', 'accessories', 'clothing'],
  'modern-leisure': ['knitwear', 'shirts', 'trousers'],
  'archival-accessories': ['footwear', 'accessories'],
};

function enrichCollectionProducts(
  collectionSlug: string,
  liveItems: CollectionProductItem[],
  fallbackItems: CollectionProductItem[] = [],
): CollectionProductItem[] {
  const merged: CollectionProductItem[] = [];
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  const pushUnique = (item: CollectionProductItem) => {
    const idKey = (item.id || '').trim().toLowerCase();
    const slugKey = (item.slug || '').trim().toLowerCase();
    if ((idKey && seenIds.has(idKey)) || (slugKey && seenSlugs.has(slugKey))) return;
    if (idKey) seenIds.add(idKey);
    if (slugKey) seenSlugs.add(slugKey);
    merged.push({
      ...item,
      link: item.id ? `/products/${encodeURIComponent(item.id)}` : item.link,
    });
  };

  // 1. Live authoritative D1 products always appear first
  for (const p of liveItems) pushUnique(p);

  // 2. Enrich flagship collections with their full curated catalog pieces (matching Category page abundance)
  const cats = COLLECTION_CURATED_CATEGORIES[collectionSlug.toLowerCase()];
  if (cats && cats.length > 0) {
    const perCatLimit = cats.length <= 2 ? 18 : cats.length === 3 ? 12 : 8;
    for (const cat of cats) {
      for (const p of getCuratedCategoryProducts(cat).slice(0, perCatLimit)) {
        pushUnique({
          id: p.id,
          slug: p.slug || p.id,
          sku: p.sku,
          title: p.title,
          badge: p.badge ?? null,
          tag: p.tag ?? p.badge ?? null,
          category: p.category ?? cat,
          defaultImg: p.defaultImg,
          hoverImg: p.hoverImg || p.defaultImg,
          link: `/products/${encodeURIComponent(p.id)}`,
          price: p.price.includes('€')
            ? `₹ ${p.priceNum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : p.price,
          priceNum: p.priceNum,
          sizes: p.sizes ?? [],
          colors: p.colors ?? [],
          sectionGroup: p.sectionGroup ?? null,
        });
      }
    }
  } else if (merged.length === 0) {
    for (const p of fallbackItems) pushUnique(p);
  }

  return merged;
}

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
  tag?: string | null;
  category?: string | null;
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

const SORT_OPTIONS: Array<{ value: 'featured' | 'price-asc' | 'price-desc' | 'newest' | 'name-asc'; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest Arrivals' },
  { value: 'name-asc', label: 'Alphabetical: A-Z' },
];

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
    description: 'The latest seasonal DEYNOLD DANNY releases crafted in virgin wool, Giza cotton & selvedge denim.',
    heroImage: '/images/style-2-model.jpg',
  },
];

export const LiveCollectionExperience: React.FC<Props> = ({
  mode,
  initialCollections = [],
  initialDetail = null,
}) => {
  const [collections, setCollections] = useState<CollectionSummary[]>(initialCollections);
  const [detail, setDetail] = useState<CollectionDetail | null>(() =>
    initialDetail
      ? {
        ...initialDetail,
        products: enrichCollectionProducts(initialDetail.slug, initialDetail.products ?? []),
      }
      : null,
  );
  const [loading, setLoading] = useState(
    mode === 'index' ? initialCollections.length === 0 : !initialDetail,
  );
  const [notFound, setNotFound] = useState(false);

  // Identical sticky toolbar & editorial grid controls as LiveCategoryListing
  const [isModelView, setIsModelView] = useState<boolean>(true);
  const [isSortOpen, setIsSortOpen] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest' | 'name-asc'>(() =>
    initialDetail?.slug === 'new-arrivals' ? 'newest' : 'featured',
  );
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);
  const [selectedPriceRange, setSelectedPriceRange] = useState<string>('all');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [headerOffset, setHeaderOffset] = useState<number>(0);

  // Arched subcategory / capsule filter carousel states
  // Initialise to the current collection slug so the matching arch card is highlighted on load
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>(() => {
    if (typeof window === 'undefined') return 'all';
    const pathSlug = decodeURIComponent(
      window.location.pathname.replace(/^\/collections\//, '').replace(/\/+$/, ''),
    );
    if (pathSlug && pathSlug !== 'live') return `col-${pathSlug}`;
    return 'all';
  });
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(true);
  const sortRef = useRef<HTMLDivElement>(null);
  const mobileSortRef = useRef<HTMLDivElement>(null);
  const subcategoryScrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Re-sync the highlighted arch whenever the collection changes
    if (detail?.slug) {
      setSelectedSubcategory(`col-${detail.slug}`);
    } else {
      setSelectedSubcategory('all');
    }
  }, [detail?.slug]);

  useEffect(() => {
    const reshuffle = () => setShuffleSeed(Math.random() + 0.0001);
    reshuffle();

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) reshuffle();
    };
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('popstate', reshuffle);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('popstate', reshuffle);
    };
  }, [detail?.slug]);

  const checkSubcategoryScroll = () => {
    const el = subcategoryScrollerRef.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 4;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setCanScrollLeft(!atStart);
    setCanScrollRight(!atEnd);
  };

  useEffect(() => {
    checkSubcategoryScroll();
    const el = subcategoryScrollerRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkSubcategoryScroll, { passive: true });
    window.addEventListener('resize', checkSubcategoryScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', checkSubcategoryScroll);
      window.removeEventListener('resize', checkSubcategoryScroll);
    };
  }, [detail?.slug, detail?.products?.length]);

  const handleSubcategoryScroll = (dir: 'left' | 'right') => {
    const el = subcategoryScrollerRef.current;
    if (!el) return;
    const delta = Math.max(220, Math.round(el.clientWidth * 0.65));
    const isReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: dir === 'left' ? -delta : delta,
      behavior: isReduced ? 'auto' : 'smooth',
    });
  };

  // Close sort dropdown on outside click
  useEffect(() => {
    if (!isSortOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = sortRef.current && sortRef.current.contains(target);
      const inMobile = mobileSortRef.current && mobileSortRef.current.contains(target);
      if (!inDesktop && !inMobile) {
        setIsSortOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [isSortOpen]);

  // Track header offset for sticky toolbar
  useEffect(() => {
    const updateHeaderOffset = () => {
      const header = document.getElementById('header') || document.querySelector('.site-header');
      if (!header) {
        setHeaderOffset(0);
        return;
      }
      const rect = header.getBoundingClientRect();
      if (header.classList.contains('is-hidden') || rect.bottom <= 0) {
        setHeaderOffset(0);
      } else {
        setHeaderOffset(Math.max(0, Math.round(rect.bottom)));
      }
    };

    updateHeaderOffset();
    window.addEventListener('scroll', updateHeaderOffset, { passive: true });
    window.addEventListener('resize', updateHeaderOffset, { passive: true });

    const headerEl = document.getElementById('header') || document.querySelector('.site-header');
    let observer: MutationObserver | null = null;
    if (headerEl) {
      observer = new MutationObserver(updateHeaderOffset);
      observer.observe(headerEl, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    return () => {
      window.removeEventListener('scroll', updateHeaderOffset);
      window.removeEventListener('resize', updateHeaderOffset);
      observer?.disconnect();
    };
  }, []);

  // Lock body scroll when filter drawer is open
  useEffect(() => {
    if (isFilterOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isFilterOpen]);

  useEffect(() => {
    let active = true;
    if (mode === 'index') {
      apiFetch<{ items?: CollectionSummary[] }>('/api/storefront/collections?includeHidden=1', { skipAuthRefresh: true })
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
      apiFetch<{ items?: CollectionSummary[] }>('/api/storefront/collections?includeHidden=1', { skipAuthRefresh: true })
        .then((colsRes) => {
          if (active && colsRes.success && colsRes.data?.items) {
            setCollections(colsRes.data.items);
          }
        })
        .catch(() => {});
      apiFetch<CollectionDetail>(`/api/storefront/collections/${encodeURIComponent(effectiveSlug)}?includeHidden=1`, {
        skipAuthRefresh: true,
      })
        .then((res) => {
          if (!active) return;
          if (res.success && res.data) {
            setDetail((prev) => {
              const liveProds = Array.isArray(res.data!.products) ? res.data!.products : [];
              return {
                ...res.data!,
                products: enrichCollectionProducts(
                  res.data!.slug || effectiveSlug,
                  liveProds,
                  prev?.products ?? [],
                ),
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

  // Normalize collection items to ProductCardData
  const normalizedProducts: ProductCardData[] = useMemo(
    () =>
      (detail?.products ?? []).map((p) => ({
        id: p.id,
        slug: p.slug || p.id,
        sku: p.sku,
        title: p.title,
        badge: p.badge ?? undefined,
        tag: p.tag ?? p.badge ?? undefined,
        category: p.category ?? undefined,
        defaultImg: p.defaultImg,
        hoverImg: p.hoverImg || p.defaultImg,
        link: `/products/${p.id}`,
        price: p.price,
        priceNum: p.priceNum,
        sizes: p.sizes ?? [],
        colors: p.colors ?? [],
        sectionGroup: p.sectionGroup ?? undefined,
      })),
    [detail?.products],
  );

  // Build arched visual filter cards identical to LiveCategoryListing:
  // Leading "See all" arch + all collection types (Best Sellers, New Arrivals, & all D1 collections) + matching category arches
  const currentSubcategories: SubcategoryItem[] = useMemo(() => {
    const seeAll: SubcategoryItem = {
      id: 'all',
      slug: 'all',
      title: 'See all',
      image: detail?.heroImage || '/hero-banner.jpg',
      href: '/categories/all',
    };
    const seen = new Set<string>(['all', 'best-sellers', 'new-arrivals']);
    const items: SubcategoryItem[] = [
      seeAll,
      {
        id: 'col-best-sellers',
        slug: 'best-sellers',
        title: 'Best Sellers',
        image: '/images/mastery-1-model.jpg',
        href: '/collections/best-sellers',
      },
      {
        id: 'col-new-arrivals',
        slug: 'new-arrivals',
        title: 'New Arrivals',
        image: '/images/style-2-model.jpg',
        href: '/collections/new-arrivals',
      },
    ];

    for (const col of collections) {
      const key = (col.slug || '').toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `col-${col.slug}`,
        slug: col.slug,
        title: col.title,
        image: col.heroImage || '/images/category-abiti.jpg',
        href: `/collections/${encodeURIComponent(col.slug)}`,
      });
    }

    const baseSubcats = SUBCATEGORIES_BY_CATEGORY.all.filter((s) => s.id !== 'all');
    const matching = baseSubcats.filter(
      (sub) => sub.matches && normalizedProducts.some((p) => sub.matches!(p)),
    );
    const extra = matching.length > 0 ? matching : baseSubcats.slice(0, 5);
    for (const sub of extra) {
      const key = sub.slug.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(sub);
    }
    return items;
  }, [detail?.heroImage, collections, normalizedProducts]);

  const activeSubcatDef = currentSubcategories.find((s) => s.id === selectedSubcategory);

  const availableSizes = useMemo(
    () => Array.from(new Set(normalizedProducts.flatMap((p) => p.sizes || []))).filter(Boolean),
    [normalizedProducts],
  );

  const availableTags = useMemo(
    () => Array.from(new Set(normalizedProducts.map((p) => p.tag).filter(Boolean) as string[])),
    [normalizedProducts],
  );

  const filteredProducts = useMemo(
    () =>
      normalizedProducts.filter((p) => {
        if (selectedSubcategory !== 'all' && activeSubcatDef?.matches) {
          if (!activeSubcatDef.matches(p)) return false;
        }
        if (inStockOnly && p.badge === 'SOLD OUT') return false;
        if (selectedPriceRange === 'under-1000' && p.priceNum >= 1000) return false;
        if (selectedPriceRange === '1000-1500' && (p.priceNum < 1000 || p.priceNum > 1500)) return false;
        if (selectedPriceRange === '1500-2000' && (p.priceNum <= 1500 || p.priceNum >= 2000)) return false;
        if (selectedSize !== 'all' && (!p.sizes || !p.sizes.includes(selectedSize))) return false;
        if (selectedTag !== 'all' && (!p.tag || p.tag.toLowerCase() !== selectedTag.toLowerCase())) return false;
        return true;
      }),
    [normalizedProducts, selectedSubcategory, activeSubcatDef, inStockOnly, selectedPriceRange, selectedSize, selectedTag],
  );

  const sortedProducts = useMemo(() => {
    const base = [...filteredProducts].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum;
      if (sortBy === 'name-asc') return a.title.localeCompare(b.title);
      if (sortBy === 'newest') {
        const aNew =
          a.sectionGroup === 'style_space' ||
          a.sectionGroup === 'news' ||
          a.badge === 'NEW ARRIVAL' ||
          a.badge === 'NEW IN' ||
          a.tag === 'NEW';
        const bNew =
          b.sectionGroup === 'style_space' ||
          b.sectionGroup === 'news' ||
          b.badge === 'NEW ARRIVAL' ||
          b.badge === 'NEW IN' ||
          b.tag === 'NEW';
        if (aNew && !bNew) return -1;
        if (!aNew && bNew) return 1;
      }
      return 0;
    });

    if (sortBy === 'featured' && shuffleSeed > 0 && base.length > 1) {
      let s = Math.floor(shuffleSeed * 2147483647) || 1;
      const nextRand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = base.length - 1; i > 0; i--) {
        const j = Math.floor(nextRand() * (i + 1));
        [base[i], base[j]] = [base[j], base[i]];
      }
    }
    return base;
  }, [filteredProducts, sortBy, shuffleSeed]);

  const activeFilterCount =
    (selectedSubcategory !== 'all' ? 1 : 0) +
    (selectedPriceRange !== 'all' ? 1 : 0) +
    (selectedSize !== 'all' ? 1 : 0) +
    (selectedTag !== 'all' ? 1 : 0) +
    (inStockOnly ? 1 : 0);

  const resetFilters = () => {
    setSelectedSubcategory('all');
    setSelectedPriceRange('all');
    setSelectedSize('all');
    setSelectedTag('all');
    setInStockOnly(false);
  };

  if (loading) {
    return (
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 py-16 animate-pulse space-y-8">
        <div className="h-8 w-56 bg-neutral-200 mx-auto rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="aspect-[3/4] bg-neutral-100 rounded" />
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
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 py-24 text-center">
        <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 block mb-2">
          DEYNOLD DANNY Capsule
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif uppercase tracking-wider mb-3">
          Collection Not Found
        </h1>
        <p className="text-xs text-neutral-600 max-w-md mx-auto mb-6">
          This curated collection may have been archived or renamed. Explore all active collections below.
        </p>
        <a
          href="/collections"
          className="inline-block px-8 py-3 bg-neutral-900 text-white text-xs uppercase tracking-widest rounded-full hover:bg-black transition-colors"
        >
          Browse All Collections
        </a>
      </div>
    );
  }

  // Alternating editorial mosaic grid — IDENTICAL pattern to LiveCategoryListing
  const availableEditorialImages = [
    detail.heroImage,
    '/images/mastery-1-model.jpg',
    '/images/style-2-model.jpg',
    '/images/category-shirts.jpg',
    '/images/category-cappotti.jpg',
    '/images/style-space-1.jpg',
    '/images/style-space-3.jpg',
    '/hero-banner.jpg',
  ].filter(Boolean) as string[];

  type GridSection =
    | { id: string; type: 'mosaic-right'; products: ProductCardData[]; editorialImg: string; isFirst?: boolean }
    | { id: string; type: 'row-4'; products: ProductCardData[] }
    | { id: string; type: 'mosaic-left'; products: ProductCardData[]; editorialImg: string }
    | { id: string; type: 'trailing-grid'; products: ProductCardData[] };

  const gridSections: GridSection[] = [];
  let pIdx = 0;
  let patternStep = 0;
  let editorialIdx = 0;

  while (pIdx < sortedProducts.length) {
    const remaining = sortedProducts.length - pIdx;
    if (patternStep % 4 === 0) {
      if (remaining >= 4) {
        gridSections.push({
          id: `sec-mosaic-right-${patternStep}`,
          type: 'mosaic-right',
          products: sortedProducts.slice(pIdx, pIdx + 4),
          editorialImg: availableEditorialImages[editorialIdx % availableEditorialImages.length],
          isFirst: pIdx === 0,
        });
        pIdx += 4;
        editorialIdx++;
        patternStep++;
      } else {
        gridSections.push({
          id: `sec-trailing-${patternStep}`,
          type: 'trailing-grid',
          products: sortedProducts.slice(pIdx),
        });
        break;
      }
    } else if (patternStep % 4 === 1 || patternStep % 4 === 3) {
      const take = Math.min(4, remaining);
      gridSections.push({
        id: `sec-row4-${patternStep}`,
        type: 'row-4',
        products: sortedProducts.slice(pIdx, pIdx + take),
      });
      pIdx += take;
      patternStep++;
    } else if (patternStep % 4 === 2) {
      if (remaining >= 4) {
        gridSections.push({
          id: `sec-mosaic-left-${patternStep}`,
          type: 'mosaic-left',
          products: sortedProducts.slice(pIdx, pIdx + 4),
          editorialImg: availableEditorialImages[editorialIdx % availableEditorialImages.length],
        });
        pIdx += 4;
        editorialIdx++;
        patternStep++;
      } else {
        gridSections.push({
          id: `sec-trailing-${patternStep}`,
          type: 'trailing-grid',
          products: sortedProducts.slice(pIdx),
        });
        break;
      }
    }
  }

  return (
    <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 pt-6 sm:pt-8 pb-24">
      {/* Split Editorial Header: Breadcrumb + Title + Count (Left) & Arched Carousel (Right) — Identical to Category Listing */}
      <section className="subcategory-header-section mb-6 sm:mb-8" aria-label="Collection Overview and Categories">
        <div className="subcategory-header-split">
          <div className="subcategory-left-col">
            <nav aria-label="Breadcrumb" className="subcategory-breadcrumb">
              <ol className="breadcrumb align-items-center text-uppercase mb-2 mb-xl-6">
                <li className="breadcrumb-item">
                  <a href="/">HOME</a>
                </li>
                <li className="breadcrumb-separator select-none" aria-hidden="true">
                  <svg
                    className="svg-icon h-3 w-3 inline-block"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </li>
                <li className="breadcrumb-item">
                  <a href="/collections">COLLECTIONS</a>
                </li>
                <li className="breadcrumb-separator select-none" aria-hidden="true">
                  <svg
                    className="svg-icon h-3 w-3 inline-block"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </li>
                <li className="breadcrumb-item active" aria-current="page">
                  {detail.title.toUpperCase()}
                </li>
                <li className="breadcrumb-separator select-none" aria-hidden="true">
                  <svg
                    className="svg-icon h-3 w-3 inline-block"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </li>
              </ol>
            </nav>

            <h1 className="titolo-collezione fw-extrabold mb-1 pe-4 pe-xl-0 subcategory-title">
              {detail.title}
            </h1>

            <p className="subcategory-count" aria-live="polite">
              {sortedProducts.length} {sortedProducts.length === 1 ? 'product' : 'products'}
            </p>
          </div>

          <div className="subcategory-right-col">
            <div className="subcategory-nav-arrows">
              <button
                type="button"
                onClick={() => handleSubcategoryScroll('left')}
                disabled={!canScrollLeft}
                aria-label="Previous categories"
                className={`subcategory-arrow-btn ${!canScrollLeft ? 'opacity-25 cursor-not-allowed' : 'opacity-80 hover:opacity-100 hover:scale-105'}`}
              >
                <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13L5 8L10 3" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => handleSubcategoryScroll('right')}
                disabled={!canScrollRight}
                aria-label="Next categories"
                className={`subcategory-arrow-btn ${!canScrollRight ? 'opacity-25 cursor-not-allowed' : 'opacity-80 hover:opacity-100 hover:scale-105'}`}
              >
                <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 3L11 8L6 13" />
                </svg>
              </button>
            </div>

            <div
              ref={subcategoryScrollerRef}
              className="subcategory-carousel-track"
              role="tablist"
              aria-label={`${detail.title} categories`}
            >
              {currentSubcategories.map((subcat) => {
                const isActive = selectedSubcategory === subcat.id;
                return (
                  <button
                    key={subcat.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      if (subcat.href) {
                        window.location.href = subcat.href;
                        return;
                      }
                      setSelectedSubcategory(subcat.id);
                    }}
                    className={`subcategory-card group ${isActive ? 'is-active' : ''}`}
                    aria-label={`Filter by ${subcat.title}`}
                  >
                    <div className="subcategory-arch-wrap">
                      <img
                        src={subcat.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="subcategory-arch-img"
                      />
                    </div>
                    <span className="subcategory-label">
                      {subcat.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Controls Bar (Product count, Model view toggle, Sort by, Filters) */}
      <div
        className="category-sticky-bar sticky z-30 -mx-4 sm:-mx-6 lg:-mx-12 px-4 sm:px-6 lg:px-12 bg-[#FDFCFB]/95 backdrop-blur-md border-y border-neutral-200/80 transition-[top] duration-200 ease-out mb-8 sm:mb-10 py-3 sm:py-3.5"
        style={{ top: `${headerOffset}px` }}
      >
        <div className="max-w-[1520px] mx-auto">
          {/* Desktop Layout */}
          <div className="hidden md:flex items-center justify-between gap-4">
            <div className="text-[11px] sm:text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900">
              {sortedProducts.length} PRODUCTS
            </div>

            <div className="flex items-center gap-5 sm:gap-8">
              <label className="MuiFormControlLabel-root MuiFormControlLabel-labelPlacementEnd e12z7ls0 css-1jaw3da model-view-form-control !my-0 !cursor-pointer select-none">
                <span className={`MuiSwitch-root MuiSwitch-sizeMedium css-1ewr2m8 ${isModelView ? 'Mui-checked' : ''}`}>
                  <span className={`MuiButtonBase-root MuiSwitch-switchBase MuiSwitch-colorPrimary ${isModelView ? 'Mui-checked' : ''} css-by15t2`}>
                    <input
                      type="checkbox"
                      className="MuiSwitch-input css-1m9pwf3 visually-hidden"
                      checked={isModelView}
                      onChange={(e) => setIsModelView(e.target.checked)}
                      aria-label="Toggle Model View"
                    />
                    <span className="MuiSwitch-thumb css-1tuil5z" />
                  </span>
                  <span className="MuiSwitch-track css-9og5xt" />
                </span>
                <span className="MuiTypography-root MuiTypography-body1 MuiFormControlLabel-label css-uitf9v !m-0 !pl-2.5 !text-[11px] sm:!text-[12px]">
                  MODEL VIEW
                </span>
              </label>

              <div className="relative" ref={sortRef}>
                <button
                  type="button"
                  onClick={() => setIsSortOpen((prev) => !prev)}
                  className="flex items-center gap-1.5 text-[11px] sm:text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900 hover:text-black transition-colors"
                  aria-expanded={isSortOpen}
                >
                  <span>SORT BY</span>
                  <svg
                    className={`w-3 h-3 transition-transform duration-200 ${isSortOpen ? 'rotate-180' : ''}`}
                    viewBox="0 0 12 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d="M2.5 4.5L6 8L9.5 4.5" />
                  </svg>
                </button>

                {isSortOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-neutral-200 shadow-xl py-1.5 z-50">
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.value);
                          setIsSortOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-[11px] font-montserrat tracking-wider uppercase transition-colors ${sortBy === opt.value
                          ? 'bg-neutral-900 text-white font-medium'
                          : 'text-neutral-700 hover:bg-neutral-100 hover:text-black'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsFilterOpen(true)}
                className="flex items-center gap-1.5 text-[11px] sm:text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900 hover:text-black transition-colors"
              >
                <span>FILTERS</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center w-4 h-4 text-[10px] bg-neutral-900 text-white rounded-full font-mono">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Layout (< md): 2-Tier Stack */}
          <div className="flex md:hidden flex-col gap-3 py-1">
            <div className="grid grid-cols-2 gap-3 w-full">
              <div className="relative" ref={mobileSortRef}>
                <button
                  type="button"
                  onClick={() => setIsSortOpen((prev) => !prev)}
                  className="w-full h-11 border border-neutral-300 bg-white flex items-center justify-center gap-2 text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900 active:bg-neutral-50 transition-colors"
                  aria-expanded={isSortOpen}
                >
                  <span>SORT BY</span>
                  <svg
                    className={`w-3 h-3 transition-transform duration-200 ${isSortOpen ? 'rotate-180' : ''}`}
                    viewBox="0 0 12 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d="M2.5 4.5L6 8L9.5 4.5" />
                  </svg>
                </button>

                {isSortOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-full bg-white border border-neutral-200 shadow-xl py-1.5 z-50">
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.value);
                          setIsSortOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-[11px] font-montserrat tracking-wider uppercase transition-colors ${sortBy === opt.value
                          ? 'bg-neutral-900 text-white font-medium'
                          : 'text-neutral-700 hover:bg-neutral-100 hover:text-black'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsFilterOpen(true)}
                className="w-full h-11 border border-neutral-300 bg-white flex items-center justify-center gap-2 text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900 active:bg-neutral-50 transition-colors"
              >
                <span>FILTERS</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center w-4 h-4 text-[10px] bg-neutral-900 text-white rounded-full font-mono">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between w-full pt-1">
              <div className="text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900">
                {sortedProducts.length} PRODUCTS
              </div>

              <div className="flex items-center">
                <label className="MuiFormControlLabel-root MuiFormControlLabel-labelPlacementEnd e12z7ls0 css-1jaw3da model-view-form-control !my-0 !cursor-pointer select-none">
                  <span className={`MuiSwitch-root MuiSwitch-sizeMedium css-1ewr2m8 ${isModelView ? 'Mui-checked' : ''}`}>
                    <span className={`MuiButtonBase-root MuiSwitch-switchBase MuiSwitch-colorPrimary ${isModelView ? 'Mui-checked' : ''} css-by15t2`}>
                      <input
                        type="checkbox"
                        className="MuiSwitch-input css-1m9pwf3 visually-hidden"
                        checked={isModelView}
                        onChange={(e) => setIsModelView(e.target.checked)}
                        aria-label="Toggle Model View"
                      />
                      <span className="MuiSwitch-thumb css-1tuil5z" />
                    </span>
                    <span className="MuiSwitch-track css-9og5xt" />
                  </span>
                  <span className="MuiTypography-root MuiTypography-body1 MuiFormControlLabel-label css-uitf9v !m-0 !pl-2.5 !text-[12px]">
                    MODEL VIEW
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Alternating Editorial Mosaic Product Grid */}
      {normalizedProducts.length === 0 ? (
        <div className="border border-neutral-200 p-12 text-center my-8">
          <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 block mb-2">
            Seasonal DEYNOLD DANNY Curation
          </span>
          <h2 className="text-xl font-serif text-neutral-900 mb-3">
            No garments currently listed in {detail.title}
          </h2>
          <p className="text-xs text-neutral-600 max-w-md mx-auto mb-6">
            New seasonal pieces are currently in preparation. Explore our active collections below.
          </p>
          <a
            href="/collections"
            className="inline-block px-8 py-3 bg-neutral-900 text-white text-xs uppercase tracking-widest rounded-full hover:bg-black transition-colors"
          >
            Browse All Collections
          </a>
        </div>
      ) : sortedProducts.length === 0 ? (
        <div className="border border-neutral-200 p-12 text-center my-8 bg-neutral-50/50">
          <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 block mb-2">
            Filter Results
          </span>
          <h2 className="text-xl font-serif text-neutral-900 mb-3">
            No products match your selected filters
          </h2>
          <p className="text-xs text-neutral-600 max-w-md mx-auto mb-6">
            Try adjusting your size, price range, or availability settings to discover available pieces.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-block px-8 py-3 bg-neutral-900 text-white text-xs uppercase tracking-widest rounded-full hover:bg-black transition-colors"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="catalog-editorial-grid">
          {(() => {
            const slugLower = (detail.slug || '').toLowerCase();
            const titleLower = (detail.title || '').toLowerCase();
            const collectionSectionContext: 'bestsellers' | 'new-arrivals' | 'general' =
              slugLower === 'best-sellers' || slugLower === 'bestsellers' || /best[\s-]*seller/i.test(titleLower)
                ? 'bestsellers'
                : slugLower === 'new-arrivals' || slugLower === 'new-arrival' || /new[\s-]*arrival/i.test(titleLower)
                  ? 'new-arrivals'
                  : 'general';
            return gridSections.map((sec) => {
              if (sec.type === 'mosaic-right') {
                return (
                  <div
                    key={sec.id}
                    className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch mb-10 lg:mb-12"
                  >
                    <div className="grid grid-cols-2 gap-4 sm:gap-6">
                      {sec.products.map((product) => (
                        <div key={product.id} className="flex justify-center w-full">
                          <ProductCard product={product} isModelView={isModelView} sectionContext={collectionSectionContext} />
                        </div>
                      ))}
                    </div>

                    <div className="catalog-editorial-hero relative w-full h-full min-h-[380px] lg:min-h-0 bg-neutral-100 overflow-hidden group aspect-[3/4] lg:aspect-auto">
                      <img
                        src={sec.editorialImg}
                        alt={`${detail.title} DEYNOLD DANNY Editorial`}
                        className="w-full h-full object-cover object-top transition-transform duration-1000 ease-out group-hover:scale-105"
                        loading={sec.isFirst ? 'eager' : 'lazy'}
                      />
                    </div>
                  </div>
                );
              }

              if (sec.type === 'mosaic-left') {
                return (
                  <div
                    key={sec.id}
                    className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch mb-10 lg:mb-12"
                  >
                    <div className="catalog-editorial-hero relative w-full h-full min-h-[380px] lg:min-h-0 bg-neutral-100 overflow-hidden group aspect-[3/4] lg:aspect-auto">
                      <img
                        src={sec.editorialImg}
                        alt={`${detail.title} DEYNOLD DANNY Editorial`}
                        className="w-full h-full object-cover object-top transition-transform duration-1000 ease-out group-hover:scale-105"
                        loading="lazy"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4 sm:gap-6">
                      {sec.products.map((product) => (
                        <div key={product.id} className="flex justify-center w-full">
                          <ProductCard product={product} isModelView={isModelView} sectionContext={collectionSectionContext} />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={sec.id}
                  className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-8 mb-10 lg:mb-12"
                >
                  {sec.products.map((product) => (
                    <div key={product.id} className="flex justify-center w-full">
                      <ProductCard product={product} isModelView={isModelView} sectionContext={collectionSectionContext} />
                    </div>
                  ))}
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* Slide-over Filter Drawer — Identical to LiveCategoryListing */}
      {isFilterOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
            onClick={() => setIsFilterOpen(false)}
          />

          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-300">
            <div className="flex items-center justify-between px-6 py-5 border-b border-neutral-200">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-montserrat font-medium uppercase tracking-[0.2em] text-neutral-900">
                  Filters
                </h3>
                {activeFilterCount > 0 && (
                  <span className="text-[11px] font-mono bg-neutral-100 text-neutral-700 px-2 py-0.5 rounded-full">
                    {activeFilterCount} active
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                className="p-2 text-neutral-500 hover:text-neutral-900 transition-colors"
                aria-label="Close filters drawer"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              <div>
                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="text-xs font-montserrat uppercase tracking-wider text-neutral-900 font-medium">
                    In Stock Only
                  </span>
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="w-4 h-4 accent-neutral-900 cursor-pointer"
                  />
                </label>
              </div>

              <div>
                <h4 className="text-xs font-montserrat uppercase tracking-wider text-neutral-900 font-medium mb-3">
                  Price
                </h4>
                <div className="space-y-2">
                  {[
                    { id: 'all', label: 'All Prices' },
                    { id: 'under-1000', label: 'Under ₹1,000' },
                    { id: '1000-1500', label: '₹1,000 – ₹1,500' },
                    { id: '1500-2000', label: '₹1,500 – ₹1,999' },
                  ].map((range) => (
                    <label key={range.id} className="flex items-center gap-3 cursor-pointer text-xs text-neutral-700 hover:text-black">
                      <input
                        type="radio"
                        name="collection-price-filter"
                        value={range.id}
                        checked={selectedPriceRange === range.id}
                        onChange={() => setSelectedPriceRange(range.id)}
                        className="w-3.5 h-3.5 accent-neutral-900 cursor-pointer"
                      />
                      <span>{range.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {availableSizes.length > 0 && (
                <div>
                  <h4 className="text-xs font-montserrat uppercase tracking-wider text-neutral-900 font-medium mb-3">
                    Size
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSize('all')}
                      className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider border transition-colors ${selectedSize === 'all'
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'
                        }`}
                    >
                      All
                    </button>
                    {availableSizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(selectedSize === size ? 'all' : size)}
                        className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider border transition-colors ${selectedSize === size
                          ? 'border-neutral-900 bg-neutral-900 text-white'
                          : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'
                          }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {availableTags.length > 0 && (
                <div>
                  <h4 className="text-xs font-montserrat uppercase tracking-wider text-neutral-900 font-medium mb-3">
                    Collection / Style
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTag('all')}
                      className={`px-3 py-1.5 text-xs font-montserrat uppercase tracking-wider border transition-colors ${selectedTag === 'all'
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'
                        }`}
                    >
                      All
                    </button>
                    {availableTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(selectedTag.toLowerCase() === tag.toLowerCase() ? 'all' : tag)}
                        className={`px-3 py-1.5 text-xs font-montserrat uppercase tracking-wider border transition-colors ${selectedTag.toLowerCase() === tag.toLowerCase()
                          ? 'border-neutral-900 bg-neutral-900 text-white'
                          : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'
                          }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 border-t border-neutral-200 bg-neutral-50/50 flex items-center gap-3">
              <button
                type="button"
                onClick={resetFilters}
                className="flex-1 py-3 text-xs uppercase tracking-widest border border-neutral-300 text-neutral-700 hover:text-black hover:border-black transition-colors"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                className="flex-1 py-3 text-xs uppercase tracking-widest bg-neutral-900 text-white hover:bg-black transition-colors"
              >
                View ({sortedProducts.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
