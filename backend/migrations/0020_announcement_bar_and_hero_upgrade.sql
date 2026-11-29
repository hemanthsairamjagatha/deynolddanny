-- =============================================================================
-- DEYNOLD DANNY — Quiet Luxury Announcement Bar & Non-Repeating Cinema Hero
-- Migration: 0020_announcement_bar_and_hero_upgrade.sql
-- =============================================================================

-- 1. Announcement Bar: upgrade to 3 crisp, scannable quiet-luxury slides
--    with obsidian (#0d0d0d) ground, warm ivory (#f4f2ee) ink & 6s rotation
UPDATE navigation_menus
SET
  draft_items_json = '{"enabled":true,"dismissible":true,"bgColor":"#0d0d0d","textColor":"#f4f2ee","autoRotateSeconds":6,"messages":[{"id":"ann_1","text":"AUTUMN / WINTER 2026 ARCHITECTURAL TAILORING","ctaLabel":"DISCOVER","ctaUrl":"/categories/tailoring","active":true},{"id":"ann_2","text":"COMPLIMENTARY EXPRESS DELIVERY ON ORDERS OVER ₹1,500","ctaLabel":"SHIPPING DETAILS","ctaUrl":"/legal/shipping-returns#shipping","active":true},{"id":"ann_3","text":"PRIVATE CLIENT CONCIERGE · MON–SAT 10:00–19:00 IST","ctaLabel":"BOOK APPOINTMENT","ctaUrl":"/contact","active":true}]}',
  published_items_json = '{"enabled":true,"dismissible":true,"bgColor":"#0d0d0d","textColor":"#f4f2ee","autoRotateSeconds":6,"messages":[{"id":"ann_1","text":"AUTUMN / WINTER 2026 ARCHITECTURAL TAILORING","ctaLabel":"DISCOVER","ctaUrl":"/categories/tailoring","active":true},{"id":"ann_2","text":"COMPLIMENTARY EXPRESS DELIVERY ON ORDERS OVER ₹1,500","ctaLabel":"SHIPPING DETAILS","ctaUrl":"/legal/shipping-returns#shipping","active":true},{"id":"ann_3","text":"PRIVATE CLIENT CONCIERGE · MON–SAT 10:00–19:00 IST","ctaLabel":"BOOK APPOINTMENT","ctaUrl":"/contact","active":true}]}',
  updated_at = datetime('now')
WHERE menu_key = 'announcement_bar';

-- 2. Homepage Hero: upgrade to watermark-free, non-repeating 4-chapter runway cinema
--    with solitary editorial looks + Obsidian Leather & Gold-Thread DEYNOLD DANNY Seal
UPDATE cms_sections
SET
  draft_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=4",
    "focalX": 64,
    "focalY": 22,
    "overlayOpacity": 10,
    "overlayColor": "#000000",
    "ctaLabel": "Explore Outerwear",
    "ctaUrl": "/categories/overcoats",
    "secondaryCtaLabel": "View Collection",
    "secondaryCtaUrl": "/categories",
    "runwayLooks": [
      {
        "code": "LOOK 01",
        "title": "The Monolith Obsidian Overcoat",
        "subtitle": "Full-Canvas Double-Breasted Virgin Wool · Open-Collar Ivory Silk",
        "image": "/images/hero-runway-look-01.jpg",
        "ctaLabel": "Explore Outerwear",
        "ctaUrl": "/categories/overcoats",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 0
      },
      {
        "code": "LOOK 02",
        "title": "Bordeaux Velvet Evening DEYNOLD DANNY",
        "subtitle": "Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere",
        "image": "/images/hero-runway-look-02.jpg",
        "ctaLabel": "Shop Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 2.0
      },
      {
        "code": "LOOK 03",
        "title": "Architectural Ivory Bespoke Suit",
        "subtitle": "Sculpted Double-Breasted Suiting · Hand-Burnished Calfskin",
        "image": "/images/hero-runway-2.jpg",
        "ctaLabel": "Explore Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 3.38
      },
      {
        "code": "DEYNOLD DANNY CREST",
        "title": "Obsidian Leather & Braided Gold Thread",
        "subtitle": "Hand-Embossed Tuscan Calfskin · The Iconic DEYNOLD DANNY Seal",
        "image": "/images/DEYNOLD DANNY-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 4.75
      }
    ]
  }',
  published_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=4",
    "focalX": 64,
    "focalY": 22,
    "overlayOpacity": 10,
    "overlayColor": "#000000",
    "ctaLabel": "Explore Outerwear",
    "ctaUrl": "/categories/overcoats",
    "secondaryCtaLabel": "View Collection",
    "secondaryCtaUrl": "/categories",
    "runwayLooks": [
      {
        "code": "LOOK 01",
        "title": "The Monolith Obsidian Overcoat",
        "subtitle": "Full-Canvas Double-Breasted Virgin Wool · Open-Collar Ivory Silk",
        "image": "/images/hero-runway-look-01.jpg",
        "ctaLabel": "Explore Outerwear",
        "ctaUrl": "/categories/overcoats",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 0
      },
      {
        "code": "LOOK 02",
        "title": "Bordeaux Velvet Evening DEYNOLD DANNY",
        "subtitle": "Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere",
        "image": "/images/hero-runway-look-02.jpg",
        "ctaLabel": "Shop Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 2.0
      },
      {
        "code": "LOOK 03",
        "title": "Architectural Ivory Bespoke Suit",
        "subtitle": "Sculpted Double-Breasted Suiting · Hand-Burnished Calfskin",
        "image": "/images/hero-runway-2.jpg",
        "ctaLabel": "Explore Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 3.38
      },
      {
        "code": "DEYNOLD DANNY CREST",
        "title": "Obsidian Leather & Braided Gold Thread",
        "subtitle": "Hand-Embossed Tuscan Calfskin · The Iconic DEYNOLD DANNY Seal",
        "image": "/images/DEYNOLD DANNY-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 4.75
      }
    ]
  }',
  updated_at = datetime('now')
WHERE page_id = 'page_home' AND section_type = 'hero_banner';
