-- =============================================================================
-- DEYNOLD DANNY — Migration 0022
-- 1. Fix homepage section CTA destinations (Best Sellers, New Arrivals, Style Layering)
--    so SHOP ALL opens the exact product grid / curated collections instead of /categories.
-- 2. Fix "NEW ARRIVALs" title typo -> "NEW ARRIVALS" & align Style Layering prices with D1.
-- 3. Populate collection_products for all 3 seeded collections so /collections/:slug
--    renders live D1 products immediately.
-- 4. Seed flagship sub-₹2,000 D1 products + variants for empty homepage categories
--    (denim-jackets, polo-t-shirts, hoodies, denim-shirts, suits, sweaters).
-- Safe to re-run: uses INSERT OR IGNORE and targeted UPDATEs.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- 1. Fix homepage carousel CTA destinations & clean title casing
UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(draft_props_json, '"ctaUrl":"/categories"', '"ctaUrl":"/categories/all?section=best-sellers"'),
    '"ctaUrl": "/categories"',
    '"ctaUrl":"/categories/all?section=best-sellers"'
  ),
  published_props_json = REPLACE(
    REPLACE(published_props_json, '"ctaUrl":"/categories"', '"ctaUrl":"/categories/all?section=best-sellers"'),
    '"ctaUrl": "/categories"',
    '"ctaUrl":"/categories/all?section=best-sellers"'
  ),
  updated_at = datetime('now')
WHERE section_key = 'mastery';

UPDATE cms_sections
SET
  draft_props_json = REPLACE(
    REPLACE(
      REPLACE(draft_props_json, '"ctaUrl":"/categories"', '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"'),
      '"ctaUrl": "/categories"',
      '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"'
    ),
    '"title":"NEW ARRIVALs"',
    '"title":"NEW ARRIVALS"'
  ),
  published_props_json = REPLACE(
    REPLACE(
      REPLACE(published_props_json, '"ctaUrl":"/categories"', '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"'),
      '"ctaUrl": "/categories"',
      '"ctaUrl":"/categories/all?section=new-arrivals&sort=newest"'
    ),
    '"title":"NEW ARRIVALs"',
    '"title":"NEW ARRIVALS"'
  ),
  updated_at = datetime('now')
WHERE section_key = 'new-collection';

