import React, { useEffect, useState } from 'react';
import {
  X,
  ArrowLeft,
  Star,
  Bookmark,
  Heart,
  ThumbsUp,
  Minus,
  ThumbsDown,
  Sparkles,
  RefreshCw,
  Clock,
  Tv,
  Film,
  Trash2,
} from 'lucide-react';
import CinemaPoster from './CinemaPoster';
import { formatRuntimeOrSeasons } from '../engine/tasteEngine';
import {
  fetchOmdbForItem,
  fetchTmdbCreditsForItem,
  fetchTmdbForItem,
} from '../services/liveApis';

const TIER_BUTTONS = [
  { id: 'loved', label: 'Loved', Icon: Heart, cls: 'tier-btn--loved' },
  { id: 'liked', label: 'Liked', Icon: ThumbsUp, cls: 'tier-btn--liked' },
  { id: 'okayish', label: 'Okayish', Icon: Minus, cls: 'tier-btn--okayish' },
  { id: 'disliked', label: 'Disliked', Icon: ThumbsDown, cls: 'tier-btn--disliked' },
];

function splitCreditNames(str = '') {
  return str
    .split(/\s*(?:&|,)\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && !s.toLowerCase().includes('live') && !s.toLowerCase().includes('tmdb'));
}

export default function DetailSheet({
  item,
  backLabel,
  matchPct,
  reason,
  ratingTier,
  inWatchlist,
  apiKeys,
  onClose,
  onRate,
  onClearRating,
  onToggleWatchlist,
  onApplyEnrichment,
  onSelectPerson,
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [syncNote, setSyncNote] = useState('');

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [item, onClose]);

  // Opportunistic live enrichment (poster/scores + cast/director credits for live TMDB titles)
  useEffect(() => {
    if (!item) return;
    setSyncNote('');
    const needsTmdb = apiKeys?.tmdbKey && !item.posterUrl;
    const needsCredits = apiKeys?.tmdbKey && item.tmdbId && (!item.cast || item.cast.length === 0);
    const needsOmdb = apiKeys?.omdbKey && !item.omdbSyncedAt;
    if (!needsTmdb && !needsCredits && !needsOmdb) return;

    let cancelled = false;
    (async () => {
      const patch = {};
      if (needsTmdb) {
        const t = await fetchTmdbForItem(item, apiKeys.tmdbKey);
        if (t) Object.assign(patch, t);
      }
      if (needsCredits) {
        const c = await fetchTmdbCreditsForItem(item, apiKeys.tmdbKey);
        if (c) Object.assign(patch, c);
      }
      if (needsOmdb) {
        const o = await fetchOmdbForItem({ ...item, ...patch }, apiKeys.omdbKey);
        if (o) Object.assign(patch, o);
      }
      if (!cancelled && Object.keys(patch).length > 0) {
        onApplyEnrichment?.(item.id, patch);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [item?.id]);

  if (!item) return null;

  const hasLiveKeys = Boolean(apiKeys?.tmdbKey || apiKeys?.omdbKey);
  const directorNames = splitCreditNames(item.director || '');
  const castNames = Array.isArray(item.cast) ? item.cast.filter(Boolean) : [];

  const handleManualRefresh = async () => {
    if (!hasLiveKeys || refreshing) return;
    setRefreshing(true);
    setSyncNote('');
    try {
      const patch = {};
      if (apiKeys.tmdbKey) {
        const t = await fetchTmdbForItem(item, apiKeys.tmdbKey);
        if (t) Object.assign(patch, t);
        if (item.tmdbId || patch.tmdbId) {
          const c = await fetchTmdbCreditsForItem({ ...item, ...patch }, apiKeys.tmdbKey);
          if (c) Object.assign(patch, c);
        }
      }
      if (apiKeys.omdbKey) {
        const o = await fetchOmdbForItem({ ...item, ...patch }, apiKeys.omdbKey);
        if (o) Object.assign(patch, o);
      }
      if (Object.keys(patch).length > 0) {
        onApplyEnrichment?.(item.id, patch);
        setSyncNote('Live poster, cast & scores updated');
      } else {
        setSyncNote('No newer data returned');
      }
    } catch {
      setSyncNote('Could not reach live API');
    } finally {
      setRefreshing(false);
    }
  };

  const handlePersonTap = (name) => {
    if (!name || !onSelectPerson) return;
    onSelectPerson(name);
  };

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} details`}
    >
      <div className="detail-sheet">
        <div className="detail-sheet__handle-row">
          {backLabel && (
            <button
              type="button"
              id="detail-back-btn"
              className="sheet-back-btn"
              onClick={onClose}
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
            onClick={onClose}
            aria-label={backLabel ? `Back to ${backLabel}` : 'Close details'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="detail-sheet__scroll">
          {/* Header Hero Row */}
          <div className="detail-sheet__header">
            <div className="detail-sheet__poster">
              <CinemaPoster item={item} />
            </div>

            <div className="detail-sheet__intro">
              <div className="detail-sheet__pills">
                <span className={`badge-match ${matchPct >= 88 ? 'match-high' : 'match-mid'}`}>
                  {matchPct}% Match
                </span>
                <span className="badge-type">
                  {item.type === 'series' ? <Tv size={11} /> : <Film size={11} />}
                  <span>{item.type === 'series' ? 'Series' : 'Movie'}</span>
                </span>
              </div>

              <h2 className="detail-sheet__title">{item.title}</h2>

              <div className="detail-sheet__facts">
                <span>{item.year}</span>
                <span className="dot">•</span>
                <span className="inline-icon-text">
                  <Clock size={12} />
                  {formatRuntimeOrSeasons(item)}
                </span>
              </div>

              <div className="detail-sheet__genres">
                {(item.genres || []).map((g) => (
                  <span key={g} className="genre-tag">
                    {g}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Clickable Cast & Director Pills — tap any name to browse their full filmography */}
          {(castNames.length > 0 || directorNames.length > 0) && (
            <div className="credits-chips-block">
              {castNames.length > 0 && (
                <div className="credits-row">
                  <span className="credits-row__lbl">Cast</span>
                  <div className="credits-chips">
                    {castNames.map((actor) => (
                      <button
                        key={actor}
                        type="button"
                        className="person-link-chip"
                        onClick={() => handlePersonTap(actor)}
                        title={`See movies & series starring ${actor}`}
                      >
                        <span>{actor}</span>
                        <span className="chip-arrow" aria-hidden="true">›</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {directorNames.length > 0 && (
                <div className="credits-row">
                  <span className="credits-row__lbl">
                    {item.type === 'series' ? 'Creator' : 'Director'}
                  </span>
                  <div className="credits-chips">
                    {directorNames.map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        className="person-link-chip person-link-chip--dir"
                        onClick={() => handlePersonTap(dir)}
                        title={`See titles by ${dir}`}
                      >
                        <span>{dir}</span>
                        <span className="chip-arrow" aria-hidden="true">›</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Review Scores Strip: IMDb, Rotten Tomatoes, TMDB */}
          <div className="scores-strip">
            <div className="score-box score-box--imdb">
              <span className="score-box__label">IMDb</span>
              <div className="score-box__val">
                <Star size={14} fill="#F5C518" stroke="#F5C518" />
                <span>{Number(item.imdb || 0).toFixed(1)}</span>
                <span className="score-box__denom">/10</span>
              </div>
            </div>

            <div className="score-box score-box--rt">
              <span className="score-box__label">Rotten Tomatoes</span>
              <div className="score-box__val">
                <span className="rt-dot" aria-hidden="true" />
                <span>{item.rt ? `${item.rt}%` : '—'}</span>
              </div>
            </div>

            <div className="score-box score-box--tmdb">
              <span className="score-box__label">TMDB</span>
              <div className="score-box__val">
                <span>{item.tmdb ? Number(item.tmdb).toFixed(1) : '—'}</span>
                <span className="score-box__denom">/10</span>
              </div>
            </div>
          </div>

          {hasLiveKeys && (
            <div className="detail-sheet__live-row">
              <button
                type="button"
                className="ghost-mini-btn"
                onClick={handleManualRefresh}
                disabled={refreshing}
              >
                <RefreshCw size={12} className={refreshing ? 'spin' : ''} />
                <span>{refreshing ? 'Syncing live API...' : 'Refresh Live TMDB / OMDb'}</span>
              </button>
              {syncNote && <span className="sync-note">{syncNote}</span>}
            </div>
          )}

          {/* Why SMDB Suggested This */}
          <div className="why-card">
            <div className="why-card__head">
              <Sparkles size={14} className="gold-icon" />
              <span>Why SMDB Suggested This</span>
            </div>
            <p className="why-card__body">{reason}</p>
          </div>

          {/* Synopsis */}
          <p className="detail-sheet__synopsis">{item.synopsis}</p>

          {/* Watchlist Toggle */}
          <div className="detail-sheet__actions-row">
            <button
              type="button"
              id="detail-watchlist-btn"
              className={`watchlist-btn ${inWatchlist ? 'is-saved' : ''}`}
              onClick={() => onToggleWatchlist(item)}
            >
              <Bookmark
                size={16}
                fill={inWatchlist ? '#0A0A0C' : 'none'}
                stroke={inWatchlist ? '#0A0A0C' : 'currentColor'}
              />
              <span>{inWatchlist ? 'In Your Watchlist' : 'Add to Watchlist'}</span>
            </button>

            {ratingTier && (
              <button
                type="button"
                className="clear-rating-btn"
                onClick={() => onClearRating(item.id)}
                title="Clear rating"
              >
                <Trash2 size={15} />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* 4-Tier Rating Buttons */}
          <div className="detail-sheet__rate-section">
            <div className="detail-sheet__rate-label">
              {ratingTier ? `Your Rating: ${ratingTier.toUpperCase()}` : 'Rate This Title'}
            </div>
            <div className="tier-grid">
              {TIER_BUTTONS.map(({ id, label, Icon, cls }) => {
                const active = ratingTier === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`tier-btn ${cls} ${active ? 'is-active' : ''}`}
                    onClick={() => onRate(item, id)}
                  >
                    <Icon size={17} fill={active && id === 'loved' ? 'currentColor' : 'none'} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
