import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Film, Tv, User, Undo2 } from 'lucide-react';
import { CURATED_CATALOG } from './data/catalog';
import { buildTasteProfile, scoreItem } from './engine/tasteEngine';
import {
  clearAllSmdbStorage,
  DEFAULT_STATE,
  exportBackupJson,
  loadApiKeys,
  loadAppState,
  loadEnrichmentCache,
  parseBackupJson,
  saveApiKeys,
  saveAppState,
  saveEnrichmentCache,
} from './services/storage';
import {
  fetchTmdbHollywoodFeed,
  fetchTmdbHollywoodWave,
} from './services/liveApis';
import RateTab from './components/RateTab';
import DiscoverTab from './components/DiscoverTab';
import ProfileTab from './components/ProfileTab';
import DetailSheet from './components/DetailSheet';

function normalizeKey(item) {
  return `${item.type}:${(item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}:${item.year || ''}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('rate');
  const [state, setState] = useState(() => loadAppState());
  const [apiKeys, setApiKeys] = useState(() => loadApiKeys());
  const [enrichmentCache, setEnrichmentCache] = useState(() => loadEnrichmentCache());
  const [selectedId, setSelectedId] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [toast, setToast] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Track next TMDB page per media/genre feed
  const tmdbPagesRef = useRef({ movie: 3, series: 3 });
  const autoExpandedRef = useRef(false);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((text, withUndo = false) => {
    setToast({ text, withUndo });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  // Persist app state on change
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  // Persist enrichment cache on change
  useEffect(() => {
    saveEnrichmentCache(enrichmentCache);
  }, [enrichmentCache]);

  // Detect PWA standalone mode and install prompt
  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsStandalone(standalone);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      showToast('SMDB installed on your home screen!');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [showToast]);

  // Merge curated Hollywood catalog + live TMDB discovered Hollywood titles (deduped) + enrichment
  const catalog = useMemo(() => {
    const mergeWithPatch = (item, patch) => {
      if (!patch) return item;
      const merged = { ...item, ...patch };
      if (item.posterUrl) {
        merged.posterUrl = item.posterUrl;
        if (patch.posterUrl && patch.posterUrl !== item.posterUrl) {
          merged.backupPosterUrl = patch.posterUrl;
        }
      } else if (patch.posterUrl) {
        merged.posterUrl = patch.posterUrl;
      }
      return merged;
    };

    const byId = new Map();
    const seenKeys = new Set();

    for (const item of CURATED_CATALOG) {
      byId.set(item.id, mergeWithPatch(item, enrichmentCache[item.id]));
      seenKeys.add(normalizeKey(item));
    }

    for (const custom of state.customTitles || []) {
      // Enforce Hollywood-only focus on live-discovered custom titles
      if (custom.language && custom.language !== 'Hollywood') continue;
      const k = normalizeKey(custom);
      if (!byId.has(custom.id) && !seenKeys.has(k)) {
        byId.set(custom.id, mergeWithPatch(custom, enrichmentCache[custom.id]));
        seenKeys.add(k);
      }
    }

    return Array.from(byId.values());
  }, [state.customTitles, enrichmentCache]);

  const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);

  // Append live TMDB Hollywood titles cleanly into customTitles (deduplicated, capped at 500)
  const mergeLiveTitles = useCallback((incoming = []) => {
    if (!incoming || incoming.length === 0) return 0;
    let addedCount = 0;
    setState((prev) => {
      const existingIds = new Set([
        ...CURATED_CATALOG.map((c) => c.id),
        ...(prev.customTitles || []).map((c) => c.id),
      ]);
      const existingKeys = new Set([
        ...CURATED_CATALOG.map(normalizeKey),
        ...(prev.customTitles || []).map(normalizeKey),
      ]);

      const fresh = [];
      for (const item of incoming) {
        if (item.language && item.language !== 'Hollywood') continue;
        const key = normalizeKey(item);
        if (!existingIds.has(item.id) && !existingKeys.has(key)) {
          existingIds.add(item.id);
          existingKeys.add(key);
          fresh.push(item);
        }
      }
      addedCount = fresh.length;
      if (fresh.length === 0) return prev;
      return {
        ...prev,
        customTitles: [...(prev.customTitles || []), ...fresh].slice(0, 500),
      };
    });
    return addedCount;
  }, []);

  // Automatically expand Hollywood library from TMDB once a TMDB key is configured
  const handleExpandHollywoodWave = useCallback(
    async (explicitKey) => {
      const key = (explicitKey ?? apiKeys.tmdbKey ?? '').trim();
      if (!key || loadingMore) return;
      setLoadingMore(true);
      try {
        const wave = await fetchTmdbHollywoodWave(key);
        const added = mergeLiveTitles(wave);
        if (added > 0) {
          showToast(`+${added} live Hollywood titles loaded from TMDB`);
        } else {
          showToast('Your Hollywood TMDB library is up to date');
        }
      } catch {
        showToast('Could not reach TMDB right now');
      } finally {
        setLoadingMore(false);
      }
    },
    [apiKeys.tmdbKey, loadingMore, mergeLiveTitles, showToast]
  );

  useEffect(() => {
    if (!apiKeys.tmdbKey || autoExpandedRef.current) return;
    if ((state.customTitles || []).length >= 60) {
      autoExpandedRef.current = true;
      return;
    }
    autoExpandedRef.current = true;
    handleExpandHollywoodWave(apiKeys.tmdbKey);
  }, [apiKeys.tmdbKey, state.customTitles, handleExpandHollywoodWave]);

  // On-demand pagination: Load More Hollywood Movies or Series from TMDB
  const handleLoadMoreFromTmdb = useCallback(
    async (mediaType, genre = 'All') => {
      if (!apiKeys.tmdbKey || loadingMore) return;
      setLoadingMore(true);
      try {
        const pageKey = genre !== 'All' ? `${mediaType}:${genre}` : mediaType;
        const nextPage = tmdbPagesRef.current[pageKey] || (genre !== 'All' ? 1 : 3);
        tmdbPagesRef.current[pageKey] = nextPage + 1;

        const mode = nextPage % 2 === 0 ? 'top_rated' : 'popular';
        const batch = await fetchTmdbHollywoodFeed(mediaType, nextPage, apiKeys.tmdbKey, {
          genre,
          mode,
        });
        const added = mergeLiveTitles(batch);
        if (added > 0) {
          showToast(
            `+${added} ${genre !== 'All' ? `${genre} ` : ''}Hollywood ${
              mediaType === 'series' ? 'series' : 'movies'
            } added`
          );
        } else {
          showToast('No new unique titles on that page — tap again for next page');
        }
      } catch {
        showToast('Could not load more from TMDB');
      } finally {
        setLoadingMore(false);
      }
    },
    [apiKeys.tmdbKey, loadingMore, mergeLiveTitles, showToast]
  );

  // Dynamic Taste DNA profile
  const profile = useMemo(
    () => buildTasteProfile(catalog, state.ratings),
    [catalog, state.ratings]
  );

  const ensureCustomTitle = useCallback((item) => {
    if (!item || !item.isLiveResult) return;
    setState((prev) => {
      if ((prev.customTitles || []).some((c) => c.id === item.id)) return prev;
      return {
        ...prev,
        customTitles: [item, ...(prev.customTitles || [])],
      };
    });
  }, []);

  const handleRate = useCallback(
    (item, tier) => {
      if (!item) return;
      const prevEntry = state.ratings[item.id] || null;
      const prevSkipped = state.skipped.includes(item.id);

      setUndoStack((prev) => [
        ...prev.slice(-24),
        { kind: 'rate', id: item.id, title: item.title, prevEntry, prevSkipped },
      ]);

      setState((prev) => {
        const nextCustom =
          item.isLiveResult && !(prev.customTitles || []).some((c) => c.id === item.id)
            ? [item, ...(prev.customTitles || [])]
            : prev.customTitles;
        return {
          ...prev,
          customTitles: nextCustom,
          ratings: {
            ...prev.ratings,
            [item.id]: { tier, ratedAt: Date.now() },
          },
          skipped: prev.skipped.filter((sid) => sid !== item.id),
        };
      });

      const labelMap = {
        loved: 'Loved',
        liked: 'Liked',
        okayish: 'Okayish',
        disliked: 'Disliked',
      };
      showToast(`${labelMap[tier]} · ${item.title}`, true);
    },
    [state.ratings, state.skipped, showToast]
  );

  const handleClearRating = useCallback(
    (id) => {
      const item = catalogMap.get(id);
      const prevEntry = state.ratings[id] || null;
      if (!prevEntry) return;
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { kind: 'rate', id, title: item?.title || 'Title', prevEntry, prevSkipped: false },
      ]);
      setState((prev) => {
        const nextRatings = { ...prev.ratings };
        delete nextRatings[id];
        return { ...prev, ratings: nextRatings };
      });
      showToast('Rating cleared', true);
    },
    [catalogMap, state.ratings, showToast]
  );

  const handleSkip = useCallback(
    (item) => {
      if (!item) return;
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { kind: 'skip', id: item.id, title: item.title },
      ]);
      setState((prev) => ({
        ...prev,
        skipped: prev.skipped.includes(item.id)
          ? prev.skipped
          : [...prev.skipped, item.id],
      }));
      showToast(`Skipped · ${item.title}`, true);
    },
    [showToast]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setState((curr) => {
        if (last.kind === 'skip') {
          return {
            ...curr,
            skipped: curr.skipped.filter((sid) => sid !== last.id),
          };
        }
        const nextRatings = { ...curr.ratings };
        if (last.prevEntry) {
          nextRatings[last.id] = last.prevEntry;
        } else {
          delete nextRatings[last.id];
        }
        const nextSkipped = last.prevSkipped
          ? curr.skipped.includes(last.id)
            ? curr.skipped
            : [...curr.skipped, last.id]
          : curr.skipped.filter((sid) => sid !== last.id);
        return {
          ...curr,
          ratings: nextRatings,
          skipped: nextSkipped,
        };
      });
      showToast(`Undid · ${last.title}`);
      return prev.slice(0, -1);
    });
  }, [showToast]);

  const handleResetSkipped = useCallback(() => {
    setState((prev) => ({ ...prev, skipped: [] }));
    showToast('Skipped titles restored to Rate queue');
  }, [showToast]);

  const handleToggleWatchlist = useCallback(
    (item) => {
      if (!item) return;
      ensureCustomTitle(item);
      setState((prev) => {
        const exists = prev.watchlist.includes(item.id);
        const nextList = exists
          ? prev.watchlist.filter((id) => id !== item.id)
          : [item.id, ...prev.watchlist];
        showToast(exists ? 'Removed from Watchlist' : `Saved to Watchlist · ${item.title}`);
        return { ...prev, watchlist: nextList };
      });
    },
    [ensureCustomTitle, showToast]
  );

  const handleSaveKeys = useCallback((nextKeys) => {
    setApiKeys(nextKeys);
    saveApiKeys(nextKeys);
    if (nextKeys.tmdbKey) {
      autoExpandedRef.current = false;
    }
  }, []);

  const handleApplyEnrichment = useCallback((id, patch) => {
    setEnrichmentCache((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), ...patch },
    }));
  }, []);

  const handleBatchEnrichment = useCallback((nextCache) => {
    setEnrichmentCache(nextCache);
  }, []);

  const handleExportBackup = useCallback(() => {
    exportBackupJson(state, enrichmentCache);
    showToast('SMDB backup downloaded');
  }, [state, enrichmentCache, showToast]);

  const handleImportBackup = useCallback(
    (jsonText) => {
      const parsed = parseBackupJson(jsonText);
      setState(parsed.state);
      if (parsed.enrichmentCache) {
        setEnrichmentCache((prev) => ({ ...prev, ...parsed.enrichmentCache }));
      }
      setUndoStack([]);
      showToast('Backup restored successfully');
    },
    [showToast]
  );

  const handleResetAll = useCallback(() => {
    clearAllSmdbStorage();
    setState({ ...DEFAULT_STATE });
    setEnrichmentCache({});
    setUndoStack([]);
    showToast('All ratings & watchlist cleared');
  }, [showToast]);

  const handleTriggerInstall = useCallback(async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const selectedItem = selectedId ? catalogMap.get(selectedId) || null : null;
  const selectedScore = useMemo(() => {
    if (!selectedItem) return { matchPct: 85, reason: '' };
    return scoreItem(selectedItem, profile, state.ratings);
  }, [selectedItem, profile, state.ratings]);

  const handleSelectTitle = useCallback(
    (item) => {
      if (!item) return;
      ensureCustomTitle(item);
      setSelectedId(item.id);
    },
    [ensureCustomTitle]
  );

  const switchTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  return (
    <div className="app-shell">
      {/* Top OLED Header */}
      <header className="top-bar">
        <div className="top-bar__inner">
          <button
            type="button"
            className="brand-lockup"
            onClick={() => switchTab('rate')}
            aria-label="SMDB Home"
          >
            <span className="smdb-badge">SMDB</span>
            <span className="brand-tagline">Hollywood Cinema</span>
          </button>

          <div className="top-bar__meta">
            <span className="rated-counter-pill" title="Titles rated in your Taste DNA">
              <span className="gold-dot" aria-hidden="true" />
              <span>{profile.totalRated} rated</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="main-content">
        {activeTab === 'rate' && (
          <RateTab
            catalog={catalog}
            ratings={state.ratings}
            skipped={state.skipped}
            profile={profile}
            apiKeys={apiKeys}
            canUndo={undoStack.length > 0}
            loadingMore={loadingMore}
            onRate={handleRate}
            onSkip={handleSkip}
            onUndo={handleUndo}
            onResetSkipped={handleResetSkipped}
            onSelectTitle={handleSelectTitle}
            onNavigateTab={switchTab}
            onLoadMoreFromTmdb={handleLoadMoreFromTmdb}
          />
        )}

        {activeTab === 'movies' && (
          <DiscoverTab
            key="movies-tab"
            mediaType="movie"
            catalog={catalog}
            ratings={state.ratings}
            watchlist={state.watchlist}
            profile={profile}
            apiKeys={apiKeys}
            loadingMore={loadingMore}
            onSelectTitle={handleSelectTitle}
            onToggleWatchlist={handleToggleWatchlist}
            onAddLiveTitle={ensureCustomTitle}
            onLoadMoreFromTmdb={handleLoadMoreFromTmdb}
          />
        )}

        {activeTab === 'series' && (
          <DiscoverTab
            key="series-tab"
            mediaType="series"
            catalog={catalog}
            ratings={state.ratings}
            watchlist={state.watchlist}
            profile={profile}
            apiKeys={apiKeys}
            loadingMore={loadingMore}
            onSelectTitle={handleSelectTitle}
            onToggleWatchlist={handleToggleWatchlist}
            onAddLiveTitle={ensureCustomTitle}
            onLoadMoreFromTmdb={handleLoadMoreFromTmdb}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileTab
            catalog={catalog}
            ratings={state.ratings}
            watchlist={state.watchlist}
            profile={profile}
            apiKeys={apiKeys}
            enrichmentCache={enrichmentCache}
            installPrompt={installPrompt}
            isStandalone={isStandalone}
            loadingMore={loadingMore}
            onSaveApiKeys={handleSaveKeys}
            onBatchEnrichment={handleBatchEnrichment}
            onExpandHollywoodFromTmdb={handleExpandHollywoodWave}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
            onSelectTitle={handleSelectTitle}
            onTriggerInstall={handleTriggerInstall}
          />
        )}
      </main>

      {/* Floating Feedback Toast */}
      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.withUndo && undoStack.length > 0 && (
            <button type="button" className="toast-undo-btn" onClick={handleUndo}>
              <Undo2 size={13} />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* Thumb-Friendly Galaxy S25 Ultra Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Primary Navigation">
        <div className="bottom-nav__inner">
          <button
            type="button"
            id="nav-rate"
            className={`nav-item ${activeTab === 'rate' ? 'is-active' : ''}`}
            onClick={() => switchTab('rate')}
            aria-current={activeTab === 'rate' ? 'page' : undefined}
          >
            <Sparkles size={20} />
            <span>Rate</span>
          </button>

          <button
            type="button"
            id="nav-movies"
            className={`nav-item ${activeTab === 'movies' ? 'is-active' : ''}`}
            onClick={() => switchTab('movies')}
            aria-current={activeTab === 'movies' ? 'page' : undefined}
          >
            <Film size={20} />
            <span>Movies</span>
          </button>

          <button
            type="button"
            id="nav-series"
            className={`nav-item ${activeTab === 'series' ? 'is-active' : ''}`}
            onClick={() => switchTab('series')}
            aria-current={activeTab === 'series' ? 'page' : undefined}
          >
            <Tv size={20} />
            <span>Series</span>
          </button>

          <button
            type="button"
            id="nav-profile"
            className={`nav-item ${activeTab === 'profile' ? 'is-active' : ''}`}
            onClick={() => switchTab('profile')}
            aria-current={activeTab === 'profile' ? 'page' : undefined}
          >
            <User size={20} />
            <span>Profile</span>
          </button>
        </div>
      </nav>

      {/* Detail Bottom Sheet */}
      <DetailSheet
        item={selectedItem}
        matchPct={selectedScore.matchPct}
        reason={selectedScore.reason}
        ratingTier={selectedItem ? state.ratings[selectedItem.id]?.tier : null}
        inWatchlist={selectedItem ? state.watchlist.includes(selectedItem.id) : false}
        apiKeys={apiKeys}
        onClose={() => setSelectedId(null)}
        onRate={handleRate}
        onClearRating={handleClearRating}
        onToggleWatchlist={handleToggleWatchlist}
        onApplyEnrichment={handleApplyEnrichment}
      />
    </div>
  );
}