-- 2. Update Style Layering top CTA -> /collections + align piece display prices with live sub-₹2,000 D1 catalog
UPDATE cms_sections
SET
  draft_props_json = '{"title":"STYLE LAYERING","ctaLabel":"SHOP ALL","ctaUrl":"/collections","tabs":[{"key":"DEYNOLD DANNY-deynold","label":"DEYNOLD DANNY DEYNOLD","subtitle":"Full-Canvas Virgin Wool Tailoring & Fine Knitwear","ctaLabel":"Shop Look","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/mastery-1-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Tailored Virgin Wool Suit","subtitle":"100% Virgin Wool • Charcoal","image":"/images/mastery-1-product.jpg","href":"/products/tailored-virgin-wool-suit","price":"₹ 1,800.00"},{"title":"Sartorial Poplin Dress Shirt","subtitle":"Egyptian Cotton • Ivory","image":"/images/mastery-3-product.jpg","href":"/products/sartorial-poplin-and-twill-dress-shirts-trio","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Full-Grain Calfskin • Espresso","image":"/images/style-1-product.jpg","href":"/products/nappa-leather-chelsea-flat","price":"₹ 1,170.00"}]},{"key":"quiet-cashmere","label":"QUIET CASHMERE","subtitle":"Double-Faced Overcoats & Inner-Fleece Knitwear","ctaLabel":"Shop Look","ctaUrl":"/collections/quiet-luxury-cashmere","backdropImage":"/images/mastery-2-model.jpg","focalX":50,"focalY":22,"pieces":[{"title":"Virgin Wool Overcoat & Scarf","subtitle":"Virgin Wool & Cashmere","image":"/images/mastery-2-product.jpg","href":"/products/tailored-virgin-wool-overcoat-with-cashmere-scarf","price":"₹ 1,500.00"},{"title":"Merino Ribbed Turtleneck","subtitle":"Superfine Merino • Stone","image":"/images/mastery-4-product.jpg","href":"/products/merino-wool-ribbed-turtleneck","price":"₹ 1,440.00"},{"title":"Cashmere Ribbed Beanie","subtitle":"Pure Inner Fleece • Navy","image":"/images/style-4-product.jpg","href":"/products/cashmere-blend-ribbed-beanie","price":"₹ 540.00"}]},{"key":"architectural-coats","label":"ARCHITECTURAL COATS","subtitle":"Structured Car Coats & High-Rise Pleated Trousers","ctaLabel":"Shop Look","ctaUrl":"/categories/overcoats","backdropImage":"/images/style-2-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Stand-Collar Tailored Car Coat","subtitle":"Heavyweight Virgin Wool","image":"/images/style-2-product.jpg","href":"/products/stand-collar-virgin-wool-tailored-car-coat","price":"₹ 1,330.00"},{"title":"Pleated High-Rise Trousers","subtitle":"Architectural Drape • Slate","image":"/images/news-3-product.jpg","href":"/products/pleated-high-rise-wool-trousers","price":"₹ 1,260.00"},{"title":"Hand-Stitched Suede Loafer","subtitle":"Water-Repellent Suede","image":"/images/news-2-product.jpg","href":"/products/hand-stitched-suede-loafer","price":"₹ 1,440.00"}]},{"key":"sartorial-shirting","label":"SARTORIAL SHIRTING","subtitle":"Crisp Poplin, Tailored Vests & Fluid Trousers","ctaLabel":"Shop Look","ctaUrl":"/categories/shirts","backdropImage":"/images/mastery-3-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Poplin & Twill Dress Shirts","subtitle":"Mother-of-Pearl Buttons","image":"/images/mastery-3-product.jpg","href":"/products/sartorial-poplin-and-twill-dress-shirts-trio","price":"₹ 1,980.00"},{"title":"Cady Crêpe Tailored Vest","subtitle":"Sculpted Waistcoat","image":"/images/style-3-product.jpg","href":"/products/cady-crepe-tailored-vest","price":"₹ 900.00"},{"title":"CADY-TROUSERS","subtitle":"Double-Pleated Silhouette","image":"/images/cady-trousers-product.jpg","href":"/products/cady-trousers","price":"₹ 1,500.00"}]},{"key":"evening-tailoring","label":"EVENING TAILORING","subtitle":"Peak-Lapel Dinner Jackets & Horological Accents","ctaLabel":"Shop Look","ctaUrl":"/categories/tailoring","backdropImage":"/images/mastery-5-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Peak Lapel Dinner Jacket","subtitle":"Silk Grosgrain Facings","image":"/images/mastery-5-product.jpg","href":"/products/full-canvas-peak-lapel-dinner-jacket","price":"₹ 1,600.00"},{"title":"Automatic Chronograph","subtitle":"Swiss Calibre • Leather Strap","image":"/images/news-5-product.jpg","href":"/products/automatic-chronograph-timepiece-with-alligator-strap","price":"₹ 1,990.00"},{"title":"High-Rise Wool Trousers","subtitle":"Formal Barathea Wool","image":"/images/news-3-product.jpg","href":"/products/pleated-high-rise-wool-trousers","price":"₹ 1,260.00"}]},{"key":"artisanal-leather","label":"ARTISANAL LEATHER","subtitle":"Hand-Burnished Footwear & Full-Grain Travel Goods","ctaLabel":"Shop Look","ctaUrl":"/collections/archival-accessories","backdropImage":"/images/style-1-model.jpg","focalX":50,"focalY":25,"pieces":[{"title":"Grain Leather Structured Tote","subtitle":"Vegetable-Tanned Calfskin","image":"/images/style-5-product.jpg","href":"/products/grain-leather-structured-tote","price":"₹ 1,890.00"},{"title":"Lambskin Crossbody Bag","subtitle":"Supple Nappa • Palladium","image":"/images/news-4-product.jpg","href":"/products/lambskin-crossbody-mini-bag","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Blake-Stitched Sole","image":"/images/style-1-product.jpg","href":"/products/nappa-leather-chelsea-flat","price":"₹ 1,170.00"}]}]}',
  published_props_json = '{"title":"STYLE LAYERING","ctaLabel":"SHOP ALL","ctaUrl":"/collections","tabs":[{"key":"DEYNOLD DANNY-deynold","label":"DEYNOLD DANNY DEYNOLD","subtitle":"Full-Canvas Virgin Wool Tailoring & Fine Knitwear","ctaLabel":"Shop Look","ctaUrl":"/collections/aw26-architectural","backdropImage":"/images/mastery-1-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Tailored Virgin Wool Suit","subtitle":"100% Virgin Wool • Charcoal","image":"/images/mastery-1-product.jpg","href":"/products/tailored-virgin-wool-suit","price":"₹ 1,800.00"},{"title":"Sartorial Poplin Dress Shirt","subtitle":"Egyptian Cotton • Ivory","image":"/images/mastery-3-product.jpg","href":"/products/sartorial-poplin-and-twill-dress-shirts-trio","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Full-Grain Calfskin • Espresso","image":"/images/style-1-product.jpg","href":"/products/nappa-leather-chelsea-flat","price":"₹ 1,170.00"}]},{"key":"quiet-cashmere","label":"QUIET CASHMERE","subtitle":"Double-Faced Overcoats & Inner-Fleece Knitwear","ctaLabel":"Shop Look","ctaUrl":"/collections/quiet-luxury-cashmere","backdropImage":"/images/mastery-2-model.jpg","focalX":50,"focalY":22,"pieces":[{"title":"Virgin Wool Overcoat & Scarf","subtitle":"Virgin Wool & Cashmere","image":"/images/mastery-2-product.jpg","href":"/products/tailored-virgin-wool-overcoat-with-cashmere-scarf","price":"₹ 1,500.00"},{"title":"Merino Ribbed Turtleneck","subtitle":"Superfine Merino • Stone","image":"/images/mastery-4-product.jpg","href":"/products/merino-wool-ribbed-turtleneck","price":"₹ 1,440.00"},{"title":"Cashmere Ribbed Beanie","subtitle":"Pure Inner Fleece • Navy","image":"/images/style-4-product.jpg","href":"/products/cashmere-blend-ribbed-beanie","price":"₹ 540.00"}]},{"key":"architectural-coats","label":"ARCHITECTURAL COATS","subtitle":"Structured Car Coats & High-Rise Pleated Trousers","ctaLabel":"Shop Look","ctaUrl":"/categories/overcoats","backdropImage":"/images/style-2-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Stand-Collar Tailored Car Coat","subtitle":"Heavyweight Virgin Wool","image":"/images/style-2-product.jpg","href":"/products/stand-collar-virgin-wool-tailored-car-coat","price":"₹ 1,330.00"},{"title":"Pleated High-Rise Trousers","subtitle":"Architectural Drape • Slate","image":"/images/news-3-product.jpg","href":"/products/pleated-high-rise-wool-trousers","price":"₹ 1,260.00"},{"title":"Hand-Stitched Suede Loafer","subtitle":"Water-Repellent Suede","image":"/images/news-2-product.jpg","href":"/products/hand-stitched-suede-loafer","price":"₹ 1,440.00"}]},{"key":"sartorial-shirting","label":"SARTORIAL SHIRTING","subtitle":"Crisp Poplin, Tailored Vests & Fluid Trousers","ctaLabel":"Shop Look","ctaUrl":"/categories/shirts","backdropImage":"/images/mastery-3-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Poplin & Twill Dress Shirts","subtitle":"Mother-of-Pearl Buttons","image":"/images/mastery-3-product.jpg","href":"/products/sartorial-poplin-and-twill-dress-shirts-trio","price":"₹ 1,980.00"},{"title":"Cady Crêpe Tailored Vest","subtitle":"Sculpted Waistcoat","image":"/images/style-3-product.jpg","href":"/products/cady-crepe-tailored-vest","price":"₹ 900.00"},{"title":"CADY-TROUSERS","subtitle":"Double-Pleated Silhouette","image":"/images/cady-trousers-product.jpg","href":"/products/cady-trousers","price":"₹ 1,500.00"}]},{"key":"evening-tailoring","label":"EVENING TAILORING","subtitle":"Peak-Lapel Dinner Jackets & Horological Accents","ctaLabel":"Shop Look","ctaUrl":"/categories/tailoring","backdropImage":"/images/mastery-5-model.jpg","focalX":50,"focalY":20,"pieces":[{"title":"Peak Lapel Dinner Jacket","subtitle":"Silk Grosgrain Facings","image":"/images/mastery-5-product.jpg","href":"/products/full-canvas-peak-lapel-dinner-jacket","price":"₹ 1,600.00"},{"title":"Automatic Chronograph","subtitle":"Swiss Calibre • Leather Strap","image":"/images/news-5-product.jpg","href":"/products/automatic-chronograph-timepiece-with-alligator-strap","price":"₹ 1,990.00"},{"title":"High-Rise Wool Trousers","subtitle":"Formal Barathea Wool","image":"/images/news-3-product.jpg","href":"/products/pleated-high-rise-wool-trousers","price":"₹ 1,260.00"}]},{"key":"artisanal-leather","label":"ARTISANAL LEATHER","subtitle":"Hand-Burnished Footwear & Full-Grain Travel Goods","ctaLabel":"Shop Look","ctaUrl":"/collections/archival-accessories","backdropImage":"/images/style-1-model.jpg","focalX":50,"focalY":25,"pieces":[{"title":"Grain Leather Structured Tote","subtitle":"Vegetable-Tanned Calfskin","image":"/images/style-5-product.jpg","href":"/products/grain-leather-structured-tote","price":"₹ 1,890.00"},{"title":"Lambskin Crossbody Bag","subtitle":"Supple Nappa • Palladium","image":"/images/news-4-product.jpg","href":"/products/lambskin-crossbody-mini-bag","price":"₹ 1,980.00"},{"title":"Nappa Leather Chelsea Flat","subtitle":"Blake-Stitched Sole","image":"/images/style-1-product.jpg","href":"/products/nappa-leather-chelsea-flat","price":"₹ 1,170.00"}]}]}',
  status = 'published',
  is_draft_visible = 1,
  is_published_visible = 1,
  updated_at = datetime('now')
