import express from 'express';
import fs from 'fs';
import path from 'path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RADIO_HOSTS = ['de1', 'de2', 'nl1', 'at1', 'fi1'];

let stationsCache: { timestamp: number; data: unknown[] } | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000;

function isSafePublicUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^0\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const FALLBACK_TURKISH_STATIONS = [
  {
    stationuuid: 'fb-kral-fm',
    name: 'Kral FM',
    url_resolved: 'https://dogus.radyotvonline.com/kralfm/playlist.m3u8',
    favicon: 'https://cdn.radyotvonline.com/logos/kralfm.png',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'MP3',
    state: 'İstanbul',
    clickcount: 50000,
    votes: 1200
  },
  {
    stationuuid: 'fb-powerturk',
    name: 'Power Türk',
    url_resolved: 'https://powerswd.powergroup.com.tr/powerturk/playlist.m3u8',
    favicon: '',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'AAC',
    state: 'İstanbul',
    clickcount: 45000,
    votes: 1100
  },
  {
    stationuuid: 'fb-metro-fm',
    name: 'Metro FM',
    url_resolved: 'https://provisioning.streamtheworld.com/pls/METRO_FMAAC.pls',
    favicon: '',
    tags: 'pop,hit,dance',
    bitrate: 128,
    codec: 'AAC',
    state: 'İstanbul',
    clickcount: 40000,
    votes: 950
  },
  {
    stationuuid: 'fb-joy-turk',
    name: 'Joy Türk',
    url_resolved: 'https://provisioning.streamtheworld.com/pls/JOY_TURKAAC.pls',
    favicon: '',
    tags: 'slow,türkçe,pop',
    bitrate: 128,
    codec: 'AAC',
    state: 'İstanbul',
    clickcount: 38000,
    votes: 900
  },
  {
    stationuuid: 'fb-super-fm',
    name: 'Süper FM',
    url_resolved: 'https://provisioning.streamtheworld.com/pls/SUPER_FMAAC.pls',
    favicon: '',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'AAC',
    state: 'İstanbul',
    clickcount: 35000,
    votes: 850
  },
  {
    stationuuid: 'fb-best-fm',
    name: 'Best FM',
    url_resolved: 'https://bestfm.radyotvonline.com/bestfm/playlist.m3u8',
    favicon: '',
    tags: 'pop,türkçe,haber',
    bitrate: 128,
    codec: 'MP3',
    state: 'İstanbul',
    clickcount: 30000,
    votes: 750
  },
  {
    stationuuid: 'fb-alem-fm',
    name: 'Alem FM',
    url_resolved: 'https://turkmedya.radyotvonline.net/alemfm/playlist.m3u8',
    favicon: '',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'MP3',
    state: 'İstanbul',
    clickcount: 28000,
    votes: 700
  },
  {
    stationuuid: 'fb-show-radyo',
    name: 'Show Radyo',
    url_resolved: 'https://CukurovaMedya.radyotvonline.net/showradyo/playlist.m3u8',
    favicon: '',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'MP3',
    state: 'İstanbul',
    clickcount: 26000,
    votes: 650
  },
  {
    stationuuid: 'fb-kral-pop',
    name: 'Kral Pop',
    url_resolved: 'https://dogus.radyotvonline.com/kralpop/playlist.m3u8',
    favicon: '',
    tags: 'pop,türkçe',
    bitrate: 128,
    codec: 'MP3',
    state: 'İstanbul',
    clickcount: 25000,
    votes: 600
  },
  {
    stationuuid: 'fb-trt-radyo-1',
    name: 'TRT Radyo 1',
    url_resolved: 'https://radyo.trt.com.tr/master.m3u8',
    favicon: '',
    tags: 'haber,kültür,türkçe',
    bitrate: 128,
    codec: 'AAC',
    state: 'Ankara',
    clickcount: 24000,
    votes: 550
  }
];

async function fetchTurkishStations(): Promise<unknown[]> {
  if (stationsCache && Date.now() - stationsCache.timestamp < CACHE_TTL_MS) {
    return stationsCache.data;
  }

  for (const host of RADIO_HOSTS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const apiUrl = `https://${host}.api.radio-browser.info/json/stations/bycountrycodeexact/TR?hidebroken=true&order=clickcount&reverse=true&limit=1500`;
      const response = await fetch(apiUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TurkiyeRadyolariPWA/1.0',
          Accept: 'application/json',
        },
      });
      clearTimeout(timeout);
      if (!response.ok) continue;
      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) {
        const slim = data
          .filter(
            (s: Record<string, unknown>) =>
              !isBlockedBroadcast(
                String(s.name || ''),
                String(s.stationuuid || ''),
                String(s.url_resolved || '')
              )
          )
          .map((s: Record<string, unknown>) => ({
            stationuuid: s.stationuuid,
            name: s.name,
            url_resolved: s.url_resolved,
            favicon: s.favicon,
            homepage: s.homepage,
            tags: s.tags,
            bitrate: s.bitrate,
            codec: s.codec,
            state: s.state,
            clickcount: s.clickcount,
            votes: s.votes,
          }));
        stationsCache = { timestamp: Date.now(), data: slim };
        return slim;
      }
    } catch {
      clearTimeout(timeout);
    }
  }

  if (stationsCache) {
    return stationsCache.data;
  }
  stationsCache = { timestamp: Date.now(), data: FALLBACK_TURKISH_STATIONS };
  return FALLBACK_TURKISH_STATIONS;
}

interface RawTvChannel {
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

let tvCache: { timestamp: number; data: RawTvChannel[] } | null = null;
const TV_CACHE_TTL_MS = 15 * 60 * 1000;

function parseExtinfAttr(line: string, attr: string): string {
  const re = new RegExp(`${attr}="([^"]*)"`, 'i');
  const m = re.exec(line);
  return m ? m[1].trim() : '';
}

function isBlockedBroadcast(name: string, id = '', url = ''): boolean {
  const meta = `${name} ${id}`.toLocaleLowerCase('tr-TR');
  const rawUrl = String(url || '').toLowerCase();

  // Horse racing broadcasts
  if (/\btjk\b|tjktv|\btay\s*tv\b|\bat\s*yar[ıi][şs]|hipodrom|horse\s*racing|tjk\.org/i.test(`${meta} ${rawUrl}`)) {
    return true;
  }

  // Paid sports / match channels & paid subscription TV channels
  if (
    /\bbein\b|beinsports|\btivibu\b|\bs\s*sport\b|ssport|\bsmart\s*spor\b|\bd[\s-]*smart\b|\bexxen\b|\btabii\s*spor\b|\blig\s*tv\b|\btod\b|\beurosport\b|\bnba\s*tv\b|\bufc\b|moviesmart|dizismart|sinema\s*tv|sinematv|\bfx\b|bbc\s*(earth|first)|\bbaby\s*tv\b|babytv|disney\s*jr|national\s*geographic|nat\s*geo|viasat|da\s*vinci/i.test(
      meta
    )
  ) {
    return true;
  }

  // Pirated / unofficial restream hosts (filbox leaks, vavoo, androstream, personal workers/proxies, panel restreams)
  if (
    /raw\.githubusercontent\.com|gist\.github|filbox|vavoo|alwaysdata\.net|andro\.|androstream|mangeinde4|omxx\.net|ayakkabiparti|workers\.dev|parsa-tv|selcuk|taraftarium|inattv|trgoals|canlimac|justintv|macizle|:\d{4,5}\/play\/a[0-9a-z]+/i.test(
      rawUrl
    )
  ) {
    return true;
  }

  return false;
}

const VERIFIED_TR_CHANNELS: Record<string, { url: string; alts?: string[] }> = {
  'trt haber': {
    url: 'https://tv-trthaber.live.trt.com.tr/master.m3u8',
    alts: ['https://trtcanli.trt.com.tr/master/trthaber/trthaber_720p.m3u8']
  },
  'trt 1': {
    url: 'https://tv-trt1.live.trt.com.tr/master.m3u8',
    alts: ['https://trtcanli.trt.com.tr/master/trt1/trt1_720p.m3u8']
  },
  'trt spor': {
    url: 'https://tv-trtspor.live.trt.com.tr/master.m3u8'
  },
  'trt belgesel': {
    url: 'https://tv-trtbelgesel.live.trt.com.tr/master.m3u8'
  },
  'trt çocuk': {
    url: 'https://tv-trtcocuk.live.trt.com.tr/master.m3u8'
  },
  'trt cocuk': {
    url: 'https://tv-trtcocuk.live.trt.com.tr/master.m3u8'
  },
  'show tv': {
    url: 'https://ciner-live.daioncdn.net/showtv/showtv.m3u8'
  },
  'habertürk tv': {
    url: 'https://ciner-live.daioncdn.net/haberturktv/haberturktv.m3u8'
  },
  'haberturk tv': {
    url: 'https://ciner-live.daioncdn.net/haberturktv/haberturktv.m3u8'
  },
  'kanal d': {
    url: 'https://demiroren-live.daioncdn.net/kanald/kanald.m3u8'
  },
  'cnn türk': {
    url: 'https://demiroren-live.daioncdn.net/cnnturk/cnnturk.m3u8'
  },
  'cnn turk': {
    url: 'https://demiroren-live.daioncdn.net/cnnturk/cnnturk.m3u8'
  },
  'star tv': {
    url: 'https://dogus-live.daioncdn.net/startv/startv.m3u8'
  },
  'ntv': {
    url: 'https://dogus-live.daioncdn.net/ntv/ntv.m3u8'
  },
  'tv8': {
    url: 'https://tv8-live.daioncdn.net/tv8/tv8.m3u8'
  },
  'tv8.5': {
    url: 'https://tv8-live.daioncdn.net/tv8bucuk/tv8bucuk.m3u8'
  },
  'atv': {
    url: 'https://atv-live.tmgrup.com.tr/atv/atv_720p.m3u8'
  },
  'a haber': {
    url: 'https://tds.tmgrup.com.tr/live/playlist.m3u8'
  },
  'a spor': {
    url: 'https://aspor-live.tmgrup.com.tr/aspor/aspor_720p.m3u8'
  },
  'a spor sd': {
    url: 'https://aspor-live.tmgrup.com.tr/aspor/aspor_720p.m3u8'
  },
  'tgrt haber': {
    url: 'https://iha.iha.com.tr/tgrthaber/tgrthaber_720p.m3u8'
  },
  'beyaz tv': {
    url: 'https://beyaztv-live.daioncdn.net/beyaztv/beyaztv.m3u8'
  },
  'halk tv': {
    url: 'https://halktv.daioncdn.net/halktv/halktv.m3u8'
  },
  'halk tv sd': {
    url: 'https://halktv.daioncdn.net/halktv/halktv.m3u8'
  },
  'tele1': {
    url: 'https://tele1.daioncdn.net/tele1/tele1.m3u8'
  },
  'tele 1': {
    url: 'https://tele1.daioncdn.net/tele1/tele1.m3u8'
  },
  'sözcü tv': {
    url: 'https://sozcutv.daioncdn.net/sozcutv/sozcutv.m3u8'
  },
  'sozcu tv': {
    url: 'https://sozcutv.daioncdn.net/sozcutv/sozcutv.m3u8'
  },
  'krt': {
    url: 'https://krt.daioncdn.net/krt/krt.m3u8'
  }
};

function parseTurkishM3u(m3uText: string): RawTvChannel[] {
  const lines = m3uText.split(/\r?\n/);
  const rawList: RawTvChannel[] = [];
  let pendingInfo = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      pendingInfo = line;
      continue;
    }
    if (line.startsWith('#')) {
      continue;
    }
    if (pendingInfo && /^https?:\/\//i.test(line)) {
      const safeStream = isSafePublicUrl(line);
      if (safeStream) {
        const commaIdx = pendingInfo.lastIndexOf(',');
        const rawTitle = commaIdx >= 0 ? pendingInfo.slice(commaIdx + 1).trim() : '';
        const qualityMatch = /\((\d{3,4}p)\)/i.exec(rawTitle);
        const quality = qualityMatch ? qualityMatch[1] : '';
        const geoBlocked = /\[Geo-blocked\]/i.test(rawTitle);
        const not247 = /\[Not 24\/7\]/i.test(rawTitle);
        const cleanName = rawTitle
          .replace(/\((\d{3,4}p|Turkiye|Türkiye)\)/gi, '')
          .replace(/\[(Geo-blocked|Not 24\/7)\]/gi, '')
          .replace(/\s+/g, ' ')
          .trim();

        const tvgId = parseExtinfAttr(pendingInfo, 'tvg-id');
        const tvgLogo = parseExtinfAttr(pendingInfo, 'tvg-logo');
        const groupTitle = parseExtinfAttr(pendingInfo, 'group-title') || 'General';
        const safeLogo = tvgLogo && isSafePublicUrl(tvgLogo)
          ? (tvgLogo.startsWith('http://') ? `/api/logo?url=${encodeURIComponent(tvgLogo)}` : tvgLogo)
          : '';

        if (cleanName) {
          const lowerKey = cleanName.toLocaleLowerCase('tr-TR');
          const verified = VERIFIED_TR_CHANNELS[lowerKey];
          const primaryUrl = verified ? verified.url : safeStream.toString();
          if (isBlockedBroadcast(cleanName, tvgId, primaryUrl)) {
            pendingInfo = '';
            continue;
          }
          const candidateAlts = verified?.alts ? [...verified.alts, safeStream.toString()] : [safeStream.toString()];
          const altsList = candidateAlts.filter((u) => !isBlockedBroadcast(cleanName, tvgId, u));

          rawList.push({
            id: tvgId || `tv-${rawList.length + 1}`,
            name: cleanName,
            url: primaryUrl,
            logo: safeLogo,
            group: groupTitle,
            quality,
            geoBlocked,
            not247,
            alts: altsList.length > 0 ? altsList : [primaryUrl],
          });
        }
      }
      pendingInfo = '';
    } else {
      pendingInfo = '';
    }
  }

  return rawList.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

