-- 0016_best_sellers_shop_all_cta.sql
-- Update Best Sellers Carousel CTA label to "SHOP ALL"

UPDATE cms_sections 
SET draft_props_json = REPLACE(REPLACE(draft_props_json, '"ctaLabel":"Shop Best Sellers"', '"ctaLabel":"SHOP ALL"'), '"ctaLabel":"Shop Our Best Sellers"', '"ctaLabel":"SHOP ALL"'),
    published_props_json = REPLACE(REPLACE(published_props_json, '"ctaLabel":"Shop Best Sellers"', '"ctaLabel":"SHOP ALL"'), '"ctaLabel":"Shop Our Best Sellers"', '"ctaLabel":"SHOP ALL"')
WHERE section_key = 'mastery';
