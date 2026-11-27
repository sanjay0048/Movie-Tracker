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
import RateTab from './components/RateTab';
import DiscoverTab from './components/DiscoverTab';
import ProfileTab from './components/ProfileTab';
import DetailSheet from './components/DetailSheet';

export default function App() {
  // First-time users land on the Rate tab
  const [activeTab, setActiveTab] = useState('rate');
  const [state, setState] = useState(() => loadAppState());
  const [apiKeys, setApiKeys] = useState(() => loadApiKeys());
  const [enrichmentCache, setEnrichmentCache] = useState(() => loadEnrichmentCache());
  const [selectedId, setSelectedId] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [toast, setToast] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);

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

  // Detect PWA standalone mode and install prompt (Samsung Galaxy S25 Ultra / Chrome Android)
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

  // Merge curated catalog + user live-discovered custom titles + cached TMDB/OMDb enrichment
  const catalog = useMemo(() => {
    const mergeWithPatch = (item, patch) => {
      if (!patch) return item;
      const merged = { ...item, ...patch };
      // Never let null/broken or ISP-throttled TMDB poster clobber a verified built-in HD poster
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

    const map = new Map();
    for (const item of CURATED_CATALOG) {
      map.set(item.id, mergeWithPatch(item, enrichmentCache[item.id]));
    }
    for (const custom of state.customTitles || []) {
      if (!map.has(custom.id)) {
        map.set(custom.id, mergeWithPatch(custom, enrichmentCache[custom.id]));
      }
    }
    return Array.from(map.values());
  }, [state.customTitles, enrichmentCache]);

  const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);

  // Dynamic Taste DNA profile
  const profile = useMemo(
    () => buildTasteProfile(catalog, state.ratings),
    [catalog, state.ratings]
  );

  // Ensure a live TMDB search result is stored in customTitles when interacted with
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
        showToast(exists ? `Removed from Watchlist` : `Saved to Watchlist · ${item.title}`);
        return { ...prev, watchlist: nextList };
      });
    },
    [ensureCustomTitle, showToast]
  );

  const handleSaveKeys = useCallback((nextKeys) => {
    setApiKeys(nextKeys);
    saveApiKeys(nextKeys);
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
            <span className="brand-tagline">Personal Cinema</span>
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
            canUndo={undoStack.length > 0}
            onRate={handleRate}
            onSkip={handleSkip}
            onUndo={handleUndo}
            onResetSkipped={handleResetSkipped}
            onSelectTitle={handleSelectTitle}
            onNavigateTab={switchTab}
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
            onSelectTitle={handleSelectTitle}
            onToggleWatchlist={handleToggleWatchlist}
            onAddLiveTitle={ensureCustomTitle}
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
            onSelectTitle={handleSelectTitle}
            onToggleWatchlist={handleToggleWatchlist}
            onAddLiveTitle={ensureCustomTitle}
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
            onSaveApiKeys={handleSaveKeys}
            onBatchEnrichment={handleBatchEnrichment}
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
