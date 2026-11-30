import type { D1Database } from '@cloudflare/workers-types';
import type { DbProduct, DbProductVariant, DbProductImage } from '../../types/models.js';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../config/constants.js';
import { nowIso } from '../client.js';

export interface ProductListOptions {
  section?: string;
  categoryId?: string | string[];
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'featured';
  page?: number;
  limit?: number;
  featured?: boolean;
}

export interface ProductListResult {
  products: DbProduct[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Sanitizes raw user search input into safe quoted FTS5 prefix tokens so special
 * characters (`-`, `*`, `"`, `()`, boolean keywords) never throw SQL syntax errors.
 */
const IN_STOCK_PRIORITY_SQL = `
  CASE
    WHEN UPPER(COALESCE(p.badge, '')) = 'SOLD OUT' THEN 1
    WHEN EXISTS (SELECT 1 FROM product_variants pv0 WHERE pv0.product_id = p.id AND pv0.is_active = 1)
      AND NOT EXISTS (
        SELECT 1 FROM product_variants pv
        WHERE pv.product_id = p.id AND pv.is_active = 1 AND (pv.stock - pv.reserved_stock) > 0
      ) THEN 1
    ELSE 0
  END ASC
`;

export function buildSafeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 1)
    .slice(0, 6);

  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t}"*`).join(' ');
}

