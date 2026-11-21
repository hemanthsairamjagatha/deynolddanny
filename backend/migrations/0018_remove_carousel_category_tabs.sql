-- 0018_remove_carousel_category_tabs.sql
-- Remove category filter tabs from Best Sellers and New Arrival carousels

UPDATE cms_sections
SET draft_props_json = json_set(json_set(draft_props_json, '$.categories', json_array()), '$.showCategories', json('false')),
    published_props_json = json_set(json_set(published_props_json, '$.categories', json_array()), '$.showCategories', json('false'))
WHERE section_key IN ('mastery', 'new-collection');
