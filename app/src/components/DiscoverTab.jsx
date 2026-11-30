import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Star,
  Bookmark,
  Sparkles,
  Globe,
  Loader2,
  SlidersHorizontal,
  PlusCircle,
  Users,
  User,
  RefreshCw,
} from 'lucide-react';
import { GENRES } from '../data/catalog';
import {
  buildDiscoverShelves,
  formatRuntimeOrSeasons,
  getItemGenres,
  scoreItem,
} from '../engine/tasteEngine';
import {
  searchFreeLive,
  searchTmdbLive,
  searchTmdbPeople,
} from '../services/liveApis';
import CinemaPoster from './CinemaPoster';
import TitleCard from './TitleCard';

export default function DiscoverTab({
  mediaType, // 'movie' | 'series'
  catalog,
  ratings,
  watchlist,
  profile,
  apiKeys,
  refreshEpoch,
  cooledOnRefresh,
  refreshing,
  loadingMore,
  onRefresh,
  onSelectTitle,
  onSelectPerson,
  onToggleWatchlist,
  onAddLiveTitle,
  onLoadMoreFromTmdb,
}) {
  const [genre, setGenre] = useState('All');
  const [query, setQuery] = useState('');
  const [liveResults, setLiveResults] = useState([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');

  // Actor / Actress / Director Picker state
  const [showActorPicker, setShowActorPicker] = useState(false);
  const [actorQuery, setActorQuery] = useState('');
  const [livePeople, setLivePeople] = useState([]);
  const [peopleLoading, setPeopleLoading] = useState(false);

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const typeCatalog = useMemo(
    () => catalog.filter((item) => item.type === mediaType),
    [catalog, mediaType]
  );

  // Watched / rated titles move exclusively to Already Seen — never appear in Movies / Series / Genres
  const unseenTypeCatalog = useMemo(
    () => typeCatalog.filter((item) => !ratings?.[item.id]),
    [typeCatalog, ratings]
  );

  // Extract top Actors, Actresses & Directors from this tab's catalog, boosted by user Taste DNA
  const catalogStars = useMemo(() => {
    const counts = new Map();
    const affinity = new Map();

    for (const item of typeCatalog) {
      const rTier = ratings[item.id]?.tier;
      const bonus = rTier === 'loved' ? 3 : rTier === 'liked' ? 1.5 : 0;
      for (const actor of item.cast || []) {
        if (!actor) continue;
        counts.set(actor, (counts.get(actor) || 0) + 1);
        affinity.set(actor, (affinity.get(actor) || 0) + 1 + bonus);
      }
    }

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count, score: affinity.get(name) || count }))
      .sort((a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name));
  }, [typeCatalog, ratings]);

  const featuredStars = useMemo(() => catalogStars.slice(0, 14), [catalogStars]);

  const filteredLocalStars = useMemo(() => {
    const q = actorQuery.trim().toLowerCase();
    if (!q) return catalogStars.slice(0, 30);
    return catalogStars.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 24);
  }, [catalogStars, actorQuery]);

  // Debounced live TMDB person search when typing inside the Actor/Actress Picker
  useEffect(() => {
    if (!showActorPicker || !apiKeys?.tmdbKey) {
      setLivePeople([]);
      return;
    }
    const q = actorQuery.trim();
    if (q.length < 2) {
      setLivePeople([]);
      return;
    }
    let cancelled = false;
    setPeopleLoading(true);
    const timer = window.setTimeout(() => {
      searchTmdbPeople(q, apiKeys.tmdbKey)
        .then((res) => {
          if (!cancelled) setLivePeople(res);
        })
        .finally(() => {
          if (!cancelled) setPeopleLoading(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [actorQuery, showActorPicker, apiKeys?.tmdbKey]);

  // Local search results when typing (unwatched only)
  const localSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return unseenTypeCatalog
      .filter((item) => {
        const hay = `${item.title} ${item.director || ''} ${(item.genres || []).join(' ')} ${(
          item.cast || []
        ).join(' ')} ${item.year}`.toLowerCase();
        return hay.includes(q);
      })
      .map((item) => {
        const { matchPct, reason } = scoreItem(item, profile, ratings);
        return { ...item, matchPct, reason };
      })
      .sort((a, b) => b.matchPct - a.matchPct);
  }, [unseenTypeCatalog, query, profile, ratings]);

  const { hero, filteredGrid, shelves, frontRowIds } = useMemo(
    () =>
      buildDiscoverShelves({
        items: unseenTypeCatalog,
        profile,
        ratings,
        watchlist,
        genreFilter: genre,
        refreshEpoch,
        cooledOnRefresh,
      }),
    [unseenTypeCatalog, profile, ratings, watchlist, genre, refreshEpoch, cooledOnRefresh]
  );

  const handleLiveSearch = async (e) => {
    e?.preventDefault();
    if (query.trim().length < 2) return;
    setLiveLoading(true);
    setLiveError('');
    try {
      const results = apiKeys?.tmdbKey
        ? await searchTmdbLive(query, mediaType, apiKeys.tmdbKey)
        : await searchFreeLive(query, mediaType);
      const existingIds = new Set(catalog.map((c) => c.id));
      const existingTitles = new Set(catalog.map((c) => c.title.toLowerCase()));
      const enriched = results
        .filter(
          (r) =>
            !ratings?.[r.id] &&
            !existingIds.has(r.id) &&
            !existingTitles.has(r.title.toLowerCase())
        )
        .map((r) => {
          const { matchPct, reason } = scoreItem(r, profile, ratings);
          return { ...r, matchPct, reason };
        });
      setLiveResults(enriched);
      if (enriched.length === 0) {
        setLiveError('No additional unwatched live titles found for that query.');
      }
    } catch (err) {
      setLiveError(err.message || 'Live search failed.');
    } finally {
      setLiveLoading(false);
    }
  };

  const handleClearSearch = () => {
    setQuery('');
    setLiveResults([]);
    setLiveError('');
  };

  const handleSelectLive = (item) => {
    onAddLiveTitle?.(item);
    onSelectTitle(item);
  };

  const handlePickActor = (name) => {
    setShowActorPicker(false);
    setActorQuery('');
    onSelectPerson?.(name);
  };

  const headingLabel = mediaType === 'series' ? 'Hollywood Series' : 'Hollywood Movies';
  const shortLabel = mediaType === 'series' ? 'Series' : 'Movies';

  return (
    <section className="tab-view discover-tab" aria-label={`Discover ${headingLabel}`}>
      {/* Header & Inline Search */}
      <div className="discover-top">
        <div className="discover-top__head">
          <div className="discover-top__title-wrap">
            <h1 className="page-heading">{headingLabel}</h1>
            <span className="discover-count">{unseenTypeCatalog.length}</span>
          </div>
          <button
            type="button"
            id={`refresh-${mediaType}`}
            className="refresh-pill-btn"
            disabled={refreshing}
            onClick={() => onRefresh?.(mediaType, frontRowIds)}
            title="Refresh list with fresh picks & new TMDB arrivals"
          >
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
            <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </div>

        <form className="search-bar" onSubmit={handleLiveSearch}>
          <Search size={16} className="search-bar__icon" />
          <input
            type="search"
            id={`search-${mediaType}`}
            className="search-bar__input"
            placeholder={`Search any Hollywood ${shortLabel.toLowerCase()} or hit Enter for live search...`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) {
                setLiveResults([]);
                setLiveError('');
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="search-bar__clear"
              onClick={handleClearSearch}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
          {query.trim().length >= 2 && (
            <button
              type="submit"
              className="search-bar__tmdb-btn"
              disabled={liveLoading}
              title={apiKeys?.tmdbKey ? 'Search live TMDB' : 'Live worldwide search'}
            >
              {liveLoading ? <Loader2 size={14} className="spin" /> : <Globe size={14} />}
              <span>{apiKeys?.tmdbKey ? 'TMDB' : 'Live'}</span>
            </button>
          )}
        </form>
      </div>

      {/* Genre Filter Chips */}
      {!query.trim() && (
        <div className="genre-strip" role="group" aria-label="Genre filter">
          <button
            type="button"
            className={`genre-chip ${genre === 'All' ? 'is-active' : ''}`}
            onClick={() => setGenre('All')}
          >
            <SlidersHorizontal size={12} />
            <span>All Genres</span>
          </button>
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              className={`genre-chip ${genre === g ? 'is-active' : ''}`}
              onClick={() => setGenre(genre === g ? 'All' : g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {/* Actors & Actresses Filter Strip */}
      {!query.trim() && (
        <div className="star-strip" role="group" aria-label="Filter by Actor or Actress">
          <button
            type="button"
            id={`open-actor-picker-${mediaType}`}
            className="star-chip star-chip--picker"
            onClick={() => setShowActorPicker(true)}
          >
            <Users size={12} />
            <span>Actors &amp; Stars</span>
          </button>
          {featuredStars.map((star) => (
            <button
              key={star.name}
              type="button"
              className="star-chip"
              onClick={() => handlePickActor(star.name)}
            >
              <span>{star.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Searchable Actor / Actress Picker Modal */}
      {showActorPicker && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowActorPicker(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Browse by Actor or Actress"
        >
          <div className="detail-sheet actor-picker-sheet">
            <div className="detail-sheet__handle-row">
              <div className="detail-sheet__handle" />
              <button
                type="button"
                className="icon-circle-btn detail-sheet__close"
                onClick={() => setShowActorPicker(false)}
                aria-label="Close actor picker"
              >
                <X size={18} />
              </button>
            </div>

            <div className="detail-sheet__scroll">
              <div className="discover-top__head">
                <h2 className="actor-picker-title">Actors, Actresses &amp; Directors</h2>
              </div>

              <div className="search-bar">
                <Search size={16} className="search-bar__icon" />
                <input
                  type="search"
                  id="actor-picker-input"
                  className="search-bar__input"
                  placeholder={
                    apiKeys?.tmdbKey
                      ? 'Search any Hollywood actor, actress, or director...'
                      : 'Filter actors & actresses in your library...'
                  }
                  value={actorQuery}
                  onChange={(e) => setActorQuery(e.target.value)}
                  autoFocus
                />
                {actorQuery && (
                  <button
                    type="button"
                    className="search-bar__clear"
                    onClick={() => setActorQuery('')}
                    aria-label="Clear actor search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* Live TMDB People Results when typing */}
              {peopleLoading && (
                <div className="person-loading">
                  <Loader2 size={16} className="spin gold-icon" />
                  <span>Searching Hollywood stars on TMDB...</span>
                </div>
              )}

              {livePeople.length > 0 && (
                <div className="actor-picker-section">
                  <div className="dna-section__title">Live TMDB Matches</div>
                  <div className="actor-list">
                    {livePeople.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="actor-row"
                        onClick={() => handlePickActor(p.name)}
                      >
                        <div className="actor-row__avatar">
                          {p.profileUrl ? (
                            <img src={p.profileUrl} alt={p.name} referrerPolicy="no-referrer" />
                          ) : (
                            <User size={16} />
                          )}
                        </div>
                        <div className="actor-row__info">
                          <div className="actor-row__name">{p.name}</div>
                          <div className="actor-row__sub">
                            {p.department}
                            {p.knownFor ? ` · ${p.knownFor}` : ''}
                          </div>
                        </div>
                        <span className="chip-arrow" aria-hidden="true">›</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Library Stars Grid */}
              <div className="actor-picker-section">
                <div className="dna-section__title">
                  {actorQuery.trim() ? 'In Your Library' : 'Popular Stars in Your Library'}
                </div>
                {filteredLocalStars.length > 0 ? (
                  <div className="actor-chips-cloud">
                    {filteredLocalStars.map((star) => (
                      <button
                        key={star.name}
                        type="button"
                        className="person-link-chip"
                        onClick={() => handlePickActor(star.name)}
                      >
                        <span>{star.name}</span>
                        <span className="star-count-tag">{star.count}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted-tiny">
                    No library star matched “{actorQuery}”.
                    {!apiKeys?.tmdbKey && ' Add a free TMDB key in Profile to search any actor worldwide.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SEARCH RESULTS MODE ==================== */}
      {query.trim() ? (
        <div className="search-results-block">
          <div className="shelf-head">
            <h2>
              Library Matches <span>({localSearchResults?.length || 0})</span>
            </h2>
          </div>

          {localSearchResults && localSearchResults.length > 0 ? (
            <div className="poster-grid">
              {localSearchResults.map((item) => (
                <TitleCard
                  key={item.id}
                  item={item}
                  matchPct={item.matchPct}
                  ratingTier={ratings[item.id]?.tier}
                  inWatchlist={watchlistSet.has(item.id)}
                  onSelect={onSelectTitle}
                />
              ))}
            </div>
          ) : (
            <div className="search-empty-inline">
              No titles in your current list matched “{query}”.
              <button
                type="button"
                className="inline-link-btn"
                onClick={handleLiveSearch}
              >
                Search live online →
              </button>
            </div>
          )}

          {liveError && <p className="live-note">{liveError}</p>}

          {liveResults.length > 0 && (
            <div className="live-results-section">
              <div className="shelf-head">
                <h2>
                  Live Results <span>({liveResults.length})</span>
                </h2>
                <span className="shelf-sub">Tap any title to inspect, rate, or save to SMDB</span>
              </div>
              <div className="poster-grid">
                {liveResults.map((item) => (
                  <TitleCard
                    key={item.id}
                    item={item}
                    matchPct={item.matchPct}
                    ratingTier={ratings[item.id]?.tier}
                    inWatchlist={watchlistSet.has(item.id)}
                    onSelect={handleSelectLive}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ==================== DISCOVERY FEED ==================== */
        <>
          {/* Featured #1 Pick Hero Card */}
          {hero && (
            <article
              className="hero-pick"
              onClick={() => onSelectTitle(hero)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTitle(hero);
                }
              }}
            >
              <div className="hero-pick__poster">
                <CinemaPoster item={hero} variant="hero" />
              </div>

              <div className="hero-pick__content">
                <div className="hero-pick__eyebrow">
                  <Sparkles size={12} className="gold-icon" />
                  <span>
                    #1 {genre !== 'All' ? `${genre} ` : ''}Pick For You
                  </span>
                </div>

                <h2 className="hero-pick__title">{hero.title}</h2>

                <div className="hero-pick__badges">
                  <span className="badge-match match-high">{hero.matchPct}% Match</span>
                  <span className="badge-imdb">
                    <Star size={11} fill="#F5C518" stroke="#F5C518" />
                    <span>{hero.imdb.toFixed(1)}</span>
                  </span>
                </div>

                <div className="hero-pick__meta">
                  <span>{hero.year}</span>
                  <span className="dot">•</span>
                  <span>{formatRuntimeOrSeasons(hero)}</span>
                </div>

                <div className="genre-chip-row">
                  {getItemGenres(hero).slice(0, 3).map((g) => (
                    <span key={g} className="genre-mini-pill">
                      {g}
                    </span>
                  ))}
                </div>

                <p className="hero-pick__why">{hero.reason}</p>

                <div className="hero-pick__actions">
                  <button
                    type="button"
                    className="primary-gold-btn primary-gold-btn--sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTitle(hero);
                    }}
                  >
                    Rate &amp; Reviews
                  </button>
                  <button
                    type="button"
                    className={`secondary-btn secondary-btn--sm ${
                      watchlistSet.has(hero.id) ? 'is-saved' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(hero);
                    }}
                  >
                    <Bookmark
                      size={14}
                      fill={watchlistSet.has(hero.id) ? '#F5C518' : 'none'}
                      stroke={watchlistSet.has(hero.id) ? '#F5C518' : 'currentColor'}
                    />
                    <span>{watchlistSet.has(hero.id) ? 'Saved' : 'Watchlist'}</span>
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* Genre-Filtered Grid OR Dynamically Ordered Horizontal Shelves */}
          {filteredGrid ? (
            <div className="filtered-genre-section">
              <div className="shelf-head">
                <h2>
                  {genre} {shortLabel} <span>({filteredGrid.length})</span>
                </h2>
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => setGenre('All')}
                >
                  Show all shelves
                </button>
              </div>
              {filteredGrid.length > 0 ? (
                <div className="poster-grid">
                  {filteredGrid.map((item) => (
                    <TitleCard
                      key={item.id}
                      item={item}
                      matchPct={item.matchPct}
                      ratingTier={ratings[item.id]?.tier}
                      inWatchlist={watchlistSet.has(item.id)}
                      onSelect={onSelectTitle}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state-card">
                  <p>No {genre} {shortLabel.toLowerCase()} in your current list yet.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="shelves-container">
              {shelves.map((shelf) => (
                <section key={shelf.id} className="shelf" aria-label={shelf.title}>
                  <div className="shelf-head">
                    <div>
                      <h2>{shelf.title}</h2>
                      {shelf.subtitle && <p className="shelf-sub">{shelf.subtitle}</p>}
                    </div>
                    <span className="shelf-count">{shelf.items.length}</span>
                  </div>

                  <div className="shelf-rail">
                    {shelf.items.map((item) => (
                      <TitleCard
                        key={`${shelf.id}-${item.id}`}
                        item={item}
                        matchPct={item.matchPct}
                        ratingTier={ratings[item.id]?.tier}
                        inWatchlist={watchlistSet.has(item.id)}
                        onSelect={onSelectTitle}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Unlimited TMDB Hollywood Catalog Expansion Footer */}
          <div className="load-more-bar">
            {apiKeys?.tmdbKey ? (
              <button
                type="button"
                id={`load-more-${mediaType}`}
                className="primary-gold-btn"
                disabled={loadingMore}
                onClick={() => onLoadMoreFromTmdb?.(mediaType, genre)}
              >
                {loadingMore ? <Loader2 size={15} className="spin" /> : <PlusCircle size={15} />}
                <span>
                  {loadingMore
                    ? 'Fetching more Hollywood titles from TMDB...'
                    : genre !== 'All'
                    ? `Load More ${genre} ${shortLabel} from TMDB`
                    : `Load More Hollywood ${shortLabel} from TMDB`}
                </span>
              </button>
            ) : (
              <p className="muted-tiny">
                Showing {typeCatalog.length} curated Hollywood {shortLabel.toLowerCase()}. Use the
                search bar above for live worldwide search, or add a free TMDB key in Profile to
                stream unlimited Hollywood releases into your shelves.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