export async function getProducts(
  db: D1Database,
  options: ProductListOptions = {},
): Promise<ProductListResult> {
  const {
    section,
    categoryId,
    sort = 'featured',
    page = 1,
    limit = DEFAULT_PAGE_SIZE,
    featured,
  } = options;

  const pageSize = Math.min(Math.max(1, limit), MAX_PAGE_SIZE);
  const safePage = Math.max(1, page);
  const offset = (safePage - 1) * pageSize;

  const conditions: string[] = ['p.is_active = 1'];
  const bindings: (string | number)[] = [];

  if (section) {
    conditions.push(`p.section_group = ?${bindings.length + 1}`);
    bindings.push(section);
  }
  if (categoryId) {
    if (Array.isArray(categoryId) && categoryId.length > 0) {
      const placeholders = categoryId.map((_, i) => `?${bindings.length + i + 1}`).join(', ');
      conditions.push(`p.category_id IN (${placeholders})`);
      bindings.push(...categoryId);
    } else if (typeof categoryId === 'string' && categoryId.trim()) {
      conditions.push(`p.category_id = ?${bindings.length + 1}`);
      bindings.push(categoryId.trim());
    }
  }
  if (featured === true) {
    conditions.push(`p.is_featured = 1`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderMap: Record<string, string> = {
    newest: 'p.created_at DESC',
    price_asc: 'p.price_paise ASC',
    price_desc: 'p.price_paise DESC',
    featured: 'p.sort_order ASC, p.is_featured DESC, p.created_at DESC',
  };
  const orderBy = orderMap[sort] ?? orderMap.featured;

  const countSql = `SELECT COUNT(*) as cnt FROM products p ${where}`;
  const dataSql = `
    SELECT p.* FROM products p
    ${where}
    ORDER BY ${IN_STOCK_PRIORITY_SQL}, ${orderBy}
    LIMIT ?${bindings.length + 1} OFFSET ?${bindings.length + 2}
  `;

  const [countResult, dataResult] = await db.batch([
    db.prepare(countSql).bind(...bindings),
    db.prepare(dataSql).bind(...bindings, pageSize, offset),
  ]);

  const total = (countResult.results?.[0] as { cnt: number })?.cnt ?? 0;
  const products = (dataResult.results ?? []) as DbProduct[];

  return {
    products,
    total,
    page: safePage,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function getProductBySlug(db: D1Database, identifier: string): Promise<DbProduct | null> {
  const key = identifier.trim();
  if (!key) return null;
  return db
    .prepare(
      `SELECT * FROM products
       WHERE is_active = 1
         AND (id = ?1 OR slug = ?1 OR LOWER(sku_prefix) = LOWER(?1))
       LIMIT 1`,
    )
    .bind(key)
    .first<DbProduct>();
}

export async function getProductById(db: D1Database, id: string): Promise<DbProduct | null> {
  return db
    .prepare(`SELECT * FROM products WHERE id = ?1 AND is_active = 1`)
    .bind(id)
    .first<DbProduct>();
}

export async function getProductVariants(
  db: D1Database,
  productId: string,
): Promise<DbProductVariant[]> {
  const result = await db
    .prepare(
      `SELECT * FROM product_variants
       WHERE product_id = ?1 AND is_active = 1
       ORDER BY sort_order ASC, size ASC`,
    )
    .bind(productId)
    .all<DbProductVariant>();
  return result.results ?? [];
}

export async function getVariantById(
  db: D1Database,
  variantId: string,
): Promise<DbProductVariant | null> {
  return db
    .prepare(`SELECT * FROM product_variants WHERE id = ?1 AND is_active = 1`)
    .bind(variantId)
    .first<DbProductVariant>();
}

export async function getProductImages(
  db: D1Database,
  productId: string,
): Promise<DbProductImage[]> {
  const result = await db
    .prepare(
      `SELECT * FROM product_images
       WHERE product_id = ?1
       ORDER BY sort_order ASC`,
    )
    .bind(productId)
    .all<DbProductImage>();
  return result.results ?? [];
}

export interface CrossSellProduct extends DbProduct {
  relation_type: 'style_it_with' | 'related';
}

export async function getProductCrossSells(
  db: D1Database,
  productId: string,
  relationType?: 'style_it_with' | 'related',
): Promise<CrossSellProduct[]> {
  let sql = `
    SELECT p.*, pcs.relation_type FROM products p
    INNER JOIN product_cross_sells pcs ON pcs.target_product_id = p.id
    WHERE pcs.product_id = ?1
      AND p.is_active = 1
  `;
  const bindings: string[] = [productId];

  if (relationType) {
    sql += ` AND pcs.relation_type = ?2`;
    bindings.push(relationType);
  }

  const result = await db.prepare(sql).bind(...bindings).all<CrossSellProduct>();
  return result.results ?? [];
}

export async function searchProducts(
  db: D1Database,
  query: string,
  limit = 24,
): Promise<DbProduct[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const safeLimit = Math.min(48, Math.max(1, Math.floor(limit)));
  const ftsQuery = buildSafeFtsQuery(trimmed);

  const collected: DbProduct[] = [];
  const seen = new Set<string>();
  const pushUnique = (rows: DbProduct[] | undefined) => {
    for (const r of rows ?? []) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        collected.push(r);
      }
      if (collected.length >= safeLimit) break;
    }
  };

  if (ftsQuery) {
    try {
      const ftsRes = await db
        .prepare(
          `SELECT p.* FROM products p
           INNER JOIN products_fts f ON f.rowid = p.rowid
           WHERE products_fts MATCH ?1
             AND p.is_active = 1
           ORDER BY ${IN_STOCK_PRIORITY_SQL}, rank
           LIMIT ?2`,
        )
        .bind(ftsQuery, safeLimit)
        .all<DbProduct>();
      pushUnique(ftsRes.results);
    } catch {
      // Fall through to forgiving multi-field LIKE search
    }
  }

  // Broad multi-token substring / colour / category / SKU search so partial words never return empty unnecessarily
  if (collected.length < safeLimit) {
    const tokens = trimmed
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[%_]/g, '').trim())
      .filter((t) => t.length >= 1)
      .slice(0, 4);

    if (tokens.length > 0) {
      const bindings: (string | number)[] = [];
      const tokenClauses = tokens.map((tok) => {
        const pat = `%${tok}%`;
        const idx = bindings.length + 1;
        bindings.push(pat);
        return `(
          LOWER(p.title) LIKE ?${idx}
          OR LOWER(COALESCE(p.material, '')) LIKE ?${idx}
          OR LOWER(COALESCE(p.description, '')) LIKE ?${idx}
          OR LOWER(COALESCE(p.tag, '')) LIKE ?${idx}
          OR LOWER(COALESCE(p.sku_prefix, '')) LIKE ?${idx}
          OR LOWER(COALESCE(p.gender, '')) LIKE ?${idx}
          OR LOWER(COALESCE(c.title, '')) LIKE ?${idx}
          OR LOWER(COALESCE(c.slug, '')) LIKE ?${idx}
          OR EXISTS (
            SELECT 1 FROM product_variants pv2
            WHERE pv2.product_id = p.id
              AND pv2.is_active = 1
              AND LOWER(COALESCE(pv2.color_name, '')) LIKE ?${idx}
          )
        )`;
      });
      bindings.push(safeLimit);

      const likeRes = await db
        .prepare(
          `SELECT p.* FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.is_active = 1
             AND ${tokenClauses.join(' AND ')}
           ORDER BY ${IN_STOCK_PRIORITY_SQL}, p.is_featured DESC, p.sort_order ASC, p.created_at DESC
           LIMIT ?${bindings.length}`,
        )
        .bind(...bindings)
        .all<DbProduct>();
      pushUnique(likeRes.results);
    }
  }

  return collected.slice(0, safeLimit);
}

