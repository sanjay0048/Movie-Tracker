import React, { useMemo, useState } from 'react';
import {
  Play,
  Clock,
  CheckCircle2,
  X,
  Star,
  Sparkles,
  Undo2,
  Info,
  Heart,
  ThumbsUp,
  Minus,
  ThumbsDown,
  RotateCcw,
  Film,
  Tv,
  Bookmark,
  RefreshCw,
} from 'lucide-react';
import CinemaPoster from './CinemaPoster';
import {
  buildWatchNextQueue,
  formatRuntimeOrSeasons,
  getItemGenres,
  QUICK_MOODS,
} from '../engine/tasteEngine';

export default function WatchNextTab({
  catalog,
  ratings,
  watchlist,
  watchLater,
  watchNextStep,
  dismissed,
  nowWatchingId,
  profile,
  canUndo,
  refreshing,
  onRefresh,
  onWatchNow,
  onClearNowWatching,
  onWatchLater,
  onRate,
  onDismiss,
  onUndo,
  onResetDismissed,
  onSelectTitle,
  onToggleWatchlist,
}) {
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'movie' | 'series'
  const [moodFilter, setMoodFilter] = useState('all');
  const [showQuickRate, setShowQuickRate] = useState(false);

  const { current, coolingCount } = useMemo(
    () =>
      buildWatchNextQueue({
        catalog,
        ratings,
        watchlist,
        watchLater,
        watchNextStep,
        dismissed,
        mediaFilter,
        moodFilter,
        profile,
      }),
    [catalog, ratings, watchlist, watchLater, watchNextStep, dismissed, mediaFilter, moodFilter, profile]
  );

  const nowWatchingItem = useMemo(
    () => (nowWatchingId ? catalog.find((c) => c.id === nowWatchingId) || null : null),
    [nowWatchingId, catalog]
  );

  const handleQuickRate = (item, tier) => {
    setShowQuickRate(false);
    onRate(item, tier);
  };

  const handleWatchLaterClick = () => {
    if (!current) return;
    setShowQuickRate(false);
    onWatchLater(current);
  };

  const handleDismissClick = () => {
    if (!current) return;
    setShowQuickRate(false);
    onDismiss(current);
  };

  const handleRefreshClick = () => {
    setShowQuickRate(false);
    if (current) onWatchLater(current);
    onRefresh?.(mediaFilter, current ? [current.id] : []);
  };

  return (
    <section className="tab-view watchnext-tab" aria-label="What to Watch Next">
      {/* Compact Header Row */}
      <div className="wn-top-row">
        <div className="wn-top-row__left">
          <h1 className="page-heading page-heading--compact">Watch Next</h1>
          {coolingCount > 0 && (
            <span
              className="wn-later-pill"
              title="Titles snoozed via Watch Later that will roundtrip back"
            >
              <Clock size={11} />
              <span>{coolingCount} later</span>
            </span>
          )}
        </div>

        <div className="wn-top-row__actions">
          <button
            type="button"
            id="wn-refresh-btn"
            className="icon-pill-btn icon-pill-btn--compact"
            onClick={handleRefreshClick}
            disabled={refreshing}
            title="Refresh pick & load fresh Hollywood releases"
            aria-label="Refresh Watch Next"
          >
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
            <span>Fresh</span>
          </button>

          <button
            type="button"
            id="wn-undo-btn"
            className="icon-pill-btn icon-pill-btn--compact"
            onClick={() => {
              setShowQuickRate(false);
              onUndo();
            }}
            disabled={!canUndo}
            aria-label="Undo last Watch Next action"
          >
            <Undo2 size={14} />
            <span>Undo</span>
          </button>
        </div>
      </div>

      {/* Zero-Search Media Filter Segmented Pill */}
      <div className="wn-filter-row">
        <div className="segmented-pill segmented-pill--full" role="tablist" aria-label="Filter Watch Next">
          <button
            type="button"
            id="wn-filter-all"
            role="tab"
            aria-selected={mediaFilter === 'all'}
            className={`segmented-pill__btn ${mediaFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              setMediaFilter('all');
              setShowQuickRate(false);
            }}
          >
            <Sparkles size={13} />
            <span>Best Pick</span>
          </button>
          <button
            type="button"
            id="wn-filter-movie"
            role="tab"
            aria-selected={mediaFilter === 'movie'}
            className={`segmented-pill__btn ${mediaFilter === 'movie' ? 'is-active' : ''}`}
            onClick={() => {
              setMediaFilter('movie');
              setShowQuickRate(false);
            }}
          >
            <Film size={13} />
            <span>Movies</span>
          </button>
          <button
            type="button"
            id="wn-filter-series"
            role="tab"
            aria-selected={mediaFilter === 'series'}
            className={`segmented-pill__btn ${mediaFilter === 'series' ? 'is-active' : ''}`}
            onClick={() => {
              setMediaFilter('series');
              setShowQuickRate(false);
            }}
          >
            <Tv size={13} />
            <span>Series</span>
          </button>
        </div>
      </div>

      {/* Quick Mood Strip */}
      <div className="wn-mood-strip" role="group" aria-label="Quick mood filter">
        {QUICK_MOODS.map((m) => (
          <button
            key={m.id}
            type="button"
            id={`wn-mood-${m.id}`}
            className={`wn-mood-pill ${moodFilter === m.id ? 'is-active' : ''}`}
            onClick={() => {
              setMoodFilter(m.id);
              setShowQuickRate(false);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Active "Now Watching" Compact Strip (lets user rate in 1 tap once finished!) */}
      {nowWatchingItem && (
        <div className="now-watching-strip">
          <div className="now-watching-strip__left" onClick={() => onSelectTitle(nowWatchingItem)}>
            <span className="nw-dot" aria-hidden="true" />
            <span className="nw-label">
              Watching <strong>{nowWatchingItem.title}</strong>
            </span>
          </div>
          <div className="now-watching-strip__actions">
            <button
              type="button"
              className="nw-rate-btn"
              onClick={() => onSelectTitle(nowWatchingItem)}
            >
              Rate
            </button>
            <button
              type="button"
              className="nw-close-btn"
              onClick={onClearNowWatching}
              aria-label="Clear now watching"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Main Spotlight Pick */}
      {!current ? (
        <div className="empty-state-card">
          <Sparkles size={28} className="gold-icon" />
          <h2>All caught up!</h2>
          <p>
            {moodFilter !== 'all'
              ? 'No unrated picks left for this mood right now. Switch back to All Moods or try another vibe.'
              : 'You’ve rated, watchlisted, or dismissed every title in this filter.'}
          </p>
          <div className="empty-state-actions">
            {moodFilter !== 'all' && (
              <button
                type="button"
                className="primary-gold-btn"
                onClick={() => setMoodFilter('all')}
              >
                <span>Show All Moods</span>
              </button>
            )}
            {dismissed.length > 0 && (
              <button type="button" className="secondary-btn" onClick={onResetDismissed}>
                <RotateCcw size={14} />
                <span>Restore Dismissed ({dismissed.length})</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="wn-stage">
          {/* Full Cinema Poster Spotlight Card */}
          <article
            key={current.id}
            className="wn-card"
            onClick={() => onSelectTitle(current)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectTitle(current);
              }
            }}
          >
            <CinemaPoster item={current} variant="stack" />

            {/* Top badges: Match % & Roundtrip Return pill */}
            <div className="wn-card__top">
              <div className="wn-card__top-left">
                <span className="badge-match match-high">{current.matchPct}% Match</span>
                {current.isRoundtripReturn && (
                  <span className="badge-roundtrip">
                    <Clock size={10} />
                    <span>Back from Watch Later</span>
                  </span>
                )}
              </div>
            </div>

            {/* Bottom cinematic metadata overlay */}
            <div className="wn-card__overlay">
              <div className="swipe-card__score-row">
                <span className="badge-imdb">
                  <Star size={12} fill="#F5C518" stroke="#F5C518" />
                  <span>{current.imdb.toFixed(1)}</span>
                </span>
                {current.rt && <span className="wn-rt-chip">RT {current.rt}%</span>}
                <span className="swipe-card__meta-text">
                  {current.year} · {formatRuntimeOrSeasons(current)}
                </span>
                <button
                  type="button"
                  className="swipe-card__info-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTitle(current);
                  }}
                  aria-label={`Details for ${current.title}`}
                >
                  <Info size={14} />
                </button>
              </div>

              <h2 className="wn-card__title">{current.title}</h2>
              <div className="genre-chip-row genre-chip-row--overlay">
                {getItemGenres(current).slice(0, 3).map((g) => (
                  <span key={g} className="genre-mini-pill">
                    {g}
                  </span>
                ))}
              </div>
              <p className="wn-card__reason">{current.reason}</p>
            </div>
          </article>

          {/* Action Controls: Watch Now, Watch Later (Roundtrip), Already Seen, Not For Me */}
          {showQuickRate ? (
            <div className="wn-quick-rate-bar">
              <div className="wn-quick-rate-bar__head">
                <span>Already seen? Rate it:</span>
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => setShowQuickRate(false)}
                >
                  Cancel
                </button>
              </div>
              <div className="stack-actions">
                <button
                  type="button"
                  className="stack-tier-btn stack-tier-btn--disliked"
                  onClick={() => handleQuickRate(current, 'disliked')}
                >
                  <ThumbsDown size={17} />
                  <span>Disliked</span>
                </button>
                <button
                  type="button"
                  className="stack-tier-btn stack-tier-btn--okayish"
                  onClick={() => handleQuickRate(current, 'okayish')}
                >
                  <Minus size={17} />
                  <span>Okayish</span>
                </button>
                <button
                  type="button"
                  className="stack-tier-btn stack-tier-btn--liked"
                  onClick={() => handleQuickRate(current, 'liked')}
                >
                  <ThumbsUp size={17} />
                  <span>Liked</span>
                </button>
                <button
                  type="button"
                  className="stack-tier-btn stack-tier-btn--loved"
                  onClick={() => handleQuickRate(current, 'loved')}
                >
                  <Heart size={17} fill="currentColor" />
                  <span>Loved</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="wn-actions">
              <div className="wn-actions__primary">
                <button
                  type="button"
                  id="wn-watch-now-btn"
                  className="wn-btn wn-btn--play"
                  onClick={() => onWatchNow(current)}
                >
                  <Play size={16} fill="#09090b" stroke="#09090b" />
                  <span>Watch Now</span>
                </button>

                <button
                  type="button"
                  id="wn-watch-later-btn"
                  className="wn-btn wn-btn--later"
                  onClick={handleWatchLaterClick}
                >
                  <Clock size={16} />
                  <span>Watch Later</span>
                </button>
              </div>

              <div className="wn-actions__secondary wn-actions__secondary--3">
                <button
                  type="button"
                  id="wn-watchlist-btn"
                  className="wn-sub-btn wn-sub-btn--wl"
                  onClick={() => {
                    if (!current) return;
                    setShowQuickRate(false);
                    onToggleWatchlist(current);
                  }}
                >
                  <Bookmark size={14} />
                  <span>Watchlist</span>
                </button>

                <button
                  type="button"
                  id="wn-seen-btn"
                  className="wn-sub-btn"
                  onClick={() => setShowQuickRate(true)}
                >
                  <CheckCircle2 size={14} />
                  <span>Seen</span>
                </button>

                <button
                  type="button"
                  id="wn-dismiss-btn"
                  className="wn-sub-btn wn-sub-btn--muted"
                  onClick={handleDismissClick}
                >
                  <X size={14} />
                  <span>Not For Me</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
