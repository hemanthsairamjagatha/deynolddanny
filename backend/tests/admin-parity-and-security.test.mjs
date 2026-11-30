import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createTestWorker,
  authenticateUser,
  getSeedVariant,
} from './helpers/miniflare-harness.mjs';

test('Admin Product CRUD, duplicate guards, discount validation, colour rename/delete, size delete, duplicate copy & storefront cache sync', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ADMIN_EMAILS: 'catalog-director@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'catalog-director@deynolddanny.test', {
      fullName: 'Catalog Director',
    });
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin.accessToken}`,
    };

    // 1. Reject invalid discount (compare_paise <= price_paise)
    const badProd = await worker.request('/api/admin/products', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        slug: 'deynold-danny-bad-discount',
        sku_prefix: 'DD-BAD',
        title: 'Invalid Discount Coat',
        price_paise: 1500000,
        compare_paise: 1200000,
        section_group: 'mastery',
      }),
    });
    assert.equal(badProd.status, 400);
    assert.equal(badProd.json.error.code, 'INVALID_DISCOUNT');

    // 2. Create valid product (also verifying nullable tag/badge work cleanly)
    const createProd = await worker.request('/api/admin/products', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        slug: 'deynold-danny-cashmere-trench',
        sku_prefix: 'DD-TRENCH',
        title: 'DEYNOLD DANNY Cashmere Trench',
        tag: null,
        badge: null,
        price_paise: 2400000,
        compare_paise: 3000000,
        section_group: 'mastery',
        default_img: '/images/mastery-1-model.jpg',
        hover_img: '/images/mastery-1-product.jpg',
        size_and_fit: ['Tailored fit', 'Model is 188cm'],
      }),
    });
    assert.equal(createProd.status, 201, `Product create with tag:null failed: ${JSON.stringify(createProd.json)}`);
    const productId = createProd.json.data.id;

    // 3. Create single variant & verify duplicate (color, size) and duplicate SKU guards return 409
    const v1 = await worker.request(`/api/admin/products/${productId}/variants`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        sku: 'DD-TRENCH-BLK-M',
        size: 'M',
        color_name: 'Obsidian',
        color_hex: '#111111',
        price_paise: 2500000,
        stock: 10,
      }),
    });
    assert.equal(v1.status, 201);

    const dupCombo = await worker.request(`/api/admin/products/${productId}/variants`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        sku: 'DD-TRENCH-BLK-M-2',
        size: 'm',
        color_name: 'obsidian',
        color_hex: '#111111',
        stock: 5,
      }),
    });
    assert.equal(dupCombo.status, 409);
    assert.equal(dupCombo.json.error.code, 'DUPLICATE_VARIANT');

    const dupSku = await worker.request(`/api/admin/products/${productId}/variants`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        sku: 'DD-TRENCH-BLK-M',
        size: 'L',
        color_name: 'Obsidian',
        color_hex: '#111111',
        stock: 5,
      }),
    });
    assert.equal(dupSku.status, 409);
    assert.equal(dupSku.json.error.code, 'DUPLICATE_SKU');

    // 4. Add second colour + second size via matrix & attach colour-specific image
    const matrixRes = await worker.request(`/api/admin/products/${productId}/variants/matrix`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        sizes: ['M', 'L'],
        colors: [
          { name: 'Obsidian', hex: '#111111' },
          { name: 'Camel', hex: '#C19A6B' },
        ],
        initialStock: 8,
        colorImages: { Camel: '/images/mastery-2-model.jpg' },
      }),
    });
    assert.equal(matrixRes.status, 201);

    // 5. Rename colour Camel -> Vicuna & verify both variants and product_images update + storefront reflects live
    const renameRes = await worker.request(`/api/admin/products/${productId}/variants/bulk-price`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        updates: [{ color_name: 'Camel', new_color_name: 'Vicuna', color_hex: '#B38B59', price_paise: 2650000 }],
      }),
    });
    assert.equal(renameRes.status, 200);

    const imgAfterRename = await worker.db
      .prepare(`SELECT color_name FROM product_images WHERE product_id = ?1`)
      .bind(productId)
      .all();
    assert.ok(imgAfterRename.results.some((r) => r.color_name === 'Vicuna'), 'Gallery image color_name must sync on rename');

    // Verify unlimited per-colour Model vs Normal classification exposes distinct Model vs Normal images per colour
    const putImgsRes = await worker.request(`/api/admin/products/${productId}/images`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        images: [
          { image_url: '/images/vicuna-model-1.jpg', color_name: 'Vicuna', alt_text: 'Model View — Shot 1', sort_order: 0 },
          { image_url: '/images/vicuna-model-2.jpg', color_name: 'Vicuna', alt_text: 'Model View — Shot 2', sort_order: 1 },
          { image_url: '/images/vicuna-model-3.jpg', color_name: 'Vicuna', alt_text: 'Model View — Shot 3', sort_order: 2 },
          { image_url: '/images/vicuna-normal-1.jpg', color_name: 'Vicuna', alt_text: 'Normal View — Shot 1', sort_order: 3 },
        ],
      }),
    });
    assert.equal(putImgsRes.status, 200);

    // Assign product to a collection and confirm GET + Duplicate preserve collection_ids
    const testCollectionId = 'col_test_trench_capsule';
    await worker.db
      .prepare(`INSERT OR IGNORE INTO collections (id, slug, title, is_active, sort_order) VALUES (?1, 'trench-capsule', 'Trench Capsule', 1, 1)`)
      .bind(testCollectionId)
      .run();
    const assignColRes = await worker.request(`/api/admin/products/${productId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ collection_ids: [testCollectionId] }),
    });
    assert.equal(assignColRes.status, 200);
    const getWithCols = await worker.request(`/api/admin/products/${productId}`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.deepEqual(getWithCols.json.data.collection_ids, [testCollectionId]);

    const pdpLive = await worker.request('/api/products/deynold-danny-cashmere-trench');
    assert.equal(pdpLive.status, 200);
    assert.ok(
      pdpLive.json.data.variants.some((v) => v.colorName === 'Vicuna' && v.pricePaise === 2650000),
      'Storefront PDP API must immediately return renamed colour & updated price',
    );
    const vicunaColorObj = pdpLive.json.data.colors.find((c) => c.name === 'Vicuna');
    assert.equal(vicunaColorObj?.img, '/images/vicuna-model-1.jpg', 'Model View shot 1 must map to color img');
    assert.equal(vicunaColorObj?.hoverImg, '/images/vicuna-normal-1.jpg', 'Normal View shot 1 must map to color hoverImg even with 3+ Model shots');

    // 6. Duplicate product copies variant prices, product_images AND collection_ids, and supports repeat duplication without sku_prefix collision
    const dupProd = await worker.request(`/api/admin/products/${productId}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(dupProd.status, 201);
    const dupDetail = await worker.request(`/api/admin/products/${dupProd.json.data.id}`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(dupDetail.status, 200);
    assert.equal(dupDetail.json.data.is_active, 0, 'Duplicated product must start inactive/draft');
    assert.ok(dupDetail.json.data.images.length >= 4, 'Duplicated product must copy unlimited Model + Normal gallery images');
    assert.deepEqual(dupDetail.json.data.collection_ids, [testCollectionId], 'Duplicated product must preserve collection_ids');
    assert.ok(
      dupDetail.json.data.variants.some((v) => v.price_paise === 2650000),
      'Duplicated product must preserve variant price_paise',
    );

    const dupProd2 = await worker.request(`/api/admin/products/${productId}/duplicate`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ title: 'Custom Capsule Trench Copy', is_active: 0, section_group: 'style_space' }),
    });
    assert.equal(dupProd2.status, 201, `Second duplicate of same product failed: ${JSON.stringify(dupProd2.json)}`);
    assert.equal(dupProd2.json.data.title, 'Custom Capsule Trench Copy');
    assert.equal(dupProd2.json.data.section_group, 'style_space');
    assert.notEqual(dupProd2.json.data.id, dupProd.json.data.id);
    assert.notEqual(dupProd2.json.data.slug, dupProd.json.data.slug);
    assert.notEqual(dupProd2.json.data.sku_prefix, dupProd.json.data.sku_prefix);

    // Permanent delete removes unused product even if a variant sits in an abandoned cart
    const dup2Detail = await worker.request(`/api/admin/products/${dupProd2.json.data.id}`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    const dup2VarId = dup2Detail.json.data.variants[0]?.id;
    assert.ok(dup2VarId, 'Second copy must have variants to verify cart cleanup on permanent delete');
    await worker.db.prepare(`INSERT INTO carts (id, session_id) VALUES (?1, ?2)`)
      .bind('crt_test_perm_del', 'sess_test_perm_del')
      .run();
    await worker.db.prepare(`INSERT INTO cart_items (id, cart_id, variant_id, quantity) VALUES (?1, ?2, ?3, 1)`)
      .bind('ci_test_perm_del', 'crt_test_perm_del', dup2VarId)
      .run();

    const permDel = await worker.request(`/api/admin/products/${dupProd2.json.data.id}?permanent=true`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(permDel.status, 200, `Permanent product delete failed: ${JSON.stringify(permDel.json)}`);
    assert.equal(permDel.json.data.deleted, true);

    const afterPermDel = await worker.request(`/api/admin/products/${dupProd2.json.data.id}`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(afterPermDel.status, 404);

    // 7. Delete colour Vicuna & delete size L -> verify storefront availability updates immediately
    const delColor = await worker.request(`/api/admin/products/${productId}/colors/Vicuna`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delColor.status, 200);
    assert.equal(delColor.json.data.deletedCount, 2);

    const delSize = await worker.request(`/api/admin/products/${productId}/sizes/L`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delSize.status, 200);
    assert.equal(delSize.json.data.deletedCount, 1);

    const availAfter = await worker.request('/api/products/deynold-danny-cashmere-trench/availability');
    assert.equal(availAfter.status, 200);
    assert.equal(availAfter.json.data.variants.length, 1);
    assert.equal(availAfter.json.data.variants[0].size, 'M');
    assert.equal(availAfter.json.data.variants[0].colorName, 'Obsidian');

    // 8. Bulk actions & pagination/sorting
    const bulkRes = await worker.request('/api/admin/products/bulk', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        ids: [productId, dupProd.json.data.id],
        action: 'set_featured',
        value: true,
      }),
    });
    assert.equal(bulkRes.status, 200);
    assert.equal(bulkRes.json.data.updated, 2);

    const listRes = await worker.request('/api/admin/products?sort=price_desc&limit=5&page=1', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.limit, 5);
    assert.ok(listRes.json.data.totalPages >= 1);
    assert.ok(
      typeof listRes.json.data.statusCounts?.active === 'number' &&
        typeof listRes.json.data.statusCounts?.archived === 'number' &&
        typeof listRes.json.data.statusCounts?.all === 'number',
      'Admin products list must return statusCounts for interactive segmented tabs',
    );

    // 9. One-click product creation with initial_variants (sizes + stock) & unlimited initial_images (front/back/detail)
    const oneClickProd = await worker.request('/api/admin/products', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        slug: 'white-shirt-premium',
        sku_prefix: 'DD-WHITES',
        title: 'White Shirt Premium',
        tag: null,
        badge: null,
        price_paise: 100000,
        compare_paise: 180000,
        section_group: 'mastery',
        default_img: '/media/products/white-shirt-front.webp',
        hover_img: '/media/products/white-shirt-back.webp',
        initial_variants: [
          { size: 'S', color_name: 'White', color_hex: '#FFFFFF', stock: 10 },
          { size: 'M', color_name: 'White', color_hex: '#FFFFFF', stock: 10 },
          { size: 'L', color_name: 'White', color_hex: '#FFFFFF', stock: 10 },
        ],
        initial_images: [
          { url: '/media/products/white-shirt-front.webp', alt_text: 'Model Front' },
          { url: '/media/products/white-shirt-back.webp', alt_text: 'Model Back' },
          { url: '/media/products/white-shirt-collar.webp', alt_text: 'Collar Detail' },
          { url: '/media/products/white-shirt-flatlay.webp', alt_text: 'Studio Flatlay' },
        ],
      }),
    });
    assert.equal(oneClickProd.status, 201, `One-click create failed: ${JSON.stringify(oneClickProd.json)}`);
    assert.equal(oneClickProd.json.data.createdVariantCount, 3);
    assert.equal(oneClickProd.json.data.createdImageCount, 4);

    const newPdp = await worker.request('/api/products/white-shirt-premium');
    assert.equal(newPdp.status, 200);
    assert.equal(newPdp.json.data.variants.length, 3);
    assert.equal(newPdp.json.data.variants[0].availableStock, 10);
    assert.ok(newPdp.json.data.images.length >= 4, 'All 4 uploaded gallery images must be served on PDP');
  } finally {
    await worker.dispose();
  }
});

test('RBAC permission enforcement, staff token revocation on removal, and self-revoke protection', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ADMIN_EMAILS: 'super-admin@deynolddanny.test',
  });
  try {
    const superAdmin = await authenticateUser(worker, 'super-admin@deynolddanny.test', {
      fullName: 'Super Admin',
    });

    // Invite a restricted Studio Editor (cms.read/write/publish, media.*, brand.write, navigation.write, seo.write — NO orders/customers/coupons/logs)
    const inviteRes = await worker.request('/api/admin/security/staff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdmin.accessToken}`,
      },
      body: JSON.stringify({
        email: 'studio-editor@deynolddanny.test',
        fullName: 'Studio Editor',
        roleId: 'role_studio_editor',
      }),
    });
    assert.equal(inviteRes.status, 201);
    const staffId = inviteRes.json.data.userId;

    // Studio editor signs in
    const editor = await authenticateUser(worker, 'studio-editor@deynolddanny.test', {
      fullName: 'Studio Editor',
    });

    // Allowed route: CMS pages & dashboard
    const cmsRes = await worker.request('/api/admin/cms/pages', {
      headers: { Authorization: `Bearer ${editor.accessToken}` },
    });
    assert.equal(cmsRes.status, 200);

    // Forbidden routes must return 403 PERMISSION_DENIED
    const forbiddenChecks = [
      worker.request('/api/admin/orders', { headers: { Authorization: `Bearer ${editor.accessToken}` } }),
      worker.request('/api/admin/customers', { headers: { Authorization: `Bearer ${editor.accessToken}` } }),
      worker.request('/api/admin/coupons', { headers: { Authorization: `Bearer ${editor.accessToken}` } }),
      worker.request('/api/admin/logs', { headers: { Authorization: `Bearer ${editor.accessToken}` } }),
      worker.request('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editor.accessToken}` },
        body: JSON.stringify({ enableCod: false }),
      }),
    ];
    const results = await Promise.all(forbiddenChecks);
    for (const r of results) {
      assert.equal(r.status, 403, `Expected 403 PERMISSION_DENIED for restricted staff, got ${r.status}`);
    }

    // Super admin cannot self-revoke
    const selfRevoke = await worker.request(`/api/admin/security/staff/${superAdmin.user.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdmin.accessToken}` },
    });
    assert.equal(selfRevoke.status, 400);
    assert.equal(selfRevoke.json.error.code, 'FORBIDDEN');

    // Revoke studio editor -> bumps token_version so live JWT immediately returns 401
    const revokeRes = await worker.request(`/api/admin/security/staff/${staffId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdmin.accessToken}` },
    });
    assert.equal(revokeRes.status, 200);

    const meAfterRevoke = await worker.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${editor.accessToken}` },
    });
    assert.equal(meAfterRevoke.status, 401, 'Revoked staff JWT must immediately fail /api/auth/me');
  } finally {
    await worker.dispose();
  }
});

test('Security hardening: 413 payload size limit, SEO redirect XSS guard, coupon rate limit & fail-closed Cashfree/Shiprocket', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'staging',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    ADMIN_EMAILS: 'sec-admin@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'sec-admin@deynolddanny.test', { fullName: 'Sec Admin' });

    // 1. Payload >256KB on JSON route rejected with 413 PAYLOAD_TOO_LARGE
    const hugeBody = JSON.stringify({ code: 'X'.repeat(300 * 1024), subtotalPaise: 100000 });
    const hugeRes = await worker.request('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    });
    assert.equal(hugeRes.status, 413);
    assert.equal(hugeRes.json.error.code, 'PAYLOAD_TOO_LARGE');

    // 2. SEO redirect rejects javascript: and protocol-relative // targets, accepts relative paths, catches duplicates
    const xssRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ source_path: '/old-promo', target_path: 'javascript:alert(1)' }),
    });
    assert.equal(xssRedir.status, 400);

    const openRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ source_path: '/old-promo', target_path: '//evil.example/phish' }),
    });
    assert.equal(openRedir.status, 400);

    const goodRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ source_path: '/old-promo', target_path: '/categories/shirts' }),
    });
    assert.equal(goodRedir.status, 201);

    const dupRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ source_path: '/old-promo', target_path: '/categories/trousers' }),
    });
    assert.equal(dupRedir.status, 409);

    // 3. Coupon validation rate limiting (>20 req/min from same IP returns 429)
    let got429 = false;
    for (let i = 0; i < 23; i++) {
      const r = await worker.request('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.77' },
        body: JSON.stringify({ code: 'FAKECODE', cartSubtotalPaise: 500000 }),
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true, 'Coupon validation must enforce rate limiting to block brute-force enumeration');

    // 4. Fail-closed Shiprocket & Cashfree in staging without credentials
    const pinRes = await worker.request('/api/shipping/pincode-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryPincode: '400001' }),
    });
    assert.ok(pinRes.status === 503 || (pinRes.status === 200 && pinRes.json?.data?.serviceable === false), 'Shiprocket must not fake courier availability when unconfigured');
  } finally {
    await worker.dispose();
  }
});

test('Repaired SQL routes: review submission, returns review + atomic restock, dispute resolution, restock waitlist & order search', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'true',
    ADMIN_EMAILS: 'ops-admin@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'ops-admin@deynolddanny.test', { fullName: 'Ops Admin' });
    const customer = await authenticateUser(worker, 'client-review@deynolddanny.test', { fullName: 'Kabir Verma' });
    const variant = await getSeedVariant(worker, 6);

    // 1. Place order so we can test order search, review submission, returns, and disputes
    const co = await worker.request('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customer.accessToken}` },
      body: JSON.stringify({
        shippingName: 'Kabir Verma',
        shippingPhone: '9876543210',
        shippingLine1: '12 Malabar Hill',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPincode: '400006',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(co.status, 201);
    const orderId = co.json.data.orderId;

    // 2. Server-side admin order search by email & name
    const searchRes = await worker.request('/api/admin/orders?search=client-review@deynolddanny.test', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(searchRes.status, 200);
    const matchedOrders = searchRes.json.data.items ?? searchRes.json.data.orders ?? [];
    assert.equal(matchedOrders.length, 1);
    assert.equal(matchedOrders[0].id, orderId);

    // 3. Submit product review (previously crashed with SQL error on o.shipping_email)
    const revRes = await worker.request(`/api/reviews/product/${variant.slug}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Kabir Verma',
        authorEmail: 'client-review@deynolddanny.test',
        rating: 5,
        title: 'Exceptional drape',
        body: 'The virgin wool finish is extraordinary and true to size.',
      }),
    });
    assert.equal(revRes.status, 201, `Review submission failed: ${JSON.stringify(revRes.json)}`);

    // 4. Return request list + approve + complete with automatic restock
    const retId = `ret_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    await worker.db
      .prepare(
        `INSERT INTO return_requests (id, order_id, user_id, status, reason, items_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'requested', 'Size exchange', ?4, ?5, ?5)`,
      )
      .bind(retId, orderId, customer.user.id, JSON.stringify([{ variantId: variant.id, quantity: 1 }]), now)
      .run();

    const retList = await worker.request('/api/admin/returns?status=pending', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(retList.status, 200);
    assert.equal(retList.json.data.items.length, 1);

    const stockBeforeReturn = (
      await worker.db.prepare(`SELECT stock FROM product_variants WHERE id = ?1`).bind(variant.id).first()
    ).stock;

    const completeRet = await worker.request(`/api/admin/returns/${retId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ action: 'complete', note: 'Inspected unworn with tags', restock: true }),
    });
    assert.equal(completeRet.status, 200);
    assert.equal(completeRet.json.data.status, 'closed');
    assert.ok(completeRet.json.data.reviewedAt);

    const stockAfterReturn = (
      await worker.db.prepare(`SELECT stock FROM product_variants WHERE id = ?1`).bind(variant.id).first()
    ).stock;
    assert.equal(stockAfterReturn, stockBeforeReturn + 1, 'Return completion with restock=true must increment stock');

    // 5. Payment dispute list + resolution unfreezes order
    const dispId = `disp_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(`UPDATE orders SET dispute_frozen = 1 WHERE id = ?1`)
      .bind(orderId)
      .run();
    await worker.db
      .prepare(
        `INSERT INTO payment_disputes (id, order_id, gateway, gateway_dispute_id, amount_paise, reason_code, status, created_at, updated_at)
         VALUES (?1, ?2, 'razorpay', 'disp_gw_123', 100000, 'product_not_received', 'open', ?3, ?3)`,
      )
      .bind(dispId, orderId, now)
      .run();

    const dispList = await worker.request('/api/admin/disputes?status=open', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(dispList.status, 200);
    assert.equal(dispList.json.data.items.length, 1);

    const dispResolve = await worker.request(`/api/admin/disputes/${dispId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ status: 'won', resolution: 'Courier POD verified' }),
    });
    assert.equal(dispResolve.status, 200);

    const orderAfterDisp = await worker.db
      .prepare(`SELECT dispute_frozen FROM orders WHERE id = ?1`)
      .bind(orderId)
      .first();
    assert.equal(orderAfterDisp.dispute_frozen, 0, 'Resolving dispute must unfreeze order');

    // 6. Restock waitlist list + notify (previously crashed on missing notified_at column)
    const subId = `rsub_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO restock_subscriptions (id, product_id, variant_id, email, status, created_at)
         VALUES (?1, ?2, ?3, 'waitlist@deynolddanny.test', 'active', ?4)`,
      )
      .bind(subId, variant.product_id, variant.id, now)
      .run();

    const subList = await worker.request('/api/admin/inventory/restock-subscriptions', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(subList.status, 200);
    assert.equal(subList.json.data.items.length, 1);

    const subNotify = await worker.request('/api/admin/inventory/restock-subscriptions/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ variantId: variant.id }),
    });
    assert.equal(subNotify.status, 200);
    assert.equal(subNotify.json.data.notifiedCount, 1);
  } finally {
    await worker.dispose();
  }
});

test('Security audit regressions: review oracle guard, MFA re-setup lock, idempotent return restock, strict SEO redirects, media sandbox & Fetch-Metadata CSRF', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    ENABLE_TEST_CHECKOUT_FALLBACK: 'false',
    FRONTEND_URL: 'https://www.deynolddanny.co.in',
    ALLOWED_ORIGINS: 'https://www.deynolddanny.co.in',
    ADMIN_EMAILS: 'hardened-admin@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'hardened-admin@deynolddanny.test', { fullName: 'Hardened Admin' });
    const buyer = await authenticateUser(worker, 'verified-buyer@deynolddanny.test', { fullName: 'Verified Buyer' });
    const variant = await getSeedVariant(worker, 5);
    const now = new Date().toISOString();

    // Seed a paid order for verified-buyer@deynolddanny.test on this product
    const paidOrderId = `ord_sec_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO orders (
           id, order_number, user_id, status, payment_status,
           subtotal_paise, discount_paise, shipping_paise, total_paise,
           shipping_name, shipping_phone, shipping_line1, shipping_city, shipping_state, shipping_pincode,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, 'delivered', 'paid', 150000, 0, 0, 150000, 'Verified Buyer', '9876543210', '10 MG Road', 'Bengaluru', 'Karnataka', '560001', ?4, ?4)`,
      )
      .bind(paidOrderId, `DD-SEC-${Date.now()}`, buyer.user.id, now)
      .run();

    await worker.db
      .prepare(
        `INSERT INTO order_items (
           id, order_id, variant_id, product_id, title_snapshot, sku_snapshot, size_snapshot, color_snapshot, image_snapshot, unit_price_paise, quantity, total_paise
         ) VALUES (?1, ?2, ?3, ?4, 'DEYNOLD DANNY Garment', ?5, 'M', 'Obsidian', '/images/mastery-1-model.jpg', 150000, 1, 150000)`,
      )
      .bind(
        `oi_sec_${crypto.randomUUID().slice(0, 8)}`,
        paidOrderId,
        variant.id,
        variant.product_id,
        variant.sku || 'DD-SEC-SKU',
      )
      .run();

    // 1. Unauthenticated review with buyer's email MUST NOT spoof verifiedPurchase or act as purchase oracle
    const anonRev = await worker.request(`/api/reviews/product/${variant.slug}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Spoofer',
        authorEmail: 'verified-buyer@deynolddanny.test',
        rating: 5,
        title: 'Spoof attempt',
        body: 'Testing that unauthenticated submission never gains verified purchase badge.',
      }),
    });
    assert.equal(anonRev.status, 201);
    assert.equal(anonRev.json.data.verifiedPurchase, false);

    // 2. MFA setup must be blocked with 409 MFA_ALREADY_ENABLED once MFA is active
    const firstSetup = await worker.request('/api/admin/security/mfa/setup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(firstSetup.status, 200);

    await worker.db
      .prepare(`UPDATE users SET mfa_enabled = 1 WHERE id = ?1`)
      .bind(admin.user.id)
      .run();

    const secondSetup = await worker.request('/api/admin/security/mfa/setup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(secondSetup.status, 409);
    assert.equal(secondSetup.json.error.code, 'MFA_ALREADY_ENABLED');

    // 3. Return completion restock must be idempotent across repeated PATCH calls
    const retId = `ret_sec_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO return_requests (id, order_id, user_id, status, reason, items_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'requested', 'Fit preference', ?4, ?5, ?5)`,
      )
      .bind(retId, paidOrderId, buyer.user.id, JSON.stringify([{ variantId: variant.id, quantity: 1 }]), now)
      .run();

    const stockBeforeRet = (
      await worker.db.prepare('SELECT stock FROM product_variants WHERE id = ?1').bind(variant.id).first()
    ).stock;

    const ret1 = await worker.request(`/api/admin/returns/${retId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ action: 'complete', note: 'First restock', restock: true }),
    });
    assert.equal(ret1.status, 200);

    const ret2 = await worker.request(`/api/admin/returns/${retId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
      body: JSON.stringify({ action: 'complete', note: 'Duplicate restock attempt', restock: true }),
    });
    assert.equal(ret2.status, 200);

    const stockAfterRet = (
      await worker.db.prepare('SELECT stock FROM product_variants WHERE id = ?1').bind(variant.id).first()
    ).stock;
    assert.equal(stockAfterRet, stockBeforeRet + 1, 'Repeated return review calls must not double-restock');

    // 4. Hardened SEO redirect validation blocks backslash/protocol-relative and insecure http:// targets
    const badRedirects = [
      { source_path: '/bad-1', target_path: '/\\evil.example/phish' },
      { source_path: '/bad-2', target_path: 'http://evil.example/downgrade' },
      { source_path: '/bad-3\r\nX-Injected: 1', target_path: '/categories/shirts' },
    ];
    for (const payload of badRedirects) {
      const r = await worker.request('/api/admin/seo/redirects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.accessToken}` },
        body: JSON.stringify(payload),
      });
      assert.equal(r.status, 400, `Expected 400 for unsafe redirect ${JSON.stringify(payload)}`);
    }

    // 5. Media route enforces strict MIME allowlist + sandbox CSP for non-allowlisted types like SVG
    await worker.db
      .prepare(
        `INSERT OR REPLACE INTO media_blobs (asset_key, mime_type, data_base64, created_at)
         VALUES (?1, ?2, ?3, ?4)`,
      )
      .bind(
        'uploads/xss-probe.svg',
        'image/svg+xml',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64'),
        now,
      )
      .run();

    const mediaRes = await worker.request('/media/uploads/xss-probe.svg');
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers.get('content-type'), 'application/octet-stream');
    assert.ok((mediaRes.headers.get('content-disposition') || '').includes('attachment'));
    const mediaCsp = mediaRes.headers.get('content-security-policy') || '';
    assert.ok(mediaCsp.includes("default-src 'none'") && mediaCsp.includes('sandbox'));

    // 6. Fetch Metadata CSRF guard blocks cross-site mutations without Origin (while allowing webhooks)
    const csrfRawRes = await worker.mf.dispatchFetch('https://api.deynolddanny.com/api/auth/refresh', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    });
    const csrfBody = await csrfRawRes.json();
    assert.equal(csrfRawRes.status, 403);
    assert.equal(csrfBody?.error?.code, 'CSRF_BLOCKED');

    const webhookRawRes = await worker.mf.dispatchFetch('https://api.deynolddanny.com/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ event: 'noop' }),
    });
    const webhookBody = await webhookRawRes.json();
    assert.notEqual(webhookBody?.error?.code, 'CSRF_BLOCKED');
  } finally {
    await worker.dispose();
  }
});

