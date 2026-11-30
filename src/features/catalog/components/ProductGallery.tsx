import React, { useState, useRef, useEffect } from 'react';

/** A gallery media item is either an image URL (string) or a video URL object. */
export type GalleryMediaItem =
  | { kind: 'image'; url: string }
  | { kind: 'video'; url: string };

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
}

export function buildMediaItems(images: string[], videoUrl?: string | null): GalleryMediaItem[] {
  const items: GalleryMediaItem[] = [];
  // Video always goes first (position 0 = hero slot)
  if (videoUrl && videoUrl.trim()) {
    items.push({ kind: 'video', url: videoUrl.trim() });
  }
  for (const img of images) {
    if (!img) continue;
    if (isVideoUrl(img)) {
      items.push({ kind: 'video', url: img });
    } else {
      items.push({ kind: 'image', url: img });
    }
  }
  return items;
}

/** Auto-playing, muted, looping video cell for the gallery. */
const GalleryVideoCell: React.FC<{ url: string; className?: string }> = ({ url, className }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    // Respect reduced motion — pause but keep visible
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      el.pause();
      return;
    }
    el.play().catch(() => {
      // Autoplay blocked — video stays paused; that's acceptable
    });
  }, [url]);

  return (
    <video
      ref={videoRef}
      src={url}
      className={className}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
    />
  );
};

interface ProductGalleryProps {
  images: string[];
  title: string;
  videoUrl?: string | null;
  onOpenLightbox: (index: number) => void;
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({
  images,
  title,
  videoUrl,
  onOpenLightbox,
}) => {
  const [activeMobileIndex, setActiveMobileIndex] = useState(0);

  const mediaItems = buildMediaItems(images, videoUrl);

  if (mediaItems.length === 0) {
    return (
      <div className="w-full aspect-[1124/1546] bg-[#f5f3ee] flex items-center justify-center text-neutral-400">
        No media available
      </div>
    );
  }

  const handleMobileScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const scrollLeft = el.scrollLeft;
    const width = el.clientWidth;
    if (width > 0) {
      const index = Math.round(scrollLeft / width);
      setActiveMobileIndex(index);
    }
  };

  return (
    <div className="w-full">
      {/* ── Mobile Swipeable Carousel (< md) ── */}
      <div className="block md:hidden relative w-full">
        <div
          onScroll={handleMobileScroll}
          className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none scroll-smooth w-full"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {mediaItems.map((item, idx) => (
            <div
              key={idx}
              className="flex-shrink-0 w-full snap-center bg-[#f5f3ee] relative aspect-[1124/1546]"
              onClick={() => item.kind === 'image' && onOpenLightbox(idx)}
              style={{ cursor: item.kind === 'image' ? 'zoom-in' : 'default' }}
            >
              {item.kind === 'video' ? (
                <GalleryVideoCell
                  url={item.url}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <img
                  src={item.url}
                  alt={`${title} - view ${idx + 1}`}
                  className="w-full h-full object-cover object-center"
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  width={1124}
                  height={1546}
                />
              )}
            </div>
          ))}
        </div>

        {/* Floating Mobile Counter Badge */}
        {mediaItems.length > 1 && (
          <div className="absolute bottom-4 right-4 bg-black/60 backdrop-blur-sm text-white px-3 py-1 rounded-full text-[11px] font-mono tracking-wider">
            {activeMobileIndex + 1} / {mediaItems.length}
          </div>
        )}

        {/* Mobile Pagination Dots */}
        {mediaItems.length > 1 && (
          <div className="flex justify-center items-center gap-1.5 py-3">
            {mediaItems.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  activeMobileIndex === idx
                    ? 'w-6 bg-neutral-900'
                    : 'w-1.5 bg-neutral-300'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Desktop 2-Column Luxury Grid (>= md) ── */}
      <div className="hidden md:grid md:grid-cols-2 gap-0 w-full ProductGallery__product-gallery__grid">
        {mediaItems.map((item, idx) => (
          <div
            key={idx}
            onClick={() => item.kind === 'image' && onOpenLightbox(idx)}
            className={`group relative bg-[#f5f3ee] overflow-hidden aspect-[1124/1546] w-full ${
              item.kind === 'image' ? 'cursor-zoom-in' : ''
            }`}
          >
            {item.kind === 'video' ? (
              <GalleryVideoCell
                url={item.url}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <>
                <img
                  src={item.url}
                  alt={`${title} - view ${idx + 1}`}
                  className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.01]"
                  loading={idx < 2 ? 'eager' : 'lazy'}
                  width={1124}
                  height={1546}
                />
                {/* Subtle zoom hint on image hover */}
                <div className="absolute bottom-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-white/90 backdrop-blur-sm p-2 rounded-full shadow-sm text-neutral-800">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
                  </svg>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
