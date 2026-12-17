import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Play,
  Plus,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TikTokAccountItem, TikTokVideoItem } from '../types/radio';
import { TikTokIcon } from './TikTokIcon';

interface TikTokSwipePlayerProps {
  videos: TikTokVideoItem[];
  startVideoId: string;
  contextLabel?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onClose: () => void;
  onSelectAccount: (username: string) => void;
  onVideoChange?: (video: TikTokVideoItem) => void;
  isSaved: (id: string) => boolean;
  isFollowing: (username: string) => boolean;
  onToggleSave: (video: TikTokVideoItem) => void;
  onToggleFollow: (acc: TikTokAccountItem) => void;
  onShare: (video: TikTokVideoItem) => void;
}

function formatCompactCount(num?: number): string {
  if (!num || !Number.isFinite(num) || num <= 0) return '';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace('.', ',')} Mr`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace('.', ',')} Mn`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace('.', ',')} B`;
  return String(num);
}

const SwipeAvatar: React.FC<{ name: string; src?: string }> = ({ name, src }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span className="text-sm font-extrabold text-white">
        {(name.replace(/^@/, '').trim()[0] || 'T').toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
};

interface SlideMediaProps {
  video: TikTokVideoItem;
  isActive: boolean;
  isNearby: boolean;
  userMuted: boolean;
  forceEmbed: boolean;
  onDoubleTapSave: () => void;
}

const TikTokSlideMedia: React.FC<SlideMediaProps> = ({
  video,
  isActive,
  isNearby,
  userMuted,
  forceEmbed,
  onDoubleTapSave,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const [resolvedUrl, setResolvedUrl] = useState(video.playUrl);
  const [resolving, setResolving] = useState(false);
  const [useEmbed, setUseEmbed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [pausedByTap, setPausedByTap] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [heartBurst, setHeartBurst] = useState(false);
  const retriedRef = useRef(false);

  useEffect(() => {
    setResolvedUrl(video.playUrl);
    setResolving(false);
    setUseEmbed(false);
    setPausedByTap(false);
    setBuffering(false);
    setProgress(0);
    setHeartBurst(false);
    retriedRef.current = false;
  }, [video.id, video.playUrl]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setCoverFailed(false);
  }, [video.cover]);

  const attemptPlay = useCallback(
    (el: HTMLVideoElement) => {
      el.muted = userMuted;
      el.volume = 1;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setPausedByTap(true);
        });
      }
    },
    [userMuted]
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !isActive || userMuted;
    if (isActive && !userMuted) el.volume = 1;
  }, [isActive, userMuted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isActive && !useEmbed && !forceEmbed) {
      setPausedByTap(false);
      if (el.currentTime > 0.4) {
        try {
          el.currentTime = 0;
        } catch {
          // ignore if metadata not yet seekable
        }
      }
      attemptPlay(el);
    } else {
      el.pause();
    }
  }, [isActive, useEmbed, forceEmbed, resolvedUrl, attemptPlay]);

  const resolveFreshUrl = useCallback(async () => {
    if (retriedRef.current) {
      setUseEmbed(true);
      return;
    }
    retriedRef.current = true;
    setResolving(true);
    try {
      const res = await fetch(
        `/api/tiktok/resolve?id=${encodeURIComponent(video.id)}&author=${encodeURIComponent(
          video.author
        )}`
      );
      if (!res.ok) throw new Error('Resolve failed');
      const data = (await res.json()) as { video?: TikTokVideoItem };
      if (data.video?.playUrl) {
        setResolvedUrl(data.video.playUrl);
      } else {
        setUseEmbed(true);
      }
    } catch {
      setUseEmbed(true);
    } finally {
      setResolving(false);
    }
  }, [video.id, video.author]);

  // Pre-resolve missing stream URLs while slide is nearby (active or next/prev)
  useEffect(() => {
    if (isNearby && !resolvedUrl && !resolving && !useEmbed && !forceEmbed && !retriedRef.current) {
      void resolveFreshUrl();
    }
  }, [isNearby, resolvedUrl, resolving, useEmbed, forceEmbed, resolveFreshUrl]);

  const handleStreamError = useCallback(async () => {
    if (!isNearby) return;
    await resolveFreshUrl();
  }, [isNearby, resolveFreshUrl]);

  const handleTogglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || useEmbed || forceEmbed) return;
    if (el.paused) {
      setPausedByTap(false);
      attemptPlay(el);
    } else {
      el.pause();
      setPausedByTap(true);
    }
  }, [attemptPlay, forceEmbed, useEmbed]);

  const handleVideoTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 650);
      onDoubleTapSave();
      return;
    }
    lastTapRef.current = now;
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      handleTogglePlay();
    }, 240);
  }, [handleTogglePlay, onDoubleTapSave]);

  const handleScrub = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el || !el.duration || !Number.isFinite(el.duration)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    try {
      el.currentTime = ratio * el.duration;
      setProgress(ratio * 100);
    } catch {
      // ignore
    }
  }, []);

  const renderCoverFallback = () =>
    !coverFailed && video.cover ? (
      <img
        src={video.cover}
        alt={video.title}
        referrerPolicy="no-referrer"
        onError={() => setCoverFailed(true)}
        className="w-full h-full object-cover"
      />
    ) : (
      <div className="w-full h-full bg-gradient-to-br from-stone-800 to-stone-950 flex flex-col items-center justify-center gap-2 text-stone-400 px-6 text-center">
        <TikTokIcon className="w-9 h-9 opacity-60" />
        <span className="text-sm font-bold">@{video.author}</span>
      </div>
    );

  if (!isNearby) {
    return <div className="w-full h-full">{renderCoverFallback()}</div>;
  }

  if (isActive && (useEmbed || forceEmbed)) {
    return (
      <iframe
        key={`tt-swipe-embed-${video.id}`}
        src={`https://www.tiktok.com/embed/v2/${encodeURIComponent(video.id)}?lang=tr-TR`}
        title={video.title}
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen
        className="w-full h-full border-0 bg-black"
      />
    );
  }

  return (
    <div className="w-full h-full relative bg-black flex items-center justify-center">
      {resolving || !resolvedUrl ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-stone-300">
          <Loader2 className="w-7 h-7 animate-spin" />
          <span className="text-xs font-semibold">Video yükleniyor…</span>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            key={`${video.id}-${resolvedUrl}`}
            src={`/api/tiktok/stream?url=${encodeURIComponent(resolvedUrl)}`}
            poster={video.cover || undefined}
            autoPlay={isActive}
            preload="auto"
            playsInline
            loop
            muted={!isActive || userMuted}
            onClick={handleVideoTap}
            onCanPlay={(e) => {
              setBuffering(false);
              if (isActive && !pausedByTap && e.currentTarget.paused) {
                attemptPlay(e.currentTarget);
              }
            }}
            onWaiting={() => {
              if (isActive) setBuffering(true);
            }}
            onPlaying={() => setBuffering(false)}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) {
                setProgress((el.currentTime / el.duration) * 100);
              }
            }}
            onError={() => void handleStreamError()}
            className="w-full h-full object-contain bg-black cursor-pointer"
          />

          {isActive && buffering && !pausedByTap && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
              </span>
            </div>
          )}

          {heartBurst && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
              <span className="w-20 h-20 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center text-rose-500 animate-ping">
                <Heart className="w-11 h-11 fill-current" />
              </span>
            </div>
          )}

          {isActive && pausedByTap && (
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label="Videoyu oynat"
              className="absolute inset-0 flex items-center justify-center bg-black/20 cursor-pointer"
            >
              <span className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center text-white shadow-xl">
                <Play className="w-7 h-7 fill-current ml-1" />
              </span>
            </button>
          )}

          {isActive && (
            <div
              onClick={handleScrub}
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Video ilerleme çubuğu"
              className="absolute inset-x-0 bottom-0 h-3 flex items-end z-30 cursor-pointer group/bar"
            >
              <div className="w-full h-[3px] group-hover/bar:h-[5px] bg-white/20 transition-all">
                <div
                  className="h-full bg-rose-500 transition-[width] duration-150 ease-linear"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const TikTokSwipePlayer: React.FC<TikTokSwipePlayerProps> = ({
  videos,
  startVideoId,
  contextLabel,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onClose,
  onSelectAccount,
  onVideoChange,
  isSaved,
  isFollowing,
  onToggleSave,
  onToggleFollow,
  onShare,
}) => {
  const initialIndex = Math.max(
    0,
    videos.findIndex((v) => v.id === startVideoId)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [userMuted, setUserMuted] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expandedCaptionId, setExpandedCaptionId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lastReportedIdRef = useRef<string>('');

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      await document.exitFullscreen?.().catch(() => {});
      try {
        await doc.webkitExitFullscreen?.();
      } catch {
        // ignore
      }
      setIsFullscreen(false);
      return;
    }
    const el = dialogRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // ignore if blocked by iframe/browser
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  // Lock background page scroll while full-screen swipe feed is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Jump cleanly to the tapped video on open
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;
    const idx = Math.max(
      0,
      videos.findIndex((v) => v.id === startVideoId)
    );
    setActiveIndex(idx);
    setUserMuted(false);
    requestAnimationFrame(() => {
      if (scrollerRef.current) {
        scrollerRef.current.scrollTo({
          top: idx * scrollerRef.current.clientHeight,
          behavior: 'auto',
        });
      }
    });
    // Only on initial open / startVideoId change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startVideoId]);

  // Notify parent when active slide changes (for watch history)
  useEffect(() => {
    const current = videos[activeIndex];
    if (!current) return;
    if (lastReportedIdRef.current !== current.id) {
      lastReportedIdRef.current = current.id;
      onVideoChange?.(current);
    }
  }, [activeIndex, videos, onVideoChange]);

  // Auto-load next batch when swiping near the end
  useEffect(() => {
    if (hasMore && !loadingMore && onLoadMore && activeIndex >= videos.length - 3) {
      onLoadMore();
    }
  }, [activeIndex, videos.length, hasMore, loadingMore, onLoadMore]);

  const handleToggleMute = useCallback(() => {
    setUserMuted((prev) => !prev);
  }, []);

  const scrollToIndex = useCallback(
    (nextIdx: number) => {
      const container = scrollerRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(videos.length - 1, nextIdx));
      container.scrollTo({
        top: clamped * container.clientHeight,
        behavior: 'smooth',
      });
    },
    [videos.length]
  );

  // Keyboard navigation (Up/Down/Escape/M/F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'j') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'k') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, onClose, scrollToIndex, handleToggleMute, toggleFullscreen]);

  const syncIndexFromScroll = useCallback(() => {
    const container = scrollerRef.current;
    if (!container || container.clientHeight <= 0) return;
    const nextIdx = Math.round(container.scrollTop / container.clientHeight);
    if (nextIdx >= 0 && nextIdx < videos.length && nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
      setForceEmbed(false);
    }
  }, [activeIndex, videos.length]);

  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;
    const onScrollEnd = () => syncIndexFromScroll();
    container.addEventListener('scrollend', onScrollEnd);
    return () => container.removeEventListener('scrollend', onScrollEnd);
  }, [syncIndexFromScroll]);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="TikTok kaydırmalı video akışı"
      className="fixed inset-0 z-50 bg-black text-white select-none"
    >
      {/* Top Overlay Navigation Bar */}
      <div className="fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-3 px-3 sm:px-6 pt-[max(12px,env(safe-area-inset-top))] pb-3 pointer-events-none bg-gradient-to-b from-black/75 via-black/30 to-transparent">
        <div className="flex items-center gap-3 pointer-events-auto">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{contextLabel || 'Akışa dön'}</span>
          </button>

          <span className="text-xs font-bold text-white/85 tabular-nums drop-shadow">
            {activeIndex + 1} / {videos.length}
            {hasMore ? '+' : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setForceEmbed((f) => !f)}
            className="min-h-[44px] px-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-semibold transition cursor-pointer hidden sm:inline-flex items-center whitespace-nowrap"
          >
            {forceEmbed ? 'Hızlı Oynatıcı' : 'TikTok Oynatıcı'}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
            className="min-h-[44px] px-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-bold hidden sm:inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Küçült' : 'Tam Ekran'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={userMuted ? 'Sesi aç' : 'Sesi kapat'}
            aria-pressed={userMuted}
            className={`min-h-[44px] px-3.5 rounded-full backdrop-blur-md border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              userMuted
                ? 'bg-rose-600/90 hover:bg-rose-500 border-rose-400/50 text-white'
                : 'bg-black/55 hover:bg-black/75 border-white/15 text-white'
            }`}
          >
            {userMuted ? <VolumeX className="w-4 h-4 shrink-0" /> : <Volume2 className="w-4 h-4 shrink-0" />}
            <span>{userMuted ? 'Ses Kapalı' : 'Ses Açık'}</span>
          </button>
        </div>
      </div>

      {/* Desktop / Tablet / Smartboard Previous & Next Floating Controls */}
      <div className="hidden sm:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col gap-3">
        <button
          type="button"
          disabled={activeIndex <= 0}
          onClick={() => scrollToIndex(activeIndex - 1)}
          aria-label="Önceki video"
          className="w-13 h-13 rounded-full bg-white/12 hover:bg-white/25 disabled:opacity-30 backdrop-blur-md border border-white/15 flex items-center justify-center transition cursor-pointer disabled:cursor-default"
        >
          <ChevronUp className="w-6 h-6" />
        </button>
        <button
          type="button"
          disabled={activeIndex >= videos.length - 1 && !hasMore}
          onClick={() => scrollToIndex(activeIndex + 1)}
          aria-label="Sonraki video"
          className="w-13 h-13 rounded-full bg-white/12 hover:bg-white/25 disabled:opacity-30 backdrop-blur-md border border-white/15 flex items-center justify-center transition cursor-pointer disabled:cursor-default"
        >
          {loadingMore && activeIndex >= videos.length - 1 ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <ChevronDown className="w-6 h-6" />
          )}
        </button>
      </div>

      {/* Vertical Snap Scroller */}
      <div
        ref={scrollerRef}
        onScroll={syncIndexFromScroll}
        className="h-[100dvh] w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar overscroll-contain touch-pan-y"
      >
        {videos.map((video, idx) => {
          const isActive = idx === activeIndex;
          const isNearby = Math.abs(idx - activeIndex) <= 1;
          const saved = isSaved(video.id);
          const following = isFollowing(video.author);
          const expanded = expandedCaptionId === video.id;
          const statsLine = [
            video.plays ? `${formatCompactCount(video.plays)} izlenme` : '',
            video.likes ? `${formatCompactCount(video.likes)} beğeni` : '',
            video.comments ? `${formatCompactCount(video.comments)} yorum` : '',
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <section
              key={video.id}
              aria-label={`TikTok videosu: ${video.title}`}
              className="h-[100dvh] w-full snap-start snap-always relative flex items-center justify-center bg-black overflow-hidden"
            >
              {/* Subtle ambient cover blur behind stage on Tablet / PC / Smartboard */}
              {isNearby && video.cover && (
                <img
                  src={video.cover}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hidden sm:block pointer-events-none absolute inset-0 w-full h-full object-cover opacity-25 blur-3xl scale-110"
                />
              )}

              <div className="relative z-10 w-full h-full sm:max-w-[460px] xl:max-w-[520px] 2xl:max-w-[560px] sm:h-[calc(100dvh-28px)] sm:rounded-2xl overflow-hidden bg-black sm:ring-1 sm:ring-white/15 shadow-2xl">
                <TikTokSlideMedia
                  video={video}
                  isActive={isActive}
                  isNearby={isNearby}
                  userMuted={userMuted}
                  forceEmbed={isActive && forceEmbed}
                  onDoubleTapSave={() => {
                    if (!saved) onToggleSave(video);
                  }}
                />

                {/* Bottom Contrast Scrim */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/90 via-black/45 to-transparent z-10" />

                {/* Right Vertical Action Rail (Thumb Zone) */}
                <div className="absolute right-2.5 sm:right-3.5 bottom-[max(84px,calc(env(safe-area-inset-bottom)+72px))] sm:bottom-8 z-20 flex flex-col items-center gap-3.5">
                  <div className="relative mb-1">
                    <button
                      type="button"
                      onClick={() => onSelectAccount(video.author)}
                      aria-label={`@${video.author} profilini aç`}
                      className="w-12 h-12 rounded-full overflow-hidden ring-2 ring-white bg-stone-800 flex items-center justify-center cursor-pointer shadow-lg"
                    >
                      <SwipeAvatar
                        name={video.authorNickname || video.author}
                        src={video.authorAvatar}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onToggleFollow({
                          id: video.author,
                          username: video.author,
                          nickname: video.authorNickname || video.author,
                          avatar: video.authorAvatar || '',
                          verified: video.verified,
                        })
                      }
                      aria-label={following ? 'Takipten çık' : 'Takip et'}
                      className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full flex items-center justify-center shadow-md cursor-pointer transition ${
                        following ? 'bg-white text-stone-900' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {following ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleSave(video)}
                    aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                    className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center cursor-pointer"
                  >
                    <span
                      className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition ${
                        saved ? 'bg-rose-600 text-white' : 'bg-black/45 hover:bg-black/65 text-white'
                      }`}
                    >
                      <Bookmark className={`w-5 h-5 ${saved ? 'fill-current' : ''}`} />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow">
                      {saved ? 'Kaydedildi' : 'Kaydet'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onShare(video)}
                    aria-label="Videoyu paylaş"
                    className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center cursor-pointer"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md flex items-center justify-center transition">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow">Paylaş</span>
                  </button>

                  <a
                    href={`https://www.tiktok.com/@${encodeURIComponent(
                      video.author
                    )}/video/${encodeURIComponent(video.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="TikTok'ta Aç"
                    className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md flex items-center justify-center transition">
                      <ExternalLink className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow">Aç</span>
                  </a>
                </div>

                {/* Bottom-Left Creator & Caption Info */}
                <div className="absolute left-3.5 right-20 bottom-[max(20px,calc(env(safe-area-inset-bottom)+18px))] z-20 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onSelectAccount(video.author)}
                      className="inline-flex items-center gap-1.5 text-sm font-extrabold tracking-tight hover:underline cursor-pointer drop-shadow min-h-[28px]"
                    >
                      <span>@{video.author}</span>
                      {video.verified && <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>

                    {!following && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleFollow({
                            id: video.author,
                            username: video.author,
                            nickname: video.authorNickname || video.author,
                            avatar: video.authorAvatar || '',
                            verified: video.verified,
                          })
                        }
                        className="px-2.5 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-[11px] font-bold cursor-pointer transition"
                      >
                        Takip et
                      </button>
                    )}
                  </div>

                  {video.title && (
                    <button
                      type="button"
                      onClick={() => setExpandedCaptionId(expanded ? null : video.id)}
                      className="text-left block w-full cursor-pointer"
                    >
                      <p
                        className={`text-[13px] sm:text-sm text-white/95 leading-snug drop-shadow ${
                          expanded ? 'max-h-36 overflow-y-auto' : 'line-clamp-2'
                        }`}
                      >
                        {video.title}
                      </p>
                    </button>
                  )}

                  {video.musicTitle && (
                    <div className="flex items-center gap-1.5 text-xs text-white/85 drop-shadow">
                      <Music2 className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      <span className="truncate">{video.musicTitle}</span>
                    </div>
                  )}

                  {statsLine && (
                    <div className="text-[11px] font-semibold text-white/75 tabular-nums drop-shadow">
                      {statsLine}
                    </div>
                  )}

                  {idx === 0 && videos.length > 1 && (
                    <div className="sm:hidden text-[11px] font-medium text-white/65 pt-0.5">
                      Sonraki video için yukarı kaydır
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
