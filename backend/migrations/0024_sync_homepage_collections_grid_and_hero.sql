-- ============================================================================
-- Migration 0024: Sync Homepage Big 3x2 Grid to Live Collections + Hero CTA
-- 1. Clears legacy /categories/* items from sec_home_categories so live Admin
--    Collections drive the Homepage Big 3x2 Grid without overwriting it.
-- 2. Updates sec_home_hero secondaryCtaUrl from /categories to /collections.
-- ============================================================================

UPDATE cms_sections
SET title = 'Curated Collections Editorial Grid',
    draft_props_json = json_set(
      draft_props_json,
      '$.heading', 'Curated Collections',
      '$.items', json('[]')
    ),
    published_props_json = json_set(
      published_props_json,
      '$.heading', 'Curated Collections',
      '$.items', json('[]')
    ),
    updated_at = datetime('now')
WHERE id = 'sec_home_categories';

UPDATE cms_sections
SET draft_props_json = json_set(
      draft_props_json,
      '$.secondaryCtaUrl', '/collections'
    ),
    published_props_json = json_set(
      published_props_json,
      '$.secondaryCtaUrl', '/collections'
    ),
    updated_at = datetime('now')
WHERE id = 'sec_home_hero';
