// src/lib/storefront/live-cms.ts
// Complete runtime hydration bridge for published Deynold Danny Commerce OS:
// Brand tokens & logos, Announcement Bar, Header Navigation, Side Drawer,
// Footer Columns & Newsletter, Homepage Hero / Carousels / Category Grid / Editorial Duo / Custom Sections,
// and Legal / About CMS pages (plus signed Draft Preview mode).

interface CmsSectionPayload {
  id?: string;
  sectionKey?: string;
  section_key?: string;
  sectionType?: string;
  section_type?: string;
  title?: string;
  sortOrder?: number;
  sort_order?: number;
  props?: Record<string, unknown>;
  config_json?: Record<string, unknown>;
}

interface PublishedBundle {
  brand?: Record<string, unknown>;
  storeConfig?: Record<string, unknown>;
  navigation?: Record<string, unknown>;
  categories?: Array<Record<string, unknown>>;
  collections?: Array<Record<string, unknown>>;
  pdpConfig?: Record<string, unknown>;
  contactPage?: Record<string, unknown>;
  sizeGuides?: Array<Record<string, unknown>>;
  homepageSections?: CmsSectionPayload[];
  homepage?: {
    sections?: CmsSectionPayload[];
  };
}

export function safeUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.includes('\\')) {
      return null;
    }
    return trimmed;
  }
  if (trimmed.startsWith('#')) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function sanitizeStorefrontHref(val: unknown, fallback = '#'): string {
  return safeUrl(val) ?? fallback;
}

export function sanitizeCssColor(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 64 || /[;{}<>\\"'`]/.test(trimmed)) return null;
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  if (/^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.%\s,/+-]{3,48}\)$/.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z]{3,20}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeFontFamily(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || !/^[a-zA-Z0-9\s-]{1,64}$/.test(trimmed)) return null;
  return trimmed;
}

