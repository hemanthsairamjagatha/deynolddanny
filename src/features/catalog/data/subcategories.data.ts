import type { ProductCardData } from '../types/product.types';
import { resolveCanonicalCategorySlug } from '../utils/product.utils';

export interface SubcategoryItem {
  id: string;
  slug: string;
  title: string;
  image: string;
  href?: string;
  matches?: (product: ProductCardData) => boolean;
}

export const SUBCATEGORIES_BY_CATEGORY: Record<string, SubcategoryItem[]> = {
  all: [
    { id: 'all', slug: 'all', title: 'See all', image: '/hero-banner.jpg' },
    {
      id: 'tailoring',
      slug: 'tailoring',
      title: 'Tailoring',
      image: '/images/mastery-1-model.jpg',
      matches: (p) =>
        p.category === 'tailoring' ||
        /suit|blazer|dinner/i.test(p.title) ||
        /suit|blazer|dinner jacket/i.test(p.tag || ''),
    },
    {
      id: 'overcoats',
      slug: 'overcoats',
      title: 'Overcoats',
      image: '/images/style-3-model.jpg',
      matches: (p) =>
        p.category === 'overcoats' ||
        /coat|greatcoat|trench|jacket|parka|peacoat/i.test(p.title) ||
        /coat|greatcoat|trench/i.test(p.tag || ''),
    },
    {
      id: 'shirts',
      slug: 'shirts',
      title: 'Shirts',
      image: '/images/news-1-model.jpg',
      matches: (p) =>
        p.category === 'shirts' ||
        /shirt|poplin|linen|oxford/i.test(p.title) ||
        /poplin|linen|twill|oxford/i.test(p.tag || ''),
    },
    {
      id: 'trousers',
      slug: 'trousers',
      title: 'Trousers',
      image: '/images/cady-trousers-model.jpg',
      matches: (p) =>
        p.category === 'trousers' ||
        /trouser|pant|gurkha|cady|chino/i.test(p.title) ||
        /trouser|gurkha|cady/i.test(p.tag || ''),
    },
    {
      id: 'knitwear',
      slug: 'knitwear',
      title: 'Knitwear',
      image: '/images/style-2-model.jpg',
      matches: (p) =>
        p.category === 'knitwear' ||
        /cardigan|turtleneck|pullover|cashmere|mock neck|knit/i.test(p.title) ||
        /cashmere|merino|knit/i.test(p.tag || ''),
    },
    {
      id: 'dresses',
      slug: 'dresses',
      title: 'Dresses',
      image: '/images/bordeaux-dress-model.jpg',
      matches: (p) =>
        /dress|gown|evening/i.test(p.title) ||
        /eveningwear|dress/i.test(p.tag || ''),
    },
    {
      id: 'footwear',
      slug: 'footwear',
      title: 'Footwear',
      image: '/images/news-2-model.jpg',
      matches: (p) =>
        p.category === 'footwear' ||
        /shoe|boot|loafer|oxford|derby|sneaker|flat/i.test(p.title) ||
        /loafer|oxford|boot|derby/i.test(p.tag || ''),
    },
    {
      id: 'accessories',
      slug: 'accessories',
      title: 'Accessories',
      image: '/images/news-5-model.jpg',
      matches: (p) =>
        p.category === 'accessories' ||
        /bag|glasses|scarf|stole|timepiece|belt|wallet|cufflinks/i.test(p.title) ||
        /leather goods|eyewear|horology|cashmere/i.test(p.tag || ''),
    },
  ],

  clothing: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/bordeaux-dress-model.jpg' },
    {
      id: 'dresses',
      slug: 'dresses',
      title: 'Dresses',
      image: '/images/bordeaux-dress-front.jpg',
      matches: (p) =>
        /dress|gown|evening/i.test(p.title) ||
        /eveningwear|dress/i.test(p.tag || ''),
    },
    {
      id: 'jumpsuits',
      slug: 'jumpsuits',
      title: 'Jumpsuits',
      image: '/images/bordeaux-dress-side.jpg',
      matches: (p) =>
        /jumpsuit|cady|silk/i.test(p.title) ||
        /cady|silk/i.test(p.tag || ''),
    },
    {
      id: 'coats',
      slug: 'coats',
      title: 'Coats',
      image: '/images/style-3-model.jpg',
      matches: (p) =>
        /coat|greatcoat|trench/i.test(p.title) ||
        /coat|greatcoat/i.test(p.tag || ''),
    },
    {
      id: 'jackets',
      slug: 'jackets',
      title: 'Jackets',
      image: '/images/style-5-model.jpg',
      matches: (p) =>
        /jacket|blazer/i.test(p.title) ||
        /blazer|sport coat|jacket/i.test(p.tag || ''),
    },
    {
      id: 'trousers',
      slug: 'trousers',
      title: 'Trousers',
      image: '/images/cady-trousers-model.jpg',
      matches: (p) =>
        /trousers|pant|cady/i.test(p.title) ||
        /trousers|cady/i.test(p.tag || ''),
    },
    {
      id: 'suits',
      slug: 'suits',
      title: 'Suits',
      image: '/images/mastery-1-model.jpg',
      matches: (p) =>
        /suit/i.test(p.title) ||
        /suit/i.test(p.tag || ''),
    },
  ],

  tailoring: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/mastery-1-model.jpg' },
    {
      id: 'suits',
      slug: 'suits',
      title: 'Suits',
      image: '/images/mastery-men-1.jpg',
      matches: (p) => /suit/i.test(p.title) || /suit/i.test(p.tag || ''),
    },
    {
      id: 'blazers',
      slug: 'blazers',
      title: 'Blazers',
      image: '/images/style-5-model.jpg',
      matches: (p) => /blazer|sport coat/i.test(p.title) || /blazer|sport coat/i.test(p.tag || ''),
    },
    {
      id: 'tuxedos',
      slug: 'tuxedos',
      title: 'Tuxedos',
      image: '/images/news-men-1.jpg',
      matches: (p) =>
        /dinner|tuxedo|black tie|evening/i.test(p.title) ||
        /dinner jacket|black tie|evening suit/i.test(p.tag || ''),
    },
    {
      id: 'double-breasted',
      slug: 'double-breasted',
      title: 'Double-Breasted',
      image: '/images/mastery-men-2.jpg',
      matches: (p) =>
        /double-breasted/i.test(p.title) ||
        /double breasted/i.test(p.tag || ''),
    },
    {
      id: 'waistcoats',
      slug: 'waistcoats',
      title: 'Waistcoats',
      image: '/images/cady-vest.jpg',
      matches: (p) => /vest|three-piece/i.test(p.title) || /three piece|vest/i.test(p.tag || ''),
    },
  ],

  overcoats: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/style-3-model.jpg' },
    {
      id: 'coats',
      slug: 'coats',
      title: 'Coats',
      image: '/images/mastery-men-3.jpg',
      matches: (p) =>
        /coat|greatcoat/i.test(p.title) ||
        /greatcoat|car coat|balmacaan|chesterfield/i.test(p.tag || ''),
    },
    {
      id: 'double-breasted',
      slug: 'double-breasted',
      title: 'Double-Breasted',
      image: '/images/news-men-2.jpg',
      matches: (p) =>
        /double-breasted/i.test(p.title) ||
        /greatcoat|peacoat|double-face/i.test(p.tag || ''),
    },
    {
      id: 'trench',
      slug: 'trench',
      title: 'Trench',
      image: '/images/style-space-1.jpg',
      matches: (p) =>
        /trench|rain/i.test(p.title) ||
        /trench|raincoat|waterproof/i.test(p.tag || ''),
    },
    {
      id: 'cashmere',
      slug: 'cashmere',
      title: 'Cashmere',
      image: '/images/mastery-men-4.jpg',
      matches: (p) => /cashmere/i.test(p.title) || /cashmere/i.test(p.tag || ''),
    },
    {
      id: 'leather',
      slug: 'leather',
      title: 'Leather & Suede',
      image: '/images/style-space-3.jpg',
      matches: (p) =>
        /leather|suede|shearling|biker/i.test(p.title) ||
        /suede|shearling/i.test(p.tag || ''),
    },
  ],

  shirts: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/news-1-model.jpg' },
    {
      id: 'poplin',
      slug: 'poplin',
      title: 'Poplin',
      image: '/images/style-space-2.jpg',
      matches: (p) => /poplin/i.test(p.title) || /poplin/i.test(p.tag || ''),
    },
    {
      id: 'linen',
      slug: 'linen',
      title: 'Linen',
      image: '/images/mastery-3-model.jpg',
      matches: (p) => /linen/i.test(p.title) || /linen/i.test(p.tag || ''),
    },
    {
      id: 'denim',
      slug: 'denim',
      title: 'Denim & Chambray',
      image: '/images/news-men-3.jpg',
      matches: (p) =>
        /denim|chambray/i.test(p.title) ||
        /denim|chambray/i.test(p.tag || ''),
    },
    {
      id: 'twill',
      slug: 'twill',
      title: 'Twill & Oxford',
      image: '/images/mastery-men-5.jpg',
      matches: (p) =>
        /twill|oxford/i.test(p.title) ||
        /twill|oxford/i.test(p.tag || ''),
    },
    {
      id: 'evening',
      slug: 'evening',
      title: 'Evening',
      image: '/images/news-men-4.jpg',
      matches: (p) =>
        /evening|cuff|silk|wing/i.test(p.title) ||
        /eveningwear|evening|wing tip/i.test(p.tag || ''),
    },
  ],

  trousers: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/cady-trousers-model.jpg' },
    {
      id: 'pleated',
      slug: 'pleated',
      title: 'Pleated',
      image: '/images/news-3-model.jpg',
      matches: (p) => /pleat/i.test(p.title) || /double pleat|pleat/i.test(p.tag || ''),
    },
    {
      id: 'tailored',
      slug: 'tailored',
      title: 'Tailored Wool',
      image: '/images/suggest-pants-1.jpg',
      matches: (p) =>
        /wool|flannel/i.test(p.title) ||
        /virgin wool|flannel/i.test(p.tag || ''),
    },
    {
      id: 'cady',
      slug: 'cady',
      title: 'Cady',
      image: '/images/cady-trousers-model-3.jpg',
      matches: (p) => /cady/i.test(p.title) || /cady/i.test(p.tag || ''),
    },
    {
      id: 'gurkha',
      slug: 'gurkha',
      title: 'Gurkha',
      image: '/images/suggest-pants-2.jpg',
      matches: (p) => /gurkha/i.test(p.title) || /gurkha/i.test(p.tag || ''),
    },
    {
      id: 'linen',
      slug: 'linen',
      title: 'Linen & Chinos',
      image: '/images/suggest-pants-3.jpg',
      matches: (p) =>
        /linen|chino/i.test(p.title) ||
        /linen|chinos|flax/i.test(p.tag || ''),
    },
  ],

  knitwear: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/style-2-model.jpg' },
    {
      id: 'cardigans',
      slug: 'cardigans',
      title: 'Cardigans',
      image: '/images/news-men-5.jpg',
      matches: (p) =>
        /cardigan/i.test(p.title) ||
        /cardigan|shawl collar/i.test(p.tag || ''),
    },
    {
      id: 'turtlenecks',
      slug: 'turtlenecks',
      title: 'Turtlenecks',
      image: '/images/mastery-4-model.jpg',
      matches: (p) =>
        /turtleneck|mock neck|rollneck/i.test(p.title) ||
        /merino|turtleneck/i.test(p.tag || ''),
    },
    {
      id: 'pullovers',
      slug: 'pullovers',
      title: 'Pullovers & Crew',
      image: '/images/style-4-model.jpg',
      matches: (p) =>
        /pullover|crew/i.test(p.title) ||
        /cashmere|pullover/i.test(p.tag || ''),
    },
    {
      id: 'knit-jackets',
      slug: 'knit-jackets',
      title: 'Knit Jackets',
      image: '/images/thread-mastery-1.jpg',
      matches: (p) =>
        /jacket|vest/i.test(p.title) ||
        /sartorial knit|vest|bomber/i.test(p.tag || ''),
    },
    {
      id: 'alpaca',
      slug: 'alpaca',
      title: 'Alpaca & Mohair',
      image: '/images/style-space-4.jpg',
      matches: (p) =>
        /alpaca|mohair/i.test(p.title) ||
        /alpaca|mohair blend/i.test(p.tag || ''),
    },
  ],

  'polo-t-shirts': [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-polo-t-shirts.jpg' },
    {
      id: 'knitted',
      slug: 'knitted',
      title: 'Knitted Polos',
      image: '/images/news-men-5.jpg',
      matches: (p) =>
        /polo|piqu|fine/i.test(p.title) ||
        /merino polo|polo/i.test(p.tag || ''),
    },
    {
      id: 'classic',
      slug: 'classic',
      title: 'Classic Polos',
      image: '/images/mastery-3-model.jpg',
      matches: (p) =>
        /piqué|cotton|spread/i.test(p.title) ||
        /sea island|cotton|white spread/i.test(p.tag || ''),
    },
    {
      id: 'long-sleeve',
      slug: 'long-sleeve',
      title: 'Long Sleeve',
      image: '/images/news-1-model.jpg',
      matches: (p) =>
        /long|button|cuff/i.test(p.title) ||
        /poplin|twill/i.test(p.tag || ''),
    },
    {
      id: 't-shirts',
      slug: 't-shirts',
      title: 'T-Shirts',
      image: '/images/mastery-men-5.jpg',
      matches: (p) =>
        /t-shirt|tee|collar/i.test(p.title) ||
        /cotton|sea island|camp/i.test(p.tag || ''),
    },
  ],

  hoodies: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-hoodies.jpg' },
    {
      id: 'cashmere',
      slug: 'cashmere',
      title: 'Cashmere Hoodies',
      image: '/images/style-2-model.jpg',
      matches: (p) => /cashmere/i.test(p.title) || /cashmere/i.test(p.tag || ''),
    },
    {
      id: 'zip',
      slug: 'zip',
      title: 'Zip Hoodies',
      image: '/images/thread-mastery-1.jpg',
      matches: (p) => /zip/i.test(p.title) || /zip cardigan/i.test(p.tag || ''),
    },
    {
      id: 'pullovers',
      slug: 'pullovers',
      title: 'Pullovers',
      image: '/images/style-4-model.jpg',
      matches: (p) => /pullover/i.test(p.title) || /hooded knit/i.test(p.tag || ''),
    },
    {
      id: 'sweatshirts',
      slug: 'sweatshirts',
      title: 'Sweatshirts',
      image: '/images/mastery-4-model.jpg',
      matches: (p) => /sweat|knit/i.test(p.title) || /sartorial knit/i.test(p.tag || ''),
    },
  ],

  'denim-shirts': [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-denim-shirts.jpg' },
    {
      id: 'western',
      slug: 'western',
      title: 'Western',
      image: '/images/news-men-3.jpg',
      matches: (p) =>
        /western|snap|denim/i.test(p.title) ||
        /camp collar|denim/i.test(p.tag || ''),
    },
    {
      id: 'chambray',
      slug: 'chambray',
      title: 'Chambray',
      image: '/images/style-space-2.jpg',
      matches: (p) => /chambray/i.test(p.title) || /chambray/i.test(p.tag || ''),
    },
    {
      id: 'selvedge',
      slug: 'selvedge',
      title: 'Selvedge',
      image: '/images/news-1-model.jpg',
      matches: (p) => /selvedge/i.test(p.title) || /selvedge/i.test(p.tag || ''),
    },
    {
      id: 'washed',
      slug: 'washed',
      title: 'Washed',
      image: '/images/mastery-3-model.jpg',
      matches: (p) =>
        /washed|garment/i.test(p.title) ||
        /garment dyed|washed/i.test(p.tag || ''),
    },
  ],

  'denim-sweatshirts': [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-denim-sweatshirts.jpg' },
    {
      id: 'trucker',
      slug: 'trucker',
      title: 'Trucker Jackets',
      image: '/images/style-space-3.jpg',
      matches: (p) =>
        /trucker|jacket|biker/i.test(p.title) ||
        /wool bomber|suede leather/i.test(p.tag || ''),
    },
    {
      id: 'sherpa',
      slug: 'sherpa',
      title: 'Sherpa & Lined',
      image: '/images/mastery-men-4.jpg',
      matches: (p) =>
        /sherpa|shearling/i.test(p.title) ||
        /shearling|alpaca/i.test(p.tag || ''),
    },
    {
      id: 'overshirts',
      slug: 'overshirts',
      title: 'Overshirts',
      image: '/images/style-3-model.jpg',
      matches: (p) =>
        /overshirt|field/i.test(p.title) ||
        /field jacket/i.test(p.tag || ''),
    },
    {
      id: 'sweatshirts',
      slug: 'sweatshirts',
      title: 'Sweatshirts',
      image: '/images/news-men-2.jpg',
      matches: (p) =>
        /sweat|double/i.test(p.title) ||
        /double-face/i.test(p.tag || ''),
    },
  ],

  footwear: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-scarpe.jpg' },
    {
      id: 'oxfords',
      slug: 'oxfords',
      title: 'Oxfords',
      image: '/images/news-2-product.jpg',
      matches: (p) =>
        /oxford/i.test(p.title) ||
        /oxford|wholedcut/i.test(p.tag || ''),
    },
    {
      id: 'loafers',
      slug: 'loafers',
      title: 'Loafers',
      image: '/images/news-2-model.jpg',
      matches: (p) =>
        /loafer/i.test(p.title) ||
        /loafer|tassel loafer/i.test(p.tag || ''),
    },
    {
      id: 'boots',
      slug: 'boots',
      title: 'Boots',
      image: '/images/nappa-flat.jpg',
      matches: (p) =>
        /boot/i.test(p.title) ||
        /chelsea|ankle boot/i.test(p.tag || ''),
    },
    {
      id: 'derbies',
      slug: 'derbies',
      title: 'Derbies',
      image: '/images/news-2-sole.jpg',
      matches: (p) => /derby/i.test(p.title) || /derby/i.test(p.tag || ''),
    },
    {
      id: 'sneakers',
      slug: 'sneakers',
      title: 'Sneakers',
      image: '/images/style-1-model.jpg',
      matches: (p) =>
        /sneaker/i.test(p.title) ||
        /court sneaker/i.test(p.tag || ''),
    },
  ],

  accessories: [
    { id: 'all', slug: 'all', title: 'See all', image: '/images/category-accessori.jpg' },
    {
      id: 'leather-bags',
      slug: 'leather-bags',
      title: 'Leather Bags',
      image: '/images/news-4-model.jpg',
      matches: (p) =>
        /bag|weekender|tote|portfolio/i.test(p.title) ||
        /leather goods|briefcase/i.test(p.tag || ''),
    },
    {
      id: 'eyewear',
      slug: 'eyewear',
      title: 'Eyewear',
      image: '/images/mastery-2-detail.jpg',
      matches: (p) =>
        /sunglasses|glasses/i.test(p.title) ||
        /eyewear|aviator|optical/i.test(p.tag || ''),
    },
    {
      id: 'scarves',
      slug: 'scarves',
      title: 'Scarves & Stoles',
      image: '/images/mastery-2-scarf.jpg',
      matches: (p) =>
        /scarf|stole/i.test(p.title) ||
        /silk scarf|cashmere|rib scarf/i.test(p.tag || ''),
    },
    {
      id: 'horology',
      slug: 'horology',
      title: 'Horology & Objects',
      image: '/images/news-5-dial.jpg',
      matches: (p) =>
        /timepiece|watch/i.test(p.title) ||
        /horology|watch roll/i.test(p.tag || ''),
    },
    {
      id: 'belts',
      slug: 'belts',
      title: 'Belts & Leather',
      image: '/images/news-4-detail.jpg',
      matches: (p) =>
        /belt|cardholder|wallet|passport/i.test(p.title) ||
        /belt|cardholder/i.test(p.tag || ''),
    },
  ],
};

/**
 * Returns the list of subcategories for a given category slug.
 * Defaults to the 'all' subcategories if the category is not directly registered.
 */
export function getSubcategoriesForCategory(categorySlug?: string): SubcategoryItem[] {
  const canonical = resolveCanonicalCategorySlug(categorySlug || '');
  return SUBCATEGORIES_BY_CATEGORY[canonical] || SUBCATEGORIES_BY_CATEGORY.all;
}
