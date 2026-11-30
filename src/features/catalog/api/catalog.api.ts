/**
 * src/features/catalog/api/catalog.api.ts
 *
 * Catalog API operations connecting the storefront to the Cloudflare Worker D1 & KV store.
 */

import { apiFetch } from '../../../lib/api/client';
import type { ProductCardData, CategoryCardData } from '../types/product.types';
import { allProducts, getProductBySlug as getLocalProductBySlug } from '../data/products';
import { getCuratedCategoryProducts, getAllCuratedProducts, enrichCategoryProducts } from '../data/category-catalog';
import { mainCategories as localCategories } from '../../home/data/home-content';
import { sortInStockFirst, isProductAvailable } from '../utils/product.utils';

export interface CatalogListResponse {
  items: ProductCardData[];
  nextCursor?: string | null;
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
}

/**
 * Normalizes backend product data into full frontend ProductCardData structure
 */
export function normalizeProduct(
  p: ProductCardData & {
    section_group?: string;
    gallery?: Array<{ colorName: string; images: string[] }>;
    compositionCare?: string[];
    shippingReturns?: string[];
    crossSells?: { styleItWith?: ProductCardData['styleItWith']; related?: ProductCardData['relatedProducts'] };
  },
): ProductCardData {
  if (!p) return p;

  const galleryImages = (p.gallery ?? []).flatMap((g) => g.images ?? []).filter(Boolean);
  const topImages = Array.from(
    new Set(
      [
        ...(p.images ?? []),
        ...galleryImages,
        p.defaultImg,
        p.hoverImg,
      ].filter((u): u is string => Boolean(u && u.trim())),
    ),
  );

  const colors = (p.colors || []).map((c, idx) => {
    const matchingGallery = p.gallery?.find((g) => g.colorName.toLowerCase() === c.name.toLowerCase());
    const colorVars = (p.variants || []).filter((v) => v.colorName?.toLowerCase() === c.name.toLowerCase());
    const varPrices = colorVars
      .map((v) => v.priceNum ?? (typeof v.pricePaise === 'number' ? v.pricePaise / 100 : undefined))
      .filter((n): n is number => typeof n === 'number' && n > 0);
    const minColorPriceNum = c.priceNum ?? (varPrices.length > 0 ? Math.min(...varPrices) : p.priceNum);
    const resolvedImages =
      matchingGallery?.images?.length
        ? matchingGallery.images
        : c.images?.length
          ? c.images
          : idx === 0
            ? topImages
            : [c.img, c.hoverImg, topImages[idx % Math.max(1, topImages.length)], p.hoverImg, p.defaultImg].filter(
                (u): u is string => Boolean(u && u.trim()),
              );
    const primaryImg = c.img || resolvedImages[0] || p.defaultImg;
    const secondaryImg = c.hoverImg || resolvedImages[1] || (idx === 0 ? p.hoverImg : p.defaultImg) || primaryImg;
    return {
      ...c,
      img: primaryImg,
      hoverImg: secondaryImg,
      images: resolvedImages,
      swatchImg: c.swatchImg || primaryImg,
      priceNum: minColorPriceNum,
      price:
        c.price ||
        (minColorPriceNum
          ? `₹ ${minColorPriceNum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : p.price),
    };
  });

  return {
    ...p,
    videoUrl: p.videoUrl || (p as any).video_url || null,
    link: p.id ? `/products/${encodeURIComponent(p.id)}` : p.link,
    sectionGroup: p.sectionGroup || p.section_group,
    images: topImages,
    compositionAndCare: p.compositionAndCare?.length ? p.compositionAndCare : p.compositionCare,
    shippingAndReturns: p.shippingAndReturns?.length ? p.shippingAndReturns : p.shippingReturns,
    styleItWith: p.styleItWith?.length ? p.styleItWith : p.crossSells?.styleItWith,
    relatedProducts: p.relatedProducts?.length ? p.relatedProducts : p.crossSells?.related,
    colors: colors.length > 0 ? colors : [{ name: 'Default', hex: '#111111', images: topImages, swatchImg: p.defaultImg }],
  };
}

/**
 * Fetch products list from Cloudflare backend with fallback to static catalog only when offline
 */
export async function fetchProducts(params: {
  category?: string;
  section?: string;
  sort?: string;
  limit?: number;
  cursor?: string;
} = {}): Promise<ProductCardData[]> {
  const isAllCategory = params.category?.toLowerCase().trim() === 'all';
  const query = new URLSearchParams();
  if (params.category && !isAllCategory) query.set('category', params.category);
  if (params.section) query.set('section', params.section);
  if (params.sort) query.set('sort', params.sort);
  if (params.limit) {
    query.set('limit', params.limit.toString());
  } else if (isAllCategory) {
    query.set('limit', '48');
  }
  if (params.cursor) query.set('cursor', params.cursor);

  const endpoint = `/api/products${query.toString() ? `?${query.toString()}` : ''}`;
  const res = await apiFetch<CatalogListResponse>(endpoint, { skipAuthRefresh: true });

  // When backend responds authoritatively in the browser, honor live D1 catalog (including archives & newly created items)
  if (res.success && Array.isArray(res.data?.items)) {
    let allItems = [...res.data.items];
    if (isAllCategory && typeof res.data.totalPages === 'number' && res.data.totalPages > 1) {
      const maxPages = Math.min(res.data.totalPages, 20);
      const pagePromises: Array<Promise<ProductCardData[]>> = [];
      for (let page = 2; page <= maxPages; page++) {
        const pageQuery = new URLSearchParams(query);
        pageQuery.set('page', String(page));
        pagePromises.push(
          apiFetch<CatalogListResponse>(`/api/products?${pageQuery.toString()}`, { skipAuthRefresh: true })
            .then((r) => (r.success && Array.isArray(r.data?.items) ? r.data.items : []))
            .catch(() => []),
        );
      }
      const extraPages = await Promise.all(pagePromises);
      for (const pageItems of extraPages) {
        allItems = allItems.concat(pageItems);
      }
    }

    const normalized = allItems.map(normalizeProduct);
    if (params.category) {
      return enrichCategoryProducts(params.category, normalized);
    }
    return normalized;
  }

  // Graceful fallback to static seed catalog during offline build or network failure
  if (params.category) {
    const matched = isAllCategory
      ? allProducts
      : allProducts.filter((p) => p.category?.toLowerCase() === params.category?.toLowerCase());
    return enrichCategoryProducts(params.category, matched);
  }
  return allProducts;
}

/**
 * Fetch a single product by slug from Cloudflare backend with fallback
 */
export async function fetchProductBySlug(slug: string): Promise<ProductCardData | null> {
  const res = await apiFetch<ProductCardData>(`/api/products/${encodeURIComponent(slug)}`, { skipAuthRefresh: true });

  if (res.success && res.data) {
    return normalizeProduct(res.data);
  }

  const local =
    getLocalProductBySlug(slug) ||
    allProducts.find((p) => p.id === slug || (p.sku && p.sku.toLowerCase() === slug.toLowerCase()));
  if (local) {
    return normalizeProduct(local);
  }

  // Check curated category catalogs for matching garment by ID, SKU, or legacy slug
  for (const cat of ['knitwear', 'shirts', 'trousers', 'overcoats', 'tailoring', 'footwear', 'accessories']) {
    const list = getCuratedCategoryProducts(cat);
    const found = list.find(
      (p) => p.id === slug || p.slug === slug || (p.sku && p.sku.toLowerCase() === slug.toLowerCase()),
    );
    if (found) {
      return normalizeProduct(found);
    }
  }

  return null;
}

/**
 * Full-text + fuzzy search via Cloudflare Worker, with curated in-stock fallback suggestions on zero matches.
 */
export async function searchCatalogWithSuggestions(
  query: string,
  limit = 36,
): Promise<{ items: ProductCardData[]; suggestions: ProductCardData[] }> {
  const trimmed = query.trim();

  if (trimmed.length > 0) {
    const res = await apiFetch<{
      items?: ProductCardData[];
      suggestions?: ProductCardData[];
    }>(`/api/search?q=${encodeURIComponent(trimmed)}&limit=${Math.min(48, Math.max(12, limit))}`, {
      skipAuthRefresh: true,
    });

    if (res.success && res.data && Array.isArray(res.data.items)) {
      const normalizedItems = sortInStockFirst(res.data.items.map(normalizeProduct));
      const normalizedSuggestions = sortInStockFirst((res.data.suggestions ?? []).map(normalizeProduct)).filter(
        isProductAvailable,
      );
      if (normalizedItems.length > 0 || normalizedSuggestions.length > 0) {
        return { items: normalizedItems, suggestions: normalizedSuggestions };
      }
    }
  } else {
    const res = await apiFetch<{
      suggestions?: ProductCardData[];
    }>(`/api/search?q=&limit=${Math.min(24, limit)}`, { skipAuthRefresh: true });
    if (res.success && res.data && Array.isArray(res.data.suggestions) && res.data.suggestions.length > 0) {
      return {
        items: [],
        suggestions: sortInStockFirst(res.data.suggestions.map(normalizeProduct)).filter(isProductAvailable),
      };
    }
  }

  // Fallback to merged local + curated catalog when offline
  const poolMap = new Map<string, ProductCardData>();
  for (const p of [...allProducts, ...getAllCuratedProducts()]) {
    if (!poolMap.has(p.id)) poolMap.set(p.id, normalizeProduct(p));
  }
  const pool = sortInStockFirst(Array.from(poolMap.values()));

  if (!trimmed) {
    return { items: [], suggestions: pool.filter(isProductAvailable).slice(0, 12) };
  }

  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = pool.filter((p) => {
    const hay = [
      p.title,
      p.description,
      p.category,
      p.subCategory,
      p.tag,
      p.sku,
      ...(p.colors?.map((c) => c.name) || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });

  const suggestions = matched.length === 0 ? pool.filter(isProductAvailable).slice(0, 12) : [];
  return { items: sortInStockFirst(matched).slice(0, limit), suggestions };
}

/**
 * Full-text search using SQLite FTS5 via the Cloudflare Worker
 */
export async function searchCatalog(query: string): Promise<ProductCardData[]> {
  if (!query || query.trim().length === 0) return [];

  const res = await apiFetch<{ items: ProductCardData[]; total: number }>(
    `/api/search?q=${encodeURIComponent(query.trim())}`
  );

  if (res.success && res.data?.items) {
    return sortInStockFirst(res.data.items.map(normalizeProduct));
  }

  // Fallback to local substring search
  const q = query.toLowerCase();
  return sortInStockFirst(
    allProducts.filter(
      p => p.title.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)
    ),
  );
}

/**
 * Fetch categories from Cloudflare backend
 */
export async function fetchCategories(): Promise<CategoryCardData[]> {
  const res = await apiFetch<{ items: Array<Record<string, unknown>> }>('/api/categories');

  if (res.success && Array.isArray(res.data?.items) && res.data.items.length > 0) {
    return res.data.items.map((c) => ({
      id: String(c.id || c.slug || ''),
      title: String(c.title || c.name || ''),
      subtitle: String(c.subtitle || c.description || ''),
      tagline: String(c.tagline || c.eyebrow || 'SCOPRI ORA'),
      image: String(c.imageUrl || c.image_url || c.image || '/images/category-abiti.jpg'),
      link: String(c.link || `/categories/${c.slug || c.id}`),
      focalX: typeof c.focalX === 'number' ? c.focalX : typeof c.focal_x === 'number' ? c.focal_x : undefined,
      focalY: typeof c.focalY === 'number' ? c.focalY : typeof c.focal_y === 'number' ? c.focal_y : undefined,
    }));
  }

  return localCategories;
}

export interface CollectionSummary {
  id: string;
  slug: string;
  title: string;
  eyebrow?: string;
  description?: string;
  heroImage?: string;
  mobileImage?: string;
  focalX?: number;
  focalY?: number;
}

/**
 * Fetch curated seasonal collections from Cloudflare backend
 */
export async function fetchCollections(): Promise<CollectionSummary[]> {
  const res = await apiFetch<{ items?: CollectionSummary[] }>('/api/storefront/collections', { skipAuthRefresh: true });
  if (res.success && Array.isArray(res.data?.items)) {
    return res.data.items;
  }
  return [];
}

