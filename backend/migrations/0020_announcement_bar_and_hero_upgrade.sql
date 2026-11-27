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
--    with solitary editorial looks + Obsidian Leather & Gold-Thread Atelier Seal
UPDATE cms_sections
SET
  draft_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=3",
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
        "code": "CHAPTER 01",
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
        "code": "CHAPTER 02",
        "title": "Bordeaux Velvet Evening Atelier",
        "subtitle": "Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere",
        "image": "/images/hero-runway-look-02.jpg",
        "ctaLabel": "Shop Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 5.5
      },
      {
        "code": "CHAPTER 03",
        "title": "Brushed Camel Cashmere Walk",
        "subtitle": "Grade-A Mongolian Cashmere · Hand-Burnished Tuscan Calfskin",
        "image": "/images/hero-runway-2.jpg",
        "ctaLabel": "Shop Knitwear",
        "ctaUrl": "/categories/knitwear",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 11.0
      },
      {
        "code": "CHAPTER 04",
        "title": "The Anchor & Thread Seal",
        "subtitle": "Hand-Stitched Champagne-Gold Silk on Full-Grain Obsidian Leather",
        "image": "/images/atelier-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 16.5
      }
    ]
  }',
  published_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=3",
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
        "code": "CHAPTER 01",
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
        "code": "CHAPTER 02",
        "title": "Bordeaux Velvet Evening Atelier",
        "subtitle": "Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere",
        "image": "/images/hero-runway-look-02.jpg",
        "ctaLabel": "Shop Tailoring",
        "ctaUrl": "/categories/tailoring",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 5.5
      },
      {
        "code": "CHAPTER 03",
        "title": "Brushed Camel Cashmere Walk",
        "subtitle": "Grade-A Mongolian Cashmere · Hand-Burnished Tuscan Calfskin",
        "image": "/images/hero-runway-2.jpg",
        "ctaLabel": "Shop Knitwear",
        "ctaUrl": "/categories/knitwear",
        "focalX": 64,
        "focalY": 22,
        "startScale": 1.01,
        "endScale": 1.085,
        "videoStartSec": 11.0
      },
      {
        "code": "CHAPTER 04",
        "title": "The Anchor & Thread Seal",
        "subtitle": "Hand-Stitched Champagne-Gold Silk on Full-Grain Obsidian Leather",
        "image": "/images/atelier-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 16.5
      }
    ]
  }',
  updated_at = datetime('now')
WHERE page_id = 'page_home' AND section_type = 'hero_banner';
