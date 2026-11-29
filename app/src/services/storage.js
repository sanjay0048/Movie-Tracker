const STORAGE_KEY = 'smdb_state_v1';
const KEYS_STORAGE_KEY = 'smdb_api_keys_v1';
const CACHE_STORAGE_KEY = 'smdb_enrichment_cache_v1';

export const STREAMING_APP_OPTIONS = [
  'Netflix',
  'Prime Video',
  'Apple TV+',
  'Disney+',
  'Max',
  'Hulu',
  'JioHotstar',
];

export const DEFAULT_STREAMING_APPS = ['Netflix', 'Prime Video'];

export function matchesMyStreamingApp(providerName = '', myApps = DEFAULT_STREAMING_APPS) {
  const lower = String(providerName || '').toLowerCase();
  if (!lower) return false;
  for (const app of myApps || []) {
    const a = app.toLowerCase();
    if (a === 'netflix' && lower.includes('netflix')) return true;
    if (a === 'prime video' && (lower.includes('prime video') || lower.includes('amazon'))) return true;
    if (a === 'apple tv+' && lower.includes('apple tv')) return true;
    if (a === 'disney+' && (lower.includes('disney') || lower.includes('hotstar'))) return true;
    if (a === 'jiohotstar' && (lower.includes('hotstar') || lower.includes('jiocinema'))) return true;
    if (a === 'max' && (lower === 'max' || lower.includes('hbo'))) return true;
    if (a === 'hulu' && lower.includes('hulu')) return true;
    if (lower.includes(a)) return true;
  }
  return false;
}

export const DEFAULT_STATE = {
  ratings: {}, // { [id]: { tier: 'loved'|'liked'|'okayish'|'disliked', ratedAt: number } }
  skipped: [], // string[] of skipped ids in Rate tab
  watchlist: [], // string[] of watchlisted ids
  customTitles: [], // user-added titles discovered via live TMDB/free search
  watchLater: {}, // { [id]: { returnAtStep: number, returnAtTime: number, count: number } }
  watchNextStep: 0, // monotonically increasing counter driving Watch Later roundtrips
  dismissed: [], // string[] of ids marked "Not For Me" on Watch Next
  nowWatchingId: null, // id currently selected via "Watch Now"
  refreshEpoch: 0, // increments each Refresh tap to rotate shelves & pull fresh TMDB batches
  cooledOnRefresh: {}, // { [id]: { returnAtEpoch: number, returnAtTime: number } }
  streamingApps: [...DEFAULT_STREAMING_APPS], // user's subscribed streaming services
};

export function loadAppState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      ratings: parsed.ratings && typeof parsed.ratings === 'object' ? parsed.ratings : {},
      skipped: Array.isArray(parsed.skipped) ? parsed.skipped : [],
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      customTitles: Array.isArray(parsed.customTitles) ? parsed.customTitles : [],
      watchLater:
        parsed.watchLater && typeof parsed.watchLater === 'object' ? parsed.watchLater : {},
      watchNextStep: typeof parsed.watchNextStep === 'number' ? parsed.watchNextStep : 0,
      dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : [],
      nowWatchingId: typeof parsed.nowWatchingId === 'string' ? parsed.nowWatchingId : null,
      refreshEpoch: typeof parsed.refreshEpoch === 'number' ? parsed.refreshEpoch : 0,
      cooledOnRefresh:
        parsed.cooledOnRefresh && typeof parsed.cooledOnRefresh === 'object'
          ? parsed.cooledOnRefresh
          : {},
      streamingApps: Array.isArray(parsed.streamingApps)
        ? parsed.streamingApps
        : [...DEFAULT_STREAMING_APPS],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveAppState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadApiKeys() {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE_KEY);
    if (!raw) return { tmdbKey: '', omdbKey: '' };
    const parsed = JSON.parse(raw);
    return {
      tmdbKey: typeof parsed.tmdbKey === 'string' ? parsed.tmdbKey.trim() : '',
      omdbKey: typeof parsed.omdbKey === 'string' ? parsed.omdbKey.trim() : '',
    };
  } catch {
    return { tmdbKey: '', omdbKey: '' };
  }
}

export function saveApiKeys(keys) {
  try {
    localStorage.setItem(
      KEYS_STORAGE_KEY,
      JSON.stringify({
        tmdbKey: (keys.tmdbKey || '').trim(),
        omdbKey: (keys.omdbKey || '').trim(),
      })
    );
  } catch {
    // Ignore
  }
}

export function loadEnrichmentCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveEnrichmentCache(cache) {
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore
  }
}

export function exportBackupJson(state, enrichmentCache) {
  const payload = {
    app: 'SMDB',
    version: 3,
    exportedAt: new Date().toISOString(),
    data: {
      ratings: state.ratings,
      skipped: state.skipped,
      watchlist: state.watchlist,
      customTitles: state.customTitles,
      watchLater: state.watchLater,
      watchNextStep: state.watchNextStep,
      dismissed: state.dismissed,
      nowWatchingId: state.nowWatchingId,
      refreshEpoch: state.refreshEpoch,
      cooledOnRefresh: state.cooledOnRefresh,
      streamingApps: state.streamingApps,
      enrichmentCache,
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `smdb-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(text) {
  const parsed = JSON.parse(text);
  const src = parsed?.data || parsed;
  if (!src || typeof src !== 'object') {
    throw new Error('Invalid SMDB backup format.');
  }
  const ratings = src.ratings && typeof src.ratings === 'object' ? src.ratings : {};
  const skipped = Array.isArray(src.skipped) ? src.skipped : [];
  const watchlist = Array.isArray(src.watchlist) ? src.watchlist : [];
  const customTitles = Array.isArray(src.customTitles) ? src.customTitles : [];
  const watchLater =
    src.watchLater && typeof src.watchLater === 'object' ? src.watchLater : {};
  const watchNextStep = typeof src.watchNextStep === 'number' ? src.watchNextStep : 0;
  const dismissed = Array.isArray(src.dismissed) ? src.dismissed : [];
  const nowWatchingId = typeof src.nowWatchingId === 'string' ? src.nowWatchingId : null;
  const refreshEpoch = typeof src.refreshEpoch === 'number' ? src.refreshEpoch : 0;
  const cooledOnRefresh =
    src.cooledOnRefresh && typeof src.cooledOnRefresh === 'object'
      ? src.cooledOnRefresh
      : {};
  const streamingApps = Array.isArray(src.streamingApps)
    ? src.streamingApps
    : [...DEFAULT_STREAMING_APPS];
  const enrichmentCache =
    src.enrichmentCache && typeof src.enrichmentCache === 'object'
      ? src.enrichmentCache
      : null;

  return {
    state: {
      ratings,
      skipped,
      watchlist,
      customTitles,
      watchLater,
      watchNextStep,
      dismissed,
      nowWatchingId,
      refreshEpoch,
      cooledOnRefresh,
      streamingApps,
    },
    enrichmentCache,
  };
}

export function clearAllSmdbStorage() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CACHE_STORAGE_KEY);
}
