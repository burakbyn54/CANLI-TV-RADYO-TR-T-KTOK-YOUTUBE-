import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Play,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  TikTokAccountDetails,
  TikTokAccountItem,
  TikTokVideoItem,
} from '../types/radio';
import { TikTokIcon } from './TikTokIcon';
import { TikTokSwipePlayer } from './TikTokSwipePlayer';

interface TikTokViewProps {
  onBeforePlay: () => void;
  onToast: (msg: string) => void;
  initialVideo?: TikTokVideoItem | null;
  onClearInitialVideo?: () => void;
}

interface TtCategory {
  id: string;
  label: string;
}

const TT_CATEGORIES: TtCategory[] = [
  { id: 'discover', label: 'Keşfet' },
  { id: 'turkiye', label: 'Türkiye' },
  { id: 'komedi', label: 'Komedi' },
  { id: 'muzik', label: 'Müzik' },
  { id: 'yemek', label: 'Yemek' },
  { id: 'spor', label: 'Spor' },
  { id: 'haber', label: 'Haber' },
  { id: 'oyun', label: 'Oyun' },
  { id: 'subs', label: 'Takip Edilenler' },
  { id: 'saved', label: 'Kaydedilenler' },
  { id: 'history', label: 'Geçmiş' },
];

const TT_SAVED_KEY = 'radyo_tiktok_saved';
const TT_HISTORY_KEY = 'radyo_tiktok_history';
const TT_SUBS_KEY = 'radyo_tiktok_subs';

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
    // ignore quota errors
  }
}