export async function getRecommendedInStockProducts(
  db: D1Database,
  limit = 12,
): Promise<DbProduct[]> {
  const safeLimit = Math.min(24, Math.max(1, Math.floor(limit)));
  const res = await db
    .prepare(
      `SELECT p.* FROM products p
       WHERE p.is_active = 1
         AND UPPER(COALESCE(p.badge, '')) != 'SOLD OUT'
         AND (
           NOT EXISTS (SELECT 1 FROM product_variants pv0 WHERE pv0.product_id = p.id AND pv0.is_active = 1)
           OR EXISTS (
             SELECT 1 FROM product_variants pv
             WHERE pv.product_id = p.id AND pv.is_active = 1 AND (pv.stock - pv.reserved_stock) > 0
           )
         )
       ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC
       LIMIT ?1`,
    )
    .bind(safeLimit)
    .all<DbProduct>();
  return res.results ?? [];
}

export async function getAllProductsAdmin(db: D1Database): Promise<DbProduct[]> {
  const result = await db
    .prepare(`SELECT * FROM products ORDER BY sort_order ASC, created_at DESC`)
    .all<DbProduct>();
  return result.results ?? [];
}

export async function upsertProduct(
  db: D1Database,
  p: Partial<DbProduct> & { id: string },
): Promise<void> {
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO products (
         id, slug, sku_prefix, title, description, material, care_guide, gender, tag,
         size_and_fit_json, composition_care_json, shipping_returns_json,
         price_paise, compare_paise, badge, section_group, category_id,
         default_img, hover_img, is_active, is_featured, sort_order,
         created_at, updated_at
       ) VALUES (
         ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?23
       )
       ON CONFLICT(id) DO UPDATE SET
         slug=excluded.slug, title=excluded.title, description=excluded.description,
         material=excluded.material, care_guide=excluded.care_guide,
         gender=excluded.gender, tag=excluded.tag,
         size_and_fit_json=excluded.size_and_fit_json,
         composition_care_json=excluded.composition_care_json,
         shipping_returns_json=excluded.shipping_returns_json,
         price_paise=excluded.price_paise, compare_paise=excluded.compare_paise,
         badge=excluded.badge, section_group=excluded.section_group, category_id=excluded.category_id,
         default_img=excluded.default_img, hover_img=excluded.hover_img,
         is_active=excluded.is_active, is_featured=excluded.is_featured,
         sort_order=excluded.sort_order,
         updated_at=?23`,
    )
    .bind(
      p.id, p.slug, p.sku_prefix, p.title, p.description ?? null, p.material ?? null,
      p.care_guide ?? null, p.gender ?? null, p.tag ?? null,
      p.size_and_fit_json ?? null, p.composition_care_json ?? null, p.shipping_returns_json ?? null,
      p.price_paise, p.compare_paise ?? null, p.badge ?? null, p.section_group, p.category_id ?? null,
      p.default_img, p.hover_img, p.is_active ?? 1, p.is_featured ?? 0, p.sort_order ?? 0,
      now,
    )
    .run();
}
