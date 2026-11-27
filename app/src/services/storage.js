const STORAGE_KEY = 'smdb_state_v1';
const KEYS_STORAGE_KEY = 'smdb_api_keys_v1';
const CACHE_STORAGE_KEY = 'smdb_enrichment_cache_v1';

export const DEFAULT_STATE = {
  ratings: {}, // { [id]: { tier: 'loved'|'liked'|'okayish'|'disliked', ratedAt: number } }
  skipped: [], // string[] of skipped ids
  watchlist: [], // string[] of watchlisted ids
  customTitles: [], // user-added titles discovered via live TMDB search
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
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      ratings: state.ratings,
      skipped: state.skipped,
      watchlist: state.watchlist,
      customTitles: state.customTitles,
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
  const enrichmentCache =
    src.enrichmentCache && typeof src.enrichmentCache === 'object'
      ? src.enrichmentCache
      : null;

  return {
    state: { ratings, skipped, watchlist, customTitles },
    enrichmentCache,
  };
}

export function clearAllSmdbStorage() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CACHE_STORAGE_KEY);
}
