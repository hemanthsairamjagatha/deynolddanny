-- =============================================================================
-- DEYNOLD DANNY — Migration 0023
-- International Luxury IA: Collections (Big 6-Card Editorial Grid + Merchandising)
-- vs Categories (Pure Garment Taxonomy) + Clean Product ID links.
-- Safe to re-run: uses INSERT OR IGNORE and targeted UPDATEs.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- 1. Seed 6 Iconic Curated Editorial Collections for the Homepage Big 3x2 Grid & /collections
INSERT OR IGNORE INTO collections
  (id, slug, title, eyebrow, description, hero_image, mobile_image, focal_x, focal_y, sort_order, is_active, seo_json)
VALUES
  (
    'col_shirting',
    'sartorial-shirting',
    'Sartorial Shirting & Denim',
    'Giza Cotton & Selvedge',
    'Crisp extra-long-staple Giza cotton poplin, Normandy washed linen, and Japanese indigo selvedge denim tailored with mother-of-pearl hardware.',
    '/images/category-shirts.jpg',
    '/images/category-shirts.jpg',
    50, 28, 3, 1,
    '{"title":"Sartorial Shirting & Denim Collection | DEYNOLD DANNY","description":"Explore Giza cotton poplin shirts and Japanese selvedge denim."}'
  ),
  (
    'col_evening',
    'evening-DEYNOLD DANNY',
    'Evening & Formal DEYNOLD DANNY',
    'Black-Tie & Ceremonial',
    'Peak-lapel dinner jackets with silk grosgrain facings, fluid satin silhouettes, high-rise barathea wool trousers, and Swiss automatic horology.',
    '/images/mastery-5-model.jpg',
    '/images/mastery-5-model.jpg',
    50, 22, 4, 1,
    '{"title":"Evening & Formal DEYNOLD DANNY Collection | DEYNOLD DANNY","description":"Discover formal evening tailoring and ceremonial menswear."}'
  ),
  (
    'col_leisure',
    'modern-leisure',
    'Modern Leisure & Polos',
    'Elevated Off-Duty',
    'Mercerized Giza knit polos, double-faced merino cashmere hoodies, and relaxed selvedge overshirts crafted for understated everyday refinement.',
    '/images/category-polo-t-shirts.jpg',
    '/images/category-polo-t-shirts.jpg',
    50, 28, 5, 1,
    '{"title":"Modern Leisure & Polos Collection | DEYNOLD DANNY","description":"Shop fine-gauge knit polos, merino hoodies, and elevated leisurewear."}'
  );

-- Align sort_order so all 6 flagship collections appear in curated gallery order (1..6)
UPDATE collections SET sort_order = 1, is_active = 1 WHERE id = 'col_aw26';
UPDATE collections SET sort_order = 2, is_active = 1 WHERE id = 'col_cashmere';
UPDATE collections SET sort_order = 3, is_active = 1 WHERE id = 'col_shirting';
UPDATE collections SET sort_order = 4, is_active = 1 WHERE id = 'col_evening';
UPDATE collections SET sort_order = 5, is_active = 1 WHERE id = 'col_leisure';
UPDATE collections SET sort_order = 6, is_active = 1 WHERE id = 'col_DEYNOLD DANNY';

-- 2. Populate collection_products for the 3 new curated collections (1..6 all populated)
INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES
  -- Sartorial Shirting & Denim
  ('col_shirting', 'mastery-3', 1),
  ('col_shirting', 'catfill-denim-shirt', 2),
  ('col_shirting', 'catfill-denim-sweat', 3),
  ('col_shirting', 'style-3', 4),
  ('col_shirting', 'cady-trousers', 5),
  ('col_shirting', 'catfill-polo-knit', 6),

  -- Evening & Formal DEYNOLD DANNY
  ('col_evening', 'mastery-5', 1),
  ('col_evening', 'mastery-1', 2),
  ('col_evening', 'catfill-suit-obsidian', 3),
  ('col_evening', 'news-1', 4),
  ('col_evening', 'news-5', 5),
  ('col_evening', 'news-3', 6),

  -- Modern Leisure & Polos
  ('col_leisure', 'catfill-polo-knit', 1),
  ('col_leisure', 'catfill-hoodie-merino', 2),
  ('col_leisure', 'catfill-denim-sweat', 3),
  ('col_leisure', 'catfill-sweater-rib', 4),
  ('col_leisure', 'mastery-4', 5),
  ('col_leisure', 'style-4', 6);

