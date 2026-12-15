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
const failedUrlCache = new Set<string>();

function isGoogleFaviconSource(src: string): boolean {
  return /google\.com(?:%2F|\/)s2(?:%2F|\/)favicons/i.test(src);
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

  const activeSrc = index < sources.length ? sources[index] : '';

  useEffect(() => {
    const verified = resolvedLogoCache.get(station.stationuuid);
    setIndex(0);
    setLoaded(Boolean(verified));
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
    setIndex((prev) => prev + 1);
  };

  const monogram = useMemo(() => getStationMonogram(station.name), [station.name]);
  const baseColor = useMemo(() => getStationColor(station.name), [station.name]);
  const hue = useMemo(() => getStationHue(station.name), [station.name]);
  const darkLogoBg = isWhiteLogoHint(activeSrc);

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
