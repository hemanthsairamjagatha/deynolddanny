import React, { useState, useRef, useEffect, useMemo } from 'react';
import type { ProductCardData } from '../types/product.types';
import { fetchProducts } from '../api/catalog.api';
import ProductCard from './ProductCard';
import { sanitizeStorefrontHref } from '../../../lib/storefront/live-cms';
import { pickTailoredRemainingProducts, sortInStockFirst } from '../utils/product.utils';

// Shared in-memory browser fetch so multiple carousels on the homepage trigger only 1 live /api/products request
let sharedLiveCatalogPromise: Promise<ProductCardData[]> | null = null;
function getLiveCatalogOnce(): Promise<ProductCardData[]> {
  if (!sharedLiveCatalogPromise) {
    sharedLiveCatalogPromise = fetchProducts({ limit: 48 }).catch(() => []);
  }
  return sharedLiveCatalogPromise;
}

export interface CarouselCategory {
  label: string;
  value: string;
}

interface ProductCarouselProps {
  id: string;
  title: string;
  ctaLabel?: string;
  count?: number;
  viewAllLink?: string;
  products: ProductCardData[];
  allCatalogProducts?: ProductCardData[];
  categories?: CarouselCategory[];
  showCategories?: boolean;
  defaultCategory?: string;
  sectionClass?: string;
  sectionGroup?: 'mastery' | 'style_space' | 'news';
  showModelView?: boolean;
}

interface CarouselCmsProps {
  title?: string;
  eyebrow?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  sectionGroup?: string;
  limit?: number;
  showCategories?: boolean;
  showModelView?: boolean;
  defaultModelView?: boolean;
  showColorFilter?: boolean;
  productIds?: string[];
  categories?: CarouselCategory[];
  tabs?: Array<{ label?: string; value?: string; href?: string }>;
}

