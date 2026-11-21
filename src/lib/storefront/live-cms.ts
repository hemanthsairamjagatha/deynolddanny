// src/lib/storefront/live-cms.ts
// Complete runtime hydration bridge for published Deynold Danny Commerce OS:
// Brand tokens & logos, Announcement Bar, Header Navigation, Side Drawer,
// Footer Columns & Newsletter, Homepage Hero / Carousels / Category Grid / Editorial Duo / Custom Sections,
// and Legal / About CMS pages (plus signed Draft Preview mode).

interface CmsSectionPayload {
  id?: string;
  sectionKey?: string;
  sectionType?: string;
  section_type?: string;
  title?: string;
  sortOrder?: number;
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
  coupons?: Array<{
    code?: string;
    discountType?: string;
    discountValue?: number;
    minOrderPaise?: number;
    maxDiscountPaise?: number | null;
    expiresAt?: string | null;
  }>;
  redirects?: Array<{ sourcePath?: string; source_path?: string; targetPath?: string; target_path?: string; statusCode?: number }>;
}

function safeUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  if (!trimmed.includes(':') && !trimmed.startsWith('//')) {
    return `/${trimmed.replace(/^\.?\//, '')}`;
  }
  return null;
}

// ─── 0. SEO & URL REDIRECTS ──────────────────────────────────────────────────
function applyRedirects(
  redirects?: Array<{ sourcePath?: string; source_path?: string; targetPath?: string; target_path?: string; statusCode?: number }>,
) {
  if (!Array.isArray(redirects) || redirects.length === 0 || typeof window === 'undefined') return;

  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const match = redirects.find((r) => {
    const src = String(r.sourcePath || r.source_path || '').replace(/\/+$/, '') || '/';
    return src.toLowerCase() === currentPath.toLowerCase();
  });

  const target = match ? (match.targetPath || match.target_path) : undefined;
  if (target && target !== currentPath) {
    const safeTarget = safeUrl(target);
    if (safeTarget) {
      window.location.replace(safeTarget);
      return;
    }
  }

  // Intercept and rewrite in-page links pointing to legacy source paths
  const redirectMap = new Map<string, string>();
  for (const r of redirects) {
    const src = String(r.sourcePath || r.source_path || '').replace(/\/+$/, '') || '/';
    const tgt = String(r.targetPath || r.target_path || '').trim();
    if (src && tgt && src !== tgt) {
      redirectMap.set(src.toLowerCase(), tgt);
    }
  }

  document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    try {
      const url = new URL(a.href, window.location.origin);
      if (url.origin === window.location.origin) {
        const cleanHref = (url.pathname.replace(/\/+$/, '') || '/').toLowerCase();
        const rewritten = redirectMap.get(cleanHref);
        if (rewritten) {
          a.href = rewritten;
        }
      }
    } catch {
      // Ignore invalid URLs
    }
  });
}

