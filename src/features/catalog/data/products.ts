import type { ProductCardData } from '../types/product.types';
import { getProductSlug } from '../utils/product.utils';

// Flagship Cady Trousers Reference Product (from Reference Screenshots)
export const testProduct: ProductCardData = {
  id: "prod_mx3cxi51_75c2",
  slug: "test",
  title: "TEST",
  price: "₹ 1,999.00",
  priceNum: 1999,
  comparePaise: 299900,
  comparePrice: "₹ 2,999.00",
  badge: "33% OFF",
  tag: "COTTON",
  defaultImg: "/media/products/test-default-0fc8bb41.webp",
  hoverImg: "/media/products/test-default-normal-1-b565aaaa.webp",
  images: [
    "/media/products/test-default-0fc8bb41.webp",
    "/media/products/test-default-normal-1-b565aaaa.webp",
    "/media/products/test-green-model-2-25a91219.webp",
    "/media/products/test-green-normal-1-c9c37af8.webp",
    "/media/products/test-green-normal-3-62fea3a2.webp",
    "/media/products/test-yellow-model-1-83bd81f6.webp",
    "/media/products/test-yellow-model-2-03469e77.webp",
    "/media/products/test-yellow-normal-1-83e10007.webp",
    "/media/products/test-yellow-normal-2-b18d4b47.webp"
  ],
  modelImages: [
    "/media/products/test-default-0fc8bb41.webp",
    "/media/products/test-green-model-2-25a91219.webp",
    "/media/products/test-yellow-model-1-83bd81f6.webp",
    "/media/products/test-yellow-model-2-03469e77.webp"
  ],
  normalImages: [
    "/media/products/test-default-normal-1-b565aaaa.webp",
    "/media/products/test-green-normal-1-c9c37af8.webp",
    "/media/products/test-green-normal-3-62fea3a2.webp",
    "/media/products/test-yellow-normal-1-83e10007.webp",
    "/media/products/test-yellow-normal-2-b18d4b47.webp"
  ],
  sizes: ["S", "M", "L", "XL"],
  link: "/products/test",
  sku: "DD-TEST",
  category: "Shirts",
  gender: "Men",
  sectionGroup: "mastery",
  colors: [
    {
      name: "GREEN",
      hex: "#2E5A44",
      img: "/media/products/test-default-0fc8bb41.webp",
      hoverImg: "/media/products/test-green-normal-1-c9c37af8.webp",
      images: [
        "/media/products/test-default-0fc8bb41.webp",
        "/media/products/test-green-model-2-25a91219.webp",
        "/media/products/test-green-normal-1-c9c37af8.webp",
        "/media/products/test-green-normal-3-62fea3a2.webp"
      ],
      modelImages: [
        "/media/products/test-default-0fc8bb41.webp",
        "/media/products/test-green-model-2-25a91219.webp"
      ],
      normalImages: [
        "/media/products/test-green-normal-1-c9c37af8.webp",
        "/media/products/test-green-normal-3-62fea3a2.webp"
      ]
    },
    {
      name: "yellow",
      hex: "#E5C158",
      img: "/media/products/test-yellow-model-1-83bd81f6.webp",
      hoverImg: "/media/products/test-yellow-normal-1-83e10007.webp",
      images: [
        "/media/products/test-yellow-model-1-83bd81f6.webp",
        "/media/products/test-yellow-model-2-03469e77.webp",
        "/media/products/test-yellow-normal-1-83e10007.webp",
        "/media/products/test-yellow-normal-2-b18d4b47.webp"
      ],
      modelImages: [
        "/media/products/test-yellow-model-1-83bd81f6.webp",
        "/media/products/test-yellow-model-2-03469e77.webp"
      ],
      normalImages: [
        "/media/products/test-yellow-normal-1-83e10007.webp",
        "/media/products/test-yellow-normal-2-b18d4b47.webp"
      ]
    }
  ]
};