WHERE section_key = 'style-layering';

-- 3. Seed flagship D1 products for previously empty homepage categories (sub-₹2,000 pricing)
INSERT OR IGNORE INTO products
  (id, slug, sku_prefix, title, description, material, care_guide, gender, tag,
   size_and_fit_json, composition_care_json, shipping_returns_json,
   price_paise, compare_paise, badge, section_group, category_id,
   default_img, hover_img, is_active, is_featured, sort_order)
VALUES
  (
    'catfill-denim-sweat',
    'selvedge-indigo-DEYNOLD DANNY-denim-overshirt',
    'DD-DNM-01',
    'Selvedge Indigo DEYNOLD DANNY Denim Overshirt',
    'Heavyweight 13oz Japanese selvedge cotton denim cut with architectural utility pockets and tonal horn buttons for quiet layered refinement.',
    '100% Organic Selvedge Cotton Denim',
    'Cold gentle wash inside out. Hang dry in shade.',
    'Men',
    'NEW',
    '["Model is 186 cm and wears size M","Relaxed boxy overshirt silhouette designed for layering"]',
    '["100% Organic Selvedge Cotton","Mother-of-pearl and matte horn hardware","Cold gentle wash inside out"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    169000, 199000, 'NEW ARRIVAL', 'style_space', 'cat-denim-jackets',
    '/images/category-denim-sweatshirts.jpg', '/images/style-space-1.jpg', 1, 1, 17
  ),
  (
    'catfill-polo-knit',
    'mercerized-giza-cotton-DEYNOLD DANNY-polo',
    'DD-PLO-01',
    'Mercerized Giza Cotton DEYNOLD DANNY Polo',
    'Fine-gauge knitted polo shirt spun from extra-long-staple Giza cotton with an open-placket Johnny collar and ribbed architectural cuffs.',
    '100% Mercerized Giza Cotton',
    'Cold hand wash or dry clean. Dry flat.',
    'Men',
    'BESTSELLER',
    '["Model is 185 cm and wears size M","Tailored regular fit with refined sleeve drape"]',
    '["100% Extra-Long-Staple Giza Cotton","Fine 16-gauge breathable knit","Dry flat on towel"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    129000, 159000, 'BESTSELLER', 'mastery', 'cat-polo-t-shirts',
    '/images/category-polo-t-shirts.jpg', '/images/style-space-2.jpg', 1, 1, 18
  ),
  (
    'catfill-hoodie-merino',
    'double-faced-merino-cashmere-hoodie',
    'DD-HDY-01',
    'Double-Faced Merino Cashmere Hoodie',
    'Elevated loungewear sculpted from brushed double-faced merino wool and inner-fleece cashmere with seamless tubular drawstrings.',
    '85% Superfine Merino Wool, 15% Cashmere',
    'Dry clean or cold wool-cycle wash. Reshape while damp.',
    'Men',
    'NEW',
    '["Model is 187 cm and wears size L","Relaxed modern fit with structured drop shoulder"]',
    '["85% Superfine Merino Wool, 15% Mongolian Cashmere","Brushed double-faced interior","Dry flat"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    179000, 219000, 'NEW ARRIVAL', 'style_space', 'cat-hoodies',
    '/images/category-hoodies.jpg', '/images/style-space-3.jpg', 1, 1, 19
  ),
  (
    'catfill-denim-shirt',
    'raw-indigo-sartorial-denim-shirt',
    'DD-DSH-01',
    'Raw Indigo Sartorial Denim Shirt',
    'Lightweight chambray-weave indigo denim shirt tailored with a soft spread collar, single-needle French seams, and genuine mother-of-pearl buttons.',
    '100% Japanese Indigo Cotton Chambray',
    'Cold gentle machine wash. Warm steam iron.',
    'Men',
    'NEW',
    '["Model is 186 cm and wears size M","Tailored sartorial waist suitable tucked or untucked"]',
    '["100% Japanese Cotton Indigo Chambray","Genuine mother-of-pearl buttons","Single-needle French seams"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    149000, 179000, 'NEW ARRIVAL', 'style_space', 'cat-denim-shirts',
    '/images/category-denim-shirts.jpg', '/images/mastery-men-3.jpg', 1, 1, 20
  ),
  (
    'catfill-suit-obsidian',
    'double-breasted-obsidian-wool-suiting',
    'DD-SUT-01',
    'Double-Breasted Obsidian Wool Suiting',
    'Six-button peak-lapel double-breasted suit cut from breathable Super 130s virgin wool with half-lined Bemberg cupro interior.',
    '100% Super 130s Virgin Wool',
    'Dry clean only. Steam lightly between wears.',
    'Men',
    'BESTSELLER',
    '["Model is 188 cm and wears size IT 50","Structured Italian shoulder with tapered pleat trouser"]',
    '["100% Super 130s Virgin Wool","100% Bemberg Cupro Lining","Dry clean only"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    195000, 245000, 'BESTSELLER', 'mastery', 'cat-suits',
    '/images/mastery-men-1.jpg', '/images/mastery-men-1-hover.jpg', 1, 1, 21
  ),
  (
    'catfill-sweater-rib',
    'cashmere-english-rib-cardigan',
    'DD-SWT-01',
    'Cashmere English-Rib Cardigan',
    'Plush 7-gauge English-rib knit cardigan crafted in Mongolian cashmere-merino blend with hand-linked shawl placket and smoked horn buttons.',
    '70% Superfine Merino, 30% Mongolian Cashmere',
    'Cold hand wash with wool detergent or dry clean.',
    'Men',
    'NEW',
    '["Model is 186 cm and wears size M","Regular layering silhouette"]',
    '["70% Superfine Merino Wool, 30% Mongolian Cashmere","Natural smoked horn buttons","Dry flat"]',
    '["Complimentary insured delivery across India","14-day DEYNOLD DANNY returns and size exchange"]',
    165000, 195000, 'NEW ARRIVAL', 'news', 'cat-sweaters',
    '/images/mastery-men-4.jpg', '/images/mastery-men-4-hover.jpg', 1, 1, 22
  );

