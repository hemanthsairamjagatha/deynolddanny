-- Migration 0026: Rename legacy #thread-of-mastery navigation anchors to #best-sellers

UPDATE navigation_menus
SET
  draft_items_json = REPLACE(
    REPLACE(draft_items_json, '/#thread-of-mastery', '/#best-sellers'),
    '"label":"Shop by Fabric"',
    '"label":"Best Sellers"'
  ),
  published_items_json = REPLACE(
    REPLACE(published_items_json, '/#thread-of-mastery', '/#best-sellers'),
    '"label":"Shop by Fabric"',
    '"label":"Best Sellers"'
  ),
  updated_at = datetime('now')
WHERE menu_key IN ('header_primary', 'header_drawer', 'footer_columns')
  AND (
    draft_items_json LIKE '%#thread-of-mastery%'
    OR published_items_json LIKE '%#thread-of-mastery%'
  );
