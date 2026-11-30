import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Bookmark, Sparkles, Film, Tv, User, Undo2 } from 'lucide-react';
import { CURATED_CATALOG } from './data/catalog';
import {
  buildTasteProfile,
  REFRESH_COOLDOWN_EPOCHS,
  REFRESH_COOLDOWN_MS,
  scoreItem,
  WATCH_LATER_COOLDOWN_MS,
  WATCH_LATER_STEP_GAP,
} from './engine/tasteEngine';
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
  fetchTmdbFreshBatch,
  fetchTmdbHollywoodFeed,
  fetchTmdbHollywoodWave,
} from './services/liveApis';
import WatchNextTab from './components/WatchNextTab';
import WatchlistTab from './components/WatchlistTab';
import RateTab from './components/RateTab';
import DiscoverTab from './components/DiscoverTab';
import ProfileTab from './components/ProfileTab';
import DetailSheet from './components/DetailSheet';
import PersonSheet from './components/PersonSheet';

function normalizeKey(item) {
  return `${item.type}:${(item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}:${item.year || ''}`;
}

export default function App() {
  const [state, setState] = useState(() => loadAppState());
  // Brand-new users start on Rate to tune Taste DNA; returning users land straight on Watch Next
  const [activeTab, setActiveTab] = useState(() =>
    Object.keys(loadAppState().ratings || {}).length >= 3 ? 'watchnext' : 'rate'
  );
  const [apiKeys, setApiKeys] = useState(() => loadApiKeys());
  const [enrichmentCache, setEnrichmentCache] = useState(() => loadEnrichmentCache());
  // Layered navigation stack for DetailSheet <-> PersonSheet (supports Android Back gesture!)
  const [sheetStack, setSheetStack] = useState([]);
  const [undoStack, setUndoStack] = useState([]);
  const [toast, setToast] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const tmdbPagesRef = useRef({ movie: 3, series: 3 });
  const autoExpandedRef = useRef(false);
  const toastTimerRef = useRef(null);
  const historyDepthRef = useRef(0);
  const suppressNextPopRef = useRef(false);

  const showToast = useCallback((text, withUndo = false) => {
    setToast({ text, withUndo });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  useEffect(() => {
    saveEnrichmentCache(enrichmentCache);
  }, [enrichmentCache]);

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
      const prevInWatchlist = state.watchlist.includes(item.id);
      const prevSnooze = state.watchLater?.[item.id] || null;
      const prevStep = state.watchNextStep || 0;
      const prevNowWatching = state.nowWatchingId;

      setUndoStack((prev) => [
        ...prev.slice(-24),
        {
          kind: 'rate',
          id: item.id,
          title: item.title,
          prevEntry,
          prevSkipped,
          prevInWatchlist,
          prevSnooze,
          prevStep,
          prevNowWatching,
        },
      ]);

      setState((prev) => {
        const nextCustom =
          item.isLiveResult && !(prev.customTitles || []).some((c) => c.id === item.id)
            ? [item, ...(prev.customTitles || [])]
            : prev.customTitles;
        const nextWatchLater = { ...(prev.watchLater || {}) };
        delete nextWatchLater[item.id];
        return {
          ...prev,
          customTitles: nextCustom,
          ratings: {
            ...prev.ratings,
            [item.id]: { tier, ratedAt: Date.now() },
          },
          skipped: prev.skipped.filter((sid) => sid !== item.id),
          watchlist: prev.watchlist.filter((wid) => wid !== item.id),
          watchLater: nextWatchLater,
          watchNextStep: (prev.watchNextStep || 0) + 1,
          nowWatchingId: prev.nowWatchingId === item.id ? null : prev.nowWatchingId,
        };
      });
    },
    [
      state.ratings,
      state.skipped,
      state.watchlist,
      state.watchLater,
      state.watchNextStep,
      state.nowWatchingId,
    ]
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
    },
    [catalogMap, state.ratings]
  );

  const handleSkip = useCallback((item) => {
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
  }, []);

  // Watch Next: Roundtrip "Watch Later" snooze (pops back up after 7 picks or 4 hours)
  const handleWatchLater = useCallback(
    (item) => {
      if (!item) return;
      const prevSnooze = state.watchLater?.[item.id] || null;
      const prevStep = state.watchNextStep || 0;

      setUndoStack((prev) => [
        ...prev.slice(-24),
        { kind: 'watchlater', id: item.id, title: item.title, prevSnooze, prevStep },
      ]);

      setState((prev) => {
        const nextStep = (prev.watchNextStep || 0) + 1;
        const oldCount = prev.watchLater?.[item.id]?.count || 0;
        return {
          ...prev,
          watchNextStep: nextStep,
          watchLater: {
            ...(prev.watchLater || {}),
            [item.id]: {
              returnAtStep: nextStep + WATCH_LATER_STEP_GAP,
              returnAtTime: Date.now() + WATCH_LATER_COOLDOWN_MS,
              count: oldCount + 1,
            },
          },
        };
      });
    },
    [state.watchLater, state.watchNextStep]
  );

  // Mark active "Watch Now" without polluting Watchlist
  const handleWatchNow = useCallback(
    (item) => {
      if (!item) return;
      setState((prev) => ({
        ...prev,
        nowWatchingId: item.id,
      }));
      showToast(`Now watching ${item.title} · Tap Rate when done`);
    },
    [showToast]
  );

  const handleClearNowWatching = useCallback(() => {
    setState((prev) => ({ ...prev, nowWatchingId: null }));
  }, []);

  // Watch Next: "Not For Me" dismiss
  const handleDismissWatchNext = useCallback(
    (item) => {
      if (!item) return;
      const prevStep = state.watchNextStep || 0;
      const prevSnooze = state.watchLater?.[item.id] || null;
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { kind: 'dismiss', id: item.id, title: item.title, prevStep, prevSnooze },
      ]);
      setState((prev) => {
        const nextWatchLater = { ...(prev.watchLater || {}) };
        delete nextWatchLater[item.id];
        return {
          ...prev,
          watchNextStep: (prev.watchNextStep || 0) + 1,
          watchLater: nextWatchLater,
          dismissed: prev.dismissed.includes(item.id)
            ? prev.dismissed
            : [...prev.dismissed, item.id],
        };
      });
    },
    [state.watchNextStep, state.watchLater]
  );

  const handleResetDismissed = useCallback(() => {
    setState((prev) => ({ ...prev, dismissed: [] }));
  }, []);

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
        if (last.kind === 'watchlater') {
          const nextWatchLater = { ...(curr.watchLater || {}) };
          if (last.prevSnooze) nextWatchLater[last.id] = last.prevSnooze;
          else delete nextWatchLater[last.id];
          return {
            ...curr,
            watchLater: nextWatchLater,
            watchNextStep: last.prevStep ?? Math.max(0, (curr.watchNextStep || 1) - 1),
          };
        }
        if (last.kind === 'dismiss') {
          const nextWatchLater = { ...(curr.watchLater || {}) };
          if (last.prevSnooze) nextWatchLater[last.id] = last.prevSnooze;
          return {
            ...curr,
            dismissed: (curr.dismissed || []).filter((did) => did !== last.id),
            watchLater: nextWatchLater,
            watchNextStep: last.prevStep ?? Math.max(0, (curr.watchNextStep || 1) - 1),
          };
        }
        if (last.kind === 'watchlist') {
          const nextWatchLater = { ...(curr.watchLater || {}) };
          if (last.prevSnooze) nextWatchLater[last.id] = last.prevSnooze;
          else delete nextWatchLater[last.id];
          const nextWl = last.prevInWatchlist
            ? curr.watchlist.includes(last.id)
              ? curr.watchlist
              : [last.id, ...curr.watchlist]
            : curr.watchlist.filter((wid) => wid !== last.id);
          return {
            ...curr,
            watchlist: nextWl,
            watchLater: nextWatchLater,
            watchNextStep: last.prevStep ?? curr.watchNextStep,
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
        const nextWatchlist = last.prevInWatchlist
          ? curr.watchlist.includes(last.id)
            ? curr.watchlist
            : [last.id, ...curr.watchlist]
          : curr.watchlist;
        const nextWatchLater = { ...(curr.watchLater || {}) };
        if (last.prevSnooze) nextWatchLater[last.id] = last.prevSnooze;
        return {
          ...curr,
          ratings: nextRatings,
          skipped: nextSkipped,
          watchlist: nextWatchlist,
          watchLater: nextWatchLater,
          watchNextStep: last.prevStep ?? curr.watchNextStep,
          nowWatchingId:
            last.prevNowWatching !== undefined ? last.prevNowWatching : curr.nowWatchingId,
        };
      });
      return prev.slice(0, -1);
    });
  }, []);

  const handleResetSkipped = useCallback(() => {
    setState((prev) => ({ ...prev, skipped: [] }));
  }, []);

  const handleToggleWatchlist = useCallback(
    (item) => {
      if (!item) return;
      ensureCustomTitle(item);
      const exists = state.watchlist.includes(item.id);
      const prevSnooze = state.watchLater?.[item.id] || null;
      const prevStep = state.watchNextStep || 0;

      setUndoStack((prev) => [
        ...prev.slice(-24),
        {
          kind: 'watchlist',
          id: item.id,
          title: item.title,
          prevInWatchlist: exists,
          prevSnooze,
          prevStep,
        },
      ]);

      setState((prev) => {
        const inList = prev.watchlist.includes(item.id);
        const nextWatchLater = { ...(prev.watchLater || {}) };
        if (!inList) {
          delete nextWatchLater[item.id];
        }
        return {
          ...prev,
          watchlist: inList
            ? prev.watchlist.filter((id) => id !== item.id)
            : [item.id, ...prev.watchlist],
          watchLater: nextWatchLater,
          dismissed: !inList
            ? (prev.dismissed || []).filter((did) => did !== item.id)
            : prev.dismissed,
          watchNextStep: !inList ? (prev.watchNextStep || 0) + 1 : prev.watchNextStep,
        };
      });

      showToast(
        exists ? `Removed from Watchlist · ${item.title}` : `Moved to Watchlist · ${item.title}`,
        true
      );
    },
    [ensureCustomTitle, showToast, state.watchlist, state.watchLater, state.watchNextStep]
  );

  const handleToggleStreamingApp = useCallback((appName) => {
    if (!appName) return;
    setState((prev) => {
      const curr = Array.isArray(prev.streamingApps) ? prev.streamingApps : [];
      const exists = curr.includes(appName);
      return {
        ...prev,
        streamingApps: exists ? curr.filter((a) => a !== appName) : [...curr, appName],
      };
    });
  }, []);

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

  // Sync hardware/gesture Back button (Android Galaxy S25 Ultra swipe-back) with sheetStack
  useEffect(() => {
    const onPopState = () => {
      if (suppressNextPopRef.current) {
        suppressNextPopRef.current = false;
        return;
      }
      historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      setSheetStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const pushSheet = useCallback((entry) => {
    setSheetStack((prev) => {
      const top = prev[prev.length - 1];
      if (
        top &&
        top.type === entry.type &&
        (entry.type === 'title' ? top.id === entry.id : top.name === entry.name)
      ) {
        return prev;
      }
      try {
        window.history.pushState({ smdbSheet: true }, '');
        historyDepthRef.current += 1;
      } catch {
        // Ignore history restrictions
      }
      return [...prev.slice(-10), entry];
    });
  }, []);

  const popSheet = useCallback(() => {
    setSheetStack((prev) => {
      if (prev.length === 0) return prev;
      if (historyDepthRef.current > 0) {
        suppressNextPopRef.current = true;
        historyDepthRef.current -= 1;
        window.history.back();
      }
      return prev.slice(0, -1);
    });
  }, []);

  const catalogByKey = useMemo(() => {
    const map = new Map();
    for (const item of catalog) {
      map.set(normalizeKey(item), item);
    }
    return map;
  }, [catalog]);

  // Always resolve to canonical catalog ID (fixes Matt Damon -> Interstellar live TMDB dedup mismatch!)
  const handleSelectTitle = useCallback(
    (item) => {
      if (!item) return;
      const canonical = catalogMap.get(item.id) || catalogByKey.get(normalizeKey(item));
      if (canonical) {
        pushSheet({ type: 'title', id: canonical.id, fallbackItem: canonical });
        return;
      }
      ensureCustomTitle(item);
      pushSheet({ type: 'title', id: item.id, fallbackItem: item });
    },
    [catalogMap, catalogByKey, ensureCustomTitle, pushSheet]
  );

  const handleSelectPerson = useCallback(
    (name) => {
      if (!name) return;
      pushSheet({ type: 'person', name });
    },
    [pushSheet]
  );

  const topSheet = sheetStack.length > 0 ? sheetStack[sheetStack.length - 1] : null;
  const prevSheet = sheetStack.length > 1 ? sheetStack[sheetStack.length - 2] : null;
  const prevSheetLabel = useMemo(() => {
    if (!prevSheet) return null;
    if (prevSheet.type === 'person') return prevSheet.name;
    const prevItem = catalogMap.get(prevSheet.id) || prevSheet.fallbackItem;
    return prevItem?.title || 'Back';
  }, [prevSheet, catalogMap]);

  const selectedItem =
    topSheet?.type === 'title'
      ? catalogMap.get(topSheet.id) || topSheet.fallbackItem || null
      : null;

  const selectedScore = useMemo(() => {
    if (!selectedItem) return { matchPct: 85, reason: '' };
    return scoreItem(selectedItem, profile, state.ratings);
  }, [selectedItem, profile, state.ratings]);

  const activePersonName = topSheet?.type === 'person' ? topSheet.name : null;

  // Refresh: softly cools currently spotlighted picks (roundtrip back after 3 refreshes / 6h)
  // and pulls fresh live Hollywood titles from TMDB when key is saved
  const handleRefresh = useCallback(
    async (mediaType = 'movie', frontIds = []) => {
      if (refreshing) return;
      setRefreshing(true);

      const nextEpoch = (state.refreshEpoch || 0) + 1;
      const now = Date.now();

      // Rotate front-row picks into roundtrip cooldown & prune expired cooldowns
      setState((prev) => {
        const nextCool = {};
        for (const [id, entry] of Object.entries(prev.cooledOnRefresh || {})) {
          if (
            nextEpoch < (entry?.returnAtEpoch ?? 0) &&
            now < (entry?.returnAtTime ?? 0)
          ) {
            nextCool[id] = entry;
          }
        }
        for (const id of frontIds || []) {
          if (!id) continue;
          nextCool[id] = {
            returnAtEpoch: nextEpoch + REFRESH_COOLDOWN_EPOCHS,
            returnAtTime: now + REFRESH_COOLDOWN_MS,
          };
        }
        return {
          ...prev,
          refreshEpoch: nextEpoch,
          cooledOnRefresh: nextCool,
        };
      });

      try {
        if (apiKeys.tmdbKey) {
          const topGenre = profile.rankedGenres?.[0] || 'All';
          const freshBatch = await fetchTmdbFreshBatch(
            mediaType,
            nextEpoch,
            apiKeys.tmdbKey,
            topGenre
          );
          const added = mergeLiveTitles(freshBatch);
          if (added > 0) {
            showToast(`Refreshed · +${added} fresh Hollywood picks from TMDB`);
          } else {
            showToast('Refreshed · Fresh picks up front — previous picks return later');
          }
        } else {
          showToast('Refreshed · Fresh picks up front — previous picks return later');
        }
      } catch {
        showToast('Refreshed · Fresh picks up front');
      } finally {
        window.setTimeout(() => setRefreshing(false), 260);
      }
    },
    [refreshing, state.refreshEpoch, apiKeys.tmdbKey, profile.rankedGenres, mergeLiveTitles, showToast]
  );

  const switchTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openAlreadySeen = () => {
    setActiveTab('profile');
    window.setTimeout(() => {
      document
        .getElementById('already-seen-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <div className="app-shell">
      {/* Top OLED Header */}
      <header className="top-bar">
        <div className="top-bar__inner">
          <button
            type="button"
            className="brand-lockup"
            onClick={() => switchTab('watchnext')}
            aria-label="SMDB Watch Next"
          >
            <span className="smdb-badge">SMDB</span>
            <span className="brand-tagline">Hollywood Cinema</span>
          </button>

          <div className="top-bar__meta">
            <button
              type="button"
              id="header-seen-btn"
              className="rated-counter-pill"
              onClick={openAlreadySeen}
              title="Open Already Seen list"
            >
              <span className="gold-dot" aria-hidden="true" />
              <span>{profile.totalRated} seen</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="main-content">
        {activeTab === 'watchnext' && (
          <WatchNextTab
            catalog={catalog}
            ratings={state.ratings}
            watchlist={state.watchlist}
            watchLater={state.watchLater}
            watchNextStep={state.watchNextStep}
            dismissed={state.dismissed}
            nowWatchingId={state.nowWatchingId}
            profile={profile}
            canUndo={undoStack.length > 0}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onWatchNow={handleWatchNow}
            onClearNowWatching={handleClearNowWatching}
            onWatchLater={handleWatchLater}
            onRate={handleRate}
            onDismiss={handleDismissWatchNext}
            onUndo={handleUndo}
            onResetDismissed={handleResetDismissed}
            onSelectTitle={handleSelectTitle}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {activeTab === 'watchlist' && (
          <WatchlistTab
            catalog={catalog}
            watchlist={state.watchlist}
            ratings={state.ratings}
            nowWatchingId={state.nowWatchingId}
            profile={profile}
            onSelectTitle={handleSelectTitle}
            onWatchNow={handleWatchNow}
            onClearNowWatching={handleClearNowWatching}
            onRate={handleRate}
            onRemoveWatchlist={handleToggleWatchlist}
            onNavigateTab={switchTab}
          />
        )}

        {activeTab === 'rate' && (
          <RateTab
            catalog={catalog}
            ratings={state.ratings}
            skipped={state.skipped}
            profile={profile}
            apiKeys={apiKeys}
            refreshEpoch={state.refreshEpoch}
            cooledOnRefresh={state.cooledOnRefresh}
            refreshing={refreshing}
            canUndo={undoStack.length > 0}
            loadingMore={loadingMore}
            onRefresh={handleRefresh}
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
            refreshEpoch={state.refreshEpoch}
            cooledOnRefresh={state.cooledOnRefresh}
            refreshing={refreshing}
            loadingMore={loadingMore}
            onRefresh={handleRefresh}
            onSelectTitle={handleSelectTitle}
            onSelectPerson={handleSelectPerson}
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
            refreshEpoch={state.refreshEpoch}
            cooledOnRefresh={state.cooledOnRefresh}
            refreshing={refreshing}
            loadingMore={loadingMore}
            onRefresh={handleRefresh}
            onSelectTitle={handleSelectTitle}
            onSelectPerson={handleSelectPerson}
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
            streamingApps={state.streamingApps}
            profile={profile}
            apiKeys={apiKeys}
            enrichmentCache={enrichmentCache}
            installPrompt={installPrompt}
            isStandalone={isStandalone}
            loadingMore={loadingMore}
            onToggleStreamingApp={handleToggleStreamingApp}
            onSaveApiKeys={handleSaveKeys}
            onBatchEnrichment={handleBatchEnrichment}
            onExpandHollywoodFromTmdb={handleExpandHollywoodWave}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
            onSelectTitle={handleSelectTitle}
            onNavigateTab={switchTab}
            onTriggerInstall={handleTriggerInstall}
          />
        )}
      </main>

      {/* Floating Feedback Toast (only for explicit Watchlist/Backup/Watch Now actions) */}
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

      {/* Thumb-Friendly 6-Tab Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Primary Navigation">
        <div className="bottom-nav__inner bottom-nav__inner--6">
          <button
            type="button"
            id="nav-watchnext"
            className={`nav-item ${activeTab === 'watchnext' ? 'is-active' : ''}`}
            onClick={() => switchTab('watchnext')}
            aria-current={activeTab === 'watchnext' ? 'page' : undefined}
          >
            <Play size={18} fill={activeTab === 'watchnext' ? 'currentColor' : 'none'} />
            <span>Next</span>
          </button>

          <button
            type="button"
            id="nav-watchlist"
            className={`nav-item ${activeTab === 'watchlist' ? 'is-active' : ''}`}
            onClick={() => switchTab('watchlist')}
            aria-current={activeTab === 'watchlist' ? 'page' : undefined}
          >
            <span className="nav-icon-wrap">
              <Bookmark size={18} fill={activeTab === 'watchlist' ? 'currentColor' : 'none'} />
              {state.watchlist.length > 0 && (
                <span className="nav-badge" aria-label={`${state.watchlist.length} saved`}>
                  {state.watchlist.length > 99 ? '99+' : state.watchlist.length}
                </span>
              )}
            </span>
            <span>Watchlist</span>
          </button>

          <button
            type="button"
            id="nav-rate"
            className={`nav-item ${activeTab === 'rate' ? 'is-active' : ''}`}
            onClick={() => switchTab('rate')}
            aria-current={activeTab === 'rate' ? 'page' : undefined}
          >
            <Sparkles size={18} />
            <span>Rate</span>
          </button>

          <button
            type="button"
            id="nav-movies"
            className={`nav-item ${activeTab === 'movies' ? 'is-active' : ''}`}
            onClick={() => switchTab('movies')}
            aria-current={activeTab === 'movies' ? 'page' : undefined}
          >
            <Film size={18} />
            <span>Movies</span>
          </button>

          <button
            type="button"
            id="nav-series"
            className={`nav-item ${activeTab === 'series' ? 'is-active' : ''}`}
            onClick={() => switchTab('series')}
            aria-current={activeTab === 'series' ? 'page' : undefined}
          >
            <Tv size={18} />
            <span>Series</span>
          </button>

          <button
            type="button"
            id="nav-profile"
            className={`nav-item ${activeTab === 'profile' ? 'is-active' : ''}`}
            onClick={() => switchTab('profile')}
            aria-current={activeTab === 'profile' ? 'page' : undefined}
          >
            <User size={18} />
            <span>Profile</span>
          </button>
        </div>
      </nav>

      {/* Detail Bottom Sheet */}
      <DetailSheet
        item={selectedItem}
        backLabel={prevSheetLabel}
        matchPct={selectedScore.matchPct}
        reason={selectedScore.reason}
        ratingTier={selectedItem ? state.ratings[selectedItem.id]?.tier : null}
        inWatchlist={selectedItem ? state.watchlist.includes(selectedItem.id) : false}
        apiKeys={apiKeys}
        streamingApps={state.streamingApps}
        catalog={catalog}
        ratings={state.ratings}
        watchlist={state.watchlist}
        profile={profile}
        onClose={popSheet}
        onRate={handleRate}
        onClearRating={handleClearRating}
        onToggleWatchlist={handleToggleWatchlist}
        onApplyEnrichment={handleApplyEnrichment}
        onSelectPerson={handleSelectPerson}
        onSelectTitle={handleSelectTitle}
      />

      {/* Actor / Actress / Director Filmography Sheet */}
      <PersonSheet
        personName={activePersonName}
        backLabel={prevSheetLabel}
        catalog={catalog}
        ratings={state.ratings}
        watchlist={state.watchlist}
        profile={profile}
        apiKeys={apiKeys}
        onBack={popSheet}
        onSelectTitle={handleSelectTitle}
        onAddLiveTitles={mergeLiveTitles}
      />
    </div>
  );
}
