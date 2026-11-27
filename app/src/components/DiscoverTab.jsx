import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  Star,
  Bookmark,
  Sparkles,
  Globe,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { GENRES, LANGUAGES } from '../data/catalog';
import {
  buildDiscoverShelves,
  formatRuntimeOrSeasons,
  scoreItem,
} from '../engine/tasteEngine';
import { searchTmdbLive } from '../services/liveApis';
import CinemaPoster from './CinemaPoster';
import TitleCard from './TitleCard';

export default function DiscoverTab({
  mediaType, // 'movie' | 'series'
  catalog,
  ratings,
  watchlist,
  profile,
  apiKeys,
  onSelectTitle,
  onToggleWatchlist,
  onAddLiveTitle,
}) {
  const [language, setLanguage] = useState('All');
  const [genre, setGenre] = useState('All');
  const [query, setQuery] = useState('');
  const [liveResults, setLiveResults] = useState([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const typeCatalog = useMemo(
    () => catalog.filter((item) => item.type === mediaType),
    [catalog, mediaType]
  );

  // Local search results when typing
  const localSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return typeCatalog
      .filter((item) => {
        if (language !== 'All' && item.language !== language) return false;
        const hay = `${item.title} ${item.director || ''} ${(item.genres || []).join(' ')} ${(
          item.cast || []
        ).join(' ')} ${item.language} ${item.year}`.toLowerCase();
        return hay.includes(q);
      })
      .map((item) => {
        const { matchPct, reason } = scoreItem(item, profile, ratings);
        return { ...item, matchPct, reason };
      })
      .sort((a, b) => b.matchPct - a.matchPct);
  }, [typeCatalog, query, language, profile, ratings]);

  const { hero, filteredGrid, shelves } = useMemo(
    () =>
      buildDiscoverShelves({
        items: typeCatalog,
        profile,
        ratings,
        watchlist,
        languageFilter: language,
        genreFilter: genre,
      }),
    [typeCatalog, profile, ratings, watchlist, language, genre]
  );

  const handleLiveSearch = async (e) => {
    e?.preventDefault();
    if (!apiKeys?.tmdbKey || query.trim().length < 2) return;
    setLiveLoading(true);
    setLiveError('');
    try {
      const results = await searchTmdbLive(query, mediaType, apiKeys.tmdbKey);
      const existingIds = new Set(catalog.map((c) => c.id));
      const enriched = results
        .filter((r) => !existingIds.has(r.id))
        .map((r) => {
          const { matchPct, reason } = scoreItem(r, profile, ratings);
          return { ...r, matchPct, reason };
        });
      setLiveResults(enriched);
      if (enriched.length === 0) {
        setLiveError('No additional live TMDB titles found for that query.');
      }
    } catch (err) {
      setLiveError(err.message || 'TMDB live search failed.');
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

  const headingLabel = mediaType === 'series' ? 'Series' : 'Movies';

  return (
    <section className="tab-view discover-tab" aria-label={`Discover ${headingLabel}`}>
      {/* Header & Inline Search */}
      <div className="discover-top">
        <div className="discover-top__head">
          <h1 className="page-heading">{headingLabel}</h1>
          <span className="discover-count">{typeCatalog.length} titles</span>
        </div>

        <form className="search-bar" onSubmit={handleLiveSearch}>
          <Search size={16} className="search-bar__icon" />
          <input
            type="search"
            id={`search-${mediaType}`}
            className="search-bar__input"
            placeholder={
              apiKeys?.tmdbKey
                ? `Search ${headingLabel.toLowerCase()} or hit Enter for live TMDB...`
                : `Search ${headingLabel.toLowerCase()}, directors, cast...`
            }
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
          {apiKeys?.tmdbKey && query.trim().length >= 2 && (
            <button
              type="submit"
              className="search-bar__tmdb-btn"
              disabled={liveLoading}
              title="Search live TMDB"
            >
              {liveLoading ? <Loader2 size={14} className="spin" /> : <Globe size={14} />}
              <span>TMDB</span>
            </button>
          )}
        </form>
      </div>

      {/* Language Filter Pills */}
      <div className="pill-row" role="group" aria-label="Language filter">
        {LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            className={`filter-pill ${language === lang ? 'is-active' : ''}`}
            onClick={() => setLanguage(lang)}
          >
            {lang}
          </button>
        ))}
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

      {/* ==================== SEARCH RESULTS MODE ==================== */}
      {query.trim() ? (
        <div className="search-results-block">
          <div className="shelf-head">
            <h2>
              Catalog Matches <span>({localSearchResults?.length || 0})</span>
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
              No built-in {headingLabel.toLowerCase()} matched “{query}”.
              {apiKeys?.tmdbKey ? (
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={handleLiveSearch}
                >
                  Search live on TMDB →
                </button>
              ) : (
                <span> Add a free TMDB key in Profile to search worldwide titles.</span>
              )}
            </div>
          )}

          {liveError && <p className="live-note">{liveError}</p>}

          {liveResults.length > 0 && (
            <div className="live-results-section">
              <div className="shelf-head">
                <h2>
                  Live TMDB Results <span>({liveResults.length})</span>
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
                    #1 {language !== 'All' ? `${language} ` : ''}
                    {genre !== 'All' ? `${genre} ` : ''}Pick For You
                  </span>
                </div>

                <h2 className="hero-pick__title">{hero.title}</h2>

                <div className="hero-pick__badges">
                  <span className="badge-match match-high">{hero.matchPct}% Match</span>
                  <span className="badge-imdb">
                    <Star size={11} fill="#F5C518" stroke="#F5C518" />
                    <span>{hero.imdb.toFixed(1)}</span>
                  </span>
                  <span className={`badge-lang badge-lang--${hero.language.toLowerCase()}`}>
                    {hero.language}
                  </span>
                </div>

                <div className="hero-pick__meta">
                  <span>{hero.year}</span>
                  <span className="dot">•</span>
                  <span>{formatRuntimeOrSeasons(hero)}</span>
                  <span className="dot">•</span>
                  <span>{(hero.genres || []).slice(0, 2).join(', ')}</span>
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
                  {genre} {headingLabel} <span>({filteredGrid.length})</span>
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
                  <p>
                    No {language !== 'All' ? language : ''} {genre} {headingLabel.toLowerCase()} yet.
                    Switch language to All to explore more.
                  </p>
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
        </>
      )}
    </section>
  );
}
