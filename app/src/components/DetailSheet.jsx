import React, { useEffect, useMemo, useState } from 'react';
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
  Play,
  ExternalLink,
  Award,
  MonitorPlay,
  Check,
} from 'lucide-react';
import CinemaPoster from './CinemaPoster';
import TitleCard from './TitleCard';
import {
  buildMoreLikeThis,
  formatMoodLabel,
  formatRuntimeOrSeasons,
  getItemGenres,
  getWatchVerdict,
} from '../engine/tasteEngine';
import {
  fetchOmdbForItem,
  fetchTmdbDecisionDetails,
} from '../services/liveApis';
import { DEFAULT_STREAMING_APPS, matchesMyStreamingApp } from '../services/storage';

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
  streamingApps = DEFAULT_STREAMING_APPS,
  catalog = [],
  ratings = {},
  watchlist = [],
  profile,
  onClose,
  onRate,
  onClearRating,
  onToggleWatchlist,
  onApplyEnrichment,
  onSelectPerson,
  onSelectTitle,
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

  // Opportunistic single-request live enrichment: trailer, streaming providers, real runtime/episodes, credits, More Like This
  useEffect(() => {
    if (!item) return;
    setSyncNote('');
    const needsTmdbDetails = Boolean(apiKeys?.tmdbKey) && !item.detailsSyncedAt;
    const needsOmdb = Boolean(apiKeys?.omdbKey) && !item.omdbSyncedAt;
    if (!needsTmdbDetails && !needsOmdb) return;

    let cancelled = false;
    (async () => {
      const patch = {};
      if (needsTmdbDetails) {
        const d = await fetchTmdbDecisionDetails(item, apiKeys.tmdbKey);
        if (d) Object.assign(patch, d);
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

  const watchlistSet = useMemo(() => new Set(watchlist || []), [watchlist]);

  const moreLikeThis = useMemo(() => {
    if (!item || !profile) return [];
    return buildMoreLikeThis(item, catalog, profile, ratings, 8);
  }, [item, catalog, profile, ratings]);

  if (!item) return null;

  const hasLiveKeys = Boolean(apiKeys?.tmdbKey || apiKeys?.omdbKey);
  const genres = getItemGenres(item);
  const directorNames = splitCreditNames(item.director || '');
  const castNames = Array.isArray(item.cast) ? item.cast.filter(Boolean) : [];
  const moodTags = (Array.isArray(item.moods) ? item.moods : [])
    .map(formatMoodLabel)
    .filter(Boolean)
    .slice(0, 4);
  const verdict = getWatchVerdict(item, matchPct);

  const trailerUrl = item.trailerKey
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(item.trailerKey)}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${item.title} ${item.year || ''} official trailer`
      )}`;

  const myApps = Array.isArray(streamingApps) ? streamingApps : DEFAULT_STREAMING_APPS;
  const streamProviders = item.watchProviders?.stream || [];
  const rentProviders = item.watchProviders?.rent || [];

  const sortedStreamProviders = [...streamProviders].sort((a, b) => {
    const aMine = matchesMyStreamingApp(a.name, myApps) ? 1 : 0;
    const bMine = matchesMyStreamingApp(b.name, myApps) ? 1 : 0;
    return bMine - aMine;
  });
  const matchedMyApps = sortedStreamProviders.filter((p) =>
    matchesMyStreamingApp(p.name, myApps)
  );
  const hasProviderInfo = streamProviders.length > 0 || rentProviders.length > 0;

  const handleManualRefresh = async () => {
    if (!hasLiveKeys || refreshing) return;
    setRefreshing(true);
    setSyncNote('');
    try {
      const patch = {};
      if (apiKeys.tmdbKey) {
        const d = await fetchTmdbDecisionDetails(item, apiKeys.tmdbKey);
        if (d) Object.assign(patch, d);
      }
      if (apiKeys.omdbKey) {
        const o = await fetchOmdbForItem({ ...item, ...patch }, apiKeys.omdbKey);
        if (o) Object.assign(patch, o);
      }
      if (Object.keys(patch).length > 0) {
        onApplyEnrichment?.(item.id, patch);
        setSyncNote('Trailer, streaming, similar & scores updated');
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
                  {item.type === 'series' && item.episodeCount ? ` (${item.episodeCount} eps)` : ''}
                </span>
              </div>

              <div className="detail-sheet__genres">
                {genres.map((g) => (
                  <span key={g} className="genre-tag">
                    {g}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {item.tagline && <p className="detail-tagline">&ldquo;{item.tagline}&rdquo;</p>}

          {/* Quick Decision Strip: Official Trailer + Verdict */}
          <div className="decision-bar">
            <a
              id="detail-trailer-btn"
              className="trailer-btn"
              href={trailerUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Play size={14} fill="currentColor" />
              <span>{item.trailerKey ? 'Official Trailer' : 'Watch Trailer'}</span>
              <ExternalLink size={11} className="trailer-btn__ext" />
            </a>

            <span className={`verdict-pill verdict-pill--${verdict.tone}`}>
              <Sparkles size={12} />
              <span>{verdict.label}</span>
            </span>
          </div>

          {/* Where to Watch (highlights user's Netflix / Prime Video subscriptions!) */}
          {hasProviderInfo && (
            <div
              className={`providers-card ${
                matchedMyApps.length > 0 ? 'providers-card--matched' : ''
              }`}
            >
              <div className="providers-card__head">
                <MonitorPlay size={13} className="gold-icon" />
                <span>
                  {matchedMyApps.length > 0
                    ? `Ready on Your Apps (${item.watchProviders?.region || 'US'})`
                    : `Where to Watch (${item.watchProviders?.region || 'US'})`}
                </span>
              </div>

              {sortedStreamProviders.length > 0 && (
                <div className="providers-row">
                  <span className="providers-row__lbl">Stream</span>
                  <div className="providers-chips">
                    {sortedStreamProviders.map((p) => {
                      const isMine = matchesMyStreamingApp(p.name, myApps);
                      return (
                        <span
                          key={p.id || p.name}
                          className={`provider-chip ${isMine ? 'provider-chip--mine' : ''}`}
                        >
                          {p.logoUrl && (
                            <img src={p.logoUrl} alt="" referrerPolicy="no-referrer" />
                          )}
                          <span>{p.name}</span>
                          {isMine && <Check size={11} />}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedMyApps.length === 0 && myApps.length > 0 && (
                <div className="providers-miss-note">
                  Not currently streaming on {myApps.join(' / ')} — grab via download or rent
                </div>
              )}

              {sortedStreamProviders.length === 0 && rentProviders.length > 0 && (
                <div className="providers-row">
                  <span className="providers-row__lbl">Rent</span>
                  <div className="providers-chips">
                    {rentProviders.slice(0, 4).map((p) => (
                      <span key={p.id || p.name} className="provider-chip">
                        {p.logoUrl && (
                          <img src={p.logoUrl} alt="" referrerPolicy="no-referrer" />
                        )}
                        <span>{p.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Vibe / Mood Chips */}
          {moodTags.length > 0 && (
            <div className="vibe-row">
              <span className="credits-row__lbl">Vibe</span>
              <div className="vibe-chips">
                {moodTags.map((m) => (
                  <span key={m} className="vibe-chip">
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Awards Callout (when synced from OMDb) */}
          {item.awards && (
            <div className="awards-pill">
              <Award size={13} className="gold-icon" />
              <span>{item.awards}</span>
            </div>
          )}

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
                <span>{refreshing ? 'Syncing live API...' : 'Refresh Trailer, Streaming & Scores'}</span>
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

          {/* More Like This Horizontal Strip */}
          {moreLikeThis.length > 0 && onSelectTitle && (
            <div className="more-like-this">
              <div className="more-like-this__head">
                <h3>More Like This</h3>
                <span>{moreLikeThis.length} similar</span>
              </div>
              <div className="more-like-this__row">
                {moreLikeThis.map((sim) => (
                  <TitleCard
                    key={sim.id}
                    item={sim}
                    matchPct={sim.matchPct}
                    ratingTier={ratings[sim.id]?.tier}
                    inWatchlist={watchlistSet.has(sim.id)}
                    onSelect={(picked) => onSelectTitle(picked)}
                    compact
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
