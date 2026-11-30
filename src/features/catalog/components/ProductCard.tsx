import React, { useState, useRef, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import type { ProductCardData } from '../types/product.types';
import { addToCart, openCart } from '../../cart/store/cart.store';
import { WishlistButton } from '../../wishlist/components/WishlistButton';
import { $fxSnapshot, $selectedCountry, formatInrAmount, getActiveMarket } from '../../../lib/currency/currency.store';

export type ProductCardSectionContext = 'bestsellers' | 'new-arrivals' | 'general';

interface ProductCardProps {
  product: ProductCardData;
  isModelView?: boolean;
  preferredColorName?: string;
  sectionContext?: ProductCardSectionContext;
}

function parseDisplayPriceNum(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isModelView = true,
  preferredColorName,
  sectionContext = 'general',
}) => {
  const selectedCountry = useStore($selectedCountry);
  const fx = useStore($fxSnapshot);
  const activeMarket = getActiveMarket(selectedCountry, fx);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [isSizePickerOpen, setIsSizePickerOpen] = useState<boolean>(false);
  const [selectedColorIndex, setSelectedColorIndex] = useState<number>(0);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [dragOffsetPx, setDragOffsetPx] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const hasUserNavigated = useRef<boolean>(false);
  const didDrag = useRef<boolean>(false);
  const pointerActive = useRef<boolean>(false);
  const pointerStartX = useRef<number | null>(null);
  const pointerStartY = useRef<number | null>(null);
  const isScrollbarDragging = useRef<boolean>(false);
  const imageLinkRef = useRef<HTMLAnchorElement>(null);
  const scrollbarRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const sizesRef = useRef<HTMLDivElement>(null);

  const colors = product.colors && product.colors.length > 0
    ? product.colors
    : [
        { name: 'Charcoal', hex: '#36454F' },
        { name: 'Camel', hex: '#C19A6B' }
      ];

  useEffect(() => {
    if (!preferredColorName || preferredColorName === 'all') return;
    const matchIdx = colors.findIndex(
      (c) => c.name.toLowerCase() === preferredColorName.toLowerCase(),
    );
    if (matchIdx >= 0) {
      setSelectedColorIndex(matchIdx);
    }
  }, [preferredColorName, product.id]);

  const safeColorIdx = selectedColorIndex < colors.length ? selectedColorIndex : 0;
  const activeColor = colors[safeColorIdx] || colors[0];
  const productHref = product.id
    ? `/products/${encodeURIComponent(product.id)}`
    : product.link || (product.slug ? `/products/${product.slug}` : '#');

  // Variants matching active colour
  const colorVariants = (product.variants || []).filter(
    (v) => !activeColor?.name || v.colorName?.toLowerCase() === activeColor.name.toLowerCase(),
  );

  const findSizeVariant = (sizeLabel: string) =>
    colorVariants.find((v) => v.size.toLowerCase() === sizeLabel.toLowerCase()) ||
    product.variants?.find((v) => v.size.toLowerCase() === sizeLabel.toLowerCase());

  const activeSizeVariant = selectedSize ? findSizeVariant(selectedSize) : undefined;

  // Dynamic Price shift: Selected Size+Colour variant -> Selected Colour price -> Base product price
  const colorMinPriceNum =
    activeColor?.priceNum ??
    (colorVariants.length > 0
      ? Math.min(
          ...colorVariants.map((v) =>
            typeof v.priceNum === 'number'
              ? v.priceNum
              : typeof v.pricePaise === 'number'
                ? v.pricePaise / 100
                : product.priceNum,
          ),
        )
      : product.priceNum);

  const effectivePriceNum =
    activeSizeVariant?.priceNum ??
    (typeof activeSizeVariant?.pricePaise === 'number' ? activeSizeVariant.pricePaise / 100 : undefined) ??
    colorMinPriceNum ??
    product.priceNum;

  const effectivePriceDisplay =
    activeSizeVariant?.price ||
    activeColor?.price ||
    `₹ ${effectivePriceNum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Live Inventory State from active colour variants & overall product
  const isColorOutOfStock =
    colorVariants.length > 0 &&
    colorVariants.every((v) => v.inStock === false || (typeof v.availableStock === 'number' && v.availableStock <= 0));

  const isProductOutOfStock =
    (product.variants &&
      product.variants.length > 0 &&
      product.variants.every((v) => v.inStock === false || (typeof v.availableStock === 'number' && v.availableStock <= 0))) ||
    product.inStock === false;

  const totalAvailableStock =
    colorVariants.length > 0
      ? colorVariants.reduce((sum, v) => sum + (typeof v.availableStock === 'number' ? v.availableStock : v.inStock !== false ? 10 : 0), 0)
      : (product.availableStock ?? (product.inStock !== false ? 10 : 0));

  const isLowStock = !isColorOutOfStock && !isProductOutOfStock && totalAvailableStock > 0 && totalAvailableStock <= 5;

  // Context-aware pill tags matching reference style:
  // - White pill: "New arrival" / "Best seller" / custom editorial tag
  //   (suppressed inside its own matching section, e.g. no "Best seller" inside Best Sellers, no "New arrival" inside New Arrivals)
  // - Black bold pill: "XX% off" whenever product/color/variant has an active compare-at discount
  const sectionGroupLower = (
    product.sectionGroup ||
    (product as unknown as { section_group?: string }).section_group ||
    ''
  ).toLowerCase();
  const rawBadge = (product.badge || '').trim();
  const rawTag = (product.tag || '').trim();

  const isBestSellerBadge = /^best[\s-]*sellers?$/i.test(rawBadge);
  const isNewArrivalBadge = /^new(\s+(arrivals?|in))?$/i.test(rawBadge);
  const isSoldOutBadge = /^sold[\s-]*out$/i.test(rawBadge);
  const badgeOffMatch = rawBadge.match(/^(\d{1,2})\s*%\s*off$/i);

  const isBestSellerProduct =
    sectionGroupLower === 'mastery' ||
    sectionGroupLower === 'best_sellers' ||
    sectionGroupLower === 'bestsellers' ||
    isBestSellerBadge ||
    /^best[\s-]*sellers?$/i.test(rawTag);

  const isNewArrivalProduct =
    sectionGroupLower === 'style_space' ||
    sectionGroupLower === 'new-arrival' ||
    sectionGroupLower === 'new_arrival' ||
    sectionGroupLower === 'new-arrivals' ||
    isNewArrivalBadge ||
    /^new(\s+(arrivals?|in))?$/i.test(rawTag);

  const compareNum =
    (typeof activeSizeVariant?.comparePaise === 'number' && activeSizeVariant.comparePaise > 0
      ? activeSizeVariant.comparePaise / 100
      : null) ??
    parseDisplayPriceNum(activeSizeVariant?.comparePrice) ??
    (typeof activeColor?.comparePaise === 'number' && activeColor.comparePaise > 0
      ? activeColor.comparePaise / 100
      : null) ??
    parseDisplayPriceNum(activeColor?.comparePrice) ??
    (typeof product.comparePaise === 'number' && product.comparePaise > 0
      ? product.comparePaise / 100
      : null) ??
    parseDisplayPriceNum(product.comparePrice);

  let discountPercent: number | null = null;
  if (compareNum && effectivePriceNum > 0 && compareNum > effectivePriceNum) {
    const computed = Math.round(((compareNum - effectivePriceNum) / compareNum) * 100);
    if (computed >= 1 && computed < 100) {
      discountPercent = computed;
    }
  } else if (badgeOffMatch) {
    const parsedOff = Number.parseInt(badgeOffMatch[1], 10);
    if (parsedOff >= 1 && parsedOff < 100) {
      discountPercent = parsedOff;
    }
  }

  let statusPillLabel: string | null = null;
  if (isNewArrivalProduct && sectionContext !== 'new-arrivals') {
    statusPillLabel = 'New arrival';
  } else if (isBestSellerProduct && sectionContext !== 'bestsellers') {
    statusPillLabel = 'Best seller';
  } else if (rawBadge && !isBestSellerBadge && !isNewArrivalBadge && !isSoldOutBadge && !badgeOffMatch) {
    statusPillLabel = rawBadge;
  }

  // Dynamic Image shift for the selected colour swatch (supports 1 image, 2 front/back model views, or full galleries)
  const colorPrimaryImg =
    activeColor?.img ||
    activeColor?.images?.[0] ||
    (safeColorIdx > 0 && product.images && product.images[safeColorIdx % product.images.length]) ||
    product.defaultImg ||
    product.images?.[0] ||
    '';
  const colorSecondaryImg =
    activeColor?.hoverImg ||
    activeColor?.images?.[1] ||
    (safeColorIdx > 0 ? product.defaultImg : product.hoverImg || product.images?.[1]) ||
    colorPrimaryImg;

  const cardImages = React.useMemo(() => {
    const rawList = (
      (activeColor?.images && activeColor.images.length > 0 ? activeColor.images : null) ||
      (product.images && product.images.length > 0 ? product.images : null) ||
      [colorPrimaryImg, colorSecondaryImg]
    ).filter((url): url is string => Boolean(url && typeof url === 'string' && url.trim().length > 0));

    const dedupedAll = Array.from(new Set(rawList));
    if (dedupedAll.length === 0) {
      return [colorPrimaryImg || product.defaultImg || ''];
    }

    // Explicit or inferred tagging between Normal (garment/flat) vs Model view photos
    const explicitNormal = (activeColor?.normalImages ?? product.normalImages ?? []).filter(Boolean);
    const explicitModel = (activeColor?.modelImages ?? product.modelImages ?? []).filter(Boolean);

    const isNormalUrl = (url: string) => {
      if (explicitNormal.includes(url)) return true;
      if (explicitModel.includes(url)) return false;
      if (colorSecondaryImg && url === colorSecondaryImg && url !== colorPrimaryImg) return true;
      if (product.hoverImg && url === product.hoverImg && url !== product.defaultImg) return true;
      return /normal|garment|flat|product/i.test(url) && !/model/i.test(url);
    };

    const isModelUrl = (url: string) => {
      if (explicitModel.includes(url)) return true;
      if (explicitNormal.includes(url)) return false;
      if (colorPrimaryImg && url === colorPrimaryImg) return true;
      if (product.defaultImg && url === product.defaultImg) return true;
      return /model/i.test(url);
    };

    const normalGroup: string[] = [];
    const modelGroup: string[] = [];
    const uncategorized: string[] = [];

    for (const url of dedupedAll) {
      if (isNormalUrl(url)) {
        normalGroup.push(url);
      } else if (isModelUrl(url)) {
        modelGroup.push(url);
      } else {
        uncategorized.push(url);
      }
    }

    // Ensure leading photo matches the designated primary for its mode
    if (colorSecondaryImg && normalGroup.includes(colorSecondaryImg)) {
      const idx = normalGroup.indexOf(colorSecondaryImg);
      if (idx > 0) {
        normalGroup.splice(idx, 1);
        normalGroup.unshift(colorSecondaryImg);
      }
    }
    if (colorPrimaryImg && modelGroup.includes(colorPrimaryImg)) {
      const idx = modelGroup.indexOf(colorPrimaryImg);
      if (idx > 0) {
        modelGroup.splice(idx, 1);
        modelGroup.unshift(colorPrimaryImg);
      }
    }

    // Normal View: ALL normal view photos complete first; only once exhausted do model photos appear.
    // Model View: ALL model photos complete first; only once exhausted do normal photos appear.
    if (!isModelView) {
      const ordered = [...normalGroup, ...modelGroup, ...uncategorized];
      return Array.from(new Set(ordered));
    } else {
      const ordered = [...modelGroup, ...normalGroup, ...uncategorized];
      return Array.from(new Set(ordered));
    }
  }, [
    activeColor,
    product.images,
    product.normalImages,
    product.modelImages,
    colorPrimaryImg,
    colorSecondaryImg,
    isModelView,
    product.defaultImg,
    product.hoverImg,
  ]);

  // Reset active image index whenever color, model view, or product changes
  useEffect(() => {
    setActiveImageIndex(0);
    setDragOffsetPx(0);
    setIsDragging(false);
    hasUserNavigated.current = false;
  }, [safeColorIdx, isModelView, product.id]);

  const handleMouseEnter = () => {
    if (cardImages.length > 1 && !hasUserNavigated.current && !isDragging && !isScrollbarDragging.current) {
      setActiveImageIndex(1);
    }
  };

  const handleMouseLeave = () => {
    if (pointerActive.current || isDragging || isScrollbarDragging.current) return;
    hasUserNavigated.current = false;
    if (cardImages.length > 1) {
      setActiveImageIndex(0);
    }
  };

  const handlePrevImage = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (cardImages.length <= 1) return;
    hasUserNavigated.current = true;
    setDragOffsetPx(0);
    setIsDragging(false);
    setActiveImageIndex((prev) => (prev - 1 + cardImages.length) % cardImages.length);
  };

  const handleNextImage = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (cardImages.length <= 1) return;
    hasUserNavigated.current = true;
    setDragOffsetPx(0);
    setIsDragging(false);
    setActiveImageIndex((prev) => (prev + 1) % cardImages.length);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (cardImages.length <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerStartX.current = e.clientX;
    pointerStartY.current = e.clientY;
    pointerActive.current = true;
    didDrag.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (!pointerActive.current || pointerStartX.current === null || pointerStartY.current === null) return;
    const dx = e.clientX - pointerStartX.current;
    const dy = e.clientY - pointerStartY.current;

    if (!isDragging) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        pointerActive.current = false;
        return;
      }
      setIsDragging(true);
      didDrag.current = true;
      hasUserNavigated.current = true;
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic/unsupported pointers
      }
    }

    const isAtFirst = activeImageIndex === 0 && dx > 0;
    const isAtLast = activeImageIndex === cardImages.length - 1 && dx < 0;
    const boundedDx = isAtFirst || isAtLast ? dx * 0.22 : dx;
    setDragOffsetPx(boundedDx);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (!pointerActive.current) return;
    pointerActive.current = false;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failures
    }

    if (isDragging) {
      const containerWidth = imageLinkRef.current?.clientWidth || 300;
      const swipeThreshold = Math.min(48, containerWidth * 0.16);
      if (dragOffsetPx < -swipeThreshold && activeImageIndex < cardImages.length - 1) {
        setActiveImageIndex((prev) => Math.min(cardImages.length - 1, prev + 1));
      } else if (dragOffsetPx > swipeThreshold && activeImageIndex > 0) {
        setActiveImageIndex((prev) => Math.max(0, prev - 1));
      }
      setIsDragging(false);
      setDragOffsetPx(0);
    }

    pointerStartX.current = null;
    pointerStartY.current = null;

    if (didDrag.current) {
      window.setTimeout(() => {
        didDrag.current = false;
      }, 0);
    }
  };

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (didDrag.current) {
      e.preventDefault();
      didDrag.current = false;
    }
  };

  const updateSlideFromScrollbarX = (clientX: number) => {
    const el = scrollbarRef.current;
    if (!el || cardImages.length <= 1) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const targetIdx = Math.floor(ratio * cardImages.length);
    hasUserNavigated.current = true;
    setDragOffsetPx(0);
    setIsDragging(false);
    setActiveImageIndex(targetIdx);
  };

  const handleScrollbarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardImages.length <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    isScrollbarDragging.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture failures
    }
    updateSlideFromScrollbarX(e.clientX);
  };

  const handleScrollbarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrollbarDragging.current) return;
    e.preventDefault();
    e.stopPropagation();
    updateSlideFromScrollbarX(e.clientX);
  };

  const handleScrollbarPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrollbarDragging.current) return;
    e.preventDefault();
    e.stopPropagation();
    isScrollbarDragging.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failures
    }
  };

  const containerWidthForDrag = imageLinkRef.current?.clientWidth || 300;
  const scrollbarSlidePos = Math.max(
    0,
    Math.min(cardImages.length - 1, activeImageIndex - dragOffsetPx / containerWidthForDrag),
  );

  // Close size picker on outside click (clicking anywhere outside the sizes strip)
  useEffect(() => {
    if (!isSizePickerOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (sizesRef.current && !sizesRef.current.contains(e.target as Node)) {
        setIsSizePickerOpen(false);
      }
    };
    const timer = setTimeout(() => {
      document.addEventListener('click', handleOutsideClick);
    }, 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleOutsideClick);
    };
  }, [isSizePickerOpen]);

  const handleToggleSizePicker = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSizePickerOpen(prev => !prev);
  };

  const handleSizeSelect = (e: React.MouseEvent, size: string) => {
    e.preventDefault();
    e.stopPropagation();
    const matchedVariant = findSizeVariant(size);
    if (matchedVariant && matchedVariant.inStock === false) return;

    setSelectedSize(size);
    setIsSizePickerOpen(false);

    const chosenPriceNum =
      matchedVariant?.priceNum ??
      (typeof matchedVariant?.pricePaise === 'number' ? matchedVariant.pricePaise / 100 : undefined) ??
      effectivePriceNum;
    const chosenPriceStr =
      matchedVariant?.price ||
      `₹ ${chosenPriceNum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    addToCart({
      id: product.id,
      slug: product.slug,
      title: product.title,
      price: chosenPriceStr,
      priceNum: chosenPriceNum,
      size: size,
      color: activeColor?.name,
      variantId: matchedVariant?.id,
      img: cardImages[activeImageIndex] || colorPrimaryImg
    });
    openCart();
  };

  return (
    <div
      ref={cardRef}
      className={`mastery-product-card ${isSizePickerOpen ? 'is-size-picker-open' : ''}`}
      data-product-id={product.id}
      data-selected-size={selectedSize || ''}
      data-selected-color={activeColor?.name || ''}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="mastery-image-box mastery-card-media">
        {!isColorOutOfStock && !isProductOutOfStock && (isLowStock || statusPillLabel || discountPercent !== null) && (
          <div className="absolute top-2.5 left-2.5 z-[3] flex flex-col items-start gap-1.5 pointer-events-none select-none">
            {statusPillLabel && (
              <span className="inline-flex items-center rounded-full bg-white/95 text-neutral-600 px-3 py-1 text-[11px] font-normal leading-none tracking-[0.01em] shadow-[0_1px_2px_rgba(0,0,0,0.06)] font-montserrat">
                {statusPillLabel}
              </span>
            )}
            {discountPercent !== null && (
              <span className="inline-flex items-center rounded-full bg-black text-white px-3 py-1 text-[11px] font-bold leading-none tracking-[0.01em] font-montserrat">
                {discountPercent}% off
              </span>
            )}
            {isLowStock && (
              <span className="inline-flex items-center rounded-full bg-amber-700 text-white px-3 py-1 text-[11px] font-semibold leading-none tracking-[0.01em] font-montserrat">
                {totalAvailableStock === 1 ? 'Last 1 left' : `Only ${totalAvailableStock} left`}
              </span>
            )}
          </div>
        )}

        {/* Wishlist Heart Button in Top-Right Corner */}
        <div className="absolute top-2.5 right-2.5 z-10">
          <WishlistButton
            item={{
              id: product.id,
              slug: product.slug,
              title: product.title,
              price: effectivePriceDisplay,
              priceNum: effectivePriceNum,
              image: cardImages[activeImageIndex] || colorPrimaryImg,
              link: productHref
            }}
            className="w-[35.6px] h-[35.6px] min-w-[35.6px] min-h-[35.6px] p-[5px] flex items-center justify-center rounded-full bg-white/80 hover:bg-white text-neutral-600 hover:text-black shadow-xs transition-all"
            iconClassName="w-6 h-6 shrink-0"
          />
        </div>

        <a
          ref={imageLinkRef}
          href={productHref}
          className={`mastery-image-link mastery-img-link ${isDragging ? 'is-dragging' : ''}`}
          tabIndex={-1}
          draggable={false}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handleLinkClick}
        >
          <div
            className="product-card-slider-track"
            style={{
              display: 'flex',
              width: `${cardImages.length * 100}%`,
              height: '100%',
              transform:
                dragOffsetPx !== 0
                  ? `translate3d(calc(-${(activeImageIndex * 100) / cardImages.length}% + ${dragOffsetPx}px), 0, 0)`
                  : `translate3d(-${(activeImageIndex * 100) / cardImages.length}%, 0, 0)`,
              transition: isDragging ? 'none' : 'transform 0.42s cubic-bezier(0.25, 1, 0.5, 1)',
              willChange: 'transform',
            }}
          >
            {cardImages.map((imgSrc, idx) => (
              <div
                key={`${imgSrc}-${idx}`}
                className="product-card-slide"
                style={{
                  flex: `0 0 ${100 / cardImages.length}%`,
                  width: `${100 / cardImages.length}%`,
                  height: '100%',
                  position: 'relative',
                  overflow: 'hidden',
                  aspectRatio: '4 / 5',
                }}
              >
                {/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(imgSrc) ? (
                  <video
                    src={imgSrc}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className={`mastery-product-img product-item__image ${idx === 0 ? 'default-img product-item__primary-image' : ''}`}
                    style={{ width: '100%', height: '100%', aspectRatio: '4 / 5', objectFit: 'cover', objectPosition: 'top center' }}
                  />
                ) : (
                  <img
                    src={imgSrc}
                    alt={`${product.title}${activeColor?.name ? ` - ${activeColor.name}` : ''} - View ${idx + 1}`}
                    width={600}
                    height={800}
                    decoding="async"
                    draggable={false}
                    className={`mastery-product-img product-item__image ${idx === 0 ? 'default-img product-item__primary-image' : ''}`}
                    loading="lazy"
                    style={{ width: '100%', height: '100%', aspectRatio: '4 / 5', objectFit: 'cover', objectPosition: 'top center' }}
                  />
                )}
              </div>
            ))}
          </div>
        </a>

        {/* Navigation Buttons & Bottom Swiper Scrollbar (visible when > 1 image) */}
        {cardImages.length > 1 && (
          <>
            <button
              type="button"
              className="product-card-nav-btn product-card-nav-prev"
              aria-label={`Previous image for ${product.title}`}
              title="Previous image"
              onClick={handlePrevImage}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                className="product-card-nav-icon"
                aria-hidden="true"
              >
                <path
                  d="M15 5L8 12L15 19"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <button
              type="button"
              className="product-card-nav-btn product-card-nav-next"
              aria-label={`Next image for ${product.title}`}
              title="Next image"
              onClick={handleNextImage}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                className="product-card-nav-icon"
                aria-hidden="true"
              >
                <path
                  d="M9 5L16 12L9 19"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <div
              ref={scrollbarRef}
              className="swiper-scrollbar swiper-scrollbar-horizontal"
              onPointerDown={handleScrollbarPointerDown}
              onPointerMove={handleScrollbarPointerMove}
              onPointerUp={handleScrollbarPointerUp}
              onPointerCancel={handleScrollbarPointerUp}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <div
                className="swiper-scrollbar-drag"
                style={{
                  width: `${100 / cardImages.length}%`,
                  transform: `translate3d(${scrollbarSlidePos * 100}%, 0, 0)`,
                  transition: isDragging ? 'none' : 'transform 0.42s cubic-bezier(0.25, 1, 0.5, 1)',
                }}
              />
            </div>
          </>
        )}

        {/* Quick Form Container: Cart symbol has 10px padding; when sizes open, cart is invisible & sizes spread horizontally across entire image */}
        <div className={`product-item__quick-form ${isSizePickerOpen ? 'is-expanded' : ''}`}>
          {/* Quick Sizes Strip spreads across entire image horizontally */}
          <div
            ref={sizesRef}
            className={`product-item__quick-sizes ${isSizePickerOpen ? 'is-open' : ''}`}
            role="group"
            aria-label="Available Sizes"
          >
            {(product.sizes || []).map(size => {
              const sizeVar = findSizeVariant(size);
              const outOfStock = sizeVar
                ? sizeVar.inStock === false || (typeof sizeVar.availableStock === 'number' && sizeVar.availableStock <= 0)
                : false;
              const isVarLowStock =
                sizeVar && typeof sizeVar.availableStock === 'number' && sizeVar.availableStock > 0 && sizeVar.availableStock <= 5;
              const sizePriceNum =
                sizeVar?.priceNum ??
                (typeof sizeVar?.pricePaise === 'number' ? sizeVar.pricePaise / 100 : undefined);
              const hasDiffSizePrice =
                typeof sizePriceNum === 'number' && Math.abs(sizePriceNum - colorMinPriceNum) > 0.01;
              return (
                <button
                  key={size}
                  type="button"
                  disabled={outOfStock}
                  title={
                    outOfStock
                      ? `${size} — Sold Out`
                      : isVarLowStock
                        ? `${size} — Only ${sizeVar.availableStock} Left`
                        : sizePriceNum
                          ? `${size} — ${formatInrAmount(sizePriceNum, selectedCountry, fx)}`
                          : size
                  }
                  className={`quick-size-btn ${selectedSize === size ? 'is-selected' : ''} ${outOfStock ? 'opacity-40 line-through cursor-not-allowed' : ''}`}
                  data-size={size}
                  aria-label={`Select Size ${size}`}
                  onClick={e => handleSizeSelect(e, size)}
                >
                  <span>{size}</span>
                  {hasDiffSizePrice && !outOfStock && (
                    <span className="block text-[9px] leading-none opacity-80 mt-0.5">
                      {formatInrAmount(sizePriceNum!, selectedCountry, fx)}
                    </span>
                  )}
                  {isVarLowStock && !outOfStock && !hasDiffSizePrice && (
                    <span className="block text-[8px] leading-none text-amber-700 font-medium mt-0.5">
                      {sizeVar.availableStock} left
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Buy / Add to Cart Tote Bag Button (Invisible when size picker is open) */}
          {!isSizePickerOpen && (
            <button
              type="button"
              disabled={isColorOutOfStock || isProductOutOfStock}
              className={`product-item__quick-buy-button hidden-tablet-and-up ${
                isColorOutOfStock || isProductOutOfStock ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''
              }`}
              aria-label={
                isColorOutOfStock || isProductOutOfStock
                  ? `${product.title} - Sold Out`
                  : 'Quick view'
              }
              aria-expanded={isSizePickerOpen}
              title={isColorOutOfStock || isProductOutOfStock ? 'Sold Out' : 'Quick view'}
              onClick={isColorOutOfStock || isProductOutOfStock ? undefined : handleToggleSizePicker}
            >
              <span className="loader-button__text">
                <span className="visually-hidden">Quick view</span>
                <svg
                  focusable="false"
                  width="24"
                  height="24"
                  className="icon icon--quick-buy-tote-bag"
                  fill="none"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M14 20H4L5 9H19L19.4545 14" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M20 16V24M16 20H24" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M15 6V6C15 4.34315 13.6569 3 12 3V3C10.3431 3 9 4.34315 9 6V6" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="mastery-info-box mastery-card-details product-item-meta font-montserrat">
        <h3 className="mastery-item-title font-montserrat">
          <a href={productHref} className="product-item-meta__title font-montserrat">{product.title}</a>
        </h3>

        <p className="mastery-item-price product-item-meta__price-list-container price-list font-montserrat flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5">
          <span className="price product-item-meta__price font-montserrat">
            {activeMarket.currency === 'INR' ? (
              <>
                <span className="currency-symbol price-currency font-montserrat">₹</span>
                <span className="price-val font-montserrat">
                  {effectivePriceNum.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  })}
                </span>
              </>
            ) : (
              <span className="price-val font-montserrat">
                {formatInrAmount(effectivePriceNum, selectedCountry, fx)}
              </span>
            )}
          </span>
          {compareNum !== null && compareNum > effectivePriceNum && (
            <span
              className="text-[12px] line-through text-neutral-400 font-normal font-montserrat"
              aria-label={`MRP ${formatInrAmount(compareNum, selectedCountry, fx)}`}
            >
              {formatInrAmount(compareNum, selectedCountry, fx)}
            </span>
          )}
        </p>

        {/* Color Swatch List Under Price */}
        <div className="product-item-meta__swatch-list color-swatch-list color-swatch-list--mini">
          {colors.map((color, idx) => (
            <div key={idx} className="color-swatch-list__item">
              <input
                type="radio"
                className="color-swatch__radio visually-hidden"
                name={`swatch-${product.id}`}
                id={`swatch-${product.id}-${idx}`}
                checked={safeColorIdx === idx}
                onChange={() => setSelectedColorIndex(idx)}
              />
              <label
                className={`color-swatch__item ${safeColorIdx === idx ? 'is-selected' : ''}`}
                htmlFor={`swatch-${product.id}-${idx}`}
                style={{ backgroundColor: color.hex }}
                title={
                  color.priceNum && color.priceNum !== product.priceNum
                    ? `${color.name} — ${formatInrAmount(color.priceNum, selectedCountry, fx)}`
                    : color.name
                }
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedColorIndex(idx);
                }}
              >
                <span className="visually-hidden">{color.name}</span>
              </label>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ProductCard;

