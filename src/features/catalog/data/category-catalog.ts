/**
 * src/features/catalog/data/category-catalog.ts
 *
 * Curated high-fashion catalog datasets for category storefront listings.
 * Guarantees every category has a complete editorial layout:
 * - 4 mosaic product cards (2x2)
 * - 3 row-two product cards (3-col)
 * - 24 continuous product cards (8 rows of 3)
 * Total: 31 luxury pieces per category.
 */

import type { ProductCardData } from '../types/product.types';

function buildSartorialEditorialSpecs(params: {
  title: string;
  category: string;
  tag: string;
  sizes: string[];
}): {
  description: string;
  material: string;
  sizeAndFit: string[];
  compositionAndCare: string[];
  shippingAndReturns: string[];
} {
  const t = params.title.toLowerCase();
  const cat = params.category.toLowerCase();
  const tag = params.tag.toUpperCase();

  let material = '100% Extra-Fine Virgin Wool';
  if (t.includes('cashmere') && t.includes('silk')) {
    material = '70% Grade-A Mongolian Cashmere, 30% Mulberry Silk';
  } else if (t.includes('cashmere') || tag.includes('CASHMERE')) {
    material = '100% Grade-A Inner-Fleece Mongolian Cashmere';
  } else if (t.includes('merino') || tag.includes('MERINO')) {
    material = '100% Superfine 18.5-Micron Merino Wool';
  } else if (t.includes('alpaca') || tag.includes('ALPACA')) {
    material = '100% Brushed Suri Alpaca Fleece';
  } else if (t.includes('mohair') || tag.includes('MOHAIR')) {
    material = '68% Kid Mohair, 32% Virgin Wool';
  } else if (t.includes('linen') || t.includes('flax') || tag.includes('LINEN')) {
    material = '100% Certified Normandy Long-Staple Linen';
  } else if (t.includes('sea island') || tag.includes('SEA ISLAND')) {
    material = '100% West Indian Sea Island Cotton';
  } else if (t.includes('poplin') || t.includes('twill') || t.includes('oxford') || t.includes('cotton') || cat === 'shirts') {
    material = t.includes('denim') || t.includes('chambray')
      ? '100% Japanese Selvedge Indigo Cotton Twill'
      : t.includes('silk')
        ? '65% Egyptian Giza Cotton, 35% Mulberry Silk'
        : '100% Egyptian Giza 87 Long-Staple Cotton';
  } else if (t.includes('cady') || tag.includes('CADY')) {
    material = '71% Triacetate, 29% Polyethylene Sartorial Cady';
  } else if (t.includes('suede') || tag.includes('SUEDE')) {
    material = '100% Vegetable-Tanned Tuscan Kid Suede';
  } else if (t.includes('deerskin')) {
    material = '100% Supple Deerskin Leather with Cashmere Lining';
  } else if (t.includes('calfskin') || t.includes('leather') || t.includes('oxford') || t.includes('loafer') || t.includes('boot') || cat === 'footwear') {
    material = '100% Full-Grain Hand-Burnished French Calfskin';
  } else if (t.includes('titanium') || t.includes('sunglasses') || t.includes('glasses')) {
    material = 'Hand-Polished Japanese Titanium & Mazzucchelli Cellulose Acetate';
  } else if (t.includes('silk') || tag.includes('SILK')) {
    material = '100% Hand-Rolled 22-Momme Mulberry Silk';
  }

  let description = '';
  let sizeAndFit: string[] = [];
  let compositionAndCare: string[] = [];

  if (cat === 'knitwear') {
    description = `${params.title} spun from ${material.toLowerCase()} in the DEYNOLD DANNY atelier. Engineered with linked seam construction, balanced rib recovery, and breathable thermal softness for effortless layering across seasons. Handcrafted in India.`;
    sizeAndFit = [
      'Model is 187 cm / 6\'1" and wears size IT 48.',
      'Tailored sartorial knit silhouette with natural shoulder ease.',
      'Ribbed collar, cuffs, and hem retain elasticity and architectural drape.'
    ];
    compositionAndCare = [
      `Primary fiber: ${material}.`,
      'Hand-finished in India with horn or mother-of-pearl hardware where applicable.',
      'Hand wash cold with specialist wool/cashmere detergent or dry clean gently.',
      'Dry flat away from direct heat; never hang wet knitwear.'
    ];
  } else if (cat === 'shirts') {
    description = `${params.title} tailored from ${material.toLowerCase()} with single-needle 22-stitches-per-inch seam work, articulated gussets, and genuine Australian mother-of-pearl buttons. Cut in our New Delhi atelier for crisp poise under tailoring or standalone wear.`;
    sizeAndFit = [
      'Model is 186 cm / 6\'1" and wears size IT 48 / Collar 40.',
      'Contemporary tailored fit with tapered waist and high armhole mobility.',
      'Includes removable collar stays where collar construction permits.'
    ];
    compositionAndCare = [
      `Fabric: ${material}.`,
      'Buttons: Genuine mother-of-pearl stitched with thermo-fused shank.',
      'Machine wash 30°C gentle cycle or professional launder; iron while slightly damp.'
    ];
  } else if (cat === 'trousers') {
    description = `${params.title} cut from ${material.toLowerCase()} with a curtain-lined tailored waistband, hand-pressed leg creases, and balanced rise geometry. Patterned and finished in India for fluid movement and enduring crease recovery.`;
    sizeAndFit = [
      'Model is 187 cm / 6\'1" and wears size IT 48.',
      'Architectural mid-to-high rise with clean drape through the knee and hem.',
      'Interior seam allowance supports complimentary atelier waist and hem alterations.'
    ];
    compositionAndCare = [
      `Outer cloth: ${material}.`,
      'Pocket & knee lining: 100% breathable Bemberg Cupro.',
      'Specialist dry clean only; press with a damp cloth at moderate heat.'
    ];
  } else if (cat === 'overcoats') {
    description = `${params.title} sculpted from ${material.toLowerCase()} using architectural shoulder canvas, hand-felled seams, and engraved buffalo horn closures. Conceived in the DEYNOLD DANNY New Delhi atelier to layer smoothly over bespoke suiting or fine gauge knitwear.`;
    sizeAndFit = [
      'Model is 188 cm / 6\'2" and wears size IT 50.',
      'Italian drop-7 overcoat proportion engineered to accommodate a blazer or heavy knit underneath.',
      'Center-back walking vent for unrestricted stride.'
    ];
    compositionAndCare = [
      `Exterior: ${material}.`,
      'Lining: 100% Bemberg Cupro with hand-stitched interior breast pockets.',
      'Specialist dry clean only; store on a wide-shouldered contoured wooden hanger.'
    ];
  } else if (cat === 'tailoring') {
    description = `${params.title} constructed from ${material.toLowerCase()} over a floating horsehair-and-linen chest canvas that molds naturally to the wearer. Features hand-padded lapels, working surgeon cuffs, and horn buttons crafted in India.`;
    sizeAndFit = [
      'Model is 188 cm / 6\'2" and wears size IT 50.',
      'Full-canvas architectural tailoring with high armholes and sculpted waist suppression.',
      'Trousers (where paired) feature unfinished or tailored 82 cm inseam with 5 cm let-out reserve.'
    ];
    compositionAndCare = [
      `Cloth: ${material}.`,
      'Interlining: Natural horsehair and linen floating canvas; Lining: 100% Cupro.',
      'Specialist dry clean only; steam lightly and rest 24 hours between wears.'
    ];
  } else if (cat === 'footwear') {
    description = `${params.title} hand-lasted from ${material.toLowerCase()} by master cordwainers. Built on an oak-bark tanned leather sole with natural cork footbed filler that conforms to your footprint and develops a rich patina over decades of wear.`;
    sizeAndFit = [
      'True to European (EU/IT) luxury footwear sizing with balanced standard D/EE instep.',
      'Includes contoured arch support and breathable vegetable-tanned calfskin lining.',
      `Available sizes: ${params.sizes.join(', ')}.`
    ];
    compositionAndCare = [
      `Upper: ${material}.`,
      'Lining & Insole: 100% Vegetable-tanned calf leather; Sole: Channeled leather or Vibram storm welt.',
      'Insert cedar shoe trees immediately after wear; condition with neutral beeswax cream.'
    ];
  } else {
    description = `${params.title} crafted from ${material.toLowerCase()} with hand-burnished edges and signature DEYNOLD DANNY atelier detailing. Designed in New Delhi as an enduring wardrobe signature and presented in archival keepsake packaging.`;
    sizeAndFit = [
      'Proportionally scaled for versatile everyday and formal styling.',
      `Available sizing: ${params.sizes.join(', ')}.`
    ];
    compositionAndCare = [
      `Material: ${material}.`,
      'Hand-finished in India under multi-point atelier quality control.',
      'Store in the provided breathable cotton dust bag away from direct moisture and heat.'
    ];
  }

  return {
    description,
    material,
    sizeAndFit,
    compositionAndCare,
    shippingAndReturns: [
      'Complimentary insured express delivery across India and 12+ international markets.',
      'Dispatched in FSC-certified DEYNOLD DANNY magnetic archival keepsake box.',
      'Complimentary 14-day returns and size exchanges via Private Client Concierge.'
    ],
  };
}

