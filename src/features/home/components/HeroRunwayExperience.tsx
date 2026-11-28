import React, { useState, useEffect, useRef, useCallback } from 'react';

export interface RunwayLook {
  code: string;
  title: string;
  subtitle: string;
  image: string;
  ctaLabel?: string;
  ctaUrl?: string;
  focalX?: number;
  focalY?: number;
  startScale?: number;
  endScale?: number;
  /** Video chapter start time in seconds when synced to a continuous cinema film */
  videoStartSec?: number;
}

export interface HeroCmsPayload {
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

// Upgraded full-length live-motion runway + emblem-only 3D Blender leather/gold-thread crest (zero clones, zero watermark)
const DEFAULT_VIDEO_URL = '/hero-runway-cinema.mp4?v=5';
const LOOK_DURATION_MS = 7000;

const DEFAULT_RUNWAY_LOOKS: RunwayLook[] = [
  {
    code: 'LOOK 01',
    title: 'The Monolith Obsidian Overcoat',
    subtitle: 'Full-Canvas Double-Breasted Virgin Wool · Open-Collar Ivory Silk',
    image: '/images/hero-runway-look-01.jpg',
    ctaLabel: 'Explore Outerwear',
    ctaUrl: '/categories/overcoats',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
    videoStartSec: 0,
  },
  {
    code: 'LOOK 02',
    title: 'Bordeaux Velvet Evening Atelier',
    subtitle: 'Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere',
    image: '/images/hero-runway-look-02.jpg',
    ctaLabel: 'Shop Tailoring',
    ctaUrl: '/categories/tailoring',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
    videoStartSec: 2.57,
  },
  {
    code: 'LOOK 03',
    title: 'Architectural Ivory Bespoke Suit',
    subtitle: 'Sculpted Double-Breasted Suiting · Hand-Burnished Calfskin',
    image: '/images/hero-runway-2.jpg',
    ctaLabel: 'Explore Tailoring',
    ctaUrl: '/categories/tailoring',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
    videoStartSec: 5.07,
  },
  {
    code: 'ATELIER CREST',
    title: 'Obsidian Leather & Braided Gold Thread',
    subtitle: 'Hand-Embossed Tuscan Calfskin · The Iconic Anchor Monogram',
    image: '/images/atelier-leather-crest.jpg',
    ctaLabel: 'Discover The House',
    ctaUrl: '/about',
    focalX: 62,
    focalY: 48,
    startScale: 1.0,
    endScale: 1.075,
    videoStartSec: 6.5,
  },
];

/** Normalize video path so cache-buster differences never restart playback */
function normalizeVideoPath(url: string): string {
  return url.trim().split('?')[0] || '';
}

/** Upgrade legacy repeating Veo clip path automatically to our new non-repeating cinema master */
function resolveHeroVideoUrl(rawUrl: unknown, fallback: string): string {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (normalizeVideoPath(trimmed) === '/hero-runway.mp4') {
    return DEFAULT_VIDEO_URL;
  }
  return trimmed;
}

export const HeroRunwayExperience: React.FC = () => {
  const [cms, setCms] = useState<HeroCmsPayload>({ videoUrl: DEFAULT_VIDEO_URL });
  const [brandCms, setBrandCms] = useState<Record<string, unknown> | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [cycleKey, setCycleKey] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const progressFillRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const heroInViewRef = useRef<boolean>(true);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Hydrate live CMS hero config from live-cms.ts WITHOUT interrupting identical video playback
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyPayload = (detail: HeroCmsPayload) => {
      setCms((prev) => {
        const nextVideo =
          detail.videoUrl === ''
            ? ''
            : typeof detail.videoUrl === 'string' && detail.videoUrl.trim()
              ? resolveHeroVideoUrl(detail.videoUrl, prev.videoUrl || DEFAULT_VIDEO_URL)
              : prev.videoUrl || DEFAULT_VIDEO_URL;

        const prevNorm = normalizeVideoPath(prev.videoUrl || '');
        const nextNorm = normalizeVideoPath(nextVideo);
        if (prevNorm !== nextNorm) {
          setVideoFailed(false);
          setVideoReady(false);
        }

        return {
          ...prev,
          ...detail,
          videoUrl: prevNorm === nextNorm ? prev.videoUrl : nextVideo,
        };
      });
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
    window.addEventListener('dd:hero-cms-update', handler);

    const brandHandler = (e: Event) => {
      const b = (e as CustomEvent<Record<string, unknown>>).detail;
      if (b && typeof b === 'object') {
        setBrandCms(b);
        setCms((prev) => ({
          ...prev,
          headline:
            prev.headline ||
            (typeof b.displayName === 'string' && b.displayName.trim() ? b.displayName.trim() : undefined),
          tagline:
            prev.tagline ||
            (typeof b.editorialTagline === 'string' && b.editorialTagline.trim()
              ? b.editorialTagline.trim()
              : undefined),
          eyebrow:
            prev.eyebrow ||
            (typeof b.originBadgeText === 'string' && b.originBadgeText.trim()
              ? `${b.originBadgeText.trim()} · ARCHITECTURAL TAILORING`
              : undefined),
        }));
      }
    };
    const win = window as unknown as { __ddBrandCms?: Record<string, unknown> };
    if (win.__ddBrandCms) {
      brandHandler({ detail: win.__ddBrandCms } as unknown as Event);
    }
    window.addEventListener('dd:brand-cms-update', brandHandler);

    return () => {
      window.removeEventListener('dd:hero-cms-update', handler);
      window.removeEventListener('dd:brand-cms-update', brandHandler);
    };
  }, []);

