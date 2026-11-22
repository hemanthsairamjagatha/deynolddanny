import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  $cartItems,
  $isCartOpen,
  $totalCount,
  $subtotalNum,
  $formattedSubtotal,
  $appliedCoupon,
  $discountNum,
  $totalPayableNum,
  applyCoupon,
  removeCoupon,
  closeCart,
  incrementQuantity,
  decrementQuantity,
  updateQuantity,
  removeFromCart,
  initInspectListeners
} from '../store/cart.store';
import { fetchStorefrontConfigApi } from '../../checkout/api/checkout.api';
import { validateCouponApi, fetchActiveCouponsApi } from '../api/cart.api';
import { ecommerceConfig } from '../../../config/ecommerce.config';
import {
  $fxSnapshot,
  $selectedCountry,
  formatInrAmount,
  formatInrDisplayString,
  getActiveMarket,
} from '../../../lib/currency/currency.store';

export const CartDrawer: React.FC = () => {
  const items = useStore($cartItems);
  const isOpen = useStore($isCartOpen);
  const count = useStore($totalCount);
  const subtotalNum = useStore($subtotalNum);
  const formattedSubtotal = useStore($formattedSubtotal);
  const appliedCoupon = useStore($appliedCoupon);
  const discountNum = useStore($discountNum);
  const totalPayableNum = useStore($totalPayableNum);
  const selectedCountry = useStore($selectedCountry);
  const fx = useStore($fxSnapshot);
  const activeMarket = getActiveMarket(selectedCountry, fx);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState<number>(
    ecommerceConfig.freeShippingThreshold,
  );
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');
  const [activePromos, setActivePromos] = useState<Array<{ code: string; benefit: string; minOrderPaise: number }>>([]);

  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    initInspectListeners();
    fetchStorefrontConfigApi()
      .then((res) => {
        if (res.success && res.data && res.data.freeShippingThresholdPaise >= 0) {
          setFreeShippingThreshold(Math.round(res.data.freeShippingThresholdPaise / 100));
        }
      })
      .catch(() => {});

    fetchActiveCouponsApi()
      .then((res) => {
        if (res.success && res.data?.items) {
          setActivePromos(res.data.items);
        }
      })
      .catch(() => {});
  }, []);

  const handleApplyCoupon = async (codeToApply?: string) => {
    const code = (codeToApply || couponCodeInput).trim().toUpperCase();
    if (!code) return;
    setCouponBusy(true);
    setCouponError('');
    setCouponSuccess('');
    try {
      const subtotalPaise = Math.round(subtotalNum * 100);
      const res = await validateCouponApi(code, subtotalPaise);
      if (res.success && res.data && res.data.valid) {
        applyCoupon({
          code: res.data.code || code,
          discountType: res.data.discountType || 'fixed_amount',
          discountValue: res.data.discountValue || 0,
          discountPaise: res.data.discountPaise || 0,
          discountNum: Math.round((res.data.discountPaise || 0) / 100),
          maxDiscountPaise: res.data.maxDiscountPaise,
          minOrderPaise: res.data.minOrderPaise,
        });
        setCouponSuccess(`Privilege coupon ${res.data.code || code} applied!`);
        setCouponCodeInput('');
      } else {
        setCouponError(res.data?.error || res.error?.message || 'Invalid promotional code');
      }
    } catch {
      setCouponError('Unable to apply coupon. Please try again.');
    } finally {
      setCouponBusy(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCart();
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const openClasses = isOpen ? 'is-open is-visible' : '';
  const qualifiedFreeShipping = items.length > 0 && subtotalNum >= freeShippingThreshold;
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotalNum);
  const progressPct =
    freeShippingThreshold > 0
      ? Math.min(100, Math.round((subtotalNum / freeShippingThreshold) * 100))
      : 100;

  return (
    <>
      {/* Backdrop overlay */}
      <div
        className={`cart-backdrop ${openClasses}`}
        id="cart-backdrop"
        aria-hidden={!isOpen}
        onClick={closeCart}
      />

      {/* Cart Drawer Slide-over */}
      <aside
        ref={drawerRef}
        className={`cart-drawer text-colors-default background-colors-default ${openClasses}`}
        id="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Cart"
        aria-hidden={!isOpen}
      >
        <div className="cart-drawer-inner">
          {/* Top Row: Dismiss / Close Long Arrow */}
          <div className="cart-drawer-header">
            <button
              ref={closeBtnRef}
              type="button"
              className="cart-drawer-close"
              id="cart-drawer-close"
              aria-label="Close cart drawer"
              onClick={closeCart}
            >
              <svg
                width="72"
                height="34"
                viewBox="0 0 72 34"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path id="cart-close-line" className="cart-close-line" d="M0 16.865H71.21" />
                <path
                  id="cart-close-arrow"
                  className="cart-close-arrow"
                  d="M55.44 0C58.5 7.5 64 13.5 71.21 16.865C64 20.2 58.5 26.2 55.44 33.73"
                  fill="none"
                />
              </svg>
            </button>
          </div>

          {/* Main Title Container */}
          <div className="cart-drawer__head cart-drawer-title-wrap font-montserrat" id="cart-drawer-head">
            <p className="cart-drawer-title cart-drawer__title h2 font-montserrat" id="cart-drawer-heading">
              {count > 0 ? `My Cart ( ${count} )` : 'My Cart'}
            </p>
          </div>

          {/* Empty State Divider (Only visible when empty) */}
          {items.length === 0 && (
            <div className="cart-drawer-divider" id="cart-drawer-divider" />
          )}

          {/* Main Drawer Body Container */}
          <div
            id="CartDrawer-Body"
            className="cart-drawer__body cart-drawer_body--pb-none cart-drawer-content"
          >
            {items.length === 0 ? (
              /* Empty State */
              <div className="cart-empty-state" id="cart-empty-state">
                <p className="cart-empty-text">Your Cart Is Empty</p>
                <button
                  type="button"
                  className="cart-continue-btn"
                  id="cart-continue-btn"
                  onClick={closeCart}
                >
                  continue shopping
                </button>
              </div>
            ) : (
              /* Populated State */
              <div className="cart-items-wrap" id="cart-items-wrap">
                <ul className="cart-items-list" id="cart-items-list">
                  {items.map((item, index) => (
                    <li className="cart-item" key={`${item.id}-${item.size}-${index}`}>
                      <img
                        src={item.img}
                        alt={item.title}
                        className="cart-item-img"
                        loading="lazy"
                      />
                      <div className="cart-item__details cart-item-details font-montserrat">
                        <div className="cart-item-title-row">
                          <p className="cart-item-title font-montserrat">{item.title}</p>
                        </div>
                        <dl className="cart-item-size font-montserrat">
                          <dt>SIZE:</dt>
                          <dd>{item.size}</dd>
                          {item.color && (
                            <>
                              <dt className="ml-2">COLOR:</dt>
                              <dd>{item.color}</dd>
                            </>
                          )}
                        </dl>
                        <div className="cart-item-price font-montserrat">
                          {formatInrDisplayString(item.price, selectedCountry, fx)}
                        </div>
                        <div className="cart-item__quantity">
                          <div className="quantity cart-qty-box">
                            <button
                              type="button"
                              className="quantity__button cart-qty-btn cart-qty-minus"
                              name="minus"
                              aria-label="Decrease button"
                              onClick={() => decrementQuantity(index)}
                            >
                              &minus;
                            </button>
                            <input
                              type="number"
                              className="quantity__input"
                              id={`ProductQuantity-${index + 1}-`}
                              name="updates[]"
                              value={item.qty}
                              min="0"
                              aria-label="Quantity:"
                              onChange={e => {
                                const val = parseInt(e.target.value, 10);
                                updateQuantity(index, isNaN(val) ? 0 : val);
                              }}
                            />
                            <button
                              type="button"
                              className="quantity__button cart-qty-btn cart-qty-plus"
                              name="plus"
                              aria-label="Increase button"
                              onClick={() => incrementQuantity(index)}
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="cart-remove-button">
                          <button
                            type="button"
                            className="button button--tertiary cart-item-remove"
                            aria-label={`Remove ${item.title} from bag`}
                            onClick={() => removeFromCart(index)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sticky Summary Wrapper */}
          <div
            className="cart-drawer__summary cart-drawer__summary--sticky cart-drawer__footer cart-drawer-footer"
            id="cart-drawer-footer"
          >
            <div id="cart-summary" className="cart-summary">
              {items.length > 0 && (
                <div className="shipping-bar progress-bar cart-drawer__bar">
                  <p className="progress-bar__text h6">
                    {qualifiedFreeShipping
                      ? 'Complimentary express delivery unlocked'
                      : `Add ${formatInrAmount(remainingForFreeShipping, selectedCountry, fx)} more for complimentary express delivery`}
                  </p>
                  <div className="progress-bar__progress">
                    <span
                      className="progress-bar__progress-inner"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}
              <div className="cart-drawer__summary-total h4">
                <span>Subtotal:</span>
                <span className="cart-subtotal-val" id="cart-subtotal-val">
                  {items.length === 0
                    ? `${formatInrAmount(0, selectedCountry, fx)} ${activeMarket.currency}`
                    : activeMarket.currency === 'INR'
                      ? formattedSubtotal
                      : `${formatInrAmount(subtotalNum, selectedCountry, fx)} ${activeMarket.currency}`}
                </span>
              </div>
              {/* Promotional Privilege Code Section */}
              {items.length > 0 && (
                <div className="py-2.5 my-2 border-y border-neutral-100">
                  {appliedCoupon ? (
                    <div className="flex items-center justify-between bg-gold-50/60 border border-gold-200/80 px-3 py-2 rounded text-xs text-neutral-900">
                      <div className="flex items-center gap-1.5 font-medium">
                        <span className="text-gold-700 font-mono font-bold tracking-wider">{appliedCoupon.code}</span>
                        <span className="text-emerald-700">(-{formatInrAmount(discountNum, selectedCountry, fx)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={removeCoupon}
                        className="text-[10px] tracking-wider uppercase text-neutral-500 hover:text-red-700 underline font-mono"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleApplyCoupon();
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={couponCodeInput}
                          onChange={(e) => setCouponCodeInput(e.target.value)}
                          placeholder="PROMO / PRIVILEGE CODE"
                          className="flex-1 text-xs uppercase tracking-wider px-3 py-2 border border-neutral-300 rounded focus:border-neutral-900 focus:outline-none placeholder:text-neutral-400 font-mono"
                          disabled={couponBusy}
                        />
                        <button
                          type="submit"
                          disabled={couponBusy || !couponCodeInput.trim()}
                          className="px-3 py-2 bg-neutral-900 text-white text-xs font-medium tracking-wider uppercase rounded hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          {couponBusy ? '...' : 'Apply'}
                        </button>
                      </form>
                      {activePromos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 items-center pt-1">
                          <span className="text-[10px] tracking-wider uppercase text-neutral-400 font-mono">Available:</span>
                          {activePromos.map((p) => (
                            <button
                              key={p.code}
                              type="button"
                              onClick={() => handleApplyCoupon(p.code)}
                              className="inline-flex items-center gap-1 text-[10px] font-mono tracking-wider font-semibold px-2 py-0.5 bg-neutral-100 hover:bg-gold-50 hover:border-gold-300 border border-neutral-200 rounded text-neutral-700 transition-colors"
                            >
                              <span>{p.code}</span>
                              <span className="text-neutral-500 font-normal">({p.benefit})</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {couponError && <p className="text-[11px] text-red-600 mt-1">{couponError}</p>}
                      {couponSuccess && <p className="text-[11px] text-emerald-600 mt-1">{couponSuccess}</p>}
                    </div>
                  )}
                </div>
              )}
              {discountNum > 0 && (
                <div className="flex items-center justify-between text-xs text-emerald-700 py-1">
                  <span>Privilege Discount ({appliedCoupon?.code}):</span>
                  <span className="font-medium font-mono">-{formatInrAmount(discountNum, selectedCountry, fx)}</span>
                </div>
              )}
              {discountNum > 0 && (
                <div className="flex items-center justify-between font-serif text-sm font-semibold text-neutral-900 border-t border-neutral-100 pt-1.5">
                  <span>Total Payable:</span>
                  <span className="font-mono">{formatInrAmount(totalPayableNum, selectedCountry, fx)} {activeMarket.currency}</span>
                </div>
              )}
              <div className="cart-drawer__summary-actions">
                <button
                  type="button"
                  className="button button--filled button--lowercase button--full cart-checkout-btn"
                  id="cart-checkout-btn"
                  aria-label="checkout button"
                  onClick={e => {
                    e.preventDefault();
                    if (items.length === 0) return;
                    closeCart();
                    window.location.href = '/checkout';
                  }}
                >
                  checkout
                </button>
                <a
                  href="/cart"
                  className="button button--outlined button--lowercase button--full cart-view-cart-btn"
                  id="cart-view-cart-btn"
                  role="link"
                  aria-label="view cart"
                  onClick={() => {
                    closeCart();
                  }}
                >
                  view cart
                </a>
              </div>
              <p className="cart-drawer__summary-tax center">Tax included</p>
              <div className="pt-2 text-center text-[10px] uppercase tracking-[0.16em] font-mono text-neutral-400">
                <span>🔒 256-Bit SSL Encrypted · UPI &amp; Cards Accepted</span>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default CartDrawer;

