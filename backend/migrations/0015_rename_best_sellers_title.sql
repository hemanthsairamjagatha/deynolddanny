-- 0015_rename_best_sellers_title.sql
-- Rename "Our Best Sellers" section title and CTA to "Best Sellers" and "Shop Best Sellers"

UPDATE cms_sections 
SET title = 'Best Sellers Carousel',
    draft_props_json = REPLACE(REPLACE(draft_props_json, 'Our Best Sellers', 'Best Sellers'), 'Shop Our Best Sellers', 'Shop Best Sellers'),
    published_props_json = REPLACE(REPLACE(published_props_json, 'Our Best Sellers', 'Best Sellers'), 'Shop Our Best Sellers', 'Shop Best Sellers')
WHERE section_key = 'mastery';
