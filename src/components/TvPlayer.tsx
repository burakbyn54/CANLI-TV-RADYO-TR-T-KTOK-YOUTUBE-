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
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitHTMLElement extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface LockableScreenOrientation {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
}

function getActiveFullscreenElement(): Element | null {
  const doc = document as WebkitDocument;
  return document.fullscreenElement || doc.webkitFullscreenElement || null;
}

async function requestElementFullscreen(el: HTMLElement | null): Promise<boolean> {
  if (!el) return false;
  const wk = el as WebkitHTMLElement;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return true;
    }
    if (wk.webkitRequestFullscreen) {
      await wk.webkitRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function exitAnyFullscreen(video?: WebkitVideoElement | null): Promise<void> {
  const doc = document as WebkitDocument;
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
  try {
    if (video?.webkitDisplayingFullscreen && video.webkitExitFullscreen) {
      video.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
  try {
    (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
  } catch {
    // ignore
  }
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
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth > window.innerHeight && window.innerHeight <= 620
      : false
  );
  const [cssLandscape, setCssLandscape] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [attemptIndex, setAttemptIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [ytFallbackId, setYtFallbackId] = useState<string | null>(null);
  const [resolvingFallback, setResolvingFallback] = useState(false);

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
    setYtFallbackId(null);
    setResolvingFallback(false);
  }, [channel?.id]);

  // Reset landscape & unlock orientation when player closes
  useEffect(() => {
    if (!channel) {
      setCssLandscape(false);
      exitAnyFullscreen(videoRef.current as WebkitVideoElement | null);
    }
  }, [channel]);

  // Track physical viewport rotation / compact landscape dimensions
  useEffect(() => {
    const updateOrientation = () => {
      const landscape = window.innerWidth > window.innerHeight;
      const compact = landscape && window.innerHeight <= 620;
      setIsCompactLandscape(compact);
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

  // Sync mute & volume to video element and YouTube iframe
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.volume = volume;
      v.muted = isMuted;
    }
    if (ytFallbackId) {
      if (isMuted) {
        sendYtCommand('mute');
      } else {
        sendYtCommand('unMute');
        sendYtCommand('setVolume', [Math.max(10, Math.round(volume * 100))]);
      }
    }
  }, [volume, isMuted, channel?.id, ytFallbackId, sendYtCommand]);

  // Track browser & iOS WebKit fullscreen state
  useEffect(() => {
    const v = videoRef.current as WebkitVideoElement | null;
    const onFsChange = () => {
      const active = Boolean(getActiveFullscreenElement() || v?.webkitDisplayingFullscreen);
      setIsFullscreen(active);
      if (!active) {
        try {
          (screen.orientation as LockableScreenOrientation | undefined)?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    const onWebkitBegin = () => setIsFullscreen(true);
    const onWebkitEnd = () => setIsFullscreen(false);

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    v?.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    v?.addEventListener('webkitendfullscreen', onWebkitEnd);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      v?.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      v?.removeEventListener('webkitendfullscreen', onWebkitEnd);
    };
  }, [channel?.id]);

  // Auto-hide theater overlay controls quickly while playing in landscape theater
  useEffect(() => {
    if (!isLandscapeTheater) {
      setControlsVisible(true);
      return;
    }
    if (!controlsVisible || status !== 'playing') return;
    const timer = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [isLandscapeTheater, controlsVisible, status, channel?.id]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
  }, []);

  // Attach HLS stream with automatic fallback to proxy, alt streams, and live YouTube stream
  useEffect(() => {
    const video = videoRef.current;
    if (!channel) return;

    if (ytFallbackId) return;

    const currentCandidate = candidates[attemptIndex];
    if (!currentCandidate) {
      let cancelled = false;
      setResolvingFallback(true);
      setStatus('connecting');
      setErrorMsg(null);

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      fetch(`/api/tv/live-fallback?name=${encodeURIComponent(channel.name)}`)
        .then((res) => (res.ok ? res.json() : { videoId: null }))
        .then((data: { videoId?: string | null }) => {
          if (cancelled) return;
          setResolvingFallback(false);
          if (data?.videoId) {
            setYtFallbackId(data.videoId);
            setIsMuted(false);
            setVolume(1);
            setIsPaused(false);
            setStatus('playing');
            setErrorMsg(null);
          } else {
            setStatus('error');
            setErrorMsg(
              channel.geoBlocked
                ? 'Bu kanal Türkiye dışından erişime kısıtlı veya yayın şu an kapalı olabilir.'
                : 'Yayın şu an açılamıyor. Lütfen yeniden deneyin veya başka bir kanal seçin.'
            );
          }
        })
        .catch(() => {
          if (cancelled) return;
          setResolvingFallback(false);
          setStatus('error');
          setErrorMsg(
            channel.geoBlocked
              ? 'Bu kanal Türkiye dışından erişime kısıtlı veya yayın şu an kapalı olabilir.'
              : 'Yayın şu an açılamıyor. Lütfen yeniden deneyin veya başka bir kanal seçin.'
          );
        });

      return () => {
        cancelled = true;
      };
    }

    if (!video) return;

    let destroyed = false;
    setStatus('connecting');
    setErrorMsg(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const advanceCandidate = () => {
      if (destroyed) return;
      setAttemptIndex((prev) => prev + 1);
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
        manifestLoadingTimeOut: 3800,
        levelLoadingTimeOut: 4200,
        fragLoadingTimeOut: 8500,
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

  const handleYtIframeLoad = useCallback(() => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
    sendYtCommand('unMute');
    sendYtCommand('setVolume', [100]);
    sendYtCommand('playVideo');
  }, [sendYtCommand]);

  const togglePlayPause = useCallback(() => {
    if (ytFallbackId) {
      if (isPaused) {
        sendYtCommand('playVideo');
        sendYtCommand('unMute');
        setIsPaused(false);
        setStatus('playing');
      } else {
        sendYtCommand('pauseVideo');
        setIsPaused(true);
        setStatus('paused');
      }
      setControlsVisible(true);
      return;
    }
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
  }, [ytFallbackId, isPaused, sendYtCommand]);

  const handleVideoTap = useCallback(() => {
    if (isLandscapeTheater) {
      setControlsVisible((v) => !v);
    } else {
      togglePlayPause();
    }
  }, [isLandscapeTheater, togglePlayPause]);

  // Single clean Fullscreen toggle: on mobile portrait automatically enters horizontal fullscreen,
  // on landscape phones / tablets / PCs / smartboards toggles native fullscreen cleanly.
  const toggleFullscreen = useCallback(async () => {
    setControlsVisible(true);
    const v = videoRef.current as WebkitVideoElement | null;
    const host = dialogRef.current || containerRef.current;

    if (cssLandscape) {
      setCssLandscape(false);
      await exitAnyFullscreen(v);
      setIsFullscreen(false);
      return;
    }

    if (getActiveFullscreenElement() || v?.webkitDisplayingFullscreen) {
      await exitAnyFullscreen(v);
      setIsFullscreen(false);
      return;
    }

    const enteredNative = await requestElementFullscreen(host);
    if (enteredNative) {
      setIsFullscreen(true);
      if (window.innerWidth <= window.innerHeight) {
        let lockedNative = false;
        try {
          const orientationApi = screen.orientation as LockableScreenOrientation | undefined;
          if (orientationApi?.lock) {
            await orientationApi.lock('landscape');
            lockedNative = true;
          }
        } catch {
          lockedNative = false;
        }
        if (!lockedNative) {
          await exitAnyFullscreen(v);
          setIsFullscreen(false);
          setCssLandscape(true);
        }
      }
      return;
    }

    if (window.innerWidth <= window.innerHeight) {
      setCssLandscape(true);
      return;
    }

    if (v?.webkitEnterFullscreen) {
      try {
        v.webkitEnterFullscreen();
      } catch {
        // ignore
      }
    }
  }, [cssLandscape]);

  const handleClose = useCallback(() => {
    setCssLandscape(false);
    setIsFullscreen(false);
    exitAnyFullscreen(videoRef.current as WebkitVideoElement | null);
    onClose();
  }, [onClose]);

  // PC, Tablet & Smartboard keyboard / remote shortcuts
  useEffect(() => {
    if (!channel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowLeft' || e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' || e.key === 'MediaTrackNext') {
        e.preventDefault();
        onNext();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsMuted((m) => !m);
      } else if (e.key === ' ' && (!target || target.tagName !== 'BUTTON')) {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'Escape' && !getActiveFullscreenElement()) {
        e.preventDefault();
        if (cssLandscape) {
          setCssLandscape(false);
        } else {
          handleClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channel, cssLandscape, handleClose, onNext, onPrev, toggleFullscreen, togglePlayPause]);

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
          : isCompactLandscape || isFullscreen
          ? 'fixed inset-0 z-50 bg-black text-white flex flex-col overflow-hidden'
          : 'fixed inset-0 z-50 bg-[#06080d]/95 backdrop-blur-xl text-white flex flex-col overflow-hidden'
      }
    >
      {/* Top Broadcast Header */}
      <header
        onClick={revealControls}
        className={
          isLandscapeTheater
            ? `absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.65rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/85 via-black/50 to-transparent transition-opacity duration-200 ${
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
            : 'flex-1 min-h-0 flex flex-col justify-center px-3 sm:px-6 lg:px-10 py-3 gap-3 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto'
        }
      >
        <div
          ref={containerRef}
          className={
            isLandscapeTheater
              ? 'relative w-full h-full flex-1 bg-black overflow-hidden flex items-center justify-center'
              : 'relative w-full flex-1 min-h-[240px] max-h-[68vh] bg-black rounded-2xl overflow-hidden ring-1 ring-white/12 shadow-2xl flex items-center justify-center'
          }
        >
          {ytFallbackId ? (
            <iframe
              ref={ytIframeRef}
              key={ytFallbackId}
              onLoad={handleYtIframeLoad}
              src={`https://www.youtube.com/embed/${encodeURIComponent(ytFallbackId)}?autoplay=1&mute=0&rel=0&playsinline=1&enablejsapi=1`}
              title={`${channel.name} Canlı Yayın`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <video
              ref={videoRef}
              playsInline
              autoPlay
              onClick={handleVideoTap}
              onDoubleClick={toggleFullscreen}
              className="w-full h-full cursor-pointer object-contain"
            />
          )}

          {/* Connecting / Buffering / Error Overlay */}
          {(status === 'connecting' || status === 'buffering' || resolvingFallback) && !errorMsg && !ytFallbackId && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/45 gap-3">
              <div className="w-11 h-11 rounded-full border-2 border-white/25 border-t-rose-500 animate-spin" />
              <span className="text-sm font-semibold text-stone-200">
                {resolvingFallback
                  ? 'Yayın bağlantısı kuruluyor…'
                  : status === 'connecting'
                  ? 'Yayın açılıyor…'
                  : 'Tamponlanıyor…'}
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

        {/* Bottom Controls + Quick Zap */}
        <div
          onClick={revealControls}
          className={
            isLandscapeTheater
              ? `absolute bottom-0 inset-x-0 z-20 flex flex-col gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-8 pb-[max(0.65rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/65 to-transparent transition-opacity duration-200 ${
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
                  className="min-w-[46px] min-h-[46px] md:min-w-[50px] md:min-h-[50px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center transition cursor-pointer"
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
                  className="hidden sm:block w-24 md:w-28 accent-rose-500 cursor-pointer"
                />

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen || cssLandscape ? 'Tam ekrandan çık' : 'Tam ekran'}
                  className={`min-h-[46px] md:min-h-[50px] px-3.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                    isFullscreen || cssLandscape
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                  }`}
                >
                  {isFullscreen || cssLandscape ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                  <span>{isFullscreen || cssLandscape ? 'Küçült' : 'Tam Ekran'}</span>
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
                      className={`shrink-0 min-h-[44px] md:min-h-[48px] px-3 rounded-xl border flex items-center gap-2.5 text-left transition cursor-pointer ${
                        active
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-black/50 border-white/15 text-stone-200 hover:bg-white/[0.14]'
                      }`}
                    >
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg overflow-hidden shrink-0">
                        <TvLogo channel={ch} className="p-0.5" />
                      </div>
                      <span className="text-xs sm:text-[13px] font-semibold whitespace-nowrap max-w-[130px] truncate">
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
