import React, { useEffect, useMemo, useState } from 'react';
import { X, ArrowLeft, Film, Tv, Sparkles, Loader2, User } from 'lucide-react';
import { scoreItem } from '../engine/tasteEngine';
import { fetchTmdbPersonFilmography } from '../services/liveApis';
import TitleCard from './TitleCard';

// Module-level cache so stepping back from a movie to an actor's list is instant (0ms)
const filmographyCache = new Map();

function normName(s = '') {
  return s.toLowerCase().trim();
}

function normalizeTitleKey(item) {
  return `${item.type}:${(item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}:${item.year || ''}`;
}

function itemFeaturesPerson(item, personName) {
  const target = normName(personName);
  if (!target) return false;
  if (item.director && normName(item.director).includes(target)) return true;
  if (Array.isArray(item.cast)) {
    return item.cast.some((c) => normName(c) === target || normName(c).includes(target));
  }
  return false;
}

export default function PersonSheet({
  personName,
  backLabel,
  catalog,
  ratings,
  watchlist,
  profile,
  apiKeys,
  onBack,
  onSelectTitle,
  onAddLiveTitles,
}) {
  const cachedInit = personName ? filmographyCache.get(normName(personName)) : null;
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'movie' | 'series'
  const [liveItems, setLiveItems] = useState(() => cachedInit?.items || []);
  const [personMeta, setPersonMeta] = useState(() => cachedInit?.person || null);
  const [loading, setLoading] = useState(false);

  const watchlistSet = useMemo(() => new Set(watchlist || []), [watchlist]);

  // Lookup map of existing catalog items by normalized title+year so TMDB filmography
  // entries like Matt Damon -> Interstellar resolve to the canonical built-in catalog item!
  const catalogByKey = useMemo(() => {
    const map = new Map();
    for (const item of catalog) {
      map.set(normalizeTitleKey(item), item);
    }
    return map;
  }, [catalog]);

  useEffect(() => {
    if (!personName) return;
    const cached = filmographyCache.get(normName(personName));
    setLiveItems(cached?.items || []);
    setPersonMeta(cached?.person || null);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onBack();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [personName, onBack]);

  // Fetch live TMDB filmography if not already cached
  useEffect(() => {
    if (!personName || !apiKeys?.tmdbKey) return;
    const key = normName(personName);
    if (filmographyCache.has(key)) return;

    let cancelled = false;
    setLoading(true);

    fetchTmdbPersonFilmography(personName, apiKeys.tmdbKey)
      .then(({ person, items }) => {
        if (cancelled) return;
        filmographyCache.set(key, { person, items: items || [] });
        if (person) setPersonMeta(person);
        if (items && items.length > 0) {
          setLiveItems(items);
          onAddLiveTitles?.(items);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [personName, apiKeys?.tmdbKey]);

  const { combinedList, seenCount } = useMemo(() => {
    if (!personName) return { combinedList: [], seenCount: 0 };
    const seenKeys = new Set();
    const out = [];
    let watched = 0;

    const addItem = (item) => {
      const k = normalizeTitleKey(item);
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      // Always prefer the canonical item in catalog if present (preserves ratings, posters, IMDb/RT)
      const canonical = catalogByKey.get(k) || item;
      if (ratings?.[canonical.id]) {
        watched += 1;
        return;
      }
      const { matchPct, reason } = scoreItem(canonical, profile, ratings);
      out.push({ ...canonical, matchPct, reason });
    };

    // 1. Direct local catalog matches first
    for (const item of catalog) {
      if (itemFeaturesPerson(item, personName)) addItem(item);
    }
    // 2. Live TMDB filmography additions (canonicalized against catalogByKey)
    for (const item of liveItems) {
      addItem(item);
    }

    return {
      combinedList: out.sort((a, b) => b.matchPct - a.matchPct || (b.imdb || 0) - (a.imdb || 0)),
      seenCount: watched,
    };
  }, [personName, catalog, catalogByKey, liveItems, profile, ratings]);

  const filteredList = useMemo(() => {
    if (mediaFilter === 'all') return combinedList;
    return combinedList.filter((it) => it.type === mediaFilter);
  }, [combinedList, mediaFilter]);

  const movieCount = combinedList.filter((i) => i.type === 'movie').length;
  const seriesCount = combinedList.filter((i) => i.type === 'series').length;

  if (!personName) return null;

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onBack();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${personName} filmography`}
    >
      <div className="detail-sheet person-sheet">
        <div className="detail-sheet__handle-row">
          {backLabel && (
            <button
              type="button"
              className="sheet-back-btn"
              onClick={onBack}
              aria-label={`Back to ${backLabel}`}
            >
              <ArrowLeft size={15} />
              <span>{backLabel}</span>
            </button>
          )}
          <div className="detail-sheet__handle" />
          <button
            type="button"
            className="icon-circle-btn detail-sheet__close"
            onClick={onBack}
            aria-label="Go back"
          >
            <X size={18} />
          </button>
        </div>

        <div className="detail-sheet__scroll">
          {/* Person Header */}
          <div className="person-sheet__head">
            <div className="person-avatar">
              {personMeta?.profileUrl ? (
                <img
                  src={personMeta.profileUrl}
                  alt={personName}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User size={22} />
              )}
            </div>
            <div className="person-sheet__meta">
              <div className="dna-eyebrow">
                {personMeta?.department === 'Directing' ? 'DIRECTOR' : 'ACTOR / FILMMAKER'}
              </div>
              <h2 className="person-sheet__name">{personMeta?.name || personName}</h2>
              <p className="muted-tiny">
                {combinedList.length} unwatched {combinedList.length === 1 ? 'title' : 'titles'}
                {seenCount > 0 ? ` · ${seenCount} in Already Seen` : ''}
                {loading ? ' · Loading full TMDB filmography...' : ''}
              </p>
            </div>
          </div>

          {/* All / Movies / Series Filter */}
          <div className="segmented-pill segmented-pill--full">
            <button
              type="button"
              className={`segmented-pill__btn ${mediaFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setMediaFilter('all')}
            >
              <Sparkles size={12} />
              <span>All ({combinedList.length})</span>
            </button>
            <button
              type="button"
              className={`segmented-pill__btn ${mediaFilter === 'movie' ? 'is-active' : ''}`}
              onClick={() => setMediaFilter('movie')}
            >
              <Film size={12} />
              <span>Movies ({movieCount})</span>
            </button>
            <button
              type="button"
              className={`segmented-pill__btn ${mediaFilter === 'series' ? 'is-active' : ''}`}
              onClick={() => setMediaFilter('series')}
            >
              <Tv size={12} />
              <span>Series ({seriesCount})</span>
            </button>
          </div>

          {loading && combinedList.length === 0 ? (
            <div className="person-loading">
              <Loader2 size={20} className="spin gold-icon" />
              <span>Loading {personName}’s Hollywood filmography...</span>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="empty-state-card">
              <p>
                {seenCount > 0
                  ? `You’ve already seen all ${seenCount} listed titles for ${personName}. Find them in Profile → Already Seen.`
                  : `No unwatched ${
                      mediaFilter === 'all' ? 'titles' : mediaFilter === 'series' ? 'series' : 'movies'
                    } found for ${personName}.`}
              </p>
            </div>
          ) : (
            <div className="poster-grid poster-grid--sheet">
              {filteredList.map((item) => (
                <TitleCard
                  key={item.id}
                  item={item}
                  matchPct={item.matchPct}
                  ratingTier={ratings[item.id]?.tier}
                  inWatchlist={watchlistSet.has(item.id)}
                  onSelect={(picked) => onSelectTitle(picked)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
