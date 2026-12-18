import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  GalleryVerticalEnd,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  YouTubeChannelDetails,
  YouTubeChannelItem,
  YouTubeChannelSort,
  YouTubeVideoItem,
  YouTubeWatchDetails,
} from '../types/radio';
import { YouTubeSwipePlayer } from './YouTubeSwipePlayer';

interface YouTubeViewProps {
  onBeforePlay: () => void;
  onToast: (msg: string) => void;
  initialVideo?: YouTubeVideoItem | null;
  onClearInitialVideo?: () => void;
}

interface YtCategory {
  id: string;
  label: string;
  query: string;
}

const YT_CATEGORIES: YtCategory[] = [
  { id: 'all', label: 'Tümü', query: 'Türkiye gündem müzik spor belgesel' },
  { id: 'shorts', label: 'Shorts', query: 'Türkiye komedi eğlence #shorts' },
  { id: 'live', label: 'Canlı', query: 'Türkiye canlı tv yayın haber' },
  { id: 'music', label: 'Müzik', query: 'Türkçe pop müzik hit 2026' },
  { id: 'news', label: 'Haberler', query: 'Türkiye son dakika haber canlı' },
  { id: 'sports', label: 'Spor', query: 'Türkiye süper lig spor özet canlı' },
  { id: 'gaming', label: 'Oyun', query: 'Türkçe oyun gameplay yayın' },
  { id: 'entertainment', label: 'Eğlence', query: 'Türkçe eğlence komedi talk show' },
  { id: 'podcast', label: 'Podcast', query: 'Türkçe podcast sohbet' },
  { id: 'doc', label: 'Belgesel', query: 'Türkçe belgesel tarih bilim' },
  { id: 'subs', label: 'Abonelikler', query: '' },
  { id: 'saved', label: 'Kaydedilenler', query: '' },
  { id: 'history', label: 'Geçmiş', query: '' },
];

const SAVED_STORAGE_KEY = 'radyo_youtube_saved';
const HISTORY_STORAGE_KEY = 'radyo_youtube_history';
const SUBS_STORAGE_KEY = 'radyo_youtube_subs';

