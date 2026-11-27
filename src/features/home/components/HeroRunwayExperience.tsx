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

// Upgraded cinema hero film (non-repeating solitary models + obsidian leather/gold-thread monogram craft, zero watermark)
const DEFAULT_VIDEO_URL = '/hero-runway-cinema.mp4?v=3';
const LOOK_DURATION_MS = 7000;

const DEFAULT_RUNWAY_LOOKS: RunwayLook[] = [
  {
    code: 'CHAPTER 01',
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
    code: 'CHAPTER 02',
    title: 'Bordeaux Velvet Evening Atelier',
    subtitle: 'Sculpted Burgundy Silk-Peak Lapel · Black Ribbed Cashmere',
    image: '/images/hero-runway-look-02.jpg',
    ctaLabel: 'Shop Tailoring',
    ctaUrl: '/categories/tailoring',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
    videoStartSec: 5.5,
  },
  {
    code: 'CHAPTER 03',
    title: 'Brushed Camel Cashmere Walk',
    subtitle: 'Grade-A Mongolian Cashmere · Hand-Burnished Tuscan Calfskin',
    image: '/images/hero-runway-2.jpg',
    ctaLabel: 'Shop Knitwear',
    ctaUrl: '/categories/knitwear',
    focalX: 64,
    focalY: 22,
    startScale: 1.01,
    endScale: 1.085,
    videoStartSec: 11.0,
  },
  {
    code: 'CHAPTER 04',
    title: 'The Anchor & Thread Seal',
    subtitle: 'Hand-Stitched Champagne-Gold Silk on Full-Grain Obsidian Leather',
    image: '/images/atelier-leather-crest.jpg',
    ctaLabel: 'Discover The House',
    ctaUrl: '/about',
    focalX: 62,
    focalY: 48,
    startScale: 1.0,
    endScale: 1.075,
    videoStartSec: 16.5,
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
  const [activeIdx, setActiveIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [sealPhase, setSealPhase] = useState<'hidden' | 'stitch' | 'logo'>('hidden');
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const [cycleKey, setCycleKey] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sealTimersRef = useRef<number[]>([]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Run the Obsidian Leather & Gold-Thread -> Original Logo Atelier Seal transformation
  const triggerAtelierSeal = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    sealTimersRef.current.forEach((id) => window.clearTimeout(id));
    sealTimersRef.current = [];
    setSealPhase('stitch');
    sealTimersRef.current.push(
      window.setTimeout(() => setSealPhase('logo'), 1180),
      window.setTimeout(() => setSealPhase('hidden'), 2750),
    );
  }, []);

  // Auto-play the Atelier Seal once per browser session on first visit (replayable anytime)
  useEffect(() => {
    if (typeof window === 'undefined' || reducedMotion) return;
    let alreadyPlayed = false;
    try {
      alreadyPlayed = window.sessionStorage.getItem('dd_hero_seal_seen') === '1';
      if (!alreadyPlayed) {
        window.sessionStorage.setItem('dd_hero_seal_seen', '1');
      }
    } catch {
      // Ignore storage access errors
    }
    if (!alreadyPlayed) {
      triggerAtelierSeal();
    }
    return () => {
      sealTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, [reducedMotion, triggerAtelierSeal]);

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

  // Bulletproof continuous loop watchdog + real-time Look HUD sync (NEVER pauses after one rotation)
  useEffect(() => {
    if (!showVideo || isPaused) return;
    let rafId = 0;

    const tick = () => {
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

        const pct = Math.min(1, Math.max(0, t / dur));
        setVideoProgress(pct);

        let matched = 0;
        for (let i = looks.length - 1; i >= 0; i--) {
          const fallbackStart = (i / looks.length) * dur;
          const configuredStart = looks[i].videoStartSec;
          const start =
            configuredStart !== undefined && configuredStart < dur ? configuredStart : fallbackStart;
          if (t >= start) {
            matched = i;
            break;
          }
        }
        setActiveIdx((prev) => (prev === matched ? prev : matched));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (!document.hidden) ensureVideoPlaying();
    };
    document.addEventListener('visibilitychange', onVisibility);

    let observer: IntersectionObserver | null = null;
    if (stageRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            ensureVideoPlaying();
          }
        },
        { threshold: 0.15 },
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

  const eyebrow = cms.eyebrow?.trim() || 'ARCHITECTURAL TAILORING';
  const headline = cms.headline?.trim() || 'DEYNOLD DANNY';
  const tagline =
    cms.description?.trim() ||
    cms.tagline?.trim() ||
    'Full-Canvas Virgin Wool, Mongolian Cashmere & Hand-Stitched Leather';
  const primaryCtaLabel = currentLook.ctaLabel || cms.ctaLabel?.trim() || 'Explore Look';
  const primaryCtaUrl = currentLook.ctaUrl || cms.ctaUrl?.trim() || '/categories/overcoats';
  const secondaryCtaLabel = cms.secondaryCtaLabel?.trim() || 'View Collection';
  const secondaryCtaUrl = cms.secondaryCtaUrl?.trim() || '/categories';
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
                style={{ objectPosition: `${fx}% ${fy}%` }}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding={idx === 0 ? 'sync' : 'async'}
                fetchPriority={idx === 0 ? 'high' : 'auto'}
              />
            </div>
          );
        })}

        {/* Primary Continuous-Loop 1080p Cinema Film (Zero-Pause Watchdog + Native Loop) */}
        {showVideo && (
          <video
            ref={videoRef}
            src={videoUrl}
            poster={looks[0]?.image || '/images/hero-runway-look-01.jpg'}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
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

      {/* Atelier Leather & Gold-Thread Anchor Monogram -> Original Logo Curtain Reveal */}
      <div
        className={`dd-atelier-seal-curtain ${sealPhase !== 'hidden' ? 'is-visible' : ''} ${
          sealPhase === 'logo' ? 'phase-logo' : ''
        }`}
        aria-hidden={sealPhase === 'hidden'}
        onClick={() => setSealPhase('hidden')}
      >
        <img
          src="/images/atelier-leather-crest.jpg"
          alt=""
          className="dd-atelier-seal-bg"
          loading="eager"
          decoding="async"
        />
        <div className="dd-atelier-seal-vignette" aria-hidden="true" />
        <div className="dd-atelier-seal-center">
          <div className="dd-atelier-crest-morph">
            <svg
              className="dd-atelier-thread-svg"
              viewBox="0 0 120 106"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle cx="60" cy="17" r="7.5" className="dd-seal-stroke" />
              <path d="M40 31 H80" className="dd-seal-stroke" />
              <path d="M60 24.5 V70" className="dd-seal-stroke" />
              <path d="M29 53 C34 69 47 75 60 77 C73 75 86 69 91 53" className="dd-seal-stroke" />
              <path
                d="M66 14 C74 17 74 28 63 34 C51 39 46 39 46 53 C46 59 55 59 64 55 C76 50 79 38 66 36 C56 35 45 45 44 65"
                className="dd-seal-stroke dd-seal-stroke-rope"
              />
            </svg>
            <img
              src="/logo.png"
              alt="DEYNOLD DANNY Monogram Seal"
              className="dd-atelier-original-logo"
            />
          </div>
          <p className="dd-atelier-seal-caption">SARTORIAL HOUSE · AUTUMN / WINTER 2026</p>
        </div>
        <button
          type="button"
          className="dd-atelier-seal-skip"
          onClick={(e) => {
            e.stopPropagation();
            setSealPhase('hidden');
          }}
        >
          ENTER RUNWAY →
        </button>
      </div>

      {/* Top Whisper Editorial Metadata Strip */}
      <div className="dd-hero-topbar">
        <span>AUTUMN / WINTER 2026</span>
        <span className="dd-hero-topbar-rule" aria-hidden="true" />
        <div className="dd-hero-topbar-right">
          <span className="dd-hero-topbar-city">NEW DELHI · ATELIER EDITION</span>
          {!reducedMotion && (
            <button
              type="button"
              onClick={triggerAtelierSeal}
              className="dd-hero-seal-trigger"
              aria-label="Replay leather and gold thread monogram seal reveal"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="5" r="3" />
                <line x1="12" y1="8" x2="12" y2="21" />
                <path d="M5 12H2a10 10 0 0 0 20 0h-3" />
              </svg>
              <span>ATELIER SEAL</span>
            </button>
          )}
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
              const segStart = idx / looks.length;
              const segSize = 1 / looks.length;
              const segFill =
                showVideo && videoReady
                  ? Math.min(1, Math.max(0, (videoProgress - segStart) / segSize))
                  : 0;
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
                        className="dd-runway-step-fill"
                        style={{ transform: `scaleX(${segFill})`, transition: 'transform 0.1s linear' }}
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