export const cadyTrousersProduct: ProductCardData = {
  id: "cady-trousers",
  slug: "cady-trousers",
  title: "Cady trousers",
  price: "₹ 1,500.00",
  priceNum: 1500,
  badge: "NEW IN",
  tag: "JOGGING",
  defaultImg: "/images/cady-trousers-model.jpg",
  hoverImg: "/images/cady-trousers-product.jpg",
  images: [
    "/images/cady-trousers-product.jpg",
    "/images/cady-trousers-model.jpg",
    "/images/cady-trousers-model-3.jpg",
    "/images/cady-trousers-model-4.jpg",
    "/images/cady-trousers-detail.jpg"
  ],
  sizes: ["IT 38", "IT 40", "IT 42", "IT 44", "IT 46", "IT 48"],
  link: "/products/cady-trousers",
  sku: "PAD216F336M28900000145",
  category: "Trousers",
  gender: "Women",
  material: "71% Triacetate, 29% Polyethylene Cady",
  description:
    "Wide leg trousers in cady with an elasticated waist for refined comfort. Filo diamante adds a luminous and discreet accent, enhancing the design with natural sophistication. Made in India through sustainable processes.",
  colors: [
    {
      name: "Butter",
      hex: "#F9F5EC",
      swatchImg: "/images/cady-trousers-swatch.jpg",
      img: "/images/cady-trousers-product.jpg",
      images: [
        "/images/cady-trousers-product.jpg",
        "/images/cady-trousers-model.jpg",
        "/images/cady-trousers-model-3.jpg",
        "/images/cady-trousers-model-4.jpg",
        "/images/cady-trousers-detail.jpg"
      ]
    },
    {
      name: "Nero Assoluto",
      hex: "#1A1A1A",
      img: "/images/cady-trousers-product.jpg"
    },
    {
      name: "Sartorial Camel",
      hex: "#BF9B7B",
      img: "/images/cady-trousers-product.jpg"
    }
  ],
  sizeAndFit: [
    "Model is 178 cm / 5'10\" and is wearing size 40.",
    "Wide leg cut with tailored pressed creases along the front and back.",
    "Mid-rise fit with an elasticated gathered waistband for maximum refinement and ease.",
    "Inside leg length: 84 cm / 33.1 inches.",
    "Leg opening hem circumference: 56 cm / 22 inches."
  ],
  compositionAndCare: [
    "Main fabric: 71% Triacetate, 29% Polyethylene Cady. Made in India.",
    "Filo diamante micro-thread luminous detailing.",
    "Pocket lining: 100% Cupro with jacquard weave.",
    "Dry clean only in tetrachloroethene or hydrocarbons, mild treatment.",
    "Do not wash with water. Do not bleach. Do not tumble dry.",
    "Iron at maximum sole plate temperature of 110°C / 230°F without steam."
  ],
  shippingAndReturns: [
    "Complimentary express worldwide courier delivery on all orders.",
    "Presented in DEYNOLD DANNY archival keepsake packaging with cedar hanger.",
    "Complimentary 14-day returns and exchanges handled door-to-door."
  ],
  styleItWith: [
    {
      id: "style-3",
      title: "Cady Crêpe Tailored Vest",
      price: "₹ 900.00",
      priceNum: 900,
      image: "/images/cady-vest.jpg",
      link: "/products/style-3"
    },
    {
      id: "style-1",
      title: "Nappa Leather Chelsea Flat",
      price: "₹ 1,170.00",
      priceNum: 1170,
      image: "/images/nappa-flat.jpg",
      link: "/products/style-1"
    }
  ],
  relatedProducts: [
    {
      id: "news-3",
      title: "Pleated High-Rise Wool Trousers",
      price: "₹ 1,260.00",
      priceNum: 1260,
      image: "/images/suggest-pants-1.jpg",
      link: "/products/news-3"
    },
    {
      id: "tr-2",
      title: "Virgin Wool Flannel Tailored Trousers",
      price: "₹ 1,290.00",
      priceNum: 1290,
      image: "/images/suggest-pants-2.jpg",
      link: "/products/tr-2"
    },
    {
      id: "tr-3",
      title: "Wide-Leg Cady Sartorial Pant",
      price: "₹ 1,350.00",
      priceNum: 1350,
      image: "/images/suggest-pants-3.jpg",
      link: "/products/tr-3"
    },
    {
      id: "tr-4",
      title: "Cashmere-Wool Jogging Trousers",
      price: "₹ 1,450.00",
      priceNum: 1450,
      image: "/images/suggest-pants-4.jpg",
      link: "/products/tr-4"
    }
  ]
};

// Flagship Bordeaux Sheath Dress Reference Product (from Rinascimento Reference Screenshots)
export const bordeauxSheathDressProduct: ProductCardData = {
  id: "dd-brx-01",
  slug: "bordeaux-sheath-dress-with-asymmetrical-draping",
  title: "Bordeaux sheath dress with asymmetrical draping",
  price: "₹ 1,690.00",
  priceNum: 1690,
  badge: "SOLD OUT",
  tag: "SHEATH DRESS",
  defaultImg: "/images/bordeaux-dress-model.jpg",
  hoverImg: "/images/bordeaux-dress-detail.jpg",
  images: [
    "/images/bordeaux-dress-front.jpg",
    "/images/bordeaux-dress-detail.jpg",
    "/images/bordeaux-dress-model.jpg",
    "/images/bordeaux-dress-back.jpg"
  ],
  sizes: ["IT 38", "IT 40", "IT 42", "IT 44", "IT 46"],
  link: "/products/dd-brx-01",
  sku: "CFC0130327003B098",
  category: "Clothing",
  subCategory: "Short Dresses",
  gender: "Women",
  description:
    "Feminine sheath dress crafted in stretch cady with asymmetrical side draping that contours the silhouette with timeless grace. Round neckline, three-quarter sleeves, and invisible rear zip fastening. Made in India through sustainable artisanal processes.",
  colors: [
    {
      name: "Bordeaux",
      hex: "#6b2144",
      swatchImg: "/images/bordeaux-dress-detail.jpg",
      img: "/images/bordeaux-dress-model.jpg",
      images: [
        "/images/bordeaux-dress-front.jpg",
        "/images/bordeaux-dress-detail.jpg",
        "/images/bordeaux-dress-model.jpg",
        "/images/bordeaux-dress-back.jpg"
      ]
    },
    {
      name: "Dark Slate",
      hex: "#2b363d",
      img: "/images/bordeaux-dress-model.jpg"
    },
    {
      name: "Coral Red",
      hex: "#f43f4f",
      img: "/images/bordeaux-dress-model.jpg"
    },
    {
      name: "Espresso",
      hex: "#3a282b",
      img: "/images/bordeaux-dress-model.jpg"
    }
  ],
  sizeAndFit: [
    "Model is 177 cm / 5'9.5\" and is wearing size 40.",
    "Form-fitting sheath silhouette with asymmetrical pleated gathering at the waist.",
    "Knee length hemline with center-back walking vent.",
    "Sleeve length: 48 cm."
  ],
  compositionAndCare: [
    "Composition: 96% Polyester, 4% Elastane.",
    "Lining: 100% Stretch cupro.",
    "Care: Dry clean only. Iron at low temperature.",
    "Carefully crafted in India."
  ],
  shippingAndReturns: [
    "Complimentary express delivery across India and worldwide.",
    "Returns accepted within 14 days of receipt."
  ]
};

