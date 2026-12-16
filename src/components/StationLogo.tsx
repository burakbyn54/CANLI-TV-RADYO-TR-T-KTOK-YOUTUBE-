import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { RadioStation } from '../types/radio';
import {
  getLogoSources,
  getStationColor,
  getStationHue,
  getStationMonogram,
  isWhiteLogoHint,
} from '../utils/turkish';

interface StationLogoProps {
  station: RadioStation;
  className?: string;
  eager?: boolean;
}

// Session-wide verified & failed logo caches so logos never disappear across tab switches or scrolls
const resolvedLogoCache = new Map<string, string>();
const darkBgLogoCache = new Map<string, boolean>();
const failedUrlCache = new Set<string>();

function isGoogleFaviconSource(src: string): boolean {
  return /google\.com(?:%2F|\/)s2(?:%2F|\/)favicons/i.test(src);
}

function isCorsSafeLogoSrc(src: string): boolean {
  return src.startsWith('/') || src.startsWith('https://cdn.jsdelivr.net/');
}

function detectBrightTransparentLogo(img: HTMLImageElement): boolean {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 24, 24);
    const { data } = ctx.getImageData(0, 0, 24, 24);
    let sumLum = 0;
    let opaqueCount = 0;
    let transparentCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 40) {
        transparentCount += 1;
        continue;
      }
      sumLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      opaqueCount += 1;
    }
    if (opaqueCount === 0) return false;
    const transparentRatio = transparentCount / (opaqueCount + transparentCount);
    const avgLum = sumLum / opaqueCount;
    return transparentRatio > 0.15 && avgLum > 195;
  } catch {
    return false;
  }
}

export const StationLogo: React.FC<StationLogoProps> = ({
  station,
  className = '',
  eager = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rawSources = useMemo(() => getLogoSources(station), [station]);

  const sources = useMemo(() => {
    const verified = resolvedLogoCache.get(station.stationuuid);
    const ordered = rawSources.filter((src) => !failedUrlCache.has(src));
    if (verified && !failedUrlCache.has(verified)) {
      return [verified, ...ordered.filter((s) => s !== verified)];
    }
    return ordered;
  }, [rawSources, station.stationuuid]);

  const cachedVerified = resolvedLogoCache.get(station.stationuuid);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(() => Boolean(cachedVerified && sources[0] === cachedVerified));
  const [inView, setInView] = useState(() => eager || Boolean(cachedVerified));
  const [autoDarkBg, setAutoDarkBg] = useState(() =>
    Boolean(cachedVerified && darkBgLogoCache.get(cachedVerified))
  );

  const activeSrc = index < sources.length ? sources[index] : '';

  useEffect(() => {
    const verified = resolvedLogoCache.get(station.stationuuid);
    setIndex(0);
    setLoaded(Boolean(verified));
    setAutoDarkBg(Boolean(verified && darkBgLogoCache.get(verified)));
    if (eager || verified) {
      setInView(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station.stationuuid, station.favicon]);

  useEffect(() => {
    if (eager) setInView(true);
  }, [eager]);

  useEffect(() => {
    if (inView) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  // Timeout ONLY once the image is actually in view and attempting to load
  useEffect(() => {
    if (!inView || !activeSrc || loaded) return;
    const timer = window.setTimeout(() => {
      failedUrlCache.add(activeSrc);
      setLoaded(false);
      setIndex((prev) => prev + 1);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [inView, activeSrc, loaded]);

  const advance = (failedSrc: string) => {
    failedUrlCache.add(failedSrc);
    if (resolvedLogoCache.get(station.stationuuid) === failedSrc) {
      resolvedLogoCache.delete(station.stationuuid);
    }
    setLoaded(false);
    setAutoDarkBg(false);
    setIndex((prev) => prev + 1);
  };

  const monogram = useMemo(() => getStationMonogram(station.name), [station.name]);
  const baseColor = useMemo(() => getStationColor(station.name), [station.name]);
  const hue = useMemo(() => getStationHue(station.name), [station.name]);
  const darkLogoBg = autoDarkBg || isWhiteLogoHint(activeSrc);
  const corsSafe = isCorsSafeLogoSrc(activeSrc);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden flex items-center justify-center select-none"
      style={{
        background: `linear-gradient(135deg, ${baseColor} 0%, hsl(${(hue + 28) % 360}, 58%, 24%) 100%)`,
      }}
    >
      {/* Instant broadcast monogram fallback (never blank white) */}
      <span
        aria-hidden="true"
        className="font-extrabold text-white tracking-tight leading-none text-[clamp(14px,32%,28px)] drop-shadow-xs"
      >
        {monogram}
      </span>

      {/* Verified real logo image overlay */}
      {inView && activeSrc && (
        <img
          key={activeSrc}
          src={activeSrc}
          alt={`${station.name} logosu`}
          referrerPolicy="no-referrer"
          crossOrigin={corsSafe ? 'anonymous' : undefined}
          loading="eager"
          decoding="async"
          onError={() => advance(activeSrc)}
          onLoad={(e) => {
            const img = e.currentTarget;
            const minWidth = isGoogleFaviconSource(activeSrc) ? 24 : 2;
            if (img.naturalWidth > 0 && img.naturalWidth < minWidth) {
              advance(activeSrc);
              return;
            }
            const needsDark = corsSafe ? detectBrightTransparentLogo(img) : false;
            darkBgLogoCache.set(activeSrc, needsDark);
            setAutoDarkBg(needsDark);
            resolvedLogoCache.set(station.stationuuid, activeSrc);
            setLoaded(true);
          }}
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-200 ${
            darkLogoBg ? 'bg-[#151923]' : 'bg-white'
          } ${loaded ? 'opacity-100' : 'opacity-0'} ${className}`}
        />
      )}
    </div>
  );
};
