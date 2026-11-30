import React, { useEffect, useState, useRef, useMemo } from 'react';
import type { ProductCardData } from '../types/product.types';
import { fetchProducts } from '../api/catalog.api';
import { ProductCard } from './ProductCard';
import { apiFetch } from '../../../lib/api/client';
import { enrichCategoryProducts } from '../data/category-catalog';
import { getSubcategoriesForCategory, type SubcategoryItem } from '../data/subcategories.data';
import { isProductAvailable, pickTailoredRemainingProducts, sortInStockFirst } from '../utils/product.utils';

export interface CategoryListingInitialMeta {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  heroEditorialImg: string;
  heroEditorialTitle: string;
  heroEditorialSubtitle: string;
  duoEditorialLeftImg?: string;
  duoEditorialLeftTitle?: string;
  duoEditorialRightImg?: string;
  duoEditorialRightTitle?: string;
}

interface Props {
  initialCategory?: CategoryListingInitialMeta;
  initialProducts?: ProductCardData[];
  initialTabs?: Array<{ slug: string; title: string }>;
}

const SORT_OPTIONS: Array<{ value: 'featured' | 'price-asc' | 'price-desc' | 'newest' | 'name-asc'; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest Arrivals' },
  { value: 'name-asc', label: 'Alphabetical: A-Z' },
];