export const masteryProducts: ProductCardData[] = [
  testProduct,
  cadyTrousersProduct,
  {
    id: "mastery-2",
    slug: "tailored-virgin-wool-overcoat-with-cashmere-scarf",
    title: "Tailored virgin wool overcoat with cashmere scarf",
    price: "₹ 1,500.00",
    priceNum: 1500,
    badge: "NEW IN",
    tag: "DOUBLE CLOTH",
    defaultImg: "/images/mastery-men-2.jpg",
    hoverImg: "/images/mastery-men-2-hover.jpg",
    images: [
      "/images/mastery-men-2-hover.jpg",
      "/images/mastery-men-2.jpg"
    ],
    sizes: ["46", "48", "50", "52", "54"],
    link: "/products/mastery-2",
    sku: "COT710F821W1900000078",
    category: "Overcoats",
    gender: "Men",
    description:
      "Hand-sewn double-splittable virgin wool and cashmere double cloth overcoat. Unstructured shoulder drape with horn button closure and an integrated fine cashmere scarf accent.",
    colors: [
      { name: "Vicuna Camel", hex: "#9D744A", img: "/images/mastery-men-2.jpg" },
      { name: "Charcoal Melange", hex: "#3A3A3C" }
    ],
    sizeAndFit: [
      "Model is 188 cm / 6'2\" and wears size 50.",
      "Tailored overcoat cut designed to layer over tailoring or fine knitwear."
    ],
    compositionAndCare: [
      "90% Virgin Wool, 10% Cashmere.",
      "Genuine buffalo horn buttons with engraved crest.",
      "Specialist dry clean only."
    ],
    shippingAndReturns: [
      "Complimentary courier delivery worldwide.",
      "Includes bespoke hanger and garment bag."
    ]
  },
  {
    id: "mastery-3",
    slug: "sartorial-poplin-and-twill-dress-shirts-trio",
    title: "Sartorial poplin and twill dress shirts trio",
    price: "₹ 1,980.00",
    priceNum: 1980,
    badge: "NEW IN",
    tag: "GIZA COTTON",
    defaultImg: "/images/mastery-men-3.jpg",
    hoverImg: "/images/mastery-men-3-hover.jpg",
    images: [
      "/images/mastery-men-3-hover.jpg",
      "/images/mastery-men-3.jpg"
    ],
    sizes: ["38", "39", "40", "41", "42", "43"],
    link: "/products/mastery-3",
    sku: "SHR204C115G8800000104",
    category: "Shirts",
    gender: "Men",
    description:
      "Woven from Egyptian Giza 87 long-staple cotton yarn. Tailored with single-needle stitching, Australian mother-of-pearl buttons, and removable brass collar stays.",
    colors: [
      { name: "Crisp Bianco", hex: "#FAFAFA", img: "/images/mastery-men-3.jpg" },
      { name: "Sky Blue Bengal", hex: "#C5D8E8" }
    ],
    sizeAndFit: [
      "Model is 185 cm with a 39 cm neck and wears size 40.",
      "Contemporary slim-fit with natural waist taper."
    ],
    compositionAndCare: [
      "100% Giza 87 Long-Staple Cotton.",
      "Machine wash 30°C delicate."
    ],
    shippingAndReturns: [
      "Complimentary worldwide express shipping.",
      "Includes 3-pack signature presentation box."
    ]
  },
  {
    id: "mastery-4",
    slug: "hand-burnished-artisanal-calfskin-oxford-shoes",
    title: "Hand-burnished artisanal calfskin oxford shoes",
    price: "₹ 1,590.00",
    priceNum: 1590,
    badge: "NEW IN",
    tag: "GOODYEAR WELT",
    defaultImg: "/images/mastery-men-4.jpg",
    hoverImg: "/images/mastery-men-4-hover.jpg",
    images: [
      "/images/mastery-men-4-hover.jpg",
      "/images/mastery-men-4.jpg"
    ],
    sizes: ["40", "41", "42", "43", "44", "45"],
    link: "/products/mastery-4",
    sku: "SHOE881C300L220000054",
    category: "Footwear",
    gender: "Men",
    description:
      "Handmade in India using premium full-grain French calfskin. Hand-patinated with natural waxes and constructed on a classic Goodyear welted channeled leather sole.",
    colors: [
      { name: "Castagno Brown", hex: "#4A2E1B", img: "/images/mastery-men-4.jpg" },
      { name: "Nero Assoluto", hex: "#1C1C1C" }
    ],
    sizeAndFit: [
      "True to European sizing with standard EE width.",
      "Sculpted arch support with cushioned cork insole."
    ],
    compositionAndCare: [
      "Upper: 100% Full-Grain French Calfskin.",
      "Lining: Vegetable-tanned calf leather.",
      "Sole: Channeled oak-bark tanned leather sole."
    ],
    shippingAndReturns: [
      "Express shipping with complimentary doorstep delivery.",
      "Includes flannel dustbags and cedar shoe trees."
    ]
  },
  {
    id: "mastery-5",
    slug: "fringed-cashmere-artisanal-scarf",
    title: "Fringed cashmere artisanal scarf",
    price: "₹ 890.00",
    priceNum: 890,
    badge: "NEW IN",
    tag: "HAND-LOOMED",
    defaultImg: "/images/mastery-men-5.jpg",
    hoverImg: "/images/mastery-men-5-hover.jpg",
    images: [
      "/images/mastery-men-5-hover.jpg",
      "/images/mastery-men-5.jpg"
    ],
    sizes: ["UNI"],
    link: "/products/mastery-5",
    sku: "ACC440K099C710000091",
    category: "Accessories",
    gender: "Unisex",
    description:
      "Artisanal hand-loomed cashmere scarf woven on heritage shuttle looms in Umbria. Features delicate selvedge edges and hand-twisted feather fringes.",
    colors: [
      { name: "Ecru Melange", hex: "#D6CFBE", img: "/images/mastery-men-5.jpg" },
      { name: "Camel", hex: "#A67B4F" }
    ],
    sizeAndFit: [
      "One Size: 200 cm x 50 cm / 78.7 x 19.7 inches."
    ],
    compositionAndCare: [
      "100% Fine Grade Mongolian Cashmere.",
      "Dry clean only."
    ],
    shippingAndReturns: [
      "Complimentary shipping worldwide.",
      "14-day return privilege."
    ]
  }
];

