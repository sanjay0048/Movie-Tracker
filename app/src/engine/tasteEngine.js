import { GENRES } from '../data/catalog';

const TIER_WEIGHTS = {
  loved: 2.0,
  liked: 1.0,
  okayish: 0.15,
  disliked: -1.6,
};

export function formatRuntimeOrSeasons(item) {
  if (item.type === 'series') {
    const s = item.seasons || 1;
    return `${s} ${s === 1 ? 'Season' : 'Seasons'}`;
  }
  const mins = item.runtimeMins || 120;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Computes the user's Taste DNA profile from their ratings across catalog items.
 */
export function buildTasteProfile(catalog, ratings) {
  const genreScores = {};
  const genreCounts = {};
  const langScores = { Hollywood: 0, Tamil: 0, Malayalam: 0 };
  const langCounts = { Hollywood: 0, Tamil: 0, Malayalam: 0 };
  const moodScores = {};
  const directorScores = {};
  const tierCounts = { loved: 0, liked: 0, okayish: 0, disliked: 0 };

  GENRES.forEach((g) => {
    genreScores[g] = 0;
    genreCounts[g] = 0;
  });

  const ratedItems = [];
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  Object.entries(ratings).forEach(([id, entry]) => {
    const tier = typeof entry === 'string' ? entry : entry?.tier;
    const item = catalogMap.get(id);
    if (!item || !tier || !(tier in TIER_WEIGHTS)) return;

    const weight = TIER_WEIGHTS[tier];
    tierCounts[tier] += 1;
    ratedItems.push({ item, tier, weight, ratedAt: entry?.ratedAt || 0 });

    (item.genres || []).forEach((g) => {
      if (genreScores[g] === undefined) genreScores[g] = 0;
      genreScores[g] += weight;
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    });

    if (item.language && langScores[item.language] !== undefined) {
      langScores[item.language] += weight;
      langCounts[item.language] += 1;
    }

    (item.moods || []).forEach((m) => {
      moodScores[m] = (moodScores[m] || 0) + weight;
    });

    if (item.director) {
      directorScores[item.director] = (directorScores[item.director] || 0) + weight;
    }
  });

  const totalRated = ratedItems.length;

  // Normalize genre affinities to [-1, 1]
  const maxAbsGenre = Math.max(
    1,
    ...Object.values(genreScores).map((v) => Math.abs(v))
  );
  const genreAffinity = {};
  GENRES.forEach((g) => {
    genreAffinity[g] = genreScores[g] / maxAbsGenre;
  });

  // Normalize language affinities to [-1, 1]
  const maxAbsLang = Math.max(
    1,
    ...Object.values(langScores).map((v) => Math.abs(v))
  );
  const langAffinity = {};
  Object.keys(langScores).forEach((l) => {
    langAffinity[l] = langScores[l] / maxAbsLang;
  });

  // Top genres ordered by affinity (for dynamic shelf ordering & DNA display)
  const rankedGenres = [...GENRES].sort((a, b) => {
    const diff = (genreScores[b] || 0) - (genreScores[a] || 0);
    if (Math.abs(diff) > 0.001) return diff;
    return GENRES.indexOf(a) - GENRES.indexOf(b);
  });

  const rankedLanguages = ['Hollywood', 'Tamil', 'Malayalam'].sort(
    (a, b) => (langScores[b] || 0) - (langScores[a] || 0)
  );

  // Build persona title
  const persona = computePersona(totalRated, rankedGenres, genreScores, rankedLanguages, langCounts);

  return {
    totalRated,
    tierCounts,
    ratedItems,
    genreScores,
    genreCounts,
    genreAffinity,
    langScores,
    langCounts,
    langAffinity,
    moodScores,
    directorScores,
    rankedGenres,
    rankedLanguages,
    persona,
  };
}

function computePersona(totalRated, rankedGenres, genreScores, rankedLanguages, langCounts) {
  if (totalRated < 3) {
    return {
      title: 'Calibrating Taste DNA',
      subtitle: 'Rate a few titles in Hollywood, Tamil & Malayalam to sharpen your personal cinema profile.',
    };
  }

  const top1 = rankedGenres[0];
  const top2 = rankedGenres[1];
  const activeLangs = Object.values(langCounts).filter((c) => c > 0).length;

  if (genreScores[top1] <= 0) {
    return {
      title: 'Tough Critic',
      subtitle: 'High standards across the board — SMDB will prioritize critically acclaimed standouts.',
    };
  }

  const map = {
    Thriller: 'Edge-of-Seat Thriller Hunter',
    Suspense: 'Slow-Burn Suspense Tactician',
    Mystery: 'Puzzle & Twist Connoisseur',
    Crime: 'Neo-Noir Crime Aficionado',
    'Sci-Fi': 'Mind-Bending Sci-Fi Architect',
    Action: 'High-Octane Action Devotee',
    Drama: 'Character-Driven Cinema Purist',
    Comedy: 'Sharp-Witted Comedy Fan',
    Horror: 'Atmospheric Dread Seeker',
    Adventure: 'Epic World-Builder',
  };

  const title = map[top1] || 'Cross-Cinema Explorer';
  const langNote =
    activeLangs >= 3
      ? 'Tri-cinema taste spanning Hollywood, Tamil & Malayalam'
      : `Leaning into ${rankedLanguages[0]} ${top1} & ${top2}`;

  return {
    title,
    subtitle: `${langNote} — tuned around ${top1} and ${top2}.`,
  };
}

/**
 * Scores a single catalog item against the user's Taste DNA and generates
 * a transparent, personalized "Why SMDB Suggested This" explanation.
 */
export function scoreItem(item, profile, ratings) {
  const existing = ratings[item.id];
  const existingTier = typeof existing === 'string' ? existing : existing?.tier;

  // Baseline quality score from IMDb & RT (0..1)
  const imdbNorm = Math.max(0, Math.min(1, ((item.imdb || 7.2) - 5.5) / 3.8));
  const rtNorm = Math.max(0, Math.min(1, ((item.rt || 80) - 50) / 50));
  const qualityScore = imdbNorm * 0.65 + rtNorm * 0.35;

  // Cold start (0 ratings): quality + subtle diversity baseline
  if (profile.totalRated === 0) {
    const matchPct = Math.round(74 + qualityScore * 21);
    const reason = buildColdStartReason(item);
    return { matchPct: Math.min(97, Math.max(68, matchPct)), reason };
  }

  // Genre match (-1..1)
  const genres = item.genres || [];
  const genreAvg =
    genres.length > 0
      ? genres.reduce((acc, g) => acc + (profile.genreAffinity[g] || 0), 0) / genres.length
      : 0;

  // Language match (-1..1)
  const langAff = profile.langAffinity[item.language] || 0;

  // Mood overlap (-1..1)
  const moods = item.moods || [];
  let moodBoost = 0;
  if (moods.length > 0) {
    const rawMood = moods.reduce((acc, m) => acc + (profile.moodScores[m] || 0), 0);
    moodBoost = Math.max(-1, Math.min(1, rawMood / 4.5));
  }

  // Director/Creator bonus
  const dirScore = item.director ? profile.directorScores[item.director] || 0 : 0;
  const dirBoost = Math.max(-0.5, Math.min(0.6, dirScore / 3));

  // Confidence scales up smoothly as the user rates 1 -> 8+ titles
  const confidence = Math.min(1, profile.totalRated / 7);

  // Weighted raw match score
  const tasteSignal =
    genreAvg * 0.46 +
    moodBoost * 0.24 +
    langAff * 0.16 +
    dirBoost * 0.14;

  // Blend quality & taste signal
  const blended =
    qualityScore * (0.45 - 0.18 * confidence) +
    ((tasteSignal + 1) / 2) * (0.55 + 0.18 * confidence);

  let matchPct = Math.round(52 + blended * 47);

  // If the user explicitly rated this title, reflect that clearly
  if (existingTier === 'loved') matchPct = Math.max(matchPct, 96);
  if (existingTier === 'disliked') matchPct = Math.min(matchPct, 44);

  matchPct = Math.max(38, Math.min(99, matchPct));

  const reason = buildPersonalizedReason(item, profile, matchPct, existingTier);
  return { matchPct, reason };
}

function buildColdStartReason(item) {
  const topGenres = (item.genres || []).slice(0, 2).join(' & ');
  const acclaim =
    item.imdb >= 8.4
      ? `a standout ${item.imdb.toFixed(1)} IMDb rating`
      : item.rt >= 92
      ? `${item.rt}% Rotten Tomatoes acclaim`
      : `strong ${item.imdb.toFixed(1)} IMDb reviews`;
  return `Featured ${item.language} ${topGenres} pick backed by ${acclaim}. Rate 3+ titles on the Rate tab to personalize your Match %.`;
}

function buildPersonalizedReason(item, profile, matchPct, existingTier) {
  if (existingTier === 'loved') {
    return `One of your Loved anchors (${item.language} ${(item.genres || []).slice(0, 2).join(' / ')}) actively shaping your SMDB Taste DNA.`;
  }
  if (existingTier === 'liked') {
    return `You Liked this ${item.language} pick — SMDB uses its ${(item.genres || []).slice(0, 2).join(' & ')} DNA to surface similar titles.`;
  }
  if (existingTier === 'disliked') {
    return `Marked Disliked — SMDB down-ranks similar tonal combinations in your discovery shelves.`;
  }

  // Find best matching Loved/Liked titles that share genre, mood, or director
  const positiveRated = profile.ratedItems.filter(
    (r) => (r.tier === 'loved' || r.tier === 'liked') && r.item.id !== item.id
  );

  const scoredMatches = positiveRated
    .map((r) => {
      let overlap = 0;
      const sharedGenres = (item.genres || []).filter((g) => (r.item.genres || []).includes(g));
      const sharedMoods = (item.moods || []).filter((m) => (r.item.moods || []).includes(m));
      overlap += sharedGenres.length * 2.2;
      overlap += sharedMoods.length * 1.8;
      if (item.director && item.director === r.item.director) overlap += 3.5;
      if (item.language === r.item.language) overlap += 0.9;
      if (r.tier === 'loved') overlap *= 1.35;
      return { ref: r.item, tier: r.tier, overlap, sharedGenres, sharedMoods };
    })
    .filter((m) => m.overlap >= 2.0)
    .sort((a, b) => b.overlap - a.overlap);

  const topGenres = (item.genres || [])
    .filter((g) => (profile.genreScores[g] || 0) > 0)
    .slice(0, 2);

  if (scoredMatches.length > 0) {
    const primary = scoredMatches[0];
    const secondary = scoredMatches[1];
    const verb = primary.tier === 'loved' ? 'Loved' : 'Liked';
    const refText = secondary
      ? `${primary.ref.title} and ${secondary.ref.title}`
      : primary.ref.title;

    if (item.director && item.director === primary.ref.director) {
      return `${matchPct}% match — same filmmaker (${item.director}) behind ${primary.ref.title}, which you ${verb}, with ${item.imdb.toFixed(1)} IMDb acclaim.`;
    }

    const trait =
      topGenres.length > 0
        ? topGenres.join(' / ')
        : (item.genres || []).slice(0, 2).join(' / ');

    return `${matchPct}% match — because you ${verb} ${refText}, and gravitate toward ${trait} storytelling (${item.imdb.toFixed(1)} IMDb).`;
  }

  if (topGenres.length > 0) {
    return `${matchPct}% match — aligns with your strong affinity for ${topGenres.join(' & ')} picks and brings a ${item.imdb.toFixed(1)} IMDb score.`;
  }

  return `${matchPct}% match — critically acclaimed ${item.language} ${(item.genres || [])[0] || 'cinema'} (${item.imdb.toFixed(1)} IMDb, ${item.rt || 85}% RT).`;
}

/**
 * Builds the dynamically ordered horizontal shelves for Movies or Series tab.
 */
export function buildDiscoverShelves({
  items,
  profile,
  ratings,
  watchlist,
  languageFilter,
  genreFilter,
}) {
  // Filter by language
  let pool = items;
  if (languageFilter && languageFilter !== 'All') {
    pool = pool.filter((it) => it.language === languageFilter);
  }

  // Score every item
  const scoredPool = pool.map((item) => {
    const { matchPct, reason } = scoreItem(item, profile, ratings);
    return { ...item, matchPct, reason };
  });

  // If a specific genre chip is selected, return focused filtered list + hero
  if (genreFilter && genreFilter !== 'All') {
    const genreItems = scoredPool
      .filter((it) => (it.genres || []).includes(genreFilter))
      .sort((a, b) => b.matchPct - a.matchPct || b.imdb - a.imdb);

    const hero = genreItems.find((it) => !ratings[it.id]) || genreItems[0] || null;
    return {
      hero,
      filteredGrid: genreItems,
      shelves: [],
    };
  }

  // Hero pick: highest match unrated title (fallback to highest match overall)
  const sortedByMatch = [...scoredPool].sort(
    (a, b) => b.matchPct - a.matchPct || b.imdb - a.imdb
  );
  const hero =
    sortedByMatch.find((it) => !ratings[it.id]) || sortedByMatch[0] || null;

  const shelves = [];

  // 1. Top Picks For You (unrated prioritized first)
  const topPicks = [
    ...sortedByMatch.filter((it) => !ratings[it.id]),
    ...sortedByMatch.filter((it) => ratings[it.id] && ratings[it.id].tier !== 'disliked'),
  ].slice(0, 14);
  if (topPicks.length > 0) {
    shelves.push({
      id: 'top-picks',
      title: 'Top Picks For You',
      subtitle:
        profile.totalRated > 0
          ? `Tuned to your ${profile.persona.title} DNA`
          : 'Start rating to personalize these picks',
      items: topPicks,
    });
  }

  // 2. Critically Acclaimed Online
  const acclaimed = [...scoredPool]
    .sort((a, b) => b.imdb * 10 + (b.rt || 80) * 0.25 - (a.imdb * 10 + (a.rt || 80) * 0.25))
    .slice(0, 14);
  if (acclaimed.length > 0) {
    shelves.push({
      id: 'critically-acclaimed',
      title: 'Critically Acclaimed Online',
      subtitle: 'Highest IMDb & Rotten Tomatoes consensus',
      items: acclaimed,
    });
  }

  // 3. Watchlist shelf if user saved titles in this media type
  if (watchlist && watchlist.length > 0) {
    const wlSet = new Set(watchlist);
    const saved = scoredPool
      .filter((it) => wlSet.has(it.id))
      .sort((a, b) => b.matchPct - a.matchPct);
    if (saved.length > 0) {
      shelves.push({
        id: 'watchlist',
        title: 'From Your Watchlist',
        subtitle: `${saved.length} saved to watch next`,
        items: saved,
      });
    }
  }

  // 4. Dynamically ordered Genre shelves based on Taste DNA!
  profile.rankedGenres.forEach((genre) => {
    const genreItems = scoredPool
      .filter((it) => (it.genres || []).includes(genre))
      .sort((a, b) => b.matchPct - a.matchPct || b.imdb - a.imdb);

    if (genreItems.length > 0) {
      const affinity = profile.genreScores[genre] || 0;
      shelves.push({
        id: `genre-${genre.toLowerCase()}`,
        title: genre,
        subtitle:
          affinity >= 2
            ? 'Top genre in your Taste DNA'
            : affinity > 0
            ? 'Matched to your ratings'
            : null,
        items: genreItems.slice(0, 14),
      });
    }
  });

  // 5. Hidden Gems shelf
  const hiddenGems = scoredPool
    .filter((it) => it.hiddenGem)
    .sort((a, b) => b.matchPct - a.matchPct || b.imdb - a.imdb);
  if (hiddenGems.length > 0) {
    shelves.push({
      id: 'hidden-gems',
      title: 'Hidden Gems',
      subtitle: 'Under-the-radar standouts worth discovering',
      items: hiddenGems.slice(0, 14),
    });
  }

  return {
    hero,
    filteredGrid: null,
    shelves,
  };
}
