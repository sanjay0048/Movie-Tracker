import React from 'react';
import { Star, Bookmark, Heart, ThumbsUp, Minus, ThumbsDown } from 'lucide-react';
import CinemaPoster from './CinemaPoster';
import { formatRuntimeOrSeasons, getItemGenres } from '../engine/tasteEngine';

const TIER_META = {
  loved: { label: 'Loved', Icon: Heart, cls: 'tier-loved' },
  liked: { label: 'Liked', Icon: ThumbsUp, cls: 'tier-liked' },
  okayish: { label: 'Okay', Icon: Minus, cls: 'tier-okayish' },
  disliked: { label: 'Disliked', Icon: ThumbsDown, cls: 'tier-disliked' },
};

export default function TitleCard({
  item,
  matchPct,
  ratingTier,
  inWatchlist,
  onSelect,
  compact = false,
}) {
  const tierInfo = ratingTier ? TIER_META[ratingTier] : null;
  const durationLabel = formatRuntimeOrSeasons(item);
  const genres = getItemGenres(item);
  const matchTierClass =
    matchPct >= 88 ? 'match-high' : matchPct >= 76 ? 'match-mid' : 'match-low';

  return (
    <article
      className={`title-card ${compact ? 'title-card--compact' : ''}`}
      onClick={() => onSelect(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      aria-label={`${item.title} (${item.year}), ${genres.join(', ')}, ${matchPct}% match, IMDb ${item.imdb}`}
    >
      <div className="title-card__poster-wrap">
        <CinemaPoster item={item} />

        {/* Top overlay strip: Match % and optional Live badge */}
        <div className="title-card__top-badges">
          <span className={`badge-match ${matchTierClass}`}>{matchPct}%</span>
          {item.isLiveResult && <span className="badge-lang">TMDB</span>}
        </div>

        {/* Bottom-poster overlay: IMDb score + Rated/Watchlist flags */}
        <div className="title-card__bottom-badges">
          <span className="badge-imdb" title="IMDb Rating">
            <Star size={11} fill="#F5C518" stroke="#F5C518" />
            <span>{Number(item.imdb || 0).toFixed(1)}</span>
          </span>

          <div className="title-card__status-icons">
            {inWatchlist && (
              <span className="badge-icon badge-icon--wl" title="In Watchlist">
                <Bookmark size={11} fill="#F5C518" stroke="#F5C518" />
              </span>
            )}
            {tierInfo && (
              <span className={`badge-tier ${tierInfo.cls}`} title={`Rated ${tierInfo.label}`}>
                <tierInfo.Icon size={10} />
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory card metadata block */}
      <div className="title-card__meta">
        <h3 className="title-card__title" title={item.title}>
          {item.title}
        </h3>
        <div className="title-card__sub">
          <span>{item.year}</span>
          <span className="dot">•</span>
          <span>{durationLabel}</span>
        </div>
        <div className="title-card__genres" title={genres.join(' · ')}>
          {genres.slice(0, 3).join(' · ')}
        </div>
      </div>
    </article>
  );
}