export const styleSpaceProducts: ProductCardData[] = [
  {
    id: "style-1",
    slug: "sartorial-washed-linen-button-down-shirt",
    title: "Sartorial washed linen button-down shirt",
    price: "₹ 1,190.00",
    priceNum: 1190,
    badge: "NEW IN",
    tag: "NORMANDY LINEN",
    defaultImg: "/images/style-space-1.jpg",
    hoverImg: "/images/style-space-1-hover.jpg",
    images: [
      "/images/style-space-1-hover.jpg",
      "/images/style-space-1.jpg"
    ],
    sizes: ["39", "40", "41", "42", "43"],
    link: "/products/style-1",
    sku: "SHR311L400W100000019",
    category: "Shirts",
    gender: "Men",
    description:
      "Spun from certified European flax harvested in Normandy. Garment-washed using aloe enzymes for an exceptionally soft hand-feel that drapes with relaxed Mediterranean poise.",
    colors: [
      { name: "Chalk White", hex: "#F5F3EF", img: "/images/style-space-1.jpg" }
    ],
    sizeAndFit: [
      "Model is 186 cm / 6'1\" and wears size 40."
    ],
    compositionAndCare: [
      "100% Normandy Pure Linen.",
      "Natural river shell buttons."
    ],
    shippingAndReturns: [
      "Complimentary express worldwide shipping."
    ]
  },
  {
    id: "style-2",
    slug: "stand-collar-virgin-wool-tailored-car-coat",
    title: "Stand-collar virgin wool tailored car coat",
    price: "₹ 1,330.00",
    priceNum: 1330,
    badge: "NEW IN",
    tag: "WATER-REPELLENT",
    defaultImg: "/images/style-space-2.jpg",
    hoverImg: "/images/style-space-2-hover.jpg",
    images: [
      "/images/style-space-2-hover.jpg",
      "/images/style-space-2.jpg"
    ],
    sizes: ["46", "48", "50", "52", "54"],
    link: "/products/style-2",
    sku: "COT602W990A330000082",
    category: "Overcoats",
    gender: "Men",
    description:
      "A modern minimalist car coat cut from dense virgin wool treated with an invisible hydrophobic membrane. Structured stand collar and concealed two-way zipper.",
    colors: [
      { name: "Anthracite", hex: "#2B2E33", img: "/images/style-space-2.jpg" }
    ],
    sizeAndFit: [
      "Model is 189 cm / 6'2\" and wears size 50."
    ],
    compositionAndCare: [
      "100% Fine Virgin Wool with Storm-Proof treatment."
    ],
    shippingAndReturns: [
      "Complimentary express shipping and returns."
    ]
  },
  {
    id: "style-3",
    slug: "ribbed-cashmere-crewneck-knit-sweater",
    title: "Ribbed cashmere crewneck knit sweater",
    price: "₹ 1,390.00",
    priceNum: 1390,
    badge: "NEW IN",
    tag: "SEAMLESS KNIT",
    defaultImg: "/images/style-space-3.jpg",
    hoverImg: "/images/style-space-3-hover.jpg",
    images: [
      "/images/style-space-3-hover.jpg",
      "/images/style-space-3.jpg"
    ],
    sizes: ["44", "46", "48", "50", "52"],
    link: "/products/style-3",
    sku: "SWT420K100M600000021",
    category: "Knitwear",
    gender: "Men",
    description:
      "Crafted with WholeGarment 3D knitting technology for a seamless, ergonomic drape. 7-gauge pure cashmere ribbing offers cloud-like thermal warmth.",
    colors: [
      { name: "Taupe Melange", hex: "#8A7E72", img: "/images/style-space-3.jpg" }
    ],
    sizeAndFit: [
      "Model is 185 cm / 6'1\" and wears size 48."
    ],
    compositionAndCare: [
      "100% Pure Cashmere. Made in India."
    ],
    shippingAndReturns: [
      "Complimentary express delivery worldwide."
    ]
  },
  {
    id: "style-4",
    slug: "handcrafted-burnished-calfskin-ankle-boots",
    title: "Handcrafted burnished calfskin ankle boots",
    price: "₹ 1,650.00",
    priceNum: 1650,
    badge: "NEW IN",
    tag: "VIBRAM SOLE",
    defaultImg: "/images/style-space-4.jpg",
    hoverImg: "/images/style-space-4-hover.jpg",
    images: [
      "/images/style-space-4-hover.jpg",
      "/images/style-space-4.jpg"
    ],
    sizes: ["40", "41", "42", "43", "44"],
    link: "/products/style-4",
    sku: "BOT912L880E550000037",
    category: "Footwear",
    gender: "Men",
    description:
      "Ankle boots sculpted from supple vegetable-tanned Tuscan calfskin. Finished with elastic side gussets, woven pull tabs, and lightweight storm welt Vibram rubber soles.",
    colors: [
      { name: "Espresso", hex: "#32221A", img: "/images/style-space-4.jpg" }
    ],
    sizeAndFit: [
      "Standard European sizing. Fits true to size."
    ],
    compositionAndCare: [
      "100% Tuscan Calfskin Leather."
    ],
    shippingAndReturns: [
      "Complimentary courier delivery."
    ]
  },
  {
    id: "style-5",
    slug: "round-polarized-sunglasses-on-carrara-marble",
    title: "Round polarized sunglasses on Carrara marble",
    price: "₹ 990.00",
    priceNum: 990,
    badge: "NEW IN",
    tag: "MAZZUCCHELLI ACETATE",
    defaultImg: "/images/style-space-5.jpg",
    hoverImg: "/images/style-space-5-hover.jpg",
    images: [
      "/images/style-space-5-hover.jpg",
      "/images/style-space-5.jpg"
    ],
    sizes: ["UNI"],
    link: "/products/style-5",
    sku: "EYE109A200H120000083",
    category: "Accessories",
    gender: "Unisex",
    description:
      "Hand-polished Japanese titanium and bio-acetate frames. Fitted with polarized Zeiss mineral glass lenses offering 100% UVA/UVB protection.",
    colors: [
      { name: "Havana Amber", hex: "#754C24", img: "/images/style-space-5.jpg" }
    ],
    sizeAndFit: [
      "Bridge: 21mm, Lens Width: 49mm, Temple Length: 145mm."
    ],
    compositionAndCare: [
      "Handcrafted Cellulose Acetate and Pure Titanium."
    ],
    shippingAndReturns: [
      "Complimentary worldwide delivery."
    ]
  }
];