function readStoredList<T>(key: string): T[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredList<T>(key: string, items: T[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['live', 'shorts', 'embed', 'v'].includes(parts[0])) {
        const candidate = parts[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

function extractYouTubeChannelId(input: string): string | null {
  let trimmed = input.trim();
  try {
    if (trimmed.includes('%')) trimmed = decodeURIComponent(trimmed);
  } catch {
    // keep raw trimmed
  }
  if (/^UC[a-zA-Z0-9_-]{20,26}$/.test(trimmed)) return trimmed;
  if (/^(c|user)\/[\p{L}\p{N}_.-]{2,80}$/iu.test(trimmed)) return trimmed;
  try {
    const url = new URL(input.trim());
    const host = url.hostname.toLowerCase();
    if (host.includes('youtube.com')) {
      const parts = url.pathname.split('/').filter(Boolean);
      const p0 = parts[0] ? decodeURIComponent(parts[0]) : '';
      const p1 = parts[1] ? decodeURIComponent(parts[1]) : '';
      if (p0.startsWith('@') && /^@[\p{L}\p{N}_.-]{2,60}$/u.test(p0)) {
        return p0;
      }
      if (p0 === 'channel' && p1 && /^UC[a-zA-Z0-9_-]{20,26}$/.test(p1)) {
        return p1;
      }
      if ((p0 === 'c' || p0 === 'user') && p1 && /^[\p{L}\p{N}_.-]{2,80}$/u.test(p1)) {
        return `${p0}/${p1}`;
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

const VideoThumbnail: React.FC<{ item: YouTubeVideoItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.thumbnail]);

  if (failed || !item.thumbnail) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-stone-800 to-stone-950 flex flex-col items-center justify-center gap-1.5 text-stone-400">
        <span className="text-xs font-bold px-3 text-center line-clamp-2">{item.channel}</span>
      </div>
    );
  }

  return (
    <img
      src={item.thumbnail}
      alt={item.title}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
};

const ChannelAvatar: React.FC<{ name: string; src?: string; sizeClass?: string }> = ({
  name,
  src,
  sizeClass = 'w-9 h-9',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    const initial = (name.trim()[0] || 'Y').toUpperCase();
    return (
      <div
        className={`${sizeClass} rounded-full bg-rose-600/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center justify-center shrink-0`}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover bg-stone-200 dark:bg-white/10 shrink-0`}
    />
  );
};

export const YouTubeView: React.FC<YouTubeViewProps> = ({
  onBeforePlay,
  onToast,
  initialVideo,
  onClearInitialVideo,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [customQuery, setCustomQuery] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState<'all' | 'channels' | 'videos'>('all');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [items, setItems] = useState<YouTubeVideoItem[]>([]);
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [feedNextCursor, setFeedNextCursor] = useState<string | null>(null);
  const [channelNextCursor, setChannelNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [loadingMoreChannels, setLoadingMoreChannels] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllChannels, setShowAllChannels] = useState(false);

  const [activeVideo, setActiveVideo] = useState<YouTubeVideoItem | null>(null);
  const [swipeMode, setSwipeMode] = useState(false);
  const [watchDetails, setWatchDetails] = useState<YouTubeWatchDetails | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);

  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [channelTab, setChannelTab] = useState<'videos' | 'shorts' | 'streams'>('videos');
  const [channelSort, setChannelSort] = useState<YouTubeChannelSort>('latest');
  const [channelDetails, setChannelDetails] = useState<YouTubeChannelDetails | null>(null);
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);
  const [loadingMoreChannel, setLoadingMoreChannel] = useState(false);
  const [loadingAllChannel, setLoadingAllChannel] = useState(false);
  const [channelLoadMoreError, setChannelLoadMoreError] = useState<string | null>(null);

  const [savedVideos, setSavedVideos] = useState<YouTubeVideoItem[]>(() =>
    readStoredList<YouTubeVideoItem>(SAVED_STORAGE_KEY)
  );
  const [watchHistory, setWatchHistory] = useState<YouTubeVideoItem[]>(() =>
    readStoredList<YouTubeVideoItem>(HISTORY_STORAGE_KEY)
  );
  const [subscribedChannels, setSubscribedChannels] = useState<YouTubeChannelItem[]>(() =>
    readStoredList<YouTubeChannelItem>(SUBS_STORAGE_KEY)
  );

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const channelDetailsRef = useRef<YouTubeChannelDetails | null>(null);
  const channelRequestKeyRef = useRef<string>('');
  const loadingMoreRef = useRef(false);
  const channelSentinelRef = useRef<HTMLDivElement | null>(null);
  const watchPlayerWrapRef = useRef<HTMLDivElement | null>(null);
  const [watchCssLandscape, setWatchCssLandscape] = useState(false);
  const [watchCompactLandscape, setWatchCompactLandscape] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth > window.innerHeight && window.innerHeight <= 620
      : false
  );
  const [watchNativeFullscreen, setWatchNativeFullscreen] = useState(false);

  const toggleWatchFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const orientationApi = screen.orientation as {
      lock?: (o: 'landscape' | 'portrait' | 'any') => Promise<void>;
      unlock?: () => void;
    } | undefined;

    if (watchCssLandscape) {
      setWatchCssLandscape(false);
      try {
        orientationApi?.unlock?.();
      } catch {
        // ignore
      }
      return;
    }

    const activeFs = document.fullscreenElement || doc.webkitFullscreenElement;
    if (activeFs) {
      await document.exitFullscreen?.().catch(() => {});
      try {
        await doc.webkitExitFullscreen?.();
      } catch {
        // ignore
      }
      try {
        orientationApi?.unlock?.();
      } catch {
        // ignore
      }
      setWatchNativeFullscreen(false);
      return;
    }

    const el = watchPlayerWrapRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;

    let enteredNative = false;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        enteredNative = true;
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        enteredNative = true;
      }
    } catch {
      enteredNative = false;
    }

    if (enteredNative) {
      setWatchNativeFullscreen(true);
      if (window.innerWidth <= window.innerHeight) {
        let lockedNative = false;
        try {
          if (orientationApi?.lock) {
            await orientationApi.lock('landscape');
            lockedNative = true;
          }
        } catch {
          lockedNative = false;
        }
        if (!lockedNative) {
          await document.exitFullscreen?.().catch(() => {});
          setWatchNativeFullscreen(false);
          setWatchCssLandscape(true);
        }
      }
      return;
    }

    if (window.innerWidth <= window.innerHeight) {
      setWatchCssLandscape(true);
    }
  }, [watchCssLandscape]);

  useEffect(() => {
    const onResizeOrRotate = () => {
      const landscape = window.innerWidth > window.innerHeight;
      setWatchCompactLandscape(landscape && window.innerHeight <= 620);
      if (landscape) {
        setWatchCssLandscape(false);
      }
    };
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setWatchNativeFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    onResizeOrRotate();
    window.addEventListener('resize', onResizeOrRotate);
    window.addEventListener('orientationchange', onResizeOrRotate);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', onResizeOrRotate);
      window.removeEventListener('orientationchange', onResizeOrRotate);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!activeVideo) {
      setWatchCssLandscape(false);
    }
  }, [activeVideo]);

  useEffect(() => {
    channelDetailsRef.current = channelDetails;
  }, [channelDetails]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const q = searchInput.trim();
    if (!q || q.length < 2 || extractYouTubeId(q) || extractYouTubeChannelId(q)) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/youtube/suggest?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: string[] };
        if (Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions);
        }
      } catch {
        // ignore autocomplete errors
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchResults = useCallback(async (query: string, shortsOnly = false, isUserSearch = false) => {
    setLoading(true);
    setErrorMsg(null);
    setFeedNextCursor(null);
    setChannelNextCursor(null);
    setShowAllChannels(false);
    try {
      const modeParam = shortsOnly ? '&mode=shorts' : '';
      const searchParam = isUserSearch ? '&search=1' : '&search=0';
      const res = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(query)}${modeParam}${searchParam}`
      );
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as {
        items?: YouTubeVideoItem[];
        channels?: YouTubeChannelItem[];
        nextCursor?: string | null;
        channelNextCursor?: string | null;
      };
      setItems(Array.isArray(data.items) ? data.items : []);
      setChannels(isUserSearch && Array.isArray(data.channels) ? data.channels : []);
      setFeedNextCursor(data.nextCursor ?? null);
      setChannelNextCursor(isUserSearch ? data.channelNextCursor ?? null : null);
    } catch {
      setErrorMsg('YouTube içerikleri şu an yüklenemedi. Tekrar dene.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreFeedItems = useCallback(async () => {
    if (!feedNextCursor || loadingMoreFeed) return;
    setLoadingMoreFeed(true);
    try {
      const res = await fetch(`/api/youtube/search?cursor=${encodeURIComponent(feedNextCursor)}`);
      if (!res.ok) {
        setFeedNextCursor(null);
        return;
      }
      const data = (await res.json()) as {
        items?: YouTubeVideoItem[];
        channels?: YouTubeChannelItem[];
        nextCursor?: string | null;
      };
      const incomingItems = Array.isArray(data.items) ? data.items : [];
      const incomingChannels = Array.isArray(data.channels) ? data.channels : [];
      setItems((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...incomingItems.filter((v) => !seen.has(v.id))];
      });
      if (customQuery && incomingChannels.length > 0) {
        setChannels((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...incomingChannels.filter((c) => !seen.has(c.id))];
        });
      }
      setFeedNextCursor(data.nextCursor ?? null);
    } catch {
      // ignore transient pagination errors
    } finally {
      setLoadingMoreFeed(false);
    }
  }, [feedNextCursor, loadingMoreFeed, customQuery]);

  const loadMoreSearchChannels = useCallback(async () => {
    if (!channelNextCursor || loadingMoreChannels) return;
    setLoadingMoreChannels(true);
    setShowAllChannels(true);
    try {
      const res = await fetch(`/api/youtube/channels?cursor=${encodeURIComponent(channelNextCursor)}`);
      if (!res.ok) {
        setChannelNextCursor(null);
        return;
      }
      const data = (await res.json()) as {
        channels?: YouTubeChannelItem[];
        nextCursor?: string | null;
      };
      const incomingChannels = Array.isArray(data.channels) ? data.channels : [];
      if (incomingChannels.length > 0) {
        setChannels((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...incomingChannels.filter((c) => !seen.has(c.id))];
        });
      }
      setChannelNextCursor(data.nextCursor ?? null);
    } catch {
      // ignore transient errors
    } finally {
      setLoadingMoreChannels(false);
    }
  }, [channelNextCursor, loadingMoreChannels]);

  useEffect(() => {
    if ((activeCategory === 'saved' || activeCategory === 'history' || activeCategory === 'subs') && !customQuery) {
      setLoading(false);
      setErrorMsg(null);
      return;
    }
    const cat = YT_CATEGORIES.find((c) => c.id === activeCategory);
    const query = customQuery || cat?.query || YT_CATEGORIES[0].query;
    const shortsOnly = !customQuery && activeCategory === 'shorts';
    void fetchResults(query, shortsOnly, Boolean(customQuery));
  }, [activeCategory, customQuery, fetchResults]);

  // Fetch watch details & related videos when activeVideo changes
  useEffect(() => {
    if (!activeVideo) {
      setWatchDetails(null);
      return;
    }
    let cancelled = false;
    setWatchLoading(true);
    setDescExpanded(false);

    fetch(`/api/youtube/watch?v=${encodeURIComponent(activeVideo.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: YouTubeWatchDetails | null) => {
        if (!cancelled && data && data.id === activeVideo.id) {
          setWatchDetails(data);
        }
      })
      .catch(() => {
        // ignore watch details error
      })
      .finally(() => {
        if (!cancelled) setWatchLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVideo]);

  // Fetch channel details when activeChannelId, channelTab or channelSort changes
  useEffect(() => {
    if (!activeChannelId) {
      channelRequestKeyRef.current = '';
      loadingMoreRef.current = false;
      setChannelDetails(null);
      setChannelError(null);
      setLoadingMoreChannel(false);
      setLoadingAllChannel(false);
      setChannelLoadMoreError(null);
      return;
    }

    let cancelled = false;
    const reqKey = `${activeChannelId}::${channelTab}::${channelSort}`;
    channelRequestKeyRef.current = reqKey;
    loadingMoreRef.current = false;
    setChannelLoading(true);
    setChannelError(null);
    setLoadingMoreChannel(false);
    setLoadingAllChannel(false);
    setChannelLoadMoreError(null);
    setChannelDetails((prev) =>
      prev &&
      (prev.id === activeChannelId ||
        prev.handle?.toLowerCase() === activeChannelId.toLowerCase())
        ? prev
        : null
    );

    fetch(
      `/api/youtube/channel?id=${encodeURIComponent(activeChannelId)}&tab=${channelTab}&sort=${channelSort}`
    )
      .then((res) => {
        if (!res.ok) throw new Error('HTTP error');
        return res.json();
      })
      .then((data: YouTubeChannelDetails) => {
        if (!cancelled && channelRequestKeyRef.current === reqKey) {
          setChannelDetails(data);
        }
      })
      .catch(() => {
        if (!cancelled && channelRequestKeyRef.current === reqKey) {
          setChannelError('Kanal içerikleri şu an yüklenemedi.');
        }
      })
      .finally(() => {
        if (!cancelled && channelRequestKeyRef.current === reqKey) {
          setChannelLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeChannelId, channelTab, channelSort]);

  const loadMoreChannelItems = useCallback(async (): Promise<string | null> => {
    const current = channelDetailsRef.current;
    const cursor = current?.nextCursor;
    const reqKey = channelRequestKeyRef.current;
    if (!cursor || !reqKey || loadingMoreRef.current) return null;

    loadingMoreRef.current = true;
    setLoadingMoreChannel(true);
    setChannelLoadMoreError(null);

    try {
      const res = await fetch(`/api/youtube/channel?cursor=${encodeURIComponent(cursor)}`);
      if (channelRequestKeyRef.current !== reqKey) return null;

      if (res.status === 410) {
        setChannelDetails((prev) => (prev ? { ...prev, nextCursor: null } : prev));
        setChannelLoadMoreError('Sayfa oturumu yenilenmeli, sekmeyi tekrar seçebilirsin.');
        return null;
      }
      if (!res.ok) throw new Error('HTTP error');

      const data = (await res.json()) as {
        videos?: YouTubeVideoItem[];
        nextCursor?: string | null;
      };
      if (channelRequestKeyRef.current !== reqKey) return null;

      const incoming = Array.isArray(data.videos) ? data.videos : [];
      const nextCursor = data.nextCursor ?? null;

      setChannelDetails((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.videos.map((v) => v.id));
        const uniqueIncoming = incoming.filter((v) => !existingIds.has(v.id));
        const updated: YouTubeChannelDetails = {
          ...prev,
          videos: [...prev.videos, ...uniqueIncoming],
          nextCursor,
        };
        channelDetailsRef.current = updated;
        return updated;
      });

      return nextCursor;
    } catch {
      if (channelRequestKeyRef.current === reqKey) {
        setChannelLoadMoreError('Devam videoları yüklenemedi. Tekrar dene.');
      }
      return null;
    } finally {
      loadingMoreRef.current = false;
      if (channelRequestKeyRef.current === reqKey) {
        setLoadingMoreChannel(false);
      }
    }
  }, []);

  const loadAllRemainingChannelItems = useCallback(async () => {
    const reqKey = channelRequestKeyRef.current;
    if (!reqKey || !channelDetailsRef.current?.nextCursor) return;

    setLoadingAllChannel(true);
    setChannelLoadMoreError(null);
    try {
      let step = 0;
      while (
        step < 200 &&
        channelRequestKeyRef.current === reqKey &&
        channelDetailsRef.current?.nextCursor
      ) {
        const next = await loadMoreChannelItems();
        if (!next) break;
        step += 1;
      }
    } finally {
      if (channelRequestKeyRef.current === reqKey) {
        setLoadingAllChannel(false);
      }
    }
  }, [loadMoreChannelItems]);

  // Auto-load next channel batch when scrolling near the bottom
  useEffect(() => {
    if (
      activeVideo ||
      !activeChannelId ||
      channelLoading ||
      loadingMoreChannel ||
      loadingAllChannel ||
      channelLoadMoreError ||
      !channelDetails?.nextCursor
    ) {
      return;
    }

    const sentinel = channelSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreChannelItems();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeVideo,
    activeChannelId,
    channelLoading,
    loadingMoreChannel,
    loadingAllChannel,
    channelLoadMoreError,
    channelDetails?.nextCursor,
    channelDetails?.videos.length,
    loadMoreChannelItems,
  ]);

  const displayedItems =
    activeCategory === 'saved' && !customQuery
      ? savedVideos
      : activeCategory === 'history' && !customQuery
      ? watchHistory
      : activeCategory === 'shorts' && !customQuery
      ? items.filter((v) => v.isShort)
      : items;

  const recordHistory = useCallback((video: YouTubeVideoItem) => {
    setWatchHistory((prev) => {
      const next = [video, ...prev.filter((v) => v.id !== video.id)].slice(0, 40);
      writeStoredList(HISTORY_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handlePlay = useCallback(
    (video: YouTubeVideoItem, forceSwipe?: boolean) => {
      onBeforePlay();
      const shouldSwipe =
        typeof forceSwipe === 'boolean'
          ? forceSwipe
          : Boolean(video.isShort || (activeChannelId && channelTab === 'shorts'));
      setSwipeMode(shouldSwipe);
      setActiveVideo(video);
      setShowSuggestions(false);
      recordHistory(video);
      if (!shouldSwipe) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [onBeforePlay, activeChannelId, channelTab, recordHistory]
  );

  const handleSwipeVideoChange = useCallback(
    (video: YouTubeVideoItem) => {
      onBeforePlay();
      recordHistory(video);
    },
    [onBeforePlay, recordHistory]
  );

  useEffect(() => {
    if (initialVideo) {
      handlePlay(initialVideo);
      onClearInitialVideo?.();
    }
  }, [initialVideo, handlePlay, onClearInitialVideo]);

  const openChannel = useCallback((channelId?: string) => {
    if (!channelId) return;
    setSwipeMode(false);
    setActiveVideo(null);
    setShowSuggestions(false);
    setChannelTab('videos');
    setChannelSort('latest');
    setActiveChannelId(channelId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const runSearch = useCallback(
    (rawQuery: string) => {
      const q = rawQuery.trim();
      setShowSuggestions(false);
      if (!q) {
        setCustomQuery(null);
        return;
      }

      const directVideoId = extractYouTubeId(q);
      if (directVideoId) {
        const directItem: YouTubeVideoItem = {
          id: directVideoId,
          title: `YouTube Video (${directVideoId})`,
          channel: 'YouTube',
          duration: '',
          isLive: false,
          thumbnail: `https://i.ytimg.com/vi/${directVideoId}/hqdefault.jpg`,
        };
        handlePlay(directItem);
        onToast('YouTube videosu açılıyor');
        return;
      }

      const directChannelId = extractYouTubeChannelId(q);
      if (directChannelId) {
        openChannel(directChannelId);
        onToast('YouTube kanalı açılıyor');
        return;
      }

      setActiveVideo(null);
      setActiveChannelId(null);
      setSearchFilter('all');
      setCustomQuery(q);
    },
    [handlePlay, openChannel, onToast]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(searchInput);
  };

  const handleSelectCategory = (catId: string) => {
    setActiveVideo(null);
    setActiveChannelId(null);
    setCustomQuery(null);
    setSearchInput('');
    setSearchFilter('all');
    setActiveCategory(catId);
  };

  const isSaved = (id: string) => savedVideos.some((v) => v.id === id);
  const isSubscribed = (id: string) => subscribedChannels.some((c) => c.id === id);

  const toggleSave = (video: YouTubeVideoItem) => {
    setSavedVideos((prev) => {
      const exists = prev.some((v) => v.id === video.id);
      const next = exists ? prev.filter((v) => v.id !== video.id) : [video, ...prev];
      writeStoredList(SAVED_STORAGE_KEY, next);
      onToast(exists ? 'Kaydedilenlerden çıkarıldı' : 'YouTube listene kaydedildi');
      return next;
    });
  };

  const toggleSubscribe = (ch: YouTubeChannelItem) => {
    setSubscribedChannels((prev) => {
      const exists = prev.some((c) => c.id === ch.id);
      const next = exists ? prev.filter((c) => c.id !== ch.id) : [ch, ...prev];
      writeStoredList(SUBS_STORAGE_KEY, next);
      onToast(exists ? `${ch.title} abonelikten çıkarıldı` : `${ch.title} kanalı takip ediliyor`);
      return next;
    });
  };

  const handleShareVideo = async (video: YouTubeVideoItem) => {
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        onToast('YouTube bağlantısı kopyalandı');
      }
    } catch {
      // ignore cancelled share
    }
  };

  const activeTitle = watchDetails?.title || activeVideo?.title || '';
  const activeChannelName = watchDetails?.channel || activeVideo?.channel || 'YouTube';
  const activeVideoChannelId = watchDetails?.channelId || activeVideo?.channelId || '';
  const activeAvatar = watchDetails?.channelAvatar || activeVideo?.channelAvatar;
  const activeViews = watchDetails?.views || activeVideo?.views || '';
  const activePublished = watchDetails?.publishedAt || activeVideo?.publishedAt || '';
  const upNextList =
    watchDetails?.related && watchDetails.related.length > 0
      ? watchDetails.related
      : displayedItems.filter((v) => v.id !== activeVideo?.id);

  const swipeBaseList =
    activeChannelId && channelDetails
      ? channelDetails.videos
      : displayedItems.length > 0
      ? displayedItems
      : upNextList;

  const swipeQueue =
    activeVideo && !swipeBaseList.some((v) => v.id === activeVideo.id)
      ? [activeVideo, ...swipeBaseList]
      : swipeBaseList;

  const isSearching = Boolean(customQuery);
  const showChannelsInFeed =
    isSearching &&
    channels.length > 0 &&
    searchFilter !== 'videos';
  const showVideosInFeed = !isSearching || searchFilter !== 'channels';
  const isShortsFeedView =
    (activeCategory === 'shorts' && !customQuery) ||
    (displayedItems.length > 0 && displayedItems.every((v) => v.isShort));
  const feedShorts = !isShortsFeedView ? displayedItems.filter((v) => v.isShort).slice(0, 7) : [];
  const feedRegularVideos = !isShortsFeedView
    ? displayedItems.filter((v) => !v.isShort)
    : [];
  const visibleChannels =
    searchFilter === 'channels' || showAllChannels ? channels : channels.slice(0, 12);

  return (
    <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-4">
      {/* Authentic YouTube Top Header & Autocomplete Search */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveVideo(null);
            setActiveChannelId(null);
            setCustomQuery(null);
            setSearchInput('');
            setSearchFilter('all');
            setActiveCategory('all');
          }}
          className="flex items-center gap-2 shrink-0 cursor-pointer self-start sm:self-auto min-h-[44px]"
        >
          <span className="w-9 h-6 rounded-lg bg-[#FF0000] text-white flex items-center justify-center shadow-sm">
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </span>
          <span className="text-lg font-extrabold tracking-tight">
            YouTube<span className="text-[10px] font-semibold text-stone-400 align-top ml-0.5">TR</span>
          </span>
        </button>

        <div ref={searchBoxRef} className="relative flex-1">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Kanal, video ara veya YouTube linki yapıştır…"
                aria-label="YouTube ara"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-full border border-stone-200/90 dark:border-white/[0.1] bg-white dark:bg-[#10131b] text-sm shadow-xs outline-none focus:border-rose-500 transition"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSuggestions([]);
                    setCustomQuery(null);
                  }}
                  aria-label="Aramayı temizle"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              aria-label="Ara"
              className="min-h-[44px] px-5 rounded-full bg-stone-900 dark:bg-white/[0.12] hover:bg-stone-800 dark:hover:bg-white/[0.2] text-white text-sm font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              Ara
            </button>
          </form>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-16 top-[calc(100%+6px)] z-30 rounded-2xl border border-stone-200 dark:border-white/[0.1] bg-white dark:bg-[#121621] shadow-2xl overflow-hidden py-1.5">
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => {
                    setSearchInput(sug);
                    runSearch(sug);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-stone-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span className="truncate font-medium">{sug}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Category Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {YT_CATEGORIES.map((cat) => {
          const active = !activeVideo && !activeChannelId && activeCategory === cat.id && !customQuery;
          const count =
            cat.id === 'saved'
              ? savedVideos.length
              : cat.id === 'history'
              ? watchHistory.length
              : cat.id === 'subs'
              ? subscribedChannels.length
              : 0;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`shrink-0 min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 shadow-sm'
                  : 'bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-stone-700 dark:text-stone-300 hover:border-stone-300 dark:hover:border-white/20'
              }`}
            >
              {count > 0 ? `${cat.label} (${count})` : cat.label}
            </button>
          );
        })}
      </div>

      {/* SWIPE MODE OVERLAY: Full-screen YouTube Shorts & Video Swipe Player */}
      {activeVideo && swipeMode && (
        <YouTubeSwipePlayer
          videos={swipeQueue}
          startVideoId={activeVideo.id}
          contextLabel={activeChannelId && channelDetails ? channelDetails.title : 'Akışa dön'}
          hasMore={Boolean(
            activeChannelId && channelDetails
              ? channelDetails.nextCursor
              : feedNextCursor && !customQuery?.startsWith('http')
          )}
          loadingMore={activeChannelId ? loadingMoreChannel : loadingMoreFeed}
          onLoadMore={() => {
            if (activeChannelId) {
              void loadMoreChannelItems();
            } else {
              void loadMoreFeedItems();
            }
          }}
          onClose={() => {
            setSwipeMode(false);
            setActiveVideo(null);
          }}
          onSwitchToStandardWatch={(video) => handlePlay(video, false)}
          onSelectChannel={(chId) => openChannel(chId)}
          onVideoChange={handleSwipeVideoChange}
          isSaved={isSaved}
          isSubscribed={isSubscribed}
          onToggleSave={toggleSave}
          onToggleSubscribe={toggleSubscribe}
          onShare={handleShareVideo}
        />
      )}

      {/* WATCH MODE: 1-to-1 YouTube Watch Page */}
      {activeVideo && !swipeMode ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveVideo(null)}
              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-xs font-semibold inline-flex items-center gap-2 hover:bg-stone-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{activeChannelId ? 'Kanala dön' : 'Akışa dön'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlay(activeVideo, true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
              >
                <GalleryVerticalEnd className="w-4 h-4" />
                <span>Kaydırmalı Mod</span>
              </button>

              <button
                type="button"
                onClick={toggleWatchFullscreen}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-xs font-semibold inline-flex items-center gap-2 hover:bg-stone-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
              >
                {watchNativeFullscreen || watchCssLandscape ? (
                  <Minimize2 className="w-4 h-4 text-rose-500" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-rose-500" />
                )}
                <span>{watchNativeFullscreen || watchCssLandscape ? 'Küçült' : 'Tam Ekran'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTheaterMode((t) => !t)}
                className="hidden lg:inline-flex min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-xs font-semibold items-center gap-2 hover:bg-stone-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
              >
                {theaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                <span>{theaterMode ? 'Standart görünüm' : 'Sinema modu'}</span>
              </button>
            </div>
          </div>

          <div
            className={`grid gap-5 ${
              theaterMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12 items-start'
            }`}
          >
            <div className={theaterMode ? 'space-y-4' : 'lg:col-span-8 space-y-4'}>
              <div
                ref={watchPlayerWrapRef}
                style={
                  watchCssLandscape
                    ? {
                        width: '100dvh',
                        height: '100vw',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%) rotate(90deg)',
                      }
                    : undefined
                }
                className={
                  watchCssLandscape
                    ? 'fixed z-50 bg-black overflow-hidden'
                    : watchCompactLandscape || watchNativeFullscreen
                    ? 'fixed inset-0 z-50 bg-black overflow-hidden'
                    : activeVideo.isShort && !theaterMode
                    ? 'w-full max-w-[360px] mx-auto aspect-[9/16] rounded-2xl overflow-hidden bg-black ring-1 ring-black/10 dark:ring-white/10 shadow-2xl'
                    : 'w-full aspect-video rounded-2xl overflow-hidden bg-black ring-1 ring-black/10 dark:ring-white/10 shadow-2xl'
                }
              >
                {(watchCssLandscape || watchCompactLandscape || watchNativeFullscreen) && (
                  <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleWatchFullscreen}
                      className="min-h-[42px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur-md cursor-pointer"
                    >
                      {watchNativeFullscreen || watchCssLandscape ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                      <span>{watchNativeFullscreen || watchCssLandscape ? 'Küçült' : 'Tam Ekran'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setWatchCssLandscape(false);
                        setActiveVideo(null);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-black/75 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur-md cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      <span>Kapat</span>
                    </button>
                  </div>
                )}
                <iframe
                  key={activeVideo.id}
                  src={`https://www.youtube.com/embed/${encodeURIComponent(activeVideo.id)}?autoplay=1&mute=0&rel=0&playsinline=1`}
                  title={activeTitle}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>

              <div className="space-y-3">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug text-balance">
                  {activeTitle}
                </h1>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={!activeVideoChannelId}
                      onClick={() => activeVideoChannelId && openChannel(activeVideoChannelId)}
                      className={`flex items-center gap-3 min-w-0 text-left ${
                        activeVideoChannelId ? 'cursor-pointer hover:opacity-85 transition' : ''
                      }`}
                    >
                      <ChannelAvatar
                        name={activeChannelName}
                        src={activeAvatar}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{activeChannelName}</div>
                        {watchDetails?.subscribers && (
                          <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                            {watchDetails.subscribers}
                          </div>
                        )}
                      </div>
                    </button>

                    {activeVideoChannelId && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleSubscribe({
                            id: activeVideoChannelId,
                            title: activeChannelName,
                            subscribers: watchDetails?.subscribers,
                            avatar: activeAvatar || '',
                          })
                        }
                        className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 ${
                          isSubscribed(activeVideoChannelId)
                            ? 'bg-stone-200 dark:bg-white/15 text-stone-900 dark:text-white'
                            : 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                        }`}
                      >
                        {isSubscribed(activeVideoChannelId) ? 'Abone olundu' : 'Abone ol'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        toggleSave({
                          ...activeVideo,
                          title: activeTitle,
                          channel: activeChannelName,
                          channelId: activeVideoChannelId,
                          channelAvatar: activeAvatar,
                        })
                      }
                      className={`min-h-[40px] px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                        isSaved(activeVideo.id)
                          ? 'bg-rose-600 text-white'
                          : 'bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.1] hover:bg-stone-100 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isSaved(activeVideo.id) ? 'fill-current' : ''}`}
                      />
                      <span>{isSaved(activeVideo.id) ? 'Kaydedildi' : 'Kaydet'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareVideo(activeVideo)}
                      className="min-h-[40px] px-3.5 rounded-full bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.1] hover:bg-stone-100 dark:hover:bg-white/[0.08] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Paylaş</span>
                    </button>

                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeVideo.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-full bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.1] hover:bg-stone-100 dark:hover:bg-white/[0.08] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>YouTube&apos;da Aç</span>
                    </a>
                  </div>
                </div>

                {/* Expandable Description Box */}
                <div className="rounded-2xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] p-3.5 text-sm space-y-2">
                  <div className="text-xs font-bold text-stone-700 dark:text-stone-200 tabular-nums">
                    {[activeViews, activePublished].filter(Boolean).join(' · ') || 'YouTube Yayını'}
                  </div>
                  {watchLoading && !watchDetails?.description ? (
                    <div className="h-4 w-2/3 rounded bg-stone-200 dark:bg-white/[0.06] animate-pulse" />
                  ) : watchDetails?.description ? (
                    <>
                      <p
                        className={`text-xs sm:text-[13px] text-stone-600 dark:text-stone-300 whitespace-pre-line leading-relaxed ${
                          descExpanded ? '' : 'line-clamp-3'
                        }`}
                      >
                        {watchDetails.description}
                      </p>
                      {watchDetails.description.length > 140 && (
                        <button
                          type="button"
                          onClick={() => setDescExpanded((e) => !e)}
                          className="text-xs font-bold text-stone-800 dark:text-stone-100 hover:underline cursor-pointer"
                        >
                          {descExpanded ? 'Daha az göster' : 'Daha fazla'}
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Up Next / Related Videos Column */}
            <aside
              aria-label="Sıradaki videolar"
              className={theaterMode ? 'space-y-3' : 'lg:col-span-4 space-y-2.5'}
            >
              <h2 className="text-sm font-bold tracking-tight px-0.5">Sıradaki videolar</h2>
              {watchLoading && upNextList.length === 0 ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="flex gap-2.5 animate-pulse">
                      <div className="w-40 aspect-video rounded-xl bg-stone-200/75 dark:bg-white/[0.06] shrink-0" />
                      <div className="flex-1 space-y-2 py-1">
                        <div className="h-3.5 w-full rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                        <div className="h-3 w-2/3 rounded bg-stone-200/60 dark:bg-white/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className={
                    theaterMode
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
                      : 'space-y-2.5'
                  }
                >
                  {upNextList.slice(0, 15).map((rel) => {
                    const meta = [rel.channel, rel.views, rel.publishedAt].filter(Boolean).join(' · ');
                    return (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => handlePlay(rel)}
                        className="group w-full flex items-start gap-2.5 text-left rounded-xl p-1.5 hover:bg-white dark:hover:bg-[#10131b] transition cursor-pointer"
                      >
                        <div className="relative w-40 aspect-video rounded-xl overflow-hidden bg-stone-900 shrink-0">
                          <VideoThumbnail item={rel} />
                          {rel.duration && (
                            <span
                              className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[10px] font-bold font-mono-num text-white ${
                                rel.isLive ? 'bg-red-600' : 'bg-black/80'
                              }`}
                            >
                              {rel.duration}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 py-0.5">
                          <div className="text-[13px] font-bold leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                            {rel.title}
                          </div>
                          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 tabular-nums">
                            {meta}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
        </div>
      ) : activeChannelId ? (
        /* CHANNEL PAGE VIEW */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveChannelId(null)}
              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-xs font-semibold inline-flex items-center gap-2 hover:bg-stone-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Sonuçlara dön</span>
            </button>
          </div>

          {channelLoading && !channelDetails ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-36 sm:h-48 w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-stone-200/75 dark:bg-white/[0.06]" />
                <div className="space-y-2 flex-1">
                  <div className="h-5 w-48 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                  <div className="h-3.5 w-64 rounded bg-stone-200/60 dark:bg-white/[0.05]" />
                </div>
              </div>
            </div>
          ) : channelError ? (
            <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-8 text-center space-y-3">
              <p className="font-semibold text-stone-800 dark:text-stone-200">{channelError}</p>
              <button
                type="button"
                onClick={() => {
                  const id = activeChannelId;
                  setActiveChannelId(null);
                  window.setTimeout(() => setActiveChannelId(id), 10);
                }}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tekrar dene</span>
              </button>
            </div>
          ) : channelDetails ? (
            <>
              {/* Channel Banner & Header */}
              <div className="rounded-2xl overflow-hidden border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b]">
                {channelDetails.banner && (
                  <div className="h-28 sm:h-44 w-full bg-stone-900 overflow-hidden">
                    <img
                      src={channelDetails.banner}
                      alt={channelDetails.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <ChannelAvatar
                      name={channelDetails.title}
                      src={channelDetails.avatar}
                      sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                    />
                    <div className="min-w-0">
                      <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                        {channelDetails.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1 truncate tabular-nums">
                        {[channelDetails.handle, channelDetails.subscribers, channelDetails.videoCount]
                          .filter(Boolean)
                          .join(' · ') || 'YouTube Kanalı'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        toggleSubscribe({
                          id: channelDetails.id,
                          title: channelDetails.title,
                          handle: channelDetails.handle,
                          subscribers: channelDetails.subscribers,
                          avatar: channelDetails.avatar,
                        })
                      }
                      className={`min-h-[42px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isSubscribed(channelDetails.id)
                          ? 'bg-stone-200 dark:bg-white/15 text-stone-900 dark:text-white'
                          : 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                      }`}
                    >
                      <Bell className="w-4 h-4" />
                      <span>
                        {isSubscribed(channelDetails.id) ? 'Abone olundu' : 'Abone ol'}
                      </span>
                    </button>

                    <a
                      href={
                        channelDetails.id.startsWith('@')
                          ? `https://www.youtube.com/${encodeURIComponent(channelDetails.id)}`
                          : `https://www.youtube.com/channel/${encodeURIComponent(channelDetails.id)}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-full bg-stone-100 dark:bg-white/[0.08] hover:bg-stone-200 dark:hover:bg-white/[0.15] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>YouTube</span>
                    </a>
                  </div>
                </div>

                {/* Channel Tabs: Videolar, Shorts, Canlı Yayınlar & Sort (Yeni yüklenen / Viral) */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 sm:px-5 pb-3 border-t border-stone-100 dark:border-white/[0.06] pt-3">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setChannelTab('videos')}
                      className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                        channelTab === 'videos'
                          ? 'bg-rose-600 text-white'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {channelTab === 'videos' && !channelLoading
                        ? `Videolar (${channelDetails.videos.length}${channelDetails.nextCursor ? '+' : ''})`
                        : 'Videolar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannelTab('shorts')}
                      className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                        channelTab === 'shorts'
                          ? 'bg-rose-600 text-white'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {channelTab === 'shorts' && !channelLoading
                        ? `Shorts (${channelDetails.videos.length}${channelDetails.nextCursor ? '+' : ''})`
                        : 'Shorts'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannelTab('streams')}
                      className={`shrink-0 min-h-[38px] px-4 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                        channelTab === 'streams'
                          ? 'bg-rose-600 text-white'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {channelTab === 'streams' && !channelLoading
                        ? `Canlı Yayınlar (${channelDetails.videos.length}${channelDetails.nextCursor ? '+' : ''})`
                        : 'Canlı Yayınlar'}
                    </button>
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-1.5 shrink-0"
                    role="group"
                    aria-label="Kanal içerik sıralaması"
                  >
                    {!channelLoading && channelDetails.videos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePlay(channelDetails.videos[0], true)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <GalleryVerticalEnd className="w-3.5 h-3.5" />
                        <span>Kaydırarak İzle</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setChannelSort('latest')}
                      aria-pressed={channelSort === 'latest'}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        channelSort === 'latest'
                          ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 shadow-xs'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/[0.12]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Yeni yüklenen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannelSort('popular')}
                      aria-pressed={channelSort === 'popular'}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        channelSort === 'popular'
                          ? 'bg-amber-500 text-stone-950 shadow-xs'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/[0.12]'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>Viral</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Channel Video / Shorts / Stream Grid */}
              {channelLoading ? (
                channelTab === 'shorts' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {Array.from({ length: 10 }).map((_, idx) => (
                      <div key={idx} className="space-y-2 animate-pulse">
                        <div className="aspect-[9/16] w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
                        <div className="h-3.5 w-4/5 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div key={idx} className="space-y-2 animate-pulse">
                        <div className="aspect-video w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
                        <div className="h-4 w-4/5 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                      </div>
                    ))}
                  </div>
                )
              ) : channelDetails.videos.length === 0 ? (
                <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                  <h3 className="text-base font-bold">
                    {channelTab === 'streams'
                      ? channelDetails.availableTabs?.streams === false
                        ? 'Bu kanalda canlı yayın sekmesi bulunmuyor'
                        : 'Bu kanalda canlı yayın kaydı bulunamadı'
                      : channelTab === 'shorts'
                      ? channelDetails.availableTabs?.shorts === false
                        ? 'Bu kanalda Shorts sekmesi bulunmuyor'
                        : 'Bu kanalda Shorts videosu bulunamadı'
                      : 'Bu kanalda video bulunamadı'}
                  </h3>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    Diğer sekmeleri kontrol edebilirsin.
                  </p>
                </div>
              ) : channelTab === 'shorts' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5">
                  {channelDetails.videos.map((video) => {
                    const saved = isSaved(video.id);
                    return (
                      <div key={video.id} className="group flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handlePlay(video)}
                          className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/5 dark:ring-white/[0.08]"
                        >
                          <VideoThumbnail item={video} />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-white bg-red-600 shadow-sm">
                            SHORTS
                          </span>
                          {video.views && (
                            <span className="absolute bottom-2 left-2.5 right-2.5 text-[11px] font-semibold text-white/95 truncate tabular-nums">
                              {video.views}
                            </span>
                          )}
                        </button>
                        <div className="flex items-start justify-between gap-1.5 px-0.5">
                          <button
                            type="button"
                            onClick={() => handlePlay(video)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <h3 className="text-[13px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                              {video.title}
                            </h3>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSave(video)}
                            aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                            className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                              saved
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                            }`}
                          >
                            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                  {channelDetails.videos.map((video) => {
                    const saved = isSaved(video.id);
                    const metaLine = [video.views, video.publishedAt].filter(Boolean).join(' · ');
                    return (
                      <div key={video.id} className="group flex flex-col gap-2.5">
                        <button
                          type="button"
                          onClick={() => handlePlay(video)}
                          className="relative aspect-video w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/5 dark:ring-white/[0.08]"
                        >
                          <VideoThumbnail item={video} />
                          {video.duration && (
                            <span
                              className={`absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md text-[11px] font-bold font-mono-num text-white shadow-sm ${
                                video.isLive ? 'bg-red-600' : 'bg-black/80'
                              }`}
                            >
                              {video.duration}
                            </span>
                          )}
                        </button>
                        <div className="flex items-start justify-between gap-2 px-0.5">
                          <button
                            type="button"
                            onClick={() => handlePlay(video)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <h3 className="text-[14px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                              {video.title}
                            </h3>
                            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 truncate tabular-nums">
                              {metaLine || video.channel}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSave(video)}
                            aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                            className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
                              saved
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                            }`}
                          >
                            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Channel Pagination Footer & Infinite Scroll Sentinel */}
              {!channelLoading && channelDetails.videos.length > 0 && (
                <div className="pt-2 space-y-3">
                  <div ref={channelSentinelRef} className="h-1" aria-hidden="true" />

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] px-4 py-3">
                    <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 tabular-nums">
                      {channelDetails.nextCursor
                        ? `${channelDetails.videos.length} ${
                            channelTab === 'shorts'
                              ? 'Shorts'
                              : channelTab === 'streams'
                              ? 'canlı yayın'
                              : 'video'
                          } listelendi`
                        : `Tüm içerikler yüklendi (${channelDetails.videos.length})`}
                    </span>

                    {channelLoadMoreError ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                          {channelLoadMoreError}
                        </span>
                        <button
                          type="button"
                          onClick={() => void loadMoreChannelItems()}
                          className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Tekrar dene</span>
                        </button>
                      </div>
                    ) : channelDetails.nextCursor ? (
                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <button
                          type="button"
                          disabled={loadingMoreChannel || loadingAllChannel}
                          onClick={() => void loadMoreChannelItems()}
                          className="min-h-[44px] px-4 rounded-xl bg-stone-100 dark:bg-white/[0.08] hover:bg-stone-200 dark:hover:bg-white/[0.14] disabled:opacity-60 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                        >
                          {loadingMoreChannel && !loadingAllChannel ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Yükleniyor…</span>
                            </>
                          ) : (
                            <span>Daha fazla yükle</span>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={loadingAllChannel}
                          onClick={() => void loadAllRemainingChannelItems()}
                          className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-70 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                        >
                          {loadingAllChannel ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Tüm içerikler yükleniyor…</span>
                            </>
                          ) : (
                            <span>Tümünü yükle</span>
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      ) : (
        /* BROWSE / SEARCH RESULTS FEED */
        <>
          {isSearching && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                {customQuery && (
                  <span>
                    Arama:{' '}
                    <strong className="text-stone-800 dark:text-stone-200">{customQuery}</strong>
                  </span>
                )}
                {channels.length > 0 && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-white/[0.06]">
                    {(
                      [
                        ['all', 'Tümü'],
                        ['channels', `Kanallar (${channels.length})`],
                        ['videos', `Videolar (${items.length})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSearchFilter(id)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          searchFilter === id
                            ? 'bg-white dark:bg-[#10131b] text-stone-900 dark:text-white shadow-xs'
                            : 'text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {customQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomQuery(null);
                    setSearchInput('');
                    setSearchFilter('all');
                  }}
                  className="text-xs text-rose-600 dark:text-rose-400 font-semibold cursor-pointer hover:underline"
                >
                  Ana akışa dön
                </button>
              )}
            </div>
          )}

          {activeCategory === 'history' && !customQuery && watchHistory.length > 0 && (
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-stone-400">
                <History className="w-3.5 h-3.5" />
                <span>Son izlenen {watchHistory.length} video</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWatchHistory([]);
                  writeStoredList(HISTORY_STORAGE_KEY, []);
                  onToast('YouTube izleme geçmişi temizlendi');
                }}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Geçmişi temizle</span>
              </button>
            </div>
          )}

          {/* SUBSCRIPTIONS TAB */}
          {activeCategory === 'subs' && !customQuery ? (
            subscribedChannels.length === 0 ? (
              <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                <Users className="w-8 h-8 text-stone-400 mx-auto" />
                <h2 className="text-base font-bold">Henüz takip ettiğin YouTube kanalı yok</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                  Arama yaparak bulduğun kanallara veya izlediğin videolardaki kanallara abone olabilirsin.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                {subscribedChannels.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between gap-3 rounded-2xl p-3.5 bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] hover:border-stone-300 dark:hover:border-white/20 transition"
                  >
                    <button
                      type="button"
                      onClick={() => openChannel(ch.id)}
                      className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <ChannelAvatar name={ch.title} src={ch.avatar} sizeClass="w-13 h-13" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold truncate">{ch.title}</span>
                          {ch.verified && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate tabular-nums">
                          {[ch.handle, ch.subscribers].filter(Boolean).join(' · ') || 'YouTube Kanalı'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSubscribe(ch)}
                      className="min-h-[38px] px-3.5 rounded-full bg-stone-100 dark:bg-white/10 hover:bg-stone-200 dark:hover:bg-white/20 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Çıkar
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pt-1">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div key={idx} className="space-y-2.5 animate-pulse">
                  <div className="aspect-video w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
                  <div className="flex gap-3 px-0.5">
                    <div className="w-9 h-9 rounded-full bg-stone-200/75 dark:bg-white/[0.06] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-4/5 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                      <div className="h-3 w-1/2 rounded bg-stone-200/60 dark:bg-white/[0.05]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-8 text-center space-y-3">
              <p className="font-semibold text-stone-800 dark:text-stone-200">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  const cat = YT_CATEGORIES.find((c) => c.id === activeCategory);
                  void fetchResults(
                    customQuery || cat?.query || YT_CATEGORIES[0].query,
                    !customQuery && activeCategory === 'shorts',
                    Boolean(customQuery)
                  );
                }}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tekrar dene</span>
              </button>
            </div>
          ) : (
            <div className="space-y-7">
              {/* ALL DISCOVERED CHANNELS (ONLY WHEN SEARCHING) */}
              {showChannelsInFeed && (
                <section aria-label="YouTube kanalları" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 tabular-nums">
                      Kanallar ({channels.length}
                      {channelNextCursor ? '+' : ''})
                    </h2>
                    <div className="flex items-center gap-3">
                      {channels.length > 12 && searchFilter !== 'channels' && (
                        <button
                          type="button"
                          onClick={() => setShowAllChannels((prev) => !prev)}
                          className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          {showAllChannels ? 'Daha az göster' : `Tümünü gör (${channels.length})`}
                        </button>
                      )}
                      {channelNextCursor && (
                        <button
                          type="button"
                          disabled={loadingMoreChannels}
                          onClick={() => void loadMoreSearchChannels()}
                          className="min-h-[34px] px-3 rounded-lg bg-stone-900 dark:bg-white/[0.12] hover:bg-stone-800 dark:hover:bg-white/[0.2] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {loadingMoreChannels ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Yükleniyor…</span>
                            </>
                          ) : (
                            <span>Daha fazla kanal</span>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
                    {visibleChannels.map((ch) => {
                      const subbed = isSubscribed(ch.id);
                      const meta = [ch.handle, ch.subscribers].filter(Boolean).join(' · ');
                      return (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 rounded-2xl p-3.5 bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] hover:border-stone-300 dark:hover:border-white/20 transition shadow-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openChannel(ch.id)}
                            className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <ChannelAvatar name={ch.title} src={ch.avatar} sizeClass="w-13 h-13" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[14.5px] font-bold tracking-tight truncate">
                                  {ch.title}
                                </span>
                                {ch.verified && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                )}
                              </div>
                              {meta && (
                                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate tabular-nums">
                                  {meta}
                                </p>
                              )}
                              {ch.description && (
                                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-1">
                                  {ch.description}
                                </p>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleSubscribe(ch)}
                              className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition cursor-pointer ${
                                subbed
                                  ? 'bg-stone-200 dark:bg-white/15 text-stone-900 dark:text-white'
                                  : 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                              }`}
                            >
                              {subbed ? 'Abone olundu' : 'Abone ol'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* VIDEO & SHORTS RESULTS */}
              {showVideosInFeed &&
                (displayedItems.length === 0 ? (
                  showChannelsInFeed && searchFilter === 'all' ? null : (
                    <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                      <Clock className="w-8 h-8 text-stone-400 mx-auto" />
                      <h2 className="text-base font-bold">
                        {activeCategory === 'saved' && !customQuery
                          ? 'Henüz kaydedilmiş YouTube videosu yok'
                          : activeCategory === 'history' && !customQuery
                          ? 'Henüz izleme geçmişin yok'
                          : 'Video bulunamadı'}
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                        {activeCategory === 'saved' && !customQuery
                          ? 'Beğendiğin canlı yayınları veya videoları yer imi simgesiyle kaydedebilirsin.'
                          : activeCategory === 'history' && !customQuery
                          ? 'İzlediğin YouTube videoları ve canlı yayınları burada listelenir.'
                          : 'Farklı bir arama kelimesi dene veya doğrudan bir YouTube linki yapıştır.'}
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-7">
                    {isShortsFeedView ? (
                      /* PURE SHORTS TAB VIEW: 100% Shorts */
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-[#FF0000] text-white flex items-center justify-center shadow-xs">
                              <Play className="w-3 h-3 fill-current ml-0.5" />
                            </span>
                            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 tabular-nums">
                              Shorts ({displayedItems.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlay(displayedItems[0], true)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
                          >
                            <GalleryVerticalEnd className="w-3.5 h-3.5" />
                            <span>Kaydırarak İzle</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5 sm:gap-4">
                          {displayedItems.map((video) => {
                            const saved = isSaved(video.id);
                            return (
                              <div key={video.id} className="group flex flex-col gap-2">
                                <button
                                  type="button"
                                  onClick={() => handlePlay(video, true)}
                                  className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/10 dark:ring-white/[0.1] shadow-sm group-hover:shadow-md transition"
                                >
                                  <VideoThumbnail item={video} />
                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                                  <span className="absolute top-2.5 left-2.5 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide text-white bg-[#FF0000] shadow-sm">
                                    SHORTS
                                  </span>
                                  {video.views && (
                                    <span className="absolute bottom-2.5 left-2.5 right-2.5 text-[11px] font-bold text-white/95 truncate tabular-nums drop-shadow">
                                      {video.views}
                                    </span>
                                  )}
                                </button>
                                <div className="flex items-start justify-between gap-1.5 px-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handlePlay(video, true)}
                                    className="flex-1 min-w-0 text-left cursor-pointer"
                                  >
                                    <h3 className="text-[13px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                                      {video.title}
                                    </h3>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleSave(video)}
                                    aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                                    className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                                      saved
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                                    }`}
                                  >
                                    <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      /* MIXED / TÜMÜ FEED: Videos prominently first + compact 7-card Shorts shelf + remaining videos */
                      <>
                        {feedRegularVideos.length > 0 && (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between gap-2 px-0.5">
                              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 tabular-nums">
                                Videolar ({feedRegularVideos.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => handlePlay(feedRegularVideos[0], true)}
                                className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
                              >
                                <GalleryVerticalEnd className="w-3.5 h-3.5" />
                                <span>Kaydırarak İzle</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
                              {feedRegularVideos.slice(0, 8).map((video) => {
                                const saved = isSaved(video.id);
                                const metaLine = [video.channel, video.views, video.publishedAt]
                                  .filter(Boolean)
                                  .join(' · ');

                                return (
                                  <div key={video.id} className="group flex flex-col gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() => handlePlay(video)}
                                      className="relative aspect-video w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/10 dark:ring-white/[0.1] shadow-sm group-hover:shadow-md transition"
                                    >
                                      <VideoThumbnail item={video} />
                                      {video.duration && (
                                        <span
                                          className={`absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-bold font-mono-num text-white shadow-sm ${
                                            video.isLive ? 'bg-[#FF0000]' : 'bg-black/80 backdrop-blur-xs'
                                          }`}
                                        >
                                          {video.duration}
                                        </span>
                                      )}
                                    </button>

                                    <div className="flex items-start gap-3 px-0.5">
                                      <button
                                        type="button"
                                        disabled={!video.channelId}
                                        onClick={() => video.channelId && openChannel(video.channelId)}
                                        aria-label={`${video.channel} kanalına git`}
                                        className={video.channelId ? 'cursor-pointer shrink-0' : 'shrink-0'}
                                      >
                                        <ChannelAvatar name={video.channel} src={video.channelAvatar} />
                                      </button>

                                      <div className="flex-1 min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => handlePlay(video)}
                                          className="w-full text-left cursor-pointer"
                                        >
                                          <h3 className="text-[14px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                                            {video.title}
                                          </h3>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!video.channelId}
                                          onClick={() => video.channelId && openChannel(video.channelId)}
                                          className={`text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 tabular-nums text-left ${
                                            video.channelId ? 'hover:text-stone-900 dark:hover:text-white cursor-pointer' : ''
                                          }`}
                                        >
                                          {metaLine || video.channel}
                                        </button>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => toggleSave(video)}
                                        aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                                        className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
                                          saved
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                                        }`}
                                      >
                                        <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {feedShorts.length > 0 && (
                          <section aria-label="YouTube Shorts" className="space-y-3 pt-1">
                            <div className="flex items-center justify-between gap-2 px-0.5">
                              <div className="flex items-center gap-2">
                                <span className="w-6 h-6 rounded-lg bg-[#FF0000] text-white flex items-center justify-center shadow-xs">
                                  <Play className="w-3 h-3 fill-current ml-0.5" />
                                </span>
                                <h2 className="text-sm font-extrabold tracking-tight">Shorts</h2>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectCategory('shorts')}
                                className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                              >
                                Tümünü gör
                              </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-7 gap-3">
                              {feedShorts.map((video) => {
                                const saved = isSaved(video.id);
                                return (
                                  <div key={video.id} className="group flex flex-col gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handlePlay(video, true)}
                                      className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/10 dark:ring-white/[0.1] shadow-sm group-hover:shadow-md transition"
                                    >
                                      <VideoThumbnail item={video} />
                                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide text-white bg-[#FF0000] shadow-sm">
                                        SHORTS
                                      </span>
                                      {video.views && (
                                        <span className="absolute bottom-2 left-2.5 right-2.5 text-[11px] font-bold text-white/95 truncate tabular-nums drop-shadow">
                                          {video.views}
                                        </span>
                                      )}
                                    </button>
                                    <div className="flex items-start justify-between gap-1 px-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handlePlay(video, true)}
                                        className="flex-1 min-w-0 text-left cursor-pointer"
                                      >
                                        <h3 className="text-[12.5px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                                          {video.title}
                                        </h3>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => toggleSave(video)}
                                        aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                                        className={`min-w-[28px] min-h-[28px] rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                                          saved
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                                        }`}
                                      >
                                        <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        )}

                        {feedRegularVideos.length > 8 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
                            {feedRegularVideos.slice(8).map((video) => {
                              const saved = isSaved(video.id);
                              const metaLine = [video.channel, video.views, video.publishedAt]
                                .filter(Boolean)
                                .join(' · ');

                              return (
                                <div key={video.id} className="group flex flex-col gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => handlePlay(video)}
                                    className="relative aspect-video w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/10 dark:ring-white/[0.1] shadow-sm group-hover:shadow-md transition"
                                  >
                                    <VideoThumbnail item={video} />
                                    {video.duration && (
                                      <span
                                        className={`absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-bold font-mono-num text-white shadow-sm ${
                                          video.isLive ? 'bg-[#FF0000]' : 'bg-black/80 backdrop-blur-xs'
                                        }`}
                                      >
                                        {video.duration}
                                      </span>
                                    )}
                                  </button>

                                  <div className="flex items-start gap-3 px-0.5">
                                    <button
                                      type="button"
                                      disabled={!video.channelId}
                                      onClick={() => video.channelId && openChannel(video.channelId)}
                                      aria-label={`${video.channel} kanalına git`}
                                      className={video.channelId ? 'cursor-pointer shrink-0' : 'shrink-0'}
                                    >
                                      <ChannelAvatar name={video.channel} src={video.channelAvatar} />
                                    </button>

                                    <div className="flex-1 min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => handlePlay(video)}
                                        className="w-full text-left cursor-pointer"
                                      >
                                        <h3 className="text-[14px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                                          {video.title}
                                        </h3>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!video.channelId}
                                        onClick={() => video.channelId && openChannel(video.channelId)}
                                        className={`text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 tabular-nums text-left ${
                                          video.channelId ? 'hover:text-stone-900 dark:hover:text-white cursor-pointer' : ''
                                        }`}
                                      >
                                        {metaLine || video.channel}
                                      </button>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => toggleSave(video)}
                                      aria-label={saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                                      className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
                                        saved
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                                      }`}
                                    >
                                      <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}

                    {feedNextCursor && !customQuery?.startsWith('http') && activeCategory !== 'saved' && activeCategory !== 'history' && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          disabled={loadingMoreFeed}
                          onClick={() => void loadMoreFeedItems()}
                          className="min-h-[44px] px-5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.1] hover:border-stone-300 dark:hover:border-white/25 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                        >
                          {loadingMoreFeed ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Yükleniyor…</span>
                            </>
                          ) : (
                            <span>Daha fazla video yükle</span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