// ─── 1. BRAND IDENTITY & DESIGN TOKENS ───────────────────────────────────────
function applyBrand(brand: Record<string, unknown> | undefined) {
  if (!brand || typeof brand !== 'object') return;
  const root = document.documentElement;
  const colors = (brand.colors && typeof brand.colors === 'object' ? brand.colors : {}) as Record<string, unknown>;

  const primary = colors.primary ?? brand.primaryColor;
  if (typeof primary === 'string' && primary.trim()) {
    root.style.setProperty('--color-primary', primary.trim());
  }
  const secondary = colors.secondary;
  if (typeof secondary === 'string' && secondary.trim()) {
    root.style.setProperty('--color-secondary', secondary.trim());
  }
  const accent = colors.accent ?? brand.accentColor;
  if (typeof accent === 'string' && accent.trim()) {
    root.style.setProperty('--color-accent', accent.trim());
  }
  if (typeof colors.headerBg === 'string' && colors.headerBg.trim()) {
    const header = document.getElementById('header');
    if (header) header.style.backgroundColor = colors.headerBg.trim();
  }
  if (typeof colors.footerBg === 'string' && colors.footerBg.trim()) {
    const footer = document.getElementById('footer');
    if (footer) footer.style.setProperty('background-color', colors.footerBg.trim(), 'important');
  }

  // Live Typography (dynamically loads Google Font when changed from default Montserrat)
  const typography = (brand.typography && typeof brand.typography === 'object' ? brand.typography : null) as
    | { displayFont?: string; bodyFont?: string }
    | null;
  if (typography) {
    const fontsToLoad = Array.from(
      new Set([typography.displayFont, typography.bodyFont].filter((f): f is string => typeof f === 'string' && Boolean(f.trim()))),
    );
    for (const fontName of fontsToLoad) {
      const cleanFont = fontName.trim();
      if (cleanFont.toLowerCase() !== 'montserrat' && !document.getElementById(`dd-gfont-${cleanFont}`)) {
        const link = document.createElement('link');
        link.id = `dd-gfont-${cleanFont}`;
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(cleanFont)}:wght@300;400;500;600;700&display=swap`;
        document.head.appendChild(link);
      }
    }
    if (typography.displayFont?.trim()) {
      root.style.setProperty('--font-display', `'${typography.displayFont.trim()}', serif`);
    }
    if (typography.bodyFont?.trim()) {
      root.style.setProperty('--font-sans', `'${typography.bodyFont.trim()}', sans-serif`);
      document.body.style.fontFamily = `'${typography.bodyFont.trim()}', -apple-system, BlinkMacSystemFont, sans-serif`;
    }
  }

  // Contact & Atelier Identity hooks (Contact page + global)
  const setText = (sel: string, val: unknown) => {
    if (typeof val === 'string' && val.trim()) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        el.textContent = val.trim();
      });
    }
  };

  // Broadcast live brand identity to all interactive client islands (Hero, Header, PDP, Footer)
  (window as unknown as { __ddBrandCms?: Record<string, unknown> }).__ddBrandCms = brand;
  window.dispatchEvent(new CustomEvent('dd:brand-cms-update', { detail: brand }));

  setText('[data-brand-concierge-email]', brand.conciergeEmail);
  setText('[data-brand-concierge-phone]', brand.conciergePhone);
  setText('[data-brand-atelier-name]', brand.atelierName);
  setText('[data-brand-atelier-address]', brand.atelierAddress);
  setText('[data-brand-atelier-hours]', brand.atelierHours);
  setText('[data-brand-origin-badge]', brand.originBadgeText);
  setText('[data-brand-tagline]', brand.editorialTagline);
  setText('[data-brand-house-story]', brand.houseStory);
  setText('[data-brand-monogram]', brand.shortMark);
  setText('[data-brand-name]', brand.displayName);
  setText('[data-brand-business-name]', brand.businessName);
  setText('[data-brand-gstin]', brand.gstin);
  setText('[data-brand-cin]', brand.cin);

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
function applyAnnouncement(
  navigation: Record<string, unknown> | undefined,
  coupons?: Array<{
    code?: string;
    discountType?: string;
    discountValue?: number;
    minOrderPaise?: number;
    maxDiscountPaise?: number | null;
  }>,
) {
  const bar = navigation && typeof navigation === 'object'
    ? (navigation.announcement_bar as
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
        | undefined)
    : undefined;

  const existing = document.getElementById('dd-live-announcement-bar');
  const isExplicitlyDisabled = bar && bar.enabled === false;
  if (isExplicitlyDisabled) {
    existing?.remove();
    return;
  }

  const activeMessages: Array<{ text: string; ctaLabel?: string; ctaUrl?: string }> = [];
  if (bar && Array.isArray(bar.messages) && bar.messages.length > 0) {
    for (const m of bar.messages) {
      if (m && m.active !== false && typeof m.text === 'string' && m.text.trim()) {
        activeMessages.push({
          text: m.text.trim(),
          ctaLabel: typeof m.ctaLabel === 'string' ? m.ctaLabel.trim() : undefined,
          ctaUrl: safeUrl(m.ctaUrl) ?? undefined,
        });
      }
    }
  } else if (bar && typeof bar.text === 'string' && bar.text.trim()) {
    activeMessages.push({ text: bar.text.trim(), ctaUrl: safeUrl(bar.linkUrl) ?? undefined });
  }

  // Live Promotion & Coupon Injection from Commerce OS Promotions
  if (Array.isArray(coupons) && coupons.length > 0) {
    for (const cp of coupons) {
      if (!cp?.code) continue;
      const benefit =
        cp.discountType === 'percentage'
          ? `${cp.discountValue}% OFF`
          : `₹${Math.round((cp.discountValue || 0) > 1000 ? (cp.discountValue || 0) / 100 : (cp.discountValue || 0)).toLocaleString('en-IN')} OFF`;
      const promoMsg = `SPECIAL PRIVILEGE: USE CODE ${cp.code.toUpperCase()} FOR ${benefit}`;
      if (!activeMessages.some((m) => m.text.includes(cp.code!.toUpperCase()))) {
        activeMessages.push({
          text: promoMsg,
          ctaLabel: 'SHOP NOW',
          ctaUrl: '/categories',
        });
      }
    }
  }

  if (activeMessages.length === 0) {
    existing?.remove();
    return;
  }

  const messageKey = activeMessages.map((m) => m.text).join('|');
  try {
    if (bar?.dismissible !== false && window.sessionStorage.getItem(`dd_announcement_dismissed_${messageKey}`) === '1') {
      return;
    }
  } catch {
    // Ignore storage restriction
  }

  if (existing) existing.remove();
  const header = document.getElementById('header');
  if (!header || !header.parentElement) return;

  const strip = document.createElement('div');
  strip.id = 'dd-live-announcement-bar';
  strip.setAttribute('role', 'region');
  strip.setAttribute('aria-label', 'Store announcement');
  strip.style.cssText = `
    position: relative;
    width: 100%;
    text-align: center;
    padding: 9px 36px;
    font-size: 11px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    line-height: 1.4;
    background-color: ${typeof bar?.bgColor === 'string' && bar.bgColor ? bar.bgColor : '#111111'};
    color: ${typeof bar?.textColor === 'string' && bar.textColor ? bar.textColor : '#ffffff'};
  `;

  const msgWrap = document.createElement('span');
  strip.appendChild(msgWrap);

  let idx = 0;
  const renderMsg = () => {
    const item = activeMessages[idx];
    msgWrap.textContent = '';
    msgWrap.appendChild(document.createTextNode(item.text));
    if (item.ctaUrl) {
      msgWrap.appendChild(document.createTextNode(' '));
      const a = document.createElement('a');
      a.href = item.ctaUrl;
      a.textContent = item.ctaLabel || 'DISCOVER';
      a.style.cssText = 'color: inherit; text-decoration: underline; margin-left: 8px; font-weight: 600;';
      msgWrap.appendChild(a);
    }
  };
  renderMsg();

  let timer: number | undefined;
  if (activeMessages.length > 1) {
    const intervalMs = Math.max(3, Number(bar?.autoRotateSeconds ?? 6)) * 1000;
    timer = window.setInterval(() => {
      idx = (idx + 1) % activeMessages.length;
      renderMsg();
    }, intervalMs);
  }

  if (bar?.dismissible !== false) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Dismiss announcement');
    closeBtn.textContent = '×';
    closeBtn.style.cssText = `
      position: absolute;
      right: 12px;
      top: 50%;
      transform: translateY(-50%);
      background: transparent;
      border: none;
      color: inherit;
      font-size: 16px;
      cursor: pointer;
      opacity: 0.75;
      padding: 4px 6px;
    `;
    closeBtn.addEventListener('click', () => {
      if (timer) window.clearInterval(timer);
      strip.remove();
      try {
        window.sessionStorage.setItem(`dd_announcement_dismissed_${messageKey}`, '1');
      } catch {
        // Ignore
      }
    });
    strip.appendChild(closeBtn);
  }

  header.parentElement.insertBefore(strip, header);
}

// ─── 3. HEADER PRIMARY NAVIGATION ────────────────────────────────────────────
function applyHeaderNavigation(navigation: Record<string, unknown> | undefined) {
  if (!navigation || typeof navigation !== 'object') return;
  const raw = navigation.header_primary;
  if (!Array.isArray(raw) || raw.length === 0) return;

  const visible = raw.filter(
    (item): item is {
      label: string;
      href: string;
      badge?: string | null;
      visible?: boolean;
      megaMenu?: {
        enabled?: boolean;
        columns?: Array<{ title?: string; links?: Array<{ label?: string; href?: string }> }>;
        featuredCard?: { title?: string; subtitle?: string; image?: string; href?: string };
      };
    } =>
      Boolean(item && typeof item === 'object' && (item as { visible?: boolean }).visible !== false && typeof (item as { label?: string }).label === 'string'),
  );
  if (visible.length === 0) return;

  const list = document.querySelector<HTMLUListElement>('#header .nav-tier-list');
  if (!list) return;

  list.textContent = '';
  for (const item of visible) {
    const href = safeUrl(item.href) ?? '/';
    const li = document.createElement('li');
    li.className = 'nav-tier-item group relative';
    const a = document.createElement('a');
    a.href = href;
    a.className = 'nav-tier-link inline-flex items-center';
    a.textContent = item.label.trim();

    if (typeof item.badge === 'string' && item.badge.trim()) {
      const badge = document.createElement('span');
      badge.textContent = item.badge.trim();
      badge.style.cssText =
        'margin-left: 6px; font-size: 9px; letter-spacing: 0.12em; padding: 2px 5px; background: #111111; color: #ffffff; vertical-align: middle;';
      a.appendChild(badge);
    }

    li.appendChild(a);

    // Support Mega Menu configured in /admin/navigation
    if (
      item.megaMenu?.enabled &&
      Array.isArray(item.megaMenu.columns) &&
      item.megaMenu.columns.length > 0
    ) {
      const dropdown = document.createElement('div');
      dropdown.className =
        'nav-mega-menu absolute top-full left-1/2 -translate-x-1/2 w-max max-w-5xl bg-white border border-neutral-200 shadow-xl p-6 hidden group-hover:grid gap-8 z-50 text-left';
      dropdown.style.gridTemplateColumns = `repeat(${item.megaMenu.columns.length + (item.megaMenu.featuredCard?.image ? 1 : 0)}, minmax(160px, 1fr))`;

      for (const col of item.megaMenu.columns) {
        if (!col || (!col.title && (!Array.isArray(col.links) || col.links.length === 0))) continue;
        const colDiv = document.createElement('div');
        colDiv.className = 'space-y-3';
        if (col.title?.trim()) {
          const h5 = document.createElement('h5');
          h5.className = 'text-[10px] uppercase tracking-[0.2em] font-semibold text-neutral-900 border-b border-neutral-100 pb-2';
          h5.textContent = col.title.trim();
          colDiv.appendChild(h5);
        }
        if (Array.isArray(col.links)) {
          const ul = document.createElement('ul');
          ul.className = 'space-y-2';
          for (const l of col.links) {
            if (!l?.label?.trim()) continue;
            const linkLi = document.createElement('li');
            const linkA = document.createElement('a');
            linkA.href = safeUrl(l.href) ?? '/';
            linkA.className = 'text-xs text-neutral-600 hover:text-black tracking-wide block transition-colors';
            linkA.textContent = l.label.trim();
            linkLi.appendChild(linkA);
            ul.appendChild(linkLi);
          }
          colDiv.appendChild(ul);
        }
        dropdown.appendChild(colDiv);
      }

      if (item.megaMenu.featuredCard?.image && item.megaMenu.featuredCard?.title) {
        const card = item.megaMenu.featuredCard;
        const featDiv = document.createElement('a');
        featDiv.href = safeUrl(card.href) ?? '/';
        featDiv.className = 'group/feat block relative aspect-[4/5] overflow-hidden bg-neutral-100';
        const img = document.createElement('img');
        img.src = safeUrl(card.image) ?? '';
        img.alt = card.title || '';
        img.className = 'w-full h-full object-cover transition-transform duration-500 group-hover/feat:scale-105';
        featDiv.appendChild(img);
        const cardOverlay = document.createElement('div');
        cardOverlay.className = 'absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex flex-col justify-end p-4 text-white';
        if (card.subtitle) {
          const sub = document.createElement('span');
          sub.className = 'text-[9px] uppercase tracking-widest opacity-80';
          sub.textContent = card.subtitle;
          cardOverlay.appendChild(sub);
        }
        const titleH6 = document.createElement('h6');
        titleH6.className = 'text-xs font-serif tracking-wider font-medium';
        titleH6.textContent = card.title || '';
        cardOverlay.appendChild(titleH6);
        featDiv.appendChild(cardOverlay);
        dropdown.appendChild(featDiv);
      }

      li.appendChild(dropdown);
    }

    list.appendChild(li);
  }
}

// ─── 4. SIDE / MOBILE NAVIGATION DRAWER ──────────────────────────────────────
function applyDrawerNavigation(
  navigation: Record<string, unknown> | undefined,
  liveCollections?: Array<Record<string, unknown>>,
) {
  if (!navigation || typeof navigation !== 'object') return;
  const drawerData = navigation.header_drawer as
    | {
      collections?: Array<{ label?: string; href?: string }>;
      services?: Array<{ label?: string; href?: string }>;
    }
    | undefined;

  const closeDrawer = () => {
    const toggle = document.getElementById('nav-toggle') as HTMLInputElement | null;
    if (toggle) toggle.checked = false;
  };

  const collectionsList: Array<{ label?: string; href?: string }> =
    Array.isArray(drawerData?.collections) && drawerData.collections.length > 0
      ? drawerData.collections
      : Array.isArray(liveCollections) && liveCollections.length > 0
        ? liveCollections.map((c) => ({
            label: String(c.title || ''),
            href: `/collections/${String(c.slug || c.id || '').replace(/^\/collections\//, '')}`,
          }))
        : Array.isArray(navigation.header_primary)
          ? (navigation.header_primary as Array<{ label?: string; href?: string; visible?: boolean }>)
              .filter((it) => it && it.visible !== false && Boolean(it.label))
          : [];

  if (collectionsList.length > 0) {
    const mainWrap = document.querySelector<HTMLElement>('#side-drawer .drawer-links-main');
    if (mainWrap) {
      mainWrap.textContent = '';
      for (const item of collectionsList) {
        if (!item?.label?.trim()) continue;
        const a = document.createElement('a');
        a.href = safeUrl(item.href) ?? '/categories';
        a.className = 'drawer-link-serif';
        const span = document.createElement('span');
        span.textContent = item.label.trim();
        a.appendChild(span);
        a.insertAdjacentHTML(
          'beforeend',
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>',
        );
        a.addEventListener('click', closeDrawer);
        mainWrap.appendChild(a);
      }
    }
  }

  if (drawerData && Array.isArray(drawerData.services) && drawerData.services.length > 0) {
    const subWrap = document.querySelector<HTMLElement>('#side-drawer .drawer-links-sub');
    if (subWrap) {
      subWrap.textContent = '';
      for (const item of drawerData.services) {
        if (!item?.label?.trim()) continue;
        const a = document.createElement('a');
        a.href = safeUrl(item.href) ?? '/contact';
        a.className = 'drawer-link-sans';
        a.textContent = item.label.trim();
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
          successMessage?: string;
        };
      }
    | undefined;

  const grid = document.querySelector<HTMLElement>('#footer .footer-top-grid');
  const newsletterCol = document.querySelector<HTMLElement>('#footer .footer-col-newsletter');

  if (grid && footerData && Array.isArray(footerData.columns) && footerData.columns.length > 0) {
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

  const nl = (footerData?.newsletter || navigation.newsletter) as
    | {
        enabled?: boolean;
        heading?: string;
        description?: string;
        placeholder?: string;
        successMessage?: string;
      }
    | undefined;

  if (nl && typeof nl === 'object' && newsletterCol) {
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

// ─── 5B. PAYMENT GATEWAYS & ASSURANCE BADGES ─────────────────────────────────
function applyPaymentAssurance(storeConfig: Record<string, unknown> | undefined) {
  if (!storeConfig || typeof storeConfig !== 'object') return;
  (window as unknown as { __ddStoreConfigCms?: Record<string, unknown> }).__ddStoreConfigCms = storeConfig;
  window.dispatchEvent(new CustomEvent('dd:store-config-update', { detail: storeConfig }));

  const codBadge = document.querySelector<HTMLElement>('[data-payment-badge="cod"]');
  if (codBadge) {
    const isCod = Boolean(storeConfig.codEnabled ?? storeConfig.enableCod);
    if (isCod) {
      codBadge.classList.remove('hidden');
      codBadge.style.display = '';
      const maxPaise = Number(storeConfig.codMaxPaise ?? storeConfig.codMaxOrderPaise ?? 2500000);
      const maxRupees = Math.round(maxPaise / 100);
      codBadge.textContent = maxRupees > 0 ? `Cash on Delivery (Up to ₹${maxRupees.toLocaleString('en-IN')})` : 'Cash on Delivery';
    } else {
      codBadge.classList.add('hidden');
      codBadge.style.display = 'none';
    }
  }

  const rzpBadge = document.querySelector<HTMLElement>('[data-payment-badge="razorpay"]');
  if (rzpBadge) {
    const isRzp = storeConfig.enableRazorpay !== false;
    rzpBadge.style.display = isRzp ? '' : 'none';
  }

  const cfBadge = document.querySelector<HTMLElement>('[data-payment-badge="cashfree"]');
  if (cfBadge) {
    const isCf = storeConfig.enableCashfree !== false;
    cfBadge.style.display = isCf ? '' : 'none';
  }
}

// ─── 6. HOMEPAGE HERO, CAROUSELS, CATEGORY GRID & EDITORIAL DUO ──────────────
function applyHomepageSections(
  sections: CmsSectionPayload[] | undefined,
  liveCategories?: Array<Record<string, unknown>>,
  liveCollections?: Array<Record<string, any>>,
) {
  if (window.location.pathname !== '/' && window.location.pathname !== '') return;
  if (!sections || !Array.isArray(sections)) return;

  // A. Primary Hero Banner (3D Runway Showcase + Native Looping Video Support)
  const hero = Array.isArray(sections) ? sections.find((s) => (s.sectionType ?? s.section_type) === 'hero_banner') : null;
  if (hero) {
    const props = hero.props ?? hero.config_json ?? {};
    const sanitizedHero: Record<string, unknown> = {
      ...props,
      desktopImage: safeUrl(props.desktopImage) ?? undefined,
      mobileImage: safeUrl(props.mobileImage) ?? undefined,
      imageUrl: safeUrl(props.imageUrl) ?? undefined,
      videoUrl: safeUrl(props.videoUrl) ?? undefined,
      ctaUrl: safeUrl(props.ctaUrl) ?? undefined,
      secondaryCtaUrl: safeUrl(props.secondaryCtaUrl) ?? undefined,
      runwayLooks: Array.isArray(props.runwayLooks)
        ? (props.runwayLooks as Array<Record<string, unknown>>)
          .map((l) => ({
            ...l,
            image: safeUrl(l.image) ?? '',
            ctaUrl: safeUrl(l.ctaUrl) ?? '/categories',
          }))
          .filter((l) => Boolean(l.image))
        : undefined,
    };

    // Hydrate React HeroRunwayExperience cleanly via window cache + CustomEvent
    (window as unknown as { __ddHeroCms?: Record<string, unknown> }).__ddHeroCms = sanitizedHero;
    window.dispatchEvent(new CustomEvent('dd:hero-cms-update', { detail: sanitizedHero }));
  }

  // B. Product Carousels (Our Best Sellers & New Arrival) full live CMS hydration
  const carousels = (sections || []).filter((s) => (s.sectionType ?? s.section_type) === 'product_carousel');
  if (carousels.length > 0) {
    const carouselMap: Record<string, Record<string, unknown>> = {};
    carousels.forEach((car, index) => {
      const props = (car.props ?? car.config_json ?? {}) as Record<string, unknown>;
      const targetId =
        props.sectionId === 'mastery' || props.sectionGroup === 'mastery' || index === 0
          ? 'thread-of-mastery'
          : props.sectionId === 'new-collection' || props.sectionGroup === 'style_space' || props.sectionGroup === 'new-arrival' || index === 1
            ? 'new-arrival'
            : String(props.sectionId || `carousel-${index}`);
      carouselMap[targetId] = {
        ...props,
        ctaUrl: safeUrl(props.ctaUrl) ?? undefined,
      };

      const secEl = document.getElementById(targetId);
      if (!secEl) return;
      if (typeof props.title === 'string' && props.title.trim()) {
        const titleText = props.title.trim() === 'Our Best Sellers' ? 'Best Sellers' : props.title.trim();
        const h2 = secEl.querySelector<HTMLElement>('h2');
        if (h2) h2.textContent = titleText;
      }
      const ctaUrl = safeUrl(props.ctaUrl);
      if (ctaUrl) {
        const link = secEl.querySelector<HTMLAnchorElement>('a.mastery-view-all');
        if (link) {
          link.href = ctaUrl;
          if (targetId === 'thread-of-mastery' || targetId === 'new-arrival') {
            link.textContent = 'SHOP ALL';
          } else if (typeof props.ctaLabel === 'string' && props.ctaLabel.trim()) {
            const raw = props.ctaLabel.trim();
            const ctaText =
              raw.toLowerCase().includes('best seller') ||
              raw.toLowerCase().includes('new arrival') ||
              raw.toLowerCase().includes('looks')
                ? 'SHOP ALL'
                : raw;
            link.textContent = ctaText;
          } else {
            link.textContent = 'SHOP ALL';
          }
        }
      }
    });
    (window as unknown as { __ddCarouselsCms?: Record<string, Record<string, unknown>> }).__ddCarouselsCms = carouselMap;
    window.dispatchEvent(new CustomEvent('dd:carousel-cms-update', { detail: carouselMap }));
  }

  // C. Category Editorial Grid (Live D1 Categories Sync from Commerce OS /admin/catalog/categories)
  const catGrid = Array.isArray(sections) ? sections.find((s) => (s.sectionType ?? s.section_type) === 'category_grid') : null;
  const customItems = catGrid ? ((catGrid.props ?? catGrid.config_json ?? {}).items as any[]) : null;

  const items: Array<{
    title?: string;
    subtitle?: string;
    href?: string;
    desktopImage?: string;
    mobileImage?: string;
    focalX?: number;
    focalY?: number;
  }> = Array.isArray(customItems) && customItems.length > 0
      ? customItems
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
      a.href = safeUrl(item.href) ?? '/categories';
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
      if (item.focalX !== undefined && item.focalY !== undefined) {
        img.style.objectPosition = `${item.focalX}% ${item.focalY}%`;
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

  // D. Curated Collections in Editorial Duo (Live D1 Collections Sync)
  const curatedGrid = document.getElementById('curated-collections-grid');
  if (curatedGrid && Array.isArray(liveCollections) && liveCollections.length > 0) {
    const isMobile = window.matchMedia('(max-width: 640px)').matches;
    curatedGrid.textContent = '';
    const activeCols = liveCollections.filter(
      (c: Record<string, any>) => c && c.title && (c.is_active === 1 || c.is_active === true || c.isActive === true || c.isActive === undefined),
    );
    for (const col of activeCols.slice(0, 4)) {
      if (!col || !col.title) continue;
      const title = String(col.title).trim();
      const subtitle = String(col.eyebrow || col.description || 'Curated Capsule').trim();
      const cleanSlug = String(col.slug || col.id || '').replace(/^\/collections\//, '');
      const href = safeUrl(`/collections/${cleanSlug}`) ?? '/collections';
      const rawImg = isMobile ? col.mobileImage || col.heroImage || col.hero_image : col.heroImage || col.hero_image;
      const imgUrl = safeUrl(rawImg) ?? '/images/category-scarpe.jpg';
      const fx = typeof col.focalX === 'number' ? col.focalX : typeof col.focal_x === 'number' ? col.focal_x : 50;
      const fy = typeof col.focalY === 'number' ? col.focalY : typeof col.focal_y === 'number' ? col.focal_y : 50;

      const a = document.createElement('a');
      a.href = href;
      a.className = 'editorial-category-card';
      a.setAttribute('aria-label', `Scopri la collezione ${title}`);

      const wrap = document.createElement('div');
      wrap.className = 'category-image-wrap';

      const img = document.createElement('img');
      img.src = imgUrl;
      img.alt = subtitle || title;
      img.className = 'category-bg-img';
      img.width = 762;
      img.height = 762;
      img.loading = 'lazy';
      img.style.objectPosition = `${fx}% ${fy}%`;
      wrap.appendChild(img);

      const grad = document.createElement('div');
      grad.className = 'category-gradient-overlay';
      grad.setAttribute('aria-hidden', 'true');
      wrap.appendChild(grad);
      a.appendChild(wrap);

      const overlay = document.createElement('div');
      overlay.className = 'category-content-overlay image-text image-text-left';
      if (subtitle) {
        const sub = document.createElement('span');
        sub.className = 'category-tagline text-[11px] uppercase tracking-[0.2em] text-white/80 mb-1 block';
        sub.textContent = subtitle;
        overlay.appendChild(sub);
      }
      const h2 = document.createElement('h2');
      h2.className = 'category-headline image-text-title';
      h2.textContent = title;
      overlay.appendChild(h2);
      a.appendChild(overlay);

      curatedGrid.appendChild(a);
    }
  }

  // E. Editorial Duo & Additional Custom Sections (e.g., extra campaign hero or promo strip)
  const mainContent = document.getElementById('main-content');
  if (mainContent) {
    mainContent.querySelectorAll('.dd-dynamic-cms-section, #editorial-duo, #bottom-categories').forEach((el) => el.remove());

    const editorialDuo = Array.isArray(sections) ? sections.find((s) => (s.sectionType ?? s.section_type) === 'editorial_duo') : null;
    if (editorialDuo) {
      const props = editorialDuo.props ?? editorialDuo.config_json ?? {};
      const panels = Array.isArray(props.items)
        ? (props.items as Array<{
            eyebrow?: string;
            title?: string;
            description?: string;
            ctaLabel?: string;
            href?: string;
            desktopImage?: string;
          }>)
        : [];
      if (panels.length > 0) {
        const sec = document.createElement('section');
        sec.id = 'editorial-duo';
        sec.className = 'dd-dynamic-cms-section';
        sec.style.cssText = 'max-width: 1440px; margin: 48px auto; padding: 0 24px;';

        const grid = document.createElement('div');
        grid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px;';

        for (const p of panels) {
          const card = document.createElement('a');
          card.href = safeUrl(p.href) ?? '/categories';
          card.style.cssText =
            'position: relative; display: block; aspect-ratio: 4/5; overflow: hidden; background: #111; color: #fff; text-decoration: none;';

          const img = document.createElement('img');
          img.src = safeUrl(p.desktopImage) ?? '/images/category-scarpe.jpg';
          img.alt = p.title ?? '';
          img.loading = 'lazy';
          img.style.cssText = 'width: 100%; height: 100%; object-fit: cover; transition: transform 0.7s ease;';
          card.appendChild(img);

          const scrim = document.createElement('div');
          scrim.style.cssText =
            'position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.12) 55%, transparent 100%);';
          card.appendChild(scrim);

          const body = document.createElement('div');
          body.style.cssText = 'position: absolute; bottom: 28px; left: 28px; right: 28px; z-index: 2;';
          if (p.eyebrow) {
            const eb = document.createElement('p');
            eb.textContent = p.eyebrow;
            eb.style.cssText = 'font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; opacity: 0.85; margin: 0 0 6px;';
            body.appendChild(eb);
          }
          if (p.title) {
            const h3 = document.createElement('h3');
            h3.textContent = p.title;
            h3.style.cssText = 'font-size: 24px; font-weight: 400; letter-spacing: 0.04em; margin: 0 0 8px;';
            body.appendChild(h3);
          }
          if (p.description) {
            const d = document.createElement('p');
            d.textContent = p.description;
            d.style.cssText = 'font-size: 13px; line-height: 1.5; opacity: 0.9; margin: 0 0 14px; max-width: 420px;';
            body.appendChild(d);
          }
          if (p.ctaLabel) {
            const cta = document.createElement('span');
            cta.textContent = p.ctaLabel;
            cta.style.cssText =
              'display: inline-block; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; border-bottom: 1px solid #ffffff; padding-bottom: 3px;';
            body.appendChild(cta);
          }
          card.appendChild(body);
          grid.appendChild(card);
        }

        sec.appendChild(grid);
        const latestNews = document.getElementById('latest-news');
        if (latestNews) {
          mainContent.insertBefore(sec, latestNews);
        } else {
          mainContent.appendChild(sec);
        }
      }
    }

    // Any extra promotional announcement strips added inside Homepage
    const promoStrips = (sections || []).filter((s) => (s.sectionType ?? s.section_type) === 'announcement');
    for (const ps of promoStrips) {
      const props = ps.props ?? ps.config_json ?? {};
      if (typeof props.text !== 'string' || !props.text.trim()) continue;
      const div = document.createElement('div');
      div.className = 'dd-dynamic-cms-section';
      div.style.cssText = `
        width: 100%;
        padding: 18px 24px;
        text-align: center;
        font-size: 12px;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        background: ${typeof props.bgColor === 'string' && props.bgColor ? props.bgColor : '#111111'};
        color: ${typeof props.textColor === 'string' && props.textColor ? props.textColor : '#ffffff'};
      `;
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
    }

    // E. Style Layering Lookbook live CMS hydration + Show/Hide control
    const styleSec = (sections || []).find((s) => (s.sectionType ?? s.section_type) === 'style_layering');
    const styleWrap = document.getElementById('latest-news');
    if (styleSec) {
      if (styleWrap) styleWrap.style.display = '';
      const props = styleSec.props ?? styleSec.config_json ?? {};
      const ctaLink = styleWrap?.querySelector<HTMLAnchorElement>('a.mastery-view-all');
      if (ctaLink) ctaLink.textContent = 'SHOP ALL';
      if (typeof props.ctaLabel === 'string') {
        const raw = props.ctaLabel.trim();
        if (!raw || raw.toLowerCase().includes('looks') || raw.toLowerCase().includes('layering')) {
          props.ctaLabel = 'SHOP ALL';
        }
      } else {
        props.ctaLabel = 'SHOP ALL';
      }
      (window as unknown as { __ddStyleLayeringCms?: Record<string, unknown> }).__ddStyleLayeringCms = props;
      window.dispatchEvent(new CustomEvent('dd:style-layering-cms-update', { detail: props }));
    } else if (styleWrap && ((sections?.length ?? 0) > 0)) {
      styleWrap.style.display = 'none';
    }

    // F. Newsletter CTA Strip if added in Studio
    const newsletterStrips = (sections || []).filter((s) => (s.sectionType ?? s.section_type) === 'newsletter_cta');
    for (const ns of newsletterStrips) {
      const props = ns.props ?? ns.config_json ?? {};
      const headline = typeof props.headline === 'string' ? props.headline.trim() : '';
      if (!headline) continue;
      const strip = document.createElement('section');
      strip.className = 'dd-dynamic-cms-section';
      strip.style.cssText = 'max-width: 1200px; margin: 48px auto; padding: 48px 24px; text-align: center; border-top: 1px solid #ebebeb; border-bottom: 1px solid #ebebeb;';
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
    clausesEl.innerHTML = '';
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
        applyAnnouncement(json.data.navigation, (json.data as Record<string, unknown>).coupons as any);
        applyHeaderNavigation(json.data.navigation);
        applyDrawerNavigation(
          json.data.navigation,
          (json.data as Record<string, unknown>).collections as Array<Record<string, unknown>> | undefined,
        );
        applyFooterNavigation(json.data.navigation);
        applyCookieBanner(json.data.navigation);
        applyHomepageSections(
          json.data.sections,
          (json.data as Record<string, unknown>).categories as Array<Record<string, unknown>> | undefined,
          (json.data as Record<string, unknown>).collections as Array<Record<string, unknown>> | undefined,
        );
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

    const res = await fetch('/api/storefront/published', { credentials: 'omit' });
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; data?: PublishedBundle };
      if (json.success && json.data) {
        (window as unknown as { __ddPublishedBundle?: PublishedBundle }).__ddPublishedBundle = json.data;
        window.dispatchEvent(new CustomEvent('dd:storefront-bundle-ready', { detail: json.data }));
        applyRedirects(json.data.redirects);
        applyBrand(json.data.brand);
        applyAnnouncement(json.data.navigation, json.data.coupons);
        applyHeaderNavigation(json.data.navigation);
        applyDrawerNavigation(
          json.data.navigation,
          json.data.collections as Array<Record<string, unknown>> | undefined,
        );
        applyFooterNavigation(json.data.navigation);
        applyCookieBanner(json.data.navigation);
        applyContactPage(json.data.contactPage);
        applyPdpConfig(json.data.pdpConfig);
        applyPaymentAssurance(json.data.storeConfig);
        // Support BOTH top-level homepageSections (canonical) and nested homepage.sections
        const homeSecs = json.data.homepageSections ?? json.data.homepage?.sections;
        applyHomepageSections(homeSecs, json.data.categories, json.data.collections);
      }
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
  }
}