// ─── 1. BRAND IDENTITY & DESIGN TOKENS ───────────────────────────────────────
function applyBrand(brand: Record<string, unknown> | undefined) {
  if (!brand || typeof brand !== 'object') return;
  (window as unknown as { __ddBrandCms?: Record<string, unknown> }).__ddBrandCms = brand;
  window.dispatchEvent(new CustomEvent('dd:brand-cms-update', { detail: brand }));
  const root = document.documentElement;
  const colors = (brand.colors && typeof brand.colors === 'object' ? brand.colors : {}) as Record<string, unknown>;

  const primary = sanitizeCssColor(colors.primary ?? brand.primaryColor);
  if (primary) {
    root.style.setProperty('--color-primary', primary);
  }
  const secondary = sanitizeCssColor(colors.secondary);
  if (secondary) {
    root.style.setProperty('--color-secondary', secondary);
  }
  const accent = sanitizeCssColor(colors.accent ?? brand.accentColor);
  if (accent) {
    root.style.setProperty('--color-accent', accent);
  }
  const headerBg = sanitizeCssColor(colors.headerBg);
  if (headerBg) {
    const header = document.getElementById('header');
    if (header) header.style.backgroundColor = headerBg;
  }
  const footerBg = sanitizeCssColor(colors.footerBg);
  if (footerBg) {
    const footer = document.getElementById('footer');
    if (footer) footer.style.setProperty('background-color', footerBg, 'important');
  }

  // Live Typography (dynamically loads Google Font when changed from default Montserrat)
  const typography = (brand.typography && typeof brand.typography === 'object' ? brand.typography : null) as
    | { displayFont?: string; bodyFont?: string }
    | null;
  if (typography) {
    const safeDisplayFont = sanitizeFontFamily(typography.displayFont);
    const safeBodyFont = sanitizeFontFamily(typography.bodyFont);
    const fontsToLoad = Array.from(
      new Set([safeDisplayFont, safeBodyFont].filter((f): f is string => Boolean(f))),
    );
    for (const cleanFont of fontsToLoad) {
      if (cleanFont.toLowerCase() !== 'montserrat' && !document.getElementById(`dd-gfont-${cleanFont}`)) {
        const link = document.createElement('link');
        link.id = `dd-gfont-${cleanFont}`;
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(cleanFont)}:wght@300;400;500;600;700&display=swap`;
        document.head.appendChild(link);
      }
    }
    if (safeDisplayFont) {
      root.style.setProperty('--font-display', `'${safeDisplayFont}', serif`);
    }
    if (safeBodyFont) {
      root.style.setProperty('--font-sans', `'${safeBodyFont}', sans-serif`);
      document.body.style.fontFamily = `'${safeBodyFont}', -apple-system, BlinkMacSystemFont, sans-serif`;
    }
  }

  // Contact & DEYNOLD DANNY Identity hooks (Contact page + global)
  const setText = (sel: string, val: unknown) => {
    if (typeof val === 'string' && val.trim()) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        el.textContent = val.trim();
      });
    }
  };
  setText('[data-brand-concierge-email]', brand.conciergeEmail);
  setText('[data-brand-concierge-phone]', brand.conciergePhone);
  setText('[data-brand-atelier-name]', brand.atelierName);
  setText('[data-brand-atelier-address]', brand.atelierAddress);
  setText('[data-brand-atelier-hours]', brand.atelierHours);
  setText('[data-brand-origin-badge]', brand.originBadgeText);

  // Social Channels in Footer
  if (Array.isArray(brand.socialLinks)) {
    const visibleSocials = (brand.socialLinks as Array<{ platform?: string; url?: string; visible?: boolean }>).filter(
      (s) => s && s.visible !== false && typeof s.platform === 'string' && s.platform.trim() && safeUrl(s.url),
    );
    const footerBottom = document.querySelector<HTMLElement>('#footer .footer-copyright-wrap');
    if (footerBottom) {
      footerBottom.querySelector('#dd-live-social-links')?.remove();
      if (visibleSocials.length > 0) {
        const socialRow = document.createElement('div');
        socialRow.id = 'dd-live-social-links';
        socialRow.style.cssText = 'display: flex; flex-wrap: wrap; gap: 14px; margin-top: 8px;';
        for (const s of visibleSocials) {
          const a = document.createElement('a');
          a.href = safeUrl(s.url)!;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = s.platform!.trim();
          a.style.cssText = 'font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: #525252; text-decoration: none;';
          socialRow.appendChild(a);
        }
        footerBottom.appendChild(socialRow);
      }
    }
  }

  // Default Homepage SEO Title / Description when published
  if (window.location.pathname === '/') {
    if (typeof brand.defaultMetaTitle === 'string' && brand.defaultMetaTitle.trim()) {
      document.title = brand.defaultMetaTitle.trim();
    }
    if (typeof brand.defaultMetaDescription === 'string' && brand.defaultMetaDescription.trim()) {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (meta) meta.content = brand.defaultMetaDescription.trim();
    }
  }

  const logoUrl = safeUrl(brand.logoPrimaryUrl ?? brand.logoUrl);
  if (logoUrl) {
    document.querySelectorAll<HTMLImageElement>('img.brand-logo-img, img.drawer-brand-img').forEach((img) => {
      img.src = logoUrl;
      if (typeof brand.displayName === 'string' && brand.displayName.trim()) {
        img.alt = brand.displayName.trim();
      }
    });
  }

  const faviconUrl = safeUrl(brand.faviconUrl);
  if (faviconUrl) {
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink) iconLink.href = faviconUrl;
  }

  const copyrightText = typeof brand.copyrightText === 'string' ? brand.copyrightText.trim() : '';
  const el = document.querySelector<HTMLElement>('.footer-copyright-text');
  if (el) {
    el.textContent = '';
    const year = String(new Date().getFullYear());
    const baseCopy = (copyrightText || `© ${year} DEYNOLD DANNY. All rights reserved.`)
      .replace(/\{\{\s*year\s*\}\}/gi, year)
      .replace(/[,\s·]*HANDCRAFTED BY PIXENOX SOLUTIONS.*$/i, '')
      .trim();
    el.appendChild(document.createTextNode(`${baseCopy}, HANDCRAFTED BY `));
    const a = document.createElement('a');
    a.href = 'https://www.pixenox.com';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'footer-pixenox-link';
    a.textContent = 'PIXENOX SOLUTIONS';
    el.appendChild(a);
  }
}

// ─── 2. ANNOUNCEMENT BAR ─────────────────────────────────────────────────────
let announcementCleanup: (() => void) | null = null;

function applyAnnouncement(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  const bar = navigation.announcement_bar as
    | {
      enabled?: boolean;
      dismissible?: boolean;
      text?: string;
      linkUrl?: string;
      bgColor?: string;
      textColor?: string;
      autoRotateSeconds?: number;
      messages?: Array<{ id?: string; text?: string; ctaLabel?: string; ctaUrl?: string; active?: boolean }>;
    }
    | undefined;

  if (announcementCleanup) {
    announcementCleanup();
    announcementCleanup = null;
  }

  const existing = document.getElementById('dd-live-announcement-bar');
  if (!bar || !bar.enabled) {
    existing?.remove();
    return;
  }

  const activeMessages: Array<{ text: string; ctaLabel?: string; ctaUrl?: string }> = [];
  if (Array.isArray(bar.messages) && bar.messages.length > 0) {
    for (const m of bar.messages) {
      if (m && m.active !== false && typeof m.text === 'string' && m.text.trim()) {
        activeMessages.push({
          text: m.text.trim(),
          ctaLabel: typeof m.ctaLabel === 'string' ? m.ctaLabel.trim() : undefined,
          ctaUrl: safeUrl(m.ctaUrl) ?? undefined,
        });
      }
    }
  } else if (typeof bar.text === 'string' && bar.text.trim()) {
    activeMessages.push({ text: bar.text.trim(), ctaUrl: safeUrl(bar.linkUrl) ?? undefined });
  }

  if (activeMessages.length === 0) {
    existing?.remove();
    return;
  }

  try {
    if (bar.dismissible !== false && window.sessionStorage.getItem('dd_announcement_dismissed') === '1') {
      return;
    }
  } catch {
    // Ignore storage restriction
  }

  if (existing) existing.remove();
  const header = document.getElementById('header');
  if (!header || !header.parentElement) return;

  const safeBarBg = sanitizeCssColor(bar.bgColor);
  const bgColor = safeBarBg ? (safeBarBg === '#111111' ? '#0d0d0d' : safeBarBg) : '#0d0d0d';
  const safeBarText = sanitizeCssColor(bar.textColor);
  const textColor = safeBarText ? (safeBarText.toLowerCase() === '#ffffff' ? '#f4f2ee' : safeBarText) : '#f4f2ee';
  const rotateSecRaw = Number(bar.autoRotateSeconds ?? 6);
  const rotateMs = Math.max(3000, Math.min(30000, (Number.isFinite(rotateSecRaw) ? rotateSecRaw : 6) * 1000));

  const strip = document.createElement('div');
  strip.id = 'dd-live-announcement-bar';
  strip.className = 'announcement-bar';
  strip.setAttribute('role', 'region');
  strip.setAttribute('aria-label', 'Store announcements');
  strip.style.setProperty('--dd-ann-bg', bgColor);
  strip.style.setProperty('--dd-ann-fg', textColor);

  const createSvg = (pathD: string, width = 13, height = 13, strokeWidth = 1.45) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  };

  // ── A. Desktop Quiet Luxury Centered Rotator (> 768px) ──
  const desktopShell = document.createElement('div');
  desktopShell.className = 'announcement-desktop-shell';

  const rotatorStage = document.createElement('div');
  rotatorStage.className = 'announcement-rotator-stage';

  let currentIdx = 0;
  let isHoverOrFocus = false;
  let rotateTimer: number | null = null;
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const slideSlot = document.createElement('div');
  slideSlot.className = 'announcement-slide-slot';
  slideSlot.setAttribute('aria-live', 'polite');
  slideSlot.setAttribute('aria-atomic', 'true');

  const renderSlide = (idx: number, animate = true) => {
    const item = activeMessages[idx] ?? activeMessages[0];
    slideSlot.textContent = '';

    const slideEl = document.createElement('div');
    slideEl.className = animate && !prefersReducedMotion ? 'announcement-slide is-entering' : 'announcement-slide';

    const textSpan = document.createElement('span');
    textSpan.className = 'announcement-slide-text';
    textSpan.textContent = item.text;
    slideEl.appendChild(textSpan);

    if (item.ctaUrl) {
      const sep = document.createElement('span');
      sep.className = 'announcement-cta-sep';
      sep.setAttribute('aria-hidden', 'true');
      slideEl.appendChild(sep);

      const a = document.createElement('a');
      a.href = item.ctaUrl;
      a.className = 'announcement-cta-link';
      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.ctaLabel || 'DISCOVER';
      a.appendChild(labelSpan);
      const arrow = document.createElement('span');
      arrow.className = 'announcement-cta-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      a.appendChild(arrow);
      slideEl.appendChild(a);
    }

    slideSlot.appendChild(slideEl);
  };

  const stepSlide = (delta: number) => {
    currentIdx = ((currentIdx + delta) % activeMessages.length + activeMessages.length) % activeMessages.length;
    renderSlide(currentIdx, true);
  };

  if (activeMessages.length > 1) {
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'announcement-nav-btn';
    prevBtn.setAttribute('aria-label', 'Previous announcement');
    prevBtn.appendChild(createSvg('M15 18l-6-6 6-6', 13, 13, 1.5));
    prevBtn.addEventListener('click', () => stepSlide(-1));
    rotatorStage.appendChild(prevBtn);
  }

  renderSlide(0, false);
  rotatorStage.appendChild(slideSlot);

  if (activeMessages.length > 1) {
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'announcement-nav-btn';
    nextBtn.setAttribute('aria-label', 'Next announcement');
    nextBtn.appendChild(createSvg('M9 18l6-6-6-6', 13, 13, 1.5));
    nextBtn.addEventListener('click', () => stepSlide(1));
    rotatorStage.appendChild(nextBtn);
  }

  desktopShell.appendChild(rotatorStage);
  strip.appendChild(desktopShell);

  // ── B. Mobile Continuous Marquee Track (<= 768px) ──
  const marqueeTrack = document.createElement('div');
  marqueeTrack.className = 'announcement-marquee-track';

  const createMarqueeItem = (item: { text: string; ctaLabel?: string; ctaUrl?: string }, isClone = false) => {
    const itemEl = document.createElement('div');
    itemEl.className = 'announcement-bar--item';
    if (isClone) itemEl.setAttribute('aria-hidden', 'true');
    itemEl.appendChild(document.createTextNode(item.text));
    if (item.ctaUrl) {
      itemEl.appendChild(document.createTextNode(' '));
      const a = document.createElement('a');
      a.href = item.ctaUrl;
      a.className = 'announcement-marquee-cta';
      a.textContent = item.ctaLabel || 'DISCOVER';
      if (isClone) a.tabIndex = -1;
      itemEl.appendChild(a);
    }
    return itemEl;
  };

  const repeatRounds = Math.max(6, Math.ceil(12 / activeMessages.length));
  for (let r = 0; r < repeatRounds; r++) {
    for (let i = 0; i < activeMessages.length; i++) {
      marqueeTrack.appendChild(createMarqueeItem(activeMessages[i], r > 0));
    }
  }

  strip.appendChild(marqueeTrack);

  // ── C. Non-Overlapping Thin-Stroke SVG Dismiss Button (Desktop Safe-Zone) ──
  if (bar.dismissible !== false) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'announcement-close-btn';
    closeBtn.setAttribute('aria-label', 'Dismiss announcement');
    closeBtn.appendChild(createSvg('M18 6L6 18M6 6l12 12', 13, 13, 1.45));
    closeBtn.addEventListener('click', () => {
      if (announcementCleanup) {
        announcementCleanup();
        announcementCleanup = null;
      }
      strip.classList.add('is-dismissing');
      window.setTimeout(() => strip.remove(), 220);
      try {
        window.sessionStorage.setItem('dd_announcement_dismissed', '1');
      } catch {
        // Ignore
      }
    });
    strip.appendChild(closeBtn);
  }

  // Pause auto-rotation on hover, keyboard focus, or hidden tab
  const onPause = () => {
    isHoverOrFocus = true;
  };
  const onResume = () => {
    isHoverOrFocus = false;
  };
  strip.addEventListener('mouseenter', onPause);
  strip.addEventListener('mouseleave', onResume);
  strip.addEventListener('focusin', onPause);
  strip.addEventListener('focusout', onResume);

  if (activeMessages.length > 1 && !prefersReducedMotion) {
    rotateTimer = window.setInterval(() => {
      if (!isHoverOrFocus && !document.hidden) {
        stepSlide(1);
      }
    }, rotateMs);
  }

  announcementCleanup = () => {
    if (rotateTimer !== null) {
      window.clearInterval(rotateTimer);
      rotateTimer = null;
    }
    strip.removeEventListener('mouseenter', onPause);
    strip.removeEventListener('mouseleave', onResume);
    strip.removeEventListener('focusin', onPause);
    strip.removeEventListener('focusout', onResume);
  };

  header.parentElement.insertBefore(strip, header);
  window.requestAnimationFrame(() => {
    strip.classList.add('is-revealed');
  });
}

const DEFAULT_DRAWER_SERVICES: Array<{ label: string; href: string }> = [
  { label: 'Track Order Shipment', href: '/orders/track' },
  { label: 'My Client Account', href: '/account' },
  { label: 'Saved Wishlist', href: '/wishlist' },
  { label: 'Private Styling Concierge', href: '/contact' },
  { label: 'About The House', href: '/about' },
];

function renderSideDrawerList(
  collections: Array<{ label?: string; href?: string; image?: string }>,
  services: Array<{ label?: string; href?: string }>,
) {
  const menuList = document.querySelector<HTMLElement>('#side-drawer .drawer-menu-list');
  if (!menuList) return false;

  const closeDrawer = () => {
    const toggle = document.getElementById('nav-toggle') as HTMLInputElement | null;
    if (toggle) {
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change'));
    }
  };

  menuList.textContent = '';

  for (const item of collections) {
    if (!item?.label?.trim()) continue;
    const label = item.label.trim();
    const href = safeUrl(item.href) ?? '/categories/all';
    const a = document.createElement('a');
    a.href = href;
    a.className = 'header-nav-item --item-has-image';

    const imgWrap = document.createElement('div');
    imgWrap.className = '--menu-image-mobile__image-container-wrap';
    const img = document.createElement('img');
    img.src = safeUrl(item.image) ?? resolveDrawerThumbFallback(label, href);
    img.alt = label;
    img.width = 60;
    img.height = 80;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.className = '--menu-image-mobile__image-container';
    imgWrap.appendChild(img);

    const titleSpan = document.createElement('span');
    titleSpan.className = 'header-nav-item-title';
    titleSpan.textContent = label.toUpperCase();

    const iconSpan = document.createElement('span');
    iconSpan.className = 'link-icon icon-arrowR';
    iconSpan.setAttribute('aria-hidden', 'true');
    iconSpan.appendChild(buildArrowChevronSvg());

    a.appendChild(imgWrap);
    a.appendChild(titleSpan);
    a.appendChild(iconSpan);
    a.addEventListener('click', closeDrawer);
    menuList.appendChild(a);
  }

  const effectiveServices = services.length > 0 ? services : DEFAULT_DRAWER_SERVICES;
  if (effectiveServices.length > 0) {
    const divider = document.createElement('div');
    divider.style.cssText =
      'padding:14px 24px 6px;font-size:10px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;color:#888;border-top:1px solid #efefef;margin-top:6px;';
    divider.textContent = 'Client Services';
    menuList.appendChild(divider);

    for (const item of effectiveServices) {
      if (!item?.label?.trim()) continue;
      const a = document.createElement('a');
      a.href = safeUrl(item.href) ?? '/contact';
      a.className = 'header-nav-item';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'header-nav-item-title';
      titleSpan.textContent = item.label.trim();

      const iconSpan = document.createElement('span');
      iconSpan.className = 'link-icon icon-arrowR';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.appendChild(buildArrowChevronSvg());

      a.appendChild(titleSpan);
      a.appendChild(iconSpan);
      a.addEventListener('click', closeDrawer);
      menuList.appendChild(a);
    }
  }

  menuList.dataset.unifiedFrom = 'header_primary';
  return true;
}

// ─── 3. UNIFIED HEADER & DRAWER NAVIGATION ───────────────────────────────────
function applyHeaderNavigation(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  const raw = navigation.header_primary;
  if (!Array.isArray(raw) || raw.length === 0) return;

  const visible = raw.filter(
    (item): item is { label: string; href: string; image?: string; badge?: string | null; visible?: boolean } =>
      Boolean(item && typeof item === 'object' && (item as { visible?: boolean }).visible !== false && typeof (item as { label?: string }).label === 'string'),
  );
  if (visible.length === 0) return;

  const list = document.querySelector<HTMLUListElement>('#header .nav-tier-list');
  if (list) {
    list.textContent = '';
    for (const item of visible) {
      const href = safeUrl(item.href) ?? '/';
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = href;
      a.className = 'nav-tier-link';
      a.textContent = item.label.trim();

      if (typeof item.badge === 'string' && item.badge.trim()) {
        const badge = document.createElement('span');
        badge.textContent = item.badge.trim();
        badge.style.cssText =
          'margin-left: 6px; font-size: 9px; letter-spacing: 0.12em; padding: 2px 5px; background: #111111; color: #ffffff; vertical-align: middle;';
        a.appendChild(badge);
      }

      li.appendChild(a);
      list.appendChild(li);
    }
  }

  // Unified single source of truth: drive Side / Mobile Drawer from the exact same visible links
  const drawerRaw = navigation.header_drawer as { services?: Array<{ label?: string; href?: string }> } | undefined;
  const services = Array.isArray(drawerRaw?.services)
    ? drawerRaw!.services.filter((s) => typeof s?.label === 'string' && s.label.trim())
    : [];
  renderSideDrawerList(visible, services);
}

function resolveDrawerThumbFallback(label: string, href: string): string {
  const key = `${label} ${href}`.toLowerCase();
  if (key.includes('new')) return '/images/style-2-model.jpg';
  if (key.includes('overcoat') || key.includes('coat') || key.includes('outerwear')) return '/images/category-cappotti.jpg';
  if (key.includes('women') || key.includes('clothing') || key.includes('dress')) return '/images/bordeaux-dress-model.jpg';
  if (key.includes('tailor') || key.includes('suit')) return '/images/news-1-model.jpg';
  if (key.includes('knit') || key.includes('sweater')) return '/images/category-maglieria.jpg';
  if (key.includes('shirt') || key.includes('men')) return '/images/category-shirts.jpg';
  if (key.includes('trouser') || key.includes('pant')) return '/images/category-pantaloni.jpg';
  if (key.includes('foot') || key.includes('shoe') || key.includes('scarpe')) return '/images/category-scarpe.jpg';
  if (key.includes('accessor') || key.includes('fabric') || key.includes('mastery')) return '/images/category-accessori.jpg';
  return '/hero-banner.jpg';
}

function buildArrowChevronSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', '9 18 15 12 9 6');
  svg.appendChild(poly);
  return svg;
}

// ─── 4. SIDE / MOBILE NAVIGATION DRAWER (LEGACY FALLBACK WHEN UNIFIED LIST EMPTY) ─
function applyDrawerNavigation(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  // If unified header_primary already rendered into #side-drawer .drawer-menu-list, keep unified items authoritative
  const existingMenuList = document.querySelector<HTMLElement>('#side-drawer .drawer-menu-list');
  if (existingMenuList?.dataset.unifiedFrom === 'header_primary') return;

  const drawerData = navigation.header_drawer as
    | {
      collections?: Array<{ label?: string; href?: string; image?: string }>;
      services?: Array<{ label?: string; href?: string }>;
    }
    | undefined;
  if (!drawerData || typeof drawerData !== 'object') return;

  const closeDrawer = () => {
    const toggle = document.getElementById('nav-toggle') as HTMLInputElement | null;
    if (toggle) {
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change'));
    }
  };

  const collections = Array.isArray(drawerData.collections)
    ? drawerData.collections.filter((i) => typeof i?.label === 'string' && i.label.trim())
    : [];
  const services = Array.isArray(drawerData.services)
    ? drawerData.services.filter((i) => typeof i?.label === 'string' && i.label.trim())
    : [];

  if (existingMenuList && (collections.length > 0 || services.length > 0)) {
    renderSideDrawerList(collections, services);
    return;
  }

  // Legacy selector fallback if older drawer containers exist
  if (collections.length > 0) {
    const mainWrap = document.querySelector<HTMLElement>('#side-drawer .drawer-links-main');
    if (mainWrap) {
      mainWrap.textContent = '';
      for (const item of collections) {
        const a = document.createElement('a');
        a.href = safeUrl(item.href) ?? '/categories';
        a.className = 'drawer-link-serif';
        const span = document.createElement('span');
        span.textContent = item.label!.trim();
        a.appendChild(span);
        a.addEventListener('click', closeDrawer);
        mainWrap.appendChild(a);
      }
    }
  }

  if (services.length > 0) {
    const subWrap = document.querySelector<HTMLElement>('#side-drawer .drawer-links-sub');
    if (subWrap) {
      subWrap.textContent = '';
      for (const item of services) {
        const a = document.createElement('a');
        a.href = safeUrl(item.href) ?? '/contact';
        a.className = 'drawer-link-sans';
        a.textContent = item.label!.trim();
        a.addEventListener('click', closeDrawer);
        subWrap.appendChild(a);
      }
    }
  }
}

// ─── 5. FOOTER COLUMNS & NEWSLETTER ──────────────────────────────────────────
function applyFooterNavigation(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  const footerData = navigation.footer_columns as
    | {
      columns?: Array<{ id?: string; title?: string; links?: Array<{ label?: string; href?: string }> }>;
      newsletter?: {
        enabled?: boolean;
        heading?: string;
        description?: string;
        placeholder?: string;
      };
    }
    | undefined;
  if (!footerData || typeof footerData !== 'object') return;

  const grid = document.querySelector<HTMLElement>('#footer .footer-top-grid');
  const newsletterCol = document.querySelector<HTMLElement>('#footer .footer-col-newsletter');

  if (grid && Array.isArray(footerData.columns) && footerData.columns.length > 0) {
    // Remove existing static nav columns while preserving the Newsletter column
    grid.querySelectorAll('.footer-col-nav').forEach((el) => el.remove());

    for (const col of footerData.columns) {
      if (!col || (!col.title && (!Array.isArray(col.links) || col.links.length === 0))) continue;
      const colDiv = document.createElement('div');
      colDiv.className = 'footer-col footer-col-nav';

      if (col.title?.trim()) {
        const h4 = document.createElement('h4');
        h4.className = 'footer-col-title';
        h4.textContent = col.title.trim();
        colDiv.appendChild(h4);
      }

      const ul = document.createElement('ul');
      ul.className = 'footer-link-list';

      for (const link of col.links ?? []) {
        if (!link?.label?.trim()) continue;
        const li = document.createElement('li');
        const href = (link.href ?? '').trim();

        if (href === '#search') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'footer-link footer-search-trigger';
          btn.textContent = link.label.trim();
          btn.addEventListener('click', () => window.dispatchEvent(new CustomEvent('open-search-modal')));
          li.appendChild(btn);
        } else if (href === '#cookie-preferences') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'footer-link footer-consent-trigger';
          btn.textContent = link.label.trim();
          btn.addEventListener('click', () => window.dispatchEvent(new CustomEvent('dd:open-consent-preferences')));
          li.appendChild(btn);
        } else {
          const a = document.createElement('a');
          a.href = safeUrl(href) ?? '/';
          a.className = 'footer-link';
          a.textContent = link.label.trim();
          li.appendChild(a);
        }
        ul.appendChild(li);
      }

      colDiv.appendChild(ul);
      if (newsletterCol) {
        grid.insertBefore(colDiv, newsletterCol);
      } else {
        grid.appendChild(colDiv);
      }
    }
  }

  if (footerData.newsletter && newsletterCol) {
    const nl = footerData.newsletter as {
      enabled?: boolean;
      heading?: string;
      description?: string;
      placeholder?: string;
      successMessage?: string;
    };
    newsletterCol.style.display = nl.enabled === false ? 'none' : '';
    if (typeof nl.heading === 'string' && nl.heading.trim()) {
      const h = newsletterCol.querySelector<HTMLElement>('.footer-heading-newsletter');
      if (h) h.textContent = nl.heading.trim();
    }
    if (typeof nl.description === 'string' && nl.description.trim()) {
      const p = newsletterCol.querySelector<HTMLElement>('.footer-text-newsletter');
      if (p) p.textContent = nl.description.trim();
    }
    if (typeof nl.placeholder === 'string' && nl.placeholder.trim()) {
      const inp = newsletterCol.querySelector<HTMLInputElement>('#newsletter-email');
      if (inp) inp.placeholder = nl.placeholder.trim();
    }
    if (typeof nl.successMessage === 'string' && nl.successMessage.trim()) {
      const form = newsletterCol.querySelector<HTMLFormElement>('#newsletter-form');
      if (form) form.dataset.successMessage = nl.successMessage.trim();
    }
  }
}

function applyCookieBanner(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  const cookie = navigation.cookie_banner as Record<string, unknown> | undefined;
  if (!cookie || typeof cookie !== 'object') return;
  (window as unknown as { __ddCookieBannerCms?: Record<string, unknown> }).__ddCookieBannerCms = cookie;
  window.dispatchEvent(new CustomEvent('dd:cookie-cms-update', { detail: cookie }));
}

function applyPaymentBadges(storeConfig: Record<string, unknown> | undefined) {
  if (!storeConfig || typeof storeConfig !== 'object') return;
  const toggleBadge = (key: string, visible: boolean) => {
    document.querySelectorAll<HTMLElement>(`[data-payment-badge="${key}"]`).forEach((el) => {
      el.classList.toggle('hidden', !visible);
    });
  };
  toggleBadge('cashfree', storeConfig.enableCashfree !== false);
  toggleBadge('razorpay', storeConfig.enableRazorpay === true);
  toggleBadge('cod', storeConfig.codEnabled === true);
}

function applyContactPage(contactPage: Record<string, unknown> | undefined) {
  if (!contactPage || typeof contactPage !== 'object') return;
  if (typeof contactPage.eyebrow === 'string' && contactPage.eyebrow.trim()) {
    const el = document.querySelector<HTMLElement>('[data-cms-contact-eyebrow]');
    if (el) el.textContent = contactPage.eyebrow.trim();
  }
  if (typeof contactPage.title === 'string' && contactPage.title.trim()) {
    const el = document.querySelector<HTMLElement>('[data-cms-contact-title]');
    if (el) el.textContent = contactPage.title.trim();
  }
  if (typeof contactPage.subtitle === 'string' && contactPage.subtitle.trim()) {
    const el = document.querySelector<HTMLElement>('[data-cms-contact-subtitle]');
    if (el) el.textContent = contactPage.subtitle.trim();
  }
}

function applyPdpConfig(pdpConfig: Record<string, unknown> | undefined) {
  if (!pdpConfig || typeof pdpConfig !== 'object') return;
  (window as unknown as { __ddPdpCms?: Record<string, unknown> }).__ddPdpCms = pdpConfig;
  window.dispatchEvent(new CustomEvent('dd:pdp-cms-update', { detail: pdpConfig }));

  if (typeof pdpConfig.styleItWithHeading === 'string' && pdpConfig.styleItWithHeading.trim()) {
    const el = document.getElementById('style-it-with-title');
    if (el) el.textContent = pdpConfig.styleItWithHeading.trim();
  }
  if (typeof pdpConfig.relatedHeading === 'string' && pdpConfig.relatedHeading.trim()) {
    const el = document.getElementById('related-products-title');
    if (el) el.textContent = pdpConfig.relatedHeading.trim();
  }
  if (typeof pdpConfig.originBadgeText === 'string' && pdpConfig.originBadgeText.trim()) {
    document.querySelectorAll<HTMLElement>('[data-brand-origin-badge]').forEach((el) => {
      el.textContent = String(pdpConfig.originBadgeText).trim();
    });
  }
  if (typeof pdpConfig.showOriginBadge === 'boolean') {
    document.querySelectorAll<HTMLElement>('[data-brand-origin-badge]').forEach((el) => {
      el.style.display = pdpConfig.showOriginBadge === false ? 'none' : '';
    });
  }
}

// ─── 6. HOMEPAGE HERO, CAROUSELS, CATEGORY GRID & EDITORIAL DUO ──────────────
function applyHomepageSections(
  sections: CmsSectionPayload[] | undefined,
  liveCategories?: Array<Record<string, unknown>>,
  liveCollections?: Array<Record<string, unknown>>,
) {
  if (window.location.pathname !== '/' && window.location.pathname !== '') return;
  if (!sections || !Array.isArray(sections)) return;

  // A. Primary Hero Banner (Videos / Images / Hybrid Display Modes)
  const hero = Array.isArray(sections) ? sections.find((s) => (s.sectionType ?? s.section_type) === 'hero_banner') : null;
  if (hero) {
    const props = hero.props ?? hero.config_json ?? {};
    const rawMode = typeof props.heroMode === 'string' ? props.heroMode.trim().toLowerCase() : '';
    const sanitizedMode =
      rawMode === 'videos' || rawMode === 'images' || rawMode === 'hybrid' ? rawMode : undefined;
    const sanitizedHeroVideos = Array.isArray(props.heroVideos)
      ? (props.heroVideos as Array<Record<string, unknown>>)
        .map((v) => ({
          url: safeUrl(v?.url) ?? '',
          poster: safeUrl(v?.poster) ?? undefined,
          title: typeof v?.title === 'string' ? v.title.trim() : undefined,
        }))
        .filter((v) => Boolean(v.url))
      : undefined;
    const rawSlideSec = Number(props.slideDurationSec);
    const sanitizedHero: Record<string, unknown> = {
      ...props,
      heroMode: sanitizedMode,
      heroVideos: sanitizedHeroVideos,
      slideDurationSec: Number.isFinite(rawSlideSec) ? Math.max(2, Math.min(30, rawSlideSec)) : undefined,
      desktopImage: safeUrl(props.desktopImage) ?? undefined,
      mobileImage: safeUrl(props.mobileImage) ?? undefined,
      imageUrl: safeUrl(props.imageUrl) ?? undefined,
      videoUrl: props.videoUrl === '' ? '' : (safeUrl(props.videoUrl) ?? undefined),
      ctaUrl: safeUrl(props.ctaUrl) ?? undefined,
      secondaryCtaUrl: safeUrl(props.secondaryCtaUrl) ?? undefined,
      runwayLooks: Array.isArray(props.runwayLooks)
        ? (props.runwayLooks as Array<Record<string, unknown>>)
          .map((l) => ({
            ...l,
            image: safeUrl(l.image) ?? '',
            ctaUrl: safeUrl(l.ctaUrl) ?? '/collections',
          }))
          .filter((l) => Boolean(l.image))
        : undefined,
    };

    // Persist compact public hero media config (zero tokens/PII) so page refreshes paint immediately at 0ms
    try {
      const isPreview = window.location.search.indexOf('dd_preview=') !== -1;
      if (!isPreview) {
        window.localStorage.setItem(
          'dd_published_hero_v1',
          JSON.stringify({
            heroMode: sanitizedHero.heroMode,
            heroVideos: sanitizedHero.heroVideos,
            videoUrl: sanitizedHero.videoUrl,
            runwayLooks: sanitizedHero.runwayLooks,
            desktopImage: sanitizedHero.desktopImage,
            slideDurationSec: sanitizedHero.slideDurationSec,
            focalX: sanitizedHero.focalX,
            focalY: sanitizedHero.focalY,
            overlayOpacity: sanitizedHero.overlayOpacity,
            overlayColor: sanitizedHero.overlayColor,
            headline: sanitizedHero.headline,
            description: sanitizedHero.description,
            tagline: sanitizedHero.tagline,
            ctaLabel: sanitizedHero.ctaLabel,
            ctaUrl: sanitizedHero.ctaUrl,
          }),
        );
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }

    // Hydrate React HeroRunwayExperience cleanly via window cache + CustomEvent
    (window as unknown as { __ddHeroCms?: Record<string, unknown> }).__ddHeroCms = sanitizedHero;
    window.dispatchEvent(new CustomEvent('dd:hero-cms-update', { detail: sanitizedHero }));
  } else {
    window.dispatchEvent(new CustomEvent('dd:hero-cms-fallback'));
  }

  // B. Product Carousels (Our Best Sellers, New Arrival & Custom Studio Carousels) full live CMS hydration
  const carousels = sections.filter((s) => (s.sectionType ?? s.section_type) === 'product_carousel');
  if (carousels.length > 0) {
    const carouselMap: Record<string, Record<string, unknown>> = {};
    let mappedMastery = false;
    let mappedNewArrival = false;
    carousels.forEach((car, index) => {
      const props = (car.props ?? car.config_json ?? {}) as Record<string, unknown>;
      const rawKey = String(car.sectionKey ?? car.section_key ?? '').toLowerCase();
      const rawSecId = String(props.sectionId ?? '').toLowerCase();
      const isBuiltInMastery =
        !mappedMastery &&
        (rawKey === 'mastery' || rawSecId === 'mastery' || (!rawSecId.startsWith('carousel-') && props.sectionGroup === 'mastery'));
      const isBuiltInNewArrival =
        !isBuiltInMastery &&
        !mappedNewArrival &&
        (rawKey === 'new-collection' || rawSecId === 'new-collection' || (!rawSecId.startsWith('carousel-') && (props.sectionGroup === 'style_space' || props.sectionGroup === 'new-arrival')));

      let targetId: string;
      if (isBuiltInMastery) {
        mappedMastery = true;
        targetId = 'best-sellers';
      } else if (isBuiltInNewArrival) {
        mappedNewArrival = true;
        targetId = 'new-arrival';
      } else {
        targetId = String(props.sectionId || car.sectionKey || car.section_key || `carousel-${index}`);
      }

      const mappedProps = {
        ...props,
        ctaUrl: safeUrl(props.ctaUrl) ?? undefined,
      };
      carouselMap[targetId] = mappedProps;
      if (targetId === 'best-sellers') {
        carouselMap['thread-of-mastery'] = mappedProps;
      }

      const secEl =
        targetId === 'best-sellers'
          ? (document.getElementById('best-sellers') || document.getElementById('thread-of-mastery'))
          : document.getElementById(targetId);
      if (!secEl) return;
      if (typeof props.title === 'string' && props.title.trim()) {
        const h2 = secEl.querySelector<HTMLElement>('h2');
        if (h2) h2.textContent = props.title.trim();
      }
      const ctaUrl = safeUrl(props.ctaUrl);
      if (ctaUrl && ctaUrl !== '/categories') {
        const link = secEl.querySelector<HTMLAnchorElement>('a.mastery-view-all');
        if (link) {
          link.href = ctaUrl;
          if (typeof props.ctaLabel === 'string' && props.ctaLabel.trim()) {
            link.textContent = props.ctaLabel.trim();
          }
        }
      } else if (typeof props.ctaLabel === 'string' && props.ctaLabel.trim()) {
        const link = secEl.querySelector<HTMLAnchorElement>('a.mastery-view-all');
        if (link) link.textContent = props.ctaLabel.trim();
      }
    });
    (window as unknown as { __ddCarouselsCms?: Record<string, Record<string, unknown>> }).__ddCarouselsCms = carouselMap;
    window.dispatchEvent(new CustomEvent('dd:carousel-cms-update', { detail: carouselMap }));
  }

  // C. Big Editorial Grid — Curated Collections (live-synced from Admin -> Collections; honors custom Visual Studio items only when explicitly configured with non-legacy links)
  const catGrid = Array.isArray(sections) ? sections.find((s) => (s.sectionType ?? s.section_type) === 'category_grid') : null;
  const customItems = catGrid ? ((catGrid.props ?? catGrid.config_json ?? {}).items as any[]) : null;
  const hasLegacyCategoryOnlyItems =
    Array.isArray(customItems) &&
    customItems.length > 0 &&
    customItems.every((it) => typeof it?.href === 'string' && it.href.startsWith('/categories/'));

  const items: Array<{
    title?: string;
    eyebrow?: string;
    subtitle?: string;
    href?: string;
    desktopImage?: string;
    mobileImage?: string;
    focalX?: number;
    focalY?: number;
  }> = Array.isArray(customItems) && customItems.length > 0 && !hasLegacyCategoryOnlyItems
      ? customItems
      : Array.isArray(liveCollections) && liveCollections.length > 0
        ? liveCollections.slice(0, 6).map((col) => ({
          title: String(col.title || ''),
          eyebrow: String(col.eyebrow || ''),
          subtitle: String(col.description || col.eyebrow || ''),
          href: `/collections/${String(col.slug || col.id || '').replace(/^\/collections\//, '')}`,
          desktopImage: safeUrl(col.heroImage || col.hero_image) ?? '/images/category-abiti.jpg',
          mobileImage: safeUrl(col.mobileImage || col.mobile_image || col.heroImage || col.hero_image) ?? '/images/category-abiti.jpg',
          focalX: typeof col.focalX === 'number' ? col.focalX : typeof col.focal_x === 'number' ? col.focal_x : undefined,
          focalY: typeof col.focalY === 'number' ? col.focalY : typeof col.focal_y === 'number' ? col.focal_y : undefined,
        }))
        : Array.isArray(liveCategories) && liveCategories.length > 0
          ? liveCategories.slice(0, 6).map((cat) => ({
            title: String(cat.title || cat.heroTitle || cat.name || ''),
            subtitle: String(cat.subtitle || cat.tagline || ''),
            href: safeUrl(cat.route) ?? `/categories/${cat.slug || cat.id}`,
            desktopImage: safeUrl(cat.imageUrl || cat.image) ?? '/images/category-abiti.jpg',
            mobileImage: safeUrl(cat.mobileImage || cat.imageUrl || cat.image) ?? '/images/category-abiti.jpg',
            focalX: typeof cat.focalX === 'number' ? cat.focalX : typeof cat.focal_x === 'number' ? cat.focal_x : undefined,
            focalY: typeof cat.focalY === 'number' ? cat.focalY : typeof cat.focal_y === 'number' ? cat.focal_y : undefined,
          }))
          : [];

  const gridEl = document.querySelector<HTMLElement>('#categories .editorial-categories-grid');
  if (gridEl && items.length > 0) {
    const isMobile = window.matchMedia('(max-width: 640px)').matches;
    gridEl.textContent = '';
    for (const item of items) {
      if (!item?.title?.trim()) continue;
      const a = document.createElement('a');
      a.href = safeUrl(item.href) ?? '/collections';
      a.className = 'editorial-category-card';
      a.setAttribute('aria-label', item.title.trim());

      const wrap = document.createElement('div');
      wrap.className = 'category-image-wrap';

      const img = document.createElement('img');
      img.src = safeUrl(isMobile ? item.mobileImage || item.desktopImage : item.desktopImage) ?? '/images/category-abiti.jpg';
      img.alt = item.subtitle?.trim() || item.title.trim();
      img.className = 'category-bg-img';
      img.loading = 'lazy';
      img.width = 762;
      img.height = 762;
      if (typeof item.focalX === 'number' && Number.isFinite(item.focalX) && typeof item.focalY === 'number' && Number.isFinite(item.focalY)) {
        const fx = Math.max(0, Math.min(100, item.focalX));
        const fy = Math.max(0, Math.min(100, item.focalY));
        img.style.objectPosition = `${fx}% ${fy}%`;
      }
      wrap.appendChild(img);

      const grad = document.createElement('div');
      grad.className = 'category-gradient-overlay';
      grad.setAttribute('aria-hidden', 'true');
      wrap.appendChild(grad);
      a.appendChild(wrap);

      const overlay = document.createElement('div');
      overlay.className = 'category-content-overlay image-text image-text-left';
      const h2 = document.createElement('h2');
      h2.className = 'category-headline image-text-title';
      h2.textContent = item.title.trim();
      overlay.appendChild(h2);
      a.appendChild(overlay);

      gridEl.appendChild(a);
    }
  }

  // D. Live Section Ordering, Show/Hide Visibility & Dynamic Custom Sections (100% WYSIWYG parity with Admin Visual Studio)
  const mainContent = document.getElementById('main-content');
  if (mainContent) {
    mainContent.style.display = 'flex';
    mainContent.style.flexDirection = 'column';
    mainContent.querySelectorAll('.dd-dynamic-cms-section, #editorial-duo, #bottom-categories').forEach((el) => el.remove());

    const orderedSections = [...sections]
      .map((s, idx) => ({ s, idx }))
      .sort((a, b) => {
        const ao = Number(a.s.sortOrder ?? a.s.sort_order ?? a.idx + 1);
        const bo = Number(b.s.sortOrder ?? b.s.sort_order ?? b.idx + 1);
        return ao !== bo ? ao - bo : a.idx - b.idx;
      })
      .map((x) => x.s);

    const heroWrap = document.getElementById('hero');
    const catWrap = document.getElementById('categories');
    const masteryWrap =
      mainContent.querySelector<HTMLElement>('[data-home-section="mastery"]') ||
      document.getElementById('best-sellers') ||
      document.getElementById('thread-of-mastery');
    const newArrivalWrap =
      mainContent.querySelector<HTMLElement>('[data-home-section="new-collection"]') ||
      document.getElementById('new-arrival');
    const styleWrap = document.getElementById('latest-news');

    const shownBuiltIns = new Set<HTMLElement>();
    let shownMasteryCarousel = false;
    let shownNewArrivalCarousel = false;

    orderedSections.forEach((sec, orderedIdx) => {
      const orderNum = orderedIdx + 1;
      const type = sec.sectionType ?? sec.section_type ?? '';
      const key = String(sec.sectionKey ?? sec.section_key ?? '').toLowerCase();
      const props = (sec.props ?? sec.config_json ?? {}) as Record<string, unknown>;

      if (type === 'hero_banner' && heroWrap) {
        heroWrap.style.display = '';
        heroWrap.style.order = String(orderNum);
        shownBuiltIns.add(heroWrap);
        return;
      }

      if (type === 'category_grid' && catWrap) {
        catWrap.style.display = '';
        catWrap.style.order = String(orderNum);
        shownBuiltIns.add(catWrap);
        return;
      }

      if (type === 'product_carousel') {
        const rawSecId = String(props.sectionId ?? '').toLowerCase();
        const isMastery =
          !shownMasteryCarousel &&
          (key === 'mastery' ||
            rawSecId === 'mastery' ||
            (!rawSecId.startsWith('carousel-') && props.sectionGroup === 'mastery'));
        const isNewArrival =
          !isMastery &&
          !shownNewArrivalCarousel &&
          (key === 'new-collection' ||
            rawSecId === 'new-collection' ||
            (!rawSecId.startsWith('carousel-') && (props.sectionGroup === 'style_space' || props.sectionGroup === 'new-arrival')));

        if (isMastery && masteryWrap) {
          shownMasteryCarousel = true;
          masteryWrap.style.display = '';
          masteryWrap.style.order = String(orderNum);
          shownBuiltIns.add(masteryWrap);
          return;
        }
        if (isNewArrival && newArrivalWrap) {
          shownNewArrivalCarousel = true;
          newArrivalWrap.style.display = '';
          newArrivalWrap.style.order = String(orderNum);
          shownBuiltIns.add(newArrivalWrap);
          return;
        }

        // Dynamic additional Product Carousel added in Admin Visual Studio (renders pinned products, group, or default catalog)
        const pinnedIds = Array.isArray(props.productIds) ? props.productIds.map(String).filter(Boolean) : [];
        const customGroup = typeof props.sectionGroup === 'string' ? props.sectionGroup.trim() : '';

        const dynSec = document.createElement('section');
        dynSec.className = 'dd-dynamic-cms-section mastery-section';
        dynSec.id = String(props.sectionId || sec.sectionKey || sec.section_key || `carousel-${orderedIdx}`);
        dynSec.style.order = String(orderNum);

        const container = document.createElement('div');
        container.className = 'container mastery-container';
        const headerRow = document.createElement('div');
        headerRow.className = 'mastery-header-row';
        const titleWrap = document.createElement('div');
        titleWrap.className = 'mastery-title-wrap';
        const h2 = document.createElement('h2');
        h2.className = 'mastery-heading';
        h2.textContent = (typeof props.title === 'string' && props.title.trim()) || sec.title || 'Featured Collection';
        titleWrap.appendChild(h2);
        headerRow.appendChild(titleWrap);

        const viewAll = document.createElement('a');
        viewAll.className = 'mastery-view-all';
        viewAll.href = safeUrl(props.ctaUrl) ?? '/collections';
        viewAll.textContent = (typeof props.ctaLabel === 'string' && props.ctaLabel.trim()) || 'SHOP ALL';
        headerRow.appendChild(viewAll);
        container.appendChild(headerRow);

        const track = document.createElement('div');
        track.className = 'mastery-carousel-track product-list__inner product-list__inner--scroller hide-scrollbar';
        track.style.overflowX = 'auto';
        container.appendChild(track);
        dynSec.appendChild(container);
        mainContent.appendChild(dynSec);

        const limitCount = Math.max(1, Math.min(24, Number(props.limit ?? 12) || 12));
        fetch('/api/products?limit=48', { credentials: 'omit' })
          .then((r) => (r.ok ? r.json() : null))
          .then((pJson: { success?: boolean; data?: { items?: Array<Record<string, unknown>> } } | null) => {
            const allItems = Array.isArray(pJson?.data?.items) ? pJson!.data!.items! : [];
            const rawMatched =
              pinnedIds.length > 0
                ? allItems.filter((p) => pinnedIds.includes(String(p.id || '')) || pinnedIds.includes(String(p.slug || '')))
                : customGroup
                  ? allItems.filter((p) => String(p.sectionGroup || p.section_group || '') === customGroup)
                  : allItems;
            const isItemInStock = (p: Record<string, unknown>) => {
              if (String(p.badge || '').trim().toUpperCase() === 'SOLD OUT') return false;
              const vars = Array.isArray(p.variants) ? (p.variants as Array<Record<string, unknown>>) : [];
              if (vars.length > 0) return vars.some((v) => v.inStock !== false);
              return true;
            };
            const matched = [...rawMatched.filter(isItemInStock), ...rawMatched.filter((p) => !isItemInStock(p))].slice(0, limitCount);
            if (matched.length === 0) {
              dynSec.remove();
              return;
            }
            for (const prod of matched) {
              const card = document.createElement('article');
              card.className = 'mastery-product-card product-item';
              const imgBox = document.createElement('div');
              imgBox.className = 'mastery-image-box';
              const link = document.createElement('a');
              link.className = 'mastery-image-link';
              link.href = `/products/${encodeURIComponent(String(prod.slug || prod.id || ''))}`;
              const img = document.createElement('img');
              img.className = 'mastery-product-img product-item__primary-image';
              img.src = safeUrl(prod.defaultImg || prod.default_img || prod.imageUrl) ?? '/images/mastery-1-product.jpg';
              img.alt = String(prod.title || '');
              img.loading = 'lazy';
              link.appendChild(img);
              imgBox.appendChild(link);

              const pricePaise = Number(prod.pricePaise ?? prod.price_paise ?? 0);
              const comparePaise = Number(prod.comparePaise ?? prod.compare_paise ?? 0);
              const offerPct =
                comparePaise > 0 && pricePaise > 0 && comparePaise > pricePaise
                  ? Math.round(((comparePaise - pricePaise) / comparePaise) * 100)
                  : 0;
              if (offerPct >= 1 && offerPct < 100) {
                const cornerPill = document.createElement('span');
                cornerPill.textContent = `${offerPct}% off`;
                cornerPill.style.cssText =
                  'position:absolute;top:10px;left:10px;z-index:3;background:#000;color:#fff;border-radius:9999px;padding:4px 10px;font-size:11px;font-weight:700;line-height:1;letter-spacing:0.01em;pointer-events:none;';
                imgBox.appendChild(cornerPill);
              }
              card.appendChild(imgBox);

              const info = document.createElement('div');
              info.className = 'mastery-info-box product-item-meta';
              const titleLink = document.createElement('a');
              titleLink.className = 'product-item-meta__title';
              titleLink.href = link.href;
              titleLink.textContent = String(prod.title || '');
              info.appendChild(titleLink);

              const priceEl = document.createElement('div');
              priceEl.className = 'mastery-item-price price';
              priceEl.style.cssText = 'display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:6px;';
              const saleSpan = document.createElement('span');
              saleSpan.textContent = String(prod.price || '');
              priceEl.appendChild(saleSpan);

              const compareStr =
                typeof prod.comparePrice === 'string' && prod.comparePrice.trim()
                  ? prod.comparePrice.trim()
                  : comparePaise > pricePaise
                    ? `₹ ${(comparePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : '';
              if (compareStr && offerPct >= 1) {
                const mrpSpan = document.createElement('span');
                mrpSpan.textContent = compareStr;
                mrpSpan.style.cssText = 'font-size:12px;text-decoration:line-through;color:#a3a3a3;font-weight:400;';
                priceEl.appendChild(mrpSpan);
              }
              info.appendChild(priceEl);
              card.appendChild(info);
              track.appendChild(card);
            }
          })
          .catch(() => {
            dynSec.remove();
          });
        return;
      }

      if (type === 'style_layering') {
        if (styleWrap) {
          styleWrap.style.display = '';
          styleWrap.style.order = String(orderNum);
          shownBuiltIns.add(styleWrap);
        }
        const styleProps = { ...props };
        if (typeof styleProps.ctaLabel !== 'string' || !styleProps.ctaLabel.trim()) {
          styleProps.ctaLabel = 'SHOP ALL';
        }
        if (typeof styleProps.ctaUrl !== 'string' || !styleProps.ctaUrl.trim() || styleProps.ctaUrl.trim() === '/categories') {
          styleProps.ctaUrl = '/collections';
        }
        (window as unknown as { __ddStyleLayeringCms?: Record<string, unknown> }).__ddStyleLayeringCms = styleProps;
        window.dispatchEvent(new CustomEvent('dd:style-layering-cms-update', { detail: styleProps }));
        return;
      }

      if (type === 'editorial_duo') {
        const duoItems = Array.isArray(props.items)
          ? (props.items as Array<{
            eyebrow?: string;
            title?: string;
            description?: string;
            ctaLabel?: string;
            href?: string;
            desktopImage?: string;
            mobileImage?: string;
            focalX?: number;
            focalY?: number;
          }>).filter((it) => it && typeof it.title === 'string' && it.title.trim())
          : [];
        if (duoItems.length === 0) return;

        const isMobile = window.matchMedia('(max-width: 640px)').matches;
        const duoSec = document.createElement('section');
        duoSec.id = 'editorial-duo';
        duoSec.className = 'dd-dynamic-cms-section editorial-categories-section editorial-bottom-duo';
        duoSec.style.order = String(orderNum);
        duoSec.setAttribute('aria-label', typeof props.heading === 'string' && props.heading.trim() ? props.heading.trim() : 'Editorial Features');

        const container = document.createElement('div');
        container.className = 'editorial-categories-container';

        const grid = document.createElement('div');
        grid.className = 'editorial-categories-grid';
        grid.style.gridTemplateColumns = isMobile
          ? '1fr'
          : `repeat(${Math.min(2, duoItems.length)}, minmax(0, 1fr))`;

        for (const item of duoItems) {
          const a = document.createElement('a');
          a.href = safeUrl(item.href) ?? '/collections';
          a.className = 'editorial-category-card';
          a.setAttribute('aria-label', item.title!.trim());

          const wrap = document.createElement('div');
          wrap.className = 'category-image-wrap';

          const img = document.createElement('img');
          img.src = safeUrl(isMobile ? item.mobileImage || item.desktopImage : item.desktopImage) ?? '/images/category-scarpe.jpg';
          img.alt = item.description?.trim() || item.title!.trim();
          img.className = 'category-bg-img';
          img.loading = 'lazy';
          img.width = 762;
          img.height = 762;
          if (typeof item.focalX === 'number' && Number.isFinite(item.focalX) && typeof item.focalY === 'number' && Number.isFinite(item.focalY)) {
            const fx = Math.max(0, Math.min(100, item.focalX));
            const fy = Math.max(0, Math.min(100, item.focalY));
            img.style.objectPosition = `${fx}% ${fy}%`;
          }
          wrap.appendChild(img);

          const grad = document.createElement('div');
          grad.className = 'category-gradient-overlay';
          grad.setAttribute('aria-hidden', 'true');
          wrap.appendChild(grad);
          a.appendChild(wrap);

          const overlay = document.createElement('div');
          overlay.className = 'category-content-overlay image-text image-text-left';
          if (typeof item.eyebrow === 'string' && item.eyebrow.trim()) {
            const eb = document.createElement('span');
            eb.className = 'block text-[10px] uppercase tracking-[0.22em] text-white/80 mb-1';
            eb.textContent = item.eyebrow.trim();
            overlay.appendChild(eb);
          }
          const h2 = document.createElement('h2');
          h2.className = 'category-headline image-text-title';
          h2.textContent = item.title!.trim();
          overlay.appendChild(h2);
          a.appendChild(overlay);

          grid.appendChild(a);
        }

        container.appendChild(grid);
        duoSec.appendChild(container);
        mainContent.appendChild(duoSec);
        return;
      }

      if (type === 'announcement') {
        if (typeof props.text !== 'string' || !props.text.trim()) return;
        const div = document.createElement('div');
        div.className = 'dd-dynamic-cms-section';
        div.style.cssText =
          'width: 100%; padding: 18px 24px; text-align: center; font-size: 12px; letter-spacing: 0.18em; text-transform: uppercase;';
        div.style.order = String(orderNum);
        div.style.backgroundColor = sanitizeCssColor(props.bgColor) ?? '#111111';
        div.style.color = sanitizeCssColor(props.textColor) ?? '#ffffff';
        const linkUrl = safeUrl(props.linkUrl);
        if (linkUrl) {
          const a = document.createElement('a');
          a.href = linkUrl;
          a.textContent = props.text.trim();
          a.style.cssText = 'color: inherit; text-decoration: none;';
          div.appendChild(a);
        } else {
          div.textContent = props.text.trim();
        }
        mainContent.appendChild(div);
        return;
      }

      if (type === 'newsletter_cta') {
        const headline = typeof props.headline === 'string' ? props.headline.trim() : '';
        if (!headline) return;
        const strip = document.createElement('section');
        strip.className = 'dd-dynamic-cms-section';
        strip.style.cssText = 'max-width: 1200px; margin: 48px auto; padding: 48px 24px; text-align: center; border-top: 1px solid #ebebeb; border-bottom: 1px solid #ebebeb;';
        strip.style.order = String(orderNum);
        const h3 = document.createElement('h3');
        h3.textContent = headline;
        h3.style.cssText = 'font-size: 24px; font-weight: 400; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 10px; color: #111;';
        strip.appendChild(h3);
        if (typeof props.subtext === 'string' && props.subtext.trim()) {
          const p = document.createElement('p');
          p.textContent = props.subtext.trim();
          p.style.cssText = 'font-size: 13px; color: #525252; max-width: 520px; margin: 0 auto 18px;';
          strip.appendChild(p);
        }
        const cta = document.createElement('a');
        cta.href = '#footer';
        cta.textContent = typeof props.buttonText === 'string' && props.buttonText.trim() ? props.buttonText.trim() : 'Subscribe';
        cta.style.cssText = 'display: inline-block; padding: 12px 28px; background: #111; color: #fff; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; text-decoration: none;';
        strip.appendChild(cta);
        mainContent.appendChild(strip);
      }
    });

    // Hide any built-in homepage section that the Admin explicitly hid or deleted in Visual Studio
    if (orderedSections.length > 0) {
      for (const builtIn of [heroWrap, catWrap, masteryWrap, newArrivalWrap, styleWrap]) {
        if (builtIn && !shownBuiltIns.has(builtIn)) {
          builtIn.style.display = 'none';
        }
      }
    }
  }
}

function mountPreviewBanner() {
  if (document.getElementById('dd-preview-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'dd-preview-banner';
  banner.style.cssText = `
    position: fixed;
    bottom: 16px;
    right: 16px;
    z-index: 9999;
    background: #141311;
    color: #f6f4ef;
    border: 1px solid #c5a572;
    border-radius: 999px;
    padding: 10px 18px;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    box-shadow: 0 12px 32px rgba(0,0,0,0.35);
    display: flex;
    align-items: center;
    gap: 12px;
  `;

  const label = document.createElement('span');
  label.textContent = 'Draft Preview Mode';
  const exit = document.createElement('a');
  exit.href = window.location.pathname;
  exit.textContent = 'Exit';
  exit.style.cssText = 'color: #c5a572; text-decoration: underline; font-weight: 600;';

  banner.appendChild(label);
  banner.appendChild(exit);
  document.body.appendChild(banner);
}

// ─── 7. LEGAL & EDITORIAL CMS DOCUMENT PAGES ─────────────────────────────────
function applyLegalDocument(sections: CmsSectionPayload[] | undefined) {
  const container = document.querySelector<HTMLElement>('[data-cms-page]');
  if (!container || !Array.isArray(sections)) return;
  const docSec = sections.find((s) => (s.sectionType ?? s.section_type) === 'legal_document');
  if (!docSec) return;
  const props = docSec.props ?? docSec.config_json ?? {};

  if (typeof props.eyebrow === 'string' && props.eyebrow.trim()) {
    const el = container.querySelector<HTMLElement>('[data-cms-eyebrow]');
    if (el) el.textContent = props.eyebrow.trim();
  }
  if (typeof props.heading === 'string' && props.heading.trim()) {
    const el = container.querySelector<HTMLElement>('[data-cms-heading]');
    if (el) el.textContent = props.heading.trim();
  }
  if (typeof props.effectiveDate === 'string' && props.effectiveDate.trim()) {
    const el = container.querySelector<HTMLElement>('[data-cms-effective]');
    if (el) el.textContent = props.effectiveDate.trim();
  }

  const clausesEl = container.querySelector<HTMLElement>('[data-cms-clauses]');
  const clauses = props.sections as Array<{ heading?: string; body?: string; id?: string }> | undefined;
  if (clausesEl && Array.isArray(clauses) && clauses.length > 0) {
    clausesEl.textContent = '';
    for (const c of clauses) {
      if (!c || (!c.heading && !c.body)) continue;
      const sec = document.createElement('section');
      sec.className = 'space-y-2.5 scroll-mt-28';
      if (typeof c.id === 'string' && c.id) sec.id = c.id;
      else if (typeof c.heading === 'string' && /return|refund|cancel/i.test(c.heading) && !document.getElementById('returns')) {
        sec.id = 'returns';
      } else if (typeof c.heading === 'string' && /shipping|dispatch|delivery/i.test(c.heading) && !document.getElementById('shipping')) {
        sec.id = 'shipping';
      }

      if (typeof c.heading === 'string' && c.heading.trim()) {
        const h2 = document.createElement('h2');
        h2.className = 'text-base font-serif text-neutral-900 uppercase tracking-wide font-medium';
        h2.textContent = c.heading.trim();
        sec.appendChild(h2);
      }
      if (typeof c.body === 'string' && c.body.trim()) {
        const p = document.createElement('p');
        p.textContent = c.body.trim();
        sec.appendChild(p);
      }
      clausesEl.appendChild(sec);
    }
  }
}

export async function hydrateLiveStorefront(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const previewToken = params.get('dd_preview');
    const cmsPageSlug = document.querySelector<HTMLElement>('[data-cms-page]')?.dataset.cmsPage;

    if (previewToken) {
      const res = await fetch(`/api/storefront/preview?token=${encodeURIComponent(previewToken)}`, {
        credentials: 'omit',
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        success?: boolean;
        data?: {
          brand?: Record<string, unknown>;
          navigation?: Record<string, unknown>;
          sections?: CmsSectionPayload[];
        };
      };
      if (json.success && json.data) {
        mountPreviewBanner();
        applyBrand(json.data.brand);
        applyAnnouncement(json.data.navigation);
        applyHeaderNavigation(json.data.navigation);
        applyDrawerNavigation(json.data.navigation);
        applyFooterNavigation(json.data.navigation);
        applyCookieBanner(json.data.navigation);
        applyHomepageSections(json.data.sections, (json.data as Record<string, unknown>).categories as Array<Record<string, unknown>> | undefined);
        applyLegalDocument(json.data.sections);
        if (Array.isArray(json.data.sections)) {
          const pdpSec = json.data.sections.find((s) => (s.sectionType ?? s.section_type) === 'pdp_template');
          if (pdpSec) {
            applyPdpConfig((pdpSec.props ?? pdpSec.config_json ?? {}) as Record<string, unknown>);
          }
          const contactSec = json.data.sections.find((s) => (s.sectionType ?? s.section_type) === 'contact_page');
          if (contactSec) {
            applyContactPage((contactSec.props ?? contactSec.config_json ?? {}) as Record<string, unknown>);
          }
        }
      }
      return;
    }

    const winWithPreload = window as unknown as {
      __ddPublishedPromise?: Promise<{ success?: boolean; data?: PublishedBundle } | null>;
    };
    let json: { success?: boolean; data?: PublishedBundle } | null = null;
    if (winWithPreload.__ddPublishedPromise) {
      json = await winWithPreload.__ddPublishedPromise;
      delete winWithPreload.__ddPublishedPromise;
    }
    if (!json) {
      const res = await fetch('/api/storefront/published', { credentials: 'omit' });
      if (res.ok) {
        json = (await res.json()) as { success?: boolean; data?: PublishedBundle };
      }
    }
    if (json) {
      if (json.success && json.data) {
        (window as unknown as { __ddPublishedBundle?: PublishedBundle }).__ddPublishedBundle = json.data;
        window.dispatchEvent(new CustomEvent('dd:storefront-bundle-ready', { detail: json.data }));
        applyBrand(json.data.brand);
        applyAnnouncement(json.data.navigation);
        applyHeaderNavigation(json.data.navigation);
        applyDrawerNavigation(json.data.navigation);
        applyFooterNavigation(json.data.navigation);
        applyCookieBanner(json.data.navigation);
        applyPaymentBadges(json.data.storeConfig);
        applyContactPage(json.data.contactPage);
        applyPdpConfig(json.data.pdpConfig);
        // Support BOTH top-level homepageSections (canonical) and nested homepage.sections
        const homeSecs = json.data.homepageSections ?? json.data.homepage?.sections;
        applyHomepageSections(homeSecs, json.data.categories, json.data.collections);
      } else {
        window.dispatchEvent(new CustomEvent('dd:hero-cms-fallback'));
      }
    } else {
      window.dispatchEvent(new CustomEvent('dd:hero-cms-fallback'));
    }

    if (cmsPageSlug) {
      const pageRes = await fetch(`/api/storefront/pages/${encodeURIComponent(cmsPageSlug)}`, {
        credentials: 'omit',
      });
      if (pageRes.ok) {
        const pageJson = (await pageRes.json()) as {
          success?: boolean;
          data?: {
            sections?: CmsSectionPayload[];
          };
        };
        if (pageJson.success && pageJson.data?.sections) {
          applyLegalDocument(pageJson.data.sections);
        }
      }
    }
  } catch {
    // Silent fail-safe: static pre-rendered luxury storefront remains untouched.
    window.dispatchEvent(new CustomEvent('dd:hero-cms-fallback'));
  }
}
