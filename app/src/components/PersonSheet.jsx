import React, { useEffect, useMemo, useState } from 'react';
import { X, Film, Tv, Sparkles, Loader2, User } from 'lucide-react';
import { scoreItem } from '../engine/tasteEngine';
import { fetchTmdbPersonFilmography } from '../services/liveApis';
import TitleCard from './TitleCard';

function normName(s = '') {
  return s.toLowerCase().trim();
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
  catalog,
  ratings,
  watchlist,
  profile,
  apiKeys,
  onClose,
  onSelectTitle,
  onAddLiveTitles,
}) {
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'movie' | 'series'
  const [liveItems, setLiveItems] = useState([]);
  const [personMeta, setPersonMeta] = useState(null);
  const [loading, setLoading] = useState(false);

  const watchlistSet = useMemo(() => new Set(watchlist || []), [watchlist]);

  useEffect(() => {
    if (!personName) return;
    setMediaFilter('all');
    setLiveItems([]);
    setPersonMeta(null);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [personName, onClose]);

  // Automatically fetch live TMDB filmography when a TMDB key is configured
  useEffect(() => {
    if (!personName || !apiKeys?.tmdbKey) return;
    let cancelled = false;
    setLoading(true);

    fetchTmdbPersonFilmography(personName, apiKeys.tmdbKey)
      .then(({ person, items }) => {
        if (cancelled) return;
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

  const combinedList = useMemo(() => {
    if (!personName) return [];
    const seenKeys = new Set();
    const out = [];

    const addIfNew = (item) => {
      const k = `${item.type}:${(item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}:${item.year || ''}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      const { matchPct, reason } = scoreItem(item, profile, ratings);
      out.push({ ...item, matchPct, reason });
    };

    // 1. Local catalog matches first (richer verified metadata + IMDb/RT scores)
    for (const item of catalog) {
      if (itemFeaturesPerson(item, personName)) addIfNew(item);
    }
    // 2. Live TMDB filmography additions
    for (const item of liveItems) {
      addIfNew(item);
    }

    return out.sort((a, b) => b.matchPct - a.matchPct || (b.imdb || 0) - (a.imdb || 0));
  }, [personName, catalog, liveItems, profile, ratings]);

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
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${personName} filmography`}
    >
      <div className="detail-sheet person-sheet">
        <div className="detail-sheet__handle-row">
          <div className="detail-sheet__handle" />
          <button
            type="button"
            className="icon-circle-btn detail-sheet__close"
            onClick={onClose}
            aria-label="Close filmography"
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
                {combinedList.length} Hollywood {combinedList.length === 1 ? 'title' : 'titles'}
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
                No {mediaFilter === 'all' ? 'titles' : mediaFilter === 'series' ? 'series' : 'movies'}{' '}
                found for {personName}.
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
                  onSelect={(picked) => {
                    onClose();
                    onSelectTitle(picked);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
