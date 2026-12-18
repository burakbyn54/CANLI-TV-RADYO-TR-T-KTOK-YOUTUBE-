import type { CustomStationRecord, RadioStation, RawTvChannel, TvChannel } from '../types/radio';

export const PROVINCES = [
  'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya',
  'Ardahan', 'Artvin', 'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik',
  'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı', 'Çorum',
  'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan', 'Erzurum', 'Eskişehir',
  'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkari', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul',
  'İzmir', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kilis',
  'Kırıkkale', 'Kırklareli', 'Kırşehir', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa',
  'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye', 'Rize',
  'Sakarya', 'Samsun', 'Şanlıurfa', 'Siirt', 'Sinop', 'Sivas', 'Şırnak', 'Tekirdağ',
  'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak',
];

export const GENRES = [
  { id: 'all', label: 'Tüm türler' },
  { id: 'pop', label: 'Pop' },
  { id: 'rock', label: 'Rock' },
  { id: 'haber', label: 'Haber' },
  { id: 'arabesk', label: 'Arabesk' },
  { id: 'türkü', label: 'Türkü' },
  { id: 'slow', label: 'Slow' },
  { id: 'rap', label: 'Rap' },
  { id: 'klasik', label: 'Klasik' },
  { id: 'elektronik', label: 'Elektronik' },
] as const;

