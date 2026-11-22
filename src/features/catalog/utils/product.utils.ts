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


