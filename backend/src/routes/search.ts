import { Hono } from 'hono';
import type { Env } from '../types/bindings.js';
import { getRecommendedInStockProducts, searchProducts } from '../db/queries/products.js';
import { hydrateApiProductCards } from './products.js';

const search = new Hono<{ Bindings: Env }>();

// ─── GET /api/search?q=&limit= ───────────────────────────────────────────────

search.get('/', async (c) => {
  const q = c.req.query('q')?.trim() ?? '';
  const limit = Math.min(Math.max(1, Number(c.req.query('limit') ?? '24') || 24), 48);

  if (q.length === 0) {
    const recsRaw = await getRecommendedInStockProducts(c.env.DB, Math.min(limit, 12));
    const suggestions = await hydrateApiProductCards(c.env.DB, recsRaw);
    return c.json({ success: true, data: { items: [], suggestions, query: q } });
  }

  const rows = await searchProducts(c.env.DB, q, limit);
  const items = await hydrateApiProductCards(c.env.DB, rows);
  const suggestions =
    items.length === 0
      ? await hydrateApiProductCards(c.env.DB, await getRecommendedInStockProducts(c.env.DB, 12))
      : [];

  return c.json({ success: true, data: { items, suggestions, query: q } });
});

export default search;