function resolveCategorySlug(initial?: CategoryListingInitialMeta): string {
  if (initial?.slug) return initial.slug;
  if (typeof window !== 'undefined') {
    const clean = window.location.pathname.replace(/^\/categories\//, '').replace(/\/+$/, '');
    if (clean && clean !== 'live') return decodeURIComponent(clean);
  }
  return '';
}

function getSectionFromUrl(): string {
  if (typeof window === 'undefined') return '';
  return (new URLSearchParams(window.location.search).get('section') || '').trim().toLowerCase();
}

function isNewArrivalProduct(p: ProductCardData): boolean {
  const sg = (p.sectionGroup || (p as unknown as { section_group?: string }).section_group || '').toLowerCase();
  const badge = (p.badge || '').trim().toLowerCase();
  const tag = (p.tag || '').trim().toLowerCase();
  return (
    sg === 'style_space' ||
    sg === 'news' ||
    sg === 'new-arrival' ||
    sg === 'new_arrival' ||
    badge.includes('new') ||
    tag === 'new' ||
    tag.includes('new arrival')
  );
}

function isBestSellerProduct(p: ProductCardData): boolean {
  const sg = (p.sectionGroup || (p as unknown as { section_group?: string }).section_group || '').toLowerCase();
  const badge = (p.badge || '').trim().toLowerCase();
  const tag = (p.tag || '').trim().toLowerCase();
  return (
    sg === 'mastery' ||
    sg === 'best_sellers' ||
    sg === 'bestsellers' ||
    badge.includes('best') ||
    tag.includes('best') ||
    Boolean((p as unknown as { isFeatured?: boolean; is_featured?: number }).isFeatured) ||
    Number((p as unknown as { is_featured?: number }).is_featured) === 1
  );
}

export const LiveCategoryListing: React.FC<Props> = ({
  initialCategory,
  initialProducts = [],
}) => {
  const [category, setCategory] = useState<CategoryListingInitialMeta | null>(initialCategory ?? null);
  const [products, setProducts] = useState<ProductCardData[]>(() =>
    sortInStockFirst(enrichCategoryProducts(initialCategory?.slug || '', initialProducts)),
  );
  const [fullCatalogPool, setFullCatalogPool] = useState<ProductCardData[]>([]);
  const [recSeed, setRecSeed] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(!initialCategory);
  const [notFound, setNotFound] = useState<boolean>(false);

  // Category toolbar states (sticky controls per reference)
  const [sectionParam, setSectionParam] = useState<string>(getSectionFromUrl);
  const [isModelView, setIsModelView] = useState<boolean>(true);
  const [isSortOpen, setIsSortOpen] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest' | 'name-asc'>(() => {
    if (typeof window === 'undefined') return 'featured';
    const qs = new URLSearchParams(window.location.search);
    const s = (qs.get('sort') || '').trim().toLowerCase();
    if (s === 'newest' || s === 'price-asc' || s === 'price-desc' || s === 'name-asc') return s;
    const sec = (qs.get('section') || '').trim().toLowerCase();
    if (sec === 'new-arrivals' || sec === 'new_arrivals' || sec === 'style_space') return 'newest';
    return 'featured';
  });
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);
  const [selectedPriceRange, setSelectedPriceRange] = useState<string>('all');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [headerOffset, setHeaderOffset] = useState<number>(0);

  // Subcategory carousel states — strictly synced with active sectionParam / URL
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>(() => {
    const sec = getSectionFromUrl();
    if (sec === 'best-sellers' || sec === 'bestsellers' || sec === 'mastery') return 'best-sellers';
    if (sec === 'new-arrivals' || sec === 'new_arrivals' || sec === 'style_space') return 'new-arrivals';
    return 'all';
  });
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [allLiveCategories, setAllLiveCategories] = useState<Array<{ slug: string; title: string; image: string }>>([]);
  const [allLiveCollections, setAllLiveCollections] = useState<Array<{ slug: string; title: string; image: string }>>([]);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(true);
  const sortRef = useRef<HTMLDivElement>(null);
  const mobileSortRef = useRef<HTMLDivElement>(null);
  const subcategoryScrollerRef = useRef<HTMLDivElement>(null);

  const buildAllSectionMeta = (sec: string): CategoryListingInitialMeta => {
    const isBest = sec === 'best-sellers' || sec === 'bestsellers' || sec === 'mastery';
    const isNew = sec === 'new-arrivals' || sec === 'new_arrivals' || sec === 'style_space';
    if (isBest) {
      return {
        slug: 'all',
        title: 'Best Sellers',
        subtitle: 'Most Coveted DEYNOLD DANNY Signatures',
        description:
          'Discover DEYNOLD DANNY client favorites — full-canvas virgin wool tailoring, Grade-A cashmere knitwear, Giza cotton shirting, and handcrafted calfskin leather.',
        heroEditorialImg: '/images/mastery-1-model.jpg',
        heroEditorialTitle: 'DEYNOLD DANNY Best Sellers',
        heroEditorialSubtitle: 'Signature Archive',
        duoEditorialLeftImg: '/images/mastery-2-model.jpg',
        duoEditorialLeftTitle: 'Enduring Tailoring',
        duoEditorialRightImg: '/images/mastery-3-model.jpg',
        duoEditorialRightTitle: 'Refined Craftsmanship',
      };
    }
    if (isNew) {
      return {
        slug: 'all',
        title: 'New Arrivals',
        subtitle: 'Latest Seasonal DEYNOLD DANNY Releases',
        description:
          'Explore the newest arrivals from the DEYNOLD DANNY house — fresh architectural silhouettes, transitional outerwear, selvedge denim, and merino-cashmere layers.',
        heroEditorialImg: '/images/style-2-model.jpg',
        heroEditorialTitle: 'New Arrivals',
        heroEditorialSubtitle: 'Autumn / Winter 2026',
        duoEditorialLeftImg: '/images/style-1-model.jpg',
        duoEditorialLeftTitle: 'New Season Footwear',
        duoEditorialRightImg: '/images/style-3-model.jpg',
        duoEditorialRightTitle: 'Contemporary Layering',
      };
    }
    return {
      slug: 'all',
      title: 'All Categories',
      subtitle: 'Collezione Completa — All Categories',
      description:
        'Explore every handcrafted garment and accessory across the DEYNOLD DANNY archive: full-canvas tailoring, virgin wool overcoats, Giza cotton shirts, pleated trousers, Mongolian cashmere knitwear, eveningwear, footwear, and leather goods.',
      heroEditorialImg: '/hero-banner.jpg',
      heroEditorialTitle: 'The Complete DEYNOLD DANNY Archive',
      heroEditorialSubtitle: 'Collezione Completa',
      duoEditorialLeftImg: '/images/mastery-1-model.jpg',
      duoEditorialLeftTitle: 'Architectural Tailoring',
      duoEditorialRightImg: '/images/style-2-model.jpg',
      duoEditorialRightTitle: 'Noble Fibers & Craft',
    };
  };

  // Switch seamlessly between All Categories / Best Sellers / New Arrivals without reload,
  // or navigate to a specific /categories/<slug> route cleanly.
  const navigateCategoryOrSection = (targetSlug: string, targetSection?: string) => {
    const cleanSlug = (targetSlug || 'all').toLowerCase().trim();
    const cleanSec = (targetSection || '').toLowerCase().trim();

    if (cleanSlug !== 'all') {
      const url = `/categories/${encodeURIComponent(cleanSlug)}`;
      window.location.href = url;
      return;
    }

    if ((category?.slug || resolveCategorySlug(initialCategory)).toLowerCase() !== 'all') {
      window.location.href = cleanSec ? `/categories/all?section=${encodeURIComponent(cleanSec)}` : '/categories/all';
      return;
    }

    const nextUrl = cleanSec ? `/categories/all?section=${encodeURIComponent(cleanSec)}` : '/categories/all';
    if (typeof window !== 'undefined' && window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    const nextMeta = buildAllSectionMeta(cleanSec);
    setSectionParam(cleanSec);
    setCategory(nextMeta);
    if (typeof document !== 'undefined') {
      document.title = `${nextMeta.title} | DEYNOLD DANNY`;
    }
    if (cleanSec === 'best-sellers' || cleanSec === 'bestsellers' || cleanSec === 'mastery') {
      setSelectedSubcategory('best-sellers');
      setSortBy('featured');
    } else if (cleanSec === 'new-arrivals' || cleanSec === 'new_arrivals' || cleanSec === 'style_space') {
      setSelectedSubcategory('new-arrivals');
      setSortBy('newest');
    } else {
      setSelectedSubcategory('all');
      setSortBy('featured');
    }
    setSelectedPriceRange('all');
    setSelectedSize('all');
    setSelectedTag('all');
    setInStockOnly(false);
    setShuffleSeed(Math.random() + 0.0001);
  };

  // Keep state synced on browser Back / Forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromPop = () => {
      const sec = getSectionFromUrl();
      setSectionParam(sec);
      if ((initialCategory?.slug || resolveCategorySlug(initialCategory)).toLowerCase() === 'all') {
        const meta = buildAllSectionMeta(sec);
        setCategory(meta);
        if (sec === 'best-sellers' || sec === 'bestsellers' || sec === 'mastery') setSelectedSubcategory('best-sellers');
        else if (sec === 'new-arrivals' || sec === 'new_arrivals' || sec === 'style_space') setSelectedSubcategory('new-arrivals');
        else setSelectedSubcategory('all');
      }
      setShuffleSeed(Math.random() + 0.0001);
    };
    window.addEventListener('popstate', syncFromPop);
    return () => window.removeEventListener('popstate', syncFromPop);
  }, [initialCategory?.slug]);

  // Re-sync highlighted arch whenever category or sectionParam changes
  useEffect(() => {
    if (sectionParam === 'best-sellers' || sectionParam === 'bestsellers' || sectionParam === 'mastery') {
      setSelectedSubcategory('best-sellers');
    } else if (sectionParam === 'new-arrivals' || sectionParam === 'new_arrivals' || sectionParam === 'style_space') {
      setSelectedSubcategory('new-arrivals');
    } else if (category?.slug?.toLowerCase() === 'all') {
      setSelectedSubcategory('all');
    }
  }, [category?.slug, sectionParam]);

  // Always reshuffle products on mount and bfcache restore
  useEffect(() => {
    const reshuffle = () => setShuffleSeed(Math.random() + 0.0001);
    reshuffle();

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) reshuffle();
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [category?.slug]);

  // Check subcategory carousel scroll arrows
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
  }, [category?.slug]);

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

  // Track header offset to keep toolbar pinned right beneath header (or top: 0 when header is hidden)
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
    const slug = resolveCategorySlug(initialCategory);
    if (!slug) {
      setLoading(false);
      setNotFound(true);
      return;
    }

    let active = true;
    const isAllCategory = slug.toLowerCase() === 'all';

    Promise.all([
      apiFetch<{
        items?: Array<{
          id: string;
          slug: string;
          title?: string;
          name?: string;
          eyebrow?: string;
          heroTitle?: string;
          hero_title?: string;
          subtitle?: string;
          description?: string;
          imageUrl?: string;
          image_url?: string;
        }>;
      }>('/api/categories?includeHidden=1', { skipAuthRefresh: true }).catch(() => null),
      isAllCategory
        ? fetchProducts({ category: 'all' }).catch(() => null)
        : fetchProducts({ category: slug }).catch(() => null),
      isAllCategory ? Promise.resolve(null) : fetchProducts().catch(() => null),
      apiFetch<{
        items?: Array<{
          id: string;
          slug: string;
          title: string;
          heroImage?: string;
        }>;
      }>('/api/storefront/collections?includeHidden=1', { skipAuthRefresh: true }).catch(() => null),
    ])
      .then(([catsRes, catProds, allLiveProds, colsRes]) => {
        if (!active) return;

        if (catsRes?.success && Array.isArray(catsRes.data?.items)) {
          setAllLiveCategories(
            catsRes.data.items
              .filter((c) => c.slug && c.slug.toLowerCase() !== 'all')
              .map((c) => ({
                slug: c.slug,
                title: c.title || c.name || c.slug,
                image: c.image_url || c.imageUrl || '/images/category-abiti.jpg',
              })),
          );
        }

        if (colsRes?.success && Array.isArray(colsRes.data?.items)) {
          setAllLiveCollections(
            colsRes.data.items
              .filter((c) => c.slug)
              .map((c) => ({
                slug: c.slug,
                title: c.title || c.slug,
                image: c.heroImage || '/images/category-abiti.jpg',
              })),
          );
        }

        let matchedCat: any;

        if (catsRes?.success && catsRes.data?.items && catsRes.data.items.length > 0) {
          const allCats = catsRes.data.items;
          const sLow = slug.toLowerCase();
          const slugAliasMap: Record<string, string> = {
            overcoats: 'coats',
            outerwear: 'coats',
            'denim-sweatshirts': 'denim-jackets',
            felpe: 'knitwear',
            camicie: 'shirts',
            pantaloni: 'trousers',
            maglieria: 'knitwear',
            abiti: 'tailoring',
            scarpe: 'footwear',
            accessori: 'accessories',
            borse: 'accessories',
          };
          const altSlug = slugAliasMap[sLow];
          matchedCat =
            allCats.find((c: any) => (c.slug || '').toLowerCase() === sLow) ||
            (altSlug ? allCats.find((c: any) => (c.slug || '').toLowerCase() === altSlug) : undefined);
        }

        if (isAllCategory) {
          const liveSec = getSectionFromUrl();
          const nextMeta = buildAllSectionMeta(liveSec);
          setCategory(nextMeta);
          if (typeof document !== 'undefined') document.title = `${nextMeta.title} | DEYNOLD DANNY`;
          setNotFound(false);
        } else if (matchedCat) {
          const catTitle = matchedCat.title || matchedCat.name || initialCategory?.title || '';
          const catHeroTitle = matchedCat.heroTitle || matchedCat.hero_title || catTitle || initialCategory?.heroEditorialTitle || '';
          const catSubtitle = matchedCat.eyebrow || matchedCat.subtitle || matchedCat.description || initialCategory?.subtitle || 'Collezione DEYNOLD DANNY';
          const catDesc = matchedCat.subtitle || matchedCat.description || initialCategory?.description || '';
          const catImg = matchedCat.image_url || matchedCat.imageUrl || initialCategory?.heroEditorialImg || '/images/category-abiti.jpg';

          const nextMeta: CategoryListingInitialMeta = {
            slug: matchedCat.slug,
            title: catTitle,
            subtitle: catSubtitle,
            description: catDesc,
            heroEditorialImg: catImg,
            heroEditorialTitle: catHeroTitle,
            heroEditorialSubtitle: matchedCat.eyebrow || initialCategory?.heroEditorialSubtitle || 'DEYNOLD DANNY',
            duoEditorialLeftImg: initialCategory?.duoEditorialLeftImg,
            duoEditorialLeftTitle: initialCategory?.duoEditorialLeftTitle,
            duoEditorialRightImg: initialCategory?.duoEditorialRightImg,
            duoEditorialRightTitle: initialCategory?.duoEditorialRightTitle,
          };
          setCategory(nextMeta);
          if (typeof document !== 'undefined' && catTitle) {
            document.title = `${catTitle} | DEYNOLD DANNY`;
          }
          setNotFound(false);
        } else if (!initialCategory) {
          setNotFound(true);
        }

        if (allLiveProds && allLiveProds.length > 0) {
          setFullCatalogPool(allLiveProds);
        } else if (catProds && catProds.length > 0 && isAllCategory) {
          setFullCatalogPool(catProds);
        }

        // Prefer authoritative live D1 products filtered by category slug, enriched to full 31-piece grid
        if (catProds && catProds.length > 0) {
          setProducts(enrichCategoryProducts(slug, catProds));
        } else if (allLiveProds && allLiveProds.length > 0) {
          const sLow = slug.toLowerCase();
          const filtered = allLiveProds.filter(
            (p) =>
              p.category?.toLowerCase() === sLow ||
              p.categoryId?.toLowerCase() === matchedCat?.id?.toLowerCase() ||
              p.title.toLowerCase().includes(sLow.replace(/-/g, ' ')),
          );
          setProducts(enrichCategoryProducts(slug, filtered));
        } else {
          setProducts(enrichCategoryProducts(slug, []));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialCategory?.slug]);

  if (loading) {
    return (
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 py-16 animate-pulse space-y-8">
        <div className="h-8 w-56 bg-neutral-200 mx-auto rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="aspect-[3/4] bg-neutral-100 rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (notFound || !category) {
    return (
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-12 py-24 text-center">
        <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 block mb-2">
          DEYNOLD DANNY Directory
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif uppercase tracking-wider mb-3">
          Category Not Found
        </h1>
        <p className="text-xs text-neutral-600 max-w-md mx-auto mb-6">
          This category may have been archived or renamed. Explore all active categories below.
        </p>
        <a
          href="/categories"
          className="inline-block px-8 py-3 bg-neutral-900 text-white text-xs uppercase tracking-widest rounded-full hover:bg-black transition-colors"
        >
          Browse All Categories
        </a>
      </div>
    );
  }

  const availableSizes = Array.from(
    new Set(products.flatMap((p) => p.sizes || [])),
  ).filter(Boolean);

  const availableTags = Array.from(
    new Set(products.map((p) => p.tag).filter(Boolean) as string[]),
  );

  const currentSubcategories: SubcategoryItem[] = useMemo(() => {
    const base = getSubcategoriesForCategory(category.slug);
    if (category.slug.toLowerCase() !== 'all') {
      return base;
    }

    const seen = new Set<string>(['all', 'best-sellers', 'new-arrivals']);
    const items: SubcategoryItem[] = [
      base[0] || { id: 'all', slug: 'all', title: 'See all', image: '/hero-banner.jpg' },
      {
        id: 'best-sellers',
        slug: 'best-sellers',
        title: 'Best Sellers',
        image: '/images/mastery-1-model.jpg',
        href: '/categories/all?section=best-sellers',
      },
      {
        id: 'new-arrivals',
        slug: 'new-arrivals',
        title: 'New Arrivals',
        image: '/images/style-2-model.jpg',
        href: '/categories/all?section=new-arrivals',
      },
    ];

    for (const s of base) {
      const key = s.slug.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // On /categories/all, clicking any top-level category arch opens that full category page
      // so the top-left heading, breadcrumb, subcategory arches, and product grid all switch cleanly.
      const canonicalRouteSlug = key === 'dresses' ? 'clothing' : s.slug;
      items.push({
        ...s,
        href: s.href || `/categories/${encodeURIComponent(canonicalRouteSlug)}`,
      });
    }

    for (const cat of allLiveCategories) {
      const key = cat.slug.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `cat-${cat.slug}`,
        slug: cat.slug,
        title: cat.title,
        image: cat.image,
        href: `/categories/${encodeURIComponent(cat.slug)}`,
      });
    }

    for (const col of allLiveCollections) {
      const key = col.slug.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `col-${col.slug}`,
        slug: col.slug,
        title: col.title,
        image: col.image,
        href: `/collections/${encodeURIComponent(col.slug)}`,
      });
    }

    return items;
  }, [category.slug, allLiveCategories, allLiveCollections]);
  const activeSubcatDef = currentSubcategories.find((s) => s.id === selectedSubcategory);

  const isBestSellersView = sectionParam === 'best-sellers' || sectionParam === 'bestsellers' || sectionParam === 'mastery';
  const isNewArrivalsView = sectionParam === 'new-arrivals' || sectionParam === 'new_arrivals' || sectionParam === 'style_space';
  const listingSectionContext: 'bestsellers' | 'new-arrivals' | 'general' = isBestSellersView
    ? 'bestsellers'
    : isNewArrivalsView
      ? 'new-arrivals'
      : 'general';

  const filteredProducts = products.filter((p) => {
    if (category.slug.toLowerCase() === 'all') {
      if (isNewArrivalsView && !isNewArrivalProduct(p)) return false;
      if (isBestSellersView && !isBestSellerProduct(p)) return false;
    } else if (selectedSubcategory !== 'all' && activeSubcatDef?.matches) {
      if (!activeSubcatDef.matches(p)) return false;
    }
    if (inStockOnly && !isProductAvailable(p)) return false;
    if (selectedPriceRange === 'under-1000' && p.priceNum >= 1000) return false;
    if (selectedPriceRange === '1000-1500' && (p.priceNum < 1000 || p.priceNum > 1500)) return false;
    if (selectedPriceRange === '1500-2000' && (p.priceNum <= 1500 || p.priceNum >= 2000)) return false;
    if (selectedSize !== 'all' && (!p.sizes || !p.sizes.includes(selectedSize))) return false;
    if (selectedTag !== 'all' && (!p.tag || p.tag.toLowerCase() !== selectedTag.toLowerCase())) return false;
    return true;
  });

  const sortedProducts = useMemo(() => {
    const base = [...filteredProducts].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum;
      if (sortBy === 'name-asc') return a.title.localeCompare(b.title);
      if (sortBy === 'newest' || isNewArrivalsView) {
        const aNew = isNewArrivalProduct(a);
        const bNew = isNewArrivalProduct(b);
        if (aNew && !bNew) return -1;
        if (!aNew && bNew) return 1;
      }
      if (isBestSellersView) {
        const aBest = isBestSellerProduct(a);
        const bBest = isBestSellerProduct(b);
        if (aBest && !bBest) return -1;
        if (!aBest && bBest) return 1;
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
    return sortInStockFirst(base);
  }, [filteredProducts, sortBy, isNewArrivalsView, isBestSellersView, shuffleSeed]);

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

  useEffect(() => {
    setRecSeed((s) => s + 1);
  }, [sectionParam, selectedSubcategory, selectedPriceRange, selectedSize, selectedTag]);

  const tailoredRemaining = useMemo(() => {
    const pool = fullCatalogPool.length > 0 ? fullCatalogPool : products;
    if (!pool.length) return [];
    const priceBounds =
      selectedPriceRange === 'under-1000'
        ? { minPrice: 0, maxPrice: 999 }
        : selectedPriceRange === '1000-1500'
          ? { minPrice: 1000, maxPrice: 1500 }
          : selectedPriceRange === '1500-2000'
            ? { minPrice: 1501, maxPrice: 2000 }
            : {};
    return pickTailoredRemainingProducts({
      shown: sortedProducts,
      catalog: pool,
      category: selectedSubcategory !== 'all' ? selectedSubcategory : category?.slug,
      size: selectedSize,
      tag: selectedTag,
      ...priceBounds,
      seed: recSeed,
      limit: 8,
    });
  }, [fullCatalogPool, products, sortedProducts, selectedSubcategory, category?.slug, selectedSize, selectedTag, selectedPriceRange, recSeed]);

  // Curated list of editorial imagery for alternating category layout
  const availableEditorialImages = [
    category.heroEditorialImg,
    category.duoEditorialLeftImg,
    category.duoEditorialRightImg,
    '/images/category-denim-sweatshirts.jpg',
    '/images/category-shirts.jpg',
    '/images/category-cappotti.jpg',
    '/images/style-space-1.jpg',
    '/images/style-space-3.jpg',
    '/hero-banner.jpg',
  ].filter(Boolean) as string[];

  type CategorySection =
    | { id: string; type: 'mosaic-right'; products: ProductCardData[]; editorialImg: string; isFirst?: boolean }
    | { id: string; type: 'row-4'; products: ProductCardData[] }
    | { id: string; type: 'mosaic-left'; products: ProductCardData[]; editorialImg: string }
    | { id: string; type: 'trailing-grid'; products: ProductCardData[] };

  const categorySections: CategorySection[] = [];
  let pIdx = 0;
  let patternStep = 0; // 0: mosaic-right (2x2 left + editorial right), 1: row-4, 2: mosaic-left (editorial left + 2x2 right), 3: row-4, ...
  let editorialIdx = 0;

  while (pIdx < sortedProducts.length) {
    const remaining = sortedProducts.length - pIdx;

    if (patternStep % 4 === 0) {
      // Step 0, 4, 8...: 2 cards in first row + 2 cards in 2 row (left) + 1 in 2 rows & 2 columns (right)
      if (remaining >= 4) {
        categorySections.push({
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
        categorySections.push({
          id: `sec-trailing-${patternStep}`,
          type: 'trailing-grid',
          products: sortedProducts.slice(pIdx),
        });
        break;
      }
    } else if (patternStep % 4 === 1 || patternStep % 4 === 3) {
      // Step 1, 3, 5, 7...: 4 cards in a row
      const take = Math.min(4, remaining);
      categorySections.push({
        id: `sec-row4-${patternStep}`,
        type: 'row-4',
        products: sortedProducts.slice(pIdx, pIdx + take),
      });
      pIdx += take;
      patternStep++;
    } else if (patternStep % 4 === 2) {
      // Step 2, 6, 10...: 1 in 2 rows & 2 columns (left) + 2 cards in first row + 2 cards in 2 row (right)
      if (remaining >= 4) {
        categorySections.push({
          id: `sec-mosaic-left-${patternStep}`,
          type: 'mosaic-left',
          products: sortedProducts.slice(pIdx, pIdx + 4),
          editorialImg: availableEditorialImages[editorialIdx % availableEditorialImages.length],
        });
        pIdx += 4;
        editorialIdx++;
        patternStep++;
      } else {
        categorySections.push({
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
      {/* Category Header with Split Left Column (Breadcrumb + H1 + Count) & Right Column (Subcategory Arch Carousel) */}
      <section className="subcategory-header-section mb-6 sm:mb-8" aria-label="Category Overview and Subcategories">
        <div className="subcategory-header-split">
          {/* Left Column: Interactive Breadcrumbs, Title, Count & Quick Category Switcher */}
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
                {category.slug.toLowerCase() === 'all' && !sectionParam ? (
                  <li className="breadcrumb-item active" aria-current="page">
                    ALL CATEGORIES
                  </li>
                ) : (
                  <>
                    <li className="breadcrumb-item">
                      <a
                        href="/categories/all"
                        onClick={(e) => {
                          e.preventDefault();
                          navigateCategoryOrSection('all');
                        }}
                      >
                        ALL CATEGORIES
                      </a>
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
                    {selectedSubcategory !== 'all' &&
                    category.slug.toLowerCase() !== 'all' &&
                    activeSubcatDef ? (
                      <>
                        <li className="breadcrumb-item">
                          <a
                            href={`/categories/${encodeURIComponent(category.slug)}`}
                            onClick={(e) => {
                              e.preventDefault();
                              setSelectedSubcategory('all');
                            }}
                          >
                            {category.title.toUpperCase()}
                          </a>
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
                          {activeSubcatDef.title.toUpperCase()}
                        </li>
                      </>
                    ) : (
                      <li className="breadcrumb-item active" aria-current="page">
                        {category.title.toUpperCase()}
                      </li>
                    )}
                  </>
                )}
              </ol>
            </nav>

            <h1 className="titolo-collezione fw-extrabold mb-1 pe-4 pe-xl-0 subcategory-title">
              {category.slug.toLowerCase() !== 'all' && selectedSubcategory !== 'all' && activeSubcatDef
                ? `${category.title} — ${activeSubcatDef.title}`
                : category.title}
            </h1>

            <p className="subcategory-count" aria-live="polite">
              {sortedProducts.length} {sortedProducts.length === 1 ? 'product' : 'products'}
            </p>
          </div>

          {/* Right Column: Carousel Arrows & Arched Subcategory Cards */}
          <div className="subcategory-right-col">
            {/* Carousel Arrows */}
            <div className="subcategory-nav-arrows">
              <button
                type="button"
                onClick={() => handleSubcategoryScroll('left')}
                disabled={!canScrollLeft}
                aria-label="Previous subcategories"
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
                aria-label="Next subcategories"
                className={`subcategory-arrow-btn ${!canScrollRight ? 'opacity-25 cursor-not-allowed' : 'opacity-80 hover:opacity-100 hover:scale-105'}`}
              >
                <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 3L11 8L6 13" />
                </svg>
              </button>
            </div>

            {/* Subcategory Track */}
            <div
              ref={subcategoryScrollerRef}
              className="subcategory-carousel-track"
              role="tablist"
              aria-label={`${category.title} subcategories`}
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
                      if (subcat.id === 'best-sellers') {
                        navigateCategoryOrSection('all', 'best-sellers');
                        return;
                      }
                      if (subcat.id === 'new-arrivals') {
                        navigateCategoryOrSection('all', 'new-arrivals');
                        return;
                      }
                      if (subcat.id === 'all') {
                        navigateCategoryOrSection('all');
                        return;
                      }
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

      {/* Sticky Category Controls Bar (Product count, Model view toggle, Sort by, Filters) */}
      <div
        className="category-sticky-bar sticky z-30 -mx-4 sm:-mx-6 lg:-mx-12 px-4 sm:px-6 lg:px-12 bg-[#FDFCFB]/95 backdrop-blur-md border-y border-neutral-200/80 transition-[top] duration-200 ease-out mb-8 sm:mb-10 py-3 sm:py-3.5"
        style={{ top: `${headerOffset}px` }}
      >
        <div className="max-w-[1520px] mx-auto">
          {/* Desktop Layout (md and up): Single Horizontal Row */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Left: Product Count */}
            <div className="text-[11px] sm:text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900">
              {sortedProducts.length} PRODUCTS
            </div>

            {/* Right: Model View Toggle + Sort By + Filters */}
            <div className="flex items-center gap-5 sm:gap-8">
              {/* Model View Toggle (Identical to Home Page) */}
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

              {/* Sort By Dropdown */}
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

              {/* Filters Drawer Trigger */}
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

          {/* Mobile Responsive Layout (< md): 2-Tier Stack matching referenced images */}
          <div className="flex md:hidden flex-col gap-3 py-1">
            {/* Top Tier: SORT BY & FILTERS two equal bordered buttons */}
            <div className="grid grid-cols-2 gap-3 w-full">
              {/* SORT BY */}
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

              {/* FILTERS */}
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

            {/* Bottom Tier: Product count on left, Model view toggle on right */}
            <div className="flex items-center justify-between w-full pt-1">
              <div className="text-[12px] font-montserrat font-medium uppercase tracking-[0.15em] text-neutral-900">
                {sortedProducts.length} PRODUCTS
              </div>

              <div className="flex items-center">
                {/* Model View Toggle (Identical to Home Page) */}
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

      {products.length === 0 ? (
        <div className="border border-neutral-200 p-12 text-center my-8">
          <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-400 block mb-2">
            Seasonal DEYNOLD DANNY Curation
          </span>
          <h2 className="text-xl font-serif text-neutral-900 mb-3">
            No garments currently listed in {category.title}
          </h2>
          <p className="text-xs text-neutral-600 max-w-md mx-auto mb-6">
            New seasonal pieces are currently in preparation. Explore our active tailoring and casual collections below.
          </p>
          <a
            href="/categories"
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
          {categorySections.map((sec) => {
            if (sec.type === 'mosaic-right') {
              // 2 cards in first row + 2 cards in 2 row (left) + 1 in 2 rows & 2 columns (right)
              return (
                <div
                  key={sec.id}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch mb-10 lg:mb-12"
                >
                  <div className="grid grid-cols-2 gap-4 sm:gap-6">
                    {sec.products.map((product) => (
                      <div key={product.id} className="flex justify-center w-full">
                        <ProductCard product={product} isModelView={isModelView} sectionContext={listingSectionContext} />
                      </div>
                    ))}
                  </div>

                  <div className="catalog-editorial-hero relative w-full h-full min-h-[380px] lg:min-h-0 bg-neutral-100 overflow-hidden group aspect-[3/4] lg:aspect-auto">
                    <img
                      src={sec.editorialImg}
                      alt={`${category.title} DEYNOLD DANNY Editorial`}
                      className="w-full h-full object-cover object-top transition-transform duration-1000 ease-out group-hover:scale-105"
                      loading={sec.isFirst ? 'eager' : 'lazy'}
                    />
                  </div>
                </div>
              );
            }

            if (sec.type === 'mosaic-left') {
              // 1 in 2 rows & 2 columns (left) + 2 cards in first row + 2 cards in 2 row (right)
              return (
                <div
                  key={sec.id}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch mb-10 lg:mb-12"
                >
                  <div className="catalog-editorial-hero relative w-full h-full min-h-[380px] lg:min-h-0 bg-neutral-100 overflow-hidden group aspect-[3/4] lg:aspect-auto">
                    <img
                      src={sec.editorialImg}
                      alt={`${category.title} DEYNOLD DANNY Editorial`}
                      className="w-full h-full object-cover object-top transition-transform duration-1000 ease-out group-hover:scale-105"
                      loading="lazy"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4 sm:gap-6">
                    {sec.products.map((product) => (
                      <div key={product.id} className="flex justify-center w-full">
                        <ProductCard product={product} isModelView={isModelView} sectionContext={listingSectionContext} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            // 'row-4' and 'trailing-grid': 4 cards in a row
            return (
              <div
                key={sec.id}
                className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-8 mb-10 lg:mb-12"
              >
                {sec.products.map((product) => (
                  <div key={product.id} className="flex justify-center w-full">
                    <ProductCard product={product} isModelView={isModelView} sectionContext={listingSectionContext} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Tailored Remaining Discovery Grid (after exhausted Best Sellers, filtered items, or 0 matches) */}
      {tailoredRemaining.length > 0 && (isBestSellersView || isNewArrivalsView || activeFilterCount > 0 || sortedProducts.length === 0 || category.slug.toLowerCase() !== 'all') && (
        <section className="mt-14 pt-10 border-t border-neutral-200" aria-label="More Pieces Tailored To Your Selection">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-neutral-400 block mb-1">
                {sortedProducts.length === 0 ? 'Suggested For Your Selection' : 'Continue Exploring'}
              </span>
              <h2 className="text-xl sm:text-2xl font-serif text-neutral-900">
                {isBestSellersView
                  ? 'Beyond Best Sellers — Selected For You'
                  : 'More Pieces Tailored to Your Selection'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setRecSeed((s) => s + 1)}
              className="px-4 py-2 text-[11px] font-mono uppercase tracking-widest border border-neutral-300 text-neutral-800 hover:border-neutral-900 hover:text-black rounded-full transition-colors"
            >
              Shuffle Picks ↻
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-8">
            {tailoredRemaining.map((product) => (
              <div key={`rec-${product.id}`} className="flex justify-center w-full">
                <ProductCard product={product} isModelView={isModelView} sectionContext="general" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Slide-over Filter Drawer */}
      {isFilterOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
            onClick={() => setIsFilterOpen(false)}
          />

          {/* Drawer Panel */}
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-300">
            {/* Header */}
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

            {/* Filter Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              {/* Availability */}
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

              {/* Price Range */}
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
                        name="price-filter"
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

              {/* Size */}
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

              {/* Tag / Style */}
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

            {/* Footer Buttons */}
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