export const ProductCarousel: React.FC<ProductCarouselProps> = ({
  id,
  title,
  ctaLabel,
  count: _count,
  viewAllLink = '#',
  products,
  allCatalogProducts,
  categories,
  showCategories = false,
  defaultCategory = 'all',
  sectionClass = 'mastery-section',
  sectionGroup,
  showModelView = true
}) => {
  const [activeCategory, setActiveCategory] = useState<string>(defaultCategory);
  const [isModelView, setIsModelView] = useState<boolean>(true);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [canScrollPrev, setCanScrollPrev] = useState<boolean>(false);
  const [canScrollNext, setCanScrollNext] = useState<boolean>(true);
  const [liveCatalog, setLiveCatalog] = useState<ProductCardData[] | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('dd_live_catalog') || localStorage.getItem('dd_live_catalog');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return null;
  });
  const [cmsProps, setCmsProps] = useState<CarouselCmsProps | null>(null);
  const [liveBundleCategories, setLiveBundleCategories] = useState<CarouselCategory[] | null>(null);
  const [discoverySeed, setDiscoverySeed] = useState<number>(1);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDiscoverySeed(Math.floor(Math.random() * 100000) + 1);
  }, [activeCategory]);

  useEffect(() => {
    let active = true;
    getLiveCatalogOnce().then((items) => {
      if (active && Array.isArray(items) && items.length > 0) {
        setLiveCatalog(items);
        try {
          sessionStorage.setItem('dd_live_catalog', JSON.stringify(items));
          localStorage.setItem('dd_live_catalog', JSON.stringify(items));
        } catch {}
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyBundle = (bundle: { categories?: Array<{ id?: string; slug?: string; title?: string }> }) => {
      if (bundle && Array.isArray(bundle.categories) && bundle.categories.length > 0) {
        const mapped: CarouselCategory[] = [
          { label: 'ALL', value: 'all' },
          ...bundle.categories.slice(0, 10).map((c) => ({
            label: String(c.title || c.id || '').toUpperCase(),
            value: String(c.slug || c.id || c.title || '').toLowerCase(),
          })),
        ];
        setLiveBundleCategories(mapped);
      }
    };
    const win = window as unknown as { __ddPublishedBundle?: { categories?: Array<{ id?: string; slug?: string; title?: string }> } };
    if (win.__ddPublishedBundle?.categories?.length) {
      applyBundle(win.__ddPublishedBundle);
    }
    const onBundle = (e: Event) => {
      applyBundle((e as CustomEvent<{ categories?: Array<{ id?: string; slug?: string; title?: string }> }>).detail);
    };
    window.addEventListener('dd:storefront-bundle-ready', onBundle);
    return () => window.removeEventListener('dd:storefront-bundle-ready', onBundle);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyMap = (map: Record<string, CarouselCmsProps> | undefined) => {
      if (!map || typeof map !== 'object') return;
      const cfg = map[id];
      if (cfg && typeof cfg === 'object') {
        setCmsProps(cfg);
        if (typeof cfg.defaultModelView === 'boolean') {
          setIsModelView(cfg.defaultModelView);
        }
      }
    };
    const existing = (window as unknown as { __ddCarouselsCms?: Record<string, CarouselCmsProps> }).__ddCarouselsCms;
    if (existing) applyMap(existing);
    const onUpdate = (e: Event) => {
      applyMap((e as CustomEvent<Record<string, CarouselCmsProps>>).detail);
    };
    window.addEventListener('dd:carousel-cms-update', onUpdate);
    return () => window.removeEventListener('dd:carousel-cms-update', onUpdate);
  }, [id]);

  const rawTitle = (typeof cmsProps?.title === 'string' && cmsProps.title.trim()) || title;
  const effectiveTitle = rawTitle;
  const effectiveViewAllLink =
    (typeof cmsProps?.ctaUrl === 'string' && cmsProps.ctaUrl.trim() && cmsProps.ctaUrl.trim() !== '/categories'
      ? cmsProps.ctaUrl.trim()
      : null) || viewAllLink;
  const rawCtaLabel = typeof cmsProps?.ctaLabel === 'string' && cmsProps.ctaLabel.trim() ? cmsProps.ctaLabel.trim() : null;
  const effectiveCtaLabel = rawCtaLabel || ctaLabel || 'SHOP ALL';
  const effectiveShowModelView = typeof cmsProps?.showModelView === 'boolean' ? cmsProps.showModelView : showModelView;
  const effectiveLimit = typeof cmsProps?.limit === 'number' && cmsProps.limit > 0 ? cmsProps.limit : 16;
  const effectiveSectionGroup =
    (typeof cmsProps?.sectionGroup === 'string' && cmsProps.sectionGroup.trim()
      ? cmsProps.sectionGroup.trim() === 'new-arrival'
        ? 'style_space'
        : cmsProps.sectionGroup.trim()
      : sectionGroup) || sectionGroup;

  const effectiveCategories = useMemo<CarouselCategory[] | undefined>(() => {
    const isEnabled = typeof cmsProps?.showCategories === 'boolean' ? cmsProps.showCategories : showCategories;
    if (!isEnabled) return undefined;
    if (Array.isArray(cmsProps?.categories) && cmsProps!.categories.length > 0) {
      return cmsProps!.categories.filter((c) => c && c.label && c.value);
    }
    // Live categories from D1 categories table (managed in Commerce OS /admin/catalog/categories)
    if (liveBundleCategories && liveBundleCategories.length > 0) {
      return liveBundleCategories;
    }
    if (Array.isArray(cmsProps?.tabs) && cmsProps!.tabs.length > 0) {
      const converted = cmsProps!.tabs
        .filter((t) => t && t.label)
        .map((t) => ({
          label: String(t.label).toUpperCase(),
          value: String(t.value || (t.href || '').replace(/^\/categories\//, '') || t.label).toLowerCase(),
        }));
      if (converted.length > 0) {
        return converted.some((c) => c.value === 'all')
          ? converted
          : [{ label: 'ALL', value: 'all' }, ...converted];
      }
    }
    return categories;
  }, [cmsProps, categories, liveBundleCategories, showCategories]);

  // Use live D1 catalog authoritatively so newly created, edited, and archived products reflect immediately
  const liveInitialProducts = useMemo(() => {
    if (!liveCatalog || liveCatalog.length === 0) return products;
    if (Array.isArray(cmsProps?.productIds) && cmsProps!.productIds.length > 0) {
      const byIdOrSlug = new Map<string, ProductCardData>();
      for (const p of liveCatalog) {
        byIdOrSlug.set(p.id, p);
        if (p.slug) byIdOrSlug.set(p.slug, p);
      }
      const picked = cmsProps!.productIds
        .map((pid) => byIdOrSlug.get(pid))
        .filter((p): p is ProductCardData => Boolean(p));
      if (picked.length > 0) return picked.slice(0, effectiveLimit);
    }
    if (effectiveSectionGroup) {
      const targetGroup = effectiveSectionGroup.toLowerCase();
      const grouped = liveCatalog.filter((p) => {
        const pGroup = (
          p.sectionGroup ||
          (p as unknown as { section_group?: string }).section_group ||
          ''
        ).toLowerCase();
        if (targetGroup === 'mastery' || targetGroup === 'best_sellers' || targetGroup === 'bestsellers') {
          return pGroup === 'mastery' || pGroup === 'best_sellers' || pGroup === 'bestsellers';
        }
        if (targetGroup === 'style_space' || targetGroup === 'new-arrival' || targetGroup === 'new_arrival') {
          return pGroup === 'style_space' || pGroup === 'new-arrival' || pGroup === 'new_arrival';
        }
        return pGroup === targetGroup;
      });
      if (grouped.length > 0) return grouped.slice(0, effectiveLimit);
    }
    const bySlug = new Map(liveCatalog.map((p) => [p.slug || p.id, p]));
    const updated = products
      .map((p) => bySlug.get(p.slug || p.id) || (id === 'related-products' ? p : undefined))
      .filter((p): p is ProductCardData => Boolean(p));
    if (id === 'related-products') {
      return (updated.length > 0 ? updated : products).slice(0, effectiveLimit);
    }
    return (updated.length > 0 ? updated : liveCatalog).slice(0, effectiveLimit);
  }, [products, liveCatalog, effectiveSectionGroup, cmsProps?.productIds, effectiveLimit]);

  // Compute category-filtered products
  const categoryFilteredProducts = useMemo(() => {
    if (!effectiveCategories || effectiveCategories.length === 0 || !activeCategory || activeCategory === 'all') {
      return liveInitialProducts;
    }

    const targetGroup = effectiveSectionGroup ? effectiveSectionGroup.toLowerCase() : null;
    const scopedGroup = targetGroup
      ? (liveCatalog && liveCatalog.length > 0
          ? liveCatalog.filter((p) => {
              const pGroup = (
                p.sectionGroup ||
                (p as unknown as { section_group?: string }).section_group ||
                ''
              ).toLowerCase();
              if (targetGroup === 'mastery' || targetGroup === 'best_sellers' || targetGroup === 'bestsellers') {
                return pGroup === 'mastery' || pGroup === 'best_sellers' || pGroup === 'bestsellers';
              }
              if (targetGroup === 'style_space' || targetGroup === 'new-arrival' || targetGroup === 'new_arrival') {
                return pGroup === 'style_space' || pGroup === 'new-arrival' || pGroup === 'new_arrival';
              }
              return pGroup === targetGroup;
            })
          : liveInitialProducts)
      : null;

    const source =
      scopedGroup && scopedGroup.length > 0
        ? scopedGroup
        : liveCatalog && liveCatalog.length > 0
          ? liveCatalog
          : allCatalogProducts && allCatalogProducts.length > 0
            ? allCatalogProducts
            : liveInitialProducts;

    const catLower = activeCategory.toLowerCase();

    const matches = source.filter((item) => {
      const itemCat = (item.category || '').toLowerCase();
      const itemSubCat = (item.subCategory || '').toLowerCase();
      const itemCatId = (item.categoryId || (item as unknown as { category_id?: string }).category_id || '').toLowerCase();
      const itemTitle = (item.title || '').toLowerCase();
      const itemTag = (item.tag || '').toLowerCase();

      if (catLower === 'tailoring' || catLower === 'suits') {
        return (
          itemCat.includes('tailor') ||
          itemCat.includes('abiti') ||
          itemCat.includes('suit') ||
          itemCatId.includes('tailor') ||
          itemCatId.includes('suit') ||
          itemCatId.includes('abiti') ||
          itemTitle.includes('suit') ||
          itemTitle.includes('blazer') ||
          itemTitle.includes('jacket') ||
          itemTag.includes('tailor')
        );
      }
      if (catLower === 'trousers') {
        return (
          itemCat.includes('trouser') ||
          itemCat.includes('pantaloni') ||
          itemCatId.includes('trouser') ||
          itemCatId.includes('pantaloni') ||
          itemTitle.includes('trouser') ||
          itemTitle.includes('pant')
        );
      }
      if (catLower === 'shirts' || catLower === 'denim-shirts') {
        return (
          itemCat.includes('shirt') ||
          itemCat.includes('camicie') ||
          itemCatId.includes('shirt') ||
          itemCatId.includes('camicie') ||
          itemTitle.includes('shirt')
        );
      }
      if (catLower === 'knitwear' || catLower === 'sweaters' || catLower === 'hoodies') {
        return (
          itemCat.includes('knit') ||
          itemCat.includes('maglieria') ||
          itemCat.includes('sweater') ||
          itemCat.includes('felpe') ||
          itemCatId.includes('knit') ||
          itemCatId.includes('maglieria') ||
          itemCatId.includes('sweater') ||
          itemCatId.includes('felpe') ||
          itemTitle.includes('sweater') ||
          itemTitle.includes('knit') ||
          itemTitle.includes('turtleneck')
        );
      }
      if (catLower === 'outerwear' || catLower === 'overcoats' || catLower === 'coats' || catLower === 'jackets') {
        return (
          itemCat.includes('outerwear') ||
          itemCat.includes('overcoat') ||
          itemCat.includes('coat') ||
          itemCat.includes('capispalla') ||
          itemCatId.includes('coat') ||
          itemCatId.includes('capispalla') ||
          itemCatId.includes('jacket') ||
          itemTitle.includes('coat') ||
          itemTitle.includes('jacket') ||
          itemTitle.includes('trench')
        );
      }
      if (catLower === 'footwear' || catLower === 'shoes') {
        return (
          itemCat.includes('footwear') ||
          itemCat.includes('shoe') ||
          itemCat.includes('scarpe') ||
          itemCatId.includes('footwear') ||
          itemCatId.includes('scarpe') ||
          itemTitle.includes('oxford') ||
          itemTitle.includes('loafer') ||
          itemTitle.includes('boot') ||
          itemTitle.includes('flat')
        );
      }
      if (catLower === 'accessories') {
        return (
          itemCat.includes('accessori') ||
          itemCat.includes('borse') ||
          itemCat.includes('timepiece') ||
          itemCatId.includes('accessori') ||
          itemCatId.includes('borse') ||
          itemTitle.includes('scarf') ||
          itemTitle.includes('sunglasses') ||
          itemTitle.includes('weekender') ||
          itemTitle.includes('tote') ||
          itemTitle.includes('bag') ||
          itemTitle.includes('beanie') ||
          itemTitle.includes('chronograph')
        );
      }

      return (
        itemCat.includes(catLower) ||
        itemSubCat.includes(catLower) ||
        itemCatId.includes(catLower) ||
        itemTitle.includes(catLower) ||
        itemTag.includes(catLower)
      );
    });

    return matches.length > 0 ? matches : liveInitialProducts;
  }, [activeCategory, effectiveCategories, liveInitialProducts, liveCatalog, allCatalogProducts, effectiveSectionGroup]);

  // In-stock products always rank ahead of sold-out pieces; once primary Best Sellers / category items
  // finish, append tailored random in-stock pieces from the remaining catalog so shoppers never hit a dead end.
  const displayedProducts = useMemo(() => {
    const primary = sortInStockFirst(categoryFilteredProducts);
    if (id === 'related-products') return primary;
    const pool = liveCatalog && liveCatalog.length > 0 ? liveCatalog : allCatalogProducts ?? [];
    if (!pool.length) return primary;
    const tail = pickTailoredRemainingProducts({
      shown: primary,
      catalog: pool,
      category: activeCategory,
      seed: discoverySeed,
      limit: 8,
    });
    return tail.length > 0 ? [...primary, ...tail] : primary;
  }, [categoryFilteredProducts, id, liveCatalog, allCatalogProducts, activeCategory, discoverySeed]);

  const carouselSectionContext: 'bestsellers' | 'new-arrivals' | 'general' =
    id === 'best-sellers' ||
    id === 'thread-of-mastery' ||
    ['mastery', 'best_sellers', 'bestsellers'].includes((effectiveSectionGroup || '').toLowerCase()) ||
    /best[\s-]*seller/i.test(effectiveTitle)
      ? 'bestsellers'
      : id === 'new-arrival' ||
          id === 'related-products' ||
          ['style_space', 'new-arrival', 'new_arrival', 'new-arrivals'].includes((effectiveSectionGroup || '').toLowerCase()) ||
          /new[\s-]*arrival/i.test(effectiveTitle)
        ? 'new-arrivals'
        : 'general';

  // Dynamic View All destination when category is selected
  const activeViewAllLink = useMemo(() => {
    if (activeCategory && activeCategory !== 'all') {
      const slug = activeCategory === 'outerwear' ? 'coats' : activeCategory;
      return `/categories/${slug}`;
    }
    return effectiveViewAllLink;
  }, [activeCategory, effectiveViewAllLink]);

  const updateScrollState = () => {
    if (trackRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = trackRef.current;
      setCanScrollPrev(scrollLeft > 10);
      setCanScrollNext(scrollLeft < scrollWidth - clientWidth - 10);
    }
  };

  const handleCategorySelect = (categoryValue: string) => {
    if (categoryValue === activeCategory) return;
    setActiveCategory(categoryValue);
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const track = trackRef.current;
    if (track) {
      updateScrollState();
      // Delay check slightly for layout calculation after card changes
      const timer = setTimeout(updateScrollState, 50);
      track.addEventListener('scroll', updateScrollState, { passive: true });
      window.addEventListener('resize', updateScrollState);
      return () => {
        clearTimeout(timer);
        track.removeEventListener('scroll', updateScrollState);
        window.removeEventListener('resize', updateScrollState);
      };
    }
  }, [displayedProducts]);

  const getScrollStep = () => {
    if (!trackRef.current) return 280;
    const card = trackRef.current.querySelector('.mastery-product-card') as HTMLElement;
    if (!card) return 280;
    return card.offsetWidth + 16;
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    if (trackRef.current) {
      trackRef.current.scrollBy({ left: -getScrollStep(), behavior: 'smooth' });
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    if (trackRef.current) {
      trackRef.current.scrollBy({ left: getScrollStep(), behavior: 'smooth' });
    }
  };

  return (
    <section
      className={`${sectionClass} ${isHovered ? 'is-hovered' : ''}`}
      id={id}
      aria-label={`${title} Collection`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="container mastery-container">
        {/* Header Row */}
        <div className="mastery-header-row">
          <div className="mastery-title-wrap">
            <h2 className="mastery-heading">
              {effectiveTitle}
            </h2>
          </div>

          <a href={sanitizeStorefrontHref(activeViewAllLink, '/categories')} className="mastery-view-all">
            {activeCategory && activeCategory !== 'all'
              ? `SHOP ${activeCategory.toUpperCase()}`
              : (effectiveCtaLabel || (id === 'best-sellers' || id === 'thread-of-mastery' ? 'SHOP ALL' : `Shop ${effectiveTitle}`))}
          </a>
        </div>

        {/* Subhead Row: Category Filter Tabs & Model View Toggle */}
        {((effectiveCategories && effectiveCategories.length > 0) || effectiveShowModelView) && (
          <div className="mastery-subhead-row">
            {effectiveCategories && effectiveCategories.length > 0 && (
              <div
                className="mastery-categories-bar hide-scrollbar"
                role="tablist"
                aria-label={`${effectiveTitle} Categories`}
              >
                {effectiveCategories.map((cat) => {
                  const isActive = activeCategory === cat.value;
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => handleCategorySelect(cat.value)}
                      className={`mastery-category-tab ${isActive ? 'is-active' : ''}`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            )}

            {effectiveShowModelView && (
              <div className="model-view-row">
                <label className="MuiFormControlLabel-root MuiFormControlLabel-labelPlacementEnd e12z7ls0 css-1jaw3da model-view-form-control">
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
                  <span className="MuiTypography-root MuiTypography-body1 MuiFormControlLabel-label css-uitf9v">
                    MODEL VIEW
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Carousel Track */}
        <div className="mastery-carousel-wrap product-list">
          <button
            type="button"
            className={`product-list__arrow prev-next-button prev-next-button--prev ${isHovered && canScrollPrev ? 'is-visible' : ''}`}
            aria-label="Previous"
            onClick={handlePrev}
            disabled={!canScrollPrev}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>

          <div
            className="mastery-carousel-track product-list__inner product-list__inner--scroller hide-scrollbar"
            id={`${id}-carousel-track`}
            ref={trackRef}
          >
            {displayedProducts.map(prod => (
              <ProductCard
                key={`${prod.id}-${activeCategory}`}
                product={prod}
                isModelView={isModelView}
                sectionContext={carouselSectionContext}
              />
            ))}
          </div>

          <button
            type="button"
            className={`product-list__arrow prev-next-button prev-next-button--next ${isHovered && canScrollNext ? 'is-visible' : ''}`}
            aria-label="Next"
            onClick={handleNext}
            disabled={!canScrollNext}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
};

export default ProductCarousel;
