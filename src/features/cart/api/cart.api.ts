/**
 * src/features/cart/api/cart.api.ts
 *
 * Cart API operations connecting the storefront to the Cloudflare Worker Cart & Stock Engine.
 */

import { apiFetch } from '../../../lib/api/client';

export interface BackendCartItem {
  cartItemId?: string;
  id?: string;
  variantId: string;
  productId: string;
  title: string;
  size: string;
  color?: string;
  img?: string;
  imageUrl?: string;
  qty?: number;
  quantity?: number;
  price?: string;
  unitPriceFormatted?: string;
  priceNum?: number;
  pricePaise?: number;
  unitPricePaise?: number;
  totalPricePaise?: number;
  availableStock?: number;
}

export interface BackendCartSummary {
  itemCount?: number;
  subtotalPaise: number;
  subtotalNum?: number;
  subtotalFormatted: string;
  qualifiesFreeShipping?: boolean;
  shippingPaise?: number;
  shippingFormatted?: string;
  taxPaise?: number;
  taxFormatted?: string;
  totalPaise?: number;
  totalFormatted?: string;
  currency?: string;
}

export interface BackendCartResponse {
  items: BackendCartItem[];
  subtotalPaise?: number;
  subtotalNum?: number;
  subtotalFormatted?: string;
  qualifiesFreeShipping?: boolean;
  summary?: BackendCartSummary;
}

/**
 * Fetch current user / session cart from backend
 */
export async function getCartApi() {
  return apiFetch<BackendCartResponse>('/api/cart');
}

/**
 * Add item to backend cart
 */
export async function addToCartApi(variantId: string, quantity: number = 1) {
  return apiFetch<BackendCartResponse>('/api/cart/items', {
    method: 'POST',
    body: JSON.stringify({ variantId, quantity }),
  });
}

/**
 * Update quantity of item in backend cart
 */
export async function updateCartItemApi(itemId: string, quantity: number) {
  return apiFetch<BackendCartResponse>(`/api/cart/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  });
}

/**
 * Remove item from backend cart
 */
export async function removeCartItemApi(itemId: string) {
  return apiFetch<BackendCartResponse>(`/api/cart/items/${itemId}`, {
    method: 'DELETE',
  });
}

/**
 * Merge guest session cart into authenticated user cart
 */
export async function mergeCartApi(guestSessionId?: string) {
  return apiFetch<BackendCartResponse>('/api/cart/merge', {
    method: 'POST',
    body: JSON.stringify(guestSessionId ? { sessionId: guestSessionId } : {}),
  });
}

/**
 * Clear active server cart
 */
export async function clearCartApi() {
  return apiFetch<BackendCartResponse>('/api/cart', {
    method: 'DELETE',
  });
}

/**
 * Validate a promotional code against backend rules
 */
export async function validateCouponApi(
  code: string,
  cartSubtotalPaise: number,
) {
  return apiFetch<{
    valid: boolean;
    code?: string;
    discountType?: 'percentage' | 'fixed_amount';
    discountValue?: number;
    discountPaise?: number;
    discountFormatted?: string;
    maxDiscountPaise?: number | null;
    minOrderPaise?: number;
    minOrderFormatted?: string;
    error?: string;
  }>('/api/coupons/validate', {
    method: 'POST',
    body: JSON.stringify({ code: code.trim(), cartSubtotalPaise }),
    skipAuthRefresh: true,
  });
}

/**
 * Fetch active public promotional offers for the storefront
 */
export async function fetchActiveCouponsApi() {
  return apiFetch<{
    items: Array<{
      code: string;
      discountType: string;
      discountValue: number;
      minOrderPaise: number;
      minOrderFormatted: string;
      maxDiscountPaise: number | null;
      benefit: string;
    }>;
  }>('/api/coupons/active', { skipAuthRefresh: true });
}


