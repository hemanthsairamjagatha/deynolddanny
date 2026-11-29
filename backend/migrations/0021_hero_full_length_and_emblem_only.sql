-- =============================================================================
-- DEYNOLD DANNY — Full-Length Live Runway & Emblem-Only 3D Crest Master Sync
-- Migration: 0021_hero_full_length_and_emblem_only.sql
-- =============================================================================

UPDATE cms_sections
SET
  draft_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=5",
    "focalX": 56,
    "focalY": 50,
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
        "videoStartSec": 2.57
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
        "videoStartSec": 5.07
      },
      {
        "code": "DEYNOLD DANNY CREST",
        "title": "Obsidian Leather & Braided Gold Thread",
        "subtitle": "Hand-Embossed Tuscan Calfskin · The Iconic Anchor Monogram",
        "image": "/images/DEYNOLD DANNY-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 6.5
      }
    ]
  }',
  published_props_json = '{
    "eyebrow": "ARCHITECTURAL TAILORING",
    "headline": "DEYNOLD DANNY",
    "description": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "tagline": "Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather",
    "desktopImage": "/images/hero-runway-look-01.jpg",
    "videoUrl": "/hero-runway-cinema.mp4?v=5",
    "focalX": 56,
    "focalY": 50,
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
        "videoStartSec": 2.57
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
        "videoStartSec": 5.07
      },
      {
        "code": "DEYNOLD DANNY CREST",
        "title": "Obsidian Leather & Braided Gold Thread",
        "subtitle": "Hand-Embossed Tuscan Calfskin · The Iconic Anchor Monogram",
        "image": "/images/DEYNOLD DANNY-leather-crest.jpg",
        "ctaLabel": "Discover The House",
        "ctaUrl": "/about",
        "focalX": 62,
        "focalY": 48,
        "startScale": 1.0,
        "endScale": 1.075,
        "videoStartSec": 6.5
      }
    ]
  }',
  updated_at = datetime('now')
WHERE page_id = 'page_home' AND section_type = 'hero_banner';
