export interface RadioStation {
  stationuuid: string;
  name: string;
  url_resolved: string;
  favicon: string;
  homepage: string;
  tags: string;
  bitrate: number;
  codec: string;
  state: string;
  clickcount: number;
  votes: number;
  _alts?: string[];
  _altFavicons?: string[];
  _key?: string;
  _letter?: string;
  _custom?: boolean;
  _song?: string;
}

export type TabId = 'all' | 'tv' | 'youtube' | 'tiktok' | 'favorites' | 'recent' | 'settings';
export type SortMode = 'az' | 'pop' | 'q';
export type ThemeMode = 'auto' | 'light' | 'dark';

export interface YouTubeVideoItem {
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  duration: string;
  isLive: boolean;
  isShort?: boolean;
  thumbnail: string;
  views?: string;
  publishedAt?: string;
  channelAvatar?: string;
}

export interface YouTubeChannelItem {
  id: string;
  title: string;
  handle?: string;
  subscribers?: string;
  description?: string;
  avatar: string;
  verified?: boolean;
  urlPath?: string;
}

export type YouTubeChannelSort = 'latest' | 'popular' | 'oldest';

export interface YouTubeChannelDetails {
  id: string;
  title: string;
  handle?: string;
  subscribers?: string;
  videoCount?: string;
  avatar: string;
  banner?: string;
  sort?: YouTubeChannelSort;
  videos: YouTubeVideoItem[];
  nextCursor?: string | null;
  availableTabs?: {
    videos: boolean;
    shorts: boolean;
    streams: boolean;
  };
}

export interface YouTubeWatchDetails {
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  channelAvatar?: string;
  subscribers?: string;
  views?: string;
  publishedAt?: string;
  description?: string;
  related: YouTubeVideoItem[];
}

export interface TikTokVideoItem {
  id: string;
  title: string;
  author: string;
  authorNickname: string;
  authorAvatar?: string;
  verified?: boolean;
  cover: string;
  playUrl: string;
  duration?: number;
  createTime?: number;
  plays?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  musicTitle?: string;
}

export interface TikTokAccountItem {
  id: string;
  username: string;
  nickname: string;
  avatar: string;
  verified?: boolean;
  followers?: number;
  likes?: number;
  videoCount?: number;
  bio?: string;
}

export interface TikTokAccountDetails extends TikTokAccountItem {
  videos: TikTokVideoItem[];
  nextCursor?: string | null;
}

export interface RawTvChannel {
  id: string;
  name: string;
  url: string;
  logo: string;
  group: string;
  quality: string;
  geoBlocked?: boolean;
  not247?: boolean;
  alts?: string[];
}

export interface TvChannel {
  id: string;
  name: string;
  url: string;
  logo: string;
  category: string;
  categoryLabel: string;
  quality: string;
  geoBlocked?: boolean;
  not247?: boolean;
  alts?: string[];
}

export interface AlarmConfig {
  time: string;
  uuid: string;
  fired: string;
}

export interface StationStat {
  n: string;
  s: number;
}

export interface ListeningStats {
  total: number;
  st: Record<string, StationStat>;
  days: Record<string, number>;
}

export interface CustomStationRecord {
  id: string;
  name: string;
  url: string;
  logo: string;
  city: string;
  tags: string;
}


export interface SongHistoryEntry {
  id: string;
  song: string;
  stationName: string;
  stationUuid: string;
  timestamp: number;
}
