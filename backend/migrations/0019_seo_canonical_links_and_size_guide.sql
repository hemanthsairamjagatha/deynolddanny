-- =============================================================================
-- 0019_seo_canonical_links_and_size_guide.sql
-- Aligns live D1 CMS navigation and homepage sections with canonical English
-- category URLs (eliminating internal links to noindex alias routes) and adds
-- the dedicated /size-guide route to D1 footer_columns so client hydration
-- stays 1:1 with SSR Footer.astro.
-- =============================================================================

-- 1. Announcement bar: link to canonical /categories/tailoring instead of alias /categories/suits
UPDATE navigation_menus
SET
  draft_items_json = REPLACE(draft_items_json, '"/categories/suits"', '"/categories/tailoring"'),
  published_items_json = REPLACE(published_items_json, '"/categories/suits"', '"/categories/tailoring"'),
  updated_at = datetime('now')
WHERE menu_key = 'announcement_bar';

-- 2. Footer Customer Care column: add /size-guide after Track Your Order if not already present
UPDATE navigation_menus
SET
  draft_items_json = REPLACE(
    draft_items_json,
    '{"label":"TRACK YOUR ORDER","href":"/orders/track"}',
    '{"label":"TRACK YOUR ORDER","href":"/orders/track"},{"label":"SIZE & MEASUREMENTS GUIDE","href":"/size-guide"}'
  ),
  updated_at = datetime('now')
WHERE menu_key = 'footer_columns'
  AND draft_items_json NOT LIKE '%/size-guide%';

UPDATE navigation_menus
SET
  published_items_json = REPLACE(
    published_items_json,
    '{"label":"TRACK YOUR ORDER","href":"/orders/track"}',
    '{"label":"TRACK YOUR ORDER","href":"/orders/track"},{"label":"SIZE & MEASUREMENTS GUIDE","href":"/size-guide"}'
  ),
  updated_at = datetime('now')
WHERE menu_key = 'footer_columns'
  AND published_items_json NOT LIKE '%/size-guide%';

-- 3. Best Sellers carousel CTA & legacy tabs: point to canonical English category slugs
UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(
      REPLACE(draft_props_json, '"/categories/suits"', '"/categories/tailoring"'),
      '"/categories/sweaters"', '"/categories/knitwear"'
    ),
    '"/categories/jackets"', '"/categories/denim-sweatshirts"'
  ),
  published_props_json = REPLACE(
    REPLACE(
      REPLACE(published_props_json, '"/categories/suits"', '"/categories/tailoring"'),
      '"/categories/sweaters"', '"/categories/knitwear"'
    ),
    '"/categories/jackets"', '"/categories/denim-sweatshirts"'
  ),
  updated_at = datetime('now')
WHERE id = 'sec_home_best_sellers';

-- 4. Homepage Category Grid: replace alias slugs with canonical English category URLs
UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(
      REPLACE(draft_props_json, '"/categories/denim-jackets"', '"/categories/denim-sweatshirts"'),
      '"/categories/sweaters"', '"/categories/knitwear"'
    ),
    '"Collezione Felpe Uomo - DEYNOLD DANNY"', '"Cashmere & Merino Knitwear — DEYNOLD DANNY"'
  ),
  published_props_json = REPLACE(
    REPLACE(
      REPLACE(published_props_json, '"/categories/denim-jackets"', '"/categories/denim-sweatshirts"'),
      '"/categories/sweaters"', '"/categories/knitwear"'
    ),
    '"Collezione Felpe Uomo - DEYNOLD DANNY"', '"Cashmere & Merino Knitwear — DEYNOLD DANNY"'
  ),
  updated_at = datetime('now')
WHERE id = 'sec_home_categories';

-- 5. Style Layering Lookbook: replace alias /categories/coats and /categories/suits with canonical URLs
UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(draft_props_json, '"/categories/coats"', '"/categories/overcoats"'),
    '"/categories/suits"', '"/categories/tailoring"'
  ),
  published_props_json = REPLACE(
    REPLACE(published_props_json, '"/categories/coats"', '"/categories/overcoats"'),
    '"/categories/suits"', '"/categories/tailoring"'
  ),
  updated_at = datetime('now')
WHERE id = 'sec_home_style_layering';
