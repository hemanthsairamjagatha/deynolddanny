import type { ProductCardData } from '../types/product.types';

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-');
}

export function formatPrice(priceNum: number, currency: string = '₹'): string {
  const formatted = priceNum.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `${currency} ${formatted}`;
}

export function getProductSlug(product: ProductCardData): string {
  if (product.slug) return product.slug;
  return slugify(product.title) || product.id;
}

export interface CategoryRibbonItem {
  slug: string;
  title: string;
}

export const ALIAS_TO_CANONICAL_CATEGORY: Record<string, string> = {
  abiti: 'tailoring',
  camicie: 'shirts',
  capispalla: 'overcoats',
  maglieria: 'knitwear',
  pantaloni: 'trousers',
  scarpe: 'footwear',
  accessori: 'accessories',
  borse: 'accessories',
  felpe: 'knitwear',
  outerwear: 'overcoats',
  coats: 'overcoats',
  suits: 'tailoring',
  sweaters: 'knitwear',
  jackets: 'denim-sweatshirts',
  'denim-jackets': 'denim-sweatshirts',
  'leather-jackets': 'overcoats',
  't-shirts': 'polo-t-shirts',
};

export const NON_CANONICAL_CATEGORY_SLUGS = new Set(Object.keys(ALIAS_TO_CANONICAL_CATEGORY));

export const CATEGORY_RIBBON_ORDER: readonly string[] = [
  'all',
  'tailoring',
  'overcoats',
  'shirts',
  'trousers',
  'knitwear',
  'clothing',
  'polo-t-shirts',
  'hoodies',
  'denim-shirts',
  'denim-sweatshirts',
  'footwear',
  'accessories',
];

export const DEFAULT_CATEGORY_RIBBON_ITEMS: CategoryRibbonItem[] = [
  { slug: 'all', title: 'All' },
  { slug: 'tailoring', title: 'Tailoring' },
  { slug: 'overcoats', title: 'Overcoats' },
  { slug: 'shirts', title: 'Shirts' },
  { slug: 'trousers', title: 'Trousers' },
  { slug: 'knitwear', title: 'Knitwear' },
  { slug: 'clothing', title: 'Clothing & Dresses' },
  { slug: 'polo-t-shirts', title: 'Polo T-shirts' },
  { slug: 'hoodies', title: 'Hoodies' },
  { slug: 'denim-shirts', title: 'Denim Shirts' },
  { slug: 'denim-sweatshirts', title: 'Denim Sweat Shirts' },
  { slug: 'footwear', title: 'Footwear' },
  { slug: 'accessories', title: 'Accessories' },
];

export function resolveCanonicalCategorySlug(rawSlug?: string): string {
  const clean = (rawSlug || '').toLowerCase().trim();
  if (!clean) return '';
  return ALIAS_TO_CANONICAL_CATEGORY[clean] || clean;
}

export function mergeCategoryRibbonItems(
  baseItems: CategoryRibbonItem[],
  liveItems?: Array<{ slug?: string; title?: string; name?: string }>,
): CategoryRibbonItem[] {
  const seed = baseItems.length > 0 ? baseItems : DEFAULT_CATEGORY_RIBBON_ITEMS;
  const bySlug = new Map<string, CategoryRibbonItem>();

  for (const item of seed) {
    const slug = (item.slug || '').toLowerCase().trim();
    if (!slug || NON_CANONICAL_CATEGORY_SLUGS.has(slug)) continue;
    bySlug.set(slug, { slug, title: item.title });
  }

  if (Array.isArray(liveItems)) {
    for (const live of liveItems) {
      const slug = (live.slug || '').toLowerCase().trim();
      const title = (live.title || live.name || '').trim();
      if (!slug || !title || slug === 'live' || NON_CANONICAL_CATEGORY_SLUGS.has(slug)) continue;
      if (bySlug.has(slug)) {
        bySlug.set(slug, { slug, title });
      } else {
        bySlug.set(slug, { slug, title });
      }
    }
  }

  return Array.from(bySlug.values());
}

/**
 * Returns true if the product has purchasable stock (not explicitly SOLD OUT badge and not all variants out of stock).
 */
export function isProductAvailable(p: ProductCardData): boolean {
  const badgeUpper = String(p.badge ?? '').trim().toUpperCase();
  if (badgeUpper === 'SOLD OUT' || badgeUpper === 'OUT OF STOCK') return false;
  if (p.inStock === false) return false;
  if (typeof p.availableStock === 'number' && p.availableStock <= 0) return false;
  if (Array.isArray(p.variants) && p.variants.length > 0) {
    return p.variants.some(
      (v) => v.inStock !== false && (typeof v.availableStock !== 'number' || v.availableStock > 0),
    );
  }
  return true;
}

/**
 * Stably places in-stock products before sold-out products so out-of-stock pieces never appear at the top.
 */
export function sortInStockFirst<T extends ProductCardData>(items: T[]): T[] {
  if (!Array.isArray(items) || items.length <= 1) return items;
  const available: T[] = [];
  const soldOut: T[] = [];
  for (const item of items) {
    if (isProductAvailable(item)) {
      available.push(item);
    } else {
      soldOut.push(item);
    }
  }
  return soldOut.length === 0 ? items : [...available, ...soldOut];
}