export const newsProducts: ProductCardData[] = [
  {
    id: "news-1",
    slug: "suede-and-calfskin-zip-biker-jacket",
    title: "Suede and calfskin zip biker jacket",
    price: "₹ 1,890.00",
    priceNum: 1890,
    badge: "NEW IN",
    tag: "HAND-BUFFED SUEDE",
    defaultImg: "/images/news-men-1.jpg",
    hoverImg: "/images/news-men-1-hover.jpg",
    images: [
      "/images/news-men-1-hover.jpg",
      "/images/news-men-1.jpg"
    ],
    sizes: ["46", "48", "50", "52", "54"],
    link: "/products/news-1",
    sku: "JKT701S400C990000015",
    category: "Overcoats",
    gender: "Men",
    description:
      "Velvety goat suede tanned with natural tannins. Made in India. Features two-way brushed palladium zippers, silk-cupro lining, and snap cuffs.",
    colors: [
      { name: "Cognac Amber", hex: "#8A4F2A", img: "/images/news-men-1.jpg" }
    ],
    sizeAndFit: [
      "Model is 187 cm / 6'1\" and wears size 48."
    ],
    compositionAndCare: [
      "100% Premium Kid Suede. Made in India."
    ],
    shippingAndReturns: [
      "Complimentary white-glove delivery worldwide."
    ]
  },
  {
    id: "news-2",
    slug: "minimalist-cotton-twill-tailored-trench-coat",
    title: "Minimalist cotton-twill tailored trench coat",
    price: "₹ 1,690.00",
    priceNum: 1690,
    badge: "NEW IN",
    tag: "GABARDINE",
    defaultImg: "/images/news-men-2.jpg",
    hoverImg: "/images/news-men-2-hover.jpg",
    images: [
      "/images/news-men-2-hover.jpg",
      "/images/news-men-2.jpg"
    ],
    sizes: ["46", "48", "50", "52", "54"],
    link: "/products/news-2",
    sku: "COT555C100K440000067",
    category: "Overcoats",
    gender: "Men",
    description:
      "Heavyweight weatherproof cotton gabardine weave with unlined back storm flap, raglan shoulders, and belted waist.",
    colors: [
      { name: "Stone Khaki", hex: "#9B9483", img: "/images/news-men-2.jpg" }
    ],
    sizeAndFit: [
      "Model is 188 cm and wears size 50."
    ],
    compositionAndCare: [
      "100% Water-Resistant Cotton Gabardine."
    ],
    shippingAndReturns: [
      "Complimentary express shipping."
    ]
  },
  {
    id: "news-3",
    slug: "deconstructed-tailored-wool-silk-evening-blazer",
    title: "Deconstructed tailored wool-silk evening blazer",
    price: "₹ 1,790.00",
    priceNum: 1790,
    badge: "NEW IN",
    tag: "SARTORIAL",
    defaultImg: "/images/news-men-3.jpg",
    hoverImg: "/images/news-men-3-hover.jpg",
    images: [
      "/images/news-men-3-hover.jpg",
      "/images/news-men-3.jpg"
    ],
    sizes: ["46", "48", "50", "52", "54"],
    link: "/products/news-3",
    sku: "BLZ890W200S110000049",
    category: "Tailoring",
    gender: "Men",
    description:
      "Spun from a decadent blend of Super 150s virgin wool and mulberry silk. Made in India with soft natural shoulder construction and mother-of-pearl buttons.",
    colors: [
      { name: "Midnight Blue", hex: "#162035", img: "/images/news-men-3.jpg" }
    ],
    sizeAndFit: [
      "Model is 186 cm and wears size 48."
    ],
    compositionAndCare: [
      "85% Super 150s Wool, 15% Mulberry Silk."
    ],
    shippingAndReturns: [
      "Complimentary courier delivery."
    ]
  },
  {
    id: "news-4",
    slug: "handcrafted-tuscan-leather-travel-weekender",
    title: "Handcrafted Tuscan leather travel weekender",
    price: "₹ 1,850.00",
    priceNum: 1850,
    badge: "NEW IN",
    tag: "FULL-GRAIN LEATHER",
    defaultImg: "/images/news-men-4.jpg",
    hoverImg: "/images/news-men-4-hover.jpg",
    images: [
      "/images/news-men-4-hover.jpg",
      "/images/news-men-4.jpg"
    ],
    sizes: ["UNI"],
    link: "/products/news-4",
    sku: "BAG302L900T660000028",
    category: "Accessories",
    gender: "Unisex",
    description:
      "Masterfully assembled from thick vegetable-tanned Tuscan saddle leather. Solid brass hardware, reinforced rolled handles, and detachable canvas shoulder strap.",
    colors: [
      { name: "Saddle Tan", hex: "#8F5027", img: "/images/news-men-4.jpg" }
    ],
    sizeAndFit: [
      "Dimensions: 52 cm x 30 cm x 26 cm."
    ],
    compositionAndCare: [
      "100% Full Grain Tuscan Vacchetta Leather."
    ],
    shippingAndReturns: [
      "Complimentary shipping with archival dustbag."
    ]
  },
  {
    id: "news-5",
    slug: "automatic-chronograph-timepiece-with-alligator-strap",
    title: "Automatic chronograph timepiece with alligator strap",
    price: "₹ 1,990.00",
    priceNum: 1990,
    badge: "NEW IN",
    tag: "SWISS MOVEMENT",
    defaultImg: "/images/news-men-5.jpg",
    hoverImg: "/images/news-men-5-hover.jpg",
    images: [
      "/images/news-men-5-hover.jpg",
      "/images/news-men-5.jpg"
    ],
    sizes: ["UNI"],
    link: "/products/news-5",
    sku: "WCH999M100S770000001",
    category: "Accessories",
    gender: "Unisex",
    description:
      "Swiss-made COSC certified automatic chronometer movement with 68-hour power reserve. Housed in a hand-polished 40mm 316L stainless steel case with Louisiana alligator strap.",
    colors: [
      { name: "Sunburst Silver", hex: "#D8D8D8", img: "/images/news-men-5.jpg" }
    ],
    sizeAndFit: [
      "Case diameter: 40mm, thickness: 11.2mm, lug width: 20mm."
    ],
    compositionAndCare: [
      "316L Stainless steel, sapphire crystal, Louisiana alligator strap."
    ],
    shippingAndReturns: [
      "Secured insured white-glove transport with 5-year international warranty."
    ]
  }
];