  // Build effective zero-clone runway looks (automatically upgrades old hero-runway-1.jpg multi-person clones)
  const looks: RunwayLook[] = React.useMemo(() => {
    if (Array.isArray(cms.runwayLooks) && cms.runwayLooks.length > 0) {
      const valid = cms.runwayLooks.filter((l) => l && typeof l.image === 'string' && l.image.trim());
      if (valid.length > 0) {
        const usesLegacyMultiModel = valid.every(
          (l) => l.image.includes('hero-runway-1.jpg') || l.image.includes('hero-runway-2.jpg'),
        );
        if (!usesLegacyMultiModel) {
          return valid.map((l, i) => ({
            ...l,
            videoStartSec: l.videoStartSec ?? DEFAULT_RUNWAY_LOOKS[i]?.videoStartSec ?? i * 5.5,
          }));
        }
      }
    }
    return DEFAULT_RUNWAY_LOOKS;
  }, [cms]);

  const safeIdx = activeIdx % Math.max(1, looks.length);
  const currentLook = looks[safeIdx] ?? DEFAULT_RUNWAY_LOOKS[0];

  const videoUrl = typeof cms.videoUrl === 'string' ? cms.videoUrl.trim() : DEFAULT_VIDEO_URL;
  const showVideo = Boolean(videoUrl) && !videoFailed && !reducedMotion;

  const ensureVideoPlaying = useCallback(() => {
    const v = videoRef.current;
    if (!v || isPaused || !showVideo) return;
    v.muted = true;
    if (v.ended || (Number.isFinite(v.duration) && v.duration > 0 && v.currentTime >= v.duration - 0.08)) {
      v.currentTime = 0;
    }
    if (v.paused) {
      v.play().catch(() => {});
    }
  }, [isPaused, showVideo]);

  const goToLook = useCallback(
    (nextIndex: number) => {
      const normalized = ((nextIndex % looks.length) + looks.length) % looks.length;
      setPrevIdx(safeIdx);
      setActiveIdx(normalized);
      setCycleKey((k) => k + 1);

      const v = videoRef.current;
      if (v && showVideo && videoReady && Number.isFinite(v.duration) && v.duration > 0) {
        const targetSec =
          looks[normalized]?.videoStartSec !== undefined && looks[normalized].videoStartSec! < v.duration
            ? looks[normalized].videoStartSec!
            : (normalized / looks.length) * v.duration;
        v.currentTime = Math.min(Math.max(0, targetSec), Math.max(0, v.duration - 0.25));
        if (!isPaused && v.paused) {
          v.play().catch(() => {});
        }
      }
    },
    [looks, safeIdx, showVideo, videoReady, isPaused],
  );

