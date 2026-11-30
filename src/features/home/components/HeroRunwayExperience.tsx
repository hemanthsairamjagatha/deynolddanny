import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { sanitizeStorefrontHref } from '../../../lib/storefront/live-cms';

export type HeroMediaMode = 'videos' | 'images' | 'hybrid';

export interface HeroVideoItem {
  url: string;
  poster?: string;
  title?: string;
}

export interface RunwayLook {
  code?: string;
  title?: string;
  subtitle?: string;
  image: string;
  ctaLabel?: string;
  ctaUrl?: string;
  focalX?: number;
  focalY?: number;
  startScale?: number;
  endScale?: number;
  videoStartSec?: number;
}

export interface HeroCmsPayload {
  heroMode?: HeroMediaMode;
  heroVideos?: HeroVideoItem[];
  slideDurationSec?: number;
  topbarLeft?: string;
  topbarRight?: string;
  eyebrow?: string;
  headline?: string;
  description?: string;
  tagline?: string;
  desktopImage?: string;
  mobileImage?: string;
  imageUrl?: string;
  videoUrl?: string;
  focalX?: number;
  focalY?: number;
  overlayOpacity?: number;
  overlayColor?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  runwayLooks?: RunwayLook[];
}

declare global {
  interface Window {
    __ddHeroCms?: HeroCmsPayload;
  }
}

const DEFAULT_VIDEO_URL = '/hero-runway-cinema.mp4?v=5';
const DEFAULT_SLIDE_MS = 6000;

const DEFAULT_RUNWAY_LOOKS: RunwayLook[] = [
  {
    code: 'LOOK 01',
    title: 'The Monolith Obsidian Overcoat',
    image: '/images/hero-runway-look-01.jpg',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
  },
  {
    code: 'LOOK 02',
    title: 'Bordeaux Velvet Evening DEYNOLD DANNY',
    image: '/images/hero-runway-look-02.jpg',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
  },
  {
    code: 'LOOK 03',
    title: 'Architectural Ivory Bespoke Suit',
    image: '/images/hero-runway-2.jpg',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
  },
  {
    code: 'DEYNOLD DANNY CREST',
    title: 'Obsidian Leather & Braided Gold Thread',
    image: '/images/DEYNOLD DANNY-leather-crest.jpg',
    focalX: 62,
    focalY: 48,
    startScale: 1.0,
    endScale: 1.075,
  },
];

function normalizeVideoPath(url: string): string {
  return url.trim().split('?')[0] || '';
}

function resolveHeroVideoUrl(rawUrl: unknown, fallback: string): string {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (normalizeVideoPath(trimmed) === '/hero-runway.mp4') {
    return DEFAULT_VIDEO_URL;
  }
  return trimmed;
}

type PlaylistEntry =
  | { kind: 'video'; url: string; poster: string; title: string }
  | { kind: 'image'; image: string; focalX: number; focalY: number; startScale: number; endScale: number; title: string };