-- Seed variants for the 6 new flagship products
INSERT OR IGNORE INTO product_variants (id, product_id, sku, size, color_name, color_hex, stock, reserved_stock) VALUES
  ('catfill-denim-sweat-S',  'catfill-denim-sweat', 'DD-DNM-01-S',  'S',  'Deep Indigo', '#1F2D40', 18, 0),
  ('catfill-denim-sweat-M',  'catfill-denim-sweat', 'DD-DNM-01-M',  'M',  'Deep Indigo', '#1F2D40', 25, 0),
  ('catfill-denim-sweat-L',  'catfill-denim-sweat', 'DD-DNM-01-L',  'L',  'Deep Indigo', '#1F2D40', 22, 0),
  ('catfill-denim-sweat-XL', 'catfill-denim-sweat', 'DD-DNM-01-XL', 'XL', 'Deep Indigo', '#1F2D40', 14, 0),

  ('catfill-polo-knit-S',    'catfill-polo-knit',   'DD-PLO-01-S',  'S',  'Obsidian Navy', '#162030', 20, 0),
  ('catfill-polo-knit-M',    'catfill-polo-knit',   'DD-PLO-01-M',  'M',  'Obsidian Navy', '#162030', 30, 0),
  ('catfill-polo-knit-L',    'catfill-polo-knit',   'DD-PLO-01-L',  'L',  'Obsidian Navy', '#162030', 26, 0),
  ('catfill-polo-knit-XL',   'catfill-polo-knit',   'DD-PLO-01-XL', 'XL', 'Obsidian Navy', '#162030', 16, 0),

  ('catfill-hoodie-merino-S',  'catfill-hoodie-merino', 'DD-HDY-01-S',  'S',  'Warm Stone', '#B8AFA4', 15, 0),
  ('catfill-hoodie-merino-M',  'catfill-hoodie-merino', 'DD-HDY-01-M',  'M',  'Warm Stone', '#B8AFA4', 24, 0),
  ('catfill-hoodie-merino-L',  'catfill-hoodie-merino', 'DD-HDY-01-L',  'L',  'Warm Stone', '#B8AFA4', 20, 0),
  ('catfill-hoodie-merino-XL', 'catfill-hoodie-merino', 'DD-HDY-01-XL', 'XL', 'Warm Stone', '#B8AFA4', 12, 0),

  ('catfill-denim-shirt-S',  'catfill-denim-shirt', 'DD-DSH-01-S',  'S',  'Washed Indigo', '#3A4F6B', 20, 0),
  ('catfill-denim-shirt-M',  'catfill-denim-shirt', 'DD-DSH-01-M',  'M',  'Washed Indigo', '#3A4F6B', 28, 0),
  ('catfill-denim-shirt-L',  'catfill-denim-shirt', 'DD-DSH-01-L',  'L',  'Washed Indigo', '#3A4F6B', 24, 0),
  ('catfill-denim-shirt-XL', 'catfill-denim-shirt', 'DD-DSH-01-XL', 'XL', 'Washed Indigo', '#3A4F6B', 15, 0),

  ('catfill-suit-obsidian-46', 'catfill-suit-obsidian', 'DD-SUT-01-IT46', 'IT 46', 'Obsidian', '#121212', 12, 0),
  ('catfill-suit-obsidian-48', 'catfill-suit-obsidian', 'DD-SUT-01-IT48', 'IT 48', 'Obsidian', '#121212', 18, 0),
  ('catfill-suit-obsidian-50', 'catfill-suit-obsidian', 'DD-SUT-01-IT50', 'IT 50', 'Obsidian', '#121212', 22, 0),
  ('catfill-suit-obsidian-52', 'catfill-suit-obsidian', 'DD-SUT-01-IT52', 'IT 52', 'Obsidian', '#121212', 14, 0),

  ('catfill-sweater-rib-S',  'catfill-sweater-rib', 'DD-SWT-01-S',  'S',  'Sandstone', '#C7B8A1', 16, 0),
  ('catfill-sweater-rib-M',  'catfill-sweater-rib', 'DD-SWT-01-M',  'M',  'Sandstone', '#C7B8A1', 24, 0),
  ('catfill-sweater-rib-L',  'catfill-sweater-rib', 'DD-SWT-01-L',  'L',  'Sandstone', '#C7B8A1', 20, 0),
  ('catfill-sweater-rib-XL', 'catfill-sweater-rib', 'DD-SWT-01-XL', 'XL', 'Sandstone', '#C7B8A1', 12, 0);

