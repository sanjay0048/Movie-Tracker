import React, { useMemo, useRef, useState } from 'react';
import {
  Layers,
  LayoutGrid,
  Heart,
  ThumbsUp,
  Minus,
  ThumbsDown,
  SkipForward,
  Undo2,
  Star,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Film,
  Tv,
  Info,
} from 'lucide-react';
import { LANGUAGES } from '../data/catalog';
import CinemaPoster from './CinemaPoster';
import { formatRuntimeOrSeasons, scoreItem } from '../engine/tasteEngine';

/**
 * Interleaves items across Hollywood, Tamil, and Malayalam so onboarding
 * gives an immediate balanced taste across all three cinemas.
 */
function interleaveStarterQueue(items) {
  const starters = items.filter((i) => i.starter);
  const rest = items.filter((i) => !i.starter);

  const interleave = (list) => {
    const buckets = {
      Hollywood: list.filter((x) => x.language === 'Hollywood'),
      Tamil: list.filter((x) => x.language === 'Tamil'),
      Malayalam: list.filter((x) => x.language === 'Malayalam'),
    };
    const out = [];
    const maxLen = Math.max(
      buckets.Hollywood.length,
      buckets.Tamil.length,
      buckets.Malayalam.length
    );
    for (let i = 0; i < maxLen; i++) {
      if (buckets.Hollywood[i]) out.push(buckets.Hollywood[i]);
      if (buckets.Tamil[i]) out.push(buckets.Tamil[i]);
      if (buckets.Malayalam[i]) out.push(buckets.Malayalam[i]);
    }
    return out;
  };

  return [...interleave(starters), ...interleave(rest)];
}