export const nappaLeatherChelseaFlatProduct: ProductCardData = {
  id: "style-1",
  slug: "nappa-leather-chelsea-flat",
  title: "Nappa Leather Chelsea Flat",
  price: "₹ 1,170.00",
  priceNum: 1170,
  badge: undefined,
  tag: "ICON",
  defaultImg: "/images/style-1-model.jpg",
  hoverImg: "/images/style-1-product.jpg",
  images: [
    "/images/style-1-model.jpg",
    "/images/style-1-product.jpg",
    "/images/nappa-flat.jpg"
  ],
  sizes: ["EU 35", "EU 36", "EU 37", "EU 38", "EU 39", "EU 40", "EU 41"],
  link: "/products/style-1",
  sku: "DD-ST1-01",
  category: "Footwear",
  gender: "Women",
  material: "100% Nappa Leather upper; Natural Crepe sole",
  description:
    "The definitive Chelsea flat. Supple nappa leather upper, elastic side gussets, and a featherweight crepe sole that walks as beautifully as it looks.",
  colors: [
    { name: "Black", hex: "#111111", img: "/images/style-1-model.jpg" }
  ],
  sizeAndFit: [
    "True to size — order your usual EU size.",
    "Heel height: flat (10 mm sole)."
  ],
  compositionAndCare: [
    "Upper: 100% Nappa Leather.",
    "Sole: Natural Crepe."
  ],
  shippingAndReturns: [
    "Complimentary express shipping on all orders.",
    "14-day return privilege."
  ]
};