function formatCompactCount(num?: number): string {
  if (!num || !Number.isFinite(num) || num <= 0) return '';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace('.', ',')} Mr`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace('.', ',')} Mn`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace('.', ',')} B`;
  return String(num);
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseTikTokInput(input: string): {
  kind: 'videoUrl' | 'username' | 'query';
  value: string;
} {
  const trimmed = input.trim();
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host.includes('tiktok.com')) {
      if (host.startsWith('vm.') || host.startsWith('vt.') || url.pathname.includes('/video/')) {
        return { kind: 'videoUrl', value: trimmed };
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0]?.startsWith('@') && parts.length === 1) {
        return { kind: 'username', value: parts[0].slice(1) };
      }
    }
  } catch {
    // plain search text (including @username queries to list all matching profiles)
  }
  return { kind: 'query', value: trimmed };
}

const VideoCover: React.FC<{ item: TikTokVideoItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.cover]);

  if (failed || !item.cover) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-stone-800 to-stone-950 flex flex-col items-center justify-center gap-2 text-stone-400 px-3 text-center">
        <TikTokIcon className="w-7 h-7 opacity-60" />
        <span className="text-xs font-bold line-clamp-2">@{item.author}</span>
      </div>
    );
  }

  return (
    <img
      src={item.cover}
      alt={item.title}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
};

const AccountAvatar: React.FC<{ name: string; src?: string; sizeClass?: string }> = ({
  name,
  src,
  sizeClass = 'w-9 h-9',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    const initial = (name.replace(/^@/, '').trim()[0] || 'T').toUpperCase();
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

export const TikTokView: React.FC<TikTokViewProps> = ({
  onBeforePlay,
  onToast,
  initialVideo,
  onClearInitialVideo,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('discover');
  const [searchInput, setSearchInput] = useState('');
  const [customQuery, setCustomQuery] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState<'all' | 'accounts' | 'videos'>('all');

  const [videos, setVideos] = useState<TikTokVideoItem[]>([]);
  const [accounts, setAccounts] = useState<TikTokAccountItem[]>([]);
  const [feedNextCursor, setFeedNextCursor] = useState<string | null>(null);
  const [accountNextCursor, setAccountNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [loadingMoreAccounts, setLoadingMoreAccounts] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllAccounts, setShowAllAccounts] = useState(false);

  const [activeVideo, setActiveVideo] = useState<TikTokVideoItem | null>(null);

  const [activeUsername, setActiveUsername] = useState<string | null>(null);
  const [accountDetails, setAccountDetails] = useState<TikTokAccountDetails | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSort, setAccountSort] = useState<'latest' | 'popular'>('latest');
  const [loadingMoreAccount, setLoadingMoreAccount] = useState(false);
  const [loadingAllAccount, setLoadingAllAccount] = useState(false);
  const [accountLoadMoreError, setAccountLoadMoreError] = useState<string | null>(null);

  const [savedVideos, setSavedVideos] = useState<TikTokVideoItem[]>(() =>
    readStoredList<TikTokVideoItem>(TT_SAVED_KEY)
  );
  const [watchHistory, setWatchHistory] = useState<TikTokVideoItem[]>(() =>
    readStoredList<TikTokVideoItem>(TT_HISTORY_KEY)
  );
  const [followedAccounts, setFollowedAccounts] = useState<TikTokAccountItem[]>(() =>
    readStoredList<TikTokAccountItem>(TT_SUBS_KEY)
  );

  const accountDetailsRef = useRef<TikTokAccountDetails | null>(null);
  const accountRequestKeyRef = useRef<string>('');
  const loadingMoreRef = useRef(false);
  const accountSentinelRef = useRef<HTMLDivElement | null>(null);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    accountDetailsRef.current = accountDetails;
  }, [accountDetails]);

  const fetchFeed = useCallback(async (category: string, query: string | null) => {
    setLoading(true);
    setErrorMsg(null);
    setFeedNextCursor(null);
    setAccountNextCursor(null);
    setShowAllAccounts(false);
    try {
      const params = new URLSearchParams();
      params.set('category', category);
      if (query) params.set('q', query);
      const res = await fetch(`/api/tiktok/feed?${params.toString()}`);
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as {
        videos?: TikTokVideoItem[];
        accounts?: TikTokAccountItem[];
        nextCursor?: string | null;
        accountNextCursor?: string | null;
      };
      setVideos(Array.isArray(data.videos) ? data.videos : []);
      setAccounts(query && Array.isArray(data.accounts) ? data.accounts : []);
      setFeedNextCursor(data.nextCursor ?? null);
      setAccountNextCursor(query ? data.accountNextCursor ?? null : null);
    } catch {
      setErrorMsg('TikTok içerikleri şu an yüklenemedi. Tekrar dene.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreSearchAccounts = useCallback(async () => {
    if (!accountNextCursor || loadingMoreAccounts) return;
    setLoadingMoreAccounts(true);
    setShowAllAccounts(true);
    try {
      const res = await fetch(
        `/api/tiktok/accounts?cursor=${encodeURIComponent(accountNextCursor)}`
      );
      if (!res.ok) {
        setAccountNextCursor(null);
        return;
      }
      const data = (await res.json()) as {
        accounts?: TikTokAccountItem[];
        nextCursor?: string | null;
      };
      const incoming = Array.isArray(data.accounts) ? data.accounts : [];
      if (incoming.length > 0) {
        setAccounts((prev) => {
          const seen = new Set(prev.map((a) => a.username.toLowerCase()));
          return [
            ...prev,
            ...incoming.filter((a) => !seen.has(a.username.toLowerCase())),
          ];
        });
      }
      setAccountNextCursor(data.nextCursor ?? null);
    } catch {
      // ignore transient error
    } finally {
      setLoadingMoreAccounts(false);
    }
  }, [accountNextCursor, loadingMoreAccounts]);

  useEffect(() => {
    if (
      (activeCategory === 'saved' || activeCategory === 'history' || activeCategory === 'subs') &&
      !customQuery
    ) {
      setLoading(false);
      setErrorMsg(null);
      return;
    }
    void fetchFeed(activeCategory, customQuery);
  }, [activeCategory, customQuery, fetchFeed]);

  const loadMoreFeedVideos = useCallback(async () => {
    if (!feedNextCursor || loadingMoreFeed) return;
    setLoadingMoreFeed(true);
    try {
      const res = await fetch(`/api/tiktok/feed?cursor=${encodeURIComponent(feedNextCursor)}`);
      if (!res.ok) {
        setFeedNextCursor(null);
        return;
      }
      const data = (await res.json()) as {
        videos?: TikTokVideoItem[];
        accounts?: TikTokAccountItem[];
        nextCursor?: string | null;
      };
      const incoming = Array.isArray(data.videos) ? data.videos : [];
      const incomingAccounts = Array.isArray(data.accounts) ? data.accounts : [];
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...incoming.filter((v) => !seen.has(v.id))];
      });
      if (incomingAccounts.length > 0) {
        setAccounts((prev) => {
          const seen = new Set(prev.map((a) => a.username.toLowerCase()));
          return [
            ...prev,
            ...incomingAccounts.filter((a) => !seen.has(a.username.toLowerCase())),
          ];
        });
      }
      setFeedNextCursor(data.nextCursor ?? null);
    } catch {
      // ignore transient error
    } finally {
      setLoadingMoreFeed(false);
    }
  }, [feedNextCursor, loadingMoreFeed]);

  // Auto-load more TikTok Shorts as the user scrolls down the main feed
  useEffect(() => {
    if (
      activeVideo ||
      activeUsername ||
      loading ||
      loadingMoreFeed ||
      !feedNextCursor ||
      customQuery?.startsWith('http') ||
      (activeCategory === 'saved' && !customQuery) ||
      (activeCategory === 'history' && !customQuery) ||
      (activeCategory === 'subs' && !customQuery)
    ) {
      return;
    }

    const sentinel = feedSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreFeedVideos();
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeVideo,
    activeUsername,
    loading,
    loadingMoreFeed,
    feedNextCursor,
    customQuery,
    activeCategory,
    videos.length,
    loadMoreFeedVideos,
  ]);

  // Fetch TikTok account details and videos when activeUsername changes
  useEffect(() => {
    if (!activeUsername) {
      accountRequestKeyRef.current = '';
      loadingMoreRef.current = false;
      setAccountDetails(null);
      setAccountError(null);
      setLoadingMoreAccount(false);
      setLoadingAllAccount(false);
      setAccountLoadMoreError(null);
      return;
    }

    let cancelled = false;
    const reqKey = activeUsername.toLowerCase();
    accountRequestKeyRef.current = reqKey;
    loadingMoreRef.current = false;
    setAccountLoading(true);
    setAccountError(null);
    setLoadingMoreAccount(false);
    setLoadingAllAccount(false);
    setAccountLoadMoreError(null);
    setAccountDetails((prev) =>
      prev && prev.username.toLowerCase() === reqKey ? prev : null
    );

    fetch(`/api/tiktok/user?username=${encodeURIComponent(activeUsername)}`)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP error');
        return res.json();
      })
      .then((data: TikTokAccountDetails) => {
        if (!cancelled && accountRequestKeyRef.current === reqKey) {
          setAccountDetails(data);
        }
      })
      .catch(() => {
        if (!cancelled && accountRequestKeyRef.current === reqKey) {
          setAccountError('TikTok hesabı şu an yüklenemedi.');
        }
      })
      .finally(() => {
        if (!cancelled && accountRequestKeyRef.current === reqKey) {
          setAccountLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeUsername]);

  const loadMoreAccountVideos = useCallback(async (): Promise<string | null> => {
    const current = accountDetailsRef.current;
    const cursor = current?.nextCursor;
    const reqKey = accountRequestKeyRef.current;
    if (!cursor || !reqKey || loadingMoreRef.current) return null;

    loadingMoreRef.current = true;
    setLoadingMoreAccount(true);
    setAccountLoadMoreError(null);

    try {
      const res = await fetch(`/api/tiktok/user?cursor=${encodeURIComponent(cursor)}`);
      if (accountRequestKeyRef.current !== reqKey) return null;

      if (res.status === 410) {
        setAccountDetails((prev) => (prev ? { ...prev, nextCursor: null } : prev));
        setAccountLoadMoreError('Hesap oturumu yenilenmeli, sayfayı yenileyebilirsin.');
        return null;
      }
      if (!res.ok) throw new Error('HTTP error');

      const data = (await res.json()) as {
        videos?: TikTokVideoItem[];
        nextCursor?: string | null;
      };
      if (accountRequestKeyRef.current !== reqKey) return null;

      const incoming = Array.isArray(data.videos) ? data.videos : [];
      const nextCursor = data.nextCursor ?? null;

      setAccountDetails((prev) => {
        if (!prev) return prev;
        const existing = new Set(prev.videos.map((v) => v.id));
        const unique = incoming.filter((v) => !existing.has(v.id));
        const updated: TikTokAccountDetails = {
          ...prev,
          videos: [...prev.videos, ...unique],
          nextCursor,
        };
        accountDetailsRef.current = updated;
        return updated;
      });

      return nextCursor;
    } catch {
      if (accountRequestKeyRef.current === reqKey) {
        setAccountLoadMoreError('Devam videoları yüklenemedi. Tekrar dene.');
      }
      return null;
    } finally {
      loadingMoreRef.current = false;
      if (accountRequestKeyRef.current === reqKey) {
        setLoadingMoreAccount(false);
      }
    }
  }, []);

  const loadAllAccountVideos = useCallback(async () => {
    const reqKey = accountRequestKeyRef.current;
    if (!reqKey || !accountDetailsRef.current?.nextCursor) return;

    setLoadingAllAccount(true);
    setAccountLoadMoreError(null);
    try {
      let step = 0;
      while (
        step < 250 &&
        accountRequestKeyRef.current === reqKey &&
        accountDetailsRef.current?.nextCursor
      ) {
        const next = await loadMoreAccountVideos();
        if (!next) break;
        step += 1;
      }
    } finally {
      if (accountRequestKeyRef.current === reqKey) {
        setLoadingAllAccount(false);
      }
    }
  }, [loadMoreAccountVideos]);

  // Auto-load next account video batch on scroll
  useEffect(() => {
    if (
      activeVideo ||
      !activeUsername ||
      accountLoading ||
      loadingMoreAccount ||
      loadingAllAccount ||
      accountLoadMoreError ||
      !accountDetails?.nextCursor
    ) {
      return;
    }

    const sentinel = accountSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreAccountVideos();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeVideo,
    activeUsername,
    accountLoading,
    loadingMoreAccount,
    loadingAllAccount,
    accountLoadMoreError,
    accountDetails?.nextCursor,
    accountDetails?.videos.length,
    loadMoreAccountVideos,
  ]);

  const recordHistory = useCallback((video: TikTokVideoItem) => {
    setWatchHistory((prev) => {
      const next = [video, ...prev.filter((v) => v.id !== video.id)].slice(0, 40);
      writeStoredList(TT_HISTORY_KEY, next);
      return next;
    });
  }, []);

  const handlePlay = useCallback(
    (video: TikTokVideoItem) => {
      onBeforePlay();
      setActiveVideo(video);
      recordHistory(video);
    },
    [onBeforePlay, recordHistory]
  );

  const handleSwipeVideoChange = useCallback(
    (video: TikTokVideoItem) => {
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

  const openAccount = useCallback((username?: string) => {
    const clean = username?.replace(/^@/, '').trim();
    if (!clean) return;
    setActiveVideo(null);
    setAccountSort('latest');
    setActiveUsername(clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const runSearch = useCallback(
    async (raw: string) => {
      const parsed = parseTikTokInput(raw);
      if (!parsed.value) {
        setCustomQuery(null);
        return;
      }

      if (parsed.kind === 'username') {
        openAccount(parsed.value);
        onToast(`@${parsed.value} hesabı açılıyor`);
        return;
      }

      if (parsed.kind === 'videoUrl') {
        onToast('TikTok videosu açılıyor');
        try {
          const res = await fetch(`/api/tiktok/resolve?url=${encodeURIComponent(parsed.value)}`);
          if (!res.ok) throw new Error('HTTP error');
          const data = (await res.json()) as { video?: TikTokVideoItem };
          if (data.video) {
            handlePlay(data.video);
            return;
          }
        } catch {
          onToast('TikTok videosu çözümlenemedi');
        }
        return;
      }

      setActiveVideo(null);
      setActiveUsername(null);
      setSearchFilter('all');
      setCustomQuery(parsed.value);
    },
    [handlePlay, onToast, openAccount]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchInput);
  };

  const handleSelectCategory = (catId: string) => {
    setActiveVideo(null);
    setActiveUsername(null);
    setCustomQuery(null);
    setSearchInput('');
    setSearchFilter('all');
    setActiveCategory(catId);
  };

  const isSaved = (id: string) => savedVideos.some((v) => v.id === id);
  const isFollowing = (username: string) =>
    followedAccounts.some((a) => a.username.toLowerCase() === username.toLowerCase());

  const toggleSave = (video: TikTokVideoItem) => {
    setSavedVideos((prev) => {
      const exists = prev.some((v) => v.id === video.id);
      const next = exists ? prev.filter((v) => v.id !== video.id) : [video, ...prev];
      writeStoredList(TT_SAVED_KEY, next);
      onToast(exists ? 'Kaydedilenlerden çıkarıldı' : 'TikTok listene kaydedildi');
      return next;
    });
  };

  const toggleFollow = (acc: TikTokAccountItem) => {
    setFollowedAccounts((prev) => {
      const exists = prev.some((a) => a.username.toLowerCase() === acc.username.toLowerCase());
      const next = exists
        ? prev.filter((a) => a.username.toLowerCase() !== acc.username.toLowerCase())
        : [acc, ...prev];
      writeStoredList(TT_SUBS_KEY, next);
      onToast(
        exists ? `@${acc.username} takipten çıkarıldı` : `@${acc.username} takip ediliyor`
      );
      return next;
    });
  };

  const handleShareVideo = async (video: TikTokVideoItem) => {
    const url = `https://www.tiktok.com/@${encodeURIComponent(video.author)}/video/${encodeURIComponent(
      video.id
    )}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        onToast('TikTok bağlantısı kopyalandı');
      }
    } catch {
      // ignore cancelled share
    }
  };

  const sortedAccountVideos = useMemo(() => {
    if (!accountDetails) return [];
    const list = [...accountDetails.videos];
    if (accountSort === 'popular') {
      list.sort((a, b) => (b.plays || 0) - (a.plays || 0));
    } else {
      list.sort((a, b) => (b.createTime || 0) - (a.createTime || 0));
    }
    return list;
  }, [accountDetails, accountSort]);

  const displayedVideos =
    activeCategory === 'saved' && !customQuery
      ? savedVideos
      : activeCategory === 'history' && !customQuery
      ? watchHistory
      : videos;

  const swipeQueue = useMemo(() => {
    const base = accountDetails && activeUsername ? sortedAccountVideos : displayedVideos;
    if (!activeVideo) return base;
    if (base.some((v) => v.id === activeVideo.id)) return base;
    return [activeVideo, ...base];
  }, [accountDetails, activeUsername, sortedAccountVideos, displayedVideos, activeVideo]);

  const swipeHasMore = Boolean(
    accountDetails && activeUsername
      ? accountDetails.nextCursor
      : feedNextCursor &&
          !customQuery?.startsWith('http') &&
          activeCategory !== 'saved' &&
          activeCategory !== 'history' &&
          activeCategory !== 'subs'
  );

  const handleSwipeLoadMore = useCallback(() => {
    if (accountDetails && activeUsername) {
      void loadMoreAccountVideos();
    } else {
      void loadMoreFeedVideos();
    }
  }, [accountDetails, activeUsername, loadMoreAccountVideos, loadMoreFeedVideos]);

  const isSearching = Boolean(customQuery);
  const showAccountsInFeed =
    isSearching &&
    accounts.length > 0 &&
    searchFilter !== 'videos';
  const showVideosInFeed = !isSearching || searchFilter !== 'accounts';
  const visibleAccounts =
    searchFilter === 'accounts' || showAllAccounts ? accounts : accounts.slice(0, 12);

  return (
    <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-4">
      {/* TikTok Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <button
          type="button"
          onClick={() => handleSelectCategory('discover')}
          className="flex items-center gap-2 shrink-0 cursor-pointer self-start sm:self-auto min-h-[44px]"
        >
          <span className="w-8 h-8 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 flex items-center justify-center shadow-sm">
            <TikTokIcon className="w-4 h-4" />
          </span>
          <span className="text-lg font-extrabold tracking-tight">
            TikTok<span className="text-[10px] font-semibold text-stone-400 align-top ml-0.5">TR</span>
          </span>
        </button>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="TikTok hesabı (@kullanıcı), konu ara veya video linki yapıştır…"
              aria-label="TikTok ara"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-full border border-stone-200/90 dark:border-white/[0.1] bg-white dark:bg-[#10131b] text-sm shadow-xs outline-none focus:border-rose-500 transition"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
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
            className="min-h-[44px] px-5 rounded-full bg-stone-900 dark:bg-white/[0.12] hover:bg-stone-800 dark:hover:bg-white/[0.2] text-white text-sm font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            Ara
          </button>
        </form>
      </div>

      {/* Category Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {TT_CATEGORIES.map((cat) => {
          const active = !activeVideo && !activeUsername && activeCategory === cat.id && !customQuery;
          const count =
            cat.id === 'saved'
              ? savedVideos.length
              : cat.id === 'history'
              ? watchHistory.length
              : cat.id === 'subs'
              ? followedAccounts.length
              : 0;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`shrink-0 min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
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

      {/* SWIPE MODE OVERLAY: Full-screen TikTok Vertical Swipe Player */}
      {activeVideo && (
        <TikTokSwipePlayer
          videos={swipeQueue}
          startVideoId={activeVideo.id}
          contextLabel={activeUsername ? `@${activeUsername}` : 'Akışa dön'}
          hasMore={swipeHasMore}
          loadingMore={activeUsername ? loadingMoreAccount : loadingMoreFeed}
          onLoadMore={handleSwipeLoadMore}
          onClose={() => setActiveVideo(null)}
          onSelectAccount={(username) => openAccount(username)}
          onVideoChange={handleSwipeVideoChange}
          isSaved={isSaved}
          isFollowing={isFollowing}
          onToggleSave={toggleSave}
          onToggleFollow={toggleFollow}
          onShare={handleShareVideo}
        />
      )}

      {activeUsername ? (
        /* TIKTOK ACCOUNT PAGE VIEW */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveUsername(null)}
              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] text-xs font-semibold inline-flex items-center gap-2 hover:bg-stone-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isSearching ? 'Sonuçlara dön' : 'Akışa dön'}</span>
            </button>
          </div>

          {accountLoading && !accountDetails ? (
            <div className="space-y-4 animate-pulse">
              <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-5 flex items-center gap-4">
                <div className="w-20 h-20 rounded-full bg-stone-200/75 dark:bg-white/[0.06] shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-5 w-48 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                  <div className="h-3.5 w-64 rounded bg-stone-200/60 dark:bg-white/[0.05]" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="aspect-[9/16] w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
                    <div className="h-3.5 w-4/5 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                  </div>
                ))}
              </div>
            </div>
          ) : accountError ? (
            <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-8 text-center space-y-3">
              <p className="font-semibold text-stone-800 dark:text-stone-200">{accountError}</p>
              <button
                type="button"
                onClick={() => {
                  const u = activeUsername;
                  setActiveUsername(null);
                  window.setTimeout(() => setActiveUsername(u), 10);
                }}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tekrar dene</span>
              </button>
            </div>
          ) : accountDetails ? (
            <>
              <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] overflow-hidden">
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <AccountAvatar
                      name={accountDetails.nickname || accountDetails.username}
                      src={accountDetails.avatar}
                      sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                          {accountDetails.nickname}
                        </h2>
                        {accountDetails.verified && (
                          <CheckCircle2 className="w-4 h-4 text-sky-500 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5 truncate tabular-nums">
                        {[
                          `@${accountDetails.username}`,
                          accountDetails.followers
                            ? `${formatCompactCount(accountDetails.followers)} takipçi`
                            : '',
                          accountDetails.likes
                            ? `${formatCompactCount(accountDetails.likes)} beğeni`
                            : '',
                          accountDetails.videoCount
                            ? `${accountDetails.videoCount.toLocaleString('tr-TR')} video`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {accountDetails.bio && (
                        <p className="text-xs text-stone-600 dark:text-stone-300 mt-1.5 line-clamp-2 max-w-2xl">
                          {accountDetails.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleFollow(accountDetails)}
                      className={`min-h-[42px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isFollowing(accountDetails.username)
                          ? 'bg-stone-200 dark:bg-white/15 text-stone-900 dark:text-white'
                          : 'bg-rose-600 text-white hover:bg-rose-500'
                      }`}
                    >
                      <Bell className="w-4 h-4" />
                      <span>
                        {isFollowing(accountDetails.username) ? 'Takip ediliyor' : 'Takip et'}
                      </span>
                    </button>

                    <a
                      href={`https://www.tiktok.com/@${encodeURIComponent(accountDetails.username)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-full bg-stone-100 dark:bg-white/[0.08] hover:bg-stone-200 dark:hover:bg-white/[0.15] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>TikTok</span>
                    </a>
                  </div>
                </div>

                {/* Account Video Header Bar: Count + Latest / Viral Sort */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 sm:px-5 pb-3 border-t border-stone-100 dark:border-white/[0.06] pt-3">
                  <div className="text-xs font-bold text-stone-600 dark:text-stone-300 tabular-nums">
                    Videolar ({accountDetails.videos.length}
                    {accountDetails.videoCount && accountDetails.videoCount > accountDetails.videos.length
                      ? ` / ${accountDetails.videoCount.toLocaleString('tr-TR')}`
                      : ''}
                    )
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0" role="group" aria-label="Video sıralaması">
                    {sortedAccountVideos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePlay(sortedAccountVideos[0])}
                        className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <GalleryVerticalEnd className="w-3.5 h-3.5" />
                        <span>Kaydırarak İzle</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAccountSort('latest')}
                      aria-pressed={accountSort === 'latest'}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        accountSort === 'latest'
                          ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 shadow-xs'
                          : 'bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/[0.12]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Yeni yüklenen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountSort('popular')}
                      aria-pressed={accountSort === 'popular'}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        accountSort === 'popular'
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

              {sortedAccountVideos.length === 0 ? (
                <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                  <h3 className="text-base font-bold">Bu hesapta herkese açık video bulunamadı</h3>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    Başka bir TikTok hesabı arayabilirsin.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5">
                    {sortedAccountVideos.map((video) => {
                      const saved = isSaved(video.id);
                      const dur = formatDuration(video.duration);
                      return (
                        <div key={video.id} className="group flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => handlePlay(video)}
                            className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/5 dark:ring-white/[0.08]"
                          >
                            <VideoCover item={video} />
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                            <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1 text-[11px] font-bold text-white tabular-nums">
                              <span className="inline-flex items-center gap-1 truncate">
                                <Play className="w-3 h-3 fill-current shrink-0" />
                                <span>{formatCompactCount(video.plays) || 'İzle'}</span>
                              </span>
                              {dur && <span className="font-mono-num opacity-90">{dur}</span>}
                            </div>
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

                  {/* Account Pagination Footer & Infinite Scroll Sentinel */}
                  <div className="pt-2 space-y-3">
                    <div ref={accountSentinelRef} className="h-1" aria-hidden="true" />

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] px-4 py-3">
                      <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 tabular-nums">
                        {accountDetails.nextCursor
                          ? `${accountDetails.videos.length} video listelendi`
                          : `Tüm videolar yüklendi (${accountDetails.videos.length})`}
                      </span>

                      {accountLoadMoreError ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                            {accountLoadMoreError}
                          </span>
                          <button
                            type="button"
                            onClick={() => void loadMoreAccountVideos()}
                            className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Tekrar dene</span>
                          </button>
                        </div>
                      ) : accountDetails.nextCursor ? (
                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                          <button
                            type="button"
                            disabled={loadingMoreAccount || loadingAllAccount}
                            onClick={() => void loadMoreAccountVideos()}
                            className="min-h-[44px] px-4 rounded-xl bg-stone-100 dark:bg-white/[0.08] hover:bg-stone-200 dark:hover:bg-white/[0.14] disabled:opacity-60 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                          >
                            {loadingMoreAccount && !loadingAllAccount ? (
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
                            disabled={loadingAllAccount}
                            onClick={() => void loadAllAccountVideos()}
                            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-70 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                          >
                            {loadingAllAccount ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Tüm videolar yükleniyor…</span>
                              </>
                            ) : (
                              <span>Tümünü yükle</span>
                            )}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </>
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
                {accounts.length > 0 && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-white/[0.06]">
                    {(
                      [
                        ['all', 'Tümü'],
                        ['accounts', `Hesaplar (${accounts.length})`],
                        ['videos', `Videolar (${videos.length})`],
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
                  Keşfete dön
                </button>
              )}
            </div>
          )}

          {activeCategory === 'history' && !customQuery && watchHistory.length > 0 && (
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-stone-400">
                <History className="w-3.5 h-3.5" />
                <span>Son izlenen {watchHistory.length} TikTok videosu</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWatchHistory([]);
                  writeStoredList(TT_HISTORY_KEY, []);
                  onToast('TikTok izleme geçmişi temizlendi');
                }}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Geçmişi temizle</span>
              </button>
            </div>
          )}

          {/* FOLLOWED ACCOUNTS TAB */}
          {activeCategory === 'subs' && !customQuery ? (
            followedAccounts.length === 0 ? (
              <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                <Users className="w-8 h-8 text-stone-400 mx-auto" />
                <h2 className="text-base font-bold">Henüz takip ettiğin TikTok hesabı yok</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                  Arama yaparak bulduğun hesapları veya izlediğin videolardaki içerik üreticilerini takip edebilirsin.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
                {followedAccounts.map((acc) => (
                  <div
                    key={acc.username}
                    className="flex items-center justify-between gap-3 rounded-2xl p-3.5 bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] hover:border-stone-300 dark:hover:border-white/20 transition"
                  >
                    <button
                      type="button"
                      onClick={() => openAccount(acc.username)}
                      className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <AccountAvatar name={acc.nickname || acc.username} src={acc.avatar} sizeClass="w-13 h-13" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold truncate">{acc.nickname}</span>
                          {acc.verified && <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate tabular-nums">
                          {[
                            `@${acc.username}`,
                            acc.followers ? `${formatCompactCount(acc.followers)} takipçi` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFollow(acc)}
                      className="min-h-[38px] px-3.5 rounded-full bg-stone-100 dark:bg-white/10 hover:bg-stone-200 dark:hover:bg-white/20 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Çıkar
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5 pt-1">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div key={idx} className="space-y-2 animate-pulse">
                  <div className="aspect-[9/16] w-full rounded-2xl bg-stone-200/75 dark:bg-white/[0.06]" />
                  <div className="h-3.5 w-4/5 rounded bg-stone-200/75 dark:bg-white/[0.06]" />
                  <div className="h-3 w-1/2 rounded bg-stone-200/60 dark:bg-white/[0.05]" />
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-8 text-center space-y-3">
              <p className="font-semibold text-stone-800 dark:text-stone-200">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchFeed(activeCategory, customQuery)}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tekrar dene</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* ALL DISCOVERED TIKTOK PROFILES (ONLY WHEN SEARCHING) */}
              {showAccountsInFeed && (
                <section aria-label="TikTok profilleri" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 tabular-nums">
                      Hesaplar ({accounts.length}
                      {accountNextCursor ? '+' : ''})
                    </h2>
                    <div className="flex items-center gap-3">
                      {accounts.length > 12 && searchFilter !== 'accounts' && (
                        <button
                          type="button"
                          onClick={() => setShowAllAccounts((prev) => !prev)}
                          className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          {showAllAccounts ? 'Daha az göster' : `Tümünü gör (${accounts.length})`}
                        </button>
                      )}
                      {accountNextCursor && (
                        <button
                          type="button"
                          disabled={loadingMoreAccounts}
                          onClick={() => void loadMoreSearchAccounts()}
                          className="min-h-[34px] px-3 rounded-lg bg-stone-900 dark:bg-white/[0.12] hover:bg-stone-800 dark:hover:bg-white/[0.2] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {loadingMoreAccounts ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Yükleniyor…</span>
                            </>
                          ) : (
                            <span>Daha fazla hesap</span>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
                    {visibleAccounts.map((acc) => {
                      const following = isFollowing(acc.username);
                      const meta = [
                        `@${acc.username}`,
                        acc.followers ? `${formatCompactCount(acc.followers)} takipçi` : '',
                        acc.videoCount ? `${acc.videoCount.toLocaleString('tr-TR')} video` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <div
                          key={acc.username}
                          className="flex items-center justify-between gap-3 rounded-2xl p-3.5 bg-white dark:bg-[#10131b] border border-stone-200/90 dark:border-white/[0.08] hover:border-stone-300 dark:hover:border-white/20 transition shadow-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openAccount(acc.username)}
                            className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <AccountAvatar
                              name={acc.nickname || acc.username}
                              src={acc.avatar}
                              sizeClass="w-13 h-13"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[14.5px] font-bold tracking-tight truncate">
                                  {acc.nickname}
                                </span>
                                {acc.verified && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                )}
                              </div>
                              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate tabular-nums">
                                {meta}
                              </p>
                              {acc.bio && (
                                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-1">
                                  {acc.bio}
                                </p>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleFollow(acc)}
                            className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 ${
                              following
                                ? 'bg-stone-200 dark:bg-white/15 text-stone-900 dark:text-white'
                                : 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                            }`}
                          >
                            {following ? 'Takiptesin' : 'Takip et'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* VIDEO GRID */}
              {showVideosInFeed &&
                (displayedVideos.length === 0 ? (
                  showAccountsInFeed && searchFilter === 'all' ? null : (
                    <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10131b] p-10 text-center space-y-2">
                      <Clock className="w-8 h-8 text-stone-400 mx-auto" />
                      <h2 className="text-base font-bold">
                        {activeCategory === 'saved' && !customQuery
                          ? 'Henüz kaydedilmiş TikTok videosu yok'
                          : activeCategory === 'history' && !customQuery
                          ? 'Henüz izleme geçmişin yok'
                          : 'Video bulunamadı'}
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                        {activeCategory === 'saved' && !customQuery
                          ? 'Beğendiğin TikTok videolarını yer imi simgesiyle kaydedebilirsin.'
                          : activeCategory === 'history' && !customQuery
                          ? 'İzlediğin TikTok videoları burada listelenir.'
                          : 'Farklı bir arama kelimesi dene veya yukarıdaki profillere dokun.'}
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 tabular-nums">
                        Videolar ({displayedVideos.length}
                        {feedNextCursor ? '+' : ''})
                      </span>
                      <button
                        type="button"
                        onClick={() => handlePlay(displayedVideos[0])}
                        className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
                      >
                        <GalleryVerticalEnd className="w-3.5 h-3.5" />
                        <span>Kaydırarak İzle</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3.5 sm:gap-4">
                      {displayedVideos.map((video) => {
                        const saved = isSaved(video.id);
                        const dur = formatDuration(video.duration);
                        return (
                          <div key={video.id} className="group flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => handlePlay(video)}
                              className="relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-stone-900 cursor-pointer text-left ring-1 ring-black/10 dark:ring-white/[0.1] shadow-sm group-hover:shadow-md transition"
                            >
                              <VideoCover item={video} />
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1 text-[11px] font-bold text-white tabular-nums drop-shadow">
                                <span className="inline-flex items-center gap-1 truncate">
                                  <Play className="w-3 h-3 fill-current shrink-0" />
                                  <span>{formatCompactCount(video.plays) || 'İzle'}</span>
                                </span>
                                {dur && <span className="font-mono-num opacity-90">{dur}</span>}
                              </div>
                            </button>

                            <div className="flex items-start gap-2 px-0.5">
                              <button
                                type="button"
                                onClick={() => openAccount(video.author)}
                                aria-label={`@${video.author} hesabına git`}
                                className="cursor-pointer shrink-0 mt-0.5"
                              >
                                <AccountAvatar
                                  name={video.authorNickname || video.author}
                                  src={video.authorAvatar}
                                  sizeClass="w-7 h-7"
                                />
                              </button>

                              <div className="flex-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => handlePlay(video)}
                                  className="w-full text-left cursor-pointer"
                                >
                                  <h3 className="text-[13px] font-bold tracking-tight leading-snug line-clamp-2 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                                    {video.title}
                                  </h3>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAccount(video.author)}
                                  className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate hover:text-stone-900 dark:hover:text-white cursor-pointer block max-w-full text-left"
                                >
                                  @{video.author}
                                </button>
                              </div>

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

                    {feedNextCursor && !customQuery?.startsWith('http') && (
                      <div className="space-y-3 pt-1">
                        <div ref={feedSentinelRef} className="h-1" aria-hidden="true" />
                        <div className="flex justify-center">
                          <button
                            type="button"
                            disabled={loadingMoreFeed}
                            onClick={() => void loadMoreFeedVideos()}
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