/**
 * Returns discount percentage (1..99) when comparePaise is strictly above selling price, otherwise 0.
 */
export function getProductDiscountPercent(p: ProductCardData): number {
  const salePaise = Math.round((Number(p.priceNum) || 0) * 100);
  if (typeof p.comparePaise === 'number' && salePaise > 0 && p.comparePaise > salePaise) {
    const pct = Math.round(((p.comparePaise - salePaise) / p.comparePaise) * 100);
    return pct >= 1 && pct < 100 ? pct : 0;
  }
  return 0;
}

/**
 * Matches a product against a canonical storefront category filter slug.
 */
export function matchesProductCategory(p: ProductCardData, slug: string): boolean {
  if (!slug || slug === 'all') return true;
  const cat = resolveCanonicalCategorySlug(p.category || p.categoryId || '');
  const hay = `${p.category || ''} ${p.subCategory || ''} ${p.tag || ''} ${p.title || ''}`.toLowerCase();
  if (cat === slug) return true;
  if (slug === 'tailoring') return /tailor|suit|blazer|dinner|tuxedo|vest/.test(hay);
  if (slug === 'overcoats') return /overcoat|coat|trench|outerwear|jacket|parka/.test(hay);
  if (slug === 'shirts') return /shirt|poplin|linen|oxford|chambray/.test(hay);
  if (slug === 'trousers') return /trouser|pant|gurkha|cady|chino/.test(hay);
  if (slug === 'knitwear') return /knit|cashmere|merino|sweater|cardigan|turtleneck|polo|hoodie/.test(hay);
  if (slug === 'footwear') return /footwear|shoe|boot|loafer|oxford|derby|sneaker|flat/.test(hay);
  if (slug === 'accessories') return /accessor|scarf|stole|sunglass|watch|timepiece|bag|weekender|belt|wallet/.test(hay);
  return hay.includes(slug);
}

export interface TailoredRecommendationOptions {
  shown: ProductCardData[];
  catalog: ProductCardData[];
  category?: string;
  size?: string;
  tag?: string;
  minPrice?: number;
  maxPrice?: number;
  offersOnly?: boolean;
  seed?: number;
  limit?: number;
}

/**
 * Picks randomized yet preference-aligned in-stock products outside `shown`,
 * so once Best Sellers or filtered products are exhausted, shoppers continue
 * discovering remaining garments tailored to their active selection.
 */
export function pickTailoredRemainingProducts({
  shown,
  catalog,
  category,
  size,
  tag,
  minPrice,
  maxPrice,
  offersOnly,
  seed = 1,
  limit = 8,
}: TailoredRecommendationOptions): ProductCardData[] {
  if (!Array.isArray(catalog) || catalog.length === 0 || limit <= 0) return [];

  const shownIds = new Set<string>();
  const shownCats = new Set<string>();
  let priceSum = 0;
  let priceCount = 0;

  for (const item of shown) {
    if (item.id) shownIds.add(item.id);
    if (item.slug) shownIds.add(item.slug);
    const cat = resolveCanonicalCategorySlug(item.category || item.categoryId || '');
    if (cat) shownCats.add(cat);
    if (Number.isFinite(item.priceNum) && item.priceNum > 0) {
      priceSum += item.priceNum;
      priceCount++;
    }
  }
  const avgShownPrice = priceCount > 0 ? priceSum / priceCount : 0;

  const candidates = catalog.filter(
    (p) => !shownIds.has(p.id) && (!p.slug || !shownIds.has(p.slug)) && isProductAvailable(p),
  );
  if (candidates.length === 0) return [];

  // Seeded PRNG (Park-Miller) for repeatable-per-click random ordering within affinity buckets
  let state = Math.max(1, Math.floor(Math.abs(seed) * 9301 + 49297) % 2147483647);
  const rand = () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };

  const cleanCat = (category || '').trim().toLowerCase();
  const cleanSize = (size || '').trim();
  const cleanTag = (tag || '').trim().toLowerCase();

  const scored = candidates.map((p) => {
    let score = 0;
    const pCat = resolveCanonicalCategorySlug(p.category || p.categoryId || '');
    if (cleanCat && cleanCat !== 'all') {
      if (matchesProductCategory(p, cleanCat)) score += 3;
    } else if (pCat && shownCats.has(pCat)) {
      score += 2;
    }

    if (cleanSize && cleanSize !== 'all' && Array.isArray(p.sizes) && p.sizes.includes(cleanSize)) {
      score += 3;
    }

    if (cleanTag && cleanTag !== 'all' && (p.tag || '').toLowerCase() === cleanTag) {
      score += 2;
    }

    if (offersOnly && getProductDiscountPercent(p) > 0) {
      score += 2;
    }

    if (typeof minPrice === 'number' || typeof maxPrice === 'number') {
      const lo = minPrice ?? 0;
      const hi = maxPrice ?? Infinity;
      if (p.priceNum >= lo && p.priceNum <= hi) score += 2;
    } else if (avgShownPrice > 0 && Math.abs(p.priceNum - avgShownPrice) <= avgShownPrice * 0.35) {
      score += 1;
    }

    return { product: p, score, tieBreaker: rand() };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.tieBreaker - b.tieBreaker));
  return scored.slice(0, limit).map((s) => s.product);
}


