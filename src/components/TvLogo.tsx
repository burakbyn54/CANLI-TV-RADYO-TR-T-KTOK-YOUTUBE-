import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TvChannel } from '../types/radio';
import {
  getStationColor,
  getStationHue,
  getStationMonogram,
  isWhiteLogoHint,
} from '../utils/turkish';

interface TvLogoProps {
  channel: TvChannel;
  className?: string;
  eager?: boolean;
}

const resolvedTvLogoCache = new Map<string, string>();
const failedTvUrlCache = new Set<string>();

function buildTvLogoSources(rawLogo: string): string[] {
  const trimmed = (rawLogo || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('/') || trimmed.startsWith('data:')) {
    return [trimmed];
  }
  const proxied = `/api/logo?url=${encodeURIComponent(trimmed)}`;
  if (/imgur\.com/i.test(trimmed)) {
    return [proxied, trimmed];
  }
  return [trimmed, proxied];
}

export const TvLogo: React.FC<TvLogoProps> = ({
  channel,
  className = '',
  eager = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rawSources = useMemo(() => buildTvLogoSources(channel.logo), [channel.logo]);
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

  const activeSrc = index < sources.length ? sources[index] : '';

  useEffect(() => {
    const verified = resolvedTvLogoCache.get(channel.id);
    setIndex(0);
    setLoaded(Boolean(verified));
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
    setIndex((prev) => prev + 1);
  };

  const monogram = useMemo(() => getStationMonogram(channel.name), [channel.name]);
  const baseColor = useMemo(() => getStationColor(channel.name), [channel.name]);
  const hue = useMemo(() => getStationHue(channel.name), [channel.name]);
  const darkLogoBg = isWhiteLogoHint(activeSrc);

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
          loading="eager"
          decoding="async"
          onError={() => advance(activeSrc)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalWidth < 2) {
              advance(activeSrc);
              return;
            }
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
