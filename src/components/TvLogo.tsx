import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TvChannel } from '../types/radio';
import {
  getStationColor,
  getStationHue,
  getStationMonogram,
  getTvLogoSources,
  isWhiteLogoHint,
} from '../utils/turkish';

interface TvLogoProps {
  channel: TvChannel;
  className?: string;
  eager?: boolean;
}

const resolvedTvLogoCache = new Map<string, string>();
const darkBgTvLogoCache = new Map<string, boolean>();
const failedTvUrlCache = new Set<string>();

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

export const TvLogo: React.FC<TvLogoProps> = ({
  channel,
  className = '',
  eager = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rawSources = useMemo(() => getTvLogoSources(channel), [channel]);
  const sources = useMemo(() => {
    const verified = resolvedTvLogoCache.get(channel.id);
    const ordered = rawSources.filter((src) => !failedTvUrlCache.has(src));
    if (verified && !failedTvUrlCache.has(verified)) {
      return [verified, ...ordered.filter((s) => s !== verified)];
    }
    return ordered;
  }, [rawSources, channel.id]);

  const cachedVerified = resolvedTvLogoCache.get(channel.id);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(() => Boolean(cachedVerified && sources[0] === cachedVerified));
  const [inView, setInView] = useState(() => eager || Boolean(cachedVerified));
  const [autoDarkBg, setAutoDarkBg] = useState(() =>
    Boolean(cachedVerified && darkBgTvLogoCache.get(cachedVerified))
  );

  const activeSrc = index < sources.length ? sources[index] : '';

  useEffect(() => {
    const verified = resolvedTvLogoCache.get(channel.id);
    setIndex(0);
    setLoaded(Boolean(verified));
    setAutoDarkBg(Boolean(verified && darkBgTvLogoCache.get(verified)));
    if (eager || verified) {
      setInView(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, channel.logo]);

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

  useEffect(() => {
    if (!inView || !activeSrc || loaded) return;
    const timer = window.setTimeout(() => {
      failedTvUrlCache.add(activeSrc);
      setLoaded(false);
      setIndex((prev) => prev + 1);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [inView, activeSrc, loaded]);

  const advance = (failedSrc: string) => {
    failedTvUrlCache.add(failedSrc);
    if (resolvedTvLogoCache.get(channel.id) === failedSrc) {
      resolvedTvLogoCache.delete(channel.id);
    }
    setLoaded(false);
    setAutoDarkBg(false);
    setIndex((prev) => prev + 1);
  };

  const monogram = useMemo(() => getStationMonogram(channel.name), [channel.name]);
  const baseColor = useMemo(() => getStationColor(channel.name), [channel.name]);
  const hue = useMemo(() => getStationHue(channel.name), [channel.name]);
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
      <span
        aria-hidden="true"
        className="font-extrabold text-white tracking-tight leading-none text-[clamp(14px,32%,28px)] drop-shadow-xs"
      >
        {monogram}
      </span>

      {inView && activeSrc && (
        <img
          key={activeSrc}
          src={activeSrc}
          alt={`${channel.name} logosu`}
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
            darkBgTvLogoCache.set(activeSrc, needsDark);
            setAutoDarkBg(needsDark);
            resolvedTvLogoCache.set(channel.id, activeSrc);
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
