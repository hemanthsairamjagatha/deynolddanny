export interface NavItem {
  label: string;
  href: string;
}

export const primaryNavItems: NavItem[] = [
  { label: 'Collections', href: '/collections' },
  { label: 'New Arrivals', href: '/collections/new-arrivals' },
  { label: 'Best Sellers', href: '/collections/best-sellers' },
  { label: 'Shop by Category', href: '/categories' },
  { label: 'Men', href: '/categories/shirts' },
  { label: 'Women', href: '/categories/clothing' }
];

export const drawerCollectionsNavItems: NavItem[] = [
  { label: 'Collections', href: '/collections' },
  { label: 'New Arrivals', href: '/collections/new-arrivals' },
  { label: 'Best Sellers', href: '/collections/best-sellers' },
  { label: 'Shop by Category', href: '/categories' },
  { label: 'Men', href: '/categories/shirts' },
  { label: 'Women', href: '/categories/clothing' }
];

export const footerGetToKnowUs: NavItem[] = [
  { label: 'SEARCH', href: '/search' },
  { label: 'ABOUT US', href: '/#thread-of-mastery' },
  { label: 'CONTACT US', href: '/contact' }
];

export const footerCustomerCare: NavItem[] = [
  { label: 'TRACK YOUR ORDER', href: '/orders/track' },
  { label: 'RETURN AND EXCHANGE POLICY', href: '/legal/shipping-returns' },
  { label: 'PRIVACY POLICY', href: '/legal/privacy-policy' },
  { label: 'SHIPPING & DELIVERY', href: '/legal/shipping-returns' },
  { label: 'TERMS AND CONDITION', href: '/legal/terms' }
];