const fold = (t: string): string =>
  String(t || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const PROVINCE_TABLE = PROVINCES.map((p) => ({ p, k: fold(p) }));
const PROVINCE_ALIAS: Record<string, string> = {
  afyon: 'Afyonkarahisar',
  maras: 'Kahramanmaraş',
  'k maras': 'Kahramanmaraş',
  urfa: 'Şanlıurfa',
  antep: 'Gaziantep',
  icel: 'Mersin',
  izmit: 'Kocaeli',
  adapazari: 'Sakarya',
};

export function normCity(stateRaw: string, nameRaw: string): string {
  const st = fold(stateRaw);
  if (st) {
    const hit = PROVINCE_TABLE.find(
      (t) => st === t.k || st.startsWith(t.k + ' ') || st.endsWith(' ' + t.k) || st.includes(' ' + t.k + ' ')
    );
    if (hit) return hit.p;
    if (PROVINCE_ALIAS[st]) return PROVINCE_ALIAS[st];
  }
  const nm = ' ' + fold(nameRaw) + ' ';
  const hit = PROVINCE_TABLE.find((t) => t.k.length >= 4 && nm.includes(' ' + t.k + ' '));
  if (hit) return hit.p;
  for (const a of Object.keys(PROVINCE_ALIAS)) {
    if (nm.includes(' ' + a + ' ')) return PROVINCE_ALIAS[a];
  }
  return '';
}

const UPPER_ACRONYMS = new Set(['FM', 'TRT', 'NTV', 'TV', 'TGRT', 'KTU', 'ODTÜ', 'ODTU', 'DJ', 'XL', 'HT', 'TSR', 'VOT', 'LP', 'A']);

function cleanStationDisplayName(raw: string): string {
  let s = String(raw || '')
    .trim()
    .replace(/^[\s([]*\d{2,3}\s*[.,]\s*\d{1,2}\s*(mhz|fm)?\s*[)\]]*\s*[-–—:|]*\s*/i, '')
    .replace(/\s*[-–—:|]*\s*\d{2,3}\s*[.,]\s*\d{1,2}\s*(mhz|fm)?\s*$/i, '')
    .replace(/^[\s([]*\d{2,3}\s*[)\]]\s*[-–—:|]*\s*/, '')
    .replace(/\b\d+\s*kbps\b/gi, '')
    .replace(/\b(mp3|aac\+?|hq|hd)\b/gi, '')
    .replace(/\s+(32|48|56|64|96|112|128|160|192|256|320)$/i, '')
    .replace(/\s+[.,\-–—:|]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  s = s.replace(/power\s*t[uü]rk/gi, 'Power Türk');
  return s;
}

function formatDisplayTitle(raw: string): string {
  const s = cleanStationDisplayName(raw);
  if (!s) return '';
  const isAllUpper = s === s.toLocaleUpperCase('tr-TR') && /[A-ZÇĞİÖŞÜ]/.test(s);
  const isAllLower = s === s.toLocaleLowerCase('tr-TR') && /[a-zçğıöşü]/.test(s);

  return s
    .split(' ')
    .map((word) => {
      if (!word) return word;
      const upper = word.toLocaleUpperCase('tr-TR');
      if (UPPER_ACRONYMS.has(upper)) return upper;
      if (isAllUpper || isAllLower || word === word.toLocaleLowerCase('tr-TR')) {
        const lower = word.toLocaleLowerCase('tr-TR');
        return lower.charAt(0).toLocaleUpperCase('tr-TR') + lower.slice(1);
      }
      return word;
    })
    .join(' ')
    .trim();
}

function foldAscii(t: string): string {
  return String(t || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

function stationDedupKey(rawName: string): string {
  const cleaned = foldAscii(cleanStationDisplayName(rawName))
    .replace(/\bnumber\s+one\b/g, 'number1')
    .replace(/\bradio\b/g, 'radyo')
    .replace(/\b(turkey|turkiye|tr|canli|live|official|resmi|yayini|yayin)\b/g, ' ')
    .replace(/['’`"]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const core = tokens.filter((tok, idx) => {
    if (tokens.length <= 1) return true;
    if (tok === 'radyo') return false;
    if (tok === 'fm' && idx === tokens.length - 1) return false;
    return true;
  });

  return (core.length > 0 ? core : tokens).join('');
}

function displayNameScore(raw: string, formatted: string): number {
  let score = 0;
  const orig = raw.trim();
  const isAllUpper = orig === orig.toLocaleUpperCase('tr-TR') && /[A-ZÇĞİÖŞÜ]/.test(orig);
  const isAllLower = orig === orig.toLocaleLowerCase('tr-TR') && /[a-zçğıöşü]/.test(orig);
  if (!isAllUpper && !isAllLower) score += 4;
  if (/[çğıöşüÇĞİÖŞÜ]/.test(formatted)) score += 3;
  if (formatted.includes(' ')) score += 2;
  if (!/\b(turkey|türkiye|turkiye|kbps)\b/i.test(orig)) score += 2;
  return score;
}

function isBlockedBroadcast(name: string, id = '', url = ''): boolean {
  const meta = `${name} ${id}`.toLocaleLowerCase('tr-TR');
  const rawUrl = String(url || '').toLowerCase();

  if (/\btjk\b|tjktv|\btay\s*tv\b|\bat\s*yar[ıi][şs]|hipodrom|horse\s*racing|tjk\.org/i.test(`${meta} ${rawUrl}`)) {
    return true;
  }

  if (
    /\bbein\b|beinsports|\btivibu\b|\bs\s*sport\b|ssport|\bsmart\s*spor\b|\bd[\s-]*smart\b|\bexxen\b|\btabii\s*spor\b|\blig\s*tv\b|\btod\b|\beurosport\b|\bnba\s*tv\b|\bufc\b|moviesmart|dizismart|sinema\s*tv|sinematv|\bfx\b|bbc\s*(earth|first)|\bbaby\s*tv\b|babytv|disney\s*jr|national\s*geographic|nat\s*geo|viasat|da\s*vinci/i.test(
      meta
    )
  ) {
    return true;
  }

  if (
    /raw\.githubusercontent\.com|gist\.github|filbox|vavoo|alwaysdata\.net|andro\.|androstream|mangeinde4|omxx\.net|ayakkabiparti|workers\.dev|parsa-tv|selcuk|taraftarium|inattv|trgoals|canlimac|justintv|macizle|:\d{4,5}\/play\/a[0-9a-z]+/i.test(
      rawUrl
    )
  ) {
    return true;
  }

  return false;
}

export function normalizeStations(
  rawData: Partial<RadioStation>[],
  customRecords: CustomStationRecord[]
): RadioStation[] {
  const cleanedList: (RadioStation & { _rawName: string })[] = rawData
    .filter(
      (s) =>
        typeof s.url_resolved === 'string' &&
        /^https?:\/\//i.test(s.url_resolved) &&
        !isBlockedBroadcast(String(s.name || ''), String(s.stationuuid || ''), s.url_resolved)
    )
    .map((s) => {
      const rawName = String(s.name || '').trim();
      const formatted = formatDisplayTitle(rawName) || rawName;
      return {
        stationuuid: String(s.stationuuid || ''),
        name: formatted,
        _rawName: rawName,
        url_resolved: String(s.url_resolved || ''),
        favicon: sanitizeFavicon(s.favicon),
        homepage: String(s.homepage || ''),
        tags: String(s.tags || ''),
        bitrate: Number(s.bitrate) || 0,
        codec: String(s.codec || ''),
        state: normCity(String(s.state || ''), formatted),
        clickcount: Number(s.clickcount) || 0,
        votes: Number(s.votes) || 0,
      };
    });

  const normUrl = (s: RadioStation) =>
    s.url_resolved.toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/+$/, '');

  const isBetterStream = (a: RadioStation, b: RadioStation) => {
    if (a.bitrate !== b.bitrate) return a.bitrate > b.bitrate;
    const aHttps = a.url_resolved.startsWith('https://') ? 1 : 0;
    const bHttps = b.url_resolved.startsWith('https://') ? 1 : 0;
    if (aHttps !== bHttps) return aHttps > bHttps;
    if (a.clickcount !== b.clickcount) return a.clickcount > b.clickcount;
    return a.votes > b.votes;
  };

  const mergeMetadata = (
    winner: RadioStation & { _rawName?: string },
    loser: RadioStation & { _rawName?: string }
  ): RadioStation & { _rawName?: string } => {
    const winScore = displayNameScore(winner._rawName || winner.name, winner.name);
    const loseScore = displayNameScore(loser._rawName || loser.name, loser.name);
    const primaryFav = winner.favicon || loser.favicon;
    const altFavs = Array.from(
      new Set([
        ...(winner._altFavicons || []),
        ...(loser._altFavicons || []),
        winner.favicon,
        loser.favicon,
      ].filter((u): u is string => Boolean(u && u !== primaryFav)))
    ).slice(0, 4);

    return {
      ...winner,
      name: loseScore > winScore ? loser.name : winner.name,
      _rawName: loseScore > winScore ? loser._rawName : winner._rawName,
      favicon: primaryFav,
      _altFavicons: altFavs.length > 0 ? altFavs : undefined,
      homepage: winner.homepage || loser.homepage,
      tags: winner.tags || loser.tags,
      state: winner.state || loser.state,
      clickcount: Math.max(winner.clickcount, loser.clickcount),
      votes: Math.max(winner.votes, loser.votes),
    };
  };

  const altMap: Record<string, string[]> = {};
  const byName = new Map<string, RadioStation & { _rawName?: string }>();

  for (const s of cleanedList) {
    const key = stationDedupKey(s._rawName || s.name);
    if (!key) continue;
    (altMap[key] = altMap[key] || []).push(s.url_resolved);
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, s);
    } else if (isBetterStream(s, prev)) {
      byName.set(key, mergeMetadata(s, prev));
    } else {
      byName.set(key, mergeMetadata(prev, s));
    }
  }

  const byUrl = new Map<string, RadioStation & { _rawName?: string }>();
  for (const s of byName.values()) {
    const key = normUrl(s);
    const prev = byUrl.get(key);
    if (!prev) {
      byUrl.set(key, s);
    } else if (isBetterStream(s, prev)) {
      byUrl.set(key, mergeMetadata(s, prev));
    } else {
      byUrl.set(key, mergeMetadata(prev, s));
    }
  }

  let merged: RadioStation[] = Array.from(byUrl.values()).map(({ _rawName: _ignored, ...rest }) => rest);

  const seenUrls = new Set(merged.map(normUrl));
  const customStations: RadioStation[] = customRecords.map((c) => ({
    stationuuid: c.id,
    name: c.name,
    url_resolved: c.url,
    favicon: c.logo || '',
    homepage: '',
    tags: c.tags || '',
    state: c.city || '',
    bitrate: 0,
    clickcount: 0,
    votes: 0,
    codec: '',
    _custom: true,
  }));

  for (const c of customStations) {
    const u = normUrl(c);
    if (!seenUrls.has(u)) {
      seenUrls.add(u);
      merged.push(c);
    }
  }

  const byDisplay = new Map<string, RadioStation>();
  for (const s of merged) {
    const k = stationDedupKey(s.name) || s.name.trim().toLocaleLowerCase('tr-TR');
    if (!k) continue;
    const prev = byDisplay.get(k);
    if (!prev) {
      byDisplay.set(k, s);
    } else if (s._custom && !prev._custom) {
      byDisplay.set(k, mergeMetadata(s, prev));
    } else if (!prev._custom && isBetterStream(s, prev)) {
      byDisplay.set(k, mergeMetadata(s, prev));
    } else if (!prev._custom) {
      byDisplay.set(k, mergeMetadata(prev, s));
    }
  }

  merged = Array.from(byDisplay.values());
  for (const s of merged) {
    const key = stationDedupKey(s.name);
    s._alts = Array.from(new Set((altMap[key] || []).filter((u) => u !== s.url_resolved))).slice(0, 4);
    const clean = s.name.trim().replace(/^[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]+/, '');
    s._key = clean || s.name;
    const f = s._key.charAt(0).toLocaleUpperCase('tr-TR');
    s._letter = /[A-ZÇĞİÖŞÜ]/.test(f) ? f : '#';
  }

  merged.sort((a, b) => {
    if (a._letter === '#' && b._letter !== '#') return 1;
    if (b._letter === '#' && a._letter !== '#') return -1;
    return (a._key || '').localeCompare(b._key || '', 'tr', { sensitivity: 'base', numeric: true });
  });

  return merged;
}

const TILE_COLORS = ['#2d6a4f', '#1d4e89', '#7b2cbf', '#b5651d', '#9d174d', '#0f766e', '#c2410c', '#4338ca'];

export function getStationHue(name: string): number {
  let hash = 0;
  for (const ch of name || '') {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return hash % 360;
}

export function getStationColor(name: string): string {
  let hash = 0;
  for (const ch of name || '') {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return TILE_COLORS[hash % TILE_COLORS.length];
}

export function tileDataUrl(name: string): string {
  const letter = ((name || '?').trim().charAt(0).toLocaleUpperCase('tr-TR') || '?').replace(/[<>&"']/g, '');
  const color = getStationColor(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="${color}"/><text x="64" y="86" font-family="Plus Jakarta Sans,-apple-system,Helvetica,Arial,sans-serif" font-size="64" font-weight="800" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

export function getStationMonogram(name: string): string {
  const cleaned = String(name || '')
    .replace(/^\d{2,3}[.,]\d{1,2}\s*/, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0].charAt(0);
    const second = words[1].charAt(0);
    return `${first}${second}`.toLocaleUpperCase('tr-TR');
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  }
  return 'FM';
}

export function isWhiteLogoHint(url: string): boolean {
  return /(logowhite|white[-_]?logo|beyaz|inverse|negatif)/i.test(url || '');
}

const BLOCKED_FAVICON_HOSTS =
  /(^|\.)(ui-avatars\.com|i\.karnavalcdn\.com|api\.karnaval\.com|turkuvazradyolar\.com|demo\.radyoviva\.com\.tr|oetpai\.fra1\.digitaloceanspaces\.com|radyotvonline\.(com|net)|yayindakiler\.com|liderhost\.com\.tr|netyayin\.net|streamtheworld\.com|zeno\.fm|turkhosted\.com|sinirsizhost\.com|radyositesihazir\.com|radyotelekom\.com\.tr|netmedya\.net|ozelip\.com|ercdn\.net|yayin\.com\.tr|instagram\.com|facebook\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|tiktok\.com|t\.me|linktr\.ee|radyodinle\.(com|one)|canliradyodinle\.(com|fm)|canlikurtceradyodinle\.com|radyodinletv\.com|radyo\.in)$/i;

const STREAM_URL_RE = /\.(mp3|aac|aacp|m3u8|pls|ogg|wav|flac)(\?|#|$)|\/(stream|chunklist|playlist|listen)(\/|\?|;|$)|;stream/i;

function sanitizeFavicon(raw: unknown): string {
  let f = String(raw ?? '')
    .trim()
    .replace(/&amp;/g, '&')
    .split(/["'<>]/)[0]
    .trim();
  if (!f || f === 'null' || f === 'undefined') return '';
  if (f.startsWith('//')) f = 'https:' + f;
  if (!/^https?:\/\//i.test(f)) return '';
  if (STREAM_URL_RE.test(f)) return '';
  try {
    const u = new URL(f);
    if (/i\.tmgrup\.com\.tr$/i.test(u.hostname) && /\/apara\//i.test(u.pathname)) {
      return '';
    }
    if (BLOCKED_FAVICON_HOSTS.test(u.hostname)) {
      if (
        /\/favicon\.ico$/i.test(u.pathname) ||
        /ui-avatars\.com|i\.karnavalcdn\.com|api\.karnaval\.com|turkuvazradyolar\.com|demo\.radyoviva\.com\.tr|oetpai\.fra1\.digitaloceanspaces\.com/i.test(
          u.hostname
        )
      ) {
        return '';
      }
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return '';
    if (u.port && u.port !== '443' && u.port !== '80') return '';
    return f;
  } catch {
    return '';
  }
}

function getHomepageLogoHost(homepage: string): string | null {
  const raw = String(homepage || '').trim();
  if (!raw || raw === 'null' || raw === 'undefined') return null;
  if (STREAM_URL_RE.test(raw)) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return null;
    if (u.port && u.port !== '443' && u.port !== '80') return null;
    if (BLOCKED_FAVICON_HOSTS.test(u.hostname)) return null;
    return u.hostname;
  } catch {
    return null;
  }
}

const TV_LOGO_CDN = 'https://cdn.jsdelivr.net/gh/tv-logo/tv-logos@main/countries';

const KNOWN_STATION_LOGOS: [RegExp, string][] = [
  [/\bsuper\s*fm\b/, 'https://mediacdns.karnaval.com/media/station_media/2/logos/android_default_logo.png'],
  [/\bjoy\s*turk\b/, 'https://mediacdns.karnaval.com/media/station_media/4/logos/android_default_logo.png'],
  [/\bjoy\s*fm\b/, 'https://mediacdns.karnaval.com/media/station_media/3/logos/android_default_logo.png'],
  [/\bmetro\s*fm\b/, 'https://mediacdns.karnaval.com/media/station_media/1/logos/android_default_logo.png'],
  [/\bvirgin\b/, 'https://mediacdns.karnaval.com/media/station_media/5/logos/android_default_logo.png'],
  [/\bpop\s*90\b/, 'https://mediacdns.karnaval.com/media/station_media/6/logos/android_default_logo.png'],
  [/\bfenomen\b/, 'https://cdn.radyofenomen.com/image/200x200/u/Channels/v2/logo_20.png'],
  [/\bpower\s*(fm|turk|pop|love|xl|deep|dance|dans|r\s*b|smooth|greek|italia)?\b/, 'https://www.powerapp.com.tr/i/favicov2/apple-icon-120x120.png?v=817'],
  [/\bkral\s*fm\b/, 'https://cdn1.kralmuzik.com.tr/media/content/19-05/17/kralfm.png'],
  [/\bkral\s*(pop|turk)\b/, 'https://www.kralmuzik.com.tr/app/themes/kral/assets/images/kralmuzik_logo.png?v=2'],
  [/\bslow\s*turk\b/, 'https://www.slowturk.com.tr/images/android-icon-192x192.png'],
  [/\balem\s*fm\b/, 'https://www.alemfm.com/assets/img/alemfm-apple-touch-icon.png'],
  [/\bbaba\s*radyo\b/, 'https://www.babaradyo.com/wp-content/uploads/2025/01/cropped-baba-radyo-23-180x180.png'],
  [/\bradyo\s*7\b/, 'https://cdn.kanal7.com/radyo7//application/assets/home/common/images/apple-touch-icon-114x114.png'],
  [/\bvoyage\b/, 'https://www.radyovoyage.com/media/rdwlpzdt/voyage_dunya-poz.png'],
  [/\bakra\b/, 'https://akra.media/apple-touch-icon.png'],
  [/\bshow\s*radyo\b/, 'https://i.showradyo.com.tr/2/96/96/images/2025/07/28/show-radyo-logo-siyah-kare-1080x1080-3FlYmzPm.jpg'],
  [/\bbest\s*fm\b/, 'https://www.google.com/s2/favicons?domain=bestfm.com.tr&sz=128'],
  [/\bradyo\s*d\b/, 'https://www.google.com/s2/favicons?domain=radyod.com&sz=128'],
  [/\bkafa\s*radyo\b/, 'https://www.google.com/s2/favicons?domain=kafaradyo.com&sz=128'],
  [/\b(a\s*haber|ahaber)\b/, `${TV_LOGO_CDN}/turkey/a-haber-tr.png`],
  [/\ba\s*news\b/, `${TV_LOGO_CDN}/turkey/a-news-tr.png`],
  [/\b(a\s*spor|aspor)\b/, `${TV_LOGO_CDN}/turkey/a-spor-tr.png`],
  [/\ba\s*para\b/, `${TV_LOGO_CDN}/turkey/a-para-tr.png`],
  [/\bhaber\s*turk\b|\bhaberturk\b/, `${TV_LOGO_CDN}/turkey/haberturk-tr.png`],
  [/\bbloomberg\s*ht(?:\s*radyo)?\b|\bbloomberghtradyo\b/, `${TV_LOGO_CDN}/turkey/bloomberg-ht-tr.png`],
  [/\b24\s*radyo\b|\b24\s*tv\b/, `${TV_LOGO_CDN}/turkey/24-tr.png`],
  [/\bulke\s*(radyo|tv)\b/, `${TV_LOGO_CDN}/turkey/ulke-tv-tr.png`],
  [/\bulusal\s*(radyo|kanal|tv)\b/, `${TV_LOGO_CDN}/turkey/ulusal-tv-tr.png`],
  [/\bhalk\s*tv\b/, `${TV_LOGO_CDN}/turkey/halk-tv-tr.png`],
  [/\btv\s*100\b|\btv100\b/, `${TV_LOGO_CDN}/turkey/tv100-tr.png`],
  [/\bhaber\s*global\b/, `${TV_LOGO_CDN}/turkey/haber-global-tr.png`],
  [/\btele\s*1\b|\btele1\b/, `${TV_LOGO_CDN}/turkey/tele1-tr.png`],
  [/\bkrt\b/, `${TV_LOGO_CDN}/turkey/krt-tr.png`],
  [/\btvnet\b/, `${TV_LOGO_CDN}/turkey/tvnet-tr.png`],
  [/\bekoturk\b/, `${TV_LOGO_CDN}/turkey/ekoturk-tr.png`],
  [/\b(rs\s*fm|sputnik)\b/, 'https://cdn.img.anlatilaninotesi.com.tr/i/favicon/favicon-192x192.png'],
  [/\bmeteorolojinin\s*sesi\b/, 'https://www.google.com/s2/favicons?domain=mgm.gov.tr&sz=128'],
  [/\bsuleymanli\s*haber\b/, 'https://www.google.com/s2/favicons?domain=suleymanlihaber.com&sz=128'],
  [/\beregli\s*fm\b/, 'https://www.google.com/s2/favicons?domain=ereglifm.com.tr&sz=128'],
  [/\bradyo\s*turkuvaz\b|\bturkuvaz\s*radyo\b/, 'https://www.google.com/s2/favicons?domain=turkuvazradyolar.com&sz=128'],
  [/\bnumber\s*(1|one)\b/, 'https://www.google.com/s2/favicons?domain=numberone.com.tr&sz=128'],
  [/\bradyo\s*viva\b/, 'https://www.google.com/s2/favicons?domain=radyoviva.com.tr&sz=128'],
  [/\bntv\s*radyo\b|\bntv\b/, `${TV_LOGO_CDN}/turkey/ntv-tr.png`],
  [/\bcnn\s*turk\b/, `${TV_LOGO_CDN}/turkey/cnn-turk-tr.png`],
  [/\btgrt\b/, `${TV_LOGO_CDN}/turkey/tgrt-haber-tr.png`],
  [/\bht\s*spor\b/, 'https://www.htspor.com/images/manifest/social-share-logo.png'],
  [/\blig\s*radyo\b/, 'https://www.google.com/s2/favicons?domain=ligradyo.com.tr&sz=128'],
  [/\bradyo\s*spor\b/, 'https://www.google.com/s2/favicons?domain=radyospor.com&sz=128'],
  [/\bdream\s*turk\b/, `${TV_LOGO_CDN}/turkey/dream-turk-tr.png`],
  [/\bradyo\s*45\s*lik\b|\bradyo\s*45lik\b/, 'https://www.google.com/s2/favicons?domain=radyo45lik.com&sz=128'],
  [/\bradyo\s*eksen\b/, 'https://www.google.com/s2/favicons?domain=radyoeksen.com&sz=128'],
  [/\bradyo\s*alaturka\b/, 'https://www.google.com/s2/favicons?domain=radyoalaturka.com.tr&sz=128'],
  [/\bradyo\s*2000\b/, 'https://www.google.com/s2/favicons?domain=radyo2000.com.tr&sz=128'],
  [/\bdiyanet\s*cocuk\b/, 'https://yt3.googleusercontent.com/OkhMbUwo56Jm7oj5pay7v5yZwTnHaTR4auIvxzAFmr4m7NTsLbmDVcsaoUWBz6i_jUTcw_RZ=s160-c-k-c0x00ffffff-no-rj'],
  [/\bdiyanet\b/, `${TV_LOGO_CDN}/turkey/diyanet-tv-tr.png`],
  [/\bdost\s*fm\b/, `${TV_LOGO_CDN}/turkey/dost-tv-tr.png`],
  [/\bbizim\s*radyo\b/, 'https://bizimradyo.com/icons/icon-512.png'],
  [/\blalegul\b/, `${TV_LOGO_CDN}/turkey/lalegul-tv-tr.png`],
  [/\berkam\b/, 'https://www.google.com/s2/favicons?domain=erkamradyo.com&sz=128'],
  [/\bsemerkand\b/, `${TV_LOGO_CDN}/turkey/semerkand-tv-tr.png`],
  [/\bradyo\s*ekin\b/, 'https://www.google.com/s2/favicons?domain=ekinradyo.com&sz=128'],
  [/\bpal\s*nostalji\b/, 'https://www.google.com/s2/favicons?domain=palnostalji.com&sz=128'],
  [/\bpal\s*(fm|station|doga|dance)?\b/, 'https://ik.imagekit.io/eywz9hvpg/pal/media/site_settings/favicon.ico'],
  [/\btrt\s*radyo\s*1\b/, `${TV_LOGO_CDN}/turkey/trt-1-tr.png`],
  [/\btrt\s*(radyo\s*haber|haber\s*radyo|haber)\b/, `${TV_LOGO_CDN}/turkey/trt-haber-tr.png`],
  [/\btrt\s*spor\b/, `${TV_LOGO_CDN}/turkey/trt-spor-tr.png`],
  [/\btrt\s*radyo\s*3\b|\btrt\s*3\b/, `${TV_LOGO_CDN}/turkey/trt-3-tr.png`],
  [/\btrt\s*(radyo\s*)?arabi\b/, `${TV_LOGO_CDN}/turkey/trt-arabi-tr.png`],
  [/\btrt\s*(fm|turku|nagme|radyo|kurdi|memleketim|tsr|world|vot|kent|gap|antalya|trabzon|erzurum|cukurova)?\b/, 'https://www.google.com/s2/favicons?domain=trtdinle.com&sz=128'],
  [/\bseymen\b/, 'https://www.google.com/s2/favicons?domain=radyoseymen.com.tr&sz=128'],
  [/\bdamar\s*t[uü]rk\b/, '/assets/aistudio/IMG_0402_7e38f2d8.png'],
];

function getKnownStationLogo(name: string): string | null {
  const key = foldAscii(name).replace(/[^a-z0-9]+/g, ' ').trim();
  for (const [re, url] of KNOWN_STATION_LOGOS) {
    if (re.test(key)) return url;
  }
  return null;
}

const PREFER_PROXY_HOST_RE =
  /(^|\.)(google\.com|wikimedia\.org|wikia\.nocookie\.net|gstatic\.com)$/i;

export function getLogoSources(station: RadioStation): string[] {
  const out: string[] = [];
  const pushUnique = (u: string | null | undefined) => {
    if (u && !out.includes(u)) out.push(u);
  };
  const addWithProxy = (rawUrl: string | null | undefined) => {
    if (!rawUrl) return;
    if (rawUrl.startsWith('/') || rawUrl.startsWith('data:')) {
      pushUnique(rawUrl);
      return;
    }
    if (rawUrl.startsWith('http://')) {
      pushUnique(`/api/logo?url=${encodeURIComponent(rawUrl)}`);
      return;
    }
    try {
      const parsed = new URL(rawUrl);
      const proxied = `/api/logo?url=${encodeURIComponent(rawUrl)}`;
      if (PREFER_PROXY_HOST_RE.test(parsed.hostname)) {
        pushUnique(proxied);
        pushUnique(rawUrl);
      } else {
        pushUnique(rawUrl);
        pushUnique(proxied);
      }
    } catch {
      pushUnique(rawUrl);
    }
  };

  const known = getKnownStationLogo(station.name);
  let fav = sanitizeFavicon(station.favicon);

  // Filter out generic directory site favicons (e.g. canliradyodinle, radyodinle) that don't match the station
  if (fav && /(canliradyodinle|radyodinle|radyodinletv|canlikurtceradyodinle)/i.test(fav)) {
    const nameSlug = foldAscii(station.name).replace(/[^a-z0-9]/g, '');
    const favSlug = foldAscii(fav);
    if (!nameSlug || (!favSlug.includes(nameSlug) && !nameSlug.includes(favSlug.slice(0, 5)))) {
      fav = '';
    }
  }

  const lowTrustFav =
    !fav ||
    isWhiteLogoHint(fav) ||
    /encrypted-tbn0\.gstatic\.com|trtkurdi\.com\.tr\/favicon\.ico|wikia\.nocookie\.net|wikimedia\.org|fbcdn\.net|imgur\.com|canliradyodinle|radyodinle\.one/i.test(
      fav
    );

  if (known && lowTrustFav) {
    addWithProxy(known);
    addWithProxy(fav);
  } else {
    addWithProxy(fav);
    addWithProxy(known);
  }

  if (Array.isArray(station._altFavicons)) {
    for (const altRaw of station._altFavicons) {
      const alt = sanitizeFavicon(altRaw);
      if (alt) addWithProxy(alt);
    }
  }

  const host = getHomepageLogoHost(station.homepage);
  if (host && !/(canliradyodinle|radyodinle|radyodinletv|canlikurtceradyodinle)/i.test(host)) {
    addWithProxy(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`);
  }

  return out;
}

const KNOWN_TV_LOGOS: [RegExp, string][] = [
  // News / Haber & Business channels
  [/\btrt\s*haber\b/, `${TV_LOGO_CDN}/turkey/trt-haber-tr.png`],
  [/\btrt\s*world\b/, `${TV_LOGO_CDN}/turkey/trt-world-tr.png`],
  [/\bcnn\s*turk\b/, `${TV_LOGO_CDN}/turkey/cnn-turk-tr.png`],
  [/\bntv\b/, `${TV_LOGO_CDN}/turkey/ntv-tr.png`],
  [/\bhaber\s*turk\b|\bhaberturk\b/, `${TV_LOGO_CDN}/turkey/haberturk-tr.png`],
  [/\ba\s*haber\b|\bahaber\b/, `${TV_LOGO_CDN}/turkey/a-haber-tr.png`],
  [/\ba\s*news\b/, `${TV_LOGO_CDN}/turkey/a-news-tr.png`],
  [/\ba\s*para\b/, `${TV_LOGO_CDN}/turkey/a-para-tr.png`],
  [/\btgrt\s*haber\b/, `${TV_LOGO_CDN}/turkey/tgrt-haber-tr.png`],
  [/\bhaber\s*global\b/, `${TV_LOGO_CDN}/turkey/haber-global-tr.png`],
  [/\btv\s*100\b|\btv100\b/, `${TV_LOGO_CDN}/turkey/tv100-tr.png`],
  [/\bhalk\s*tv\b/, `${TV_LOGO_CDN}/turkey/halk-tv-tr.png`],
  [/\bsozcu\b/, 'https://yt3.googleusercontent.com/_HznzWrS2cMaKa8Jp_uZhzWt7-25ijH7pZlXq45D9vapjDu5DRsh9uu0vfa2NH2Iayw5yxhaDQ=s160-c-k-c0x00ffffff-no-rj'],
  [/\btele\s*1\b|\btele1\b/, `${TV_LOGO_CDN}/turkey/tele1-tr.png`],
  [/\bkrt\b/, `${TV_LOGO_CDN}/turkey/krt-tr.png`],
  [/\b24\s*tv\b|^24$/, `${TV_LOGO_CDN}/turkey/24-tr.png`],
  [/\b360\b/, `${TV_LOGO_CDN}/turkey/360-tr.png`],
  [/\bulke\s*tv\b/, `${TV_LOGO_CDN}/turkey/ulke-tv-tr.png`],
  [/\btvnet\b/, `${TV_LOGO_CDN}/turkey/tvnet-tr.png`],
  [/\bbloomberg\s*ht\b/, `${TV_LOGO_CDN}/turkey/bloomberg-ht-tr.png`],
  [/\bekoturk\b/, `${TV_LOGO_CDN}/turkey/ekoturk-tr.png`],
  [/\bbenguturk\b|\bbengu\s*turk\b/, `${TV_LOGO_CDN}/turkey/bengu-turk-tr.png`],
  [/\bulusal\b/, `${TV_LOGO_CDN}/turkey/ulusal-tv-tr.png`],
  [/\bflash\s*haber\b/, `${TV_LOGO_CDN}/turkey/flash-tv-tr.png`],
  [/\bturk\s*haber\b|\bturkhaber\b/, `${TV_LOGO_CDN}/turkey/turk-haber-tr.png`],
  [/\bdha\b/, 'https://yt3.googleusercontent.com/1euixwzuw3SPrG5zG7cgSfAm6Mua3k82zuurExodMMxqHKcZ0cj7szqXwITCVE5Icv6u_zzgHQ=s160-c-k-c0x00ffffff-no-rj'],
  [/\bhaber\s*61\b|\bhaber61\b/, 'https://yt3.googleusercontent.com/ytc/AIdro_mGwAI6v_eqKwz1nJj6Aq8rAQcj6l9ZN8KgZlgLjlU2MQ=s160-c-k-c0x00ffffff-no-rj'],
  [/\bolay\s*turk\b|\bolayturk\b/, 'https://yt3.googleusercontent.com/6n_b4ut2zSi5D-UU_D4RZaWEUh7E_9Sr1j7Tc-WlkNbRLKEowHHu2BLDIg77aSzpo50-qKyQIMY=s160-c-k-c0x00ffffff-no-rj'],
  [/\blife\s*tv\b/, 'https://www.google.com/s2/favicons?domain=lifetv.com.tr&sz=128'],
  [/\bcnbc\s*e\b/, `${TV_LOGO_CDN}/turkey/cnbc-e-tr.png`],
  [/\btbmm\s*tv\b/, `${TV_LOGO_CDN}/turkey/tbmm-tv-tr.png`],
  [/\bbbn\s*turk\b/, `${TV_LOGO_CDN}/turkey/bbn-turk-tr.png`],
  [/\bgzt\b/, 'https://yt3.googleusercontent.com/alRMPmISGIMK39eH2pNqsbx9n9KN41cCPNX_nJcYgan0XTz2jnUCBpnmhi1rZ0OB2Ip-qEQNsg=s160-c-k-c0x00ffffff-no-rj'],
  [/\bbeit?n\s*sports\s*haber\b|\bbein\s*sports\s*haber\b/, `${TV_LOGO_CDN}/turkey/bein-sports-haber-tr.png`],
  [/\balmahriah\b/, 'https://www.google.com/s2/favicons?domain=almahriah.net&sz=128'],
  [/\belsharq\b/, 'https://www.google.com/s2/favicons?domain=elsharq.tv&sz=128'],
  [/\bmekameleen\b/, 'https://www.google.com/s2/favicons?domain=mekameleen.tv&sz=128'],

  // Major National & General TV
  [/\btrt\s*1\b/, `${TV_LOGO_CDN}/turkey/trt-1-tr.png`],
  [/\btrt\s*2\b/, `${TV_LOGO_CDN}/turkey/trt-2-tr.png`],
  [/\btrt\s*3\b/, `${TV_LOGO_CDN}/turkey/trt-3-tr.png`],
  [/\btrt\s*4k\b/, `${TV_LOGO_CDN}/turkey/trt-4k-tr.png`],
  [/\btrt\s*avaz\b/, `${TV_LOGO_CDN}/turkey/trt-avaz-tr.png`],
  [/\btrt\s*belgesel\b/, `${TV_LOGO_CDN}/turkey/trt-belgesel-tr.png`],
  [/\btrt\s*diyanet\s*cocuk\b/, 'https://yt3.googleusercontent.com/OkhMbUwo56Jm7oj5pay7v5yZwTnHaTR4auIvxzAFmr4m7NTsLbmDVcsaoUWBz6i_jUTcw_RZ=s160-c-k-c0x00ffffff-no-rj'],
  [/\btrt\s*cocuk\b/, `${TV_LOGO_CDN}/turkey/trt-cocuk-tr.png`],
  [/\btrt\s*eba\s*ilkokul\b/, `${TV_LOGO_CDN}/turkey/eba-tv-ilkokul-tr.png`],
  [/\btrt\s*eba\s*lise\b/, `${TV_LOGO_CDN}/turkey/eba-tv-lise-tr.png`],
  [/\btrt\s*eba\b/, `${TV_LOGO_CDN}/turkey/eba-tv-ortaokul-tr.png`],
  [/\btrt\s*genc\b/, `${TV_LOGO_CDN}/turkey/trt-gen%C3%A7-tr.png`],
  [/\btrt\s*kurdi\b/, `${TV_LOGO_CDN}/turkey/trt-kurdi-tr.png`],
  [/\btrt\s*muzik\b/, `${TV_LOGO_CDN}/turkey/trt-muzik-tr.png`],
  [/\btrt\s*spor\s*yildiz\b/, `${TV_LOGO_CDN}/turkey/trt-spor-yildiz-tr.png`],
  [/\btrt\s*spor\b/, `${TV_LOGO_CDN}/turkey/trt-spor-tr.png`],
  [/\btrt\s*turk\b/, `${TV_LOGO_CDN}/turkey/trt-turk-tr.png`],
  [/\batv\s*avrupa\b/, `${TV_LOGO_CDN}/turkey/atv-avrupa-tr.png`],
  [/\ba2\s*tv\b|\ba2tv\b/, `${TV_LOGO_CDN}/turkey/a2-tr.png`],
  [/\batv\b/, `${TV_LOGO_CDN}/turkey/atv-tr.png`],
  [/\beuro\s*d\b/, `${TV_LOGO_CDN}/turkey/euro-d-tr.png`],
  [/\bkanal\s*d\b/, `${TV_LOGO_CDN}/turkey/kanal-d-tr.png`],
  [/\beuro\s*star\b|\beurostar\b/, `${TV_LOGO_CDN}/turkey/euro-star-tr.png`],
  [/\bstar\s*tv\b/, `${TV_LOGO_CDN}/turkey/star-tv-tr.png`],
  [/\bshow\s*turk\b/, `${TV_LOGO_CDN}/turkey/show-turk-tr.png`],
  [/\bshow\s*tv\b/, `${TV_LOGO_CDN}/turkey/show-tr.png`],
  [/\bnow\b/, `${TV_LOGO_CDN}/turkey/now-tr.png`],
  [/\btv\s*8\s*5\b|\btv8\s*5\b/, `${TV_LOGO_CDN}/turkey/tv85-tr.png`],
  [/\btv\s*8\b|\btv8\b/, `${TV_LOGO_CDN}/turkey/tv8-tr.png`],
  [/\bkanal\s*7\s*avrupa\b/, `${TV_LOGO_CDN}/turkey/kanal-7-avrupa-tr.png`],
  [/\bkanal\s*7\b/, `${TV_LOGO_CDN}/turkey/kanal-7-tr.png`],
  [/\bteve\s*2\b|\bteve2\b/, `${TV_LOGO_CDN}/turkey/teve2-tr.png`],
  [/\bbeyaz\s*tv\b/, `${TV_LOGO_CDN}/turkey/beyaz-tv-tr.png`],
  [/\bturksat\b/, 'https://yt3.googleusercontent.com/GX1PdD6wAqnvpLJI-rFDMKgDMzYkLXBljxMGhGPYLQf7VJyyzyeR7NxNrKiUMouIf9Mol0hTsg=s160-c-k-c0x00ffffff-no-rj'],

  // Sports
  [/\ba\s*spor\b/, `${TV_LOGO_CDN}/turkey/a-spor-tr.png`],
  [/\bfb\s*tv\b|\bfenerbahce\b/, `${TV_LOGO_CDN}/turkey/fenerbahce-tv-tr.png`],
  [/\bgs\s*tv\b|\bgalatasaray\b/, `${TV_LOGO_CDN}/turkey/galatasaray-tv-tr.png`],

  // Kids, Documentary & International
  [/\bminika\s*cocuk\b/, `${TV_LOGO_CDN}/turkey/minika-cocuk-tr.png`],
  [/\bminika\s*go\b/, `${TV_LOGO_CDN}/turkey/minika-go-tr.png`],
  [/\bcartoon\s*network\b/, `${TV_LOGO_CDN}/international/cartoon-network-int.png`],
  [/\bspacetoon\b/, 'https://yt3.googleusercontent.com/knDDnWJt22bqiRhPom9zWh-4nL3tfbNEIak1J89AuTRxp1VD6hNemkSCsuU7fU2BmiLScUasUw=s160-c-k-c0x00ffffff-no-rj'],
  [/\bzarok\s*tv\b/, `${TV_LOGO_CDN}/turkey/zarok-tv-tr.png`],
  [/\bdmax\b/, `${TV_LOGO_CDN}/germany/dmax-de.png`],
  [/\btlc\b/, `${TV_LOGO_CDN}/international/tlc-int.png`],
  [/\btgrt\s*belgesel\b/, `${TV_LOGO_CDN}/turkey/tgrt-belgesel-tr.png`],
  [/\byaban\b/, `${TV_LOGO_CDN}/turkey/yaban-tr.png`],

  // Music
  [/\bdream\s*turk\b/, `${TV_LOGO_CDN}/turkey/dream-turk-tr.png`],
  [/\bkral\s*pop\b/, `${TV_LOGO_CDN}/turkey/kral-pop-tr.png`],
  [/\bkral\s*tv\b/, `${TV_LOGO_CDN}/turkey/kral-tv-tr.png`],
  [/\bpowerturk\s*tv\b/, `${TV_LOGO_CDN}/turkey/powerturk-tr.png`],
  [/\bpower\s*tv\b/, `${TV_LOGO_CDN}/turkey/power-tv-tr.png`],
  [/\bpower\s*(turk|love|dance)\b/, 'https://www.powerapp.com.tr/i/favicov2/apple-icon-120x120.png?v=817'],
  [/\bnumber\s*1\s*ask\b/, `${TV_LOGO_CDN}/turkey/nr1-ask-tr.png`],
  [/\bnumber\s*1\s*damar\b/, `${TV_LOGO_CDN}/turkey/nr1-damar-tr.png`],
  [/\bnumber\s*1\s*dance\b/, `${TV_LOGO_CDN}/turkey/nr1-dance-tr.png`],
  [/\bnumber\s*1\s*turk\b/, `${TV_LOGO_CDN}/turkey/nr1-turk-tr.png`],
  [/\bnumber\s*1\b/, `${TV_LOGO_CDN}/turkey/nr1-tr.png`],
  [/\byol\s*tv\b/, `${TV_LOGO_CDN}/turkey/yol-tv-tr.png`],

  // Religious
  [/\bdiyanet\s*tv\b/, `${TV_LOGO_CDN}/turkey/diyanet-tv-tr.png`],
  [/\bdiyar\s*tv\b/, `${TV_LOGO_CDN}/turkey/diyar-tv-tr.png`],
  [/\bdost\s*tv\b/, `${TV_LOGO_CDN}/turkey/dost-tv-tr.png`],
  [/\blalegul\s*tv\b/, `${TV_LOGO_CDN}/turkey/lalegul-tv-tr.png`],
  [/\bsemerkand\s*tv\b/, `${TV_LOGO_CDN}/turkey/semerkand-tv-tr.png`],
  [/\bvav\s*tv\b/, `${TV_LOGO_CDN}/turkey/vav-tv-tr.png`],
  [/\bsat\s*7\s*turk\b/, `${TV_LOGO_CDN}/turkey/sat7-turk-tr.png`],
  [/\bon\s*4\s*tv\b|\bon4\s*tv\b/, `${TV_LOGO_CDN}/turkey/on4-tv-tr.png`],
  [/\bthaqalayn\b/, 'https://www.google.com/s2/favicons?domain=thaqalayn.tv&sz=128'],
  [/\bal\s*rafidain\b/, 'https://www.google.com/s2/favicons?domain=alrafidain.tv&sz=128'],

  // Regional, Cinema & Thematic Turkish channels
  [/\bagro\s*tv\b/, `${TV_LOGO_CDN}/turkey/agro-tv-tr.png`],
  [/\baksu\s*tv\b/, `${TV_LOGO_CDN}/turkey/aksu-tv-tr.png`],
  [/\baltas\s*tv\b/, `${TV_LOGO_CDN}/turkey/altas-tv-tr.png`],
  [/\bbrtv\b/, `${TV_LOGO_CDN}/turkey/brtv-tr.png`],
  [/\bcay\s*tv\b/, `${TV_LOGO_CDN}/turkey/cay-tv-tr.png`],
  [/\bciftci\s*tv\b/, `${TV_LOGO_CDN}/turkey/ciftci-tv-tr.png`],
  [/\bedessa\s*tv\b/, `${TV_LOGO_CDN}/turkey/edessa-tv-tr.png`],
  [/\bes\s*tv\b/, `${TV_LOGO_CDN}/turkey/es-tv-tr.png`],
  [/\bguneydogu\s*tv\b/, `${TV_LOGO_CDN}/turkey/guneydogu-tv-tr.png`],
  [/\bkanal\s*3\b/, `${TV_LOGO_CDN}/turkey/kanal3-tr.png`],
  [/\bkanal\s*15\b/, `${TV_LOGO_CDN}/turkey/kanal-15-tr.png`],
  [/\bkanal\s*23\b/, `${TV_LOGO_CDN}/turkey/kanal-23-tr.png`],
  [/\bkanal\s*26\b/, `${TV_LOGO_CDN}/turkey/kanal-26-tr.png`],
  [/\bkanal\s*33\b/, `${TV_LOGO_CDN}/turkey/kanal-33-tr.png`],
  [/\bkanal\s*42\b/, `${TV_LOGO_CDN}/turkey/kanal-42-tr.png`],
  [/\bkanal\s*58\b/, `${TV_LOGO_CDN}/turkey/kanal-58-tr.png`],
  [/\bkanal\s*firat\b/, `${TV_LOGO_CDN}/turkey/kanal-firat-tr.png`],
  [/\bkanal\s*v\b/, `${TV_LOGO_CDN}/turkey/kanal-v-tr.png`],
  [/\bkent\s*turk\b/, `${TV_LOGO_CDN}/turkey/kent-turk-tr.png`],
  [/\bkocaeli\s*tv\b/, `${TV_LOGO_CDN}/turkey/kocaeli-tv-tr.png`],
  [/\bline\s*tv\b/, `${TV_LOGO_CDN}/turkey/line-tv-tr.png`],
  [/\bmavi\s*karadeniz\b|\bmavikaradeniz\b/, `${TV_LOGO_CDN}/turkey/mavi-karadeniz-tr.png`],
  [/\bmercan\s*tv\b/, `${TV_LOGO_CDN}/turkey/mercan-tv-tr.png`],
  [/\btempo\s*tv\b/, `${TV_LOGO_CDN}/turkey/tempo-tv-tr.png`],
  [/\btivi\s*6\b|\btivi6\b/, `${TV_LOGO_CDN}/turkey/tivi6-tr.png`],
  [/\btv\s*den\b/, `${TV_LOGO_CDN}/turkey/tv-den-tr.png`],
  [/\btv\s*1\b|\btv1\b/, `${TV_LOGO_CDN}/turkey/tv1-tr.png`],
  [/\btv\s*4\b|\btv4\b/, `${TV_LOGO_CDN}/turkey/tv4-tr.png`],
  [/\btv\s*52\b|\btv52\b/, `${TV_LOGO_CDN}/turkey/tv52-tr.png`],
  [/\btv\s*264\b|\btv264\b/, `${TV_LOGO_CDN}/turkey/tv264-tr.png`],
  [/\bmeltem\s*tv\b/, 'https://yt3.googleusercontent.com/eMIcu6v6cddCN3-ZWrWNwzNNmi82g_YONDdHoDpw1BBfwszOuBtO-YN2eAkgVivkbK0-qzZJ=s160-c-k-c0x00ffffff-no-rj'],
  [/\bbursa\s*tv\b/, 'https://www.google.com/s2/favicons?domain=bursatv.com.tr&sz=128'],
  [/\bertv\b/, 'https://www.google.com/s2/favicons?domain=ertv.com.tr&sz=128'],
  [/\bkanal\s*32\b/, 'https://www.google.com/s2/favicons?domain=kanal32.com.tr&sz=128'],
  [/\btv\s*41\b|\btv41\b/, 'https://www.google.com/s2/favicons?domain=tv41.com.tr&sz=128'],
  [/\bkay\s*tv\b/, 'https://www.google.com/s2/favicons?domain=kaytv.com.tr&sz=128'],
  [/\bkanal\s*12\b/, 'https://www.google.com/s2/favicons?domain=kanal12.tv&sz=128'],
  [/\bkanal\s*34\b/, 'https://www.google.com/s2/favicons?domain=kanal34.com&sz=128'],
  [/\balanya\s*posta\b/, 'https://www.google.com/s2/favicons?domain=alanyapostatv.com&sz=128'],
  [/\bdeniz\s*postasi\b/, 'https://www.google.com/s2/favicons?domain=denizpostasi.com&sz=128'],
  [/\bhunat\s*tv\b/, 'https://www.google.com/s2/favicons?domain=hunattv.com&sz=128'],
  [/\berzurum\s*web\s*tv\b/, 'https://www.google.com/s2/favicons?domain=erzurumwebtv.com&sz=128'],
  [/\bcekmekoy\s*tv\b/, 'https://www.google.com/s2/favicons?domain=cekmekoy.bel.tr&sz=128'],
  [/\bbric\s*ve\s*satranc\b/, 'https://www.google.com/s2/favicons?domain=tsf.org.tr&sz=128'],
  [/\bmturk\s*tv\b/, 'https://www.google.com/s2/favicons?domain=mturktv.com&sz=128'],
  [/\burfa\s*natik\b/, 'https://www.google.com/s2/favicons?domain=urfanatik.com&sz=128'],
  [/\b4u\s*tv\b/, 'https://www.google.com/s2/favicons?domain=4utv.tv&sz=128'],
  [/\bpersiana\b/, 'https://www.google.com/s2/favicons?domain=persianagroup.tv&sz=128'],
  [/\bton\s*tv\b/, 'https://www.google.com/s2/favicons?domain=tontv.com.tr&sz=128'],
  [/\bkanal\s*hayat\b/, 'https://www.google.com/s2/favicons?domain=kanalhayat.tv&sz=128'],
];

function getKnownTvLogo(name: string): string | null {
  const key = foldAscii(name).replace(/[^a-z0-9]+/g, ' ').trim();
  for (const [re, url] of KNOWN_TV_LOGOS) {
    if (re.test(key)) return url;
  }
  return null;
}

export function getTvLogoSources(channel: TvChannel): string[] {
  const out: string[] = [];
  const pushUnique = (u: string | null | undefined) => {
    if (u && !out.includes(u)) out.push(u);
  };
  const addWithProxy = (rawUrl: string | null | undefined) => {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) return;
    if (trimmed.startsWith('/') || trimmed.startsWith('data:')) {
      pushUnique(trimmed);
      return;
    }
    const proxied = `/api/logo?url=${encodeURIComponent(trimmed)}`;
    // Never load raw i.imgur.com directly in the browser because deleted/rate-limited images return a 34641B placeholder image
    if (/imgur\.com/i.test(trimmed)) {
      pushUnique(proxied);
      return;
    }
    if (trimmed.startsWith('http://')) {
      pushUnique(proxied);
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (PREFER_PROXY_HOST_RE.test(parsed.hostname)) {
        pushUnique(proxied);
        pushUnique(trimmed);
      } else {
        pushUnique(trimmed);
        pushUnique(proxied);
      }
    } catch {
      pushUnique(trimmed);
    }
  };

  const known = getKnownTvLogo(channel.name);
  const raw = (channel.logo || '').trim();
  const lowTrustRaw =
    !raw ||
    /imgur\.com|wikimedia\.org|dsmart\.com\.tr|dosttv\.com|ibb\.co/i.test(raw);

  if (known && lowTrustRaw) {
    addWithProxy(known);
    addWithProxy(raw);
  } else {
    addWithProxy(raw);
    addWithProxy(known);
  }

  return out;
}

export function isHlsStreamUrl(rawUrl: string): boolean {
  return /\.m3u8(\?|#|$)|\/playlist\.m3u8|\/chunklist|\/chunks\.m3u8/i.test(rawUrl || '');
}

export function getPlayableUrl(rawUrl: string, forceProxy = false): string {
  const isHls = isHlsStreamUrl(rawUrl);
  if (isHls) {
    if (forceProxy || /^http:\/\//i.test(rawUrl)) {
      return `/api/hls?url=${encodeURIComponent(rawUrl)}`;
    }
    return rawUrl;
  }
  const isPlaylist = /\.(pls|m3u)(\?|#|$)/i.test(rawUrl);
  if (forceProxy || isPlaylist || /^http:\/\//i.test(rawUrl)) {
    return `/api/stream?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} sa ${m} dk`;
  if (m > 0) return `${m} dk`;
  return `${seconds} sn`;
}

export const TV_CATEGORIES = [
  { id: 'all', label: 'Tüm kanallar' },
  { id: 'genel', label: 'Ulusal & Genel' },
  { id: 'haber', label: 'Haber' },
  { id: 'spor', label: 'Spor' },
  { id: 'sinema', label: 'Dizi & Sinema' },
  { id: 'belgesel', label: 'Belgesel' },
  { id: 'cocuk', label: 'Çocuk' },
  { id: 'muzik', label: 'Müzik' },
  { id: 'ekonomi', label: 'Ekonomi' },
  { id: 'eglence', label: 'Eğlence & Kültür' },
  { id: 'dini', label: 'Dini' },
] as const;

export function mapTvGroupToCategory(rawGroup: string): { category: string; categoryLabel: string } {
  const tokens = String(rawGroup || '')
    .toLowerCase()
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const t of tokens) {
    if (t === 'news') return { category: 'haber', categoryLabel: 'Haber' };
    if (t === 'sports') return { category: 'spor', categoryLabel: 'Spor' };
    if (t === 'documentary') return { category: 'belgesel', categoryLabel: 'Belgesel' };
    if (t === 'kids' || t === 'animation') return { category: 'cocuk', categoryLabel: 'Çocuk' };
    if (t === 'movies' || t === 'series') return { category: 'sinema', categoryLabel: 'Dizi & Sinema' };
    if (t === 'music') return { category: 'muzik', categoryLabel: 'Müzik' };
    if (t === 'business') return { category: 'ekonomi', categoryLabel: 'Ekonomi' };
    if (t === 'religious') return { category: 'dini', categoryLabel: 'Dini' };
    if (
      t === 'entertainment' ||
      t === 'lifestyle' ||
      t === 'culture' ||
      t === 'education' ||
      t === 'travel' ||
      t === 'outdoor'
    ) {
      return { category: 'eglence', categoryLabel: 'Eğlence & Kültür' };
    }
  }
  return { category: 'genel', categoryLabel: 'Ulusal & Genel' };
}

export function normalizeTvChannels(rawChannels: Partial<RawTvChannel>[]): TvChannel[] {
  const out: TvChannel[] = [];
  const seen = new Set<string>();
  for (const c of rawChannels) {
    const id = String(c.id || '').trim();
    const name = String(c.name || '').trim();
    const url = String(c.url || '').trim();
    if (!id || !name || !/^https?:\/\//i.test(url)) continue;
    if (isBlockedBroadcast(name, id, url)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const { category, categoryLabel } = mapTvGroupToCategory(String(c.group || ''));
    const rawLogo = String(c.logo || '').trim();
    const logo = rawLogo.startsWith('http://')
      ? `/api/logo?url=${encodeURIComponent(rawLogo)}`
      : rawLogo;
    out.push({
      id,
      name,
      url,
      logo,
      category,
      categoryLabel,
      quality: String(c.quality || ''),
      geoBlocked: Boolean(c.geoBlocked),
      not247: Boolean(c.not247),
      alts: Array.isArray(c.alts)
        ? c.alts.filter((u): u is string => typeof u === 'string' && !isBlockedBroadcast(name, id, u))
        : [],
    });
  }
  return out;
}

export function parseTvM3uFallback(m3uText: string): RawTvChannel[] {
  const lines = m3uText.split(/\r?\n/);
  const list: RawTvChannel[] = [];
  let pending = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      pending = line;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (pending && /^https?:\/\//i.test(line)) {
      const commaIdx = pending.lastIndexOf(',');
      const titleRaw = commaIdx >= 0 ? pending.slice(commaIdx + 1).trim() : '';
      const qMatch = /\((\d{3,4}p)\)/i.exec(titleRaw);
      const cleanName = titleRaw
        .replace(/\((\d{3,4}p|Turkiye|Türkiye)\)/gi, '')
        .replace(/\[(Geo-blocked|Not 24\/7)\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const idMatch = /tvg-id="([^"]*)"/i.exec(pending);
      const logoMatch = /tvg-logo="([^"]*)"/i.exec(pending);
      const groupMatch = /group-title="([^"]*)"/i.exec(pending);
      const idVal = idMatch?.[1]?.trim() || `tv-${list.length + 1}`;
      if (cleanName && !isBlockedBroadcast(cleanName, idVal, line)) {
        list.push({
          id: idVal,
          name: cleanName,
          url: line,
          logo: logoMatch?.[1]?.trim() || '',
          group: groupMatch?.[1]?.trim() || 'General',
          quality: qMatch?.[1] || '',
          geoBlocked: /\[Geo-blocked\]/i.test(titleRaw),
          not247: /\[Not 24\/7\]/i.test(titleRaw),
        });
      }
      pending = '';
    } else {
      pending = '';
    }
  }
  return list;
}

