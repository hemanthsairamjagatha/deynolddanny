import type { APIRoute } from 'astro';
import { fetchProducts, fetchCollections } from '../features/catalog/api/catalog.api';
import { getAllCuratedProducts } from '../features/catalog/data/category-catalog';
import { getProductSlug } from '../features/catalog/utils/product.utils';
import { CANONICAL_CATEGORIES } from './categories/[slug].astro';
import { SEEDED_COLLECTIONS } from './collections/[slug].astro';

const STATIC_PUBLIC_PATHS = [
  '/',
  '/about',
  '/categories',
  '/collections',
  '/size-guide',
  '/contact',
  '/legal/privacy-policy',
  '/legal/shipping-returns',
  '/legal/terms',
  '/legal/cookie-policy'
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async ({ site }) => {
  const siteBase = (site?.href || 'https://www.deynolddanny.co.in').replace(/\/$/, '');
  const [liveProducts, liveCollections] = await Promise.all([
    fetchProducts(),
    fetchCollections(),
  ]);
  const curatedProducts = getAllCuratedProducts();

  const seen = new Set<string>();
  const urls: Array<{ loc: string; changefreq: string; priority: string }> = [];

  const addUrl = (path: string, changefreq: string, priority: string) => {
    const cleanPath = path === '/' ? '/' : path.replace(/\/+$/, '');
    const absolute = `${siteBase}${cleanPath.startsWith('/') ? '' : '/'}${cleanPath}`;
    if (seen.has(absolute)) return;
    seen.add(absolute);
    urls.push({ loc: absolute, changefreq, priority });
  };

  for (const path of STATIC_PUBLIC_PATHS) {
    addUrl(
      path,
      path === '/' ? 'daily' : path === '/categories' || path === '/collections' ? 'weekly' : 'monthly',
      path === '/' ? '1.0' : path === '/categories' || path === '/collections' || path === '/size-guide' ? '0.8' : '0.6',
    );
  }

  for (const cat of CANONICAL_CATEGORIES) {
    addUrl(`/categories/${encodeURIComponent(cat.slug)}`, 'weekly', '0.8');
  }

  for (const col of [...SEEDED_COLLECTIONS, ...liveCollections]) {
    if (col?.slug && col.slug !== 'live') {
      addUrl(`/collections/${encodeURIComponent(col.slug)}`, 'weekly', '0.8');
    }
  }

  for (const product of [...liveProducts, ...curatedProducts]) {
    const slug = getProductSlug(product);
    if (slug && slug !== 'live') {
      addUrl(`/products/${encodeURIComponent(slug)}`, 'weekly', '0.9');
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8'
    }
  });
};
