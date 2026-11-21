-- 0017_all_sections_shop_all_cta.sql
-- Normalize all homepage section CTA labels (New Arrival, Style Layering, etc.) to "SHOP ALL"

UPDATE cms_sections 
SET draft_props_json = REPLACE(REPLACE(draft_props_json, '"ctaLabel":"Shop NEW ARRIVAL"', '"ctaLabel":"SHOP ALL"'), '"ctaLabel":"Shop All Looks"', '"ctaLabel":"SHOP ALL"'),
    published_props_json = REPLACE(REPLACE(published_props_json, '"ctaLabel":"Shop NEW ARRIVAL"', '"ctaLabel":"SHOP ALL"'), '"ctaLabel":"Shop All Looks"', '"ctaLabel":"SHOP ALL"')
WHERE section_key IN ('new-collection', 'style-layering');