test('Admin Coupons CRUD/force-delete/duplicate/redemptions, Newsletter write RBAC, Inquiry delete, Dispute resolved filter & Shipping center', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ADMIN_EMAILS: 'super-ops@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'super-ops@deynolddanny.test', { fullName: 'Super Ops' });
    const customer = await authenticateUser(worker, 'coupon-buyer@deynolddanny.test', { fullName: 'Coupon Buyer' });
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin.accessToken}`,
    };
    const now = new Date().toISOString();

    // 1. Create two coupons and test duplicate-code conflict on PATCH
    const c1 = await worker.request('/api/admin/coupons', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: 'TESTRELEASE',
        discountType: 'fixed_amount',
        discountValue: 50000,
        minOrderPaise: 100000,
        usageLimit: 10,
        isActive: false,
      }),
    });
    assert.equal(c1.status, 201);
    const c1Id = c1.json.data.id;

    const c2 = await worker.request('/api/admin/coupons', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: 'TESTREDEEMED',
        discountType: 'percentage',
        discountValue: 15,
        minOrderPaise: 100000,
        usageLimit: 12,
        isActive: true,
      }),
    });
    assert.equal(c2.status, 201);
    const c2Id = c2.json.data.id;

    const dupCodePatch = await worker.request(`/api/admin/coupons/${c1Id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ code: 'TESTREDEEMED' }),
    });
    assert.equal(dupCodePatch.status, 409);

    // 2. Duplicate coupon creates paused copy
    const dupRes = await worker.request(`/api/admin/coupons/${c2Id}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(dupRes.status, 201);
    assert.equal(dupRes.json.data.code, 'TESTREDEEMED_COPY');
    assert.equal(dupRes.json.data.is_active, 0);

    // 3. Seed orders + coupon_redemptions: c1 has ONLY a 'released' row, c2 has a 'redeemed' row
    const ordRelId = `ord_crel_${crypto.randomUUID().slice(0, 8)}`;
    const ordRedId = `ord_cred_${crypto.randomUUID().slice(0, 8)}`;
    for (const [oid, num, code] of [
      [ordRelId, `DD-CREL-${Date.now()}`, 'TESTRELEASE'],
      [ordRedId, `DD-CRED-${Date.now()}`, 'TESTREDEEMED'],
    ]) {
      await worker.db
        .prepare(
          `INSERT INTO orders (
             id, order_number, user_id, status, payment_status,
             subtotal_paise, discount_paise, shipping_paise, total_paise, coupon_code,
             shipping_name, shipping_phone, shipping_line1, shipping_city, shipping_state, shipping_pincode,
             created_at, updated_at
           ) VALUES (?1, ?2, ?3, 'confirmed', 'paid', 200000, 30000, 0, 170000, ?4, 'Coupon Buyer', '9876543210', '1 Park St', 'Mumbai', 'Maharashtra', '400001', ?5, ?5)`,
        )
        .bind(oid, num, customer.user.id, code, now)
        .run();
    }

    await worker.db
      .prepare(
        `INSERT INTO coupon_redemptions (id, coupon_id, user_id, order_id, discount_paise, status, created_at)
         VALUES (?1, ?2, ?3, ?4, 50000, 'released', ?5)`,
      )
      .bind(`cr_rel_${crypto.randomUUID().slice(0, 8)}`, c1Id, customer.user.id, ordRelId, now)
      .run();

    await worker.db
      .prepare(
        `INSERT INTO coupon_redemptions (id, coupon_id, user_id, order_id, discount_paise, status, created_at)
         VALUES (?1, ?2, ?3, ?4, 30000, 'applied', ?5)`,
      )
      .bind(`cr_red_${crypto.randomUUID().slice(0, 8)}`, c2Id, customer.user.id, ordRedId, now)
      .run();

    // 4. Redemptions audit endpoint lists the redeemed order
    const redHist = await worker.request(`/api/admin/coupons/${c2Id}/redemptions`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(redHist.status, 200);
    assert.equal(redHist.json.data.items.length, 1);

    // 5. Coupon with ONLY 'released' redemptions hard-deletes immediately without force
    const delRel = await worker.request(`/api/admin/coupons/${c1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delRel.status, 200);
    assert.equal(delRel.json.data.deleted, true);

    // 6. Coupon with active 'redeemed' history returns 409 without ?force=true, then hard-deletes with ?force=true while preserving order snapshot
    const delRedBlocked = await worker.request(`/api/admin/coupons/${c2Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delRedBlocked.status, 409);
    assert.equal(delRedBlocked.json.error.code, 'COUPON_HAS_REDEMPTIONS');

    const delRedForced = await worker.request(`/api/admin/coupons/${c2Id}?force=true`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delRedForced.status, 200);
    assert.equal(delRedForced.json.data.deleted, true);
    assert.equal(delRedForced.json.data.forced, true);

    const ordSnapshot = await worker.db
      .prepare(`SELECT coupon_code FROM orders WHERE id = ?1`)
      .bind(ordRedId)
      .first();
    assert.equal(ordSnapshot.coupon_code, 'TESTREDEEMED', 'Order coupon_code snapshot must survive force coupon delete');

    // 7. Newsletter write RBAC: role_order_manager has customers.read ONLY and must get 403 on PATCH/DELETE
    const inviteRes = await worker.request('/api/admin/security/staff', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        email: 'order-mgr@deynolddanny.test',
        fullName: 'Order Manager',
        roleId: 'role_order_manager',
      }),
    });
    assert.equal(inviteRes.status, 201);
    const orderMgr = await authenticateUser(worker, 'order-mgr@deynolddanny.test', { fullName: 'Order Manager' });

    const subId = `nl_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(`INSERT INTO newsletter_subscribers (id, email, status, unsub_token, created_at) VALUES (?1, 'vip@deynolddanny.test', 'active', 'tok_1', ?2)`)
      .bind(subId, now)
      .run();

    const forbiddenNlDel = await worker.request(`/api/admin/newsletter/${subId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${orderMgr.accessToken}` },
    });
    assert.equal(forbiddenNlDel.status, 403, 'customers.read staff must NOT be able to delete newsletter subscribers');

    const allowedNlDel = await worker.request(`/api/admin/newsletter/${subId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(allowedNlDel.status, 200);

    // 8. Inquiry delete works cleanly
    const inqId = `inq_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO contact_inquiries (id, name, email, subject, message, status, created_at, updated_at)
         VALUES (?1, 'Spam Probe', 'spam@example.com', 'Test', 'Test inquiry body text', 'new', ?2, ?2)`,
      )
      .bind(inqId, now)
      .run();
    const delInq = await worker.request(`/api/admin/inquiries/${inqId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delInq.status, 200);

    // 9. Disputes ?status=resolved includes 'won' disputes
    const wonDispId = `disp_won_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO payment_disputes (id, order_id, gateway, gateway_dispute_id, amount_paise, reason_code, status, created_at, updated_at)
         VALUES (?1, ?2, 'cashfree', 'cf_disp_1', 170000, 'fraud', 'won', ?3, ?3)`,
      )
      .bind(wonDispId, ordRedId, now)
      .run();
    const resolvedList = await worker.request('/api/admin/disputes?status=resolved', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(resolvedList.status, 200);
    assert.ok(resolvedList.json.data.items.some((d) => d.id === wonDispId));

    // 10. Shipping Admin status & shipments queue endpoints respond cleanly
    const shipStatus = await worker.request('/api/admin/shipping/status', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(shipStatus.status, 200);
    assert.equal(shipStatus.json.data.queue.readyToShip, 2);

    const shipQueue = await worker.request('/api/admin/shipping/shipments?stage=ready', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(shipQueue.status, 200);
    assert.equal(shipQueue.json.data.items.length, 2);

    // 11. Shipping Automation settings toggle + Manual Dispatch + Cancel Shipment + Mark Delivered
    const autoSet = await worker.request('/api/admin/shipping/settings', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        autoBookShiprocketOnPayment: true,
        defaultParcelLengthCm: 35,
        defaultParcelBreadthCm: 25,
        defaultParcelHeightCm: 6,
        defaultParcelWeightKg: 0.8,
      }),
    });
    assert.equal(autoSet.status, 200);
    assert.equal(autoSet.json.data.autoBookShiprocketOnPayment, true);
    assert.equal(autoSet.json.data.defaultParcelWeightKg, 0.8);

    const shipStatusAfter = await worker.request('/api/admin/shipping/status', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(shipStatusAfter.status, 200);
    assert.equal(shipStatusAfter.json.data.automation.autoBookShiprocketOnPayment, true);

    // Unpaid order MUST be blocked from manual dispatch (400 UNPAID_ORDER)
    const unpaidOrdId = `ord_unp_${crypto.randomUUID().slice(0, 8)}`;
    await worker.db
      .prepare(
        `INSERT INTO orders (
           id, order_number, user_id, status, payment_status,
           subtotal_paise, discount_paise, shipping_paise, total_paise,
           shipping_name, shipping_phone, shipping_line1, shipping_city, shipping_state, shipping_pincode,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, 'pending', 'pending', 150000, 0, 0, 150000, 'Unpaid Buyer', '9876543210', '1 Park St', 'Mumbai', 'Maharashtra', '400001', ?4, ?4)`,
      )
      .bind(unpaidOrdId, `DD-UNP-${Date.now()}`, customer.user.id, now)
      .run();

    const unpaidDispatch = await worker.request(`/api/admin/orders/${unpaidOrdId}/tracking`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ courierPartner: 'BlueDart', trackingNumber: 'BD-UNPAID-1' }),
    });
    assert.equal(unpaidDispatch.status, 400);
    assert.equal(unpaidDispatch.json.error.code, 'UNPAID_ORDER');

    // Manual dispatch succeeds on paid order -> Cancel Shipment returns to confirmed -> Re-dispatch & Mark Delivered
    const manualDispatch = await worker.request(`/api/admin/orders/${ordRedId}/tracking`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ courierPartner: 'BlueDart', trackingNumber: 'BD-LIVE-9901' }),
    });
    assert.equal(manualDispatch.status, 200);

    const cancelShip = await worker.request(`/api/admin/orders/${ordRedId}/cancel-shipment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(cancelShip.status, 200);
    assert.equal(cancelShip.json.data.status, 'confirmed');

    const reDispatch = await worker.request(`/api/admin/orders/${ordRedId}/tracking`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ courierPartner: 'Delhivery', trackingNumber: 'DLV-8802' }),
    });
    assert.equal(reDispatch.status, 200);

    const markDelivered = await worker.request(`/api/admin/orders/${ordRedId}/mark-delivered`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(markDelivered.status, 200);
    assert.equal(markDelivered.json.data.status, 'delivered');

    // 12. Permanent delete works on unused category & unused product, while curated collections return live D1 products
    const tempCat = await worker.request('/api/admin/categories', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ slug: 'temp-capsule-del', title: 'Temp Capsule', subtitle: 'Temp', imageUrl: '/images/category-shirts.jpg' }),
    });
    assert.equal(tempCat.status, 201);
    const delTempCat = await worker.request(`/api/admin/categories/${tempCat.json.data.id}?permanent=true`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(delTempCat.status, 200);
    assert.equal(delTempCat.json.data.deleted, true);

    const aw26Col = await worker.request('/api/storefront/collections/aw26-architectural');
    assert.equal(aw26Col.status, 200);
    assert.ok(aw26Col.json.data.products.length >= 4, 'AW26 curated collection must return live D1 products');
    assert.ok(aw26Col.json.data.products[0].link.startsWith('/products/'), 'Collection product links must be valid');
    assert.equal(aw26Col.json.data.products[0].link, `/products/${aw26Col.json.data.products[0].id}`, 'Collection product links must use clean Product ID');

    // 13. Virtual Best Sellers & New Arrivals collections + all 6 Big Grid collections + Product ID/SKU dual-resolution + slugless product creation
    const bestCol = await worker.request('/api/storefront/collections/best-sellers');
    assert.equal(bestCol.status, 200);
    assert.ok(bestCol.json.data.products.length >= 4, 'Virtual best-sellers collection must return active products');

    const newCol = await worker.request('/api/storefront/collections/new-arrivals');
    assert.equal(newCol.status, 200);
    assert.ok(newCol.json.data.products.length >= 4, 'Virtual new-arrivals collection must return active products');

    const allCols = await worker.request('/api/storefront/collections');
    assert.equal(allCols.status, 200);
    assert.ok(allCols.json.data.items.length >= 6, 'At least 6 curated collections must power the Homepage Big Grid');

    // Admin can create a product WITHOUT passing a slug; backend auto-derives internal slug and resolves by ID, SKU, or slug
    const sluglessCreate = await worker.request('/api/admin/products', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Cashmere Silk Sartorial Overshirt',
        sku_prefix: 'DD-CSO-99',
        price_paise: 175000,
        category_id: 'cat-shirts',
        section_group: 'style_space',
        default_img: '/images/mastery-3-model.jpg',
      }),
    });
    assert.equal(sluglessCreate.status, 201);
    const createdId = sluglessCreate.json.data.id;
    const byId = await worker.request(`/api/products/${createdId}`);
    assert.equal(byId.status, 200);
    assert.equal(byId.json.data.id, createdId);
    const bySku = await worker.request('/api/products/DD-CSO-99');
    assert.equal(bySku.status, 200);
    assert.equal(bySku.json.data.id, createdId);
    const availById = await worker.request(`/api/products/${createdId}/availability`);
    assert.equal(availById.status, 200);

    // Clean up temporary test product permanently
    const permDelProd = await worker.request(`/api/admin/products/${createdId}?permanent=true`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(permDelProd.status, 200);
    assert.equal(permDelProd.json.data.deleted, true);

    const pubBundle = await worker.request('/api/storefront/published');
    assert.equal(pubBundle.status, 200);
    const secs = pubBundle.json.data.homepageSections ?? [];
    const masterySec = secs.find((s) => s.sectionKey === 'mastery');
    const newSec = secs.find((s) => s.sectionKey === 'new-collection');
    const styleSec = secs.find((s) => s.sectionKey === 'style-layering');
    assert.equal(masterySec?.props?.ctaUrl, '/collections/best-sellers');
    assert.equal(newSec?.props?.ctaUrl, '/collections/new-arrivals');
    assert.equal(styleSec?.props?.ctaUrl, '/collections');

    // 14. Admin Collections Drag-and-Drop / Up-Down Priority Reorder syncs live to Storefront & Published Bundle
    const adminColsBefore = await worker.request('/api/admin/collections', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(adminColsBefore.status, 200);
    const beforeItems = adminColsBefore.json.data.items;
    assert.ok(beforeItems.length >= 2);
    const reversedIds = [...beforeItems].reverse().map((c) => c.id);
    const reorderRes = await worker.request('/api/admin/collections/reorder', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ orderedCollectionIds: reversedIds }),
    });
    assert.equal(reorderRes.status, 200);
    assert.equal(reorderRes.json.data.reordered, reversedIds.length);

    const sfColsAfter = await worker.request('/api/storefront/collections');
    assert.equal(sfColsAfter.status, 200);
    assert.equal(sfColsAfter.json.data.items[0].id, reversedIds[0]);
    const pubAfterReorder = await worker.request('/api/storefront/published');
    assert.equal(pubAfterReorder.status, 200);
    assert.equal(pubAfterReorder.json.data.collections[0].id, reversedIds[0]);
  } finally {
    await worker.dispose();
  }
});

test('Operations Command Hub & Multi-Stream Audit Logs: RBAC fail-closed and returns queues, counts, and activity', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'development',
    ADMIN_EMAILS: 'ops-director@deynolddanny.test',
  });
  try {
    const anonRes = await worker.request('/api/admin/operations/hub');
    assert.equal(anonRes.status, 401);

    const customer = await authenticateUser(worker, 'regular-shopper@deynolddanny.test', {
      fullName: 'Regular Shopper',
    });
    const custRes = await worker.request('/api/admin/operations/hub', {
      headers: { Authorization: `Bearer ${customer.accessToken}` },
    });
    assert.equal(custRes.status, 403);

    const admin = await authenticateUser(worker, 'ops-director@deynolddanny.test', {
      fullName: 'Operations Director',
    });
    const hubRes = await worker.request('/api/admin/operations/hub', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(hubRes.status, 200);
    assert.equal(hubRes.json.success, true);
    assert.ok(typeof hubRes.json.data.counts.totalActionItems === 'number');
    assert.equal(typeof hubRes.json.data.shippingDefaults.defaultParcelLengthCm, 'number');
    assert.equal(hubRes.json.data.permissions.orders, true);
    assert.ok(Array.isArray(hubRes.json.data.queues.readyToShipOrders));
    assert.ok(Array.isArray(hubRes.json.data.queues.lowStockItems));
    assert.ok(Array.isArray(hubRes.json.data.activity.adminLogs));

    const logsRes = await worker.request('/api/admin/logs?type=admin&limit=20', {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(logsRes.status, 200);
    assert.equal(logsRes.json.success, true);
    assert.ok(Array.isArray(logsRes.json.data.items));
  } finally {
    await worker.dispose();
  }
});

test('Pre-launch security audit hardening: IP spoofing, pre-MFA token isolation, CMS URL XSS, private coupons, reserved redirects, refund restock cap & POST order track', async () => {
  const worker = await createTestWorker({
    ENVIRONMENT: 'production',
    ADMIN_EMAILS: 'sec-director@deynolddanny.test',
  });
  try {
    const admin = await authenticateUser(worker, 'sec-director@deynolddanny.test', {
      fullName: 'Security Director',
    });
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin.accessToken}`,
    };

    // 1. CRIT-01: Spoofed proxy headers must NOT bypass IP rate limiting
    let rateLimited = false;
    for (let i = 0; i < 22; i++) {
      const rlRes = await worker.request('/api/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '203.0.113.77',
          'X-Vercel-Forwarded-For': `10.10.10.${i + 1}`,
          'X-Forwarded-For': `198.51.100.${i + 1}`,
        },
        body: JSON.stringify({ code: 'NONEXISTENT', cartSubtotalPaise: 500000 }),
      });
      if (rlRes.status === 429) {
        rateLimited = true;
        break;
      }
    }
    assert.equal(rateLimited, true, 'Spoofed proxy headers without TRUSTED_PROXY_SECRET must not bypass rate limits');

    // 2. CRIT-01: Pre-MFA mfa_challenge token must be rejected on /api/users/me and /api/admin/dashboard
    await worker.db
      .prepare(`UPDATE users SET mfa_enabled = 1 WHERE id = ?1`)
      .bind(admin.user.id)
      .run();
    const challengeOtp = '654321';
    await worker.db
      .prepare(
        `INSERT INTO otps (id, email, otp_hash, purpose, expires_at, attempts, consumed, created_at)
         VALUES (?1, ?2, ?3, 'login', ?4, 0, 0, ?5)`,
      )
      .bind(
        `otp_mfa_${crypto.randomUUID().slice(0, 8)}`,
        admin.user.email,
        crypto.createHash('sha256').update(`${worker.bindings.JWT_SECRET}${challengeOtp}`).digest('hex'),
        new Date(Date.now() + 600_000).toISOString(),
        new Date().toISOString(),
      )
      .run();
    const verifyRes = await worker.request('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.88' },
      body: JSON.stringify({ email: admin.user.email, otp: challengeOtp }),
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.mfaRequired, true);
    const challengeTok = verifyRes.json.data.accessToken;
    assert.ok(challengeTok);

    const meWithChallenge = await worker.request('/api/users/me', {
      headers: { Authorization: `Bearer ${challengeTok}` },
    });
    assert.ok(
      meWithChallenge.status === 401 || meWithChallenge.status === 403,
      `mfa_challenge token must be rejected on customer profile (got ${meWithChallenge.status})`,
    );
    const adminWithChallenge = await worker.request('/api/admin/dashboard', {
      headers: { Authorization: `Bearer ${challengeTok}` },
    });
    assert.ok(
      adminWithChallenge.status === 401 || adminWithChallenge.status === 403,
      `mfa_challenge token must be rejected on admin endpoints (got ${adminWithChallenge.status})`,
    );

    // Re-disable MFA on fixture admin so remaining API setup calls with `admin.accessToken` succeed cleanly
    await worker.db
      .prepare(`UPDATE users SET mfa_enabled = 0 WHERE id = ?1`)
      .bind(admin.user.id)
      .run();

    // 3. HIGH-01: CMS / Navigation draft must reject javascript: URLs
    const badNav = await worker.request('/api/admin/navigation/header', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        draft: [{ label: 'Exploit', href: 'javascript:alert(document.cookie)' }],
      }),
    });
    assert.equal(badNav.status, 400);
    assert.equal(badNav.json.error.code, 'VALIDATION_ERROR');

    // 4. HIGH-02: Private coupons stay hidden from /api/coupons/active & strip usageLimit/usedCount on /validate
    const privCpn = await worker.request('/api/admin/coupons', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: 'VIPSECRET15',
        discountType: 'percentage',
        discountValue: 15,
        minOrderPaise: 100000,
        usageLimit: 50,
        isActive: true,
      }),
    });
    assert.equal(privCpn.status, 201);
    const activeRes = await worker.request('/api/coupons/active');
    assert.equal(activeRes.status, 200);
    const activeCodes = (activeRes.json.data.items ?? activeRes.json.data.coupons ?? []).map((c) => c.code);
    assert.equal(activeCodes.includes('VIPSECRET15'), false, 'Default private coupon must not leak via /api/coupons/active');
    const valRes = await worker.request('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.99' },
      body: JSON.stringify({ code: 'VIPSECRET15', cartSubtotalPaise: 500000 }),
    });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.json.data.valid, true);
    assert.equal(valRes.json.data.usageLimit, undefined, 'Public coupon validation must not leak usageLimit');
    assert.equal(valRes.json.data.usedCount, undefined, 'Public coupon validation must not leak usedCount');

    // 5. HIGH-05: SEO redirects block reserved paths and off-brand domains
    const resRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ sourcePath: '/checkout', targetPath: '/' }),
    });
    assert.equal(resRedir.status, 400);
    const offBrandRedir = await worker.request('/api/admin/seo/redirects', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ sourcePath: '/legacy-archive', targetPath: 'https://evil.example/phish' }),
    });
    assert.equal(offBrandRedir.status, 400);

    // 6. HIGH-09 + LOW-03: order_items.refunded_qty prevents double restock across return reviews + POST /api/orders/track works
    const variant = await getSeedVariant(worker, 6);
    const buyer = await authenticateUser(worker, 'return-guard@deynolddanny.test', { fullName: 'Return Guard' });
    const ordId = `ord_ret_${crypto.randomUUID().slice(0, 8)}`;
    const ordNum = `DD-RET-${Date.now()}`;
    const retId = `ret_guard_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    await worker.db
      .prepare(
        `INSERT INTO orders (
           id, order_number, user_id, status, payment_status,
           subtotal_paise, discount_paise, shipping_paise, total_paise,
           shipping_name, shipping_phone, shipping_line1, shipping_city, shipping_state, shipping_pincode,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, 'delivered', 'paid', 150000, 0, 0, 150000, 'Return Guard', '9876543210', '10 MG Road', 'Bengaluru', 'Karnataka', '560001', ?4, ?4)`,
      )
      .bind(ordId, ordNum, buyer.user.id, now)
      .run();
    await worker.db
      .prepare(
        `INSERT INTO order_items (
           id, order_id, variant_id, product_id, title_snapshot, sku_snapshot, size_snapshot, color_snapshot, image_snapshot, unit_price_paise, quantity, total_paise
         ) VALUES (?1, ?2, ?3, ?4, 'DEYNOLD DANNY Garment', ?5, 'L', 'Obsidian', '/images/mastery-1-model.jpg', 150000, 1, 150000)`,
      )
      .bind(`oi_ret_${crypto.randomUUID().slice(0, 8)}`, ordId, variant.id, variant.product_id, variant.sku || 'DD-RET')
      .run();
    await worker.db
      .prepare(
        `INSERT INTO return_requests (id, order_id, user_id, status, reason, items_json, resolution, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'requested', 'Sizing exchange', '[]', 'refund', ?4, ?4)`,
      )
      .bind(retId, ordId, buyer.user.id, now)
      .run();

    const beforeStock = (await worker.db.prepare(`SELECT stock FROM product_variants WHERE id = ?1`).bind(variant.id).first()).stock;
    const rev1 = await worker.request(`/api/admin/orders/${ordId}/returns/${retId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'inspected', restockItems: true }),
    });
    assert.equal(rev1.status, 200);
    const rev2 = await worker.request(`/api/admin/orders/${ordId}/returns/${retId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'refunded', restockItems: true }),
    });
    assert.equal(rev2.status, 200);
    const afterStock = (await worker.db.prepare(`SELECT stock FROM product_variants WHERE id = ?1`).bind(variant.id).first()).stock;
    assert.equal(afterStock, beforeStock + 1, 'Repeated return review restock must only restock purchased quantity once');

    const postTrack = await worker.request('/api/orders/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.66' },
      body: JSON.stringify({ orderNumber: ordNum, email: buyer.user.email }),
    });
    assert.equal(postTrack.status, 200);
    assert.equal(postTrack.json.data.orderNumber, ordNum);
  } finally {
    await worker.dispose();
  }
});