function createCuratedGarment(params: {
  id: string;
  slug: string;
  title: string;
  priceNum: number;
  category: string;
  defaultImg: string;
  hoverImg: string;
  tag?: string;
  badge?: string;
  colors?: Array<{ name: string; hex: string; img?: string; hoverImg?: string; swatchImg?: string }>;
  sizes?: string[];
}): ProductCardData {
  const formattedPrice = `₹ ${params.priceNum.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const defaultSizes = params.sizes || ['IT 46', 'IT 48', 'IT 50', 'IT 52', 'IT 54'];
  const colors = params.colors || [
    { name: 'Oatmeal', hex: '#E3DAC9', img: params.defaultImg, hoverImg: params.hoverImg, swatchImg: params.defaultImg },
    { name: 'Charcoal', hex: '#2C2C2C', img: params.hoverImg, hoverImg: params.defaultImg, swatchImg: params.hoverImg },
  ];
  const effectiveTag = params.tag || 'ATELIER';
  const specs = buildSartorialEditorialSpecs({
    title: params.title,
    category: params.category,
    tag: effectiveTag,
    sizes: defaultSizes,
  });

  return {
    id: params.id,
    slug: params.slug,
    title: params.title,
    price: formattedPrice,
    priceNum: params.priceNum,
    defaultImg: params.defaultImg,
    hoverImg: params.hoverImg,
    images: [params.defaultImg, params.hoverImg],
    category: params.category,
    gender: 'Men',
    tag: effectiveTag,
    badge: params.badge,
    sizes: defaultSizes,
    colors: colors,
    link: `/products/${params.slug}`,
    sku: `DD-${params.slug.toUpperCase().slice(0, 10)}-${params.priceNum}`,
    description: specs.description,
    material: specs.material,
    sizeAndFit: specs.sizeAndFit,
    compositionAndCare: specs.compositionAndCare,
    shippingAndReturns: specs.shippingAndReturns,
    variants: defaultSizes.map((sz, idx) => ({
      id: `${params.id}-var-${idx}`,
      size: sz,
      colorName: colors[0].name,
      colorHex: colors[0].hex,
      stock: 10,
      reservedStock: 0,
      inStock: true,
      priceNum: params.priceNum,
      price: formattedPrice,
      pricePaise: params.priceNum * 100,
    })),
  };
}

// -----------------------------------------------------------------------------
// 1. KNITWEAR COLLECTION (31 Pieces)
// -----------------------------------------------------------------------------
const KNITWEAR_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'kw-1',
    slug: 'cashmere-english-rib-cardigan',
    title: 'Cashmere English Rib Cardigan',
    priceNum: 145000,
    category: 'Knitwear',
    tag: 'CASHMERE',
    badge: 'ICONIC',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-2',
    slug: 'superfine-merino-turtleneck',
    title: 'Superfine Merino Turtleneck',
    priceNum: 88000,
    category: 'Knitwear',
    tag: 'MERINO',
    defaultImg: '/images/mastery-4-model.jpg',
    hoverImg: '/images/mastery-4-product.jpg',
  }),
  createCuratedGarment({
    id: 'kw-3',
    slug: 'cable-knit-cashmere-pullover',
    title: 'Cable-Knit Cashmere Pullover',
    priceNum: 125000,
    category: 'Knitwear',
    tag: 'HAND-KNIT',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-4',
    slug: 'fine-gauge-cashmere-mock-neck',
    title: 'Fine-Gauge Cashmere Mock Neck',
    priceNum: 95000,
    category: 'Knitwear',
    tag: 'CASHMERE',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'kw-5',
    slug: 'double-breasted-knit-jacket',
    title: 'Double-Breasted Knit Jacket',
    priceNum: 175000,
    category: 'Knitwear',
    tag: 'SARTORIAL KNIT',
    badge: 'NEW ARRIVAL',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-6',
    slug: 'brushed-alpaca-crewneck-sweater',
    title: 'Brushed Alpaca Crewneck Sweater',
    priceNum: 110000,
    category: 'Knitwear',
    tag: 'ALPACA',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-7',
    slug: 'half-zip-cashmere-jumper',
    title: 'Half-Zip Cashmere Jumper',
    priceNum: 118000,
    category: 'Knitwear',
    tag: 'CASHMERE',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-8',
    slug: 'donegal-tweed-virgin-wool-cardigan',
    title: 'Donegal Tweed Virgin Wool Cardigan',
    priceNum: 132000,
    category: 'Knitwear',
    tag: 'DONEGAL',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-9',
    slug: 'milano-rib-zip-blouson',
    title: 'Milano Rib Zip Blouson',
    priceNum: 160000,
    category: 'Knitwear',
    tag: 'VIRGIN WOOL',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-10',
    slug: 'diamond-intarsia-cashmere-sweater',
    title: 'Diamond Intarsia Cashmere Sweater',
    priceNum: 140000,
    category: 'Knitwear',
    tag: 'INTARSIA',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-11',
    slug: 'chunky-fisherman-wool-cardigan',
    title: 'Chunky Fisherman Wool Cardigan',
    priceNum: 135000,
    category: 'Knitwear',
    tag: 'PURE WOOL',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-12',
    slug: 'cashmere-silk-blend-polo-sweater',
    title: 'Cashmere Silk Blend Polo Sweater',
    priceNum: 115000,
    category: 'Knitwear',
    tag: 'SILK & CASHMERE',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-13',
    slug: 'waffle-knit-merino-crewneck',
    title: 'Waffle-Knit Merino Crewneck',
    priceNum: 92000,
    category: 'Knitwear',
    tag: 'MERINO',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'kw-14',
    slug: 'heritage-shawl-collar-cardigan',
    title: 'Heritage Shawl Collar Cardigan',
    priceNum: 165000,
    category: 'Knitwear',
    tag: 'SHAWL COLLAR',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'kw-15',
    slug: 'textured-moss-stitch-pullover',
    title: 'Textured Moss-Stitch Pullover',
    priceNum: 128000,
    category: 'Knitwear',
    tag: 'MOSS STITCH',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/mastery-men-3.jpg',
  }),
  createCuratedGarment({
    id: 'kw-16',
    slug: 'ribbed-cashmere-button-through-vest',
    title: 'Ribbed Cashmere Button-Through Vest',
    priceNum: 98000,
    category: 'Knitwear',
    tag: 'VEST',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'kw-17',
    slug: 'melange-cashmere-crewneck',
    title: 'Mélange Cashmere Crewneck',
    priceNum: 105000,
    category: 'Knitwear',
    tag: 'MELANGE',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-18',
    slug: 'sartorial-knit-bomber-jacket',
    title: 'Sartorial Knit Bomber Jacket',
    priceNum: 185000,
    category: 'Knitwear',
    tag: 'BOMBER',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-19',
    slug: 'ribbed-stand-collar-knit-jacket',
    title: 'Ribbed Stand-Collar Knit Jacket',
    priceNum: 170000,
    category: 'Knitwear',
    tag: 'STAND COLLAR',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-20',
    slug: 'cashmere-ribbed-v-neck-sweater',
    title: 'Cashmere Ribbed V-Neck Sweater',
    priceNum: 102000,
    category: 'Knitwear',
    tag: 'V-NECK',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-21',
    slug: 'two-tone-ribbed-cardigan',
    title: 'Two-Tone Ribbed Cardigan',
    priceNum: 142000,
    category: 'Knitwear',
    tag: 'TWO-TONE',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'kw-22',
    slug: 'boiled-wool-overshirt-knit',
    title: 'Boiled Wool Overshirt Knit',
    priceNum: 155000,
    category: 'Knitwear',
    tag: 'BOILED WOOL',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'kw-23',
    slug: 'fine-gauge-merino-polo',
    title: 'Fine-Gauge Merino Polo',
    priceNum: 86000,
    category: 'Knitwear',
    tag: 'MERINO POLO',
    defaultImg: '/images/mastery-men-2-hover.jpg',
    hoverImg: '/images/mastery-men-2.jpg',
  }),
  createCuratedGarment({
    id: 'kw-24',
    slug: 'chunky-ribbed-zip-cardigan',
    title: 'Chunky Ribbed Zip Cardigan',
    priceNum: 150000,
    category: 'Knitwear',
    tag: 'ZIP CARDIGAN',
    defaultImg: '/images/mastery-men-4-hover.jpg',
    hoverImg: '/images/mastery-men-4.jpg',
  }),
  createCuratedGarment({
    id: 'kw-25',
    slug: 'cashmere-cable-hooded-knit',
    title: 'Cashmere Cable Hooded Knit',
    priceNum: 160000,
    category: 'Knitwear',
    tag: 'HOODED KNIT',
    defaultImg: '/images/mastery-men-3-hover.jpg',
    hoverImg: '/images/mastery-men-3.jpg',
  }),
  createCuratedGarment({
    id: 'kw-26',
    slug: 'brushed-mohair-blend-crewneck',
    title: 'Brushed Mohair Blend Crewneck',
    priceNum: 120000,
    category: 'Knitwear',
    tag: 'MOHAIR BLEND',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'kw-27',
    slug: 'sartorial-cashmere-overshirt',
    title: 'Sartorial Cashmere Overshirt',
    priceNum: 180000,
    category: 'Knitwear',
    tag: 'OVERSHIRT',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'kw-28',
    slug: 'english-rib-turtleneck-in-sand',
    title: 'English Rib Turtleneck in Sand',
    priceNum: 115000,
    category: 'Knitwear',
    tag: 'SAND MELANGE',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'kw-29',
    slug: 'pure-cashmere-crewneck-in-ecru',
    title: 'Pure Cashmere Crewneck in Ecru',
    priceNum: 122000,
    category: 'Knitwear',
    tag: 'ECRU',
    defaultImg: '/images/news-men-1-hover.jpg',
    hoverImg: '/images/news-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'kw-30',
    slug: 'sculpted-cashmere-trench-cardigan',
    title: 'Sculpted Cashmere Trench Cardigan',
    priceNum: 195000,
    category: 'Knitwear',
    tag: 'LONG CARDIGAN',
    defaultImg: '/images/news-men-2-hover.jpg',
    hoverImg: '/images/news-men-2.jpg',
  }),
  createCuratedGarment({
    id: 'kw-31',
    slug: 'double-faced-cashmere-zip-jacket',
    title: 'Double-Faced Cashmere Zip Jacket',
    priceNum: 210000,
    category: 'Knitwear',
    tag: 'DOUBLE-FACED',
    defaultImg: '/images/news-men-3-hover.jpg',
    hoverImg: '/images/news-men-3.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 2. SHIRTS COLLECTION (31 Pieces)
// -----------------------------------------------------------------------------
const SHIRTS_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'sh-1',
    slug: 'sartorial-poplin-dress-shirt',
    title: 'Sartorial Poplin Dress Shirt',
    priceNum: 45000,
    category: 'Shirts',
    tag: 'POPLIN',
    badge: 'BEST SELLER',
    defaultImg: '/images/mastery-3-model.jpg',
    hoverImg: '/images/mastery-3-product.jpg',
  }),
  createCuratedGarment({
    id: 'sh-2',
    slug: 'washed-normandy-linen-shirt',
    title: 'Washed Normandy Linen Shirt',
    priceNum: 52000,
    category: 'Shirts',
    tag: 'LINEN',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-3',
    slug: 'sea-island-cotton-button-down',
    title: 'Sea Island Cotton Button-Down',
    priceNum: 65000,
    category: 'Shirts',
    tag: 'SEA ISLAND',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-4',
    slug: 'royal-twill-french-cuff-shirt',
    title: 'Royal Twill French Cuff Shirt',
    priceNum: 58000,
    category: 'Shirts',
    tag: 'TWILL',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-5',
    slug: 'sky-blue-bengal-stripe-shirt',
    title: 'Sky Blue Bengal Stripe Shirt',
    priceNum: 48000,
    category: 'Shirts',
    tag: 'STRIPE',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-6',
    slug: 'raw-indigo-sartorial-denim-shirt',
    title: 'Raw Indigo Sartorial Denim Shirt',
    priceNum: 56000,
    category: 'Shirts',
    tag: 'DENIM',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-7',
    slug: 'pique-knit-camp-collar-shirt',
    title: 'Pique Knit Camp Collar Shirt',
    priceNum: 49000,
    category: 'Shirts',
    tag: 'CAMP COLLAR',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-8',
    slug: 'crisp-white-tailored-spread-collar-shirt',
    title: 'Crisp White Tailored Spread Collar Shirt',
    priceNum: 46000,
    category: 'Shirts',
    tag: 'WHITE SPREAD',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-9',
    slug: 'brushed-cotton-flannel-overshirt',
    title: 'Brushed Cotton Flannel Overshirt',
    priceNum: 62000,
    category: 'Shirts',
    tag: 'FLANNEL',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-10',
    slug: 'silk-cotton-evening-tuxedo-shirt',
    title: 'Silk-Cotton Evening Tuxedo Shirt',
    priceNum: 75000,
    category: 'Shirts',
    tag: 'EVENINGWEAR',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-11',
    slug: 'band-collar-washed-linen-tunic',
    title: 'Band Collar Washed Linen Tunic',
    priceNum: 54000,
    category: 'Shirts',
    tag: 'BAND COLLAR',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-12',
    slug: 'fine-chambray-tailored-shirt',
    title: 'Fine Chambray Tailored Shirt',
    priceNum: 51000,
    category: 'Shirts',
    tag: 'CHAMBRAY',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-13',
    slug: 'herringbone-cotton-twill-shirt',
    title: 'Herringbone Cotton Twill Shirt',
    priceNum: 53000,
    category: 'Shirts',
    tag: 'HERRINGBONE',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'sh-14',
    slug: 'micro-houndstooth-business-shirt',
    title: 'Micro-Houndstooth Business Shirt',
    priceNum: 55000,
    category: 'Shirts',
    tag: 'HOUNDSTOOTH',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'sh-15',
    slug: 'relaxed-safari-overshirt-in-flax',
    title: 'Relaxed Safari Overshirt in Flax',
    priceNum: 68000,
    category: 'Shirts',
    tag: 'SAFARI',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/news-men-4.jpg',
  }),
  createCuratedGarment({
    id: 'sh-16',
    slug: 'sartorial-mandarin-collar-shirt',
    title: 'Sartorial Mandarin Collar Shirt',
    priceNum: 49000,
    category: 'Shirts',
    tag: 'MANDARIN',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-17',
    slug: 'classic-pinpoint-oxford-shirt',
    title: 'Classic Pinpoint Oxford Shirt',
    priceNum: 44000,
    category: 'Shirts',
    tag: 'OXFORD',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-18',
    slug: 'washed-silk-cuban-collar-shirt',
    title: 'Washed Silk Cuban Collar Shirt',
    priceNum: 78000,
    category: 'Shirts',
    tag: 'WASHED SILK',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'sh-19',
    slug: 'plisse-bib-evening-shirt',
    title: 'Plissé Bib Evening Shirt',
    priceNum: 72000,
    category: 'Shirts',
    tag: 'EVENING',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'sh-20',
    slug: 'lightweight-cotton-voile-shirt',
    title: 'Lightweight Cotton Voile Shirt',
    priceNum: 47000,
    category: 'Shirts',
    tag: 'VOILE',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-21',
    slug: 'double-pocket-utility-overshirt',
    title: 'Double-Pocket Utility Overshirt',
    priceNum: 64000,
    category: 'Shirts',
    tag: 'UTILITY',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'sh-22',
    slug: 'pure-white-poplin-tab-collar-shirt',
    title: 'Pure White Poplin Tab Collar Shirt',
    priceNum: 48000,
    category: 'Shirts',
    tag: 'TAB COLLAR',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'sh-23',
    slug: 'navy-windowpane-dress-shirt',
    title: 'Navy Windowpane Dress Shirt',
    priceNum: 53000,
    category: 'Shirts',
    tag: 'WINDOWPANE',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'sh-24',
    slug: 'garment-dyed-linen-overshirt',
    title: 'Garment-Dyed Linen Overshirt',
    priceNum: 66000,
    category: 'Shirts',
    tag: 'GARMENT DYED',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'sh-25',
    slug: 'contrast-collar-banker-shirt',
    title: 'Contrast Collar Banker Shirt',
    priceNum: 56000,
    category: 'Shirts',
    tag: 'CONTRAST COLLAR',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'sh-26',
    slug: 'linen-blend-relaxed-camp-shirt',
    title: 'Linen-Blend Relaxed Camp Shirt',
    priceNum: 51000,
    category: 'Shirts',
    tag: 'CAMP SHIRT',
    defaultImg: '/images/style-space-5-hover.jpg',
    hoverImg: '/images/style-space-5.jpg',
  }),
  createCuratedGarment({
    id: 'sh-27',
    slug: 'sartorial-tuxedo-wing-tip-shirt',
    title: 'Sartorial Tuxedo Wing-Tip Shirt',
    priceNum: 74000,
    category: 'Shirts',
    tag: 'WING TIP',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'sh-28',
    slug: 'selvedge-denim-sartorial-shirt',
    title: 'Selvedge Denim Sartorial Shirt',
    priceNum: 68000,
    category: 'Shirts',
    tag: 'SELVEDGE',
    defaultImg: '/images/mastery-men-2-hover.jpg',
    hoverImg: '/images/mastery-men-2.jpg',
  }),
  createCuratedGarment({
    id: 'sh-29',
    slug: 'brushed-cotton-twill-in-sand',
    title: 'Brushed Cotton Twill in Sand',
    priceNum: 52000,
    category: 'Shirts',
    tag: 'SAND TWILL',
    defaultImg: '/images/mastery-men-3-hover.jpg',
    hoverImg: '/images/mastery-men-3.jpg',
  }),
  createCuratedGarment({
    id: 'sh-30',
    slug: 'cashmere-cotton-flannel-shirt',
    title: 'Cashmere-Cotton Flannel Shirt',
    priceNum: 79000,
    category: 'Shirts',
    tag: 'CASHMERE COTTON',
    defaultImg: '/images/mastery-men-4-hover.jpg',
    hoverImg: '/images/mastery-men-4.jpg',
  }),
  createCuratedGarment({
    id: 'sh-31',
    slug: 'sea-island-cotton-spread-collar-shirt',
    title: 'Sea Island Cotton Spread Collar Shirt',
    priceNum: 69000,
    category: 'Shirts',
    tag: 'SEA ISLAND',
    defaultImg: '/images/mastery-men-5-hover.jpg',
    hoverImg: '/images/mastery-men-5.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 3. TROUSERS COLLECTION (31 Pieces)
// -----------------------------------------------------------------------------
const TROUSERS_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'tr-1',
    slug: 'cady-pleated-trousers',
    title: 'Cady Pleated Trousers',
    priceNum: 75000,
    category: 'Trousers',
    tag: 'CADY',
    badge: 'SIGNATURE',
    defaultImg: '/images/cady-trousers-model.jpg',
    hoverImg: '/images/cady-trousers-product.jpg',
  }),
  createCuratedGarment({
    id: 'tr-2',
    slug: 'pleated-high-rise-wool-trousers',
    title: 'Pleated High-Rise Wool Trousers',
    priceNum: 82000,
    category: 'Trousers',
    tag: 'VIRGIN WOOL',
    defaultImg: '/images/news-3-model.jpg',
    hoverImg: '/images/news-3-product.jpg',
  }),
  createCuratedGarment({
    id: 'tr-3',
    slug: 'high-rise-gurkha-trousers',
    title: 'High-Rise Gurkha Trousers',
    priceNum: 88000,
    category: 'Trousers',
    tag: 'GURKHA',
    defaultImg: '/images/cady-trousers-model-3.jpg',
    hoverImg: '/images/cady-trousers-model-4.jpg',
  }),
  createCuratedGarment({
    id: 'tr-4',
    slug: 'virgin-wool-flannel-tailored-trousers',
    title: 'Virgin Wool Flannel Tailored Trousers',
    priceNum: 79000,
    category: 'Trousers',
    tag: 'FLANNEL',
    defaultImg: '/images/suggest-pants-1.jpg',
    hoverImg: '/images/suggest-pants-2.jpg',
  }),
  createCuratedGarment({
    id: 'tr-5',
    slug: 'relaxed-normandy-linen-trousers',
    title: 'Relaxed Normandy Linen Trousers',
    priceNum: 62000,
    category: 'Trousers',
    tag: 'LINEN',
    defaultImg: '/images/suggest-pants-3.jpg',
    hoverImg: '/images/suggest-pants-4.jpg',
  }),
  createCuratedGarment({
    id: 'tr-6',
    slug: 'tropical-wool-drawstring-trousers',
    title: 'Tropical Wool Drawstring Trousers',
    priceNum: 72000,
    category: 'Trousers',
    tag: 'TROPICAL WOOL',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-7',
    slug: 'wide-leg-cady-sartorial-pant',
    title: 'Wide-Leg Cady Sartorial Pant',
    priceNum: 78000,
    category: 'Trousers',
    tag: 'WIDE LEG',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-8',
    slug: 'tailored-tuxedo-evening-trousers',
    title: 'Tailored Tuxedo Evening Trousers',
    priceNum: 92000,
    category: 'Trousers',
    tag: 'TUXEDO',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-9',
    slug: 'cashmere-wool-jogging-trousers',
    title: 'Cashmere-Wool Jogging Trousers',
    priceNum: 85000,
    category: 'Trousers',
    tag: 'CASUAL LUXURY',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-10',
    slug: 'brushed-cotton-twill-chinos',
    title: 'Brushed Cotton Twill Chinos',
    priceNum: 58000,
    category: 'Trousers',
    tag: 'CHINOS',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-11',
    slug: 'silk-blend-tailored-trousers',
    title: 'Silk-Blend Tailored Trousers',
    priceNum: 89000,
    category: 'Trousers',
    tag: 'SILK BLEND',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-12',
    slug: 'houndstooth-virgin-wool-trousers',
    title: 'Houndstooth Virgin Wool Trousers',
    priceNum: 84000,
    category: 'Trousers',
    tag: 'HOUNDSTOOTH',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-13',
    slug: 'pleated-linen-cotton-trousers',
    title: 'Pleated Linen-Cotton Trousers',
    priceNum: 65000,
    category: 'Trousers',
    tag: 'LINEN COTTON',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-14',
    slug: 'chalk-stripe-flannel-trousers',
    title: 'Chalk-Stripe Flannel Trousers',
    priceNum: 87000,
    category: 'Trousers',
    tag: 'CHALK STRIPE',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-15',
    slug: 'selvedge-denim-sartorial-trousers',
    title: 'Selvedge Denim Sartorial Trousers',
    priceNum: 69000,
    category: 'Trousers',
    tag: 'SELVEDGE',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-16',
    slug: 'crepe-de-chine-evening-trousers',
    title: 'Crêpe de Chine Evening Trousers',
    priceNum: 95000,
    category: 'Trousers',
    tag: 'EVENINGWEAR',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-17',
    slug: 'double-pleat-cashmere-blend-pant',
    title: 'Double-Pleat Cashmere Blend Pant',
    priceNum: 98000,
    category: 'Trousers',
    tag: 'DOUBLE PLEAT',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-18',
    slug: 'stretch-wool-travel-trousers',
    title: 'Stretch Wool Travel Trousers',
    priceNum: 74000,
    category: 'Trousers',
    tag: 'TRAVEL WEAR',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-19',
    slug: 'unstructured-linen-drawstring-pant',
    title: 'Unstructured Linen Drawstring Pant',
    priceNum: 59000,
    category: 'Trousers',
    tag: 'DRAWSTRING',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-20',
    slug: 'glen-plaid-wool-tailored-trousers',
    title: 'Glen Plaid Wool Tailored Trousers',
    priceNum: 86000,
    category: 'Trousers',
    tag: 'GLEN PLAID',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-21',
    slug: 'heavyweight-cotton-cavalry-twill-trousers',
    title: 'Heavyweight Cotton Cavalry Twill Trousers',
    priceNum: 68000,
    category: 'Trousers',
    tag: 'CAVALRY TWILL',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'tr-22',
    slug: 'side-adjuster-wool-trousers',
    title: 'Side-Adjuster Wool Trousers',
    priceNum: 83000,
    category: 'Trousers',
    tag: 'SIDE ADJUSTERS',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'tr-23',
    slug: 'garment-dyed-flax-chino',
    title: 'Garment-Dyed Flax Chino',
    priceNum: 56000,
    category: 'Trousers',
    tag: 'FLAX CHINO',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/suggest-pants-1.jpg',
  }),
  createCuratedGarment({
    id: 'tr-24',
    slug: 'sartorial-bermuda-shorts-in-wool',
    title: 'Sartorial Bermuda Shorts in Wool',
    priceNum: 54000,
    category: 'Trousers',
    tag: 'BERMUDA',
    defaultImg: '/images/suggest-pants-2.jpg',
    hoverImg: '/images/suggest-pants-3.jpg',
  }),
  createCuratedGarment({
    id: 'tr-25',
    slug: 'wide-crease-hopsack-trousers',
    title: 'Wide-Crease Hopsack Trousers',
    priceNum: 77000,
    category: 'Trousers',
    tag: 'HOPSACK',
    defaultImg: '/images/suggest-pants-4.jpg',
    hoverImg: '/images/cady-trousers-model.jpg',
  }),
  createCuratedGarment({
    id: 'tr-26',
    slug: 'cashmere-tailored-loungewear-pant',
    title: 'Cashmere Tailored Loungewear Pant',
    priceNum: 94000,
    category: 'Trousers',
    tag: 'LOUNGEWEAR',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'tr-27',
    slug: 'herringbone-virgin-wool-pant',
    title: 'Herringbone Virgin Wool Pant',
    priceNum: 81000,
    category: 'Trousers',
    tag: 'HERRINGBONE',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'tr-28',
    slug: 'micro-check-pleated-trousers',
    title: 'Micro-Check Pleated Trousers',
    priceNum: 82000,
    category: 'Trousers',
    tag: 'MICRO CHECK',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tr-29',
    slug: 'tailored-cotton-sateen-pant',
    title: 'Tailored Cotton Sateen Pant',
    priceNum: 63000,
    category: 'Trousers',
    tag: 'SATEEN',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'tr-30',
    slug: 'flannel-jogger-with-silk-piping',
    title: 'Flannel Jogger with Silk Piping',
    priceNum: 88000,
    category: 'Trousers',
    tag: 'SILK PIPING',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'tr-31',
    slug: 'sculpted-cady-evening-trouser',
    title: 'Sculpted Cady Evening Trouser',
    priceNum: 96000,
    category: 'Trousers',
    tag: 'SCULPTED CADY',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 4. OVERCOATS & OUTERWEAR (31 Pieces)
// -----------------------------------------------------------------------------
const OVERCOATS_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'oc-1',
    slug: 'double-breasted-wool-cashmere-greatcoat',
    title: 'Double-Breasted Wool-Cashmere Greatcoat',
    priceNum: 285000,
    category: 'Overcoats',
    tag: 'GREATCOAT',
    badge: 'FLAGSHIP',
    defaultImg: '/images/mastery-2-model.jpg',
    hoverImg: '/images/mastery-2-product.jpg',
  }),
  createCuratedGarment({
    id: 'oc-2',
    slug: 'stand-collar-virgin-wool-car-coat',
    title: 'Stand-Collar Virgin Wool Car Coat',
    priceNum: 245000,
    category: 'Overcoats',
    tag: 'CAR COAT',
    defaultImg: '/images/style-2-model.jpg',
    hoverImg: '/images/style-2-product.jpg',
  }),
  createCuratedGarment({
    id: 'oc-3',
    slug: 'belted-cashmere-trench-coat',
    title: 'Belted Cashmere Trench Coat',
    priceNum: 320000,
    category: 'Overcoats',
    tag: 'TRENCH',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-4',
    slug: 'suede-leather-zip-biker-jacket',
    title: 'Suede Leather Zip Biker Jacket',
    priceNum: 265000,
    category: 'Overcoats',
    tag: 'SUEDE LEATHER',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-5',
    slug: 'raglan-sleeve-balmacaan-coat',
    title: 'Raglan-Sleeve Balmacaan Coat',
    priceNum: 275000,
    category: 'Overcoats',
    tag: 'BALMACAAN',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-6',
    slug: 'shearling-trimmed-virgin-wool-peacoat',
    title: 'Shearling-Trimmed Virgin Wool Peacoat',
    priceNum: 310000,
    category: 'Overcoats',
    tag: 'PEACOAT',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-7',
    slug: 'cashmere-double-face-car-coat',
    title: 'Cashmere Double-Face Car Coat',
    priceNum: 340000,
    category: 'Overcoats',
    tag: 'DOUBLE-FACE',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-8',
    slug: 'unlined-normandy-linen-duster',
    title: 'Unlined Normandy Linen Duster',
    priceNum: 195000,
    category: 'Overcoats',
    tag: 'DUSTER',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-9',
    slug: 'tuscan-nappa-leather-field-jacket',
    title: 'Tuscan Nappa Leather Field Jacket',
    priceNum: 295000,
    category: 'Overcoats',
    tag: 'FIELD JACKET',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-10',
    slug: 'architectural-cocoon-wool-overcoat',
    title: 'Architectural Cocoon Wool Overcoat',
    priceNum: 280000,
    category: 'Overcoats',
    tag: 'COCOON COAT',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-11',
    slug: 'herringbone-tweed-overcoat',
    title: 'Herringbone Tweed Overcoat',
    priceNum: 260000,
    category: 'Overcoats',
    tag: 'TWEED',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-12',
    slug: 'quilted-silk-down-parka',
    title: 'Quilted Silk-Down Parka',
    priceNum: 235000,
    category: 'Overcoats',
    tag: 'DOWN PARKA',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-13',
    slug: 'cashmere-blend-chesterfield-coat',
    title: 'Cashmere-Blend Chesterfield Coat',
    priceNum: 290000,
    category: 'Overcoats',
    tag: 'CHESTERFIELD',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-14',
    slug: 'sartorial-cashmere-cape-coat',
    title: 'Sartorial Cashmere Cape Coat',
    priceNum: 350000,
    category: 'Overcoats',
    tag: 'CAPE COAT',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-15',
    slug: 'water-repellent-gabardine-trench',
    title: 'Water-Repellent Gabardine Trench',
    priceNum: 220000,
    category: 'Overcoats',
    tag: 'GABARDINE',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-16',
    slug: 'double-breasted-camel-hair-coat',
    title: 'Double-Breasted Camel Hair Coat',
    priceNum: 330000,
    category: 'Overcoats',
    tag: 'CAMEL HAIR',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-17',
    slug: 'sartorial-suede-safari-jacket',
    title: 'Sartorial Suede Safari Jacket',
    priceNum: 255000,
    category: 'Overcoats',
    tag: 'SUEDE SAFARI',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-18',
    slug: 'cashmere-wrap-overcoat-with-belt',
    title: 'Cashmere Wrap Overcoat with Belt',
    priceNum: 345000,
    category: 'Overcoats',
    tag: 'WRAP COAT',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'oc-19',
    slug: 'virgin-wool-bomber-with-fur-collar',
    title: 'Virgin Wool Bomber with Fur Collar',
    priceNum: 240000,
    category: 'Overcoats',
    tag: 'WOOL BOMBER',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'oc-20',
    slug: 'minimalist-stand-collar-raincoat',
    title: 'Minimalist Stand-Collar Raincoat',
    priceNum: 185000,
    category: 'Overcoats',
    tag: 'RAINCOAT',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'oc-21',
    slug: 'double-faced-alpaca-overcoat',
    title: 'Double-Faced Alpaca Overcoat',
    priceNum: 295000,
    category: 'Overcoats',
    tag: 'ALPACA COAT',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'oc-22',
    slug: 'tailored-cashmere-peacoat',
    title: 'Tailored Cashmere Peacoat',
    priceNum: 280000,
    category: 'Overcoats',
    tag: 'CASHMERE PEACOAT',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'oc-23',
    slug: 'sartorial-quilted-car-coat',
    title: 'Sartorial Quilted Car Coat',
    priceNum: 225000,
    category: 'Overcoats',
    tag: 'QUILTED COAT',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'oc-24',
    slug: 'wool-silk-evening-overcoat',
    title: 'Wool-Silk Evening Overcoat',
    priceNum: 315000,
    category: 'Overcoats',
    tag: 'EVENING OVERCOAT',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'oc-25',
    slug: 'unstructured-cashmere-duster',
    title: 'Unstructured Cashmere Duster',
    priceNum: 270000,
    category: 'Overcoats',
    tag: 'CASHMERE DUSTER',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'oc-26',
    slug: 'raw-wool-raglan-coat-in-taupe',
    title: 'Raw Wool Raglan Coat in Taupe',
    priceNum: 265000,
    category: 'Overcoats',
    tag: 'RAGLAN TAUPE',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'oc-27',
    slug: 'calfskin-trimmed-shearling-coat',
    title: 'Calfskin-Trimmed Shearling Coat',
    priceNum: 380000,
    category: 'Overcoats',
    tag: 'SHEARLING',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'oc-28',
    slug: 'storm-system-waterproof-overcoat',
    title: 'Storm-System Waterproof Overcoat',
    priceNum: 235000,
    category: 'Overcoats',
    tag: 'WATERPROOF',
    defaultImg: '/images/style-space-5-hover.jpg',
    hoverImg: '/images/style-space-5.jpg',
  }),
  createCuratedGarment({
    id: 'oc-29',
    slug: 'pure-vicuna-blend-atelier-coat',
    title: 'Pure Vicuña Blend Atelier Coat',
    priceNum: 450000,
    category: 'Overcoats',
    tag: 'VICUNA BLEND',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'oc-30',
    slug: 'double-breasted-navy-wool-greatcoat',
    title: 'Double-Breasted Navy Wool Greatcoat',
    priceNum: 290000,
    category: 'Overcoats',
    tag: 'NAVY GREATCOAT',
    defaultImg: '/images/mastery-men-2-hover.jpg',
    hoverImg: '/images/mastery-men-2.jpg',
  }),
  createCuratedGarment({
    id: 'oc-31',
    slug: 'sculpted-monochrome-car-coat',
    title: 'Sculpted Monochrome Car Coat',
    priceNum: 275000,
    category: 'Overcoats',
    tag: 'MONOCHROME',
    defaultImg: '/images/mastery-men-3-hover.jpg',
    hoverImg: '/images/mastery-men-3.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 5. TAILORING & SUITING (31 Pieces)
// -----------------------------------------------------------------------------
const TAILORING_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'tl-1',
    slug: 'tailored-virgin-wool-suit',
    title: 'Tailored Virgin Wool Suit',
    priceNum: 295000,
    category: 'Tailoring',
    tag: 'SUIT',
    badge: 'SIGNATURE',
    defaultImg: '/images/mastery-1-model.jpg',
    hoverImg: '/images/mastery-1-product.jpg',
  }),
  createCuratedGarment({
    id: 'tl-2',
    slug: 'double-breasted-obsidian-wool-suiting',
    title: 'Double-Breasted Obsidian Wool Suiting',
    priceNum: 345000,
    category: 'Tailoring',
    tag: 'DOUBLE BREASTED',
    defaultImg: '/images/mastery-5-model.jpg',
    hoverImg: '/images/mastery-5-product.jpg',
  }),
  createCuratedGarment({
    id: 'tl-3',
    slug: 'deconstructed-silk-wool-blazer',
    title: 'Deconstructed Silk-Wool Blazer',
    priceNum: 215000,
    category: 'Tailoring',
    tag: 'BLAZER',
    defaultImg: '/images/style-3-model.jpg',
    hoverImg: '/images/style-3-product.jpg',
  }),
  createCuratedGarment({
    id: 'tl-4',
    slug: 'full-canvas-peak-lapel-dinner-jacket',
    title: 'Full-Canvas Peak Lapel Dinner Jacket',
    priceNum: 260000,
    category: 'Tailoring',
    tag: 'DINNER JACKET',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-5',
    slug: 'three-piece-glen-check-wool-suit',
    title: 'Three-Piece Glen Check Wool Suit',
    priceNum: 365000,
    category: 'Tailoring',
    tag: 'THREE PIECE',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-6',
    slug: 'unstructured-hopsack-sport-coat',
    title: 'Unstructured Hopsack Sport Coat',
    priceNum: 185000,
    category: 'Tailoring',
    tag: 'SPORT COAT',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-7',
    slug: 'velvet-evening-smoking-jacket',
    title: 'Velvet Evening Smoking Jacket',
    priceNum: 245000,
    category: 'Tailoring',
    tag: 'VELVET',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-8',
    slug: 'super-150s-navy-twill-business-suit',
    title: 'Super 150s Navy Twill Business Suit',
    priceNum: 310000,
    category: 'Tailoring',
    tag: 'SUPER 150S',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-9',
    slug: 'sculpted-wool-cady-evening-suit',
    title: 'Sculpted Wool Cady Evening Suit',
    priceNum: 355000,
    category: 'Tailoring',
    tag: 'EVENING SUIT',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-10',
    slug: 'linen-silk-summer-tailored-blazer',
    title: 'Linen-Silk Summer Tailored Blazer',
    priceNum: 195000,
    category: 'Tailoring',
    tag: 'SUMMER BLAZER',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-11',
    slug: 'pinstripe-double-breasted-power-suit',
    title: 'Pinstripe Double-Breasted Power Suit',
    priceNum: 335000,
    category: 'Tailoring',
    tag: 'PINSTRIPE',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-12',
    slug: 'houndstooth-cashmere-blazer',
    title: 'Houndstooth Cashmere Blazer',
    priceNum: 275000,
    category: 'Tailoring',
    tag: 'CASHMERE BLAZER',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-13',
    slug: 'tailored-flannel-blazer-with-horn-buttons',
    title: 'Tailored Flannel Blazer with Horn Buttons',
    priceNum: 205000,
    category: 'Tailoring',
    tag: 'FLANNEL BLAZER',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-14',
    slug: 'double-breasted-chalk-stripe-suit',
    title: 'Double-Breasted Chalk-Stripe Suit',
    priceNum: 340000,
    category: 'Tailoring',
    tag: 'CHALK STRIPE',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-15',
    slug: 'shawl-collar-black-tie-tuxedo',
    title: 'Shawl-Collar Black Tie Tuxedo',
    priceNum: 380000,
    category: 'Tailoring',
    tag: 'BLACK TIE',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-16',
    slug: 'unlined-solaro-wool-suit',
    title: 'Unlined Solaro Wool Suit',
    priceNum: 285000,
    category: 'Tailoring',
    tag: 'SOLARO',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-17',
    slug: 'mohair-wool-evening-blazer',
    title: 'Mohair-Wool Evening Blazer',
    priceNum: 230000,
    category: 'Tailoring',
    tag: 'MOHAIR',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-18',
    slug: 'pure-silk-satin-evening-tuxedo',
    title: 'Pure Silk Satin Evening Tuxedo',
    priceNum: 420000,
    category: 'Tailoring',
    tag: 'PURE SILK',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-19',
    slug: 'casual-tailored-cotton-suit',
    title: 'Casual Tailored Cotton Suit',
    priceNum: 220000,
    category: 'Tailoring',
    tag: 'COTTON SUIT',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'tl-20',
    slug: 'windowpane-virgin-wool-suit',
    title: 'Windowpane Virgin Wool Suit',
    priceNum: 315000,
    category: 'Tailoring',
    tag: 'WINDOWPANE',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'tl-21',
    slug: 'sartorial-safari-jacket-suit',
    title: 'Sartorial Safari Jacket Suit',
    priceNum: 260000,
    category: 'Tailoring',
    tag: 'SAFARI SUIT',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'tl-22',
    slug: 'birdseye-wool-tailored-blazer',
    title: 'Birdseye Wool Tailored Blazer',
    priceNum: 198000,
    category: 'Tailoring',
    tag: 'BIRDSEYE',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'tl-23',
    slug: 'double-breasted-camel-hair-blazer',
    title: 'Double-Breasted Camel Hair Blazer',
    priceNum: 295000,
    category: 'Tailoring',
    tag: 'CAMEL HAIR',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'tl-24',
    slug: 'deconstructed-irish-linen-suit',
    title: 'Deconstructed Irish Linen Suit',
    priceNum: 240000,
    category: 'Tailoring',
    tag: 'IRISH LINEN',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'tl-25',
    slug: 'charcoal-flannel-three-piece-suit',
    title: 'Charcoal Flannel Three-Piece Suit',
    priceNum: 375000,
    category: 'Tailoring',
    tag: 'FLANNEL SUIT',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'tl-26',
    slug: 'sartorial-cady-dinner-suit',
    title: 'Sartorial Cady Dinner Suit',
    priceNum: 360000,
    category: 'Tailoring',
    tag: 'CADY DINNER',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'tl-27',
    slug: 'hopsack-navy-double-breasted-blazer',
    title: 'Hopsack Navy Double-Breasted Blazer',
    priceNum: 210000,
    category: 'Tailoring',
    tag: 'NAVY BLAZER',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'tl-28',
    slug: 'tailored-flannel-vest-and-trouser-duo',
    title: 'Tailored Flannel Vest and Trouser Duo',
    priceNum: 165000,
    category: 'Tailoring',
    tag: 'VEST DUO',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'tl-29',
    slug: 'evening-jacquard-tailored-smoking-jacket',
    title: 'Evening Jacquard Tailored Smoking Jacket',
    priceNum: 325000,
    category: 'Tailoring',
    tag: 'JACQUARD',
    defaultImg: '/images/style-space-5-hover.jpg',
    hoverImg: '/images/style-space-5.jpg',
  }),
  createCuratedGarment({
    id: 'tl-30',
    slug: 'vicuna-blend-bespoke-cut-suit',
    title: 'Vicuña Blend Bespoke-Cut Suit',
    priceNum: 485000,
    category: 'Tailoring',
    tag: 'BESPOKE CUT',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'tl-31',
    slug: 'architectural-monochrome-suit',
    title: 'Architectural Monochrome Suit',
    priceNum: 320000,
    category: 'Tailoring',
    tag: 'MONOCHROME',
    defaultImg: '/images/mastery-men-2-hover.jpg',
    hoverImg: '/images/mastery-men-2.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 6. FOOTWEAR COLLECTION (31 Pieces)
// -----------------------------------------------------------------------------
const FOOTWEAR_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'fw-1',
    slug: 'artisanal-burnished-oxford-shoe',
    title: 'Artisanal Burnished Oxford Shoe',
    priceNum: 115000,
    category: 'Footwear',
    tag: 'OXFORD',
    badge: 'HANDCRAFTED',
    defaultImg: '/images/style-1-model.jpg',
    hoverImg: '/images/style-1-product.jpg',
  }),
  createCuratedGarment({
    id: 'fw-2',
    slug: 'hand-stitched-suede-penny-loafer',
    title: 'Hand-Stitched Suede Penny Loafer',
    priceNum: 98000,
    category: 'Footwear',
    tag: 'LOAFER',
    defaultImg: '/images/news-2-model.jpg',
    hoverImg: '/images/news-2-product.jpg',
  }),
  createCuratedGarment({
    id: 'fw-3',
    slug: 'nappa-leather-chelsea-flat',
    title: 'Nappa Leather Chelsea Flat',
    priceNum: 85000,
    category: 'Footwear',
    tag: 'CHELSEA',
    defaultImg: '/images/nappa-flat.jpg',
    hoverImg: '/images/style-1-product.jpg',
  }),
  createCuratedGarment({
    id: 'fw-4',
    slug: 'tuscan-calfskin-ankle-boot',
    title: 'Tuscan Calfskin Ankle Boot',
    priceNum: 135000,
    category: 'Footwear',
    tag: 'ANKLE BOOT',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-5',
    slug: 'goodyear-welted-derby-shoe',
    title: 'Goodyear-Welted Derby Shoe',
    priceNum: 105000,
    category: 'Footwear',
    tag: 'DERBY',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-6',
    slug: 'venetian-leather-evening-slipper',
    title: 'Venetian Leather Evening Slipper',
    priceNum: 92000,
    category: 'Footwear',
    tag: 'SLIPPER',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-7',
    slug: 'monks-strap-burnished-leather-shoe',
    title: 'Monks Strap Burnished Leather Shoe',
    priceNum: 122000,
    category: 'Footwear',
    tag: 'MONK STRAP',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-8',
    slug: 'suede-chelsea-boot-in-taupe',
    title: 'Suede Chelsea Boot in Taupe',
    priceNum: 128000,
    category: 'Footwear',
    tag: 'SUEDE CHELSEA',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-9',
    slug: 'patent-leather-tuxedo-court-shoe',
    title: 'Patent Leather Tuxedo Court Shoe',
    priceNum: 118000,
    category: 'Footwear',
    tag: 'PATENT LEATHER',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-10',
    slug: 'deconstructed-suede-driving-shoe',
    title: 'Deconstructed Suede Driving Shoe',
    priceNum: 88000,
    category: 'Footwear',
    tag: 'DRIVING SHOE',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-11',
    slug: 'grained-calfskin-chukka-boot',
    title: 'Grained Calfskin Chukka Boot',
    priceNum: 132000,
    category: 'Footwear',
    tag: 'CHUKKA',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-12',
    slug: 'minimalist-leather-court-sneaker',
    title: 'Minimalist Leather Court Sneaker',
    priceNum: 78000,
    category: 'Footwear',
    tag: 'COURT SNEAKER',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-13',
    slug: 'norwegian-welted-leather-boot',
    title: 'Norwegian-Welted Leather Boot',
    priceNum: 148000,
    category: 'Footwear',
    tag: 'NORWEGIAN WELT',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-14',
    slug: 'horsebit-burnished-leather-loafer',
    title: 'Horsebit Burnished Leather Loafer',
    priceNum: 112000,
    category: 'Footwear',
    tag: 'HORSEBIT',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-15',
    slug: 'braided-calfskin-summer-loafer',
    title: 'Braided Calfskin Summer Loafer',
    priceNum: 104000,
    category: 'Footwear',
    tag: 'BRAIDED CALFSKIN',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-16',
    slug: 'grained-leather-wingtip-brogue',
    title: 'Grained Leather Wingtip Brogue',
    priceNum: 124000,
    category: 'Footwear',
    tag: 'WINGTIP',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-17',
    slug: 'belgian-suede-tassel-loafer',
    title: 'Belgian Suede Tassel Loafer',
    priceNum: 96000,
    category: 'Footwear',
    tag: 'TASSEL LOAFER',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-18',
    slug: 'cordovan-leather-plain-toe-derby',
    title: 'Cordovan Leather Plain-Toe Derby',
    priceNum: 165000,
    category: 'Footwear',
    tag: 'CORDOVAN',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-19',
    slug: 'burnished-calfskin-lace-up-boot',
    title: 'Burnished Calfskin Lace-Up Boot',
    priceNum: 138000,
    category: 'Footwear',
    tag: 'LACE-UP BOOT',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'fw-20',
    slug: 'unlined-cashmere-suede-mule',
    title: 'Unlined Cashmere Suede Mule',
    priceNum: 82000,
    category: 'Footwear',
    tag: 'MULE',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'fw-21',
    slug: 'double-monk-strap-dress-shoe',
    title: 'Double Monk-Strap Dress Shoe',
    priceNum: 126000,
    category: 'Footwear',
    tag: 'DOUBLE MONK',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/style-1-model.jpg',
  }),
  createCuratedGarment({
    id: 'fw-22',
    slug: 'hand-painted-patina-oxford',
    title: 'Hand-Painted Patina Oxford',
    priceNum: 142000,
    category: 'Footwear',
    tag: 'PATINA',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'fw-23',
    slug: 'suede-espadrille-with-leather-sole',
    title: 'Suede Espadrille with Leather Sole',
    priceNum: 65000,
    category: 'Footwear',
    tag: 'ESPADRILLE',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'fw-24',
    slug: 'combat-boot-in-box-calfskin',
    title: 'Combat Boot in Box Calfskin',
    priceNum: 145000,
    category: 'Footwear',
    tag: 'BOX CALFSKIN',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'fw-25',
    slug: 'grained-leather-boat-shoe',
    title: 'Grained Leather Boat Shoe',
    priceNum: 79000,
    category: 'Footwear',
    tag: 'BOAT SHOE',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'fw-26',
    slug: 'velvet-slip-on-with-gold-crest',
    title: 'Velvet Slip-On with Gold Crest',
    priceNum: 95000,
    category: 'Footwear',
    tag: 'VELVET SLIP-ON',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'fw-27',
    slug: 'hand-stitched-apron-derby',
    title: 'Hand-Stitched Apron Derby',
    priceNum: 116000,
    category: 'Footwear',
    tag: 'APRON DERBY',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'fw-28',
    slug: 'side-zip-cuban-heel-boot',
    title: 'Side-Zip Cuban Heel Boot',
    priceNum: 139000,
    category: 'Footwear',
    tag: 'CUBAN HEEL',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'fw-29',
    slug: 'sartorial-running-sneaker-in-suede',
    title: 'Sartorial Running Sneaker in Suede',
    priceNum: 86000,
    category: 'Footwear',
    tag: 'SNEAKER',
    defaultImg: '/images/style-space-5-hover.jpg',
    hoverImg: '/images/style-space-5.jpg',
  }),
  createCuratedGarment({
    id: 'fw-30',
    slug: 'wholecut-seamless-leather-oxford',
    title: 'Wholecut Seamless Leather Oxford',
    priceNum: 155000,
    category: 'Footwear',
    tag: 'WHOLECUT',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
  createCuratedGarment({
    id: 'fw-31',
    slug: 'handcrafted-tasseled-dress-loafer',
    title: 'Handcrafted Tasseled Dress Loafer',
    priceNum: 108000,
    category: 'Footwear',
    tag: 'DRESS LOAFER',
    defaultImg: '/images/mastery-men-2-hover.jpg',
    hoverImg: '/images/mastery-men-2.jpg',
  }),
];

// -----------------------------------------------------------------------------
// 7. ACCESSORIES COLLECTION (31 Pieces)
// -----------------------------------------------------------------------------
const ACCESSORIES_ITEMS: ProductCardData[] = [
  createCuratedGarment({
    id: 'ac-1',
    slug: 'fringed-cashmere-stole',
    title: 'Fringed Cashmere Stole',
    priceNum: 65000,
    category: 'Accessories',
    tag: 'CASHMERE',
    badge: 'ICONIC',
    defaultImg: '/images/style-4-model.jpg',
    hoverImg: '/images/style-4-product.jpg',
  }),
  createCuratedGarment({
    id: 'ac-2',
    slug: 'automatic-chronograph-timepiece',
    title: 'Automatic Chronograph Timepiece',
    priceNum: 485000,
    category: 'Accessories',
    tag: 'HOROLOGY',
    defaultImg: '/images/news-5-model.jpg',
    hoverImg: '/images/news-5-product.jpg',
  }),
  createCuratedGarment({
    id: 'ac-3',
    slug: 'tuscan-grain-leather-weekender',
    title: 'Tuscan Grain Leather Weekender',
    priceNum: 175000,
    category: 'Accessories',
    tag: 'LEATHER GOODS',
    defaultImg: '/images/style-5-model.jpg',
    hoverImg: '/images/style-5-product.jpg',
  }),
  createCuratedGarment({
    id: 'ac-4',
    slug: 'lambskin-crossbody-mini-bag',
    title: 'Lambskin Crossbody Mini Bag',
    priceNum: 95000,
    category: 'Accessories',
    tag: 'LAMBSKIN',
    defaultImg: '/images/news-4-model.jpg',
    hoverImg: '/images/news-4-product.jpg',
  }),
  createCuratedGarment({
    id: 'ac-5',
    slug: 'polarized-titanium-sunglasses',
    title: 'Polarized Titanium Sunglasses',
    priceNum: 42000,
    category: 'Accessories',
    tag: 'EYEWEAR',
    defaultImg: '/images/mastery-men-1.jpg',
    hoverImg: '/images/mastery-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-6',
    slug: 'cashmere-blend-ribbed-beanie',
    title: 'Cashmere Blend Ribbed Beanie',
    priceNum: 35000,
    category: 'Accessories',
    tag: 'BEANIE',
    defaultImg: '/images/mastery-men-2.jpg',
    hoverImg: '/images/mastery-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-7',
    slug: 'intrecciato-leather-dress-belt',
    title: 'Intrecciato Leather Dress Belt',
    priceNum: 38000,
    category: 'Accessories',
    tag: 'BELT',
    defaultImg: '/images/mastery-men-3.jpg',
    hoverImg: '/images/mastery-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-8',
    slug: 'mulberry-silk-hand-rolled-pocket-square',
    title: 'Mulberry Silk Hand-Rolled Pocket Square',
    priceNum: 18000,
    category: 'Accessories',
    tag: 'POCKET SQUARE',
    defaultImg: '/images/mastery-men-4.jpg',
    hoverImg: '/images/mastery-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-9',
    slug: 'solid-brass-cufflinks-with-onyx',
    title: 'Solid Brass Cufflinks with Onyx',
    priceNum: 28000,
    category: 'Accessories',
    tag: 'CUFFLINKS',
    defaultImg: '/images/mastery-men-5.jpg',
    hoverImg: '/images/mastery-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-10',
    slug: 'grained-calfskin-document-portfolio',
    title: 'Grained Calfskin Document Portfolio',
    priceNum: 110000,
    category: 'Accessories',
    tag: 'PORTFOLIO',
    defaultImg: '/images/style-space-1.jpg',
    hoverImg: '/images/style-space-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-11',
    slug: 'reversible-cashmere-silk-scarf',
    title: 'Reversible Cashmere-Silk Scarf',
    priceNum: 58000,
    category: 'Accessories',
    tag: 'SILK SCARF',
    defaultImg: '/images/style-space-2.jpg',
    hoverImg: '/images/style-space-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-12',
    slug: 'artisanal-leather-passport-holder',
    title: 'Artisanal Leather Passport Holder',
    priceNum: 24000,
    category: 'Accessories',
    tag: 'PASSPORT HOLDER',
    defaultImg: '/images/style-space-3.jpg',
    hoverImg: '/images/style-space-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-13',
    slug: 'titanium-aviator-sunglasses',
    title: 'Titanium Aviator Sunglasses',
    priceNum: 46000,
    category: 'Accessories',
    tag: 'AVIATOR',
    defaultImg: '/images/style-space-4.jpg',
    hoverImg: '/images/style-space-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-14',
    slug: 'hand-woven-panama-straw-hat',
    title: 'Hand-Woven Panama Straw Hat',
    priceNum: 39000,
    category: 'Accessories',
    tag: 'PANAMA HAT',
    defaultImg: '/images/style-space-5.jpg',
    hoverImg: '/images/style-space-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-15',
    slug: 'pure-cashmere-travel-blanket-set',
    title: 'Pure Cashmere Travel Blanket Set',
    priceNum: 125000,
    category: 'Accessories',
    tag: 'TRAVEL BLANKET',
    defaultImg: '/images/news-men-1.jpg',
    hoverImg: '/images/news-men-1-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-16',
    slug: 'grained-leather-cardholder',
    title: 'Grained Leather Cardholder',
    priceNum: 22000,
    category: 'Accessories',
    tag: 'CARDHOLDER',
    defaultImg: '/images/news-men-2.jpg',
    hoverImg: '/images/news-men-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-17',
    slug: 'cashmere-lined-deerskin-gloves',
    title: 'Cashmere-Lined Deerskin Gloves',
    priceNum: 44000,
    category: 'Accessories',
    tag: 'GLOVES',
    defaultImg: '/images/news-men-3.jpg',
    hoverImg: '/images/news-men-3-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-18',
    slug: 'handcrafted-horn-comb-in-leather-case',
    title: 'Handcrafted Horn Comb in Leather Case',
    priceNum: 16000,
    category: 'Accessories',
    tag: 'GROOMING',
    defaultImg: '/images/news-men-4.jpg',
    hoverImg: '/images/news-men-4-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-19',
    slug: 'sartorial-silk-grenadine-tie',
    title: 'Sartorial Silk Grenadine Tie',
    priceNum: 26000,
    category: 'Accessories',
    tag: 'GRENADINE TIE',
    defaultImg: '/images/news-men-5.jpg',
    hoverImg: '/images/news-men-5-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-20',
    slug: 'tuscan-leather-watch-roll',
    title: 'Tuscan Leather Watch Roll',
    priceNum: 48000,
    category: 'Accessories',
    tag: 'WATCH ROLL',
    defaultImg: '/images/autumn-product-1.jpg',
    hoverImg: '/images/autumn-product-2.jpg',
  }),
  createCuratedGarment({
    id: 'ac-21',
    slug: 'cashmere-ribbed-knit-scarf',
    title: 'Cashmere Ribbed Knit Scarf',
    priceNum: 52000,
    category: 'Accessories',
    tag: 'RIB SCARF',
    defaultImg: '/images/autumn-product-3.jpg',
    hoverImg: '/images/autumn-product-4.jpg',
  }),
  createCuratedGarment({
    id: 'ac-22',
    slug: 'hand-burnished-leather-key-clochette',
    title: 'Hand-Burnished Leather Key Clochette',
    priceNum: 19000,
    category: 'Accessories',
    tag: 'CLOCHETTE',
    defaultImg: '/images/autumn-product-5.jpg',
    hoverImg: '/images/style-4-model.jpg',
  }),
  createCuratedGarment({
    id: 'ac-23',
    slug: 'tortoiseshell-acetate-reading-glasses',
    title: 'Tortoiseshell Acetate Reading Glasses',
    priceNum: 34000,
    category: 'Accessories',
    tag: 'OPTICAL',
    defaultImg: '/images/thread-mastery-1.jpg',
    hoverImg: '/images/thread-mastery-2.jpg',
  }),
  createCuratedGarment({
    id: 'ac-24',
    slug: 'calfskin-leather-wash-bag',
    title: 'Calfskin Leather Wash Bag',
    priceNum: 62000,
    category: 'Accessories',
    tag: 'WASH BAG',
    defaultImg: '/images/thread-mastery-3.jpg',
    hoverImg: '/images/thread-mastery-4.jpg',
  }),
  createCuratedGarment({
    id: 'ac-25',
    slug: 'pure-silk-satin-evening-bow-tie',
    title: 'Pure Silk Satin Evening Bow Tie',
    priceNum: 21000,
    category: 'Accessories',
    tag: 'BOW TIE',
    defaultImg: '/images/thread-mastery-5.jpg',
    hoverImg: '/images/thread-mastery-2-hover.jpg',
  }),
  createCuratedGarment({
    id: 'ac-26',
    slug: 'fine-gauge-merino-wool-socks-trio',
    title: 'Fine-Gauge Merino Wool Socks Trio',
    priceNum: 15000,
    category: 'Accessories',
    tag: 'HOSIERY',
    defaultImg: '/images/style-space-1-hover.jpg',
    hoverImg: '/images/style-space-1.jpg',
  }),
  createCuratedGarment({
    id: 'ac-27',
    slug: 'monogrammed-leather-luggage-tag',
    title: 'Monogrammed Leather Luggage Tag',
    priceNum: 14000,
    category: 'Accessories',
    tag: 'LUGGAGE TAG',
    defaultImg: '/images/style-space-2-hover.jpg',
    hoverImg: '/images/style-space-2.jpg',
  }),
  createCuratedGarment({
    id: 'ac-28',
    slug: 'hand-woven-cashmere-cape-stole',
    title: 'Hand-Woven Cashmere Cape Stole',
    priceNum: 78000,
    category: 'Accessories',
    tag: 'CAPE STOLE',
    defaultImg: '/images/style-space-3-hover.jpg',
    hoverImg: '/images/style-space-3.jpg',
  }),
  createCuratedGarment({
    id: 'ac-29',
    slug: 'titanium-geometric-frame-sunglasses',
    title: 'Titanium Geometric Frame Sunglasses',
    priceNum: 44000,
    category: 'Accessories',
    tag: 'GEOMETRIC',
    defaultImg: '/images/style-space-4-hover.jpg',
    hoverImg: '/images/style-space-4.jpg',
  }),
  createCuratedGarment({
    id: 'ac-30',
    slug: 'grained-leather-briefcase-satchel',
    title: 'Grained Leather Briefcase Satchel',
    priceNum: 185000,
    category: 'Accessories',
    tag: 'BRIEFCASE',
    defaultImg: '/images/style-space-5-hover.jpg',
    hoverImg: '/images/style-space-5.jpg',
  }),
  createCuratedGarment({
    id: 'ac-31',
    slug: 'horological-leather-strap-keepsake',
    title: 'Horological Leather Strap Keepsake',
    priceNum: 32000,
    category: 'Accessories',
    tag: 'KEEPSAKE',
    defaultImg: '/images/mastery-men-1-hover.jpg',
    hoverImg: '/images/mastery-men-1.jpg',
  }),
];

export const CURATED_CATEGORY_KEYS = [
  'knitwear',
  'shirts',
  'trousers',
  'overcoats',
  'tailoring',
  'footwear',
  'accessories',
] as const;

/**
 * Returns all unique curated luxury pieces across all 7 primary category datasets (217 garments).
 */
export function getAllCuratedProducts(): ProductCardData[] {
  const seen = new Set<string>();
  const all: ProductCardData[] = [];
  for (const key of CURATED_CATEGORY_KEYS) {
    for (const item of getCuratedCategoryProducts(key)) {
      const slug = item.slug || item.id;
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      all.push(item);
    }
  }
  return all;
}

/**
 * Returns 31 curated luxury pieces for the given category slug, or all 217 unique pieces for 'all'.
 */
export function getCuratedCategoryProducts(categorySlug: string): ProductCardData[] {
  const s = (categorySlug || '').toLowerCase().trim();

  if (s === 'all') {
    return getAllCuratedProducts();
  }
  if (s === 'knitwear' || s === 'maglieria' || s === 'felpe' || s === 'hoodies') {
    return KNITWEAR_ITEMS;
  }
  if (s === 'shirts' || s === 'camicie' || s === 'denim-shirts' || s === 'polo-t-shirts') {
    return SHIRTS_ITEMS;
  }
  if (s === 'trousers' || s === 'pantaloni') {
    return TROUSERS_ITEMS;
  }
  if (s === 'overcoats' || s === 'outerwear' || s === 'capispalla' || s === 'coats' || s === 'denim-sweatshirts') {
    return OVERCOATS_ITEMS;
  }
  if (s === 'tailoring' || s === 'suits' || s === 'abiti' || s === 'clothing') {
    return TAILORING_ITEMS;
  }
  if (s === 'footwear' || s === 'scarpe') {
    return FOOTWEAR_ITEMS;
  }
  if (s === 'accessories' || s === 'accessori' || s === 'borse') {
    return ACCESSORIES_ITEMS;
  }

  // Default fallback to knitwear for any other slug
  return KNITWEAR_ITEMS;
}

/**
 * Combines authoritative live backend products with the curated collection.
 * For 'all', returns every unique live and curated garment across all categories without truncation.
 * For individual categories, ensures the resulting array has at least 31 garments so the editorial grid
 * (4 in 2x2 mosaic + 3 in row 2 + 24 in remaining 3-col rows) is always 100% full.
 */
export function enrichCategoryProducts(categorySlug: string, liveProducts: ProductCardData[] = []): ProductCardData[] {
  const s = (categorySlug || '').toLowerCase().trim();
  const curated = getCuratedCategoryProducts(s);
  const live = Array.isArray(liveProducts) ? liveProducts : [];

  if (s === 'all') {
    const seenIds = new Set<string>();
    const seenSlugs = new Set<string>();
    const combinedAll: ProductCardData[] = [];
    for (const item of [...live, ...curated]) {
      const slug = (item.slug || '').toLowerCase().trim();
      if (seenIds.has(item.id) || (slug && seenSlugs.has(slug))) continue;
      seenIds.add(item.id);
      if (slug) seenSlugs.add(slug);
      combinedAll.push(item);
    }
    return combinedAll;
  }

  if (live.length === 0) {
    return curated;
  }

  const liveIds = new Set(live.map((p) => p.id));
  const liveSlugs = new Set(live.map((p) => p.slug).filter(Boolean));

  const nonConflictingCurated = curated.filter(
    (c) => !liveIds.has(c.id) && (!c.slug || !liveSlugs.has(c.slug)),
  );

  const combined = [...live, ...nonConflictingCurated];

  // If combined has at least 31 items, return slice(0, 31) or combined
  if (combined.length >= 31) {
    // If it has more than 31, round down to 7 + (3 * n) so every remaining row is complete
    const remainingCount = combined.length - 7;
    const balancedRemaining = Math.floor(remainingCount / 3) * 3;
    return combined.slice(0, 7 + balancedRemaining);
  }

  return combined;
}