export const HeroRunwayExperience: React.FC = () => {
  const [cms, setCms] = useState<HeroCmsPayload>({});
  const [cmsReady, setCmsReady] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoFailedUrls, setVideoFailedUrls] = useState<Record<string, boolean>>({});
  const [videoReady, setVideoReady] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [cycleKey, setCycleKey] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const heroInViewRef = useRef<boolean>(true);
  const cmsReadyRef = useRef<boolean>(false);
  const lastPayloadSigRef = useRef<string>('');

  const clearInstantPaint = useCallback(() => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('dd-hero-instant-paint');
    if (!el || el.classList.contains('is-cleared')) return;
    el.classList.add('is-cleared');
    window.setTimeout(() => {
      el.remove();
    }, 280);
  }, []);

  useEffect(() => {
    if (!cmsReady) return;
    const t = window.setTimeout(clearInstantPaint, 380);
    return () => window.clearTimeout(t);
  }, [cmsReady, clearInstantPaint]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Hydrate live CMS hero config (supports Videos / Images / Hybrid modes)
  // Wait for published CMS before rendering media so default overcoat/video never flashes ahead of Admin's configured hero.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const activateFallback = () => {
      if (cmsReadyRef.current) return;
      cmsReadyRef.current = true;
      setCms((prev) => ({
        heroMode: prev.heroMode || 'videos',
        videoUrl: prev.videoUrl ?? DEFAULT_VIDEO_URL,
        ...prev,
      }));
      setCmsReady(true);
    };

    const applyPayload = (detail: HeroCmsPayload) => {
      const sig = JSON.stringify({
        heroMode: detail.heroMode,
        heroVideos: detail.heroVideos,
        videoUrl: detail.videoUrl,
        runwayLooks: detail.runwayLooks,
        desktopImage: detail.desktopImage,
        slideDurationSec: detail.slideDurationSec,
        focalX: detail.focalX,
        focalY: detail.focalY,
        overlayOpacity: detail.overlayOpacity,
        overlayColor: detail.overlayColor,
        headline: detail.headline,
        description: detail.description,
        tagline: detail.tagline,
        ctaLabel: detail.ctaLabel,
        ctaUrl: detail.ctaUrl,
      });
      if (cmsReadyRef.current && sig === lastPayloadSigRef.current) {
        return;
      }
      lastPayloadSigRef.current = sig;

      const wasReady = cmsReadyRef.current;
      cmsReadyRef.current = true;
      setCms((prev) => {
        const nextVideo =
          detail.videoUrl === ''
            ? ''
            : typeof detail.videoUrl === 'string' && detail.videoUrl.trim()
              ? resolveHeroVideoUrl(detail.videoUrl, prev.videoUrl || DEFAULT_VIDEO_URL)
              : prev.videoUrl || '';

        const nextVideos = Array.isArray(detail.heroVideos)
          ? detail.heroVideos
            .map((v) => ({
              url: resolveHeroVideoUrl(v?.url, ''),
              poster: v?.poster,
              title: v?.title,
            }))
            .filter((v) => Boolean(v.url))
          : prev.heroVideos;

        const nextMode: HeroMediaMode =
          detail.heroMode === 'videos' || detail.heroMode === 'images' || detail.heroMode === 'hybrid'
            ? detail.heroMode
            : nextVideos && nextVideos.length > 0
              ? 'videos'
              : nextVideo
                ? 'videos'
                : 'images';

        if (!wasReady || prev.heroMode !== nextMode) {
          setActiveIdx(0);
          setPrevIdx(null);
          setVideoReady(false);
          setCycleKey((k) => k + 1);
        } else if (normalizeVideoPath(prev.videoUrl || '') !== normalizeVideoPath(nextVideo)) {
          setVideoReady(false);
        }

        return {
          ...prev,
          ...detail,
          heroMode: nextMode,
          heroVideos: nextVideos,
          videoUrl: nextVideo,
        };
      });
      setCmsReady(true);
    };

    if (window.__ddHeroCms) {
      applyPayload(window.__ddHeroCms);
    }
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<HeroCmsPayload>).detail;
      if (detail && typeof detail === 'object') {
        applyPayload(detail);
      }
    };
    const fallbackHandler = () => activateFallback();

    window.addEventListener('dd:hero-cms-update', handler);
    window.addEventListener('dd:hero-cms-fallback', fallbackHandler);
    const safetyTimer = window.setTimeout(activateFallback, 2200);

    const brandHandler = (e: Event) => {
      const b = (e as CustomEvent<Record<string, unknown>>).detail;
      if (b && typeof b === 'object') {
        setCms((prev) => ({
          ...prev,
          headline:
            prev.headline ||
            (typeof b.displayName === 'string' && b.displayName.trim() ? b.displayName.trim() : undefined),
        }));
      }
    };
    const win = window as unknown as { __ddBrandCms?: Record<string, unknown> };
    if (win.__ddBrandCms) {
      brandHandler({ detail: win.__ddBrandCms } as unknown as Event);
    }
    window.addEventListener('dd:brand-cms-update', brandHandler);

    return () => {
      window.clearTimeout(safetyTimer);
      window.removeEventListener('dd:hero-cms-update', handler);
      window.removeEventListener('dd:hero-cms-fallback', fallbackHandler);
      window.removeEventListener('dd:brand-cms-update', brandHandler);
    };
  }, []);

  const slideDurationMs = useMemo(() => {
    const sec = Number(cms.slideDurationSec);
    return Number.isFinite(sec) && sec >= 2 && sec <= 30 ? Math.round(sec * 1000) : DEFAULT_SLIDE_MS;
  }, [cms.slideDurationSec]);

  const effectiveMode: HeroMediaMode = useMemo(() => {
    if (cms.heroMode === 'videos' || cms.heroMode === 'images' || cms.heroMode === 'hybrid') {
      return cms.heroMode;
    }
    return cms.videoUrl ? 'videos' : 'images';
  }, [cms.heroMode, cms.videoUrl]);

  const imageSlides: RunwayLook[] = useMemo(() => {
    if (Array.isArray(cms.runwayLooks) && cms.runwayLooks.length > 0) {
      const valid = cms.runwayLooks.filter((l) => l && typeof l.image === 'string' && l.image.trim());
      if (valid.length > 0) return valid;
    }
    if (typeof cms.desktopImage === 'string' && cms.desktopImage.trim()) {
      return [
        {
          code: 'SLIDE 01',
          title: cms.headline || 'DEYNOLD DANNY',
          image: cms.desktopImage.trim(),
          focalX: cms.focalX ?? 50,
          focalY: cms.focalY ?? 25,
          startScale: 1.01,
          endScale: 1.08,
        },
      ];
    }
    return DEFAULT_RUNWAY_LOOKS;
  }, [cms.runwayLooks, cms.desktopImage, cms.focalX, cms.focalY, cms.headline]);

  const videoSlides: HeroVideoItem[] = useMemo(() => {
    const raw: HeroVideoItem[] =
      Array.isArray(cms.heroVideos) && cms.heroVideos.length > 0
        ? cms.heroVideos
        : typeof cms.videoUrl === 'string' && cms.videoUrl.trim()
          ? [{ url: cms.videoUrl.trim(), poster: '' }]
          : [{ url: DEFAULT_VIDEO_URL, poster: '' }];

    return raw
      .map((v, idx) => ({
        url: resolveHeroVideoUrl(v.url, ''),
        poster:
          (typeof v.poster === 'string' ? v.poster.trim() : '') ||
          (effectiveMode === 'videos' ? '' : imageSlides[idx % imageSlides.length]?.image || '/images/hero-runway-look-01.jpg'),
        title: v.title || `Runway Film 0${idx + 1}`,
      }))
      .filter((v) => Boolean(v.url) && !videoFailedUrls[v.url]);
  }, [cms.heroVideos, cms.videoUrl, effectiveMode, imageSlides, videoFailedUrls]);

  // Unified playlist driven strictly by Admin's selected Hero Display Mode (Videos / Images / Hybrid)
  // Empty until live CMS resolves (or offline fallback triggers) so no stale default media ever flashes first.
  const playlist: PlaylistEntry[] = useMemo(() => {
    if (!cmsReady) return [];
    const toImageEntry = (look: RunwayLook, idx: number): PlaylistEntry => ({
      kind: 'image',
      image: look.image,
      focalX: look.focalX ?? cms.focalX ?? 50,
      focalY: look.focalY ?? cms.focalY ?? 25,
      startScale: look.startScale ?? 1.01,
      endScale: look.endScale ?? 1.085,
      title: look.title || `Hero Slide ${idx + 1}`,
    });

    const toVideoEntry = (v: HeroVideoItem): PlaylistEntry => ({
      kind: 'video',
      url: v.url,
      poster: (typeof v.poster === 'string' ? v.poster.trim() : '') || (effectiveMode === 'videos' ? '' : imageSlides[0]?.image || '/images/hero-runway-look-01.jpg'),
      title: v.title || 'Runway Film',
    });

    if (effectiveMode === 'images' || reducedMotion) {
      return imageSlides.map(toImageEntry);
    }
    if (effectiveMode === 'videos') {
      if (videoSlides.length > 0) return videoSlides.map(toVideoEntry);
      return imageSlides.map(toImageEntry);
    }
    // Hybrid mode: alternate/sequence all Videos followed by all Images seamlessly
    const hybrid: PlaylistEntry[] = [
      ...videoSlides.map(toVideoEntry),
      ...imageSlides.map(toImageEntry),
    ];
    return hybrid.length > 0 ? hybrid : imageSlides.map(toImageEntry);
  }, [cmsReady, effectiveMode, reducedMotion, videoSlides, imageSlides, cms.focalX, cms.focalY]);

  const safeIdx = activeIdx % Math.max(1, playlist.length);
  const currentEntry = playlist[safeIdx] ?? playlist[0];
  const isSingleLoopingVideo = playlist.length === 1 && currentEntry?.kind === 'video';

  const advanceSlide = useCallback(() => {
    if (playlist.length <= 1) return;
    setActiveIdx((curr) => {
      const safeCurr = curr % playlist.length;
      setPrevIdx(safeCurr);
      setCycleKey((k) => k + 1);
      return (safeCurr + 1) % playlist.length;
    });
  }, [playlist.length]);

  const ensureVideoPlaying = useCallback(() => {
    const v = videoRef.current;
    if (!v || currentEntry?.kind !== 'video') return;
    v.muted = true;
    if (isSingleLoopingVideo && (v.ended || (Number.isFinite(v.duration) && v.duration > 0 && v.currentTime >= v.duration - 0.08))) {
      v.currentTime = 0;
    }
    if (v.paused) {
      v.play().catch(() => { });
    }
  }, [currentEntry?.kind, isSingleLoopingVideo]);

  // Reset videoReady and kick playback cleanly when switching to a video chapter
  useEffect(() => {
    if (currentEntry?.kind !== 'video') return;
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.currentTime = 0;
    v.play().catch(() => { });
  }, [safeIdx, currentEntry?.kind, currentEntry?.kind === 'video' ? currentEntry.url : '']);

  // Bulletproof playback watchdog for Videos & Hybrid video chapters
  useEffect(() => {
    if (currentEntry?.kind !== 'video') return;
    let rafId = 0;
    let lastTickMs = 0;

    const tick = (nowMs: number) => {
      if (heroInViewRef.current && nowMs - lastTickMs >= 160) {
        lastTickMs = nowMs;
        const v = videoRef.current;
        if (v && Number.isFinite(v.duration) && v.duration > 0) {
          if (isSingleLoopingVideo && (v.ended || (v.paused && v.readyState >= 2 && !document.hidden))) {
            if (v.currentTime >= v.duration - 0.12 || v.ended) {
              v.currentTime = 0;
            }
            v.muted = true;
            v.play().catch(() => { });
          } else if (!isSingleLoopingVideo && v.paused && !v.ended && v.readyState >= 2 && !document.hidden) {
            v.muted = true;
            v.play().catch(() => { });
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (!document.hidden && heroInViewRef.current) ensureVideoPlaying();
    };
    document.addEventListener('visibilitychange', onVisibility);

    let observer: IntersectionObserver | null = null;
    if (stageRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const visible = Boolean(entries[0]?.isIntersecting);
          heroInViewRef.current = visible;
          if (visible) ensureVideoPlaying();
        },
        { threshold: 0.1 },
      );
      observer.observe(stageRef.current);
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
    };
  }, [currentEntry?.kind, isSingleLoopingVideo, ensureVideoPlaying]);

  // Image slide timer (runs in Images mode and during image segments of Hybrid mode)
  useEffect(() => {
    if (reducedMotion || playlist.length <= 1 || currentEntry?.kind !== 'image') return;
    const timer = window.setTimeout(() => {
      advanceSlide();
    }, slideDurationMs);
    return () => window.clearTimeout(timer);
  }, [reducedMotion, playlist.length, currentEntry?.kind, safeIdx, slideDurationMs, advanceSlide]);

  // Clear exiting slide after smooth dissolve completes
  useEffect(() => {
    if (prevIdx === null) return;
    const t = window.setTimeout(() => setPrevIdx(null), 1450);
    return () => window.clearTimeout(t);
  }, [prevIdx, activeIdx]);

  // Subtle sunlit golden dust-mote atmosphere
  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const motes = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 0.7 + (i % 4) * 0.42,
      vx: 0.00004 + (i % 5) * 0.000018,
      vy: -0.00003 - (i % 3) * 0.000015,
      alpha: 0.14 + (i % 5) * 0.06,
      phase: i * 0.7,
    }));

    const render = (now: number) => {
      if (heroInViewRef.current && !document.hidden) {
        ctx.clearRect(0, 0, width, height);
        for (const m of motes) {
          m.x = (m.x + m.vx + 1) % 1;
          m.y = (m.y + m.vy + 1) % 1;
          const shimmer = 0.65 + 0.35 * Math.sin(now * 0.0012 + m.phase);
          const px = m.x * width;
          const py = m.y * height;
          const beamBoost = px > width * 0.36 ? 1 : 0.42;
          ctx.beginPath();
          ctx.arc(px, py, m.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(236, 206, 148, ${(m.alpha * shimmer * beamBoost).toFixed(3)})`;
          ctx.fill();
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [reducedMotion]);

  // Subtle 3D camera parallax on desktop pointers
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 1.15).toFixed(2)),
      ry: Number((nx * 1.45).toFixed(2)),
      tx: Number((-nx * 8).toFixed(1)),
      ty: Number((-ny * 5).toFixed(1)),
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
  };

  const headline = cms.headline?.trim() || 'DEYNOLD DANNY';
  const subtitle =
    cms.description?.trim() ||
    cms.tagline?.trim() ||
    'Quiet luxury menswear crafted in timeless silhouettes and fine natural fabrics.';
  const ctaLabel = cms.ctaLabel?.trim() || 'See all';
  const rawCtaUrl = cms.ctaUrl?.trim() || '/categories/all';
  const ctaUrl = rawCtaUrl === '/categories' ? '/categories/all' : rawCtaUrl;
  const heroTargetHref = sanitizeStorefrontHref(ctaUrl, '/categories/all');
  const overlayOpacity =
    typeof cms.overlayOpacity === 'number' ? Math.max(0, Math.min(65, cms.overlayOpacity)) / 100 : 0;
  const overlayColor = cms.overlayColor || '#000000';

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('a, button')) return;
    window.location.href = heroTargetHref;
  };

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleStageClick}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          window.location.href = heroTargetHref;
        }
      }}
      tabIndex={0}
      className="dd-runway-stage cursor-pointer"
      data-hero-mode={effectiveMode}
      role="region"
      aria-roledescription="carousel"
      aria-label="DEYNOLD DANNY Runway Showcase — Click to explore all products"
    >
      {/* Bottom-left editorial text & CTA overlay */}
      <div className="dd-hero-editorial-scrim" aria-hidden="true" />
      <div className="dd-hero-editorial-content">
        <h1 className="dd-hero-editorial-h1">{headline}</h1>
        <h2 className="dd-hero-editorial-h2">{subtitle}</h2>
        <a href={sanitizeStorefrontHref(ctaUrl, '/categories/all')} className="dd-hero-editorial-cta">
          {ctaLabel}
        </a>
      </div>

      {/* 3D Camera Parallax Cinema Stage */}
      <div
        className="dd-runway-3d-plane"
        style={
          reducedMotion
            ? undefined
            : {
              transform: `perspective(1600px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(${tilt.tx}px, ${tilt.ty}px, 0)`,
            }
        }
      >
        {/* Background poster & Image slides (active in Images mode, Hybrid image chapters, and instant poster before video ready) */}
        {playlist.map((entry, idx) => {
          const isActive = idx === safeIdx;
          const isExiting = idx === prevIdx && idx !== safeIdx;

          if (entry.kind === 'image') {
            return (
              <div
                key={`img-${entry.image}-${idx}`}
                aria-hidden={!isActive}
                className={`dd-runway-slide ${isActive ? 'is-active' : ''} ${isExiting ? 'is-exiting' : ''}`}
                style={
                  {
                    '--runway-s0': String(entry.startScale),
                    '--runway-s1': String(entry.endScale),
                    '--runway-duration': `${slideDurationMs}ms`,
                  } as React.CSSProperties
                }
              >
                <img
                  key={isActive ? `active-${idx}-${cycleKey}` : `idle-${idx}`}
                  src={entry.image}
                  alt={`${headline} — ${entry.title}`}
                  className="dd-runway-img"
                  width={1600}
                  height={900}
                  style={{ objectPosition: `${entry.focalX}% ${entry.focalY}%` }}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  decoding={idx === 0 ? 'sync' : 'async'}
                  fetchPriority={idx === 0 ? 'high' : 'low'}
                  onLoad={idx === 0 ? clearInstantPaint : undefined}
                />
              </div>
            );
          }

          // Video chapter instant poster underneath the video player (only rendered when an explicit poster image is provided)
          if (!entry.poster) return null;
          return (
            <div
              key={`vid-poster-${entry.url}-${idx}`}
              aria-hidden={!isActive}
              className={`dd-runway-slide ${isActive ? 'is-active' : ''} ${isExiting ? 'is-exiting' : ''}`}
            >
              <img
                src={entry.poster}
                alt={`${headline} — ${entry.title}`}
                className="dd-runway-img"
                width={1600}
                height={900}
                style={{ objectPosition: `${cms.focalX ?? 56}% ${cms.focalY ?? 30}%` }}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding={idx === 0 ? 'sync' : 'async'}
                fetchPriority={idx === 0 ? 'high' : 'low'}
              />
            </div>
          );
        })}

        {/* Active Video Element (rendered strictly in Videos mode and Hybrid video chapters — never in Images mode) */}
        {currentEntry?.kind === 'video' && (
          <video
            key={`hero-vid-${currentEntry.url}-${safeIdx}`}
            ref={videoRef}
            src={currentEntry.url}
            poster={currentEntry.poster || undefined}
            width={1280}
            height={720}
            autoPlay
            loop={isSingleLoopingVideo}
            muted
            playsInline
            preload="auto"
            onLoadedData={() => {
              setVideoReady(true);
              clearInstantPaint();
              ensureVideoPlaying();
            }}
            onCanPlay={() => {
              setVideoReady(true);
              clearInstantPaint();
              ensureVideoPlaying();
            }}
            onEnded={() => {
              if (isSingleLoopingVideo) {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = 0;
                  v.play().catch(() => { });
                }
              } else {
                advanceSlide();
              }
            }}
            onStalled={() => ensureVideoPlaying()}
            onError={() => {
              setVideoFailedUrls((prev) => ({ ...prev, [currentEntry.url]: true }));
              setVideoReady(false);
              if (playlist.length > 1) advanceSlide();
            }}
            className="dd-runway-media dd-runway-video-primary"
            style={{ opacity: currentEntry.poster && !videoReady ? 0 : 1 }}
          />
        )}

        {/* Real-Time Sunlit Dust Motes & Volumetric Warm Light */}
        {!reducedMotion && (
          <>
            <canvas ref={canvasRef} className="dd-hero-atmosphere-canvas" aria-hidden="true" />
            <div className="dd-runway-light-sweep" aria-hidden="true" />
          </>
        )}

        {overlayOpacity > 0 && (
          <div
            className="dd-hero-scrim"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: overlayColor,
              opacity: overlayOpacity,
              pointerEvents: 'none',
              zIndex: 4,
            }}
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
};