  // Bulletproof continuous loop watchdog + zero-re-render chapter progress HUD sync
  useEffect(() => {
    if (!showVideo || isPaused) return;
    let rafId = 0;
    let lastTickMs = 0;

    const tick = (nowMs: number) => {
      // Throttle HUD + watchdog to ~12fps and skip work when hero is scrolled out of view
      if (heroInViewRef.current && nowMs - lastTickMs >= 80) {
        lastTickMs = nowMs;
        const v = videoRef.current;
        if (v && Number.isFinite(v.duration) && v.duration > 0) {
          const dur = v.duration;
          const t = v.currentTime;

          // Failsafe: if any browser stalls or lands on the final frame despite native `loop`, immediately loop back
          if (v.ended || (v.paused && v.readyState >= 2 && !document.hidden)) {
            if (t >= dur - 0.12 || v.ended) {
              v.currentTime = 0;
            }
            v.muted = true;
            v.play().catch(() => {});
          }

          let matched = 0;
          for (let i = 0; i < looks.length; i++) {
            const look = looks[i];
            const chStart =
              look.videoStartSec !== undefined && look.videoStartSec < dur
                ? look.videoStartSec
                : (i / looks.length) * dur;
            const nextLook = looks[i + 1];
            const chEnd =
              nextLook?.videoStartSec !== undefined && nextLook.videoStartSec <= dur
                ? nextLook.videoStartSec
                : i === looks.length - 1
                  ? dur
                  : ((i + 1) / looks.length) * dur;
            const chSpan = Math.max(0.1, chEnd - chStart);
            const segFill = Math.min(1, Math.max(0, (t - chStart) / chSpan));
            const fillEl = progressFillRefs.current[i];
            if (fillEl) {
              fillEl.style.transform = `scaleX(${segFill})`;
            }
            if (t >= chStart) {
              matched = i;
            }
          }
          setActiveIdx((prev) => (prev === matched ? prev : matched));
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
          if (visible) {
            ensureVideoPlaying();
          }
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
  }, [showVideo, isPaused, looks, ensureVideoPlaying]);

  // Auto-advance multi-chapter editorial cinema slides when video is unavailable or loading
  useEffect(() => {
    const useSlideClock = !showVideo || !videoReady;
    if (isPaused || reducedMotion || !useSlideClock || looks.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIdx((curr) => {
        setPrevIdx(curr);
        setCycleKey((k) => k + 1);
        return (curr + 1) % looks.length;
      });
    }, LOOK_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, reducedMotion, showVideo, videoReady, looks.length]);

  // Clear exiting slide after smooth dissolve completes
  useEffect(() => {
    if (prevIdx === null) return;
    const t = window.setTimeout(() => setPrevIdx(null), 1450);
    return () => window.clearTimeout(t);
  }, [prevIdx, activeIdx]);

  // Sync manual play/pause cleanly
  useEffect(() => {
    if (!showVideo) return;
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    if (isPaused) {
      v.pause();
    } else {
      v.play().catch(() => {});
    }
  }, [isPaused, showVideo, videoUrl]);

  // Subtle 60fps sunlit golden dust-mote atmosphere inside the travertine beam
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
          if (!isPaused) {
            m.x = (m.x + m.vx + 1) % 1;
            m.y = (m.y + m.vy + 1) % 1;
          }
          const shimmer = 0.65 + 0.35 * Math.sin(now * 0.0012 + m.phase);
          const px = m.x * width;
          const py = m.y * height;
          // Weight golden motes softly toward the sunlit center-right beam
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
  }, [reducedMotion, isPaused]);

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

  const brandTagline =
    typeof brandCms?.editorialTagline === 'string' && brandCms.editorialTagline.trim()
      ? brandCms.editorialTagline.trim()
      : '';
  const topbarLeft = cms.topbarLeft?.trim() || brandTagline || 'AUTUMN / WINTER 2026';
  const topbarRight = cms.topbarRight?.trim() || 'NEW DELHI · ATELIER EDITION';
  const eyebrow = cms.eyebrow?.trim() || 'ARCHITECTURAL TAILORING';
  const headline = cms.headline?.trim() || 'DEYNOLD DANNY';
  const tagline =
    cms.description?.trim() ||
    cms.tagline?.trim() ||
    'Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather';
  const primaryCtaLabel = currentLook.ctaLabel || cms.ctaLabel?.trim() || 'Explore Look';
  const primaryCtaUrl = currentLook.ctaUrl || cms.ctaUrl?.trim() || '/categories/overcoats';
  const secondaryCtaLabel = cms.secondaryCtaLabel?.trim() || 'View Collection';
  const secondaryCtaUrl =
    cms.secondaryCtaUrl?.trim() && cms.secondaryCtaUrl.trim() !== '/categories'
      ? cms.secondaryCtaUrl.trim()
      : '/collections';
  const overlayOpacity =
    typeof cms.overlayOpacity === 'number' ? Math.max(0, Math.min(65, cms.overlayOpacity)) / 100 : 0.1;
  const overlayColor = cms.overlayColor || '#000000';

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="dd-runway-stage"
      role="region"
      aria-roledescription="carousel"
      aria-label="DEYNOLD DANNY Autumn Winter 2026 Menswear Atelier Showcase"
    >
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
        {/* High-craft zero-clone editorial slides remain underneath as crisp poster & fallback */}
        {looks.map((look, idx) => {
          const isActive = idx === safeIdx;
          const isExiting = idx === prevIdx && idx !== safeIdx;
          const fx = look.focalX ?? 64;
          const fy = look.focalY ?? 22;
          const s0 = look.startScale ?? 1.01;
          const s1 = look.endScale ?? 1.085;

          return (
            <div
              key={`${look.code}-${idx}`}
              aria-hidden={!isActive}
              className={`dd-runway-slide ${isActive ? 'is-active' : ''} ${isExiting ? 'is-exiting' : ''} ${
                isPaused ? 'is-paused' : ''
              }`}
              style={
                {
                  '--runway-s0': String(s0),
                  '--runway-s1': String(s1),
                  '--runway-duration': `${LOOK_DURATION_MS}ms`,
                } as React.CSSProperties
              }
            >
              <img
                key={isActive ? `active-${idx}-${cycleKey}` : `idle-${idx}`}
                src={look.image}
                alt={`${headline} — ${look.title}`}
                className="dd-runway-img"
                width={1600}
                height={900}
                style={{ objectPosition: `${fx}% ${fy}%` }}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding={idx === 0 ? 'sync' : 'async'}
                fetchPriority={idx === 0 ? 'high' : 'low'}
              />
            </div>
          );
        })}

        {/* Primary Continuous-Loop Cinema Film (Zero-Pause Watchdog + Native Loop) */}
        {showVideo && (
          <video
            ref={videoRef}
            src={videoUrl}
            poster={looks[0]?.image || '/images/hero-runway-look-01.jpg'}
            width={1280}
            height={720}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onLoadedData={() => {
              setVideoReady(true);
              ensureVideoPlaying();
            }}
            onCanPlay={() => {
              setVideoReady(true);
              ensureVideoPlaying();
            }}
            onEnded={() => {
              const v = videoRef.current;
              if (v && !isPaused) {
                v.currentTime = 0;
                v.play().catch(() => {});
              }
            }}
            onStalled={() => ensureVideoPlaying()}
            onError={() => {
              setVideoFailed(true);
              setVideoReady(false);
            }}
            className="dd-runway-media dd-runway-video-primary"
            style={{ opacity: videoReady ? 1 : 0 }}
          />
        )}

        {/* Real-Time Sunlit Dust Motes & Volumetric Warm Light */}
        {!reducedMotion && (
          <>
            <canvas ref={canvasRef} className="dd-hero-atmosphere-canvas" aria-hidden="true" />
            <div className="dd-runway-light-sweep" aria-hidden="true" />
          </>
        )}

        {/* Sculpted Architectural Scrim */}
        <div className="dd-runway-scrim" aria-hidden="true" />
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
      </div>

      {/* Top Whisper Editorial Metadata Strip */}
      <div className="dd-hero-topbar">
        <span>{topbarLeft}</span>
        <span className="dd-hero-topbar-rule" aria-hidden="true" />
        <div className="dd-hero-topbar-right">
          <span className="dd-hero-topbar-city">{topbarRight}</span>
          <button
            type="button"
            onClick={() => goToLook(looks.length - 1)}
            className="dd-hero-seal-trigger"
            aria-label="Jump to 3D Leather and Gold Thread Atelier Crest film chapter"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <circle cx="12" cy="5" r="3" />
              <line x1="12" y1="8" x2="12" y2="21" />
              <path d="M5 12H2a10 10 0 0 0 20 0h-3" />
            </svg>
            <span>ATELIER SEAL</span>
          </button>
        </div>
      </div>

      {/* Left Asymmetric Editorial Anchor */}
      <div className="dd-runway-overlay">
        <div className="dd-runway-eyebrow-row">
          <span className="dd-runway-gold-rule" aria-hidden="true" />
          <span className="hero-headline-sub">{eyebrow}</span>
        </div>

        <h1 className="hero-headline">
          <span className="hero-headline-main">{headline}</span>
        </h1>

        <p className="hero-tagline">{tagline}</p>

        {/* Quiet Hairline-Indexed Look Caption */}
        <div className="dd-runway-look-editorial" key={`meta-${safeIdx}`}>
          <div className="dd-runway-look-kicker">
            <span className="dd-runway-look-code">
              {String(safeIdx + 1).padStart(2, '0')} / {String(looks.length).padStart(2, '0')} · {currentLook.code}
            </span>
          </div>
          <p className="dd-runway-look-title">{currentLook.title}</p>
          <p className="dd-runway-look-sub">{currentLook.subtitle}</p>
        </div>

        {/* Quiet Luxury Dual CTAs */}
        <div className="dd-runway-cta-row">
          <a href={primaryCtaUrl} className="dd-runway-cta-primary">
            <span>{primaryCtaLabel}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6l6 6-6 6" />
            </svg>
          </a>
          <a href={secondaryCtaUrl} className="dd-runway-cta-secondary">
            {secondaryCtaLabel}
          </a>
        </div>
      </div>

      {/* Bottom-Right Minimal Cinema Chapter Scrubber */}
      <div className="dd-runway-controls">
        {looks.length > 1 && (
          <div className="dd-runway-steps" role="tablist" aria-label="Select runway chapter">
            {looks.map((look, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={`${look.code}-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => goToLook(idx)}
                  className={`dd-runway-step-btn ${active ? 'is-active' : ''}`}
                >
                  <span className="dd-runway-step-num">{String(idx + 1).padStart(2, '0')}</span>
                  <span className="dd-runway-step-track">
                    {showVideo && videoReady ? (
                      <span
                        ref={(el) => {
                          progressFillRefs.current[idx] = el;
                        }}
                        className="dd-runway-step-fill"
                        style={{ transform: 'scaleX(0)', transition: 'transform 0.1s linear' }}
                      />
                    ) : (
                      <span
                        key={active ? `prog-${idx}-${cycleKey}` : `prog-idle-${idx}`}
                        className={`dd-runway-step-fill ${
                          active && !isPaused && !reducedMotion ? 'is-animating' : ''
                        } ${active && (isPaused || reducedMotion) ? 'is-static-full' : ''}`}
                        style={{ animationDuration: `${LOOK_DURATION_MS}ms` }}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="dd-runway-action-btns">
          {looks.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => goToLook(safeIdx - 1)}
                aria-label="Previous runway chapter"
                className="dd-runway-icon-btn"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => goToLook(safeIdx + 1)}
                aria-label="Next runway chapter"
                className="dd-runway-icon-btn"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? 'Play runway cinema' : 'Pause runway cinema'}
            aria-pressed={isPaused}
            className="dd-runway-icon-btn"
          >
            {isPaused ? (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
            ) : (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="3.5" height="16" />
                <rect x="14.5" y="4" width="3.5" height="16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Bottom-Center Golden Silk Thread Scroll Cue */}
      <a href="#thread-of-mastery" className="dd-runway-scroll-cue" aria-label="Scroll to Best Sellers">
        <span>SCROLL</span>
        <span className="dd-runway-scroll-line" aria-hidden="true" />
      </a>
    </div>
  );
};