export default function RateTab({
  catalog,
  ratings,
  skipped,
  profile,
  canUndo,
  onRate,
  onSkip,
  onUndo,
  onResetSkipped,
  onSelectTitle,
  onNavigateTab,
}) {
  const [mediaType, setMediaType] = useState('movie');
  const [language, setLanguage] = useState('All');
  const [viewMode, setViewMode] = useState('stack'); // 'stack' | 'grid'

  // Strict horizontal-only swipe physics (vertical scroll is NEVER intercepted)
  const [dragX, setDragX] = useState(0);
  const [isDraggingX, setIsDraggingX] = useState(false);
  const [exitDir, setExitDir] = useState(null);
  const dragOrigin = useRef(null);
  const lockedAxis = useRef(null); // 'x' | 'y' | null
  const didDrag = useRef(false);

  const skippedSet = useMemo(() => new Set(skipped), [skipped]);

  const orderedMediaCatalog = useMemo(() => {
    const byType = catalog.filter((item) => item.type === mediaType);
    return interleaveStarterQueue(byType);
  }, [catalog, mediaType]);

  const queue = useMemo(() => {
    const filtered = orderedMediaCatalog.filter((item) => {
      if (language !== 'All' && item.language !== language) return false;
      if (ratings[item.id]) return false;
      if (skippedSet.has(item.id)) return false;
      return true;
    });
    return filtered.map((item) => {
      const { matchPct, reason } = scoreItem(item, profile, ratings);
      return { ...item, matchPct, reason };
    });
  }, [orderedMediaCatalog, language, ratings, skippedSet, profile]);

  const currentCard = queue[0] || null;
  const nextCard = queue[1] || null;
  const thirdCard = queue[2] || null;

  const ratedInMediaCount = useMemo(
    () =>
      catalog.filter((it) => it.type === mediaType && Boolean(ratings[it.id])).length,
    [catalog, mediaType, ratings]
  );

  const triggerCardAction = (item, actionType) => {
    if (!item || exitDir) return;
    setExitDir(actionType);
    window.setTimeout(() => {
      if (actionType === 'skip') {
        onSkip(item);
      } else {
        onRate(item, actionType);
      }
      setExitDir(null);
      setDragX(0);
      setIsDraggingX(false);
    }, 185);
  };

  // Horizontal-only swipe handlers — vertical gestures yield immediately to native page scroll
  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragOrigin.current = { x: e.clientX, y: e.clientY };
    lockedAxis.current = null;
    didDrag.current = false;
  };

  const handlePointerMove = (e) => {
    if (!dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;

    if (!lockedAxis.current) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      // Yield immediately to vertical scrolling unless unmistakably horizontal
      if (Math.abs(dx) > Math.abs(dy) * 1.45) {
        lockedAxis.current = 'x';
        didDrag.current = true;
        setIsDraggingX(true);
      } else {
        lockedAxis.current = 'y';
        didDrag.current = true;
        dragOrigin.current = null;
        setDragX(0);
        setIsDraggingX(false);
        return;
      }
    }

    if (lockedAxis.current === 'x') {
      setDragX(dx);
    }
  };

  const handlePointerUp = () => {
    if (!dragOrigin.current || lockedAxis.current !== 'x' || !currentCard) {
      dragOrigin.current = null;
      lockedAxis.current = null;
      setDragX(0);
      setIsDraggingX(false);
      return;
    }

    const finalX = dragX;
    dragOrigin.current = null;
    lockedAxis.current = null;

    if (finalX > 105) {
      triggerCardAction(currentCard, 'liked');
    } else if (finalX < -105) {
      triggerCardAction(currentCard, 'disliked');
    } else {
      setDragX(0);
      setIsDraggingX(false);
    }
  };

  // Live horizontal-only swipe intent stamp
  let swipeIntent = null;
  if (isDraggingX) {
    if (dragX > 55) swipeIntent = 'liked';
    else if (dragX < -55) swipeIntent = 'disliked';
  }

  const cardStyle = (() => {
    if (exitDir === 'loved') return { transform: 'translate3d(0, -18px, 0) scale(1.03)', opacity: 0 };
    if (exitDir === 'liked') return { transform: 'translate3d(135%, 0, 0) rotate(12deg)', opacity: 0 };
    if (exitDir === 'disliked') return { transform: 'translate3d(-135%, 0, 0) rotate(-12deg)', opacity: 0 };
    if (exitDir === 'okayish') return { transform: 'translate3d(0, 14px, 0) scale(0.94)', opacity: 0 };
    if (exitDir === 'skip') return { transform: 'translate3d(0, 18px, 0) scale(0.92)', opacity: 0 };
    if (isDraggingX) {
      const rotate = Math.max(-12, Math.min(12, dragX * 0.05));
      return {
        transform: `translate3d(${dragX}px, 0, 0) rotate(${rotate}deg)`,
        transition: 'none',
      };
    }
    return {};
  })();

  const calibrationPct = Math.min(100, Math.round((profile.totalRated / 6) * 100));

  return (
    <section className="tab-view rate-tab" aria-label="Rate Movies and Series">
      {/* Compact Onboarding & Calibration Strip */}
      <div className="rate-header-bar">
        <div className="rate-header-bar__copy">
          <div className="rate-header-bar__title-row">
            <h1 className="page-heading">Rate &amp; Tune SMDB</h1>
            {profile.totalRated >= 3 && (
              <button
                type="button"
                className="jump-picks-btn"
                onClick={() => onNavigateTab(mediaType === 'series' ? 'series' : 'movies')}
              >
                <span>See Picks</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
          <p className="page-sub">
            {profile.totalRated < 6
              ? `Rated ${profile.totalRated}/6 starter titles — your Taste DNA updates live with every tap.`
              : `${profile.totalRated} rated • ${profile.persona.title}`}
          </p>
        </div>

        <div className="calibration-track" aria-hidden="true">
          <div className="calibration-fill" style={{ width: `${Math.max(8, calibrationPct)}%` }} />
        </div>
      </div>

      {/* Controls Row: Media Type Segmented Control + Stack/Grid Toggle + Undo */}
      <div className="rate-controls">
        <div className="segmented-pill" role="tablist" aria-label="Media type">
          <button
            type="button"
            id="rate-type-movie"
            role="tab"
            aria-selected={mediaType === 'movie'}
            className={`segmented-pill__btn ${mediaType === 'movie' ? 'is-active' : ''}`}
            onClick={() => setMediaType('movie')}
          >
            <Film size={14} />
            <span>Movies</span>
          </button>
          <button
            type="button"
            id="rate-type-series"
            role="tab"
            aria-selected={mediaType === 'series'}
            className={`segmented-pill__btn ${mediaType === 'series' ? 'is-active' : ''}`}
            onClick={() => setMediaType('series')}
          >
            <Tv size={14} />
            <span>Series</span>
          </button>
        </div>

        <div className="rate-controls__right">
          <button
            type="button"
            id="rate-undo-btn"
            className="icon-pill-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo last action"
            aria-label="Undo last rating or skip"
          >
            <Undo2 size={15} />
            <span>Undo</span>
          </button>

          <div className="view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              id="rate-view-stack"
              className={`view-toggle__btn ${viewMode === 'stack' ? 'is-active' : ''}`}
              onClick={() => setViewMode('stack')}
              aria-label="Card Stack view"
              title="Card Stack"
            >
              <Layers size={15} />
            </button>
            <button
              type="button"
              id="rate-view-grid"
              className={`view-toggle__btn ${viewMode === 'grid' ? 'is-active' : ''}`}
              onClick={() => setViewMode('grid')}
              aria-label="Quick Grid view"
              title="Quick Grid"
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Language Filter Pills */}
      <div className="pill-row-meta">
        <div className="pill-row" role="group" aria-label="Filter by language">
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
        <span className="queue-counter">
          {queue.length} left · {ratedInMediaCount} rated
        </span>
      </div>

      {/* Empty Queue State */}
      {queue.length === 0 ? (
        <div className="empty-state-card">
          <Sparkles size={28} className="gold-icon" />
          <h2>You’ve covered this queue!</h2>
          <p>
            {skipped.length > 0
              ? 'All unrated titles in this filter have been rated or skipped. Bring back skipped titles or jump into your personalized discovery shelves.'
              : 'Every title in this filter is rated! Check out your dynamically ranked shelves.'}
          </p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="primary-gold-btn"
              onClick={() => onNavigateTab(mediaType === 'series' ? 'series' : 'movies')}
            >
              <span>Open {mediaType === 'series' ? 'Series' : 'Movies'} Picks</span>
              <ArrowRight size={15} />
            </button>
            {skipped.length > 0 && (
              <button type="button" className="secondary-btn" onClick={onResetSkipped}>
                <RotateCcw size={14} />
                <span>Restore Skipped ({skipped.length})</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'stack' ? (
        /* ==================== SWIPEABLE CARD STACK VIEW ==================== */
        <div className="stack-workspace">
          <div className="card-stack">
            {thirdCard && (
              <div className="swipe-card swipe-card--bg2" aria-hidden="true">
                <CinemaPoster item={thirdCard} variant="stack" />
              </div>
            )}
            {nextCard && (
              <div className="swipe-card swipe-card--bg1" aria-hidden="true">
                <CinemaPoster item={nextCard} variant="stack" />
              </div>
            )}

            {currentCard && (
              <div
                key={currentCard.id}
                className={`swipe-card swipe-card--front ${exitDir ? 'is-exiting' : ''}`}
                style={cardStyle}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onClick={() => {
                  if (!didDrag.current) {
                    onSelectTitle(currentCard);
                  }
                }}
              >
                <div className="swipe-card__poster-area">
                  <CinemaPoster item={currentCard} variant="stack" />

                  {/* Swipe directional overlay stamp */}
                  {swipeIntent && (
                    <div className={`swipe-stamp swipe-stamp--${swipeIntent}`}>
                      {swipeIntent.toUpperCase()}
                    </div>
                  )}

                  {/* Top metadata badges */}
                  <div className="swipe-card__top">
                    <span className="badge-match match-high">{currentCard.matchPct}% Match</span>
                    <span className={`badge-lang badge-lang--${currentCard.language.toLowerCase()}`}>
                      {currentCard.language}
                    </span>
                  </div>

                  {/* Gradient overlay & crisp details at bottom of poster */}
                  <div className="swipe-card__overlay">
                    <div className="swipe-card__score-row">
                      <span className="badge-imdb">
                        <Star size={12} fill="#F5C518" stroke="#F5C518" />
                        <span>{currentCard.imdb.toFixed(1)}</span>
                      </span>
                      <span className="swipe-card__meta-text">
                        {currentCard.year} · {formatRuntimeOrSeasons(currentCard)}
                      </span>
                      <button
                        type="button"
                        className="swipe-card__info-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTitle(currentCard);
                        }}
                        aria-label={`Inspect ${currentCard.title}`}
                      >
                        <Info size={14} />
                      </button>
                    </div>

                    <h2 className="swipe-card__title">{currentCard.title}</h2>
                    <div className="swipe-card__genres">
                      {(currentCard.genres || []).join(' · ')}
                    </div>
                    <p className="swipe-card__synopsis">{currentCard.synopsis}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Subtle gesture hint */}
          <div className="swipe-hint">
            Tap a tier below · Swipe → Liked / ← Disliked · Tap card for reviews
          </div>

          {/* Big Thumb-Friendly 4-Tier Action Bar + Skip */}
          <div className="stack-actions">
            <button
              type="button"
              id="stack-rate-disliked"
              className="stack-tier-btn stack-tier-btn--disliked"
              onClick={() => triggerCardAction(currentCard, 'disliked')}
            >
              <ThumbsDown size={19} />
              <span>Disliked</span>
            </button>
            <button
              type="button"
              id="stack-rate-okayish"
              className="stack-tier-btn stack-tier-btn--okayish"
              onClick={() => triggerCardAction(currentCard, 'okayish')}
            >
              <Minus size={19} />
              <span>Okayish</span>
            </button>
            <button
              type="button"
              id="stack-rate-liked"
              className="stack-tier-btn stack-tier-btn--liked"
              onClick={() => triggerCardAction(currentCard, 'liked')}
            >
              <ThumbsUp size={19} />
              <span>Liked</span>
            </button>
            <button
              type="button"
              id="stack-rate-loved"
              className="stack-tier-btn stack-tier-btn--loved"
              onClick={() => triggerCardAction(currentCard, 'loved')}
            >
              <Heart size={19} fill="currentColor" />
              <span>Loved</span>
            </button>
          </div>

          <button
            type="button"
            id="stack-skip-btn"
            className="skip-wide-btn"
            onClick={() => triggerCardAction(currentCard, 'skip')}
          >
            <SkipForward size={15} />
            <span>Haven’t Seen / Skip</span>
          </button>
        </div>
      ) : (
        /* ==================== FAST QUICK GRID VIEW ==================== */
        <div className="quick-grid">
          {queue.map((item) => (
            <article key={item.id} className="quick-card">
              <div
                className="quick-card__poster"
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
                <CinemaPoster item={item} />
                <div className="title-card__top-badges">
                  <span className="badge-match match-high">{item.matchPct}%</span>
                  <span className={`badge-lang badge-lang--${item.language.toLowerCase()}`}>
                    {item.language}
                  </span>
                </div>
                <div className="title-card__bottom-badges">
                  <span className="badge-imdb">
                    <Star size={11} fill="#F5C518" stroke="#F5C518" />
                    <span>{item.imdb.toFixed(1)}</span>
                  </span>
                </div>
              </div>

              <div className="quick-card__body" onClick={() => onSelectTitle(item)}>
                <h3 className="title-card__title">{item.title}</h3>
                <div className="title-card__sub">
                  <span>{item.year}</span>
                  <span className="dot">•</span>
                  <span>{formatRuntimeOrSeasons(item)}</span>
                </div>
                <div className="title-card__genres">{(item.genres || []).slice(0, 2).join(' · ')}</div>
              </div>

              <div className="quick-card__tiers">
                <button
                  type="button"
                  className="q-btn q-btn--loved"
                  onClick={() => onRate(item, 'loved')}
                  title="Loved"
                  aria-label={`Loved ${item.title}`}
                >
                  <Heart size={13} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className="q-btn q-btn--liked"
                  onClick={() => onRate(item, 'liked')}
                  title="Liked"
                  aria-label={`Liked ${item.title}`}
                >
                  <ThumbsUp size={13} />
                </button>
                <button
                  type="button"
                  className="q-btn q-btn--okayish"
                  onClick={() => onRate(item, 'okayish')}
                  title="Okayish"
                  aria-label={`Okayish ${item.title}`}
                >
                  <Minus size={13} />
                </button>
                <button
                  type="button"
                  className="q-btn q-btn--disliked"
                  onClick={() => onRate(item, 'disliked')}
                  title="Disliked"
                  aria-label={`Disliked ${item.title}`}
                >
                  <ThumbsDown size={13} />
                </button>
                <button
                  type="button"
                  className="q-btn q-btn--skip"
                  onClick={() => onSkip(item)}
                  title="Haven't Seen / Skip"
                  aria-label={`Skip ${item.title}`}
                >
                  <SkipForward size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
