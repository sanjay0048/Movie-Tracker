import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Play,
  CheckCircle2,
  X,
  Star,
  Sparkles,
  Film,
  Tv,
  Heart,
  ThumbsUp,
  Minus,
  ThumbsDown,
  Shuffle,
} from 'lucide-react';
import CinemaPoster from './CinemaPoster';
import {
  formatRuntimeOrSeasons,
  getFinishTimeLabel,
  getItemGenres,
  scoreItem,
} from '../engine/tasteEngine';

const SORT_OPTIONS = [
  { id: 'recent', label: 'Recently Added' },
  { id: 'match', label: 'Top Match %' },
  { id: 'imdb', label: 'IMDb Score' },
];

export default function WatchlistTab({
  catalog,
  watchlist,
  ratings,
  nowWatchingId,
  profile,
  onSelectTitle,
  onWatchNow,
  onClearNowWatching,
  onRate,
  onRemoveWatchlist,
  onNavigateTab,
}) {
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'movie' | 'series'
  const [sortBy, setSortBy] = useState('recent'); // 'recent' | 'match' | 'imdb'
  const [ratingCardId, setRatingCardId] = useState(null);

  const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);

  const allWatchlistItems = useMemo(() => {
    return (watchlist || [])
      .map((id, idx) => {
        const item = catalogMap.get(id);
        if (!item) return null;
        const { matchPct, reason } = scoreItem(item, profile, ratings);
        return {
          ...item,
          matchPct,
          reason,
          addedOrder: idx,
        };
      })
      .filter(Boolean);
  }, [watchlist, catalogMap, profile, ratings]);

  const counts = useMemo(() => {
    let movie = 0;
    let series = 0;
    for (const it of allWatchlistItems) {
      if (it.type === 'series') series += 1;
      else movie += 1;
    }
    return { all: allWatchlistItems.length, movie, series };
  }, [allWatchlistItems]);

  const displayedItems = useMemo(() => {
    const filtered = allWatchlistItems.filter((it) =>
      mediaFilter === 'all' ? true : it.type === mediaFilter
    );

    if (sortBy === 'match') {
      return [...filtered].sort((a, b) => b.matchPct - a.matchPct || (b.imdb || 0) - (a.imdb || 0));
    }
    if (sortBy === 'imdb') {
      return [...filtered].sort((a, b) => (b.imdb || 0) - (a.imdb || 0) || b.matchPct - a.matchPct);
    }
    return filtered; // preserves recently-added order (newest first)
  }, [allWatchlistItems, mediaFilter, sortBy]);

  const nowWatchingItem = useMemo(
    () => (nowWatchingId ? catalogMap.get(nowWatchingId) || null : null),
    [nowWatchingId, catalogMap]
  );

  const handlePickForMe = () => {
    if (displayedItems.length === 0) return;
    // Prefer an item not currently playing; pick randomly among the top half by Match %
    const pool = displayedItems.filter((it) => it.id !== nowWatchingId);
    const list = pool.length > 0 ? pool : displayedItems;
    const ranked = [...list].sort((a, b) => b.matchPct - a.matchPct);
    const topPool = ranked.slice(0, Math.max(1, Math.min(4, ranked.length)));
    const picked = topPool[Math.floor(Math.random() * topPool.length)];
    if (picked) onSelectTitle(picked);
  };

  const handleCardRate = (item, tier) => {
    setRatingCardId(null);
    onRate(item, tier);
  };

  return (
    <section className="tab-view watchlist-tab" aria-label="My Watchlist">
      {/* Header Row */}
      <div className="wn-top-row">
        <div className="discover-top__title-wrap">
          <h1 className="page-heading">Watchlist</h1>
          <span className="discover-count">{counts.all}</span>
        </div>

        {displayedItems.length >= 2 && (
          <button
            type="button"
            id="wl-pick-one-btn"
            className="refresh-pill-btn"
            onClick={handlePickForMe}
            title="Pick a top match from your Watchlist"
          >
            <Shuffle size={13} />
            <span>Pick One</span>
          </button>
        )}
      </div>

      {/* Active Now Watching Banner */}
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

      {counts.all === 0 ? (
        <div className="empty-state-card wl-empty-card">
          <div className="wl-empty-icon">
            <Bookmark size={28} className="gold-icon" />
          </div>
          <h2>Your Watchlist is empty</h2>
          <p>
            Save Hollywood movies or series from <strong>Watch Next</strong>,{' '}
            <strong>Movies</strong>, or <strong>Series</strong> to queue them up here. Saved titles
            stay in your Watchlist and won&rsquo;t repeat in Watch Next.
          </p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="primary-gold-btn"
              onClick={() => onNavigateTab('watchnext')}
            >
              <Play size={14} fill="#09090b" stroke="#09090b" />
              <span>Go to Watch Next</span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onNavigateTab('movies')}
            >
              <Film size={14} />
              <span>Explore Movies</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Movies / Series Segmented Filter */}
          <div className="wn-filter-row">
            <div className="segmented-pill segmented-pill--full" role="tablist" aria-label="Filter Watchlist">
              <button
                type="button"
                id="wl-filter-all"
                role="tab"
                aria-selected={mediaFilter === 'all'}
                className={`segmented-pill__btn ${mediaFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setMediaFilter('all')}
              >
                <Sparkles size={13} />
                <span>All ({counts.all})</span>
              </button>
              <button
                type="button"
                id="wl-filter-movie"
                role="tab"
                aria-selected={mediaFilter === 'movie'}
                className={`segmented-pill__btn ${mediaFilter === 'movie' ? 'is-active' : ''}`}
                onClick={() => setMediaFilter('movie')}
              >
                <Film size={13} />
                <span>Movies ({counts.movie})</span>
              </button>
              <button
                type="button"
                id="wl-filter-series"
                role="tab"
                aria-selected={mediaFilter === 'series'}
                className={`segmented-pill__btn ${mediaFilter === 'series' ? 'is-active' : ''}`}
                onClick={() => setMediaFilter('series')}
              >
                <Tv size={13} />
                <span>Series ({counts.series})</span>
              </button>
            </div>
          </div>

          {/* Sort Pills */}
          <div className="pill-row pill-row--tight" role="group" aria-label="Sort Watchlist">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`filter-pill filter-pill--sm ${sortBy === opt.id ? 'is-active' : ''}`}
                onClick={() => setSortBy(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Watchlist Items List */}
          {displayedItems.length === 0 ? (
            <div className="empty-state-card">
              <p>
                No {mediaFilter === 'series' ? 'series' : 'movies'} saved in your Watchlist yet.
              </p>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => onNavigateTab(mediaFilter === 'series' ? 'series' : 'movies')}
              >
                Browse Hollywood {mediaFilter === 'series' ? 'Series' : 'Movies'}
              </button>
            </div>
          ) : (
            <div className="wl-list">
              {displayedItems.map((item) => {
                const isNowWatching = nowWatchingId === item.id;
                const isRatingOpen = ratingCardId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`wl-card ${isNowWatching ? 'wl-card--watching' : ''}`}
                  >
                    <div
                      className="wl-card__main"
                      onClick={() => onSelectTitle(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectTitle(item);
                        }
                      }}
                    >
                      <div className="wl-card__poster">
                        <CinemaPoster item={item} />
                      </div>

                      <div className="wl-card__body">
                        <div className="wl-card__badges">
                          <span
                            className={`badge-match ${
                              item.matchPct >= 88 ? 'match-high' : 'match-mid'
                            }`}
                          >
                            {item.matchPct}% Match
                          </span>
                          <span className="badge-imdb badge-imdb--inline">
                            <Star size={11} fill="#F5C518" stroke="#F5C518" />
                            <span>{Number(item.imdb || 0).toFixed(1)}</span>
                          </span>
                          {item.rt && <span className="wn-rt-chip">RT {item.rt}%</span>}
                        </div>

                        <h2 className="wl-card__title">{item.title}</h2>

                        <div className="wl-card__meta">
                          <span>{item.type === 'series' ? 'Series' : 'Movie'}</span>
                          <span className="dot">•</span>
                          <span>{item.year}</span>
                          <span className="dot">•</span>
                          <span>{formatRuntimeOrSeasons(item)}</span>
                          {item.type === 'movie' && getFinishTimeLabel(item) && (
                            <>
                              <span className="dot">•</span>
                              <span>{getFinishTimeLabel(item)}</span>
                            </>
                          )}
                        </div>

                        <div className="genre-chip-row">
                          {getItemGenres(item).slice(0, 3).map((g) => (
                            <span key={g} className="genre-mini-pill">
                              {g}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Action Row OR Inline 4-Tier Quick Rating */}
                    {isRatingOpen ? (
                      <div className="wl-card__rate-bar">
                        <div className="wn-quick-rate-bar__head">
                          <span>Watched it? Rate to move to History:</span>
                          <button
                            type="button"
                            className="inline-link-btn"
                            onClick={() => setRatingCardId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                        <div className="wl-tier-row">
                          <button
                            type="button"
                            className="wl-tier-btn wl-tier-btn--disliked"
                            onClick={() => handleCardRate(item, 'disliked')}
                          >
                            <ThumbsDown size={14} />
                            <span>Disliked</span>
                          </button>
                          <button
                            type="button"
                            className="wl-tier-btn wl-tier-btn--okayish"
                            onClick={() => handleCardRate(item, 'okayish')}
                          >
                            <Minus size={14} />
                            <span>Okayish</span>
                          </button>
                          <button
                            type="button"
                            className="wl-tier-btn wl-tier-btn--liked"
                            onClick={() => handleCardRate(item, 'liked')}
                          >
                            <ThumbsUp size={14} />
                            <span>Liked</span>
                          </button>
                          <button
                            type="button"
                            className="wl-tier-btn wl-tier-btn--loved"
                            onClick={() => handleCardRate(item, 'loved')}
                          >
                            <Heart size={14} fill="currentColor" />
                            <span>Loved</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="wl-card__actions">
                        <button
                          type="button"
                          className={`wl-action-btn wl-action-btn--play ${
                            isNowWatching ? 'is-watching' : ''
                          }`}
                          onClick={() => onWatchNow(item)}
                        >
                          <Play
                            size={13}
                            fill={isNowWatching ? '#09090b' : 'currentColor'}
                          />
                          <span>{isNowWatching ? 'Watching Now' : 'Watch Now'}</span>
                        </button>

                        <button
                          type="button"
                          className="wl-action-btn"
                          onClick={() => setRatingCardId(item.id)}
                        >
                          <CheckCircle2 size={13} />
                          <span>Watched</span>
                        </button>

                        <button
                          type="button"
                          className="wl-action-btn wl-action-btn--remove"
                          onClick={() => onRemoveWatchlist(item)}
                          aria-label={`Remove ${item.title} from Watchlist`}
                          title="Remove from Watchlist"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