-- 3. Point Best Sellers & New Arrivals Homepage CTAs to clean international Collection routes
UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(draft_props_json, '"ctaUrl":"/categories/all?section=best-sellers"', '"ctaUrl":"/collections/best-sellers"'),
    '"ctaUrl":"/categories"',
    '"ctaUrl":"/collections/best-sellers"'
  ),
  published_props_json = REPLACE(
    REPLACE(published_props_json, '"ctaUrl":"/categories/all?section=best-sellers"', '"ctaUrl":"/collections/best-sellers"'),
    '"ctaUrl":"/categories"',
    '"ctaUrl":"/collections/best-sellers"'
  ),
  updated_at = datetime('now')
WHERE section_key = 'mastery';

UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(
      REPLACE(draft_props_json, '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"', '"ctaUrl":"/collections/new-arrivals"'),
      '"ctaUrl":"/categories"',
      '"ctaUrl":"/collections/new-arrivals"'
    ),
    '"title":"NEW ARRIVALs"',
    '"title":"NEW ARRIVALS"'
  ),
  published_props_json = REPLACE(
    REPLACE(
      REPLACE(published_props_json, '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"', '"ctaUrl":"/collections/new-arrivals"'),
      '"ctaUrl":"/categories"',
      '"ctaUrl":"/collections/new-arrivals"'
    ),
    '"title":"NEW ARRIVALs"',
    '"title":"NEW ARRIVALS"'
  ),
  updated_at = datetime('now')
WHERE section_key = 'new-collection';

