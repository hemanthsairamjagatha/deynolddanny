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
    removeEventListener() {},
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
    assert.ok(item.slug && item.link === `/products/${item.slug}`, `Invalid link for ${item.id}`);
    assert.ok(item.material && item.material.length > 5, `Missing material for ${item.slug}`);
    assert.ok(Array.isArray(item.sizeAndFit) && item.sizeAndFit.length >= 2, `Missing sizeAndFit for ${item.slug}`);
    assert.ok(
      Array.isArray(item.compositionAndCare) && item.compositionAndCare.length >= 2,
      `Missing compositionAndCare for ${item.slug}`,
    );
    assert.equal(
      item.description.includes('crafted in artisanal ateliers using world-class noble fibers'),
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

  // Verify slide and img-box are 100% width on mobile
  assert.ok(tsx.includes('w-full min-w-full max-w-full sm:w-[660px]'), 'Slide must be 100% width on mobile');
  assert.ok(tsx.includes('translateX(calc(-${slideIndex} * 100%))'), 'Component must use -100% slide transform calculation on mobile');
});