async function fetchTurkishTvChannels(): Promise<RawTvChannel[]> {
  if (tvCache && Date.now() - tvCache.timestamp < TV_CACHE_TTL_MS) {
    return tvCache.data;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('https://iptv-org.github.io/iptv/countries/tr.m3u', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TurkiyeRadyolariPWA/1.0',
        Accept: 'text/plain,*/*',
      },
    });
    clearTimeout(timeout);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const parsed = parseTurkishM3u(text);
    if (parsed.length > 0) {
      tvCache = { timestamp: Date.now(), data: parsed };
      return parsed;
    }
    throw new Error('Empty TV list');
  } catch (err) {
    clearTimeout(timeout);
    if (tvCache) return tvCache.data;
    throw err;
  }
}

async function readIcyTitle(streamUrl: URL): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(streamUrl.toString(), {
      signal: controller.signal,
      headers: {
        'Icy-MetaData': '1',
        'User-Agent': 'TurkiyeRadyolariPWA/1.0',
      },
    });
    const metaint = Number(response.headers.get('icy-metaint'));
    if (!metaint || !Number.isFinite(metaint) || metaint > 262144 || !response.body) {
      controller.abort();
      return null;
    }

    const reader = response.body.getReader();
    let buffer = new Uint8Array(0);
    const appendChunk = (chunk: Uint8Array) => {
      const next = new Uint8Array(buffer.length + chunk.length);
      next.set(buffer);
      next.set(chunk, buffer.length);
      buffer = next;
    };

    while (buffer.length < metaint + 1) {
      const { value, done } = await reader.read();
      if (done || !value) {
        controller.abort();
        return null;
      }
      appendChunk(value);
    }

    const metaLength = buffer[metaint] * 16;
    if (metaLength === 0) {
      controller.abort();
      return null;
    }

    while (buffer.length < metaint + 1 + metaLength) {
      const { value, done } = await reader.read();
      if (done || !value) {
        controller.abort();
        return null;
      }
      appendChunk(value);
    }

    const metaSlice = buffer.slice(metaint + 1, metaint + 1 + metaLength);
    const metaText = new TextDecoder('utf-8').decode(metaSlice).replace(/\0+$/, '');
    const match = /StreamTitle='([^']*)'/.exec(metaText);
    controller.abort();
    const title = match ? match[1].trim() : '';
    return title && title !== '-' ? title : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/stations', async (_req, res) => {
    try {
      const stations = await fetchTurkishStations();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ stations });
    } catch {
      res.status(502).json({ error: 'İstasyon listesi alınamadı' });
    }
  });

  app.get('/api/tv', async (_req, res) => {
    try {
      const channels = await fetchTurkishTvChannels();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ channels });
    } catch {
      res.status(502).json({ error: 'TV kanalları alınamadı' });
    }
  });

  app.get('/api/tv/live-fallback', async (req, res) => {
    const name = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    if (!name) {
      res.json({ videoId: null });
      return;
    }
    const searchQ = `${name} canlı yayın`;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQ)}&hl=tr&gl=TR&sp=EgJAAQ%3D%3D`;
      const response = await fetch(searchUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
      });
      clearTimeout(timeout);
      if (!response.ok) {
        res.json({ videoId: null });
        return;
      }
      const html = await response.text();
      const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
      if (!match) {
        res.json({ videoId: null });
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = JSON.parse(match[1]) as any;
      const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
      for (const sec of sections) {
        const contents = sec?.itemSectionRenderer?.contents || [];
        for (const c of contents) {
          const v = c?.videoRenderer;
          if (v?.videoId) {
            const vTitle = (v.title?.runs || []).map((r: { text?: string }) => r.text || '').join('').trim();
            res.json({ videoId: v.videoId, title: vTitle });
            return;
          }
        }
      }
      res.json({ videoId: null });
    } catch {
      res.json({ videoId: null });
    }
  });

  const ytSearchCache = new Map<
    string,
    {
      timestamp: number;
      items: unknown[];
      channels: unknown[];
      nextCursor: string | null;
      channelNextCursor: string | null;
    }
  >();
  const ytSearchCursorCache = new Map<
    string,
    { timestamp: number; query: string; pageIndex: number; seenIds: string[]; shortsOnly?: boolean }
  >();
  const ytChannelSearchCursorCache = new Map<
    string,
    {
      timestamp: number;
      apiKey: string;
      clientVersion: string;
      continuation: string;
      seenIds: string[];
    }
  >();
  let ytSearchCursorSeq = 0;
  const ytSuggestCache = new Map<string, { timestamp: number; suggestions: string[] }>();
  const ytWatchCache = new Map<string, { timestamp: number; details: unknown }>();
  const ytChannelCache = new Map<string, { timestamp: number; details: unknown }>();
  const YT_CACHE_TTL_MS = 5 * 60 * 1000;

  function createYtSearchCursor(entry: {
    query: string;
    pageIndex: number;
    seenIds: string[];
    shortsOnly?: boolean;
  }): string {
    if (ytSearchCursorCache.size > 200) {
      const oldest = ytSearchCursorCache.keys().next().value;
      if (oldest) ytSearchCursorCache.delete(oldest);
    }
    ytSearchCursorSeq += 1;
    const key = `ytsc_${ytSearchCursorSeq}_${Date.now().toString(36)}`;
    ytSearchCursorCache.set(key, { ...entry, timestamp: Date.now() });
    return key;
  }

  function createYtChannelSearchCursor(entry: {
    apiKey: string;
    clientVersion: string;
    continuation: string;
    seenIds: string[];
  }): string {
    if (ytChannelSearchCursorCache.size > 200) {
      const oldest = ytChannelSearchCursorCache.keys().next().value;
      if (oldest) ytChannelSearchCursorCache.delete(oldest);
    }
    ytSearchCursorSeq += 1;
    const key = `ytch_${ytSearchCursorSeq}_${Date.now().toString(36)}`;
    ytChannelSearchCursorCache.set(key, { ...entry, timestamp: Date.now() });
    return key;
  }

  app.get('/api/youtube/suggest', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.json({ suggestions: [] });
      return;
    }
    const query = rawQ.slice(0, 80);
    const cacheKey = query.toLocaleLowerCase('tr-TR');
    const cached = ytSuggestCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < YT_CACHE_TTL_MS * 2) {
      res.json({ suggestions: cached.suggestions });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=tr&q=${encodeURIComponent(query)}`;
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!response.ok) {
        res.json({ suggestions: [] });
        return;
      }
      const data = (await response.json()) as [string, string[]];
      const suggestions = Array.isArray(data?.[1]) ? data[1].slice(0, 8) : [];
      if (ytSuggestCache.size > 150) {
        const firstKey = ytSuggestCache.keys().next().value;
        if (firstKey) ytSuggestCache.delete(firstKey);
      }
      ytSuggestCache.set(cacheKey, { timestamp: Date.now(), suggestions });
      res.json({ suggestions });
    } catch {
      clearTimeout(timeout);
      res.json({ suggestions: [] });
    }
  });

  type YtSearchVideoItem = {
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
  };

  type YtSearchChannelItem = {
    id: string;
    title: string;
    handle?: string;
    subscribers?: string;
    description?: string;
    avatar: string;
    verified?: boolean;
    urlPath?: string;
  };

  function parseYouTubeSearchSections(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sections: any[],
    items: YtSearchVideoItem[],
    channels: YtSearchChannelItem[],
    seenVideos: Set<string>,
    seenChannels: Set<string>
  ): string | null {
    let nextContinuation: string | null = null;

    for (const sec of sections) {
      const token =
        sec?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || null;
      if (token && typeof token === 'string') {
        nextContinuation = token;
      }

      const contents = sec?.itemSectionRenderer?.contents || [];
      for (const c of contents) {
        const innerToken =
          c?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || null;
        if (innerToken && typeof innerToken === 'string') {
          nextContinuation = innerToken;
          continue;
        }

        const oc = c?.officialCardViewModel;
        if (oc?.header?.pageHeaderViewModel && channels.length < 150) {
          const ph = oc.header.pageHeaderViewModel;
          const ocId = ph.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint?.browseId || '';
          const ocTitle = ph.title?.dynamicTextViewModel?.text?.content?.trim() || '';
          if (ocId && ocTitle && !seenChannels.has(ocId)) {
            seenChannels.add(ocId);
            const avSources =
              ph.image?.contentPreviewImageViewModel?.image?.sources ||
              ph.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources ||
              [];
            const rawAv = avSources[avSources.length - 1]?.url || '';
            const avatar = rawAv.startsWith('//') ? `https:${rawAv}` : rawAv;
            const rows = ph.metadata?.contentMetadataViewModel?.metadataRows || [];
            let handle = '';
            let subscribers = '';
            for (const row of rows) {
              for (const part of row?.metadataParts || []) {
                const t = part?.text?.content?.trim() || '';
                if (!t) continue;
                if (t.startsWith('@')) handle = t;
                else if (/abone|subscriber/i.test(t)) subscribers = t;
              }
            }
            channels.push({
              id: ocId,
              title: ocTitle,
              handle,
              subscribers,
              description: '',
              avatar,
              verified: true,
              urlPath: handle ? `/${handle}` : `/channel/${ocId}`,
            });
          }
        }

        const ch = c?.channelRenderer || c?.gridChannelRenderer;
        if (ch?.channelId && !seenChannels.has(ch.channelId) && channels.length < 150) {
          seenChannels.add(ch.channelId);
          const chTitle = ch.title?.simpleText?.trim() || ch.title?.runs?.[0]?.text?.trim() || '';
          const chThumbs = ch.thumbnail?.thumbnails || [];
          const rawAvatar = chThumbs[chThumbs.length - 1]?.url || '';
          const avatar = rawAvatar.startsWith('//') ? `https:${rawAvatar}` : rawAvatar;
          const subRaw = ch.subscriberCountText?.simpleText?.trim() || '';
          const vidRaw = ch.videoCountText?.simpleText?.trim() || '';
          const urlPath = ch.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '';
          const handleFromPath = urlPath.startsWith('/@') ? urlPath.slice(1) : '';
          const handle = subRaw.startsWith('@') ? subRaw : handleFromPath;
          const subscribers = subRaw.startsWith('@') ? vidRaw : subRaw || vidRaw;
          const description = (ch.descriptionSnippet?.runs || [])
            .map((r: { text?: string }) => r.text || '')
            .join('')
            .trim();
          const verified = Array.isArray(ch.ownerBadges) && ch.ownerBadges.length > 0;
          if (chTitle) {
            channels.push({
              id: ch.channelId,
              title: chTitle,
              handle,
              subscribers,
              description,
              avatar,
              verified,
              urlPath,
            });
          }
        }

        const lv = c?.lockupViewModel;
        if (lv && /^[a-zA-Z0-9_-]{11}$/.test(lv.contentId || '') && !seenVideos.has(lv.contentId) && items.length < 60) {
          seenVideos.add(lv.contentId);
          const lTitle = lv.metadata?.lockupMetadataViewModel?.title?.content?.trim() || '';
          const rows = lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
          const lChannel = rows[0]?.metadataParts?.[0]?.text?.content?.trim() || 'YouTube';
          const lViews = rows[1]?.metadataParts?.[0]?.text?.content?.trim() || '';
          const lPub = rows[1]?.metadataParts?.[1]?.text?.content?.trim() || '';
          const lThumbSources = lv.contentImage?.thumbnailViewModel?.image?.sources || [];
          const lThumb = lThumbSources[lThumbSources.length - 1]?.url || `https://i.ytimg.com/vi/${lv.contentId}/hqdefault.jpg`;
          const badge =
            lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]
              ?.thumbnailBadgeViewModel;
          const badgeText = badge?.text?.trim() || '';
          const isLive = badge?.badgeStyle === 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE' || /canlı|live/i.test(badgeText);
          if (lTitle) {
            items.push({
              id: lv.contentId,
              title: lTitle,
              channel: lChannel,
              duration: isLive ? 'CANLI' : badgeText,
              isLive,
              thumbnail: lThumb.startsWith('//') ? `https:${lThumb}` : lThumb,
              views: lViews,
              publishedAt: lPub,
            });
          }
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const pushSearchShort = (sl: any) => {
          if (!sl || items.length >= 60) return;
          const sId =
            sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
            (typeof sl.entityId === 'string' ? sl.entityId.replace(/^shorts-shelf-item-/, '') : '');
          if (!sId || !/^[a-zA-Z0-9_-]{11}$/.test(sId) || seenVideos.has(sId)) return;
          seenVideos.add(sId);
          const sTitle =
            sl.overlayMetadata?.primaryText?.content?.trim() ||
            sl.accessibilityText?.split(',')?.[0]?.trim() ||
            'YouTube Shorts';
          const sMeta =
            sl.overlayMetadata?.secondRow?.metadataParts?.[0]?.text?.content?.trim() || '';
          const sThumbs =
            sl.thumbnailViewModel?.thumbnailViewModel?.image?.sources ||
            sl.onTap?.innertubeCommand?.reelWatchEndpoint?.thumbnail?.thumbnails ||
            [];
          const sThumb = sThumbs[0]?.url || `https://i.ytimg.com/vi/${sId}/frame0.jpg`;
          items.push({
            id: sId,
            title: sTitle,
            channel: 'YouTube Shorts',
            duration: 'SHORTS',
            isLive: false,
            isShort: true,
            thumbnail: sThumb.startsWith('//') ? `https:${sThumb}` : sThumb,
            views: sMeta,
            publishedAt: '',
          });
        };

        if (Array.isArray(c?.gridShelfViewModel?.contents)) {
          for (const sub of c.gridShelfViewModel.contents) {
            if (sub?.shortsLockupViewModel) pushSearchShort(sub.shortsLockupViewModel);
          }
        }
        if (Array.isArray(c?.reelShelfRenderer?.items)) {
          for (const sub of c.reelShelfRenderer.items) {
            if (sub?.shortsLockupViewModel) pushSearchShort(sub.shortsLockupViewModel);
          }
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const pushSearchVideoRenderer = (v: any) => {
          if (!v?.videoId || seenVideos.has(v.videoId)) return;
          seenVideos.add(v.videoId);
          const title = (v.title?.runs || []).map((r: { text?: string }) => r.text || '').join('').trim() || v.title?.simpleText?.trim() || '';
          const channel = v.ownerText?.runs?.[0]?.text?.trim() || v.longBylineText?.runs?.[0]?.text?.trim() || 'YouTube';
          const channelId =
            v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
            v.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
            '';
          const lengthText = v.lengthText?.simpleText?.trim() || '';
          const navUrl = v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url || '';
          const isShort = Boolean(v.navigationEndpoint?.reelWatchEndpoint) || navUrl.startsWith('/shorts/');
          const hasLiveBadge = (v.badges || []).some(
            (b: { metadataBadgeRenderer?: { style?: string; label?: string } }) =>
              b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
              /canlı|live/i.test(b?.metadataBadgeRenderer?.label || '')
          );
          const isLive = !isShort && !v.upcomingEventData && (hasLiveBadge || !lengthText);
          const thumbs = v.thumbnail?.thumbnails || [];
          const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
          const rawAvatar =
            v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ||
            '';
          const avatar = rawAvatar.startsWith('//') ? `https:${rawAvatar}` : rawAvatar;
          const views = v.shortViewCountText?.simpleText?.trim() || '';
          const publishedAt = v.publishedTimeText?.simpleText?.trim() || '';

          if (channelId && channel && !seenChannels.has(channelId) && channels.length < 150) {
            seenChannels.add(channelId);
            channels.push({
              id: channelId,
              title: channel,
              avatar,
              urlPath: `/channel/${channelId}`,
            });
          }

          if (title && items.length < 60) {
            items.push({
              id: v.videoId,
              title,
              channel,
              channelId,
              duration: isShort ? 'SHORTS' : isLive ? 'CANLI' : lengthText,
              isLive,
              isShort,
              thumbnail: bestThumb.startsWith('//') ? `https:${bestThumb}` : bestThumb,
              views,
              publishedAt,
              channelAvatar: avatar,
            });
          }
        };

        if (Array.isArray(c?.shelfRenderer?.content?.verticalListRenderer?.items)) {
          for (const sub of c.shelfRenderer.content.verticalListRenderer.items) {
            if (sub?.videoRenderer) pushSearchVideoRenderer(sub.videoRenderer);
          }
        }
        if (Array.isArray(c?.shelfRenderer?.content?.horizontalListRenderer?.items)) {
          for (const sub of c.shelfRenderer.content.horizontalListRenderer.items) {
            if (sub?.videoRenderer) pushSearchVideoRenderer(sub.videoRenderer);
          }
        }

        if (c?.videoRenderer) {
          pushSearchVideoRenderer(c.videoRenderer);
        }
      }
    }
    return nextContinuation;
  }

  const YT_SEARCH_PAGE_FILTERS = [
    'CAM%3D', // En çok izlenen
    'CAI%3D', // Yeni yüklenen
    'EgIYAQ%3D%3D', // Kısa videolar / Shorts
    'EgJAAQ%3D%3D', // Canlı yayınlar
  ] as const;

  const YT_COOKIE_HEADER = 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg';
  const YT_DEFAULT_CLIENT_VERSION = '2.20261214.11.00';

  let ytConfigCache: { timestamp: number; apiKey: string; clientVersion: string } | null = null;

  async function getYouTubeInnertubeConfig(): Promise<{ apiKey: string; clientVersion: string }> {
    if (ytConfigCache && Date.now() - ytConfigCache.timestamp < 60 * 60 * 1000) {
      return { apiKey: ytConfigCache.apiKey, clientVersion: ytConfigCache.clientVersion };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://www.youtube.com/results?search_query=trt&hl=tr&gl=TR', {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
          Cookie: YT_COOKIE_HEADER,
        },
      });
      clearTimeout(timeout);
      if (response.ok) {
        const html = await response.text();
        const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
        const clientVersion =
          html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || YT_DEFAULT_CLIENT_VERSION;
        if (apiKey) {
          ytConfigCache = { timestamp: Date.now(), apiKey, clientVersion };
          return { apiKey, clientVersion };
        }
      }
    } catch {
      clearTimeout(timeout);
    }
    return {
      apiKey: ytConfigCache?.apiKey || '',
      clientVersion: ytConfigCache?.clientVersion || YT_DEFAULT_CLIENT_VERSION,
    };
  }

  async function fetchYouTubeSearchPage(
    query: string,
    sp: string | undefined,
    seenVideos: Set<string>,
    seenChannels: Set<string>
  ): Promise<{
    items: YtSearchVideoItem[];
    channels: YtSearchChannelItem[];
    nextContinuation: string | null;
    apiKey: string;
    clientVersion: string;
  } | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    try {
      const spQuery = sp ? `&sp=${sp}` : '';
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${spQuery}&hl=tr&gl=TR`;
      const response = await fetch(searchUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
          Cookie: YT_COOKIE_HEADER,
        },
      });
      clearTimeout(timeout);
      if (!response.ok) return null;

      const html = await response.text();
      const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
      if (!match) return null;

      const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
      const clientVersion =
        html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || YT_DEFAULT_CLIENT_VERSION;
      if (apiKey) {
        ytConfigCache = { timestamp: Date.now(), apiKey, clientVersion };
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = JSON.parse(match[1]) as any;
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents || [];
      const items: YtSearchVideoItem[] = [];
      const channels: YtSearchChannelItem[] = [];
      const nextContinuation = parseYouTubeSearchSections(
        sections,
        items,
        channels,
        seenVideos,
        seenChannels
      );
      return { items, channels, nextContinuation, apiKey, clientVersion };
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  async function fetchYouTubeSearchContinuation(
    apiKey: string,
    clientVersion: string,
    continuation: string,
    seenVideos: Set<string>,
    seenChannels: Set<string>
  ): Promise<{
    items: YtSearchVideoItem[];
    channels: YtSearchChannelItem[];
    nextContinuation: string | null;
  } | null> {
    if (!apiKey || !continuation) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(
        `https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
            Cookie: YT_COOKIE_HEADER,
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB',
                clientVersion: clientVersion || YT_DEFAULT_CLIENT_VERSION,
                hl: 'tr',
                gl: 'TR',
              },
            },
            continuation,
          }),
        }
      );
      clearTimeout(timeout);
      if (!response.ok) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await response.json()) as any;
      const cmds = Array.isArray(json?.onResponseReceivedCommands)
        ? json.onResponseReceivedCommands
        : [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sections: any[] = [];
      for (const cmd of cmds) {
        const contItems = cmd?.appendContinuationItemsAction?.continuationItems;
        if (Array.isArray(contItems)) sections.push(...contItems);
      }
      const items: YtSearchVideoItem[] = [];
      const channels: YtSearchChannelItem[] = [];
      const nextCont = parseYouTubeSearchSections(
        sections,
        items,
        channels,
        seenVideos,
        seenChannels
      );
      return { items, channels, nextContinuation: nextCont };
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  function foldTurkishAscii(text: string): string {
    return text
      .replace(/ç/gi, 'c')
      .replace(/ğ/gi, 'g')
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'i')
      .replace(/ö/gi, 'o')
      .replace(/ş/gi, 's')
      .replace(/ü/gi, 'u');
  }

  async function resolveYouTubeHandleChannel(rawQuery: string): Promise<YtSearchChannelItem | null> {
    const clean = rawQuery.trim().replace(/^@/, '');
    if (!clean || clean.length < 2 || clean.length > 40) return null;
    const candidates = Array.from(
      new Set(
        [
          clean.replace(/\s+/g, ''),
          foldTurkishAscii(clean).replace(/\s+/g, ''),
        ].filter((c) => /^[\p{L}\p{N}_.-]{2,40}$/u.test(c))
      )
    );
    for (const handle of candidates) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`https://www.youtube.com/@${encodeURIComponent(handle)}?hl=tr&gl=TR`, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
            Cookie: YT_COOKIE_HEADER,
          },
        });
        clearTimeout(timeout);
        if (!res.ok) continue;
        const html = await res.text();
        const m = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
        if (!m) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = JSON.parse(m[1]) as any;
        const id = data?.metadata?.channelMetadataRenderer?.externalId || '';
        const title = data?.metadata?.channelMetadataRenderer?.title || '';
        if (!id || !title) continue;
        const ph = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
        const avSources =
          ph?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources ||
          data?.metadata?.channelMetadataRenderer?.avatar?.thumbnails ||
          [];
        const rawAv = avSources[avSources.length - 1]?.url || '';
        const avatar = rawAv.startsWith('//') ? `https:${rawAv}` : rawAv;
        let resolvedHandle = `@${handle}`;
        let subscribers = '';
        for (const row of ph?.metadata?.contentMetadataViewModel?.metadataRows || []) {
          for (const part of row?.metadataParts || []) {
            const t = part?.text?.content?.trim() || '';
            if (t.startsWith('@')) resolvedHandle = t;
            else if (/abone|subscriber/i.test(t)) subscribers = t;
          }
        }
        return {
          id,
          title,
          handle: resolvedHandle,
          subscribers,
          description: data?.metadata?.channelMetadataRenderer?.description?.slice(0, 140) || '',
          avatar,
          verified: false,
          urlPath: `/${resolvedHandle}`,
        };
      } catch {
        clearTimeout(timeout);
      }
    }
    return null;
  }

  const YT_SHORTS_PAGE_QUERIES = [
    'Türkiye trend viral #shorts',
    'Türkçe müzik pop #shorts',
    'Türkiye spor futbol #shorts',
    'Türkiye yemek mutfak #shorts',
    'Türkiye eğlence vlog #shorts',
  ] as const;

  app.get('/api/youtube/channels', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (!cursorParam) {
      res.status(400).json({ error: 'Geçersiz kanal arama oturumu' });
      return;
    }
    const entry = ytChannelSearchCursorCache.get(cursorParam);
    if (!entry || Date.now() - entry.timestamp > 30 * 60 * 1000) {
      res.status(410).json({ error: 'Kanal arama oturumu süresi doldu' });
      return;
    }
    ytChannelSearchCursorCache.delete(cursorParam);

    const seenVideos = new Set<string>();
    const seenChannels = new Set<string>(entry.seenIds);
    const page = await fetchYouTubeSearchContinuation(
      entry.apiKey,
      entry.clientVersion,
      entry.continuation,
      seenVideos,
      seenChannels
    );

    const channels = page?.channels ?? [];
    const nextCursor = page?.nextContinuation
      ? createYtChannelSearchCursor({
          apiKey: entry.apiKey,
          clientVersion: entry.clientVersion,
          continuation: page.nextContinuation,
          seenIds: Array.from(seenChannels),
        })
      : null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({ channels, nextCursor });
  });

  app.get('/api/youtube/search', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (cursorParam) {
      const entry = ytSearchCursorCache.get(cursorParam);
      if (!entry || Date.now() - entry.timestamp > 30 * 60 * 1000) {
        res.status(410).json({ error: 'Arama oturumu süresi doldu' });
        return;
      }
      ytSearchCursorCache.delete(cursorParam);

      const seenVideos = new Set<string>(entry.seenIds);
      const seenChannels = new Set<string>();
      const collectedItems: YtSearchVideoItem[] = [];
      const collectedChannels: YtSearchChannelItem[] = [];
      let idx = entry.pageIndex;

      if (entry.shortsOnly) {
        while (idx < YT_SHORTS_PAGE_QUERIES.length && collectedItems.length === 0) {
          const sq = YT_SHORTS_PAGE_QUERIES[idx];
          idx += 1;
          const page = await fetchYouTubeSearchPage(sq, undefined, seenVideos, seenChannels);
          if (page) {
            collectedItems.push(...page.items.filter((v) => v.isShort));
          }
        }
        const nextCursor =
          idx < YT_SHORTS_PAGE_QUERIES.length
            ? createYtSearchCursor({
                query: entry.query,
                pageIndex: idx,
                seenIds: Array.from(seenVideos),
                shortsOnly: true,
              })
            : null;
        res.setHeader('Cache-Control', 'no-store');
        res.json({ items: collectedItems, channels: [], nextCursor });
        return;
      }

      while (idx < YT_SEARCH_PAGE_FILTERS.length && collectedItems.length === 0) {
        const sp = YT_SEARCH_PAGE_FILTERS[idx];
        idx += 1;
        const page = await fetchYouTubeSearchPage(entry.query, sp, seenVideos, seenChannels);
        if (page) {
          collectedItems.push(...page.items);
          collectedChannels.push(...page.channels);
        }
      }

      const nextCursor =
        idx < YT_SEARCH_PAGE_FILTERS.length
          ? createYtSearchCursor({
              query: entry.query,
              pageIndex: idx,
              seenIds: Array.from(seenVideos),
            })
          : null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: collectedItems, channels: collectedChannels, nextCursor });
      return;
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const isSearch = req.query.search === '1';
    const shortsOnly =
      req.query.mode === 'shorts' || rawQ.toLowerCase().includes('#shorts');
    const query = (rawQ || 'Türkiye gündem müzik spor belgesel').slice(0, 120);
    const cacheKey = `${isSearch ? 's1' : 's0'}::${shortsOnly ? 'shorts' : 'all'}::${query.toLocaleLowerCase('tr-TR')}`;

    const cached = ytSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < YT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json({
        items: cached.items,
        channels: cached.channels,
        nextCursor: cached.nextCursor,
        channelNextCursor: cached.channelNextCursor,
      });
      return;
    }

    const seenVideos = new Set<string>();
    const seenChannels = new Set<string>();

    if (shortsOnly) {
      const mainPage = await fetchYouTubeSearchPage(query, undefined, seenVideos, seenChannels);
      let items = (mainPage?.items ?? []).filter((v) => v.isShort);
      if (items.length < 15) {
        const extra = await fetchYouTubeSearchPage(
          'Türkiye komedi trend #shorts',
          undefined,
          seenVideos,
          seenChannels
        );
        if (extra) {
          items = [...items, ...extra.items.filter((v) => v.isShort)];
        }
      }
      const nextCursor = createYtSearchCursor({
        query,
        pageIndex: 0,
        seenIds: Array.from(seenVideos),
        shortsOnly: true,
      });
      if (ytSearchCache.size > 80) {
        const firstKey = ytSearchCache.keys().next().value;
        if (firstKey) ytSearchCache.delete(firstKey);
      }
      ytSearchCache.set(cacheKey, {
        timestamp: Date.now(),
        items,
        channels: [],
        nextCursor,
        channelNextCursor: null,
      });
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json({ items, channels: [], nextCursor, channelNextCursor: null });
      return;
    }

    // Only resolve & deeply paginate YouTube channels when the user is actively searching
    const [mainPage, channelsPage, directHandleChannel] = await Promise.all([
      fetchYouTubeSearchPage(query, undefined, seenVideos, seenChannels),
      isSearch
        ? fetchYouTubeSearchPage(query, 'EgIQAg%3D%3D', new Set<string>(), new Set<string>())
        : Promise.resolve(null),
      isSearch ? resolveYouTubeHandleChannel(query) : Promise.resolve(null),
    ]);

    if (!mainPage && !channelsPage && !directHandleChannel) {
      res.status(502).json({ error: 'YouTube bağlantısı kurulamadı' });
      return;
    }

    const items = [...(mainPage?.items ?? [])];
    let startPageIndex = 0;
    // Guarantee rich full-length 16:9 videos on initial browse/search if main page mostly returned a Shorts shelf
    if (items.filter((v) => !v.isShort).length < 15) {
      const popularPage = await fetchYouTubeSearchPage(
        query,
        YT_SEARCH_PAGE_FILTERS[0],
        seenVideos,
        seenChannels
      );
      if (popularPage?.items?.length) {
        items.push(...popularPage.items);
      }
      startPageIndex = 1;
    }

    const channels: YtSearchChannelItem[] = [];
    const chIds = new Set<string>();
    let channelNextCursor: string | null = null;

    if (isSearch) {
      const pushChannel = (ch: YtSearchChannelItem | null | undefined) => {
        if (ch?.id && !chIds.has(ch.id)) {
          chIds.add(ch.id);
          channels.push(ch);
        }
      };

      pushChannel(directHandleChannel);
      for (const ch of channelsPage?.channels ?? []) pushChannel(ch);

      // Fetch up to 2 continuation pages of the dedicated Channels tab so ALL matching channels surface immediately
      let chCont = channelsPage?.nextContinuation || null;
      const chApiKey = channelsPage?.apiKey || ytConfigCache?.apiKey || '';
      const chVer = channelsPage?.clientVersion || ytConfigCache?.clientVersion || YT_DEFAULT_CLIENT_VERSION;
      const contSeenChannels = new Set<string>(chIds);
      for (let pageStep = 0; pageStep < 2 && chCont && chApiKey; pageStep++) {
        const extraChPage = await fetchYouTubeSearchContinuation(
          chApiKey,
          chVer,
          chCont,
          new Set<string>(),
          contSeenChannels
        );
        if (!extraChPage || extraChPage.channels.length === 0) {
          chCont = null;
          break;
        }
        for (const ch of extraChPage.channels) pushChannel(ch);
        chCont = extraChPage.nextContinuation;
      }

      if (chCont && chApiKey) {
        channelNextCursor = createYtChannelSearchCursor({
          apiKey: chApiKey,
          clientVersion: chVer,
          continuation: chCont,
          seenIds: Array.from(chIds),
        });
      }

      for (const ch of mainPage?.channels ?? []) pushChannel(ch);
    }

    const nextCursor = createYtSearchCursor({
      query,
      pageIndex: startPageIndex,
      seenIds: Array.from(seenVideos),
    });

    if (items.length > 0 || channels.length > 0) {
      if (ytSearchCache.size > 80) {
        const firstKey = ytSearchCache.keys().next().value;
        if (firstKey) ytSearchCache.delete(firstKey);
      }
      ytSearchCache.set(cacheKey, {
        timestamp: Date.now(),
        items,
        channels,
        nextCursor,
        channelNextCursor,
      });
    }
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({ items, channels, nextCursor, channelNextCursor });
  });

  type YtChannelVideo = {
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
  };

  type YtCursorEntry = {
    timestamp: number;
    apiKey: string;
    clientVersion: string;
    continuation: string;
    channelTitle: string;
    resolvedId: string;
    avatar: string;
    tab: 'videos' | 'shorts' | 'streams';
  };

  const ytCursorCache = new Map<string, YtCursorEntry>();
  let ytCursorSeq = 0;

  function createYtCursor(entry: Omit<YtCursorEntry, 'timestamp'>): string {
    if (ytCursorCache.size > 300) {
      const oldest = ytCursorCache.keys().next().value;
      if (oldest) ytCursorCache.delete(oldest);
    }
    ytCursorSeq += 1;
    const key = `ytc_${ytCursorSeq}_${Date.now().toString(36)}`;
    ytCursorCache.set(key, { ...entry, timestamp: Date.now() });
    return key;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function extractContinuationToken(node: any): string | null {
    const ep = node?.continuationItemRenderer?.continuationEndpoint;
    if (!ep) return null;
    if (typeof ep?.continuationCommand?.token === 'string') {
      return ep.continuationCommand.token;
    }
    const cmds = ep?.commandExecutorCommand?.commands;
    if (Array.isArray(cmds)) {
      for (const cmd of cmds) {
        if (typeof cmd?.continuationCommand?.token === 'string') {
          return cmd.continuationCommand.token;
        }
      }
    }
    return null;
  }

  function extractChannelNodes(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    nodes: any[],
    channelTitle: string,
    resolvedId: string,
    avatar: string,
    tab: 'videos' | 'shorts' | 'streams',
    seen: Set<string>,
    videos: YtChannelVideo[]
  ): string | null {
    let nextContinuation: string | null = null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pushItem = (rawContent: any) => {
      if (!rawContent || typeof rawContent !== 'object') return;

      const sl = rawContent?.shortsLockupViewModel;
      if (sl) {
        const sId =
          sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
          (typeof sl.entityId === 'string' ? sl.entityId.replace(/^shorts-shelf-item-/, '') : '');
        if (sId && /^[a-zA-Z0-9_-]{11}$/.test(sId) && !seen.has(sId)) {
          seen.add(sId);
          const sTitle =
            sl.overlayMetadata?.primaryText?.content?.trim() ||
            sl.accessibilityText?.split(',')?.[0]?.trim() ||
            'YouTube Shorts';
          const sViews =
            sl.overlayMetadata?.secondRow?.metadataParts?.[0]?.text?.content?.trim() || '';
          const sThumbs =
            sl.thumbnailViewModel?.thumbnailViewModel?.image?.sources ||
            sl.onTap?.innertubeCommand?.reelWatchEndpoint?.thumbnail?.thumbnails ||
            [];
          const sThumb = sThumbs[0]?.url || `https://i.ytimg.com/vi/${sId}/frame0.jpg`;
          videos.push({
            id: sId,
            title: sTitle,
            channel: channelTitle,
            channelId: resolvedId,
            duration: 'SHORTS',
            isLive: false,
            isShort: true,
            thumbnail: sThumb.startsWith('//') ? `https:${sThumb}` : sThumb,
            views: sViews,
            publishedAt: '',
            channelAvatar: avatar,
          });
        }
        return;
      }

      const lv = rawContent?.lockupViewModel;
      if (lv && /^[a-zA-Z0-9_-]{11}$/.test(lv.contentId || '') && !seen.has(lv.contentId)) {
        seen.add(lv.contentId);
        const lTitle = lv.metadata?.lockupMetadataViewModel?.title?.content?.trim() || '';
        const rows =
          lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        const parts = rows[0]?.metadataParts || [];
        const lViews = parts[0]?.text?.content?.trim() || '';
        const lPub = parts[1]?.text?.content?.trim() || '';
        const lThumbSources = lv.contentImage?.thumbnailViewModel?.image?.sources || [];
        const lThumb =
          lThumbSources[lThumbSources.length - 1]?.url ||
          `https://i.ytimg.com/vi/${lv.contentId}/hqdefault.jpg`;
        const badge =
          lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]
            ?.thumbnailBadgeViewModel;
        const badgeText = badge?.text?.trim() || '';
        const badgeStyle = badge?.badgeStyle || '';
        const isLive =
          badgeStyle === 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE' ||
          /canlı|live/i.test(badgeText) ||
          (tab === 'streams' && !badgeText && /izliyor|watching/i.test(lViews));
        if (lTitle) {
          videos.push({
            id: lv.contentId,
            title: lTitle,
            channel: channelTitle,
            channelId: resolvedId,
            duration: isLive ? 'CANLI' : badgeText,
            isLive,
            isShort: tab === 'shorts',
            thumbnail: lThumb.startsWith('//') ? `https:${lThumb}` : lThumb,
            views: lViews,
            publishedAt: lPub,
            channelAvatar: avatar,
          });
        }
        return;
      }

      const v = rawContent?.videoRenderer || rawContent?.gridVideoRenderer;
      if (v?.videoId && !seen.has(v.videoId)) {
        seen.add(v.videoId);
        const vTitle =
          v.title?.simpleText?.trim() ||
          (v.title?.runs || []).map((r: { text?: string }) => r.text || '').join('').trim();
        const dur = v.lengthText?.simpleText?.trim() || '';
        const isLive =
          !v.upcomingEventData &&
          ((tab === 'streams' && !dur) ||
            (v.badges || []).some(
              (b: { metadataBadgeRenderer?: { style?: string; label?: string } }) =>
                b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
                /canlı|live/i.test(b?.metadataBadgeRenderer?.label || '')
            ) ||
            !dur);
        const thumbs = v.thumbnail?.thumbnails || [];
        const thumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
        const views = v.shortViewCountText?.simpleText?.trim() || v.viewCountText?.simpleText?.trim() || '';
        const publishedAt = v.publishedTimeText?.simpleText?.trim() || '';
        if (vTitle) {
          videos.push({
            id: v.videoId,
            title: vTitle,
            channel: channelTitle,
            channelId: resolvedId,
            duration: isLive ? 'CANLI' : dur,
            isLive,
            isShort: tab === 'shorts',
            thumbnail: thumb.startsWith('//') ? `https:${thumb}` : thumb,
            views,
            publishedAt,
            channelAvatar: avatar,
          });
        }
      }
    };

    for (const node of nodes) {
      const token = extractContinuationToken(node);
      if (token) {
        nextContinuation = token;
        continue;
      }
      if (node?.richItemRenderer?.content) {
        pushItem(node.richItemRenderer.content);
        continue;
      }
      if (node?.richSectionRenderer?.content?.richShelfRenderer?.contents) {
        for (const sub of node.richSectionRenderer.content.richShelfRenderer.contents) {
          if (sub?.richItemRenderer?.content) pushItem(sub.richItemRenderer.content);
          else pushItem(sub);
        }
        continue;
      }
      if (node?.itemSectionRenderer?.contents) {
        for (const sub of node.itemSectionRenderer.contents) {
          if (sub?.gridRenderer?.items) {
            for (const g of sub.gridRenderer.items) pushItem({ gridVideoRenderer: g?.gridVideoRenderer || g });
          } else if (sub?.shelfRenderer?.content?.horizontalListRenderer?.items) {
            for (const h of sub.shelfRenderer.content.horizontalListRenderer.items) pushItem(h);
          } else if (sub?.shelfRenderer?.content?.expandedShelfContentsRenderer?.items) {
            for (const e of sub.shelfRenderer.content.expandedShelfContentsRenderer.items) pushItem(e);
          } else if (sub?.reelShelfRenderer?.items) {
            for (const r of sub.reelShelfRenderer.items) pushItem(r);
          } else {
            pushItem(sub);
          }
        }
        continue;
      }
      pushItem(node);
    }

    return nextContinuation;
  }

  async function fetchYouTubeBrowseContinuation(
    apiKey: string,
    clientVersion: string,
    continuation: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<any[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: clientVersion || '2.20261214.00.00',
              hl: 'tr',
              gl: 'TR',
            },
          },
          continuation,
        }),
      });
      clearTimeout(timeout);
      if (!res.ok) return [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await res.json()) as any;
      const actions = json?.onResponseReceivedActions || [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const collected: any[] = [];
      for (const act of actions) {
        const appItems = act?.appendContinuationItemsAction?.continuationItems;
        if (Array.isArray(appItems)) collected.push(...appItems);
        const relItems = act?.reloadContinuationItemsCommand?.continuationItems;
        if (Array.isArray(relItems)) collected.push(...relItems);
      }
      return collected;
    } catch {
      clearTimeout(timeout);
      return [];
    }
  }

  const YT_CHANNEL_TAB_PARAMS: Record<'featured' | 'videos' | 'shorts' | 'streams', string> = {
    featured: 'EghmZWF0dXJlZPIGBAoCMgA=',
    videos: 'EgZ2aWRlb3PyBgQKAjoA',
    shorts: 'EgZzaG9ydHPyBgUKA5oBAA==',
    streams: 'EgdzdHJlYW1z8gYECgJ6AA==',
  };

  async function fetchYouTubeBrowseChannel(
    browseId: string,
    params: string,
    apiKey: string,
    clientVersion: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<any | null> {
    if (!apiKey) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    try {
      const response = await fetch(
        `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
            Cookie: YT_COOKIE_HEADER,
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB',
                clientVersion: clientVersion || YT_DEFAULT_CLIENT_VERSION,
                hl: 'tr',
                gl: 'TR',
              },
            },
            browseId,
            params,
          }),
        }
      );
      clearTimeout(timeout);
      if (!response.ok) return null;
      return await response.json();
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  app.get('/api/youtube/channel', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (cursorParam) {
      const cursorEntry = ytCursorCache.get(cursorParam);
      if (!cursorEntry || Date.now() - cursorEntry.timestamp > 30 * 60 * 1000) {
        res.status(410).json({ error: 'Sayfa oturumu süresi doldu, kanalı yenileyin' });
        return;
      }
      ytCursorCache.delete(cursorParam);

      const videos: YtChannelVideo[] = [];
      const seen = new Set<string>();
      const nodes = await fetchYouTubeBrowseContinuation(
        cursorEntry.apiKey,
        cursorEntry.clientVersion,
        cursorEntry.continuation
      );
      const nextToken = extractChannelNodes(
        nodes,
        cursorEntry.channelTitle,
        cursorEntry.resolvedId,
        cursorEntry.avatar,
        cursorEntry.tab,
        seen,
        videos
      );
      const nextCursor = nextToken
        ? createYtCursor({
            apiKey: cursorEntry.apiKey,
            clientVersion: cursorEntry.clientVersion,
            continuation: nextToken,
            channelTitle: cursorEntry.channelTitle,
            resolvedId: cursorEntry.resolvedId,
            avatar: cursorEntry.avatar,
            tab: cursorEntry.tab,
          })
        : null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({ videos, nextCursor });
      return;
    }

    let rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    try {
      if (rawId.includes('%')) rawId = decodeURIComponent(rawId);
    } catch {
      // keep rawId
    }
    const tab: 'videos' | 'shorts' | 'streams' =
      req.query.tab === 'streams'
        ? 'streams'
        : req.query.tab === 'shorts'
        ? 'shorts'
        : 'videos';
    const sort: 'latest' | 'popular' | 'oldest' =
      req.query.sort === 'popular'
        ? 'popular'
        : req.query.sort === 'oldest'
        ? 'oldest'
        : 'latest';
    if (
      !rawId ||
      (!/^UC[a-zA-Z0-9_-]{20,26}$/.test(rawId) &&
        !/^@[\p{L}\p{N}_.-]{2,60}$/u.test(rawId) &&
        !/^(c|user)\/[\p{L}\p{N}_.-]{2,80}$/u.test(rawId))
    ) {
      res.status(400).json({ error: 'Geçersiz kanal kimliği' });
      return;
    }

    const cacheKey = `${rawId}:${tab}:${sort}`;
    const cached = ytChannelCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < YT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(cached.details);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      let apiKey = '';
      let clientVersion = YT_DEFAULT_CLIENT_VERSION;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any = null;

      if (/^UC[a-zA-Z0-9_-]{20,26}$/.test(rawId)) {
        const cfg = await getYouTubeInnertubeConfig();
        apiKey = cfg.apiKey;
        clientVersion = cfg.clientVersion;
        data = await fetchYouTubeBrowseChannel(rawId, YT_CHANNEL_TAB_PARAMS[tab], apiKey, clientVersion);
      } else {
        const basePath = rawId.startsWith('@') || rawId.includes('/') ? rawId : `channel/${rawId}`;
        const encodedPath = basePath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const channelUrl = `https://www.youtube.com/${encodedPath}/${tab}?hl=tr&gl=TR`;
        const response = await fetch(channelUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
            Cookie: YT_COOKIE_HEADER,
          },
        });
        if (response.ok) {
          const html = await response.text();
          const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
          if (match) {
            apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
            clientVersion =
              html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || YT_DEFAULT_CLIENT_VERSION;
            if (apiKey) {
              ytConfigCache = { timestamp: Date.now(), apiKey, clientVersion };
            }
            data = JSON.parse(match[1]);
          }
        }

        // Fallback: resolve handle / legacy path to UC channelId via search and load via innertube browse
        if (!data) {
          const resolvedSearch = await fetchYouTubeSearchPage(
            rawId,
            'EgIQAg%3D%3D',
            new Set<string>(),
            new Set<string>()
          );
          const normRaw = rawId.toLowerCase();
          const matchedCh =
            resolvedSearch?.channels.find((c) => c.handle?.toLowerCase() === normRaw) ||
            resolvedSearch?.channels[0];
          if (matchedCh?.id) {
            const cfg = await getYouTubeInnertubeConfig();
            apiKey = cfg.apiKey;
            clientVersion = cfg.clientVersion;
            data = await fetchYouTubeBrowseChannel(
              matchedCh.id,
              YT_CHANNEL_TAB_PARAMS[tab],
              apiKey,
              clientVersion
            );
          }
        }
      }

      clearTimeout(timeout);
      if (!data) {
        res.status(502).json({ error: 'Kanal sayfası yüklenemedi' });
        return;
      }

      const pageHeader = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
      const c4Header = data?.header?.c4TabbedHeaderRenderer;

      const title =
        pageHeader?.title?.dynamicTextViewModel?.text?.content ||
        c4Header?.title ||
        data?.metadata?.channelMetadataRenderer?.title ||
        rawId;
      const resolvedId = data?.metadata?.channelMetadataRenderer?.externalId || rawId;

      const metaRows = pageHeader?.metadata?.contentMetadataViewModel?.metadataRows || [];
      let handle = '';
      let subscribers = '';
      let videoCount = '';
      for (const row of metaRows) {
        for (const part of row?.metadataParts || []) {
          const text = part?.text?.content?.trim() || '';
          if (!text) continue;
          if (text.startsWith('@')) handle = text;
          else if (/abone|subscriber/i.test(text)) subscribers = text;
          else if (/video/i.test(text)) videoCount = text;
        }
      }
      if (!subscribers && c4Header?.subscriberCountText?.simpleText) {
        subscribers = c4Header.subscriberCountText.simpleText;
      }

      const avatarSources =
        pageHeader?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources ||
        c4Header?.avatar?.thumbnails ||
        data?.metadata?.channelMetadataRenderer?.avatar?.thumbnails ||
        [];
      const rawAvatar = avatarSources[avatarSources.length - 1]?.url || '';
      const avatar = rawAvatar.startsWith('//') ? `https:${rawAvatar}` : rawAvatar;

      const bannerSources =
        pageHeader?.banner?.imageBannerViewModel?.image?.sources ||
        c4Header?.banner?.thumbnails ||
        [];
      const rawBanner = bannerSources[bannerSources.length - 1]?.url || '';
      const banner = rawBanner.startsWith('//') ? `https:${rawBanner}` : rawBanner;

      let tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
      let tabUrls = tabs
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((t: any) => t?.tabRenderer?.endpoint?.commandMetadata?.webCommandMetadata?.url || '')
        .filter(Boolean) as string[];
      let availableTabs = {
        videos: tabUrls.some((u) => /\/videos(\?|$)/i.test(u)),
        shorts: tabUrls.some((u) => /\/shorts(\?|$)/i.test(u)),
        streams: tabUrls.some((u) => /\/streams(\?|$)/i.test(u)),
      };

      let selectedTab = tabs.find((t: { tabRenderer?: { selected?: boolean } }) => t.tabRenderer?.selected);
      let selectedUrl: string =
        selectedTab?.tabRenderer?.endpoint?.commandMetadata?.webCommandMetadata?.url || '';
      let tabMatches =
        (tab === 'videos' && (/\/videos(\?|$)/i.test(selectedUrl) || !availableTabs.videos)) ||
        (tab === 'shorts' && /\/shorts(\?|$)/i.test(selectedUrl)) ||
        (tab === 'streams' && /\/streams(\?|$)/i.test(selectedUrl));

      // If channel exposes the requested tab with its own browseEndpoint params, fetch it cleanly
      if (!tabMatches && availableTabs[tab] && apiKey && /^UC/.test(resolvedId)) {
        const targetTab = tabs.find((t: { tabRenderer?: { endpoint?: { commandMetadata?: { webCommandMetadata?: { url?: string } } } } }) =>
          new RegExp(`/${tab}(\\?|$)`, 'i').test(
            t?.tabRenderer?.endpoint?.commandMetadata?.webCommandMetadata?.url || ''
          )
        );
        const exactParams = targetTab?.tabRenderer?.endpoint?.browseEndpoint?.params;
        if (exactParams) {
          const tabData = await fetchYouTubeBrowseChannel(resolvedId, exactParams, apiKey, clientVersion);
          if (tabData?.contents?.twoColumnBrowseResultsRenderer?.tabs) {
            tabs = tabData.contents.twoColumnBrowseResultsRenderer.tabs;
            tabUrls = tabs
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .map((t: any) => t?.tabRenderer?.endpoint?.commandMetadata?.webCommandMetadata?.url || '')
              .filter(Boolean) as string[];
            availableTabs = {
              videos: tabUrls.some((u) => /\/videos(\?|$)/i.test(u)),
              shorts: tabUrls.some((u) => /\/shorts(\?|$)/i.test(u)),
              streams: tabUrls.some((u) => /\/streams(\?|$)/i.test(u)),
            };
            selectedTab = tabs.find((t: { tabRenderer?: { selected?: boolean } }) => t.tabRenderer?.selected);
            selectedUrl =
              selectedTab?.tabRenderer?.endpoint?.commandMetadata?.webCommandMetadata?.url || '';
            tabMatches =
              (tab === 'videos' && (/\/videos(\?|$)/i.test(selectedUrl) || !availableTabs.videos)) ||
              (tab === 'shorts' && /\/shorts(\?|$)/i.test(selectedUrl)) ||
              (tab === 'streams' && /\/streams(\?|$)/i.test(selectedUrl));
          }
        }
      }

      const richGrid = selectedTab?.tabRenderer?.content?.richGridRenderer;
      const gridContents = richGrid?.contents || [];
      const sectionContents = selectedTab?.tabRenderer?.content?.sectionListRenderer?.contents || [];

      const sortChips =
        richGrid?.header?.chipBarViewModel?.chips ||
        richGrid?.header?.feedFilterChipBarRenderer?.contents ||
        [];

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const getChipMeta = (c: any) => {
        const vm = c?.chipViewModel;
        const legacy = c?.chipCloudChipRenderer;
        const label: string =
          vm?.text ||
          legacy?.text?.simpleText ||
          (legacy?.text?.runs || []).map((r: { text?: string }) => r.text || '').join('') ||
          '';
        const token: string =
          vm?.tapCommand?.innertubeCommand?.continuationCommand?.token ||
          legacy?.navigationEndpoint?.continuationCommand?.token ||
          '';
        return { label: label.trim(), token };
      };

      let sortToken = '';
      if (sort !== 'latest' && Array.isArray(sortChips) && sortChips.length > 0) {
        const parsedChips = sortChips.map(getChipMeta).filter((c: { token: string }) => Boolean(c.token));
        if (sort === 'popular') {
          sortToken =
            parsedChips.find((c: { label: string }) => /popüler|popular|viral|trending/i.test(c.label))
              ?.token ||
            parsedChips[1]?.token ||
            '';
        } else if (sort === 'oldest') {
          sortToken =
            parsedChips.find((c: { label: string }) => /ilk|eski|oldest/i.test(c.label))?.token ||
            parsedChips[2]?.token ||
            '';
        }
      }

      const videos: YtChannelVideo[] = [];
      const seen = new Set<string>();
      let continuationToken: string | null = null;
      let sortedViaYouTube = false;

      if (tabMatches) {
        if (sort !== 'latest' && sortToken && apiKey) {
          const sortedNodes = await fetchYouTubeBrowseContinuation(apiKey, clientVersion, sortToken);
          if (sortedNodes.length > 0) {
            continuationToken = extractChannelNodes(
              sortedNodes,
              title,
              resolvedId,
              avatar,
              tab,
              seen,
              videos
            );
            sortedViaYouTube = videos.length > 0;
          }
        }

        if (!sortedViaYouTube) {
          const primaryNodes = gridContents.length > 0 ? gridContents : sectionContents;
          continuationToken = extractChannelNodes(primaryNodes, title, resolvedId, avatar, tab, seen, videos);
        }
      } else if (tab === 'streams') {
        let featuredSections = sectionContents;
        if (featuredSections.length === 0 && apiKey && /^UC/.test(resolvedId)) {
          const featData = await fetchYouTubeBrowseChannel(
            resolvedId,
            YT_CHANNEL_TAB_PARAMS.featured,
            apiKey,
            clientVersion
          );
          const featTab = (featData?.contents?.twoColumnBrowseResultsRenderer?.tabs || []).find(
            (t: { tabRenderer?: { selected?: boolean } }) => t.tabRenderer?.selected
          );
          featuredSections = featTab?.tabRenderer?.content?.sectionListRenderer?.contents || [];
        }
        // Channel has no /streams tab — check if Home (/featured) has an active live stream
        for (const sec of featuredSections) {
          for (const sub of sec?.itemSectionRenderer?.contents || []) {
            const featuredItems = sub?.channelFeaturedContentRenderer?.items || [];
            for (const fItem of featuredItems) {
              const v = fItem?.videoRenderer;
              if (v?.videoId && !seen.has(v.videoId)) {
                const isLive =
                  !v.lengthText?.simpleText ||
                  (v.badges || []).some(
                    (b: { metadataBadgeRenderer?: { style?: string; label?: string } }) =>
                      b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
                      /canlı|live/i.test(b?.metadataBadgeRenderer?.label || '')
                  );
                if (isLive) {
                  extractChannelNodes([{ videoRenderer: v }], title, resolvedId, avatar, 'streams', seen, videos);
                }
              }
            }
          }
        }
      }

      // Auto-fetch 1 continuation page immediately (~60 items right away) when available
      if (continuationToken && apiKey) {
        const extraNodes = await fetchYouTubeBrowseContinuation(apiKey, clientVersion, continuationToken);
        continuationToken = extractChannelNodes(extraNodes, title, resolvedId, avatar, tab, seen, videos);
      }

      // Fallback view-count sort if channel had no YouTube sort chip bar (e.g. tiny channels)
      if (sort === 'popular' && !sortedViaYouTube && videos.length > 1) {
        const parseViewCount = (raw?: string): number => {
          if (!raw) return 0;
          const lower = raw.toLowerCase();
          const numWithUnit = lower.match(/([\d.,]+)\s*(mr|milyar|mn|milyon|bin|b\b|k\b|m\b)/i);
          if (numWithUnit) {
            const val = parseFloat(numWithUnit[1].replace(',', '.')) || 0;
            const unit = numWithUnit[2].toLowerCase();
            if (unit === 'mr' || unit === 'milyar') return val * 1_000_000_000;
            if (unit === 'mn' || unit === 'milyon' || unit === 'm') return val * 1_000_000;
            if (unit === 'b' || unit === 'bin' || unit === 'k') return val * 1_000;
          }
          const plain = lower.match(/[\d.,]+/);
          return plain ? parseInt(plain[0].replace(/[.,]/g, ''), 10) || 0 : 0;
        };
        videos.sort((a, b) => parseViewCount(b.views) - parseViewCount(a.views));
      } else if (sort === 'oldest' && !sortedViaYouTube && videos.length > 1 && !continuationToken) {
        videos.reverse();
      }

      const nextCursor =
        continuationToken && apiKey
          ? createYtCursor({
              apiKey,
              clientVersion,
              continuation: continuationToken,
              channelTitle: title,
              resolvedId,
              avatar,
              tab,
            })
          : null;

      const details = {
        id: resolvedId,
        title,
        handle,
        subscribers,
        videoCount,
        avatar,
        banner,
        sort,
        videos,
        nextCursor,
        availableTabs,
      };

      if (ytChannelCache.size > 60) {
        const firstKey = ytChannelCache.keys().next().value;
        if (firstKey) ytChannelCache.delete(firstKey);
      }
      ytChannelCache.set(cacheKey, { timestamp: Date.now(), details });
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(details);
    } catch {
      clearTimeout(timeout);
      res.status(502).json({ error: 'Kanal bilgileri alınamadı' });
    }
  });

  app.get('/api/youtube/watch', async (req, res) => {
    const rawV = typeof req.query.v === 'string' ? req.query.v.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(rawV)) {
      res.status(400).json({ error: 'Geçersiz video kimliği' });
      return;
    }

    const cached = ytWatchCache.get(rawV);
    if (cached && Date.now() - cached.timestamp < YT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(cached.details);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(rawV)}&hl=tr&gl=TR`;
      const response = await fetch(watchUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
          Cookie: YT_COOKIE_HEADER,
        },
      });
      clearTimeout(timeout);
      if (!response.ok) {
        res.status(502).json({ error: 'Video bilgileri alınamadı' });
        return;
      }

      const html = await response.text();
      const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
      if (!match) {
        res.status(502).json({ error: 'Video verisi ayrıştırılamadı' });
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = JSON.parse(match[1]) as any;
      const results = data?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
      const primary = results.find((x: Record<string, unknown>) => x.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
      const secondary = results.find((x: Record<string, unknown>) => x.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer;

      const title =
        primary?.title?.runs?.map((r: { text?: string }) => r.text || '').join('').trim() || '';
      const views =
        primary?.viewCount?.videoViewCountRenderer?.shortViewCountText?.simpleText ||
        primary?.viewCount?.videoViewCountRenderer?.viewCount?.simpleText ||
        '';
      const publishedAt = primary?.dateText?.simpleText || '';
      const owner = secondary?.owner?.videoOwnerRenderer;
      const channel = owner?.title?.runs?.[0]?.text || 'YouTube';
      const channelId = owner?.navigationEndpoint?.browseEndpoint?.browseId || owner?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const channelAvatar = owner?.thumbnail?.thumbnails?.[0]?.url || '';
      const subscribers = owner?.subscriberCountText?.simpleText || '';
      const description =
        secondary?.attributedDescription?.content ||
        secondary?.description?.runs?.map((r: { text?: string }) => r.text || '').join('') ||
        '';

      const secResults =
        data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];
      const related: Array<{
        id: string;
        title: string;
        channel: string;
        duration: string;
        isLive: boolean;
        thumbnail: string;
        views?: string;
        publishedAt?: string;
        channelAvatar?: string;
      }> = [];
      const seen = new Set<string>([rawV]);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const flatNodes: any[] = [];
      for (const node of secResults) {
        if (node?.itemSectionRenderer?.contents) {
          flatNodes.push(...node.itemSectionRenderer.contents);
        } else {
          flatNodes.push(node);
        }
      }

      for (const item of flatNodes) {
        const lv = item?.lockupViewModel;
        if (lv && /^[a-zA-Z0-9_-]{11}$/.test(lv.contentId || '') && !seen.has(lv.contentId)) {
          seen.add(lv.contentId);
          const lTitle = lv.metadata?.lockupMetadataViewModel?.title?.content || '';
          const rows = lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
          const lChannel = rows[0]?.metadataParts?.[0]?.text?.content || 'YouTube';
          const lViews = rows[1]?.metadataParts?.[0]?.text?.content || '';
          const lPub = rows[1]?.metadataParts?.[1]?.text?.content || '';
          const lThumbSources = lv.contentImage?.thumbnailViewModel?.image?.sources || [];
          const lThumb =
            lThumbSources[lThumbSources.length - 1]?.url ||
            `https://i.ytimg.com/vi/${lv.contentId}/hqdefault.jpg`;
          const lAvatar =
            lv.metadata?.lockupMetadataViewModel?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image
              ?.sources?.[0]?.url || '';
          const badgeText =
            lv.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]
              ?.thumbnailBadgeViewModel?.text || '';
          const isLive = /canlı|live/i.test(badgeText) || (!badgeText && /izliyor|watching/i.test(lViews));
          if (lTitle) {
            related.push({
              id: lv.contentId,
              title: lTitle,
              channel: lChannel,
              duration: isLive ? 'CANLI' : badgeText,
              isLive,
              thumbnail: lThumb,
              views: lViews,
              publishedAt: lPub,
              channelAvatar: lAvatar,
            });
          }
        }

        const cv = item?.compactVideoRenderer;
        if (cv?.videoId && !seen.has(cv.videoId)) {
          seen.add(cv.videoId);
          const cTitle = cv.title?.simpleText || cv.title?.runs?.map((r: { text?: string }) => r.text || '').join('') || '';
          const cChannel = cv.shortBylineText?.runs?.[0]?.text || 'YouTube';
          const cDur = cv.lengthText?.simpleText || '';
          const cViews = cv.shortViewCountText?.simpleText || '';
          const cPub = cv.publishedTimeText?.simpleText || '';
          const cThumb = cv.thumbnail?.thumbnails?.[cv.thumbnail.thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${cv.videoId}/hqdefault.jpg`;
          const isLive = !cDur;
          if (cTitle) {
            related.push({
              id: cv.videoId,
              title: cTitle,
              channel: cChannel,
              duration: isLive ? 'CANLI' : cDur,
              isLive,
              thumbnail: cThumb,
              views: cViews,
              publishedAt: cPub,
            });
          }
        }

        if (related.length >= 18) break;
      }

      const details = {
        id: rawV,
        title,
        channel,
        channelId,
        channelAvatar,
        subscribers,
        views,
        publishedAt,
        description,
        related,
      };

      if (ytWatchCache.size > 60) {
        const firstKey = ytWatchCache.keys().next().value;
        if (firstKey) ytWatchCache.delete(firstKey);
      }
      ytWatchCache.set(rawV, { timestamp: Date.now(), details });
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(details);
    } catch {
      clearTimeout(timeout);
      res.status(502).json({ error: 'Video detayları yüklenemedi' });
    }
  });

  // =========================================================================
  // TikTok Feed, Search, Accounts & Video Stream Proxy
  // =========================================================================
  interface TikTokVideo {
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

  interface TikTokAccount {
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

  interface TikTokAccountDetails extends TikTokAccount {
    videos: TikTokVideo[];
    nextCursor?: string | null;
  }

  type TtUserCursorState = {
    username: string;
    secUid: string;
    msCursor: number;
    jumpDays: number;
    user: TikTokAccount;
    seenIds: string[];
    timestamp: number;
  };

  type TtFeedCursorState = {
    challengeId: string;
    cursor: number;
    timestamp: number;
  };

  type TtAccountCursorState = {
    keywords: string;
    cursor: number;
    seenUsernames: string[];
    timestamp: number;
  };

  const TT_CACHE_TTL_MS = 3 * 60 * 1000;
  const ttFeedCache = new Map<
    string,
    {
      timestamp: number;
      payload: {
        videos: TikTokVideo[];
        accounts: TikTokAccount[];
        nextCursor: string | null;
        accountNextCursor: string | null;
      };
    }
  >();
  const ttUserCache = new Map<string, { timestamp: number; details: TikTokAccountDetails }>();
  const ttUserCursorCache = new Map<string, TtUserCursorState>();
  const ttFeedCursorCache = new Map<string, TtFeedCursorState>();
  const ttAccountCursorCache = new Map<string, TtAccountCursorState>();

  let lastTikwmRequestAt = 0;
  let tikwmQueue: Promise<void> = Promise.resolve();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function tikwmFetchJson(url: string): Promise<any> {
    const task = tikwmQueue.then(async () => {
      const waitMs = Math.max(0, 1150 - (Date.now() - lastTikwmRequestAt));
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      lastTikwmRequestAt = Date.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) return null;
        const text = await res.text();
        if (!text.trim().startsWith('{')) return null;
        return JSON.parse(text);
      } catch {
        clearTimeout(timeout);
        return null;
      }
    });
    tikwmQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  function isSafeTikTokCdnUrl(rawUrl: string): URL | null {
    const parsed = isSafePublicUrl(rawUrl);
    if (!parsed) return null;
    const host = parsed.hostname.toLowerCase();
    const allowedSuffixes = [
      '.tiktok.com',
      '.tiktokcdn.com',
      '.tiktokcdn-eu.com',
      '.tiktokcdn-us.com',
      '.tiktokv.com',
      '.tiktokv.eu',
      '.byteoversea.com',
      '.musical.ly',
      '.ibytedtos.com',
      '.tikwm.com',
      '.akamaized.net',
    ];
    if (
      allowedSuffixes.some((sfx) => host === sfx.slice(1) || host.endsWith(sfx))
    ) {
      return parsed;
    }
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function mapTikwmVideo(v: any): TikTokVideo | null {
    const id = String(v?.video_id || v?.aweme_id || v?.id || '').trim();
    const playUrl = String(v?.play || v?.hdplay || v?.wmplay || '').trim();
    if (!id || !playUrl) return null;
    const author = String(v?.author?.unique_id || 'tiktok').trim();
    return {
      id,
      title: String(v?.title || '').trim() || `@${author} videosu`,
      author,
      authorNickname: String(v?.author?.nickname || author).trim(),
      authorAvatar: String(v?.author?.avatar || '').trim() || undefined,
      verified: Boolean(v?.author?.verified),
      cover: String(v?.cover || v?.origin_cover || '').trim(),
      playUrl,
      duration: Number(v?.duration) || undefined,
      createTime: Number(v?.create_time) || undefined,
      plays: Number(v?.play_count) || 0,
      likes: Number(v?.digg_count) || 0,
      comments: Number(v?.comment_count) || 0,
      shares: Number(v?.share_count) || 0,
      musicTitle: String(v?.music_info?.title || v?.music || '').trim() || undefined,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function mapOfficialTikTokItem(it: any, fallbackUser?: TikTokAccount): TikTokVideo | null {
    const id = String(it?.id || '').trim();
    const playUrl = String(it?.video?.playAddr || it?.video?.downloadAddr || '').trim();
    if (!id || !playUrl) return null;
    const author = String(it?.author?.uniqueId || fallbackUser?.username || 'tiktok').trim();
    return {
      id,
      title: String(it?.desc || '').trim() || `@${author} videosu`,
      author,
      authorNickname: String(it?.author?.nickname || fallbackUser?.nickname || author).trim(),
      authorAvatar:
        String(it?.author?.avatarThumb || it?.author?.avatarMedium || fallbackUser?.avatar || '').trim() ||
        undefined,
      verified: Boolean(it?.author?.verified ?? fallbackUser?.verified),
      cover: String(it?.video?.cover || it?.video?.originCover || it?.video?.dynamicCover || '').trim(),
      playUrl,
      duration: Number(it?.video?.duration) || undefined,
      createTime: Number(it?.createTime) || undefined,
      plays: Number(it?.stats?.playCount ?? it?.statsV2?.playCount) || 0,
      likes: Number(it?.stats?.diggCount ?? it?.statsV2?.diggCount) || 0,
      comments: Number(it?.stats?.commentCount ?? it?.statsV2?.commentCount) || 0,
      shares: Number(it?.stats?.shareCount ?? it?.statsV2?.shareCount) || 0,
      musicTitle: String(it?.music?.title || '').trim() || undefined,
    };
  }

  async function fetchTikTokProfile(username: string): Promise<{
    account: TikTokAccount;
    secUid: string;
  } | null> {
    const clean = username.replace(/^@/, '').trim();
    if (!clean) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`https://www.tiktok.com/@${encodeURIComponent(clean)}`, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
        },
      });
      clearTimeout(timeout);
      if (!res.ok) return null;
      const html = await res.text();
      const um = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.+?)<\/script>/);
      if (!um) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ud = JSON.parse(um[1]) as any;
      const ui = ud?.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo;
      const u = ui?.user;
      const st = ui?.stats;
      if (!u?.secUid) return null;
      return {
        secUid: String(u.secUid),
        account: {
          id: String(u.id || u.uniqueId || clean),
          username: String(u.uniqueId || clean),
          nickname: String(u.nickname || u.uniqueId || clean),
          avatar: String(u.avatarLarger || u.avatarMedium || u.avatarThumb || ''),
          verified: Boolean(u.verified),
          followers: Number(st?.followerCount) || 0,
          likes: Number(st?.heartCount ?? st?.heart) || 0,
          videoCount: Number(st?.videoCount) || 0,
          bio: String(u.signature || '').trim() || undefined,
        },
      };
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  async function fetchTikTokCreatorBatch(
    secUid: string,
    user: TikTokAccount,
    startMsCursor: number,
    startJumpDays: number,
    seen: Set<string>,
    targetAdded = 30
  ): Promise<{
    videos: TikTokVideo[];
    nextMsCursor: number | null;
    nextJumpDays: number;
  }> {
    let cursor = startMsCursor;
    let jumpDays = startJumpDays;
    const videos: TikTokVideo[] = [];
    let hasMore = true;

    for (let step = 0; step < 14 && videos.length < targetAdded; step++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const apiUrl = `https://www.tiktok.com/api/creator/item_list/?aid=1988&secUid=${encodeURIComponent(
          secUid
        )}&count=15&cursor=${cursor}&type=1`;
        const res = await fetch(apiUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Referer: `https://www.tiktok.com/@${encodeURIComponent(user.username)}`,
          },
        });
        clearTimeout(timeout);
        if (!res.ok) {
          hasMore = false;
          break;
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const json = (await res.json()) as any;
        const list = Array.isArray(json?.itemList) ? json.itemList : [];
        let addedInStep = 0;
        let minCreateTime = Infinity;

        for (const it of list) {
          const ct = Number(it?.createTime) || 0;
          if (ct > 0 && ct < minCreateTime) minCreateTime = ct;
          const mapped = mapOfficialTikTokItem(it, user);
          if (mapped && !seen.has(mapped.id)) {
            seen.add(mapped.id);
            videos.push(mapped);
            addedInStep++;
          }
        }

        hasMore = Boolean(json?.hasMorePrevious);
        if (!hasMore) break;

        if (minCreateTime < Infinity && addedInStep > 0) {
          cursor = (minCreateTime - 1) * 1000;
          jumpDays = 10;
        } else {
          cursor -= jumpDays * 86400 * 1000;
          jumpDays = Math.min(180, jumpDays * 2);
        }

        if (cursor < 1470000000000) {
          hasMore = false;
          break;
        }
      } catch {
        clearTimeout(timeout);
        hasMore = false;
        break;
      }
    }

    return {
      videos,
      nextMsCursor: hasMore ? cursor : null,
      nextJumpDays: jumpDays,
    };
  }

  async function fetchTikTokRecommendEmbed(count = 24): Promise<TikTokVideo[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(
        `https://www.tiktok.com/api/recommend/embed_videos/?aid=1988&count=${count}`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
          },
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await res.json()) as any;
      const items = Array.isArray(json?.items) ? json.items : [];
      const out: TikTokVideo[] = [];
      for (const it of items) {
        const mapped = mapOfficialTikTokItem(it);
        if (mapped) out.push(mapped);
      }
      return out;
    } catch {
      clearTimeout(timeout);
      return [];
    }
  }

  function createTtUserCursor(state: Omit<TtUserCursorState, 'timestamp'>): string {
    const token = randomBytes(12).toString('hex');
    if (ttUserCursorCache.size > 400) {
      const oldest = ttUserCursorCache.keys().next().value;
      if (oldest) ttUserCursorCache.delete(oldest);
    }
    ttUserCursorCache.set(token, { ...state, timestamp: Date.now() });
    return token;
  }

  function createTtFeedCursor(state: Omit<TtFeedCursorState, 'timestamp'>): string {
    const token = randomBytes(12).toString('hex');
    if (ttFeedCursorCache.size > 150) {
      const oldest = ttFeedCursorCache.keys().next().value;
      if (oldest) ttFeedCursorCache.delete(oldest);
    }
    ttFeedCursorCache.set(token, { ...state, timestamp: Date.now() });
    return token;
  }

  function createTtAccountCursor(state: Omit<TtAccountCursorState, 'timestamp'>): string {
    const token = randomBytes(12).toString('hex');
    if (ttAccountCursorCache.size > 150) {
      const oldest = ttAccountCursorCache.keys().next().value;
      if (oldest) ttAccountCursorCache.delete(oldest);
    }
    ttAccountCursorCache.set(token, { ...state, timestamp: Date.now() });
    return token;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function mapTikwmSearchUser(entry: any): TikTokAccount | null {
    const u = entry?.user;
    const st = entry?.statistics ?? entry?.stats;
    if (!u?.uniqueId) return null;
    return {
      id: String(u.id || u.uid || u.uniqueId),
      username: String(u.uniqueId),
      nickname: String(u.nickname || u.uniqueId),
      avatar: String(u.avatarMedium || u.avatarThumb || u.avatarLarger || ''),
      verified: Boolean(u.verified || (u.verificationType && u.verificationType > 0)),
      followers: Number(st?.followerCount) || 0,
      likes: Number(st?.heartCount ?? st?.heart ?? st?.totalFavorited) || 0,
      videoCount: Number(st?.videoCount ?? st?.awemeCount) || 0,
      bio: String(u.signature || '').trim() || undefined,
    };
  }

  app.get('/api/tiktok/stream', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isSafeTikTokCdnUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).send('Invalid TikTok video URL');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://www.tiktok.com/',
        Accept: '*/*',
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers,
      });
      clearTimeout(timeout);

      const finalUrl = isSafeTikTokCdnUrl(upstream.url || safeUrl.toString());
      if (!finalUrl || (!upstream.ok && upstream.status !== 206) || !upstream.body) {
        res.status(upstream.status === 403 || upstream.status === 410 ? 410 : 502).send(
          'TikTok video unavailable'
        );
        return;
      }

      res.status(upstream.status);
      const ct = upstream.headers.get('content-type') || 'video/mp4';
      res.setHeader('Content-Type', ct);
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const ok = res.write(value);
          if (!ok) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      }
      if (!res.writableEnded) res.end();
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('TikTok stream failed');
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.get('/api/tiktok/resolve', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const rawAuthor = typeof req.query.author === 'string' ? req.query.author.trim().replace(/^@/, '') : '';

    let targetUrl = '';
    if (rawUrl) {
      const safe = isSafePublicUrl(rawUrl);
      if (safe && (safe.hostname.includes('tiktok.com') || safe.hostname.includes('musical.ly'))) {
        targetUrl = safe.toString();
      }
    } else if (/^\d{10,25}$/.test(rawId) && rawAuthor) {
      targetUrl = `https://www.tiktok.com/@${encodeURIComponent(rawAuthor)}/video/${rawId}`;
    }

    if (!targetUrl) {
      res.status(400).json({ error: 'Geçersiz TikTok bağlantısı' });
      return;
    }

    // 1. Try tikwm single-video resolver first
    const tikwmJson = await tikwmFetchJson(
      `https://www.tikwm.com/api/?url=${encodeURIComponent(targetUrl)}`
    );
    if (tikwmJson?.code === 0 && tikwmJson?.data) {
      const mapped = mapTikwmVideo({
        ...tikwmJson.data,
        video_id: tikwmJson.data.id || rawId,
      });
      if (mapped) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({ video: mapped });
        return;
      }
    }

    // 2. Fallback: parse official TikTok video HTML
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const htmlRes = await fetch(targetUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9',
        },
      });
      clearTimeout(timeout);
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const um = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.+?)<\/script>/);
        if (um) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const ud = JSON.parse(um[1]) as any;
          const itemStruct = ud?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
          const mapped = mapOfficialTikTokItem(itemStruct);
          if (mapped) {
            res.setHeader('Cache-Control', 'no-store');
            res.json({ video: mapped });
            return;
          }
        }
      }
    } catch {
      clearTimeout(timeout);
    }

    res.status(404).json({ error: 'TikTok videosu çözümlenemedi' });
  });

  app.get('/api/tiktok/accounts', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (!cursorParam) {
      res.status(400).json({ error: 'Geçersiz hesap arama oturumu' });
      return;
    }
    const entry = ttAccountCursorCache.get(cursorParam);
    if (!entry || Date.now() - entry.timestamp > 30 * 60 * 1000) {
      res.status(410).json({ error: 'Hesap arama oturumu süresi doldu' });
      return;
    }
    ttAccountCursorCache.delete(cursorParam);

    const searchJson = await tikwmFetchJson(
      `https://www.tikwm.com/api/user/search?keywords=${encodeURIComponent(
        entry.keywords
      )}&count=50&cursor=${entry.cursor}`
    );
    const seen = new Set<string>(entry.seenUsernames);
    const accounts: TikTokAccount[] = [];
    const list = Array.isArray(searchJson?.data?.user_list) ? searchJson.data.user_list : [];
    for (const item of list) {
      const mapped = mapTikwmSearchUser(item);
      if (mapped && !seen.has(mapped.username.toLowerCase())) {
        seen.add(mapped.username.toLowerCase());
        accounts.push(mapped);
      }
    }

    const hasMore = Boolean(searchJson?.data?.hasMore || searchJson?.data?.has_more);
    const rawNext = Number(searchJson?.data?.cursor);
    const nextCursor =
      hasMore && Number.isFinite(rawNext) && rawNext > entry.cursor && accounts.length > 0
        ? createTtAccountCursor({
            keywords: entry.keywords,
            cursor: rawNext,
            seenUsernames: Array.from(seen),
          })
        : null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({ accounts, nextCursor });
  });

  app.get('/api/tiktok/feed', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (cursorParam) {
      const entry = ttFeedCursorCache.get(cursorParam);
      if (!entry || Date.now() - entry.timestamp > 30 * 60 * 1000) {
        res.status(410).json({ error: 'Sayfa oturumu süresi doldu' });
        return;
      }
      ttFeedCursorCache.delete(cursorParam);

      const postJson = await tikwmFetchJson(
        `https://www.tikwm.com/api/challenge/posts?challenge_id=${encodeURIComponent(
          entry.challengeId
        )}&count=30&cursor=${entry.cursor}`
      );
      const rawList = Array.isArray(postJson?.data?.videos) ? postJson.data.videos : [];
      const videos: TikTokVideo[] = [];
      for (const item of rawList) {
        const mapped = mapTikwmVideo(item);
        if (mapped) videos.push(mapped);
      }
      const nextCursor =
        postJson?.data?.hasMore && postJson?.data?.cursor
          ? createTtFeedCursor({
              challengeId: entry.challengeId,
              cursor: Number(postJson.data.cursor),
            })
          : null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({ videos, nextCursor });
      return;
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'discover';
    const cacheKey = `${category}::${q.toLowerCase()}`;
    const cached = ttFeedCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < TT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(cached.payload);
      return;
    }

    const CATEGORY_KEYWORDS: Record<string, string> = {
      turkiye: 'türkiye',
      komedi: 'komedi',
      muzik: 'türkçemüzik',
      yemek: 'yemek',
      spor: 'futbol',
      haber: 'sondakika',
      oyun: 'oyun',
    };

    const videos: TikTokVideo[] = [];
    const seenVideoIds = new Set<string>();
    const accounts: TikTokAccount[] = [];
    const seenAccountNames = new Set<string>();
    let nextCursor: string | null = null;
    let accountNextCursor: string | null = null;

    const pushVideo = (v: TikTokVideo | null) => {
      if (v && !seenVideoIds.has(v.id)) {
        seenVideoIds.add(v.id);
        videos.push(v);
      }
    };

    const pushAccount = (a: TikTokAccount | null) => {
      if (!a) return;
      const key = a.username.toLowerCase();
      if (!seenAccountNames.has(key)) {
        seenAccountNames.add(key);
        accounts.push(a);
      }
    };

    if (!q && category === 'discover') {
      const [tikwmFeed, officialRec, trChSearch] = await Promise.all([
        tikwmFetchJson('https://www.tikwm.com/api/feed/list?region=TR&count=30'),
        fetchTikTokRecommendEmbed(24),
        tikwmFetchJson(
          `https://www.tikwm.com/api/challenge/search?keywords=${encodeURIComponent('türkiye')}&count=3`
        ),
      ]);
      const list = Array.isArray(tikwmFeed?.data) ? tikwmFeed.data : [];
      for (const item of list) pushVideo(mapTikwmVideo(item));
      for (const item of officialRec) pushVideo(item);

      const chList = Array.isArray(trChSearch?.data?.challenge_list)
        ? trChSearch.data.challenge_list
        : [];
      const bestCh = chList.find((c: { id?: string }) => Boolean(c?.id));
      if (bestCh?.id) {
        const chId = String(bestCh.id);
        const postJson = await tikwmFetchJson(
          `https://www.tikwm.com/api/challenge/posts?challenge_id=${encodeURIComponent(
            chId
          )}&count=30&cursor=0`
        );
        const postList = Array.isArray(postJson?.data?.videos) ? postJson.data.videos : [];
        for (const item of postList) pushVideo(mapTikwmVideo(item));
        if (postJson?.data?.hasMore && postJson?.data?.cursor) {
          nextCursor = createTtFeedCursor({
            challengeId: chId,
            cursor: Number(postJson.data.cursor),
          });
        }
      }
    } else {
      const effectiveQuery = q || CATEGORY_KEYWORDS[category] || 'türkiye';

      // 1. Deep profile search ONLY when user enters a query
      if (q) {
        const cleanHandle = q.replace(/^@/, '').trim();
        const spacelessHandle = cleanHandle.replace(/\s+/g, '');
        const asciiHandle = foldTurkishAscii(spacelessHandle);
        const handleCandidates = Array.from(
          new Set(
            [cleanHandle, spacelessHandle, asciiHandle].filter((h) =>
              /^[a-zA-Z0-9_.]{2,30}$/.test(h)
            )
          )
        );

        const [userSearchJson, ...directProfiles] = await Promise.all([
          tikwmFetchJson(
            `https://www.tikwm.com/api/user/search?keywords=${encodeURIComponent(cleanHandle)}&count=50&cursor=0`
          ),
          ...handleCandidates.slice(0, 2).map((h) => fetchTikTokProfile(h)),
        ]);

        for (const dp of directProfiles) {
          if (dp) pushAccount(dp.account);
        }

        const userList1 = Array.isArray(userSearchJson?.data?.user_list)
          ? userSearchJson.data.user_list
          : [];
        for (const entry of userList1) {
          pushAccount(mapTikwmSearchUser(entry));
        }

        let hasMoreUsers = Boolean(userSearchJson?.data?.hasMore || userSearchJson?.data?.has_more);
        let userCursor = Number(userSearchJson?.data?.cursor) || 0;

        // Fetch page 2 of matching TikTok profiles right away so 60–80 profiles surface immediately
        if (hasMoreUsers && userCursor > 0) {
          const page2Json = await tikwmFetchJson(
            `https://www.tikwm.com/api/user/search?keywords=${encodeURIComponent(
              cleanHandle
            )}&count=50&cursor=${userCursor}`
          );
          const userList2 = Array.isArray(page2Json?.data?.user_list)
            ? page2Json.data.user_list
            : [];
          for (const entry of userList2) {
            pushAccount(mapTikwmSearchUser(entry));
          }
          hasMoreUsers = Boolean(page2Json?.data?.hasMore || page2Json?.data?.has_more);
          const nextPageCursor = Number(page2Json?.data?.cursor) || 0;
          if (hasMoreUsers && nextPageCursor > userCursor && userList2.length > 0) {
            userCursor = nextPageCursor;
          } else {
            hasMoreUsers = false;
          }
        }

        if (hasMoreUsers && userCursor > 0) {
          accountNextCursor = createTtAccountCursor({
            keywords: cleanHandle,
            cursor: userCursor,
            seenUsernames: Array.from(seenAccountNames),
          });
        }
      }

      // 2. Topic/Hashtag video search
      const searchTerms = [effectiveQuery];
      const firstWord = effectiveQuery.replace(/^[@#]/, '').split(/\s+/)[0];
      if (firstWord && firstWord !== effectiveQuery) searchTerms.push(firstWord);

      let matchedChallengeId = '';
      for (const term of searchTerms) {
        const chJson = await tikwmFetchJson(
          `https://www.tikwm.com/api/challenge/search?keywords=${encodeURIComponent(term)}&count=5`
        );
        const chList = Array.isArray(chJson?.data?.challenge_list) ? chJson.data.challenge_list : [];
        const best = chList.find((c: { id?: string }) => Boolean(c?.id));
        if (best?.id) {
          matchedChallengeId = String(best.id);
          break;
        }
      }

      if (matchedChallengeId) {
        const postJson = await tikwmFetchJson(
          `https://www.tikwm.com/api/challenge/posts?challenge_id=${encodeURIComponent(
            matchedChallengeId
          )}&count=30&cursor=0`
        );
        const postList = Array.isArray(postJson?.data?.videos) ? postJson.data.videos : [];
        for (const item of postList) pushVideo(mapTikwmVideo(item));
        if (postJson?.data?.hasMore && postJson?.data?.cursor) {
          nextCursor = createTtFeedCursor({
            challengeId: matchedChallengeId,
            cursor: Number(postJson.data.cursor),
          });
        }
      }

      // 3. If user searched an account name or challenge returned few videos, pull videos from top matched accounts
      if (q && videos.length < 12 && accounts.length > 0) {
        const topProfile = await fetchTikTokProfile(accounts[0].username);
        if (topProfile) {
          const batch = await fetchTikTokCreatorBatch(
            topProfile.secUid,
            topProfile.account,
            Date.now(),
            10,
            new Set<string>(),
            30
          );
          for (const item of batch.videos) pushVideo(item);
        }
      }

      // 4. Final fallback to TR feed if still sparse when browsing categories (avoid polluting account search with unrelated discover videos when accounts were found)
      if (videos.length === 0 && (!q || accounts.length === 0)) {
        const [tikwmFeed, officialRec] = await Promise.all([
          tikwmFetchJson('https://www.tikwm.com/api/feed/list?region=TR&count=30'),
          fetchTikTokRecommendEmbed(20),
        ]);
        const list = Array.isArray(tikwmFeed?.data) ? tikwmFeed.data : [];
        for (const item of list) pushVideo(mapTikwmVideo(item));
        for (const item of officialRec) pushVideo(item);
      }

      // Extract additional creators from matching search videos ONLY when user searched (never on non-search feeds)
      if (q) {
        for (const v of videos) {
          if (accounts.length >= 150) break;
          if (v.author && v.author !== 'tiktok') {
            pushAccount({
              id: v.author,
              username: v.author,
              nickname: v.authorNickname || v.author,
              avatar: v.authorAvatar || '',
              verified: v.verified,
            });
          }
        }
      }
    }

    const payload = { videos, accounts, nextCursor, accountNextCursor };
    if (ttFeedCache.size > 60) {
      const oldest = ttFeedCache.keys().next().value;
      if (oldest) ttFeedCache.delete(oldest);
    }
    ttFeedCache.set(cacheKey, { timestamp: Date.now(), payload });
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json(payload);
  });

  app.get('/api/tiktok/user', async (req, res) => {
    const cursorParam = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
    if (cursorParam) {
      const state = ttUserCursorCache.get(cursorParam);
      if (!state || Date.now() - state.timestamp > 60 * 60 * 1000) {
        res.status(410).json({ error: 'Hesap oturumu süresi doldu, yenileyin' });
        return;
      }
      ttUserCursorCache.delete(cursorParam);

      const seen = new Set<string>(state.seenIds);
      const batch = await fetchTikTokCreatorBatch(
        state.secUid,
        state.user,
        state.msCursor,
        state.jumpDays,
        seen,
        30
      );

      const nextCursor =
        batch.nextMsCursor !== null
          ? createTtUserCursor({
              username: state.username,
              secUid: state.secUid,
              msCursor: batch.nextMsCursor,
              jumpDays: batch.nextJumpDays,
              user: state.user,
              seenIds: Array.from(seen),
            })
          : null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({ videos: batch.videos, nextCursor });
      return;
    }

    const rawUser = typeof req.query.username === 'string' ? req.query.username.trim() : '';
    const cleanUser = rawUser.replace(/^@/, '').replace(/\/.*$/, '').trim();
    if (!cleanUser || !/^[a-zA-Z0-9_.-]{2,40}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Geçersiz TikTok kullanıcı adı' });
      return;
    }

    const cacheKey = cleanUser.toLowerCase();
    const cached = ttUserCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < TT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(cached.details);
      return;
    }

    const profile = await fetchTikTokProfile(cleanUser);
    if (!profile) {
      res.status(404).json({ error: 'TikTok hesabı bulunamadı' });
      return;
    }

    const seen = new Set<string>();
    const batch = await fetchTikTokCreatorBatch(
      profile.secUid,
      profile.account,
      Date.now(),
      10,
      seen,
      30
    );

    const nextCursor =
      batch.nextMsCursor !== null
        ? createTtUserCursor({
            username: profile.account.username,
            secUid: profile.secUid,
            msCursor: batch.nextMsCursor,
            jumpDays: batch.nextJumpDays,
            user: profile.account,
            seenIds: Array.from(seen),
          })
        : null;

    const details: TikTokAccountDetails = {
      ...profile.account,
      videos: batch.videos,
      nextCursor,
    };

    if (ttUserCache.size > 60) {
      const oldest = ttUserCache.keys().next().value;
      if (oldest) ttUserCache.delete(oldest);
    }
    ttUserCache.set(cacheKey, { timestamp: Date.now(), details });
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json(details);
  });

  app.get('/api/hls', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isSafePublicUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).send('Invalid HLS URL');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    req.on('close', () => {
      clearTimeout(timeout);
      controller.abort();
    });

    try {
      const upstream = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: '*/*',
        },
      });
      clearTimeout(timeout);

      const finalUrl = isSafePublicUrl(upstream.url || safeUrl.toString());
      if (!finalUrl || !upstream.ok || !upstream.body) {
        res.status(502).send('HLS upstream unavailable');
        return;
      }

      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      const isPlaylist =
        ct.includes('mpegurl') ||
        ct.includes('m3u') ||
        /\.m3u8?(\?|$)/i.test(finalUrl.pathname);

      if (isPlaylist) {
        const text = await upstream.text();
        if (text.length > 2 * 1024 * 1024) {
          res.status(502).send('Playlist too large');
          return;
        }
        const rewritten = text
          .split(/\r?\n/)
          .map((rawLine) => {
            const line = rawLine.trim();
            if (!line) return rawLine;
            if (line.startsWith('#')) {
              return rawLine.replace(/URI="([^"]+)"/gi, (full, relUri: string) => {
                try {
                  const abs = new URL(relUri, finalUrl).toString();
                  if (!isSafePublicUrl(abs)) return full;
                  return `URI="/api/hls?url=${encodeURIComponent(abs)}"`;
                } catch {
                  return full;
                }
              });
            }
            try {
              const abs = new URL(line, finalUrl).toString();
              if (!isSafePublicUrl(abs)) return rawLine;
              return `/api/hls?url=${encodeURIComponent(abs)}`;
            } catch {
              return rawLine;
            }
          })
          .join('\n');

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(rewritten);
        return;
      }

      res.setHeader('Content-Type', ct || 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const ok = res.write(value);
          if (!ok) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      }
      if (!res.writableEnded) res.end();
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('HLS connection failed');
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.get('/api/icy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isSafePublicUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ song: null });
      return;
    }
    const song = await readIcyTitle(safeUrl);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ song });
  });

  type CachedLogoEntry = {
    timestamp: number;
    ok: boolean;
    contentType?: string;
    buffer?: Buffer;
  };
  const logoCache = new Map<string, CachedLogoEntry>();
  const pendingLogos = new Map<string, Promise<CachedLogoEntry>>();
  const LOGO_OK_TTL_MS = 24 * 60 * 60 * 1000;
  const LOGO_FAIL_TTL_MS = 10 * 60 * 1000;
  const MAX_LOGO_CACHE = 800;

  function detectImageContentType(buf: Buffer, headerCt: string): string | null {
    const ct = headerCt.split(';')[0].trim().toLowerCase();
    if (ct.startsWith('image/')) return ct;
    if (buf.length >= 4) {
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
      if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
      if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return 'image/x-icon';
      if (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        return 'image/webp';
      }
      const head = buf.subarray(0, 200).toString('utf8').trimStart();
      if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
    }
    return null;
  }

  function setLogoCache(key: string, entry: CachedLogoEntry) {
    if (logoCache.size >= MAX_LOGO_CACHE) {
      const oldest = logoCache.keys().next().value;
      if (oldest) logoCache.delete(oldest);
    }
    logoCache.set(key, entry);
  }

  app.get('/api/logo', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isSafePublicUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).end();
      return;
    }

    const cacheKey = safeUrl.toString();
    const cached = logoCache.get(cacheKey);
    if (cached) {
      const ttl = cached.ok ? LOGO_OK_TTL_MS : LOGO_FAIL_TTL_MS;
      if (Date.now() - cached.timestamp < ttl) {
        if (cached.ok && cached.buffer && cached.contentType) {
          res.setHeader('Content-Type', cached.contentType);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(cached.buffer);
          return;
        }
        res.status(404).end();
        return;
      }
      logoCache.delete(cacheKey);
    }

    let fetcher = pendingLogos.get(cacheKey);
    if (!fetcher) {
      fetcher = (async (): Promise<CachedLogoEntry> => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5500);
        try {
          const upstream = await fetch(cacheKey, {
            signal: controller.signal,
            redirect: 'follow',
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.8,*/*;q=0.5',
            },
          });
          clearTimeout(timeout);
          if (!upstream.ok) {
            return { timestamp: Date.now(), ok: false };
          }
          const arr = await upstream.arrayBuffer();
          if (arr.byteLength < 64 || arr.byteLength > 2 * 1024 * 1024) {
            return { timestamp: Date.now(), ok: false };
          }
          const buffer = Buffer.from(arr);
          const contentType = detectImageContentType(
            buffer,
            (upstream.headers.get('content-type') || '').toLowerCase()
          );
          if (!contentType) {
            return { timestamp: Date.now(), ok: false };
          }
          // Reject Imgur rate-limit / removed placeholder (34641 bytes)
          if (safeUrl.hostname.endsWith('imgur.com') && buffer.byteLength === 34641) {
            return { timestamp: Date.now(), ok: false };
          }
          return { timestamp: Date.now(), ok: true, contentType, buffer };
        } catch {
          clearTimeout(timeout);
          return { timestamp: Date.now(), ok: false };
        }
      })();
      pendingLogos.set(cacheKey, fetcher);
    }

    const result = await fetcher;
    pendingLogos.delete(cacheKey);
    setLogoCache(cacheKey, result);

    if (result.ok && result.buffer && result.contentType) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(result.buffer);
      return;
    }
    res.status(404).end();
  });

  app.get('/api/stream', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isSafePublicUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).send('Invalid stream URL');
      return;
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    const openUpstream = async (target: URL, depth = 0): Promise<Response | null> => {
      const upstream = await fetch(target.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TurkiyeRadyolariPWA/1.0',
          Accept: '*/*',
        },
      });
      if (!upstream.ok || !upstream.body) return null;

      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      if (
        depth < 2 &&
        (ct.includes('scpls') || ct.includes('mpegurl') || /\.(pls|m3u)(\?|$)/i.test(target.pathname))
      ) {
        const text = await upstream.text();
        const match = text.match(/https?:\/\/[^\s"'<>]+/i);
        if (match) {
          const nextSafe = isSafePublicUrl(match[0]);
          if (nextSafe) return openUpstream(nextSafe, depth + 1);
        }
        return null;
      }
      return upstream;
    };

    try {
      const upstream = await openUpstream(safeUrl);
      if (!upstream || !upstream.body) {
        res.status(502).send('Stream unavailable');
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      const pump = async () => {
        try {
          while (!controller.signal.aborted) {
            let chunkTimer: ReturnType<typeof setTimeout> | undefined;
            const readPromise = reader.read();
            const timeoutPromise = new Promise<{ value?: Uint8Array; done: boolean }>((_, reject) => {
              chunkTimer = setTimeout(() => reject(new Error('upstream-stall')), 10000);
            });

            let result: { value?: Uint8Array; done: boolean };
            try {
              result = await Promise.race([readPromise, timeoutPromise]);
            } finally {
              if (chunkTimer) clearTimeout(chunkTimer);
            }

            if (result.done) break;
            if (result.value) {
              const ok = res.write(result.value);
              if (!ok) {
                await new Promise<void>((resolve) => res.once('drain', resolve));
              }
            }
          }
        } catch {
          controller.abort();
        } finally {
          if (!res.writableEnded) res.end();
        }
      };
      await pump();
    } catch {
      if (!res.headersSent) {
        res.status(502).send('Stream connection failed');
      }
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
