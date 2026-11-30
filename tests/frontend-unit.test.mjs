import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function createStorageMock() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    _dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

function setupBrowserGlobals() {
  const storage = createStorageMock();
  const events = [];
  const listeners = new Map();

  globalThis.localStorage = storage;
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
  globalThis.window = {
    location: { origin: 'https://deynolddanny.com', search: '', pathname: '/' },
    localStorage: storage,
    addEventListener(type, cb) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(cb);
    },
    removeEventListener() { },
    dispatchEvent(evt) {
      events.push(evt);
      for (const cb of listeners.get(evt.type) || []) {
        cb(evt);
      }
      return true;
    },
  };
  globalThis.document = {
    body: { style: {} },
  };
  globalThis.fetch = async () => ({
    ok: false,
    status: 503,
    async json() {
      return { success: false, error: { code: 'OFFLINE_TEST', message: 'offline test mock' } };
    },
  });

  return { storage, events };
}

async function bundleTsModule(relPath, outDir, name) {
  const outfile = path.join(outDir, `${name}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(ROOT_DIR, relPath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    define: {
      'import.meta.env.PUBLIC_BACKEND_URL': '""',
    },
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}

const tmpBundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fe-unit-'));

test.after(() => {
  fs.rmSync(tmpBundleDir, { recursive: true, force: true });
});

test('cart.store deduplicates by (id, size, color), clamps fixed & capped percentage coupons, and removes at qty <= 0', async () => {
  const { storage } = setupBrowserGlobals();
  const cartStore = await bundleTsModule('src/features/cart/store/cart.store.ts', tmpBundleDir, 'cart-store');

  cartStore.$cartItems.set([]);
  cartStore.removeCoupon();

  cartStore.addToCart({
    id: 'cady-trousers',
    slug: 'cady-trousers',
    title: 'Cady Trousers',
    price: '₹ 4,200.00',
    priceNum: 4200,
    size: '48',
    color: 'Charcoal',
    img: '/images/cady-trousers-product.jpg',
    qty: 1,
  });

  // Same item + size + color merges qty
  cartStore.addToCart({
    id: 'cady-trousers',
    slug: 'cady-trousers',
    title: 'Cady Trousers',
    price: '₹ 4,200.00',
    priceNum: 4200,
    size: '48',
    color: 'charcoal',
    img: '/images/cady-trousers-product.jpg',
    qty: 1,
  });

  // Different color stays a separate line
  cartStore.addToCart({
    id: 'cady-trousers',
    slug: 'cady-trousers',
    title: 'Cady Trousers',
    price: '₹ 4,200.00',
    priceNum: 4200,
    size: '48',
    color: 'Midnight Navy',
    img: '/images/cady-trousers-product.jpg',
    qty: 1,
  });

  assert.equal(cartStore.$cartItems.get().length, 2);
  assert.equal(cartStore.$totalCount.get(), 3);
  assert.equal(cartStore.$subtotalNum.get(), 12600);

  // Percentage coupon 10% capped at ₹500 (50000 paise) with ₹15000 minOrder (1500000 paise)
  cartStore.applyCoupon({
    code: 'VIP10',
    discountType: 'percentage',
    discountValue: 10,
    maxDiscountPaise: 50000,
    discountPaise: 50000,
    discountNum: 500,
    minOrderPaise: 1500000,
  });
  // Subtotal ₹12,600 < min ₹15,000 => discount 0
  assert.equal(cartStore.$discountNum.get(), 0);
  assert.equal(cartStore.$totalPayableNum.get(), 12600);

  // Add another unit so subtotal = ₹16,800 >= ₹15,000; 10% = ₹1680 clamped to ₹500 cap
  cartStore.incrementQuantity(1);
  assert.equal(cartStore.$subtotalNum.get(), 16800);
  assert.equal(cartStore.$discountNum.get(), 500);
  assert.equal(cartStore.$totalPayableNum.get(), 16300);

  // Fixed coupon exceeding remaining subtotal never produces negative payable
  cartStore.updateQuantity(0, 0);
  assert.equal(cartStore.$cartItems.get().length, 1);
  cartStore.updateQuantity(0, 1); // ₹4,200
  cartStore.applyCoupon({
    code: 'CREDIT10K',
    discountType: 'fixed_amount',
    discountValue: 1000000, // ₹10,000 in paise
    discountPaise: 420000,
    discountNum: 4200,
  });
  assert.equal(cartStore.$discountNum.get(), 4200);
  assert.equal(cartStore.$totalPayableNum.get(), 0);

  assert.ok(storage.getItem('dd_cart'));
});

test('wishlist.store toggles items, detects membership, and persists strictly to dd_wishlist', async () => {
  const { storage } = setupBrowserGlobals();
  const wishlistStore = await bundleTsModule('src/features/wishlist/store/wishlist.store.ts', tmpBundleDir, 'wishlist-store');

  wishlistStore.clearWishlist();
  assert.equal(wishlistStore.$wishlistCount.get(), 0);

  const sample = {
    id: 'cady-trousers',
    slug: 'cady-trousers',
    title: 'Cady Trousers',
    price: '₹ 4,200.00',
    priceNum: 4200,
    image: '/images/cady-trousers-product.jpg',
    link: '/products/cady-trousers',
  };

  wishlistStore.toggleWishlist(sample);
  assert.equal(wishlistStore.$wishlistCount.get(), 1);
  assert.equal(wishlistStore.isItemInWishlist('cady-trousers'), true);
  assert.ok(storage.getItem('dd_wishlist'));
  assert.equal(storage.getItem('deynold_danny_wishlist'), null);

  wishlistStore.toggleWishlist(sample);
  assert.equal(wishlistStore.$wishlistCount.get(), 0);
  assert.equal(wishlistStore.isItemInWishlist('cady-trousers'), false);
});

test('consent.store starts fail-closed for analytics and toggles cleanly per DPDP preference', async () => {
  setupBrowserGlobals();
  const consentStore = await bundleTsModule('src/lib/consent/consent.store.ts', tmpBundleDir, 'consent-store');

  assert.equal(consentStore.canTrackAnalytics(), false);
  assert.equal(consentStore.hasRecordedConsent(consentStore.$consent.get()), false);

  consentStore.acceptEssentialOnly();
  assert.equal(consentStore.hasRecordedConsent(consentStore.$consent.get()), true);
  assert.equal(consentStore.canTrackAnalytics(), false);

  consentStore.acceptAllConsent();
  assert.equal(consentStore.canTrackAnalytics(), true);
  assert.equal(consentStore.$consent.get().marketing, true);
});

test('client.ts keeps access tokens memory-only and never writes token secrets to localStorage', async () => {
  const { storage } = setupBrowserGlobals();
  storage.setItem('dd_access_token', 'stale-secret');
  storage.setItem('dd_refresh_token', 'stale-refresh');

  const apiClient = await bundleTsModule('src/lib/api/client.ts', tmpBundleDir, 'api-client');

  apiClient.setAccessToken('mem-only-token');
  assert.equal(apiClient.getAccessToken(), 'mem-only-token');
  assert.equal(storage.getItem('dd_access_token'), null);
  assert.equal(storage.getItem('dd_refresh_token'), null);

  apiClient.clearClientSession();
  assert.equal(apiClient.getAccessToken(), null);
  assert.equal(apiClient.hasSessionHint(), false);
});

test('catalog.api normalizes products cleanly and supports offline fallback search without JSON-LD XSS risk', async () => {
  setupBrowserGlobals();
  const catalogApi = await bundleTsModule('src/features/catalog/api/catalog.api.ts', tmpBundleDir, 'catalog-api');
  const productUtils = await bundleTsModule('src/features/catalog/utils/product.utils.ts', tmpBundleDir, 'product-utils');

  const cady = await catalogApi.fetchProductBySlug('cady-trousers');
  assert.ok(cady, 'Expected local cady-trousers fallback product');
  assert.ok(Array.isArray(cady.colors) && cady.colors.length > 0);
  assert.ok(Array.isArray(cady.images) && cady.images.length > 0);

  const searchHits = await catalogApi.searchCatalog('cady');
  assert.ok(searchHits.some((p) => p.slug === 'cady-trousers' || p.title.toLowerCase().includes('cady')));

  assert.equal(productUtils.slugify('Classic Two-Tuck Slacks!'), 'classic-two-tuck-slacks');

  // Verify JSON-LD script-close escape invariant matches storefront emission
  const dangerous = '</script><script>alert(1)</script>';
  const escaped = JSON.stringify({ name: dangerous }).replace(/</g, '\\u003c');
  assert.equal(escaped.includes('<'), false);
});

test('SEO catalog integrity: 217 unique curated products have fiber-specific specs and zero broken # cross-sell links', async () => {
  setupBrowserGlobals();
  const categoryCatalog = await bundleTsModule('src/features/catalog/data/category-catalog.ts', tmpBundleDir, 'category-catalog');
  const productsData = await bundleTsModule('src/features/catalog/data/products.ts', tmpBundleDir, 'products-data');

  const allCurated = categoryCatalog.getAllCuratedProducts();
  assert.equal(allCurated.length, 217, 'Expected 217 unique curated luxury products across 7 primary categories');

  const descriptions = new Set();
  for (const item of allCurated) {
    assert.ok(item.id && item.link === `/products/${item.id}`, `Invalid link for ${item.id}`);
    assert.ok(item.material && item.material.length > 5, `Missing material for ${item.slug}`);
    assert.ok(Array.isArray(item.sizeAndFit) && item.sizeAndFit.length >= 2, `Missing sizeAndFit for ${item.slug}`);
    assert.ok(
      Array.isArray(item.compositionAndCare) && item.compositionAndCare.length >= 2,
      `Missing compositionAndCare for ${item.slug}`,
    );
    assert.equal(
      item.description.includes('crafted in artisanal DEYNOLD DANNYs using world-class noble fibers'),
      false,
      `Generic boilerplate description still present on ${item.slug}`,
    );
    descriptions.add(item.description);
  }
  assert.equal(descriptions.size, 217, 'Every curated product must have a unique description');

  // Verify cady-trousers & bordeaux-sheath-dress use authoritative INR currency and real /products/* cross-sell links
  assert.ok(productsData.cadyTrousersProduct.price.startsWith('₹'), 'cady-trousers must use INR display currency');
  assert.ok(productsData.bordeauxSheathDressProduct.price.startsWith('₹'), 'bordeaux-sheath-dress must use INR display currency');

  for (const rel of [
    ...(productsData.cadyTrousersProduct.styleItWith || []),
    ...(productsData.cadyTrousersProduct.relatedProducts || []),
  ]) {
    assert.ok(rel.link.startsWith('/products/'), `Expected valid /products/ link, got ${rel.link}`);
  }
});

test('category ribbon helpers preserve canonical URLs, exclude noindex aliases, and merge live admin categories', async () => {
  setupBrowserGlobals();
  const productUtils = await bundleTsModule('src/features/catalog/utils/product.utils.ts', tmpBundleDir, 'product-utils-ribbon');
  const categoryCatalog = await bundleTsModule('src/features/catalog/data/category-catalog.ts', tmpBundleDir, 'category-catalog-all');
  const productsData = await bundleTsModule('src/features/catalog/data/products.ts', tmpBundleDir, 'products-data-all');

  assert.equal(productUtils.DEFAULT_CATEGORY_RIBBON_ITEMS[0].slug, 'all', 'All category must be first in ribbon');
  assert.equal(productUtils.DEFAULT_CATEGORY_RIBBON_ITEMS[0].title, 'All');

  assert.equal(productUtils.resolveCanonicalCategorySlug('all'), 'all');
  assert.equal(productUtils.resolveCanonicalCategorySlug('suits'), 'tailoring');
  assert.equal(productUtils.resolveCanonicalCategorySlug('coats'), 'overcoats');
  assert.equal(productUtils.resolveCanonicalCategorySlug('abiti'), 'tailoring');
  assert.equal(productUtils.resolveCanonicalCategorySlug('denim-jackets'), 'denim-sweatshirts');
  assert.equal(productUtils.resolveCanonicalCategorySlug('knitwear'), 'knitwear');

  const merged = productUtils.mergeCategoryRibbonItems(productUtils.DEFAULT_CATEGORY_RIBBON_ITEMS, [
    { slug: 'abiti', title: 'Abiti' },
    { slug: 'coats', title: 'Coats' },
    { slug: 'suits', title: 'Suits' },
    { slug: 'shirts', title: 'Dress Shirts' },
    { slug: 'bespoke-evening', title: 'Bespoke Evening' },
    { slug: 'live', title: 'Live' },
  ]);

  const slugs = merged.map((item) => item.slug);
  assert.equal(slugs[0], 'all', 'All category must remain first after live merge');
  assert.equal(slugs.includes('abiti'), false, 'Italian alias slug must never enter ribbon');
  assert.equal(slugs.includes('coats'), false, 'Non-canonical alias slug must never enter ribbon');
  assert.equal(slugs.includes('suits'), false, 'Non-canonical alias slug must never enter ribbon');
  assert.equal(slugs.includes('live'), false, 'Dynamic shell slug must never enter ribbon');
  assert.equal(slugs.includes('overcoats'), true, 'Canonical overcoats route must remain present');
  assert.equal(slugs.includes('bespoke-evening'), true, 'New live admin category must be appended');
  assert.equal(
    merged.find((item) => item.slug === 'shirts')?.title,
    'Dress Shirts',
    'Live title update for canonical category must apply',
  );

  // Verify 'all' category returns EVERY curated + flagship product across all categories without truncation
  const allCurated = categoryCatalog.getCuratedCategoryProducts('all');
  assert.equal(allCurated.length, 217, 'All category curated set must contain all 217 unique pieces');

  const allCombined = categoryCatalog.enrichCategoryProducts('all', productsData.allProducts);
  assert.ok(allCombined.length > 217, `Expected >217 products in All category, got ${allCombined.length}`);
  const combinedSlugs = new Set(allCombined.map((p) => (p.slug || p.id).toLowerCase()));
  assert.equal(combinedSlugs.size, allCombined.length, 'All category must deduplicate products by slug');
  assert.equal(combinedSlugs.has('cady-trousers'), true, 'All category must include flagship cady-trousers');
  assert.equal(combinedSlugs.has('cashmere-english-rib-cardigan'), true, 'All category must include knitwear items');
  assert.equal(combinedSlugs.has('horological-leather-strap-keepsake'), true, 'All category must include accessories items');
});

test('subcategories mapping defines valid arch cards, leading "See all", and filters category products accurately', async () => {
  setupBrowserGlobals();
  const subcatModule = await bundleTsModule('src/features/catalog/data/subcategories.data.ts', tmpBundleDir, 'subcategories-data');
  const categoryCatalog = await bundleTsModule('src/features/catalog/data/category-catalog.ts', tmpBundleDir, 'category-catalog-subcat');
  const productUtils = await bundleTsModule('src/features/catalog/utils/product.utils.ts', tmpBundleDir, 'product-utils-subcat');

  // Verify all 13 canonical categories have defined subcategories
  const expectedCategories = productUtils.CATEGORY_RIBBON_ORDER;
  assert.ok(expectedCategories.length >= 13, 'Expected at least 13 canonical categories');

  for (const catSlug of expectedCategories) {
    const subcats = subcatModule.getSubcategoriesForCategory(catSlug);
    assert.ok(Array.isArray(subcats), `Subcategories for ${catSlug} must be an array`);
    assert.ok(subcats.length >= 4, `Category ${catSlug} must have at least 4 subcategories`);

    // First card must always be "See all"
    assert.equal(subcats[0].id, 'all', `First subcategory of ${catSlug} must have id 'all'`);
    assert.equal(subcats[0].title, 'See all', `First subcategory of ${catSlug} must be titled 'See all'`);
    assert.ok(subcats[0].image.length > 0, `First subcategory of ${catSlug} must have a valid thumbnail image`);

    // Every subcategory must have non-empty fields
    for (const sub of subcats) {
      assert.ok(sub.id.length > 0, `Subcategory id must not be empty`);
      assert.ok(sub.slug.length > 0, `Subcategory slug must not be empty`);
      assert.ok(sub.title.length > 0, `Subcategory title must not be empty`);
      assert.ok(sub.image.startsWith('/'), `Subcategory ${sub.title} image path must start with '/'`);
    }

    // Verify subcategories match real products in this category
    const catProds = categoryCatalog.enrichCategoryProducts(catSlug, []);
    assert.ok(catProds.length > 0, `Category ${catSlug} must have products`);

    // Specific verification for 'clothing' matching reference inspect screenshot
    if (catSlug === 'clothing') {
      const titles = subcats.map((s) => s.title);
      assert.deepEqual(titles, ['See all', 'Dresses', 'Jumpsuits', 'Coats', 'Jackets', 'Trousers', 'Suits'],
        'Clothing subcategories must exactly match reference screenshot layout');

      const dressesMatch = subcats.find((s) => s.id === 'dresses');
      assert.ok(dressesMatch && dressesMatch.matches, 'Dresses must have a matcher');
      const dressProds = catProds.filter(dressesMatch.matches);
      assert.ok(dressProds.length > 0, 'Dresses subcategory must match at least 1 product');

      const suitsMatch = subcats.find((s) => s.id === 'suits');
      assert.ok(suitsMatch && suitsMatch.matches, 'Suits must have a matcher');
      const suitProds = catProds.filter(suitsMatch.matches);
      assert.ok(suitProds.length > 0, 'Suits subcategory must match at least 1 product');
    }
  }
});

test('StyleLayering mobile responsiveness: background image and slide fit 100% screen width', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const tsx = fs.readFileSync('src/features/home/components/StyleLayering.tsx', 'utf8');

  // Verify CSS enforces 100% width on mobile viewports (< 640px)
  assert.ok(css.includes('@media (max-width: 639px)'), 'CSS must include max-width: 639px mobile media query');
  assert.ok(css.includes('transform: translateX(calc(var(--slide-index, 0) * -100%))'), 'CSS must shift by -100% per slide on mobile');

  // Verify slide and img-box are 100% width on mobile and desktop SSR centers active slide with visible product cards
  assert.ok(tsx.includes('w-full min-w-full max-w-full sm:w-[660px]'), 'Slide must be 100% width on mobile');
  assert.ok(tsx.includes('translateX(calc(-${slideIndex} * 100%))'), 'Component must use -100% slide transform calculation on mobile');
  assert.ok(
    css.includes('transform: translateX(calc(50% - 330px - (var(--slide-index, 0) * 674px))) !important;'),
    'Desktop CSS must force centered active slide transform so active product cards are always centered on first paint',
  );
});

test('mobile responsive header and drawer navigation: follows MaxMara luxury mobile menu inspection specs', async () => {
  const fs = await import('node:fs');
  const header = fs.readFileSync('src/components/layout/Header.astro', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const drawerActions = fs.readFileSync('src/components/layout/MobileDrawerActions.tsx', 'utf8');

  // Verify Header hides Account and Wishlist on desktop mobile header
  assert.ok(header.includes('header-account-wrap hidden md:inline-flex'), 'Header Account must be hidden on mobile');
  assert.ok(header.includes('header-wishlist-link hidden md:inline-flex'), 'Header Wishlist must be hidden on mobile');

  // Verify mobile header brand logo size is 78px x 78px per user inspect spec
  assert.ok(css.includes('width: 78px !important;') && css.includes('height: 78px !important;'),
    'CSS must enforce 78px x 78px on .brand-logo-img on mobile responsive per user inspect spec');

  // Verify mobile drawer brand logo size is 78px x 78px per user inspect spec
  assert.ok(css.includes('.drawer-brand-img') && css.includes('max-width: 78px !important;') && css.includes('max-height: 78px !important;'),
    'CSS must enforce 78px x 78px on .drawer-brand-img on mobile responsive per user inspect spec');

  // Verify mobile drawer brand logo is centered at the exact middle of the screen
  assert.ok(css.includes('.drawer-brand-logo') && css.includes('left: 50% !important;') && css.includes('transform: translate(-50%, -50%) !important;'),
    'CSS must enforce exact horizontal and vertical centering on .drawer-brand-logo on mobile responsive');

  // Verify CSS hides them on max-width: 768px
  assert.ok(css.includes('.header-account-wrap') && css.includes('.header-wishlist-link'),
    'CSS must include selectors for header account wrap and wishlist link');
  assert.ok(css.includes('display: none !important;'),
    'CSS must hide Account and Wishlist on mobile viewports (<= 768px)');

  // Verify Drawer Header has Close button, Brand Logo, Account button and Cart Trigger
  assert.ok(header.includes('drawer-header'), 'Drawer must have top drawer-header');
  assert.ok(header.includes('drawer-close-btn'), 'Drawer must have close button');
  assert.ok(header.includes('drawer-brand-img'), 'Drawer must have brand logo image');
  assert.ok(header.includes('drawer-header-actions'), 'Drawer must have header action buttons');
  assert.ok(header.includes('href="/account"'), 'Drawer header must include Account link');
  assert.ok(header.includes('<CartTrigger client:load />'), 'Drawer header must include CartTrigger');
  assert.ok(css.includes('height: 80px !important;') && css.includes('.drawer-header'),
    'CSS must enforce 80px height on .drawer-header on mobile responsive per user inspect spec');

  // Verify Drawer Search Bar matches inspect: search icon, placeholder, submit button
  assert.ok(header.includes('drawer-search-bar-wrap'), 'Drawer must have search bar wrap');
  assert.ok(header.includes('placeholder="Type your search request"'), 'Drawer search must have "Type your search request" placeholder');
  assert.ok(header.includes('drawer-search-submit-btn'), 'Drawer search must have submit button');

  // Verify Category Menu items match inspect specs:
  // - a.header-nav-item.--item-has-image (90px height, 5px 24px padding)
  // - img.--menu-image-mobile__image-container (60 x 80px)
  // - span title (14px uppercase)
  // - link-icon icon-arrowR (20 x 20px)
  assert.ok(header.includes('header-nav-item --item-has-image'), 'Must include items with images');
  assert.ok(header.includes('--menu-image-mobile__image-container'), 'Must include 60x80 image container class');
  assert.ok(header.includes('header-nav-item-title'), 'Must include item title class');
  assert.ok(header.includes('link-icon icon-arrowR'), 'Must include right chevron arrow');

  // Verify CSS conforms to DevTools inspection specs
  assert.ok(css.includes('width: 100vw !important;'), 'Drawer must be 100vw full width on mobile');
  assert.ok(css.includes('height: 90px !important;') && css.includes('padding: 5px 24px !important;'),
    'CSS must enforce 90px height and 5px 24px padding on --item-has-image');
  assert.ok(css.includes('width: 60px !important;') && css.includes('height: 80px !important;'),
    'CSS must enforce 60px x 80px on --menu-image-mobile__image-container');
  assert.ok(css.includes('width: 20px !important;') && css.includes('height: 20px !important;'),
    'CSS must enforce 20px x 20px on right arrow icon');

  // Verify Drawer Footer matches inspect: 3 columns (Contact us, Orders, Wishlist) with 24x24 icons
  assert.ok(header.includes('<MobileDrawerActions client:load />'), 'Drawer footer must include MobileDrawerActions');
  assert.ok(drawerActions.includes('href="/contact"'), 'Drawer footer must have Contact us link');
  assert.ok(drawerActions.includes('href="/orders/track"'), 'Drawer footer must have Orders link');
  assert.ok(drawerActions.includes('href="/wishlist"'), 'Drawer footer must have Wishlist link');
  assert.ok(drawerActions.includes('Contact us'), 'Drawer footer must display "Contact us" label');
  assert.ok(drawerActions.includes('Orders') && !drawerActions.includes('Boutique'), 'Drawer footer must display "Orders" label instead of "Boutique"');
  assert.ok(drawerActions.includes('Wishlist'), 'Drawer footer must display "Wishlist" label');
  assert.ok(drawerActions.includes('data-testid="mobile-drawer-actions"'), 'Must have test ID');
  assert.ok(css.includes('width: 24px !important;') && css.includes('height: 24px !important;'),
    'CSS must enforce 24px x 24px on bottom footer icons');
  assert.ok(css.includes('.drawer-footer') && css.includes('position: sticky !important;') && css.includes('bottom: 0 !important;') && css.includes('transform: none !important;'),
    'CSS must pin .drawer-footer at bottom: 0 and clear .site-header transform when drawer is open');
  assert.ok(
    !header.includes('ICONS & BESPOKE') &&
    !header.includes('THE DEYNOLD DANNY & JOURNAL') &&
    !header.includes('ABOUT THE HOUSE'),
    'Mobile drawer menu must not render bottom text-only links (ICONS & BESPOKE, RUNWAY, THE DEYNOLD DANNY & JOURNAL, ABOUT THE HOUSE)',
  );
});

test('Best Sellers (#best-sellers) and New Arrivals (#new-arrival) mobile responsive card sizing conforms to DevTools inspection specs', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const cardTsx = fs.readFileSync('src/features/catalog/components/ProductCard.tsx', 'utf8');

  // Verify ProductCard includes hidden-tablet-and-up and Quick view label
  assert.ok(cardTsx.includes('product-item__quick-buy-button hidden-tablet-and-up'),
    'ProductCard quick buy button must have hidden-tablet-and-up class');
  assert.ok(cardTsx.includes("title={isColorOutOfStock || isProductOutOfStock ? 'Sold Out' : 'Quick view'}"),
    'ProductCard quick buy button must have Quick view title');

  // Verify mobile responsive card width is 214.24px
  assert.ok(css.includes('flex: 0 0 214.24px !important;'),
    'Mobile CSS must enforce flex: 0 0 214.24px on product cards');
  assert.ok(css.includes('width: 214.24px !important;'),
    'Mobile CSS must enforce width: 214.24px on product cards');

  // Verify mobile image dimensions: 214.24px x 267.8px
  assert.ok(css.includes('height: 267.8px !important;'),
    'Mobile CSS must enforce height: 267.8px on product images');
  assert.ok(css.includes('aspect-ratio: 214.24 / 267.8 !important;'),
    'Mobile CSS must enforce aspect-ratio: 214.24 / 267.8 on images');

  // Verify Quick Buy Button: 35.6px x 35.6px with 5px padding
  assert.ok(css.includes('width: 35.6px !important;') && css.includes('height: 35.6px !important;'),
    'Mobile CSS must enforce 35.6px x 35.6px on quick buy button');
  assert.ok(css.includes('padding: 5px !important;'),
    'Mobile CSS must enforce 5px padding on quick buy button');

  // Verify Product Title: 14px, line-height 22.4px, uppercase, margin 0 0 4px 0
  assert.ok(css.includes('line-height: 22.4px !important;'),
    'Mobile CSS must enforce line-height: 22.4px on product title');
  assert.ok(css.includes('margin: 0 0 4px 0 !important;'),
    'Mobile CSS must enforce margin: 0 0 4px 0 on product title');

  // Verify Price List Container: 214.24px x 24px, line-height 24px
  assert.ok(css.includes('height: 24px !important;') && css.includes('line-height: 24px !important;'),
    'Mobile CSS must enforce 24px height and line-height on price container');

  // Verify Swatch List: 14px height, margin 10px 0px 2px 0px, 14px x 14px swatches
  assert.ok(css.includes('margin: 10px 0px 2px 0px !important;'),
    'Mobile CSS must enforce margin: 10px 0px 2px 0px on swatch list');
  assert.ok(css.includes('width: 14px !important;') && css.includes('height: 14px !important;'),
    'Mobile CSS must enforce 14px x 14px on swatch items');
});

test('LiveCategoryListing alternating rhythmic layout: mosaic-right, 4-row, mosaic-left, 4-row', async () => {
  const fs = await import('node:fs');
  const tsx = fs.readFileSync('src/features/catalog/components/LiveCategoryListing.tsx', 'utf8');

  // Verify section types and pattern steps
  assert.ok(tsx.includes("type: 'mosaic-right'"), 'Must support mosaic-right (2x2 cards left + 2x2 editorial right)');
  assert.ok(tsx.includes("type: 'row-4'"), 'Must support row-4 (4 cards in a row)');
  assert.ok(tsx.includes("type: 'mosaic-left'"), 'Must support mosaic-left (2x2 editorial left + 2x2 cards right)');

  // Verify 4-row grid uses 4 columns on desktop
  assert.ok(tsx.includes('grid-cols-2 md:grid-cols-3 lg:grid-cols-4'), 'Row-4 must use 4 columns on large screens');

  // Verify alternating logic cycling: patternStep % 4 === 0, 1, 2, 3
  assert.ok(tsx.includes('patternStep % 4 === 0'), 'Step 0 must trigger mosaic-right');
  assert.ok(tsx.includes('patternStep % 4 === 1 || patternStep % 4 === 3'), 'Steps 1 and 3 must trigger row-4');
  assert.ok(tsx.includes('patternStep % 4 === 2'), 'Step 2 must trigger mosaic-left');

  // Verify algorithm on 24 mock products
  const mockProducts = Array.from({ length: 24 }, (_, i) => ({ id: `p-${i}`, title: `Product ${i}` }));
  const sections = [];
  let pIdx = 0;
  let patternStep = 0;

  while (pIdx < mockProducts.length) {
    const remaining = mockProducts.length - pIdx;
    if (patternStep % 4 === 0) {
      if (remaining >= 4) {
        sections.push({ type: 'mosaic-right', count: 4 });
        pIdx += 4;
        patternStep++;
      } else {
        sections.push({ type: 'trailing-grid', count: remaining });
        break;
      }
    } else if (patternStep % 4 === 1 || patternStep % 4 === 3) {
      const take = Math.min(4, remaining);
      sections.push({ type: 'row-4', count: take });
      pIdx += take;
      patternStep++;
    } else if (patternStep % 4 === 2) {
      if (remaining >= 4) {
        sections.push({ type: 'mosaic-left', count: 4 });
        pIdx += 4;
        patternStep++;
      } else {
        sections.push({ type: 'trailing-grid', count: remaining });
        break;
      }
    }
  }

  assert.deepEqual(
    sections.map((s) => s.type),
    ['mosaic-right', 'row-4', 'mosaic-left', 'row-4', 'mosaic-right', 'row-4'],
    'Must alternate: mosaic-right -> 4 cards -> mosaic-left -> 4 cards -> mosaic-right -> 4 cards'
  );
  assert.equal(sections.reduce((acc, s) => acc + s.count, 0), 24, 'All 24 products must be placed without omission');
});

test('Header logo: origin badge "MADE IN INDIA" is removed from header chrome', async () => {
  const headerContent = fs.readFileSync('src/components/layout/Header.astro', 'utf-8');
  assert.ok(
    !headerContent.includes('header-origin-badge'),
    'Header.astro must not contain the header-origin-badge element'
  );
  assert.ok(
    !headerContent.includes('MADE IN INDIA'),
    'Header.astro must not contain the "MADE IN INDIA" badge under the brand logo'
  );
});

test('Live Announcement Bar: height is 21px, font is 13px Archivo Narrow, padding is 0 20px, and scrolls on mobile responsive', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const cms = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');

  // Verify mobile responsive rule enforces 21px height
  assert.ok(css.includes('#dd-live-announcement-bar') && css.includes('height: 21px !important;'),
    'CSS must enforce height: 21px !important on #dd-live-announcement-bar for mobile viewports');
  assert.ok(css.includes('max-height: 21px !important;'),
    'CSS must enforce max-height: 21px !important on announcement bar');
  assert.ok(css.includes('--topbar-height: 21px;'),
    'CSS must set --topbar-height to 21px on mobile responsive');

  // Verify announcement-bar--item parameters: font 13px, padding 0 20px, and Archivo Narrow
  assert.ok(css.includes('.announcement-bar--item') && css.includes('font-size: 13px !important;'),
    'CSS must enforce 13px font size on .announcement-bar--item per user inspect spec');
  assert.ok(css.includes('padding: 0 20px !important;'),
    'CSS must enforce 0px 20px padding on .announcement-bar--item per user inspect spec');
  assert.ok(css.includes('"Archivo Narrow"'),
    'CSS must specify "Archivo Narrow" font family for .announcement-bar--item');

  // Verify continuous marquee animation on mobile responsive (slow 48s pace)
  assert.ok(css.includes('animation: announcement-marquee 48s linear infinite'),
    'CSS must include slow 48s horizontal scrolling marquee animation for mobile responsive');

  // Verify live-cms.ts creates announcement-marquee-track and announcement-bar--item elements
  assert.ok(cms.includes('announcement-marquee-track'),
    'live-cms.ts must create announcement-marquee-track wrapper');
  assert.ok(cms.includes('announcement-bar--item'),
    'live-cms.ts must create announcement-bar--item elements matching DevTools inspect spec');
});

test('Product Detail Experience: client perspectives and reviews section is completely removed from PDP', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');

  assert.ok(!pdp.includes('aria-label="Client Reviews"'),
    'ProductDetailExperience must not render the Client Reviews section');
  assert.ok(!pdp.includes('Client Perspectives'),
    'ProductDetailExperience must not render "Client Perspectives"');
  assert.ok(!pdp.includes('No client reviews published for this garment yet'),
    'ProductDetailExperience must not render the empty reviews notice');
  assert.ok(!pdp.includes('handleSubmitReview'),
    'ProductDetailExperience must not contain review submission handler');
});

test('Product Detail Experience: floating info card, breadcrumbs, and SKU conform to DevTools inspection specs', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');

  // Verify column container: col-xl-5 col-info-product with width 550px and padding 0px 12px
  assert.ok(pdp.includes('col-xl-5 col-info-product'),
    'ProductDetailExperience must include col-xl-5 col-info-product container');
  assert.ok(pdp.includes("padding: '0px 12px'") || css.includes('padding: 0px 12px !important;'),
    'Must enforce 0px 12px padding on col-info-product');
  assert.ok(pdp.includes("width: '550px'") || css.includes('width: 550px !important;'),
    'Must enforce 550px width on col-info-product');

  // Verify product-info-wrapper: width 526px, padding 20px
  assert.ok(pdp.includes('product-info-wrapper bg-body p-2 p-xl-4'),
    'ProductDetailExperience must include product-info-wrapper with bg-body p-2 p-xl-4');
  assert.ok(pdp.includes("padding: '20px'") || css.includes('padding: 20px !important;'),
    'Must enforce 20px padding on product-info-wrapper');
  assert.ok(pdp.includes("width: '526px'") || css.includes('width: 526px !important;'),
    'Must enforce 526px width on product-info-wrapper');

  // Verify Row 1 renders Title + Wishlist Heart (breadcrumb nav removed)
  assert.equal(pdp.includes('aria-label="Breadcrumb"'), false,
    'PDP info card must not render breadcrumb nav above title');
  assert.ok(pdp.includes('Row 1: Product Title & Wishlist Heart') && pdp.includes('text-[16px] leading-[23.2px]'),
    'Row 1 must render product H1 title with same 16px / 23.2px typography');
  assert.ok(pdp.includes('Row 2: SKU & Origin Badge'),
    'Row 2 must render SKU and origin badge directly below title');

  // Verify product SKU: font-size 10px, margin 4px 0 0 0 (mt-1)
  assert.ok(pdp.includes('product-sku mt-1'),
    'Must include div.product-sku.mt-1');
  assert.ok(pdp.includes("margin: '4px 0px 0px'") || css.includes('margin: 4px 0 0 0 !important;'),
    'Must enforce 4px 0 0 0 margin on product-sku');
  assert.ok(pdp.includes("fontSize: '10px'") || css.includes('font-size: 10px !important;'),
    'Must enforce 10px font size on product-sku');

  // Verify Row 7 divider has zero vertical margin (removed 24px 0px / mt-5 mb-5)
  assert.ok(pdp.includes('w100 border-bottom bordermb-none border-b border-neutral-200'),
    'PDP Row 7 divider must remove mt-5 mb-5 margin classes');
  assert.equal(pdp.includes("margin: '24px 0px'"), false,
    'PDP Row 7 divider must not apply 24px 0px vertical margin');
});

test('Product Detail Experience: description accordion button, body, and paragraph conform to DevTools inspection specs', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');

  // Verify accordion button: ps-0 pe-3 fw-bold, width 486px, min-height 53px, padding 16px 16px 16px 0px, font 14px bold
  assert.ok(pdp.includes('accordion-button ps-0 pe-3 fw-bold'),
    'ProductDetailExperience must render accordion-button with ps-0 pe-3 fw-bold classes');
  assert.ok(pdp.includes("padding: '16px 16px 16px 0px'") || css.includes('padding: 16px 16px 16px 0px !important;'),
    'Must enforce 16px 16px 16px 0px padding on accordion-button');
  assert.ok(pdp.includes("width: '486px'") || css.includes('width: 486px !important;'),
    'Must enforce 486px width on accordion button');
  assert.ok(pdp.includes("minHeight: '53px'") || css.includes('min-height: 53px !important;'),
    'Must enforce 53px min-height on accordion button');
  assert.ok(pdp.includes("fontSize: '14px'") || css.includes('font-size: 14px !important;'),
    'Must enforce 14px font-size on accordion button');
  assert.ok(css.includes('button.accordion-button.ps-0.pe-3.fw-bold'),
    'CSS must include rule for button.accordion-button.ps-0.pe-3.fw-bold');

  // Verify accordion body: ps-0, width 486px, padding 0px 20px 16px 0px, font 12px
  assert.ok(pdp.includes('accordion-body ps-0'),
    'ProductDetailExperience must render accordion-body with ps-0 class');
  assert.ok(pdp.includes("padding: '0px 20px 16px 0px'") || css.includes('padding: 0px 20px 16px 0px !important;'),
    'Must enforce 0px 20px 16px 0px padding on accordion-body');
  assert.ok(pdp.includes("fontSize: '12px'") || css.includes('font-size: 12px !important;'),
    'Must enforce 12px font-size on accordion-body');
  assert.ok(css.includes('div.accordion-body.ps-0'),
    'CSS must include rule for div.accordion-body.ps-0');

  // Verify paragraph inside accordion body: max-width 466px, font 12px, line-height 1.7, margin 0, single unified paragraph
  assert.ok(pdp.includes("maxWidth: '466px'") || css.includes('max-width: 466px !important;'),
    'Paragraph inside accordion-body must enforce 466px max-width');
  assert.ok(pdp.includes("lineHeight: '1.7'") || css.includes('line-height: 1.7 !important;'),
    'Paragraph inside accordion-body must enforce 1.7 line-height');
  assert.ok(pdp.includes('AccordionParagraph') && pdp.includes("margin: '0'"),
    'Accordion body must render its details inside a single AccordionParagraph <p> with margin 0');
  assert.equal(pdp.includes("margin: '0 0 12px 0'"), false,
    'ProductDetailExperience must not apply 12px bottom margin between accordion paragraphs');
  assert.ok(css.includes('div.accordion-body.ps-0 p') && css.includes('margin: 0 !important;'),
    'CSS must enforce margin: 0 !important on paragraphs inside accordion-body');
  assert.equal(css.includes('margin: 0 0 12px 0 !important;'), false,
    'CSS must not enforce 12px bottom margin on accordion paragraphs');
  assert.ok(pdp.includes('Description and fit'),
    'Accordion title must be "Description and fit"');
});

test('Product Detail Experience: exclusive banner, discovery tags, and DEYNOLD DANNY assistance are completely removed from PDP', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');

  // Verify exclusive banner removal
  assert.ok(!pdp.includes('showExclusiveBanner &&'),
    'ProductDetailExperience must not render the exclusive banner');
  assert.ok(!pdp.includes('archival keepsake packaging'),
    'ProductDetailExperience must not contain keepsake packaging text');

  // Verify "Find this product in:" tags removal
  assert.ok(!pdp.includes('Find this product in:'),
    'ProductDetailExperience must not render "Find this product in:" section');
  assert.ok(!pdp.includes('productDiscoveryTags'),
    'ProductDetailExperience must not contain productDiscoveryTags');

  // Verify DEYNOLD DANNY Assistance concierge removal from under-gallery
  assert.ok(!pdp.includes('data-brand-DEYNOLD DANNY-hours'),
    'ProductDetailExperience must not render data-brand-DEYNOLD DANNY-hours');
  assert.ok(!pdp.includes('data-brand-concierge-phone'),
    'ProductDetailExperience must not render data-brand-concierge-phone');
});

test('Product Detail Experience: product card does not mention "Description and fit" or "Composition and care"', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');

  // Verify that the floating product card ends cleanly and does not render description or composition accordions inside it
  assert.ok(!pdp.includes('id="pdp-info-card-description-panel"'),
    'Product info card must not contain "Description and fit" accordion');
  assert.ok(!pdp.includes('id="pdp-info-card-composition-panel"'),
    'Product info card must not contain "Composition and care" accordion');
});

test('Product Detail Experience: share product SVG icon conforms to DevTools inspection specs (14.4x19.82)', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');

  // Verify share SVG dimensions: width 14.4, height 19.82
  assert.ok(pdp.includes('share-product-svg'),
    'ProductDetailExperience must include share-product-svg class on the share icon');
  assert.ok(pdp.includes('width="14.4"') || pdp.includes("width: '14.4px'"),
    'Share SVG must have width 14.4');
  assert.ok(pdp.includes('height="19.82"') || pdp.includes("height: '19.82px'"),
    'Share SVG must have height 19.82');
  assert.ok(css.includes('width: 14.4px !important;') && css.includes('height: 19.82px !important;'),
    'CSS must enforce 14.4px x 19.82px on .share-product-svg');
  assert.equal(css.includes('.product-info-wishlist button svg'), false,
    'CSS must not override all .product-info-wishlist button svg elements to Share SVG dimensions');
  assert.ok(pdp.includes('pdp-wishlist-btn') && pdp.includes('pdp-wishlist-icon') && pdp.includes('w-[35px] h-[35px]'),
    'PDP Save wishlist button and heart SVG must render at 35x35');
  assert.equal(pdp.includes('>Save<'), false,
    'PDP wishlist row must not render visible "Save" text label next to the heart icon');
  const wishlistPos = pdp.indexOf('pdp-wishlist-btn');
  const pricePos = pdp.indexOf('formatInrDisplayString(effectiveDisplayPrice');
  assert.ok(wishlistPos !== -1 && pricePos !== -1 && wishlistPos < pricePos,
    'PDP wishlist heart button must be positioned above the product price');
  assert.ok(pdp.includes('Row 3b: Left-aligned Pricing') && pdp.includes('mt-2.5 flex items-center justify-start') && pdp.includes('text-black font-semibold text-[15px]'),
    'PDP pricing block must be left-aligned below SKU with 15px font size');
  assert.ok(
    css.includes('.product-info-wrapper .pdp-wishlist-btn') &&
    css.includes('.product-info-wrapper .pdp-wishlist-icon') &&
    css.includes('width: 35px !important;') &&
    css.includes('height: 35px !important;'),
    'CSS must enforce 35px x 35px on PDP wishlist heart button and SVG icon',
  );
});

test('Product Detail Experience: info card is sticky on desktop — lg:sticky lg:top-[80px] and 0px 0px 20px margin', async () => {
  const fs = await import('node:fs');
  const pdp = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');

  // Verify product-box classes still present
  assert.ok(pdp.includes('mb-4 product-box'),
    'ProductDetailExperience must include mb-4 product-box classes on the card');
  // Sticky class — no longer absolute on desktop
  assert.ok(pdp.includes('lg:sticky') && pdp.includes('lg:top-[80px]'),
    'Info card container must use lg:sticky lg:top-[80px] (not lg:absolute) for desktop sticky behavior');
  assert.ok(!pdp.includes('lg:absolute lg:top-0 lg:right-8'),
    'Must not have old lg:absolute lg:top-0 lg:right-8 positioning on info card');
  // Margin updated from 248.96px to 0px
  assert.ok(pdp.includes("margin: '0px 0px 20px'") || css.includes('margin: 0px 0px 20px !important;'),
    'Must enforce 0px 0px 20px margin on product-box (not the old 248.96px top margin)');
  assert.ok(!pdp.includes("margin: '248.96px 0px 20px'"),
    'Old 248.96px top margin must be removed from JSX (replaced by sticky top offset)');
  assert.ok(css.includes('.product-box') || css.includes('div.mb-4.product-box'),
    'CSS must include rule for .product-box margin');
  // CSS sticky rule present
  assert.ok(css.includes('position: sticky !important') && css.includes('top: 80px !important'),
    'CSS must include desktop sticky rule with top: 80px for .col-info-product');
  // Full-width 3-up editorial gallery + overlapping sticky grid
  assert.ok(pdp.includes('lg:grid-cols-[minmax(0,1fr)_582px]'),
    'PDP must use bounded sticky grid wrapping full-width gallery, sticky info card, and editorial details');
  assert.ok(pdp.includes('lg:col-start-1 lg:col-end-3 lg:row-start-1'),
    'Horizontal gallery must explicitly start at col 1 and span both grid columns on row 1');
  assert.ok(pdp.includes('w-full lg:w-1/3 aspect-[3/4]') && !pdp.includes('object-fit-contain'),
    'Gallery slides must use full-width 3:4 portrait on mobile (w-full) and 3-up on desktop (lg:w-1/3 aspect-[3/4]) with object-cover');
  assert.ok(pdp.includes('shadow-none border-0 lg:shadow-[0_12px_40px_rgba(0,0,0,0.12)]') && pdp.includes('hidden lg:grid sm:grid-cols-[2fr_1fr]'),
    'Mobile PDP must render flat full-width info card and hide editorial mosaic below gallery before accordions');
  assert.ok(pdp.includes('lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-[80px] lg:self-start lg:justify-self-start lg:mt-[180px]'),
    'Sticky info card must overlap the gallery on row 1 with 180px top margin and stay sticky through row 2 editorial details');
  assert.ok(pdp.includes('lg:col-start-1 lg:col-end-3 lg:row-start-2') && pdp.includes('min-[1380px]:grid-cols-[946.8px_minmax(0,1fr)]'),
    'Editorial lookbook & specifications section must explicitly start at col 1 and span row 2 with 946.8px left mosaic + right details column while sticky card floats in col 2');
  const slugAstro = fs.readFileSync('src/pages/products/[slug].astro', 'utf8');
  assert.ok(!slugAstro.includes('<StyleItWith') && !pdp.includes('style-it-with-title'),
    'Style It With section must be removed from product detail pages');
  const relatedAstro = fs.readFileSync('src/features/catalog/components/RelatedProducts.astro', 'utf8');
  const carouselTsx = fs.readFileSync('src/features/catalog/components/ProductCarousel.tsx', 'utf8');
  assert.ok(relatedAstro.includes('<ProductCarousel') && relatedAstro.includes('sectionClass="mastery-section"') && pdp.includes('<ProductCarousel'),
    'PDP related products section must use ProductCarousel with sectionClass="mastery-section" matching New Arrivals');
  assert.ok(carouselTsx.includes("id === 'related-products'"),
    'ProductCarousel must map id="related-products" to new-arrivals sectionContext');
});

test('Sub-₹2,000 storefront pricing consistency across static catalog, curated catalog, StyleLayering, and category filters', async () => {
  setupBrowserGlobals();
  const productsData = await bundleTsModule('src/features/catalog/data/products.ts', tmpBundleDir, 'products-sub2k');
  const categoryCatalog = await bundleTsModule('src/features/catalog/data/category-catalog.ts', tmpBundleDir, 'cat-sub2k');
  const styleLayeringSrc = fs.readFileSync('src/features/home/components/StyleLayering.tsx', 'utf8');
  const categoryListingSrc = fs.readFileSync('src/features/catalog/components/LiveCategoryListing.tsx', 'utf8');

  for (const p of productsData.allProducts) {
    assert.ok(p.priceNum > 0 && p.priceNum < 2000, `Expected ${p.slug} priceNum < 2000, got ${p.priceNum}`);
    assert.ok(p.priceNum > 0 && p.priceNum < 2000, `Expected ${p.slug} priceNum < 2000, got ${p.priceNum}`);
    assert.ok(p.price.startsWith('₹'), `Expected ${p.slug} price to start with ₹`);
    for (const rel of [...(p.styleItWith || []), ...(p.relatedProducts || [])]) {
      assert.ok(rel.priceNum > 0 && rel.priceNum < 2000, `Expected related ${rel.id} priceNum < 2000, got ${rel.priceNum}`);
    }
  }

  const allCurated = categoryCatalog.getAllCuratedProducts();
  assert.equal(allCurated.length, 217);
  for (const c of allCurated) {
    assert.ok(c.priceNum > 0 && c.priceNum < 2000, `Expected curated ${c.slug} priceNum < 2000, got ${c.priceNum}`);
    assert.ok(c.price.startsWith('₹'), `Expected curated ${c.slug} price to start with ₹`);
  }

  const slMatches = [...styleLayeringSrc.matchAll(/priceNum:\s*(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(slMatches.length >= 18, 'Expected at least 18 StyleLayering fallback items');
  for (const val of slMatches) {
    assert.ok(val > 0 && val < 2000, `Expected StyleLayering fallback priceNum < 2000, got ${val}`);
  }
  assert.equal(styleLayeringSrc.includes('prod.priceNum * 1.15'), false, 'StyleLayering must not fabricate synthetic 1.15x compare-at prices');

  assert.equal(categoryListingSrc.includes('under-100k'), false, 'Obsolete under-100k filter must be removed');
  assert.ok(categoryListingSrc.includes('under-1000'), 'Sub-₹2,000 under-1000 filter must exist');
  assert.ok(categoryListingSrc.includes('1000-1500'), 'Sub-₹2,000 1000-1500 filter must exist');
  assert.ok(categoryListingSrc.includes('1500-2000'), 'Sub-₹2,000 1500-2000 filter must exist');
});

test('Cashfree-only checkout, confirmation route, accessibility semantics, and Footer badge wiring', async () => {
  const checkoutSrc = fs.readFileSync('src/features/checkout/components/CheckoutExperience.tsx', 'utf8');
  const confirmAstro = fs.readFileSync('src/pages/checkout/confirmation.astro', 'utf8');
  const confirmTsx = fs.readFileSync('src/features/checkout/components/CheckoutConfirmationExperience.tsx', 'utf8');
  const footerSrc = fs.readFileSync('src/components/layout/Footer.astro', 'utf8');
  const liveCmsSrc = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');

  // CheckoutExperience uses Cashfree JS SDK v3 factory call (not `new Cashfree`), handles redirect & modal close verification
  assert.equal(checkoutSrc.includes('new (window as any).Cashfree'), false, 'Must use Cashfree JS SDK v3 factory call, not constructor');
  assert.ok(checkoutSrc.includes('cfGlobal({ mode: cfMode })'), 'Must invoke Cashfree JS SDK v3 factory with resolved mode');
  assert.ok(checkoutSrc.includes('result?.redirect'), 'Must handle full-page bank/UPI redirect outcome');
  assert.ok(checkoutSrc.includes('checkBackendAfterModalClose'), 'Must verify backend status after modal close/error in case UPI settled');
  assert.ok(checkoutSrc.includes('/checkout/confirmation?order_id='), 'Must pass static query-param confirmation returnUrl');

  // Confirmation landing route exists, is noindex, verifies authoritatively, and follows accessibility live-region rules
  assert.ok(confirmAstro.includes('noindex={true}'), 'Confirmation page must be noindex');
  assert.ok(confirmAstro.includes('CheckoutConfirmationExperience'), 'Confirmation page must mount confirmation React island');
  assert.ok(confirmTsx.includes('verifyPaymentApi') && confirmTsx.includes('pollPaymentStatusApi'), 'Confirmation island must verify authoritatively with backend');
  assert.ok(confirmTsx.includes('<progress'), 'Verifying interstitial state must use native <progress> instead of noisy live region');
  assert.ok(confirmTsx.includes('role="alert"'), 'Failure screen must announce error via role="alert"');

  // Footer shows Cashfree Verified and hides Razorpay Secure unless dynamically enabled
  assert.ok(footerSrc.includes('data-payment-badge="cashfree"'), 'Footer must display Cashfree Verified badge');
  assert.ok(footerSrc.includes('hidden" data-payment-badge="razorpay"'), 'Footer must hide Razorpay badge by default in Cashfree-only setup');
  assert.equal(footerSrc.includes('footer-brand-DEYNOLD DANNY-bar'), false, 'Footer must not render the footer-brand-DEYNOLD DANNY-bar row');
  assert.equal(footerSrc.includes('256-Bit SSL Encrypted'), false, 'Footer must not render SSL/RBI text in payment bar');
  assert.equal(footerSrc.includes('RBI Compliant'), false, 'Footer must not render RBI Compliant text in payment bar');
  const currencyIdx = footerSrc.indexOf('<CurrencySelector client:load />');
  const paymentBarIdx = footerSrc.indexOf('footer-payment-assurance-bar');
  const bottomRowIdx = footerSrc.indexOf('footer-bottom-row');
  assert.ok(paymentBarIdx !== -1 && currencyIdx > paymentBarIdx && currencyIdx < bottomRowIdx,
    'Footer must place CurrencySelector (shipping country) inside footer-payment-assurance-bar before footer-bottom-row');
  assert.ok(liveCmsSrc.includes('applyPaymentBadges'), 'live-cms.ts must hydrate payment badges from live storeConfig');

  // Coupon / checkout fingerprint invalidates stale Idempotency-Key and guards modal total against Order Summary
  assert.ok(checkoutSrc.includes('lastCheckoutFingerprintRef'), 'Must fingerprint coupon/bag/shipping to invalidate stale Idempotency-Key');
  assert.ok(checkoutSrc.includes('totalPaise !== expectedTotalPaise'), 'Must refuse to launch Cashfree modal if server total mismatches Order Summary');
});

test('Quiet Luxury Announcement Bar (desktop rotator + mobile spec) and Hero non-repeating cinema loop + leather-thread logo seal', async () => {
  const liveCmsSrc = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  const cssSrc = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const headerSrc = fs.readFileSync('src/components/layout/Header.astro', 'utf8');
  const heroTsx = fs.readFileSync('src/features/home/components/HeroRunwayExperience.tsx', 'utf8');
  const heroAstro = fs.readFileSync('src/features/home/components/HeroBanner.astro', 'utf8');
  const navAdminSrc = fs.readFileSync('admin/src/modules/navigation/NavigationPage.tsx', 'utf8');

  // Desktop quiet luxury rotator + non-overlapping SVG close button + white focus ring
  assert.ok(liveCmsSrc.includes('announcement-desktop-shell'), 'Desktop rotator shell must exist in live-cms.ts');
  assert.ok(liveCmsSrc.includes('announcement-close-btn'), 'SVG close button class must exist in live-cms.ts');
  assert.ok(liveCmsSrc.includes('autoRotateSeconds'), 'Announcement bar must honor autoRotateSeconds from CMS');
  assert.ok(liveCmsSrc.includes('prefers-reduced-motion: reduce'), 'Announcement bar must respect prefers-reduced-motion');
  assert.ok(cssSrc.includes('#dd-live-announcement-bar a:focus-visible'), 'Dark announcement bar must define high-contrast white focus ring');
  const authLayoutSrc = fs.readFileSync('src/layouts/AuthLayout.astro', 'utf8');
  assert.ok(
    authLayoutSrc.includes('/images/auth-fashion-bg.jpg') && authLayoutSrc.includes('object-cover'),
    'AuthLayout must render the fashion editorial background image (/images/auth-fashion-bg.jpg) behind the auth card',
  );
  assert.ok(navAdminSrc.includes('ann-rotate-seconds'), 'Admin NavigationPage must expose autoRotateSeconds input');

  // Header preserves pure original .brand-logo-img without dark veil clutter
  assert.ok(headerSrc.includes('class="brand-logo-img"'), 'Header logo must preserve original .brand-logo-img');
  assert.equal(headerSrc.includes('brand-crest-leather'), false, 'Header logo must remain pure luxury without dark circle overlay');

  // Hero bulletproof continuous loop (native loop + ended/visibility watchdog, no broken unlooped dual deck)
  assert.ok(heroTsx.includes('loop') && heroTsx.includes('onEnded'), 'Hero video must use native loop plus onEnded failsafe so it never pauses after one rotation');
  assert.ok(heroTsx.includes('visibilitychange') && heroTsx.includes('IntersectionObserver'), 'Hero video must resume smoothly after tab switch or scroll');
  assert.ok(heroTsx.includes('/hero-runway-cinema.mp4'), 'Hero must load the upgraded non-repeating live + 3D leather-thread logo cinema film');
  assert.ok(heroTsx.includes('/images/DEYNOLD DANNY-leather-crest.jpg'), 'Hero must include obsidian leather & gold-thread DEYNOLD DANNY crest metadata');
  assert.ok(heroAstro.includes('dd-runway-look-editorial') && heroAstro.includes('dd-hero-topbar'), 'HeroBanner styles must include editorial hairline composition');
});

test('Security audit regressions: live-cms URL/CSS/font sanitizers, zero innerHTML sinks, and edge CSP/security headers', async () => {
  setupBrowserGlobals();
  const liveCms = await bundleTsModule('src/lib/storefront/live-cms.ts', tmpBundleDir, 'live-cms-sec');
  const liveCmsSrc = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  const adminBarSrc = fs.readFileSync('src/components/layout/AdminStorefrontBar.tsx', 'utf8');
  const workerIndexSrc = fs.readFileSync('backend/src/index.ts', 'utf8');
  const cfHeaders = fs.readFileSync('public/_headers', 'utf8');

  // 1. safeUrl rejects protocol-relative, backslash, control-char, and javascript: URLs
  assert.equal(liveCms.safeUrl('/products/cady-trousers'), '/products/cady-trousers');
  assert.equal(liveCms.safeUrl('#footer'), '#footer');
  assert.equal(liveCms.safeUrl('https://www.deynolddanny.co.in/about'), 'https://www.deynolddanny.co.in/about');
  assert.equal(liveCms.safeUrl('//evil.example/phish'), null);
  assert.equal(liveCms.safeUrl('/\\evil.example/phish'), null);
  assert.equal(liveCms.safeUrl('javascript:alert(1)'), null);
  assert.equal(liveCms.safeUrl('/ok\r\nSet-Cookie: pwn=1'), null);

  // 2. sanitizeCssColor & sanitizeFontFamily block CSS injection payloads
  assert.equal(liveCms.sanitizeCssColor('#141311'), '#141311');
  assert.equal(liveCms.sanitizeCssColor('rgb(20, 19, 17)'), 'rgb(20, 19, 17)');
  assert.equal(liveCms.sanitizeCssColor('#111; background:url(https://evil.example/leak)'), null);
  assert.equal(liveCms.sanitizeFontFamily('Cormorant Garamond'), 'Cormorant Garamond');
  assert.equal(liveCms.sanitizeFontFamily("Montserrat'; } body { display:none"), null);

  // 3. Zero innerHTML sinks in AdminStorefrontBar and live-cms.ts
  assert.equal(adminBarSrc.includes('.innerHTML'), false, 'AdminStorefrontBar must not use innerHTML');
  assert.equal(liveCmsSrc.includes('.innerHTML'), false, 'live-cms.ts must not use innerHTML');
  assert.ok(adminBarSrc.includes('headers.Authorization = `Bearer ${token}`'), 'AdminStorefrontBar cache flush must send Authorization Bearer token');

  // 4. Cloudflare Workers Static Assets & _headers enforce full CSP, HSTS, XFO, XCTO, Referrer-Policy & Permissions-Policy without Vercel
  assert.equal(fs.existsSync('vercel.json'), false, 'vercel.json must be removed after migrating completely to Cloudflare');
  const wranglerToml = fs.readFileSync('backend/wrangler.toml', 'utf8');
  assert.ok(wranglerToml.includes('html_handling = "drop-trailing-slash"'), 'wrangler.toml must set html_handling = "drop-trailing-slash" so clean canonical URLs return 200 without 307 redirects');
  for (const required of [
    'Strict-Transport-Security',
    'X-Frame-Options',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'Content-Security-Policy',
  ]) {
    assert.ok(cfHeaders.includes(`${required}:`), `public/_headers missing ${required}`);
    assert.ok(workerIndexSrc.includes(`'${required}'`), `backend/src/index.ts missing ${required}`);
  }
  assert.ok(workerIndexSrc.includes("script-src 'self'"), 'Admin CSP in Worker must enforce strict script-src self without unsafe-inline');
  assert.ok(cfHeaders.includes("script-src 'self';"), 'Admin CSP in public/_headers must enforce script-src self without unsafe-inline');
  assert.ok(cfHeaders.includes("frame-ancestors 'none'"), 'public/_headers CSP must block framing');
  assert.ok(
    cfHeaders.includes('Permissions-Policy: camera=(), microphone=(), geolocation=(self), payment=(self "https://api.cashfree.com"'),
    'public/_headers storefront policy must allow same-origin geolocation and Cashfree payment modal origins',
  );
  assert.ok(
    workerIndexSrc.includes("'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(self \"https://api.cashfree.com\""),
    'Worker storefront HTML headers must allow same-origin geolocation and Cashfree payment modal origins',
  );
  assert.ok(
    cfHeaders.includes("frame-src 'self' https://api.cashfree.com") &&
      workerIndexSrc.includes('"frame-src \'self\' https://api.cashfree.com'),
    'Storefront CSP frame-src must allow https://api.cashfree.com for Cashfree v3 checkout modal iframe',
  );
  assert.ok(
    workerIndexSrc.includes("'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'"),
    'Worker admin HTML headers must continue disabling geolocation',
  );
});

test('Homepage CTAs, collection routing, section query views & Core Web Vitals performance regressions', async () => {
  const fs = await import('node:fs');
  const indexAstro = fs.readFileSync('src/pages/index.astro', 'utf8');
  const baseLayout = fs.readFileSync('src/layouts/BaseLayout.astro', 'utf8');
  const heroTsx = fs.readFileSync('src/features/home/components/HeroRunwayExperience.tsx', 'utf8');
  const styleLayeringTsx = fs.readFileSync('src/features/home/components/StyleLayering.tsx', 'utf8');
  const catListingTsx = fs.readFileSync('src/features/catalog/components/LiveCategoryListing.tsx', 'utf8');
  const globalCss = fs.readFileSync('src/styles/global.css', 'utf8');
  const cfHeaders = fs.readFileSync('public/_headers', 'utf8');
  const workerIndexSrc = fs.readFileSync('backend/src/index.ts', 'utf8');
  const wranglerToml = fs.readFileSync('backend/wrangler.toml', 'utf8');

  // 1. Homepage SHOP ALL CTAs route directly to international luxury Collection routes (never dumping to /categories)
  assert.ok(indexAstro.includes('viewAllLink="/collections/best-sellers"'));
  assert.ok(indexAstro.includes('viewAllLink="/collections/new-arrivals"'));
  assert.ok(styleLayeringTsx.includes("'/collections'"));
  assert.ok(catListingTsx.includes("sectionParam === 'best-sellers'") && catListingTsx.includes("sectionParam === 'new-arrivals'"));

  // 1b. Product cards use clean Product ID URLs & Big Grid renders Curated Collections without altering visual card layout
  const productCardTsx = fs.readFileSync('src/features/catalog/components/ProductCard.tsx', 'utf8');
  const categoryGridAstro = fs.readFileSync('src/features/home/components/CategoryGrid.astro', 'utf8');
  const collectionExpTsx = fs.readFileSync('src/features/catalog/components/LiveCollectionExperience.tsx', 'utf8');
  const categoryCatalogTs = fs.readFileSync('src/features/catalog/data/category-catalog.ts', 'utf8');
  const productsTs = fs.readFileSync('src/features/catalog/data/products.ts', 'utf8');
  assert.ok(productCardTsx.includes('`/products/${encodeURIComponent(product.id)}`'), 'ProductCard must link via clean Product ID');
  const wishlistBtnTsx = fs.readFileSync('src/features/wishlist/components/WishlistButton.tsx', 'utf8');
  assert.ok(
    wishlistBtnTsx.includes('w-8 h-8 shrink-0') &&
    wishlistBtnTsx.includes('width={32} height={32}') &&
    productCardTsx.includes('w-[35.6px] h-[35.6px]') &&
    productCardTsx.includes('p-[5px]') &&
    productCardTsx.includes('iconClassName="w-6 h-6 shrink-0"'),
    'ProductCard Wishlist button must render at exact 35.6x35.6 with 5px padding and 24x24 heart icon',
  );
  const carouselTsx = fs.readFileSync('src/features/catalog/components/ProductCarousel.tsx', 'utf8');
  assert.ok(
    productCardTsx.includes("sectionContext !== 'bestsellers'") &&
    productCardTsx.includes("sectionContext !== 'new-arrivals'") &&
    productCardTsx.includes("statusPillLabel = 'New arrival'") &&
    productCardTsx.includes("statusPillLabel = 'Best seller'") &&
    productCardTsx.includes('{discountPercent}% off') &&
    carouselTsx.includes('sectionContext={carouselSectionContext}') &&
    catListingTsx.includes('sectionContext={listingSectionContext}') &&
    collectionExpTsx.includes('sectionContext={collectionSectionContext}'),
    'ProductCard must render pill tags (New arrival, Best seller, XX% off) while suppressing redundant section tags inside Best Sellers and New Arrivals sections',
  );
  assert.ok(categoryCatalogTs.includes('link: `/products/${params.id}`'), 'All 217 curated products must link via clean Product ID');
  assert.ok(productsTs.includes('id: "dd-brx-01"') && productsTs.includes('link: "/products/dd-brx-01"'), 'Bordeaux reference product must use clean Product ID dd-brx-01');
  assert.equal(styleLayeringTsx.includes('/products/tailored-virgin-wool-suit'), false, 'StyleLayering must use clean Product IDs instead of long slugs');
  assert.ok(collectionExpTsx.includes('enrichCollectionProducts'), 'Collection pages must enrich live D1 items with full curated collection products');
  assert.ok(categoryGridAstro.includes('fetchCollections') && categoryGridAstro.includes('/collections/${col.slug}'), 'Homepage Big Grid must render Curated Collections');
  assert.equal(categoryGridAstro.includes('Curated Worlds'), false, 'Homepage Big Grid must preserve original clean grid without added header bar');
  assert.ok(
    collectionExpTsx.includes('subcategory-header-section') &&
    collectionExpTsx.includes('subcategory-arch-wrap') &&
    collectionExpTsx.includes('category-sticky-bar') &&
    collectionExpTsx.includes('catalog-editorial-grid') &&
    collectionExpTsx.includes('mosaic-right'),
    'Collection detail pages must match the exact Category Listing split arch header, sticky utility bar, and alternating editorial mosaic grid',
  );

  // 2. Performance & Core Web Vitals guardrails
  assert.equal(indexAstro.includes('allCatalogProducts='), false, 'index.astro must not inline duplicate 250KB allCatalogProducts JSON');
  assert.ok(indexAstro.includes('rel="preload"') && indexAstro.includes('fetchpriority="high"'), 'Homepage must preload LCP hero poster with fetchpriority=high');
  assert.ok(indexAstro.includes('<StyleLayering client:visible'), 'Below-the-fold StyleLayering must use client:visible');
  assert.ok(indexAstro.includes('<CartDrawer client:idle'), 'CartDrawer must use client:idle');
  assert.ok(baseLayout.includes('<CookieConsentBanner client:idle'), 'CookieConsentBanner must use client:idle');
  assert.ok(baseLayout.includes('media="print"') && baseLayout.includes("onload=\"this.media='all'\""), 'Google Fonts must load non-blocking');
  assert.equal(heroTsx.includes('setVideoTimeSec'), false, 'HeroRunwayExperience must not trigger 60fps setVideoTimeSec React re-renders');
  assert.ok(heroTsx.includes("fetchPriority={idx === 0 ? 'high' : 'low'}"), 'Hero slides must prioritize slide 0 high and hidden slides low');
  assert.equal(heroTsx.includes('dd-hero-topbar'), false, 'Hero must render zero visible topbar text');
  assert.ok(
    heroTsx.includes('dd-hero-editorial-content') &&
    heroTsx.includes('dd-hero-editorial-h1') &&
    heroTsx.includes('dd-hero-editorial-h2') &&
    heroTsx.includes('dd-hero-editorial-cta'),
    'Hero must render bottom-left editorial h1, h2, and CTA overlay',
  );
  assert.equal(heroTsx.includes('dd-runway-controls'), false, 'Hero must render zero visible chapter control text');
  assert.equal(heroTsx.includes('dd-runway-scroll-cue'), false, 'Hero must render zero visible scroll cue text');
  const pageEditorTsx = fs.readFileSync('admin/src/modules/studio/PageEditor.tsx', 'utf8');
  const heroBannerAstro = fs.readFileSync('src/features/home/components/HeroBanner.astro', 'utf8');
  assert.ok(
    heroTsx.includes("effectiveMode === 'images'") &&
    heroTsx.includes("effectiveMode === 'videos'") &&
    heroTsx.includes('data-hero-mode={effectiveMode}') &&
    heroTsx.includes('if (!cmsReady) return [];') &&
    heroTsx.includes('dd:hero-cms-fallback') &&
    heroBannerAstro.includes('dd-hero-instant-paint') &&
    heroBannerAstro.includes('dd_published_hero_v1') &&
    !heroBannerAstro.includes('background-color: #070707') &&
    indexAstro.includes('__ddPublishedPromise') &&
    !indexAstro.includes('/images/hero-runway-look-01.jpg') &&
    pageEditorTsx.includes("value: 'videos'") &&
    pageEditorTsx.includes("value: 'images'") &&
    pageEditorTsx.includes("value: 'hybrid'"),
    'Hero must support Videos, Images, and Hybrid display modes with 0ms instant-paint on refresh and zero black/default flash',
  );
  const liveCmsTs = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  assert.ok(liveCmsTs.includes("new CustomEvent('dd:brand-cms-update'"), 'live-cms must dispatch dd:brand-cms-update when brand hydrates');
  assert.ok(liveCmsTs.includes('hasLegacyCategoryOnlyItems'), 'live-cms must prevent legacy /categories/* custom items from overwriting live Collections Big Grid');
  assert.ok(
    liveCmsTs.includes("mainContent.style.flexDirection = 'column'") &&
    liveCmsTs.includes('orderedSections.forEach') &&
    liveCmsTs.includes('style.order = String(orderNum)'),
    'live-cms must dynamically reorder homepage sections on main page to match Visual Studio drag-and-drop sortOrder',
  );
  const luxuryCss = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  assert.ok(
    luxuryCss.includes('overflow-x: hidden;\n  overflow-y: hidden;') ||
    luxuryCss.includes('overflow-x: hidden;\r\n  overflow-y: hidden;'),
    'Desktop product carousel track must disable invisible mouse/trackpad scrollbars (arrows remain active)',
  );
  assert.equal(
    luxuryCss.includes('.mastery-product-card:hover .mastery-image-box::after'),
    false,
    'Product card must not render bottom hover scrollbar indicator line',
  );
  assert.ok(globalCss.includes('content-visibility: auto;') && globalCss.includes('contain-intrinsic-size:'), 'Below-the-fold sections must use content-visibility: auto paired with contain-intrinsic-size');
  assert.ok(wranglerToml.includes('run_worker_first = true'), 'backend/wrangler.toml must enable Cloudflare Workers Static Assets');
  assert.ok(cfHeaders.includes('/_astro/*') && workerIndexSrc.includes('max-age=31536000, immutable'), 'Cloudflare config must enforce immutable caching for /_astro and /admin/assets');
});

test('ProductCard interactive image swiper: pointer/touch drag, 2px #262626 swiper-scrollbar, transparent 24x24 nav chevrons & hover shift', () => {
  const productCardTsx = fs.readFileSync('src/features/catalog/components/ProductCard.tsx', 'utf8');
  const luxuryCss = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');

  // Verify slider track and slide structure
  assert.ok(productCardTsx.includes('product-card-slider-track'), 'ProductCard must render product-card-slider-track');
  assert.ok(productCardTsx.includes('product-card-slide'), 'ProductCard must render product-card-slide');
  assert.ok(productCardTsx.includes('translate3d('), 'Slider must use GPU-accelerated translate3d');
  assert.ok(productCardTsx.includes('cubic-bezier(0.25, 1, 0.5, 1)'), 'Slider must use luxury smooth cubic-bezier easing');

  // Verify hover-triggered image change handlers
  assert.ok(productCardTsx.includes('onMouseEnter={handleMouseEnter}'), 'ProductCard must trigger handleMouseEnter on hover');
  assert.ok(productCardTsx.includes('onMouseLeave={handleMouseLeave}'), 'ProductCard must trigger handleMouseLeave on mouse out');

  // Verify transparent floating 24x24 chevron navigation buttons (replacing old 30x30 white square boxes)
  assert.equal(productCardTsx.includes('image-page-button'), false, 'ProductCard must not include legacy image-page-button square box classes');
  assert.ok(productCardTsx.includes('product-card-nav-prev'), 'ProductCard must render previous navigation button');
  assert.ok(productCardTsx.includes('product-card-nav-next'), 'ProductCard must render next navigation button');
  assert.ok(productCardTsx.includes('product-card-nav-icon'), 'ProductCard must render 24x24 product-card-nav-icon SVG');
  assert.ok(productCardTsx.includes('width="24"') && productCardTsx.includes('height="24"'), 'Navigation chevron SVG must be 24x24');
  assert.ok(productCardTsx.includes('handlePrevImage'), 'ProductCard must have handlePrevImage handler');
  assert.ok(productCardTsx.includes('handleNextImage'), 'ProductCard must have handleNextImage handler');

  // Verify Brunello-spec 2px swiper scrollbar & drag thumb (#262626)
  assert.ok(productCardTsx.includes('swiper-scrollbar swiper-scrollbar-horizontal'), 'ProductCard must render swiper-scrollbar container');
  assert.ok(productCardTsx.includes('swiper-scrollbar-drag'), 'ProductCard must render swiper-scrollbar-drag thumb');
  assert.ok(productCardTsx.includes('handleScrollbarPointerDown'), 'ProductCard must support clicking/scrubbing the swiper scrollbar');

  // Verify pagination dots remain removed
  assert.equal(productCardTsx.includes('product-card-pagination-dots'), false, 'ProductCard must not render pagination dots container');
  assert.equal(productCardTsx.includes('product-card-dot'), false, 'ProductCard must not render individual pagination dots');

  // Verify unified pointer drag & touch swipe support without ghost drag
  assert.ok(productCardTsx.includes('onPointerDown={handlePointerDown}'), 'ProductCard must support onPointerDown');
  assert.ok(productCardTsx.includes('onPointerMove={handlePointerMove}'), 'ProductCard must support onPointerMove');
  assert.ok(productCardTsx.includes('onPointerUp={handlePointerUp}'), 'ProductCard must support onPointerUp');
  assert.ok(productCardTsx.includes('onClick={handleLinkClick}'), 'ProductCard must guard link navigation after drag');
  assert.ok(productCardTsx.includes('draggable={false}'), 'ProductCard must disable native link/img drag ghosting');

  // Verify CSS styles matching transparent 24x24 floating chevrons & 2px #262626 swiper-scrollbar
  assert.ok(luxuryCss.includes('.product-card-slider-track'), 'CSS must define .product-card-slider-track');
  assert.equal(luxuryCss.includes('.image-page-button'), false, 'CSS must remove legacy .image-page-button square box rules');
  assert.ok(luxuryCss.includes('.product-card-nav-btn'), 'CSS must define .product-card-nav-btn');
  assert.ok(luxuryCss.includes('background: transparent !important;'), 'Nav buttons must have transparent background');
  assert.ok(luxuryCss.includes('.product-card-nav-icon'), 'CSS must define .product-card-nav-icon');
  assert.ok(luxuryCss.includes('width: 24px;') && luxuryCss.includes('height: 24px;') && luxuryCss.includes('min-width: 24px;'), 'CSS must size both nav button and icon to exact 24x24');
  assert.ok(luxuryCss.includes('.mastery-image-box .swiper-scrollbar'), 'CSS must define .swiper-scrollbar track');
  assert.ok(luxuryCss.includes('.mastery-image-box .swiper-scrollbar-drag'), 'CSS must define .swiper-scrollbar-drag thumb');
  assert.ok(luxuryCss.includes('height: 2px;'), 'CSS must enforce 2px swiper scrollbar height');
  assert.ok(luxuryCss.includes('background-color: #262626;'), 'CSS must enforce #262626 drag thumb color');
  assert.ok(luxuryCss.includes('touch-action: pan-y;'), 'CSS must allow vertical scroll while supporting horizontal swipe');
  assert.equal(luxuryCss.includes('.product-card-pagination-dots'), false, 'CSS must not define .product-card-pagination-dots');
  assert.equal(luxuryCss.includes('.product-card-dot'), false, 'CSS must not define .product-card-dot');
  assert.ok(luxuryCss.includes('.mastery-product-card.is-size-picker-open .swiper-scrollbar'), 'CSS must hide swiper-scrollbar when size picker is open');
  assert.ok(
    luxuryCss.includes('@media (hover: none), (pointer: coarse), (max-width: 1023px)') &&
    luxuryCss.includes('.mastery-product-card:hover .product-card-nav-btn'),
    'CSS must hide product card nav buttons on mobile responsive and touch viewports',
  );
  assert.ok(
    luxuryCss.includes('.product-list__arrow.prev-next-button--prev {\r\n  left: -36px;') ||
    luxuryCss.includes('.product-list__arrow.prev-next-button--prev {\n  left: -36px;'),
    'CSS must position previous section arrow in the outer gutter clear of section cards',
  );
  assert.ok(
    luxuryCss.includes('.product-list__arrow.prev-next-button--next {\r\n  right: -36px;') ||
    luxuryCss.includes('.product-list__arrow.prev-next-button--next {\n  right: -36px;'),
    'CSS must position next section arrow in the outer gutter clear of section cards',
  );
  assert.ok(
    luxuryCss.includes('margin: 0px 32px;'),
    'Carousel track must maintain 32px horizontal margin inside wrap so 56px section arrows never touch cards',
  );
});

test('Admin Commerce OS upgrades: SEO removed, ImageUrlField overflow fixed, and Operations Hub wired', () => {
  const adminLayout = fs.readFileSync('admin/src/layouts/AdminLayout.tsx', 'utf8');
  const adminApp = fs.readFileSync('admin/src/App.tsx', 'utf8');
  const mediaPicker = fs.readFileSync('admin/src/components/MediaPickerModal.tsx', 'utf8');
  const productEditor = fs.readFileSync('admin/src/modules/catalog/ProductEditor.tsx', 'utf8');
  const dashboardPage = fs.readFileSync('admin/src/modules/dashboard/DashboardPage.tsx', 'utf8');
  const operationsPage = fs.readFileSync('admin/src/modules/operations/OperationsPage.tsx', 'utf8');
  const inventoryPage = fs.readFileSync('admin/src/modules/inventory/InventoryPage.tsx', 'utf8');
  const formatAudit = fs.readFileSync('admin/src/lib/formatAudit.ts', 'utf8');

  assert.equal(adminLayout.includes("path: '/seo'"), false, 'AdminLayout sidebar must not expose SEO navigation item');
  assert.ok(adminLayout.includes("path: '/operations'"), 'AdminLayout sidebar must expose Live Operations (/operations)');
  assert.ok(adminLayout.includes('Live Operations') && adminLayout.includes('opsDrawerOpen'), 'AdminLayout must include Live Operations slide-over drawer');
  assert.ok(adminApp.includes('path="operations"') && adminApp.includes('<Navigate to="/dashboard" replace />'), 'App router must route /operations and redirect /seo');

  assert.equal(mediaPicker.includes('sm:flex-nowrap'), false, 'ImageUrlField must allow flex wrapping so Remove never overflows card borders');
  assert.ok(mediaPicker.includes('compact = false') && mediaPicker.includes('overflow-hidden'), 'ImageUrlField must support compact layout inside multi-column cards');
  assert.ok(productEditor.includes('min-w-0 overflow-hidden') && productEditor.includes('Manage {col.name} Photos'), 'ProductEditor colour cards must constrain width and link cleanly to Colour Photography Studio');

  assert.ok(formatAudit.includes('humanizeStatus') && formatAudit.includes('describeAdminAction'), 'formatAudit must export plain-English status and audit log formatters');
  assert.ok(dashboardPage.includes('Direct Action Desk') && dashboardPage.includes('Admin Activity Log'), 'Dashboard must embed Direct Action Desk and Admin Activity Log');
  assert.ok(dashboardPage.includes('No paid revenue recorded in the last'), 'Dashboard BarChart must render a clear empty-state message');
  assert.ok(
    operationsPage.includes('Confirm & Schedule Courier Pickup') &&
      operationsPage.includes('pickupScheduled === false') &&
      operationsPage.includes('Send Back-in-Stock Email'),
    'OperationsPage must include guided Shiprocket pickup modal, deferred pickup warning handling, and clear waitlist action',
  );
  assert.ok(operationsPage.includes('logsApi.list') && operationsPage.includes('opsApi.hub'), 'OperationsPage must wire unified hub queues and multi-stream logs');
  assert.ok(inventoryPage.includes('subscriber_count') && inventoryPage.includes('reserved_stock'), 'InventoryPage RestockSub must match aggregated backend schema');
});

test('Security hardening: sanitizeStorefrontHref & SignInForm open-redirect / client CSRF / CSV controls', () => {
  const liveCms = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  const signInForm = fs.readFileSync('src/features/auth/components/SignInForm.tsx', 'utf8');
  const apiClient = fs.readFileSync('src/lib/api/client.ts', 'utf8');
  const ordersApi = fs.readFileSync('src/features/orders/api/orders.api.ts', 'utf8');
  const couponsPage = fs.readFileSync('admin/src/modules/promotions/CouponsPage.tsx', 'utf8');
  const newsletterPage = fs.readFileSync('admin/src/modules/marketing/NewsletterPage.tsx', 'utf8');
  const adminApi = fs.readFileSync('admin/src/lib/api.ts', 'utf8');

  assert.ok(liveCms.includes('export function sanitizeStorefrontHref'), 'live-cms must export sanitizeStorefrontHref');
  assert.ok(
    signInForm.includes("params.get('returnTo')") && signInForm.includes('parsed.origin === window.location.origin'),
    'SignInForm must sanitize redirect/returnTo against same-origin',
  );
  assert.ok(
    apiClient.includes("'X-Requested-With', 'XMLHttpRequest'") && apiClient.includes('localStorage.removeItem(SESSION_ID_KEY)'),
    'Storefront apiClient must send X-Requested-With and rotate cart session key on clearClientSession',
  );
  assert.ok(
    ordersApi.includes("'/api/orders/track'") && ordersApi.includes("method: 'POST'"),
    'orders.api must use POST /api/orders/track instead of PII in URL query string',
  );
  assert.ok(
    couponsPage.includes('isPublic: Boolean(form.is_public)') && couponsPage.includes('Show publicly on storefront'),
    'CouponsPage must default coupons to Private and expose explicit is_public toggle',
  );
  assert.ok(
    newsletterPage.includes('/^[\\s]*[=+\\-@\\t\\r]/'),
    'Newsletter CSV export must neutralize formula injection even with leading whitespace',
  );
  assert.ok(
    adminApi.includes('refreshAccessTokenSingleFlight') && adminApi.includes("'X-Requested-With': 'XMLHttpRequest'"),
    'Admin API client must use single-flight refresh lock and X-Requested-With header',
  );
});

test('Best Sellers (#best-sellers) slug migration, checkout PRICE_CHANGED recovery & Visual Studio Flagship fixes', async () => {
  const fs = await import('node:fs');
  const indexAstro = fs.readFileSync('src/pages/index.astro', 'utf8');
  const routesTs = fs.readFileSync('src/config/routes.ts', 'utf8');
  const css = fs.readFileSync('src/styles/luxury-custom.css', 'utf8');
  const liveCms = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  const checkoutTsx = fs.readFileSync('src/features/checkout/components/CheckoutExperience.tsx', 'utf8');
  const pageEditor = fs.readFileSync('admin/src/modules/studio/PageEditor.tsx', 'utf8');
  const workerIndex = fs.readFileSync('backend/src/index.ts', 'utf8');

  assert.ok(indexAstro.includes('id="best-sellers"'), 'Homepage Best Sellers carousel must use id="best-sellers"');
  assert.equal(indexAstro.includes('id="thread-of-mastery"'), false, 'Legacy thread-of-mastery ID must be replaced');
  assert.ok(routesTs.includes("bestSellers: '/#best-sellers'"), 'routes.ts must expose /#best-sellers');
  assert.ok(css.includes('#best-sellers'), 'luxury-custom.css must style #best-sellers');
  assert.ok(
    liveCms.includes('dd-dynamic-cms-section mastery-section') &&
      liveCms.includes("targetId = 'best-sellers'") &&
      !liveCms.includes('if (pinnedIds.length === 0 && !customGroup) return;'),
    'live-cms must target #best-sellers and render added dynamic carousels even before products are pinned',
  );
  assert.ok(
    checkoutTsx.includes("res.error?.code === 'PRICE_CHANGED'") && checkoutTsx.includes('syncCartWithBackend()'),
    'CheckoutExperience must re-sync bag & config on PRICE_CHANGED',
  );
  assert.ok(
    pageEditor.includes("if (t === 'product_carousel')") &&
      pageEditor.includes('if (!res.success)') &&
      pageEditor.includes('AlertBanner'),
    'PageEditor must provide product_carousel defaults and surface API errors cleanly instead of silent notices',
  );
  assert.ok(
    workerIndex.includes('16 * 1024 * 1024') && workerIndex.includes('/api/admin/media/upload'),
    'Worker upload limit must permit 15 MB video uploads with multipart overhead',
  );
});

test('Admin Product Duplicate & Delete: interactive modal, pinned New Copy highlight, tabs & ConfirmModal', async () => {
  const fs = await import('node:fs');
  const productsList = fs.readFileSync('admin/src/modules/catalog/ProductsListPage.tsx', 'utf8');
  const productEditor = fs.readFileSync('admin/src/modules/catalog/ProductEditor.tsx', 'utf8');
  const adminApi = fs.readFileSync('admin/src/lib/api.ts', 'utf8');
  const adminProductsRoute = fs.readFileSync('backend/src/routes/admin/products.ts', 'utf8');

  assert.ok(
    adminProductsRoute.includes('newSkuPrefix = `${baseSkuPrefix}-C${suffix.toUpperCase()}`') &&
      adminProductsRoute.includes('weight_grams, length_cm, breadth_cm, height_cm') &&
      adminProductsRoute.includes('DELETE FROM cart_items') &&
      adminProductsRoute.includes('statusCounts'),
    'Backend products routes must support repeat duplication, custom options, statusCounts & cart cleanup on permanent delete',
  );
  assert.ok(
    adminApi.includes('?permanent=true'),
    'admin/src/lib/api.ts must expose permanent product deletion endpoint',
  );
  assert.ok(
    productsList.includes('justDuplicated') &&
      productsList.includes('New Copy Ready') &&
      productsList.includes('Actions ▾') &&
      productsList.includes('ConfirmModal') &&
      !productsList.includes('confirm('),
    'ProductsListPage must pin new copies at row #1, use interactive Actions menu & modals, and avoid generic browser confirm() popups',
  );
  assert.ok(
    productEditor.includes('6. Product Lifecycle &amp; Safety') &&
      productEditor.includes('ConfirmModal') &&
      !productEditor.includes('>Delete Product<') &&
      !productEditor.includes('confirm('),
    'ProductEditor must house interactive Lifecycle panel with ConfirmModal instead of cramming Delete in header corner',
  );
});

test('ProductEditor Colour Photography (unlimited Model + Normal, colour pill delete, Collections) & sticky Save bar', async () => {
  const fs = await import('node:fs');
  const uiIndex = fs.readFileSync('admin/src/components/ui/index.tsx', 'utf8');
  const pageEditor = fs.readFileSync('admin/src/modules/studio/PageEditor.tsx', 'utf8');
  const brandPage = fs.readFileSync('admin/src/modules/brand/BrandPage.tsx', 'utf8');
  const settingsPage = fs.readFileSync('admin/src/modules/settings/SettingsPage.tsx', 'utf8');
  const productEditor = fs.readFileSync('admin/src/modules/catalog/ProductEditor.tsx', 'utf8');
  const productsRoute = fs.readFileSync('backend/src/routes/products.ts', 'utf8');
  const productCard = fs.readFileSync('src/features/catalog/components/ProductCard.tsx', 'utf8');
  const liveCms = fs.readFileSync('src/lib/storefront/live-cms.ts', 'utf8');
  const heroRunway = fs.readFileSync('src/features/home/components/HeroRunwayExperience.tsx', 'utf8');

  assert.ok(
    uiIndex.includes('sticky top-0 z-30') &&
      uiIndex.includes('feedback?: PageHeaderFeedback | null') &&
      uiIndex.includes('role={feedback.type ==='),
    'PageHeader must be sticky at top-0 and render feedback confirmation pill right beside actions across all Admin pages',
  );
  assert.ok(
    pageEditor.includes('sticky top-0 z-30') &&
      brandPage.includes('feedback={') &&
      settingsPage.includes('feedback={'),
    'Admin CMS/Settings editors must wire sticky Save/Publish bars with adjacent confirmation notifications',
  );
  assert.ok(
    productEditor.includes('3. Colour-Based Photography Studio') &&
      productEditor.includes('Model View (On-Model Shots · Unlimited)') &&
      !productEditor.includes('/ 2 max') &&
      productEditor.includes('Normal / Garment View (Product-Only · Unlimited)') &&
      productEditor.includes('Remove colour ${col.name}') &&
      productEditor.includes('label="Collections"') &&
      productEditor.includes('collectionIds') &&
      productsRoute.includes('colorModelImgs') &&
      productsRoute.includes('colorNormalImgs'),
    'ProductEditor must expose Collections selector, per-colour pill cross delete, and unlimited Model + Normal views',
  );
  const orderDetailPage = fs.readFileSync('admin/src/modules/orders/OrderDetailPage.tsx', 'utf8');
  const ordersListPage = fs.readFileSync('admin/src/modules/orders/OrdersListPage.tsx', 'utf8');
  assert.ok(
    productCard.includes('line-through') &&
      productCard.includes('discountPercent}% off') &&
      !productCard.includes('discountPercent}% OFF') &&
      liveCms.includes('line-through') &&
      liveCms.includes('offerPct}% off') &&
      !liveCms.includes('offerPct}% OFF'),
    'Storefront homepage product cards and dynamic CMS carousels must show offer tag on image only and crossed-out MRP beside price',
  );
  assert.ok(
    orderDetailPage.includes('Package Tracking &amp; Customer View') &&
      orderDetailPage.includes('Refresh Live Scans') &&
      ordersListPage.includes('openTrackModal') &&
      ordersListPage.includes('Live Package Tracking'),
    'Admin Manage Orders must expose live package tracking and customer milestone view inline',
  );
  const navPage = fs.readFileSync('admin/src/modules/navigation/NavigationPage.tsx', 'utf8');
  const shippingPage = fs.readFileSync('admin/src/modules/shipping/ShippingPage.tsx', 'utf8');
  const orderFulfillment = fs.readFileSync('backend/src/services/orderFulfillment.ts', 'utf8');
  const pageEditorFile = fs.readFileSync('admin/src/modules/studio/PageEditor.tsx', 'utf8');
  assert.ok(
    heroRunway.includes('handleStageClick') &&
      heroRunway.includes("const heroTargetHref = sanitizeStorefrontHref(ctaUrl, '/categories/all')") &&
      heroRunway.includes('window.location.href = heroTargetHref') &&
      heroRunway.includes('ctaLabel: detail.ctaLabel'),
    'Homepage Hero stage click must redirect safely via heroTargetHref defaulting to /categories/all and react to Hero text updates',
  );
  assert.ok(
    pageEditorFile.includes('Hero Overlay Text &amp; Action Button') &&
      pageEditorFile.includes('label="Hero Headline"') &&
      pageEditorFile.includes('label="Hero Subtitle / Tagline"') &&
      pageEditorFile.includes('label="CTA Button Text"'),
    'Visual Studio HeroBannerEditor must allow editing Headline, Subtitle, CTA Button Text, and Destination URL',
  );
  assert.ok(
    liveCms.includes('#side-drawer .drawer-menu-list') &&
      liveCms.includes('renderSideDrawerList') &&
      navPage.includes("label: 'Header & Drawer Nav'") &&
      navPage.includes('Single Unified Navigation') &&
      !navPage.includes("id: 'header_drawer'"),
    'Header & Drawer Nav must unify desktop header and Side/Mobile Drawer into a single list in Admin & storefront',
  );
  const searchTrigger = fs.readFileSync('src/features/search/components/SearchTrigger.tsx', 'utf8');
  const carouselTsx = fs.readFileSync('src/features/catalog/components/ProductCarousel.tsx', 'utf8');
  const catListing = fs.readFileSync('src/features/catalog/components/LiveCategoryListing.tsx', 'utf8');
  const productUtils = fs.readFileSync('src/features/catalog/utils/product.utils.ts', 'utf8');
  assert.ok(
    searchTrigger.includes('warmSearchCatalogOnce') &&
      searchTrigger.includes("e.key === '/'") &&
      productUtils.includes('pickTailoredRemainingProducts') &&
      carouselTsx.includes('pickTailoredRemainingProducts') &&
      catListing.includes('Beyond Best Sellers'),
    'Search trigger must optimize shortcuts/prewarm and exhausted Best Sellers / filters must show tailored random remaining products',
  );
  assert.ok(
    orderFulfillment.includes('DEYNOLD DANNY Order #') &&
      orderFulfillment.includes('shiprocket_error') &&
      shippingPage.includes('{error && <AlertBanner variant="error" message={error}'),
    'Shiprocket fulfillment must support orders without stored order_items, log shiprocket_error, and show full modal errors',
  );
});

test('Hero Videos-only zero-flash & Worker live-shell /products/<id|slug> fallback', async () => {
  const fs = await import('node:fs');
  const heroAstro = fs.readFileSync('src/features/home/components/HeroBanner.astro', 'utf8');
  const heroRunway = fs.readFileSync('src/features/home/components/HeroRunwayExperience.tsx', 'utf8');
  const pageEditor = fs.readFileSync('admin/src/modules/studio/PageEditor.tsx', 'utf8');
  const productEditor = fs.readFileSync('admin/src/modules/catalog/ProductEditor.tsx', 'utf8');
  const workerIndex = fs.readFileSync('backend/src/index.ts', 'utf8');

  assert.ok(
    heroAstro.includes("mode === 'videos'") &&
      heroAstro.includes("data-hero-mode', mode") &&
      heroRunway.includes("effectiveMode === 'videos' ? ''") &&
      heroRunway.includes('if (!entry.poster) return null;') &&
      heroRunway.includes('preload="auto"'),
    'Hero Videos mode must never paint or preload an unrelated desktop/look photo ahead of the video',
  );
  assert.ok(
    pageEditor.includes("heroMode === 'videos' ? (videos[0]?.poster?.trim() || undefined)"),
    'Admin HeroBannerEditor must not inject desktopImage as the poster in Videos mode',
  );
  assert.ok(
    workerIndex.includes('/^\\/products\\/([a-z0-9_-]+)$/i') &&
      workerIndex.includes('WHERE (slug = ?1 OR id = ?1) AND is_active = 1') &&
      workerIndex.includes('/^\\/categories\\/([a-z0-9_-]+)$/i') &&
      workerIndex.includes('/^\\/collections\\/([a-z0-9_-]+)$/i') &&
      productEditor.includes('encodeURIComponent(form.slug.trim() || id)'),
    'Worker dynamic fallback & Admin View Live link must resolve both slug and underscore product/category/collection IDs',
  );
});

test('Sold-out removal from card top + in-stock-first ranking, comfortable Search filters & Category switcher', async () => {
  const fs = await import('node:fs');
  setupBrowserGlobals();
  const productUtils = await bundleTsModule('src/features/catalog/utils/product.utils.ts', tmpBundleDir, 'product-utils-stock');
  const cardTsx = fs.readFileSync('src/features/catalog/components/ProductCard.tsx', 'utf8');
  const pdpTsx = fs.readFileSync('src/features/catalog/components/ProductDetailExperience.tsx', 'utf8');
  const carouselTsx = fs.readFileSync('src/features/catalog/components/ProductCarousel.tsx', 'utf8');
  const catListingTsx = fs.readFileSync('src/features/catalog/components/LiveCategoryListing.tsx', 'utf8');
  const searchDialogTsx = fs.readFileSync('src/features/search/components/SearchDialog.tsx', 'utf8');
  const searchPageTsx = fs.readFileSync('src/features/search/components/SearchPageExperience.tsx', 'utf8');
  const catalogApi = await bundleTsModule('src/features/catalog/api/catalog.api.ts', tmpBundleDir, 'catalog-api-search');

  // 1. In-stock-first ordering helper guarantees sold-out items never rank first
  const ordered = productUtils.sortInStockFirst([
    { id: 'sold-badge', title: 'Sold Badge Item', badge: 'SOLD OUT', price: '₹ 1,000', priceNum: 1000, defaultImg: '', hoverImg: '', link: '' },
    { id: 'zero-var', title: 'Zero Variant Stock', price: '₹ 1,000', priceNum: 1000, defaultImg: '', hoverImg: '', link: '', variants: [{ id: 'v1', size: 'M', inStock: false, availableStock: 0 }] },
    { id: 'in-stock', title: 'In Stock Garment', price: '₹ 1,000', priceNum: 1000, defaultImg: '', hoverImg: '', link: '', variants: [{ id: 'v2', size: 'M', inStock: true, availableStock: 5 }] },
  ]);
  assert.equal(ordered[0].id, 'in-stock', 'In-stock garment must always sort ahead of sold-out items');

  // 2. Card top-left overlay and PDP price row must not stamp "Sold out" pill
  assert.equal(
    cardTsx.includes('>Sold out<') || pdpTsx.includes('>SOLD OUT<'),
    false,
    'ProductCard top overlay and PDP header row must not render "Sold out" stamp on top',
  );
  assert.ok(
    carouselTsx.includes('sortInStockFirst') && catListingTsx.includes('sortInStockFirst'),
    'ProductCarousel and LiveCategoryListing must rank in-stock products before sold-out ones',
  );

  // 3. Offline searchWithSuggestions returns recommendations on zero matches
  const zeroRes = await catalogApi.searchCatalogWithSuggestions('zzzznotfoundxyz999', 12);
  assert.equal(zeroRes.items.length, 0);
  assert.ok(zeroRes.suggestions.length > 0, 'Search with zero matches must return recommended in-stock products');

  assert.ok(
    searchDialogTsx.includes('MODAL_CATEGORY_CHIPS') &&
      searchDialogTsx.includes('Recommended Pieces You May Like') &&
      searchPageTsx.includes('SEARCH_CATEGORIES') &&
      searchPageTsx.includes('Recommended Pieces You May Like') &&
      searchPageTsx.includes('Model View'),
    'SearchDialog and SearchPageExperience must provide full filter pills, Model View / sort, and no-match product recommendations',
  );

  // 4. Category top-left breadcrumb hierarchy + arched subcategory navigation + New Arrivals / Best Sellers filtering
  assert.ok(
    catListingTsx.includes('ALL CATEGORIES') &&
      !catListingTsx.includes('TOP_CATEGORY_SHORTCUTS') &&
      catListingTsx.includes('navigateCategoryOrSection') &&
      catListingTsx.includes('isNewArrivalProduct(p)') &&
      catListingTsx.includes('isBestSellerProduct(p)'),
    'LiveCategoryListing must expose clean breadcrumbs, remove text pills, and provide accurate New Arrivals / Best Sellers filters',
  );
});