export const d1SeedExtraProducts: ProductCardData[] = [
  {
    id: "mastery-4-seed",
    slug: "merino-wool-ribbed-turtleneck",
    title: "Merino Wool Ribbed Turtleneck",
    price: "₹ 1,440.00",
    priceNum: 1440,
    badge: "NEW IN",
    tag: "MERINO WOOL",
    defaultImg: "/images/mastery-4-model.jpg",
    hoverImg: "/images/mastery-4-product.jpg",
    images: [
      "/images/mastery-4-model.jpg",
      "/images/mastery-4-product.jpg",
      "/images/mastery-4-detail.jpg"
    ],
    sizes: ["XS", "S", "M", "L", "XL", "XXL"],
    link: "/products/mastery-4-seed",
    sku: "DD-MS4-01",
    category: "Knitwear",
    gender: "Men",
    material: "100% Superfine 18.5-Micron Merino Wool",
    description:
      "Spun from superfine 18.5-micron merino wool, this turtleneck is ribbed for architectural structure and thermal warmth without weight, finished with a double-folded neck roll. Handcrafted in India.",
    colors: [
      { name: "Ivory", hex: "#FFFFF0", img: "/images/mastery-4-model.jpg" },
      { name: "Castagno Brown", hex: "#4A2E1B", img: "/images/mastery-men-4.jpg" },
      { name: "Slate Blue", hex: "#4E6D82", img: "/images/mastery-4-back.jpg" }
    ],
    sizeAndFit: [
      "Model is 187 cm / 6'1\" and wears size M.",
      "Regular fit with relaxed body and fitted sleeves.",
      "Neck roll height: 16 cm."
    ],
    compositionAndCare: [
      "100% Superfine Merino Wool (18.5 micron).",
      "Hand wash cold or dry clean only. Dry flat away from direct heat."
    ],
    shippingAndReturns: [
      "Complimentary express shipping on all orders.",
      "14-day return privilege."
    ]
  },
  {
    id: "style-3-seed",
    slug: "cady-crepe-tailored-vest",
    title: "Cady Crêpe Tailored Vest",
    price: "₹ 900.00",
    priceNum: 900,
    badge: "NEW IN",
    tag: "CADY CRÊPE",
    defaultImg: "/images/style-3-model.jpg",
    hoverImg: "/images/style-3-product.jpg",
    images: [
      "/images/style-3-model.jpg",
      "/images/style-3-product.jpg",
      "/images/style-3-detail.jpg"
    ],
    sizes: ["IT 36", "IT 38", "IT 40", "IT 42", "IT 44", "IT 46"],
    link: "/products/style-3-seed",
    sku: "DD-ST3-01",
    category: "Tailoring",
    gender: "Women",
    material: "72% Viscose, 28% Polyester (Cady Crêpe)",
    description:
      "Cut from structured cady crêpe in a sculpted double-breasted silhouette, this tailored waistcoat bridges formal DEYNOLD DANNY tailoring and effortless day dressing. Handcrafted in India.",
    colors: [
      { name: "Butter", hex: "#F9F5EC", img: "/images/style-3-model.jpg" },
      { name: "Taupe Melange", hex: "#8A7E72", img: "/images/style-space-3.jpg" }
    ],
    sizeAndFit: [
      "Model is 175 cm / 5'9\" and wears size IT 40.",
      "Slim tailored fit with hip-grazing hemline."
    ],
    compositionAndCare: [
      "Outer: 72% Viscose, 28% Polyester (Cady Crêpe); Lining: 100% Cupro.",
      "Dry clean recommended. Iron on low heat inside-out."
    ],
    shippingAndReturns: [
      "Complimentary express shipping on all orders.",
      "14-day return privilege."
    ]
  },
  {
    id: "style-5-seed",
    slug: "grain-leather-structured-tote",
    title: "Grain Leather Structured Tote",
    price: "₹ 1,890.00",
    priceNum: 1890,
    badge: "NEW IN",
    tag: "FULL-GRAIN LEATHER",
    defaultImg: "/images/style-5-model.jpg",
    hoverImg: "/images/style-5-product.jpg",
    images: [
      "/images/style-5-model.jpg",
      "/images/style-5-product.jpg",
      "/images/style-5-detail.jpg"
    ],
    sizes: ["UNI"],
    link: "/products/style-5-seed",
    sku: "DD-ST5-01",
    category: "Accessories",
    gender: "Unisex",
    material: "100% Full-Grain Vegetable-Tanned Calfskin Leather",
    description:
      "A precisely constructed architectural tote in full-grain vegetable-tanned Tuscan calfskin leather, featuring a removable zip pouch, hand-painted edges, and solid brass fittings.",
    colors: [
      { name: "Cognac", hex: "#9B4722", img: "/images/style-5-model.jpg" },
      { name: "Havana Amber", hex: "#754C24", img: "/images/style-space-5.jpg" }
    ],
    sizeAndFit: [
      "Dimensions: 38 W × 30 H × 14 D cm; Handle drop: 22 cm.",
      "Detachable zipped interior pouch included."
    ],
    compositionAndCare: [
      "Exterior: 100% Full-Grain Vegetable-Tanned Leather; Lining: 100% Cotton Canvas.",
      "Condition periodically with neutral leather balm; store in provided dust bag."
    ],
    shippingAndReturns: [
      "Complimentary express shipping on all orders.",
      "14-day return privilege."
    ]
  },
  {
    id: "news-1-seed",
    slug: "silk-satin-bias-cut-slip-dress",
    title: "Silk Satin Bias-Cut Slip Dress",
    price: "₹ 1,800.00",
    priceNum: 1800,
    badge: "NEW IN",
    tag: "22-MOMME SILK",
    defaultImg: "/images/news-1-model.jpg",
    hoverImg: "/images/news-1-product.jpg",
    images: [
      "/images/news-1-model.jpg",
      "/images/news-1-product.jpg",
      "/images/news-1-back.jpg",
      "/images/news-1-detail.jpg"
    ],
    sizes: ["IT 34", "IT 36", "IT 38", "IT 40", "IT 42", "IT 44", "IT 46"],
    link: "/products/news-1-seed",
    sku: "DD-NW1-01",
    category: "Clothing",
    gender: "Women",
    material: "100% 22-Momme Mulberry Silk Satin",
    description:
      "Bias-cut from pure 22-momme mulberry silk satin, falling in liquid lines along the silhouette with adjustable straps and a draped cowl neckline. Handcrafted in India.",
    colors: [
      { name: "Champagne", hex: "#F7E7CE", img: "/images/news-1-model.jpg" }
    ],
    sizeAndFit: [
      "Model is 175 cm / 5'9\" and wears size IT 38.",
      "Fluid bias-cut drape; true to Italian sizing."
    ],
    compositionAndCare: [
      "100% Mulberry Silk Satin (22 momme).",
      "Specialist dry clean or hand wash cold with silk detergent."
    ],
    shippingAndReturns: [
      "Complimentary express shipping on all orders.",
      "14-day return privilege."
    ]
  },
  {
    id: "news-2-seed",
    slug: "hand-stitched-suede-loafer",
    title: "Hand-Stitched Suede Loafer",
    price: "₹ 1,440.00",
    priceNum: 1440,
    badge: "NEW IN",
    tag: "TUSCAN SUEDE",
    defaultImg: "/images/news-2-model.jpg",
    hoverImg: "/images/news-2-product.jpg",
    images: [
      "/images/news-2-model.jpg",
      "/images/news-2-product.jpg",
      "/images/news-2-detail.jpg",
      "/images/news-2-back.jpg"
    ],
    sizes: ["EU 39", "EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45", "EU 46"],
    link: "/products/news-2-seed",
    sku: "DD-NW2-01",
    category: "Footwear",
    gender: "Men",
    material: "100% Vegetable-Tanned Kid Suede; Oak-Bark Leather Sole",
    description:
      "Hand-lasted on an almond-toe Italian last, this water-repellent Tuscan suede loafer features a hand-stitched apron and a flexible channeled leather sole.",
    colors: [
      { name: "Cognac", hex: "#9B4722", img: "/images/news-2-model.jpg" }
    ],
    sizeAndFit: [
      "True to European shoe sizing (EU 39–46).",
      "Heel height: 20 mm with rubber quarter-tap."
    ],
    compositionAndCare: [
      "Upper: 100% Kid Suede; Lining: 100% Calf Leather; Sole: Oak-bark leather.",
      "Brush gently with a crepe suede brush; protect with hydrophobic suede mist."
    ],
    shippingAndReturns: [
      "Complimentary express shipping on all orders.",
      "14-day return privilege."
    ]
  }
];

export const allProducts: ProductCardData[] = [
  bordeauxSheathDressProduct,
  cadyTrousersProduct,
  nappaLeatherChelseaFlatProduct,
  ...masteryProducts,
  ...styleSpaceProducts,
  ...newsProducts,
  ...d1SeedExtraProducts
];

export function getProductBySlug(slug: string): ProductCardData | undefined {
  return allProducts.find(p => getProductSlug(p) === slug || p.id === slug);
}
