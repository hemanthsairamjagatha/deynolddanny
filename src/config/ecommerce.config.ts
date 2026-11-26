export interface EcommerceConfig {
  currencySymbol: string;
  currencyCode: string;
  locale: string;
  freeShippingThreshold: number;
  standardShippingRate: number;
}

export const ecommerceConfig: EcommerceConfig = {
  currencySymbol: '₹',
  currencyCode: 'INR',
  locale: 'en-IN',
  freeShippingThreshold: 1500,
  standardShippingRate: 0
};

export default ecommerceConfig;