-- 4. Populate collection_products so all 3 curated collections load real D1 products immediately
INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES
  -- AW26 Architectural Tailoring
  ('col_aw26', 'mastery-1', 1),
  ('col_aw26', 'catfill-suit-obsidian', 2),
  ('col_aw26', 'mastery-2', 3),
  ('col_aw26', 'mastery-5', 4),
  ('col_aw26', 'style-2', 5),
  ('col_aw26', 'cady-trousers', 6),
  ('col_aw26', 'news-3', 7),
  ('col_aw26', 'style-3', 8),

  -- Quiet Luxury Cashmere
  ('col_cashmere', 'mastery-4', 1),
  ('col_cashmere', 'catfill-sweater-rib', 2),
  ('col_cashmere', 'catfill-hoodie-merino', 3),
  ('col_cashmere', 'mastery-2', 4),
  ('col_cashmere', 'style-4', 5),
  ('col_cashmere', 'catfill-polo-knit', 6),

  -- Archival Footwear & Leather
  ('col_DEYNOLD DANNY', 'style-1', 1),
  ('col_DEYNOLD DANNY', 'news-2', 2),
  ('col_DEYNOLD DANNY', 'style-5', 3),
  ('col_DEYNOLD DANNY', 'news-4', 4),
  ('col_DEYNOLD DANNY', 'news-5', 5),
  ('col_DEYNOLD DANNY', 'style-4', 6);
