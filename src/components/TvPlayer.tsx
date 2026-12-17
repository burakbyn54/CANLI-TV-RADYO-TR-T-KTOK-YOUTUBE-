import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { TvChannel } from '../types/radio';
import { TvLogo } from './TvLogo';

interface TvPlayerProps {
  channel: TvChannel | null;
  channels: TvChannel[];
  isFavorite: boolean;
  onClose: () => void;
  onSelectChannel: (channel: TvChannel) => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: () => void;
}

type StreamStatus = 'connecting' | 'playing' | 'buffering' | 'paused' | 'error';

interface WebkitVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
}

interface LockableScreenOrientation {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
}

export const TvPlayer: React.FC<TvPlayerProps> = ({
  channel,
  channels,
  isFavorite,
  onClose,
  onSelectChannel,
  onPrev,
  onNext,
  onToggleFavorite,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth > window.innerHeight && window.innerHeight <= 560
      : false
  );
  const [cssLandscape, setCssLandscape] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [attemptIndex, setAttemptIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);

  const isLandscapeTheater = isCompactLandscape || cssLandscape || isFullscreen;

  // Build ordered playback candidate list: HTTPS direct + proxy fallback, HTTP proxy directly
  const candidates = useMemo(() => {
    if (!channel) return [];
    const rawUrls = [channel.url, ...(channel.alts || [])].filter(Boolean);
    const list: { src: string; viaProxy: boolean }[] = [];
    for (const raw of rawUrls) {
      if (raw.startsWith('http://')) {
        list.push({ src: `/api/hls?url=${encodeURIComponent(raw)}`, viaProxy: true });
      } else {
        list.push({ src: raw, viaProxy: false });
        list.push({ src: `/api/hls?url=${encodeURIComponent(raw)}`, viaProxy: true });
      }
    }
    return list;
  }, [channel]);

  useEffect(() => {
    setAttemptIndex(0);
    setRetryNonce(0);
    setErrorMsg(null);
    setStatus('connecting');
    setIsPaused(false);
  }, [channel?.id]);

  // Reset landscape & unlock orientation when player closes
  useEffect(() => {
    if (!channel) {
      setCssLandscape(false);
      try {
        (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
      } catch {
        // ignore unsupported orientation unlock
      }
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
  }, [channel]);

  // Track physical viewport rotation / compact landscape dimensions
  useEffect(() => {
    const updateOrientation = () => {
      const landscape = window.innerWidth > window.innerHeight;
      const compact = landscape && window.innerHeight <= 560;
      setIsCompactLandscape(compact);
      // If user physically rotated the phone to landscape, disable CSS 90deg fallback so it doesn't double-rotate
      if (landscape) {
        setCssLandscape(false);
      }
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Sync mute & volume to video element
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = isMuted;
  }, [volume, isMuted, channel?.id]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        try {
          (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Auto-hide theater overlay controls after 3.5s while playing in landscape theater
  useEffect(() => {
    if (!isLandscapeTheater) {
      setControlsVisible(true);
      return;
    }
    if (!controlsVisible || status !== 'playing') return;
    const timer = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [isLandscapeTheater, controlsVisible, status, channel?.id]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
  }, []);

  // Attach HLS stream with automatic fallback to proxy & alt streams
  useEffect(() => {
    const video = videoRef.current;
    if (!channel || !video || candidates.length === 0) return;

    const currentCandidate = candidates[attemptIndex];
    if (!currentCandidate) {
      setStatus('error');
      setErrorMsg(
        channel.geoBlocked
          ? 'Bu kanal Türkiye dışından erişime kısıtlı veya yayın şu an kapalı olabilir.'
          : 'Yayın şu an açılamıyor. Alternatif bir kanal seçebilir veya yeniden deneyebilirsin.'
      );
      return;
    }

    let destroyed = false;
    setStatus('connecting');
    setErrorMsg(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const advanceCandidate = () => {
      if (destroyed) return;
      if (attemptIndex + 1 < candidates.length) {
        setAttemptIndex((prev) => prev + 1);
      } else {
        setStatus('error');
        setErrorMsg(
          channel.geoBlocked
            ? 'Bu kanal Türkiye dışından erişime kısıtlı veya yayın şu an kapalı olabilir.'
            : 'Yayın şu an açılamıyor. Yeniden dene veya başka bir kanal seç.'
        );
      }
    };

    const startPlay = () => {
      video.play().catch(() => {
        if (!destroyed && video.paused) {
          setIsPaused(true);
          setStatus('paused');
        }
      });
    };

    const onPlaying = () => {
      if (destroyed) return;
      setIsPaused(false);
      setStatus('playing');
      setErrorMsg(null);
    };
    const onWaiting = () => {
      if (!destroyed && !video.paused) setStatus('buffering');
    };
    const onPause = () => {
      if (!destroyed) {
        setIsPaused(true);
        setStatus((prev) => (prev === 'error' ? 'error' : 'paused'));
      }
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('pause', onPause);

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 20,
        manifestLoadingTimeOut: 9000,
        levelLoadingTimeOut: 9000,
        fragLoadingTimeOut: 12000,
      });
      hlsRef.current = hls;

      let mediaRecoverAttempts = 0;
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (!destroyed) {
          hls.loadSource(currentCandidate.src);
        }
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!destroyed) startPlay();
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (destroyed || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoverAttempts < 1) {
          mediaRecoverAttempts += 1;
          hls.recoverMediaError();
          return;
        }
        hls.destroy();
        hlsRef.current = null;
        advanceCandidate();
      });

      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      const onNativeError = () => advanceCandidate();
      const onLoadedMeta = () => startPlay();
      video.addEventListener('error', onNativeError);
      video.addEventListener('loadedmetadata', onLoadedMeta);
      video.src = currentCandidate.src;
      return () => {
        destroyed = true;
        video.removeEventListener('error', onNativeError);
        video.removeEventListener('loadedmetadata', onLoadedMeta);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('waiting', onWaiting);
        video.removeEventListener('pause', onPause);
        video.removeAttribute('src');
        video.load();
      };
    } else {
      setStatus('error');
      setErrorMsg('Tarayıcın canlı TV video akışını desteklemiyor.');
    }

    return () => {
      destroyed = true;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('pause', onPause);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [channel, candidates, attemptIndex, retryNonce]);

  const togglePlayPause = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      setStatus('connecting');
      v.play().catch(() => {
        setStatus('paused');
      });
    } else {
      v.pause();
    }
    setControlsVisible(true);
  }, []);

  const handleVideoTap = useCallback(() => {
    if (isLandscapeTheater) {
      setControlsVisible((v) => !v);
    } else {
      togglePlayPause();
    }
  }, [isLandscapeTheater, togglePlayPause]);

  // One-tap Landscape Watch for phones (works even when system Auto-Rotate is OFF or on iOS!)
  const toggleLandscapeMode = useCallback(async () => {
    setControlsVisible(true);

    if (cssLandscape) {
      setCssLandscape(false);
      return;
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      try {
        (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
      } catch {
        // ignore
      }
      return;
    }

    if (isCompactLandscape) {
      // Already physically rotated landscape — try fullscreen on top
      const host = dialogRef.current || containerRef.current;
      if (host?.requestFullscreen) {
        host.requestFullscreen().catch(() => {});
      }
      return;
    }

    // Try native fullscreen + landscape orientation lock first (Android Chrome / PWA)
    const host = dialogRef.current || containerRef.current;
    let lockedNative = false;
    if (host?.requestFullscreen) {
      try {
        await host.requestFullscreen();
        const orientationApi = screen.orientation as LockableScreenOrientation | undefined;
        if (orientationApi?.lock) {
          await orientationApi.lock('landscape');
          lockedNative = true;
        }
      } catch {
        lockedNative = false;
      }
    }

    // If native orientation lock didn't turn screen sideways (e.g. iOS Safari or desktop/iframe), use 90deg CSS landscape theater on portrait viewports
    if (!lockedNative && window.innerWidth <= window.innerHeight) {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setCssLandscape(true);
    }
  }, [cssLandscape, isCompactLandscape]);

  const toggleFullscreen = useCallback(() => {
    const v = videoRef.current as WebkitVideoElement | null;
    const box = dialogRef.current || containerRef.current;
    if (cssLandscape) {
      setCssLandscape(false);
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (box?.requestFullscreen) {
      box.requestFullscreen().catch(() => {
        if (v?.webkitEnterFullscreen) v.webkitEnterFullscreen();
      });
    } else if (v?.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    } else if (window.innerWidth <= window.innerHeight) {
      setCssLandscape(true);
    }
  }, [cssLandscape]);

  const handleClose = useCallback(() => {
    setCssLandscape(false);
    try {
      (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
    } catch {
      // ignore
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  const handleRetry = useCallback(() => {
    setAttemptIndex(0);
    setRetryNonce((n) => n + 1);
    setErrorMsg(null);
    setStatus('connecting');
    setControlsVisible(true);
  }, []);

  // Quick zap strip: same-category channels near current channel
  const quickZapChannels = useMemo(() => {
    if (!channel) return [];
    const sameCat = channels.filter((c) => c.category === channel.category);
    const pool = sameCat.length >= 4 ? sameCat : channels;
    const idx = pool.findIndex((c) => c.id === channel.id);
    if (idx === -1) return pool.slice(0, 12);
    const start = Math.max(0, idx - 3);
    return pool.slice(start, start + 12);
  }, [channel, channels]);

  if (!channel) return null;

  const metaLine = [channel.categoryLabel, channel.quality].filter(Boolean).join(' · ');

  const rotatedStyle: React.CSSProperties | undefined = cssLandscape
    ? {
        width: '100dvh',
        height: '100vw',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%) rotate(90deg)',
      }
    : undefined;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${channel.name} canlı TV oynatıcı`}
      style={rotatedStyle}
      className={
        cssLandscape
          ? 'fixed z-50 bg-black text-white flex flex-col overflow-hidden'
          : 'fixed inset-0 z-50 bg-[#06080d]/95 backdrop-blur-xl text-white flex flex-col overflow-hidden'
      }
    >
      {/* Top Broadcast Header (Overlay HUD in landscape theater, pinned bar in portrait) */}
      <header
        onClick={revealControls}
        className={
          isLandscapeTheater
            ? `absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/85 via-black/50 to-transparent transition-opacity duration-200 ${
                controlsVisible || status === 'error'
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none'
              }`
            : 'flex items-center justify-between gap-3 px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-white/[0.08] shrink-0'
        }
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden ring-1 ring-white/15 shrink-0">
            <TvLogo channel={channel} eager className="p-0.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-lg font-extrabold tracking-tight truncate">
              {channel.name}
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-stone-300 truncate">
              {status === 'playing' && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              )}
              <span className="truncate">
                {status === 'playing'
                  ? 'Canlı yayın'
                  : status === 'buffering'
                  ? 'Tamponlanıyor…'
                  : status === 'connecting'
                  ? 'Bağlanıyor…'
                  : status === 'paused'
                  ? 'Duraklatıldı'
                  : 'Bağlantı sorunu'}
                {metaLine ? ` · ${metaLine}` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(cssLandscape || isCompactLandscape) && (
            <button
              type="button"
              onClick={toggleLandscapeMode}
              className="min-h-[40px] px-3 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>{cssLandscape ? "Dikey'e dön" : 'Tam ekran'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition cursor-pointer ${
              isFavorite
                ? 'bg-rose-600/20 text-rose-400 border border-rose-500/40'
                : 'bg-white/[0.08] text-stone-200 hover:bg-white/[0.14]'
            }`}
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="TV oynatıcıyı kapat"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Video Stage */}
      <div
        className={
          isLandscapeTheater
            ? 'relative flex-1 min-h-0 w-full h-full flex flex-col'
            : 'flex-1 min-h-0 flex flex-col justify-center px-3 sm:px-6 py-3 gap-3 max-w-6xl w-full mx-auto'
        }
      >
        <div
          ref={containerRef}
          className={
            isLandscapeTheater
              ? 'relative w-full h-full flex-1 bg-black overflow-hidden flex items-center justify-center'
              : 'relative w-full flex-1 min-h-[220px] max-h-[65vh] bg-black rounded-2xl overflow-hidden ring-1 ring-white/12 shadow-2xl flex items-center justify-center'
          }
        >
          <video
            ref={videoRef}
            playsInline
            autoPlay
            onClick={handleVideoTap}
            className="w-full h-full object-contain cursor-pointer"
          />

          {/* Quick Portrait -> Landscape corner button right on the video on mobile */}
          {!isLandscapeTheater && status !== 'error' && (
            <button
              type="button"
              onClick={toggleLandscapeMode}
              aria-label="Telefonda yatay tam ekran izle"
              className="md:hidden absolute bottom-3 right-3 z-10 min-h-[40px] px-3 rounded-xl bg-black/70 hover:bg-black/85 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 backdrop-blur-md transition cursor-pointer shadow-lg"
            >
              <RotateCw className="w-3.5 h-3.5 text-rose-400" />
              <span>Yatay İzle</span>
            </button>
          )}

          {/* Connecting / Buffering / Error Overlay */}
          {(status === 'connecting' || status === 'buffering') && !errorMsg && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/45 gap-3">
              <div className="w-11 h-11 rounded-full border-2 border-white/25 border-t-rose-500 animate-spin" />
              <span className="text-sm font-semibold text-stone-200">
                {status === 'connecting' ? 'Yayın açılıyor…' : 'Tamponlanıyor…'}
              </span>
            </div>
          )}

          {status === 'error' && errorMsg && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/85 p-6 text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <p className="text-sm sm:text-base font-semibold max-w-md text-stone-100">
                {errorMsg}
              </p>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer transition"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Yeniden dene</span>
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold cursor-pointer transition"
                >
                  Sonraki kanal
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls + Quick Zap (Overlay HUD in landscape theater, docked below video in portrait) */}
        <div
          onClick={revealControls}
          className={
            isLandscapeTheater
              ? `absolute bottom-0 inset-x-0 z-20 flex flex-col gap-2 px-4 pt-8 pb-[max(0.65rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/65 to-transparent transition-opacity duration-200 ${
                  controlsVisible || status === 'paused' || status === 'error'
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`
              : 'flex flex-col gap-3 shrink-0'
          }
        >
          {/* Transport & Volume Controls */}
          <div
            className={
              isLandscapeTheater
                ? 'flex flex-wrap items-center justify-between gap-2 bg-black/55 backdrop-blur-md border border-white/15 rounded-2xl px-3 py-1.5'
                : 'flex flex-wrap items-center justify-between gap-2 bg-white/[0.06] border border-white/[0.08] rounded-2xl px-3 py-2 shrink-0'
            }
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPrev}
                aria-label="Önceki TV kanalı"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPaused ? 'Oynat' : 'Duraklat'}
                className="min-w-[48px] min-h-[44px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-1.5 font-semibold text-sm transition cursor-pointer"
              >
                {isPaused ? (
                  <Play className="w-4 h-4 fill-current" />
                ) : (
                  <Pause className="w-4 h-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                aria-label="Sonraki TV kanalı"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleRetry}
                aria-label="Yayını yenile"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer text-stone-300 hover:text-white"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Sesi aç' : 'Sessize al'}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-5 h-5" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : Math.round(volume * 100)}
                aria-label="TV ses seviyesi"
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  setVolume(next);
                  if (next > 0) setIsMuted(false);
                }}
                className="hidden sm:block w-24 accent-rose-500 cursor-pointer"
              />

              <button
                type="button"
                onClick={toggleLandscapeMode}
                aria-label={cssLandscape ? "Dikey görünüme dön" : 'Yatay mod'}
                className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                  cssLandscape
                    ? 'bg-rose-600 text-white'
                    : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                }`}
              >
                <RotateCw className="w-4 h-4" />
                <span className="hidden xs:inline sm:inline">
                  {cssLandscape ? 'Dikey' : 'Yatay'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-5 h-5" />
                ) : (
                  <Maximize2 className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Quick Zap Channel Strip */}
          {quickZapChannels.length > 1 && (
            <div className={isLandscapeTheater ? '' : 'shrink-0 pb-[max(0.25rem,env(safe-area-inset-bottom))]'}>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {quickZapChannels.map((ch) => {
                  const active = ch.id === channel.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onSelectChannel(ch)}
                      className={`shrink-0 min-h-[40px] px-2.5 rounded-xl border flex items-center gap-2 text-left transition cursor-pointer ${
                        active
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-black/50 border-white/15 text-stone-200 hover:bg-white/[0.14]'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-lg overflow-hidden shrink-0">
                        <TvLogo channel={ch} className="p-0.5" />
                      </div>
                      <span className="text-xs font-semibold whitespace-nowrap max-w-[110px] truncate">
                        {ch.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