-- 4. Align Style Layering looks to curated Collections & clean Product ID links
UPDATE cms_sections
SET
  draft_props_json = '{"title":"STYLE LAYERING","ctaLabel":"SHOP ALL","ctaUrl":"/collections","tabs":[{"key":"DEYNOLD DANNY-deynold","label":"DEYNOLD DANNY DEYNOLD","subtitle":"Full-Canvas Virgin Wool Tailoring & Fine Knitwear","ctaLabel":"Shop Collection","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/mastery-1-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Tailored Virgin Wool Suit","subtitle":"100% Virgin Wool • Charcoal","image":"/images/mastery-1-product.jpg","href":"/products/mastery-1","price":"₹ 1,800.00"},{"title":"Sartorial Poplin Dress Shirt","subtitle":"Egyptian Cotton • Ivory","image":"/images/mastery-3-product.jpg","href":"/products/mastery-3","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Full-Grain Calfskin • Espresso","image":"/images/style-1-product.jpg","href":"/products/style-1","price":"₹ 1,170.00"}]},{"key":"quiet-cashmere","label":"QUIET CASHMERE","subtitle":"Double-Faced Overcoats & Inner-Fleece Knitwear","ctaLabel":"Shop Collection","ctaUrl":"/collections/quiet-luxury-cashmere","backdropImage":"/images/mastery-2-model.jpg","focalX":50,"focalY":22,"pieces":[{"title":"Virgin Wool Overcoat & Scarf","subtitle":"Virgin Wool & Cashmere","image":"/images/mastery-2-product.jpg","href":"/products/mastery-2","price":"₹ 1,500.00"},{"title":"Merino Ribbed Turtleneck","subtitle":"Superfine Merino • Stone","image":"/images/mastery-4-product.jpg","href":"/products/mastery-4","price":"₹ 1,440.00"},{"title":"Cashmere Ribbed Beanie","subtitle":"Pure Inner Fleece • Navy","image":"/images/style-4-product.jpg","href":"/products/style-4","price":"₹ 540.00"}]},{"key":"architectural-coats","label":"ARCHITECTURAL COATS","subtitle":"Structured Car Coats & High-Rise Pleated Trousers","ctaLabel":"Shop Collection","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/style-2-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Stand-Collar Tailored Car Coat","subtitle":"Heavyweight Virgin Wool","image":"/images/style-2-product.jpg","href":"/products/style-2","price":"₹ 1,330.00"},{"title":"Pleated High-Rise Trousers","subtitle":"Architectural Drape • Slate","image":"/images/news-3-product.jpg","href":"/products/news-3","price":"₹ 1,260.00"},{"title":"Hand-Stitched Suede Loafer","subtitle":"Water-Repellent Suede","image":"/images/news-2-product.jpg","href":"/products/news-2","price":"₹ 1,440.00"}]},{"key":"sartorial-shirting","label":"SARTORIAL SHIRTING","subtitle":"Crisp Poplin, Selvedge Denim & Fluid Trousers","ctaLabel":"Shop Collection","ctaUrl":"/collections/sartorial-shirting","backdropImage":"/images/mastery-3-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Poplin & Twill Dress Shirts","subtitle":"Mother-of-Pearl Buttons","image":"/images/mastery-3-product.jpg","href":"/products/mastery-3","price":"₹ 1,980.00"},{"title":"Cady Crêpe Tailored Vest","subtitle":"Sculpted Waistcoat","image":"/images/style-3-product.jpg","href":"/products/style-3","price":"₹ 900.00"},{"title":"CADY-TROUSERS","subtitle":"Double-Pleated Silhouette","image":"/images/cady-trousers-product.jpg","href":"/products/cady-trousers","price":"₹ 1,500.00"}]},{"key":"evening-tailoring","label":"EVENING DEYNOLD DANNY","subtitle":"Peak-Lapel Dinner Jackets & Horological Accents","ctaLabel":"Shop Collection","ctaUrl":"/collections/evening-DEYNOLD DANNY","backdropImage":"/images/mastery-5-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Peak Lapel Dinner Jacket","subtitle":"Silk Grosgrain Facings","image":"/images/mastery-5-product.jpg","href":"/products/mastery-5","price":"₹ 1,600.00"},{"title":"Automatic Chronograph","subtitle":"Swiss Calibre • Leather Strap","image":"/images/news-5-product.jpg","href":"/products/news-5","price":"₹ 1,990.00"},{"title":"High-Rise Wool Trousers","subtitle":"Formal Barathea Wool","image":"/images/news-3-product.jpg","href":"/products/news-3","price":"₹ 1,260.00"}]},{"key":"artisanal-leather","label":"ARTISANAL LEATHER","subtitle":"Hand-Burnished Footwear & Full-Grain Travel Goods","ctaLabel":"Shop Collection","ctaUrl":"/collections/archival-accessories","backdropImage":"/images/style-1-model.jpg","focalX":50,"focalY":25,"pieces":[{"title":"Grain Leather Structured Tote","subtitle":"Vegetable-Tanned Calfskin","image":"/images/style-5-product.jpg","href":"/products/style-5","price":"₹ 1,890.00"},{"title":"Lambskin Crossbody Bag","subtitle":"Supple Nappa • Palladium","image":"/images/news-4-product.jpg","href":"/products/news-4","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Blake-Stitched Sole","image":"/images/style-1-product.jpg","href":"/products/style-1","price":"₹ 1,170.00"}]}]}',
  published_props_json = '{"title":"STYLE LAYERING","ctaLabel":"SHOP ALL","ctaUrl":"/collections","tabs":[{"key":"DEYNOLD DANNY-deynold","label":"DEYNOLD DANNY DEYNOLD","subtitle":"Full-Canvas Virgin Wool Tailoring & Fine Knitwear","ctaLabel":"Shop Collection","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/mastery-1-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Tailored Virgin Wool Suit","subtitle":"100% Virgin Wool • Charcoal","image":"/images/mastery-1-product.jpg","href":"/products/mastery-1","price":"₹ 1,800.00"},{"title":"Sartorial Poplin Dress Shirt","subtitle":"Egyptian Cotton • Ivory","image":"/images/mastery-3-product.jpg","href":"/products/mastery-3","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Full-Grain Calfskin • Espresso","image":"/images/style-1-product.jpg","href":"/products/style-1","price":"₹ 1,170.00"}]},{"key":"quiet-cashmere","label":"QUIET CASHMERE","subtitle":"Double-Faced Overcoats & Inner-Fleece Knitwear","ctaLabel":"Shop Collection","ctaUrl":"/collections/quiet-luxury-cashmere","backdropImage":"/images/mastery-2-model.jpg","focalX":50,"focalY":22,"pieces":[{"title":"Virgin Wool Overcoat & Scarf","subtitle":"Virgin Wool & Cashmere","image":"/images/mastery-2-product.jpg","href":"/products/mastery-2","price":"₹ 1,500.00"},{"title":"Merino Ribbed Turtleneck","subtitle":"Superfine Merino • Stone","image":"/images/mastery-4-product.jpg","href":"/products/mastery-4","price":"₹ 1,440.00"},{"title":"Cashmere Ribbed Beanie","subtitle":"Pure Inner Fleece • Navy","image":"/images/style-4-product.jpg","href":"/products/style-4","price":"₹ 540.00"}]},{"key":"architectural-coats","label":"ARCHITECTURAL COATS","subtitle":"Structured Car Coats & High-Rise Pleated Trousers","ctaLabel":"Shop Collection","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/style-2-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Stand-Collar Tailored Car Coat","subtitle":"Heavyweight Virgin Wool","image":"/images/style-2-product.jpg","href":"/products/style-2","price":"₹ 1,330.00"},{"title":"Pleated High-Rise Trousers","subtitle":"Architectural Drape • Slate","image":"/images/news-3-product.jpg","href":"/products/news-3","price":"₹ 1,260.00"},{"title":"Hand-Stitched Suede Loafer","subtitle":"Water-Repellent Suede","image":"/images/news-2-product.jpg","href":"/products/news-2","price":"₹ 1,440.00"}]},{"key":"sartorial-shirting","label":"SARTORIAL SHIRTING","subtitle":"Crisp Poplin, Selvedge Denim & Fluid Trousers","ctaLabel":"Shop Collection","ctaUrl":"/collections/sartorial-shirting","backdropImage":"/images/mastery-3-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Poplin & Twill Dress Shirts","subtitle":"Mother-of-Pearl Buttons","image":"/images/mastery-3-product.jpg","href":"/products/mastery-3","price":"₹ 1,980.00"},{"title":"Cady Crêpe Tailored Vest","subtitle":"Sculpted Waistcoat","image":"/images/style-3-product.jpg","href":"/products/style-3","price":"₹ 900.00"},{"title":"CADY-TROUSERS","subtitle":"Double-Pleated Silhouette","image":"/images/cady-trousers-product.jpg","href":"/products/cady-trousers","price":"₹ 1,500.00"}]},{"key":"evening-tailoring","label":"EVENING DEYNOLD DANNY","subtitle":"Peak-Lapel Dinner Jackets & Horological Accents","ctaLabel":"Shop Collection","ctaUrl":"/collections/evening-DEYNOLD DANNY","backdropImage":"/images/mastery-5-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Peak Lapel Dinner Jacket","subtitle":"Silk Grosgrain Facings","image":"/images/mastery-5-product.jpg","href":"/products/mastery-5","price":"₹ 1,600.00"},{"title":"Automatic Chronograph","subtitle":"Swiss Calibre • Leather Strap","image":"/images/news-5-product.jpg","href":"/products/news-5","price":"₹ 1,990.00"},{"title":"High-Rise Wool Trousers","subtitle":"Formal Barathea Wool","image":"/images/news-3-product.jpg","href":"/products/news-3","price":"₹ 1,260.00"}]},{"key":"artisanal-leather","label":"ARTISANAL LEATHER","subtitle":"Hand-Burnished Footwear & Full-Grain Travel Goods","ctaLabel":"Shop Collection","ctaUrl":"/collections/archival-accessories","backdropImage":"/images/style-1-model.jpg","focalX":50,"focalY":25,"pieces":[{"title":"Grain Leather Structured Tote","subtitle":"Vegetable-Tanned Calfskin","image":"/images/style-5-product.jpg","href":"/products/style-5","price":"₹ 1,890.00"},{"title":"Lambskin Crossbody Bag","subtitle":"Supple Nappa • Palladium","image":"/images/news-4-product.jpg","href":"/products/news-4","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Blake-Stitched Sole","image":"/images/style-1-product.jpg","href":"/products/style-1","price":"₹ 1,170.00"}]}]}',
  status = 'published',
  is_draft_visible = 1,
  is_published_visible = 1,
  updated_at = datetime('now')
WHERE section_key = 'style-layering';
