import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Hand,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Share2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { YouTubeChannelItem, YouTubeVideoItem } from '../types/radio';

interface YouTubeSwipePlayerProps {
  videos: YouTubeVideoItem[];
  startVideoId: string;
  contextLabel?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onClose: () => void;
  onSwitchToStandardWatch?: (video: YouTubeVideoItem) => void;
  onSelectChannel: (channelId: string) => void;
  onVideoChange?: (video: YouTubeVideoItem) => void;
  isSaved: (id: string) => boolean;
  isSubscribed: (channelId: string) => boolean;
  onToggleSave: (video: YouTubeVideoItem) => void;
  onToggleSubscribe: (channel: YouTubeChannelItem) => void;
  onShare: (video: YouTubeVideoItem) => void;
}

const SwipeChannelAvatar: React.FC<{ name: string; src?: string }> = ({ name, src }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span className="text-sm font-extrabold text-white">
        {(name.trim()[0] || 'Y').toUpperCase()}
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

const SwipeThumbPoster: React.FC<{ item: YouTubeVideoItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.thumbnail]);

  if (!item.thumbnail || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-stone-800 to-stone-950 flex flex-col items-center justify-center gap-2 text-stone-400 px-6 text-center">
        <Play className="w-9 h-9 opacity-60" />
        <span className="text-sm font-bold line-clamp-2">{item.title}</span>
      </div>
    );
  }

  return (
    <img
      src={item.thumbnail}
      alt={item.title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
};

export const YouTubeSwipePlayer: React.FC<YouTubeSwipePlayerProps> = ({
  videos,
  startVideoId,
  contextLabel,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onClose,
  onSwitchToStandardWatch,
  onSelectChannel,
  onVideoChange,
  isSaved,
  isSubscribed,
  onToggleSave,
  onToggleSubscribe,
  onShare,
}) => {
  const initialIndex = Math.max(
    0,
    videos.findIndex((v) => v.id === startVideoId)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [userMuted, setUserMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ytState, setYtState] = useState<number>(-1);
  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expandedTitleId, setExpandedTitleId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastReportedIdRef = useRef<string>('');
  const ytStateRef = useRef<number>(-1);
  const userMutedRef = useRef(false);
  const userPausedRef = useRef(false);
  const autoplayWatchdogRef = useRef<number | null>(null);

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

  useEffect(() => {
    ytStateRef.current = ytState;
  }, [ytState]);

  useEffect(() => {
    userMutedRef.current = userMuted;
  }, [userMuted]);

  // Lock background page scroll
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Scroll cleanly to initial video on open
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;
    const idx = Math.max(
      0,
      videos.findIndex((v) => v.id === startVideoId)
    );
    setActiveIndex(idx);
    setUserMuted(false);
    userMutedRef.current = false;
    setPaused(false);
    userPausedRef.current = false;
    setYtState(-1);
    ytStateRef.current = -1;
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

  // Notify parent when active video changes
  useEffect(() => {
    const current = videos[activeIndex];
    if (!current) return;
    if (lastReportedIdRef.current !== current.id) {
      lastReportedIdRef.current = current.id;
      onVideoChange?.(current);
    }
  }, [activeIndex, videos, onVideoChange]);

  // Auto-load more when swiping near the end
  useEffect(() => {
    if (hasMore && !loadingMore && onLoadMore && activeIndex >= videos.length - 3) {
      onLoadMore();
    }
  }, [activeIndex, videos.length, hasMore, loadingMore, onLoadMore]);

  const sendPlayerCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = activeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);

  const syncAudioState = useCallback(() => {
    if (userMutedRef.current) {
      sendPlayerCommand('mute');
    } else {
      sendPlayerCommand('unMute');
      sendPlayerCommand('setVolume', [100]);
    }
  }, [sendPlayerCommand]);

  const scheduleAutoplayWatchdog = useCallback(() => {
    if (autoplayWatchdogRef.current) {
      window.clearTimeout(autoplayWatchdogRef.current);
    }
    autoplayWatchdogRef.current = window.setTimeout(() => {
      if (userPausedRef.current) return;
      const st = ytStateRef.current;
      // Retry playback respecting only user's explicit mute choice (never auto-mute)
      if (st !== 1 && st !== 3) {
        syncAudioState();
        sendPlayerCommand('playVideo');
      }
    }, 650);
  }, [sendPlayerCommand, syncAudioState]);

  useEffect(() => {
    return () => {
      if (autoplayWatchdogRef.current) {
        window.clearTimeout(autoplayWatchdogRef.current);
      }
    };
  }, []);

  // Listen to YouTube IFrame API postMessage events for instant autoplay verification
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== 'string' ||
        (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com'))
      ) {
        return;
      }
      let payload: { event?: string; info?: { playerState?: number } | number } | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as { event?: string; info?: { playerState?: number } | number };
      }
      if (!payload) return;

      if (payload.event === 'onReady') {
        if (!userPausedRef.current) {
          syncAudioState();
          sendPlayerCommand('playVideo');
          scheduleAutoplayWatchdog();
        }
        return;
      }

      const rawState =
        payload.event === 'onStateChange' && typeof payload.info === 'number'
          ? payload.info
          : payload.event === 'infoDelivery' &&
            payload.info &&
            typeof payload.info === 'object' &&
            typeof payload.info.playerState === 'number'
          ? payload.info.playerState
          : null;

      if (rawState !== null) {
        ytStateRef.current = rawState;
        setYtState(rawState);
        if (rawState === 1 || rawState === 3) {
          if (autoplayWatchdogRef.current) {
            window.clearTimeout(autoplayWatchdogRef.current);
          }
          syncAudioState();
          if (!userPausedRef.current) setPaused(false);
        } else if (rawState === 5 && !userPausedRef.current) {
          syncAudioState();
          sendPlayerCommand('playVideo');
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendPlayerCommand, syncAudioState, scheduleAutoplayWatchdog]);

  const handleIframeLoad = useCallback(() => {
    const win = activeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
    if (!userPausedRef.current) {
      syncAudioState();
      sendPlayerCommand('playVideo');
      scheduleAutoplayWatchdog();
    }
  }, [sendPlayerCommand, syncAudioState, scheduleAutoplayWatchdog]);

  const toggleMute = useCallback(() => {
    setUserMuted((prev) => {
      const next = !prev;
      userMutedRef.current = next;
      syncAudioState();
      return next;
    });
  }, [syncAudioState]);

  const togglePlayPause = useCallback(() => {
    const currentlyPlaying = ytStateRef.current === 1 || ytStateRef.current === 3;
    if (currentlyPlaying && !paused) {
      userPausedRef.current = true;
      setPaused(true);
      sendPlayerCommand('pauseVideo');
    } else {
      userPausedRef.current = false;
      setPaused(false);
      syncAudioState();
      sendPlayerCommand('playVideo');
    }
  }, [paused, sendPlayerCommand, syncAudioState]);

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

  // Keyboard navigation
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
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, onClose, scrollToIndex, toggleMute, togglePlayPause, toggleFullscreen]);

  const syncIndexFromScroll = useCallback(() => {
    const container = scrollerRef.current;
    if (!container || container.clientHeight <= 0) return;
    const nextIdx = Math.round(container.scrollTop / container.clientHeight);
    if (nextIdx >= 0 && nextIdx < videos.length && nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
      userPausedRef.current = false;
      setPaused(false);
      setYtState(-1);
      ytStateRef.current = -1;
      setControlsUnlocked(false);
    }
  }, [activeIndex, videos.length]);

  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;
    const onScrollEnd = () => syncIndexFromScroll();
    container.addEventListener('scrollend', onScrollEnd);
    return () => container.removeEventListener('scrollend', onScrollEnd);
  }, [syncIndexFromScroll]);

  const activeVideo = videos[activeIndex];
  const originParam =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="YouTube kaydırmalı video akışı"
      className="fixed inset-0 z-50 bg-black text-white select-none"
    >
      {/* Top Overlay Navigation Bar */}
      <div className="fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-6 pt-[max(12px,env(safe-area-inset-top))] pb-3 pointer-events-none bg-gradient-to-b from-black/80 via-black/35 to-transparent">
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
            onClick={() => setControlsUnlocked((u) => !u)}
            title={
              controlsUnlocked
                ? 'Kaydırma moduna dön'
                : 'Oynatıcı kontrollerini (süre/kalite) aç'
            }
            className={`min-h-[44px] px-3 rounded-full backdrop-blur-md border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
              controlsUnlocked
                ? 'bg-rose-600 border-rose-500 text-white'
                : 'bg-black/55 hover:bg-black/75 border-white/15 text-white'
            }`}
          >
            {controlsUnlocked ? (
              <>
                <Hand className="w-4 h-4" />
                <span className="hidden sm:inline">Kaydırmayı Aç</span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">Kontroller</span>
              </>
            )}
          </button>

          {onSwitchToStandardWatch && activeVideo && (
            <button
              type="button"
              onClick={() => onSwitchToStandardWatch(activeVideo)}
              title="Standart izleme sayfasına geç"
              className="min-h-[44px] px-3 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-semibold hidden md:inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Detaylı İzle</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
            className="min-h-[44px] px-3 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-bold hidden sm:inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Küçült' : 'Tam Ekran'}</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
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
          const subbed = video.channelId ? isSubscribed(video.channelId) : false;
          const expanded = expandedTitleId === video.id;
          const metaLine = [video.views, video.publishedAt].filter(Boolean).join(' · ');

          return (
            <section
              key={video.id}
              aria-label={`YouTube videosu: ${video.title}`}
              className="h-[100dvh] w-full snap-start snap-always relative flex items-center justify-center bg-black overflow-hidden"
            >
              {/* Subtle ambient thumbnail blur on Tablet / PC / Smartboard */}
              {isNearby && video.thumbnail && (
                <img
                  src={video.thumbnail}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hidden sm:block pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110"
                />
              )}

              <div
                className={
                  video.isShort
                    ? 'relative z-10 w-full h-full sm:max-w-[460px] xl:max-w-[520px] 2xl:max-w-[560px] sm:h-[calc(100dvh-28px)] sm:rounded-2xl overflow-hidden bg-black sm:ring-1 sm:ring-white/15 shadow-2xl'
                    : 'relative z-10 w-full h-full flex items-center justify-center bg-transparent'
                }
              >
                {/* Video Stage */}
                <div
                  className={
                    video.isShort
                      ? 'w-full h-full relative bg-black'
                      : 'w-full max-w-4xl 2xl:max-w-6xl aspect-video sm:rounded-2xl overflow-hidden bg-black sm:ring-1 sm:ring-white/15 shadow-2xl relative'
                  }
                >
                  {isActive ? (
                    <iframe
                      ref={activeIframeRef}
                      key={`yt-swipe-${video.id}`}
                      onLoad={handleIframeLoad}
                      src={`https://www.youtube.com/embed/${encodeURIComponent(
                        video.id
                      )}?autoplay=1&rel=0&playsinline=1&loop=1&playlist=${encodeURIComponent(
                        video.id
                      )}&enablejsapi=1${originParam}&mute=0`}
                      title={video.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      className="w-full h-full border-0 bg-black"
                    />
                  ) : isNearby ? (
                    <SwipeThumbPoster item={video} />
                  ) : (
                    <SwipeThumbPoster item={video} />
                  )}
                </div>

                {/* Transparent Touch-Swipe & Tap-to-Pause Overlay over Iframe */}
                {isActive && !controlsUnlocked && (
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={paused ? 'Videoyu oynat' : 'Videoyu duraklat'}
                    className="absolute inset-0 z-10 touch-pan-y bg-transparent cursor-pointer focus:outline-none"
                  >
                    {paused && (
                      <span className="inline-flex w-16 h-16 rounded-full bg-black/60 backdrop-blur-md items-center justify-center text-white shadow-xl">
                        <Play className="w-7 h-7 fill-current ml-1" />
                      </span>
                    )}
                  </button>
                )}

                {/* Bottom Contrast Scrim */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent z-10" />

                {/* Right Vertical Action Rail */}
                <div className="absolute right-2.5 sm:right-4 bottom-[max(84px,calc(env(safe-area-inset-bottom)+72px))] sm:bottom-8 z-20 flex flex-col items-center gap-3.5">
                  {video.channelId && (
                    <div className="relative mb-1">
                      <button
                        type="button"
                        onClick={() => onSelectChannel(video.channelId!)}
                        aria-label={`${video.channel} kanalını aç`}
                        className="w-12 h-12 rounded-full overflow-hidden ring-2 ring-white bg-stone-800 flex items-center justify-center cursor-pointer shadow-lg"
                      >
                        <SwipeChannelAvatar name={video.channel} src={video.channelAvatar} />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onToggleSubscribe({
                            id: video.channelId!,
                            title: video.channel,
                            avatar: video.channelAvatar || '',
                          })
                        }
                        aria-label={subbed ? 'Abonelikten çık' : 'Abone ol'}
                        className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full flex items-center justify-center shadow-md cursor-pointer transition ${
                          subbed ? 'bg-white text-stone-900' : 'bg-[#FF0000] text-white'
                        }`}
                      >
                        {subbed ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}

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
                    href={
                      video.isShort
                        ? `https://www.youtube.com/shorts/${encodeURIComponent(video.id)}`
                        : `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="YouTube'da Aç"
                    className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center"
                  >
                    <span className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md flex items-center justify-center transition">
                      <ExternalLink className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-semibold drop-shadow">Aç</span>
                  </a>
                </div>

                {/* Bottom-Left Channel & Video Metadata */}
                <div className="absolute left-3.5 right-20 bottom-[max(20px,calc(env(safe-area-inset-bottom)+18px))] z-20 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={!video.channelId}
                      onClick={() => video.channelId && onSelectChannel(video.channelId)}
                      className={`text-sm font-extrabold tracking-tight drop-shadow min-h-[28px] text-left ${
                        video.channelId ? 'hover:underline cursor-pointer' : ''
                      }`}
                    >
                      {video.channel || 'YouTube'}
                    </button>

                    {video.channelId && !subbed && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleSubscribe({
                            id: video.channelId!,
                            title: video.channel,
                            avatar: video.channelAvatar || '',
                          })
                        }
                        className="px-2.5 py-0.5 rounded-md bg-[#FF0000] hover:bg-red-500 text-[11px] font-bold cursor-pointer transition"
                      >
                        Abone ol
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedTitleId(expanded ? null : video.id)}
                    className="text-left block w-full cursor-pointer"
                  >
                    <p
                      className={`text-[13px] sm:text-sm text-white/95 font-medium leading-snug drop-shadow ${
                        expanded ? 'max-h-36 overflow-y-auto' : 'line-clamp-2'
                      }`}
                    >
                      {video.title}
                    </p>
                  </button>

                  {metaLine && (
                    <div className="text-[11px] font-semibold text-white/75 tabular-nums drop-shadow">
                      {metaLine}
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
