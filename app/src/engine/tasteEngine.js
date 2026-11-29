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

export function getItemGenres(item) {
  if (Array.isArray(item?.genres) && item.genres.length > 0) {
    const clean = item.genres.map((g) => String(g || '').trim()).filter(Boolean);
    if (clean.length > 0) return clean;
  }
  return ['Drama'];
}

export function formatMoodLabel(mood = '') {
  const s = String(mood || '').trim().toLowerCase();
  if (!s || s === 'live-discovery') return '';
  return s
    .split(/[-_\s]+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export const QUICK_MOODS = [
  { id: 'all', label: 'All Moods' },
  { id: 'mind-bending', label: 'Mind-Bending' },
  { id: 'edge-of-seat', label: 'Edge-of-Seat' },
  { id: 'dark-gritty', label: 'Dark & Gritty' },
  { id: 'feel-good', label: 'Fun & Light' },
  { id: 'emotional', label: 'Emotional' },
  { id: 'spooky', label: 'Spooky' },
];

export function matchesQuickMood(item, moodId) {
  if (!moodId || moodId === 'all') return true;
  const genres = getItemGenres(item).map((g) => g.toLowerCase());
  const moods = (item.moods || []).map((m) => String(m || '').toLowerCase());
  const text = [...genres, ...moods].join(' ');

  if (moodId === 'mind-bending') {
    return (
      genres.includes('sci-fi') ||
      genres.includes('mystery') ||
      /mind|twist|puzzle|cerebral|philosoph|time|dream|surreal|paradox|sci-fi/.test(text)
    );
  }
  if (moodId === 'edge-of-seat') {
    return (
      genres.includes('thriller') ||
      genres.includes('suspense') ||
      genres.includes('action') ||
      /tense|intense|gripp|heist|chase|survival|adrenaline|high-stakes|fast|espionage/.test(text)
    );
  }
  if (moodId === 'dark-gritty') {
    return (
      genres.includes('crime') ||
      /gritty|dark|noir|brutal|brood|revenge|gang|bleak|cynic|corrupt|gangster/.test(text)
    );
  }
  if (moodId === 'feel-good') {
    return (
      genres.includes('comedy') ||
      genres.includes('adventure') ||
      /fun|witty|feel-good|uplift|charm|heartwarm|light|satir|playful|hilarious|clever/.test(text)
    );
  }
  if (moodId === 'emotional') {
    return (
      genres.includes('drama') ||
      genres.includes('romance') ||
      /emotion|heart|poignant|inspir|character|epic|moving|touching|bittersweet/.test(text)
    );
  }
  if (moodId === 'spooky') {
    return (
      genres.includes('horror') ||
      /horror|dread|eerie|spooky|supernatural|haunt|creepy|chilling/.test(text)
    );
  }
  return true;
}

export function getWatchVerdict(item, matchPct) {
  const imdb = Number(item?.imdb || 0);
  const rt = Number(item?.rt || 0);
  if (matchPct >= 91 && (imdb >= 8.0 || rt >= 88)) {
    return { label: 'Must-Watch Pick', tone: 'gold' };
  }
  if (matchPct >= 86) {
    return { label: 'Strong Taste Match', tone: 'emerald' };
  }
  if (imdb >= 8.2 || rt >= 90) {
    return { label: 'Critically Acclaimed', tone: 'gold' };
  }
  if (matchPct >= 75) {
    return { label: 'Solid Watch', tone: 'slate' };
  }
  return { label: 'Wildcard Pick', tone: 'muted' };
}

/**
 * Computes the user's Hollywood Taste DNA profile from their ratings across Movies & Series.
 */
export function buildTasteProfile(catalog, ratings) {
  const genreScores = {};
  const genreCounts = {};
  const mediaCounts = { movie: 0, series: 0 };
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
    if (item.type === 'series') mediaCounts.series += 1;
    else mediaCounts.movie += 1;
    ratedItems.push({ item, tier, weight, ratedAt: entry?.ratedAt || 0 });

    (item.genres || []).forEach((g) => {
      if (genreScores[g] === undefined) genreScores[g] = 0;
      genreScores[g] += weight;
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    });

    (item.moods || []).forEach((m) => {
      moodScores[m] = (moodScores[m] || 0) + weight;
    });

    if (item.director) {
      directorScores[item.director] = (directorScores[item.director] || 0) + weight;
    }
  });

  const totalRated = ratedItems.length;

  const maxAbsGenre = Math.max(
    1,
    ...Object.values(genreScores).map((v) => Math.abs(v))
  );
  const genreAffinity = {};
  GENRES.forEach((g) => {
    genreAffinity[g] = genreScores[g] / maxAbsGenre;
  });

  const rankedGenres = [...GENRES].sort((a, b) => {
    const diff = (genreScores[b] || 0) - (genreScores[a] || 0);
    if (Math.abs(diff) > 0.001) return diff;
    return GENRES.indexOf(a) - GENRES.indexOf(b);
  });

  const persona = computePersona(totalRated, rankedGenres, genreScores);

  return {
    totalRated,
    tierCounts,
    mediaCounts,
    ratedItems,
    genreScores,
    genreCounts,
    genreAffinity,
    moodScores,
    directorScores,
    rankedGenres,
    persona,
  };
}

function computePersona(totalRated, rankedGenres, genreScores) {
  if (totalRated < 3) {
    return {
      title: 'Calibrating Taste DNA',
      subtitle: 'Rate a few Hollywood movies or series to sharpen your personal cinema profile.',
    };
  }

  const top1 = rankedGenres[0];
  const top2 = rankedGenres[1];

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

  return {
    title: map[top1] || 'Hollywood Cinema Explorer',
    subtitle: `Tuned around ${top1} and ${top2} storytelling across your Hollywood picks.`,
  };
}

/**
 * Scores a single catalog item against the user's Taste DNA and generates
 * a transparent, personalized "Why SMDB Suggested This" explanation.
 */
export function scoreItem(item, profile, ratings) {
  const existing = ratings[item.id];
  const existingTier = typeof existing === 'string' ? existing : existing?.tier;

  const imdbNorm = Math.max(0, Math.min(1, ((item.imdb || 7.2) - 5.5) / 3.8));
  const rtNorm = Math.max(0, Math.min(1, ((item.rt || 80) - 50) / 50));
  const qualityScore = imdbNorm * 0.65 + rtNorm * 0.35;

  if (profile.totalRated === 0) {
    const matchPct = Math.round(74 + qualityScore * 21);
    const reason = buildColdStartReason(item);
    return { matchPct: Math.min(97, Math.max(68, matchPct)), reason };
  }

  const genres = item.genres || [];
  const genreAvg =
    genres.length > 0
      ? genres.reduce((acc, g) => acc + (profile.genreAffinity[g] || 0), 0) / genres.length
      : 0;

  const moods = item.moods || [];
  let moodBoost = 0;
  if (moods.length > 0) {
    const rawMood = moods.reduce((acc, m) => acc + (profile.moodScores[m] || 0), 0);
    moodBoost = Math.max(-1, Math.min(1, rawMood / 4.5));
  }

  const dirScore = item.director ? profile.directorScores[item.director] || 0 : 0;
  const dirBoost = Math.max(-0.5, Math.min(0.6, dirScore / 3));

  const confidence = Math.min(1, profile.totalRated / 7);
  const tasteSignal = genreAvg * 0.54 + moodBoost * 0.28 + dirBoost * 0.18;

  const blended =
    qualityScore * (0.44 - 0.18 * confidence) +
    ((tasteSignal + 1) / 2) * (0.56 + 0.18 * confidence);

  let matchPct = Math.round(52 + blended * 47);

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
  return `Featured ${topGenres} pick backed by ${acclaim}. Rate 3+ titles on the Rate tab to personalize your Match %.`;
}

function buildPersonalizedReason(item, profile, matchPct, existingTier) {
  if (existingTier === 'loved') {
    return `One of your Loved anchors (${(item.genres || []).slice(0, 2).join(' / ')}) actively shaping your SMDB Taste DNA.`;
  }
  if (existingTier === 'liked') {
    return `You Liked this pick — SMDB uses its ${(item.genres || []).slice(0, 2).join(' & ')} DNA to surface similar titles.`;
  }
  if (existingTier === 'disliked') {
    return `Marked Disliked — SMDB down-ranks similar tonal combinations in your discovery shelves.`;
  }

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
      if (r.tier === 'loved') overlap *= 1.35;
      return { ref: r.item, tier: r.tier, overlap };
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

  return `${matchPct}% match — critically acclaimed ${(item.genres || [])[0] || 'Hollywood'} pick (${item.imdb.toFixed(1)} IMDb, ${item.rt || 85}% RT).`;
}

export const REFRESH_COOLDOWN_EPOCHS = 3;
export const REFRESH_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours

function quickHash(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Builds dynamically ordered horizontal shelves for Hollywood Movies or Series tab.
 * Supports Refresh rotation: recently spotlighted picks softly cool for 3 refreshes
 * (or 6 hours) so fresh picks and new TMDB titles rotate up front, then old picks
 * automatically roundtrip back later!
 */
export function buildDiscoverShelves({
  items,
  profile,
  ratings,
  watchlist,
  genreFilter,
  refreshEpoch = 0,
  cooledOnRefresh = {},
}) {
  const now = Date.now();

  const scoredPool = items.map((item) => {
    const { matchPct, reason } = scoreItem(item, profile, ratings);
    const coolEntry = cooledOnRefresh?.[item.id] || null;
    const isCooling =
      Boolean(coolEntry) &&
      refreshEpoch < (coolEntry.returnAtEpoch ?? 0) &&
      now < (coolEntry.returnAtTime ?? 0);

    // Deterministic gentle shuffle on refreshEpoch > 0 so shelves feel fresh each tap
    const jitter =
      refreshEpoch > 0
        ? ((quickHash(`${item.id}:${refreshEpoch}`) % 9) - 4) * 0.75
        : 0;

    // Newly fetched TMDB titles on the latest refresh get a mild spotlight lift
    const freshBoost =
      item.refreshedAt && now - item.refreshedAt < 10 * 60 * 1000 ? 4.5 : 0;

    // Soft-cooled titles politely step back until their roundtrip completes (Match % itself stays truthful!)
    const coolPenalty = isCooling ? -18 : 0;

    return {
      ...item,
      matchPct,
      reason,
      isCooling,
      freshScore: matchPct + freshBoost + jitter + coolPenalty,
    };
  });

  if (genreFilter && genreFilter !== 'All') {
    const genreItems = scoredPool
      .filter((it) => (it.genres || []).includes(genreFilter))
      .sort((a, b) => b.freshScore - a.freshScore || b.imdb - a.imdb);

    const hero = genreItems.find((it) => !ratings[it.id]) || genreItems[0] || null;
    return {
      hero,
      filteredGrid: genreItems,
      shelves: [],
      frontRowIds: genreItems.slice(0, 8).map((it) => it.id),
    };
  }

  const sortedByFresh = [...scoredPool].sort(
    (a, b) => b.freshScore - a.freshScore || b.imdb - a.imdb
  );
  const hero =
    sortedByFresh.find((it) => !ratings[it.id] && !it.isCooling) ||
    sortedByFresh.find((it) => !ratings[it.id]) ||
    sortedByFresh[0] ||
    null;

  const shelves = [];

  // 1. Top Picks For You
  const topPicks = [
    ...sortedByFresh.filter((it) => !ratings[it.id]),
    ...sortedByFresh.filter((it) => ratings[it.id] && ratings[it.id].tier !== 'disliked'),
  ].slice(0, 18);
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

  // 2. Critically Acclaimed Online (respects soft refresh rotation)
  const acclaimed = [...scoredPool]
    .sort((a, b) => {
      const sa = a.imdb * 10 + (a.rt || 80) * 0.25 + (a.isCooling ? -14 : 0);
      const sb = b.imdb * 10 + (b.rt || 80) * 0.25 + (b.isCooling ? -14 : 0);
      return sb - sa;
    })
    .slice(0, 18);
  if (acclaimed.length > 0) {
    shelves.push({
      id: 'critically-acclaimed',
      title: 'Critically Acclaimed Online',
      subtitle: 'Highest IMDb & Rotten Tomatoes consensus',
      items: acclaimed,
    });
  }

  // 3. Recent & Trending Hollywood
  const recent = [...scoredPool]
    .filter((it) => (it.year || 0) >= 2022 || it.refreshedAt)
    .sort((a, b) => {
      const sa = (a.year || 2020) * 2 + a.freshScore;
      const sb = (b.year || 2020) * 2 + b.freshScore;
      return sb - sa;
    })
    .slice(0, 18);
  if (recent.length > 0) {
    shelves.push({
      id: 'recent-releases',
      title: 'Recent & Trending Hollywood',
      subtitle: 'Modern releases & fresh TMDB arrivals',
      items: recent,
    });
  }

  // 4. Watchlist shelf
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

  // 5. Dynamically ordered Genre shelves
  profile.rankedGenres.forEach((genre) => {
    const genreItems = scoredPool
      .filter((it) => (it.genres || []).includes(genre))
      .sort((a, b) => b.freshScore - a.freshScore || b.imdb - a.imdb);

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
        items: genreItems.slice(0, 18),
      });
    }
  });

  // 6. Hidden Gems
  const hiddenGems = scoredPool
    .filter((it) => it.hiddenGem)
    .sort((a, b) => b.freshScore - a.freshScore || b.imdb - a.imdb);
  if (hiddenGems.length > 0) {
    shelves.push({
      id: 'hidden-gems',
      title: 'Hidden Gems',
      subtitle: 'Under-the-radar standouts worth discovering',
      items: hiddenGems.slice(0, 18),
    });
  }

  // Collect the currently spotlighted front-row IDs so tapping Refresh rotates them to come back later
  const frontRowSet = new Set();
  if (hero) frontRowSet.add(hero.id);
  topPicks.slice(0, 5).forEach((it) => frontRowSet.add(it.id));
  acclaimed.slice(0, 3).forEach((it) => frontRowSet.add(it.id));
  recent.slice(0, 3).forEach((it) => frontRowSet.add(it.id));

  return {
    hero,
    filteredGrid: null,
    shelves,
    frontRowIds: Array.from(frontRowSet),
  };
}

export const WATCH_LATER_STEP_GAP = 7;
export const WATCH_LATER_COOLDOWN_MS = 4 * 60 * 60 * 1000; // 4 hours

/**
 * Builds the zero-search "What to Watch Next" personalized queue with
 * roundtrip Watch Later snoozing: snoozed titles gracefully resurface after
 * 7 other picks (or 4 hours) with `isRoundtripReturn: true`.
 */
export function buildWatchNextQueue({
  catalog,
  ratings,
  watchlist,
  watchLater,
  watchNextStep,
  dismissed,
  mediaFilter, // 'all' | 'movie' | 'series'
  moodFilter = 'all',
  profile,
}) {
  const now = Date.now();
  const wlSet = new Set(watchlist || []);
  const dismissedSet = new Set(dismissed || []);
  const snoozeMap = watchLater || {};

  const candidates = catalog.filter((item) => {
    if (mediaFilter && mediaFilter !== 'all' && item.type !== mediaFilter) return false;
    if (moodFilter && moodFilter !== 'all' && !matchesQuickMood(item, moodFilter)) return false;
    if (ratings[item.id]) return false;
    if (wlSet.has(item.id)) return false;
    if (dismissedSet.has(item.id)) return false;
    return true;
  });

  const ready = [];
  const cooling = [];

  for (const item of candidates) {
    const { matchPct, reason } = scoreItem(item, profile, ratings);
    const snooze = snoozeMap[item.id] || null;

    if (snooze) {
      const dueByStep = watchNextStep >= (snooze.returnAtStep ?? 0);
      const dueByTime = now >= (snooze.returnAtTime ?? Number.MAX_SAFE_INTEGER);
      if (dueByStep || dueByTime) {
        ready.push({
          ...item,
          matchPct,
          reason,
          isRoundtripReturn: true,
          watchLaterCount: snooze.count || 1,
          rankScore: matchPct + 12, // Resurface promptly once roundtrip completes
        });
      } else {
        cooling.push({
          ...item,
          matchPct,
          reason,
          isRoundtripReturn: true,
          watchLaterCount: snooze.count || 1,
          remainingSteps: Math.max(1, (snooze.returnAtStep ?? 0) - watchNextStep),
          returnAtStep: snooze.returnAtStep ?? 0,
        });
      }
    } else {
      ready.push({
        ...item,
        matchPct,
        reason,
        isRoundtripReturn: false,
        watchLaterCount: 0,
        rankScore: matchPct,
      });
    }
  }

  ready.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (b.matchPct !== a.matchPct) return b.matchPct - a.matchPct;
    return (b.imdb || 0) - (a.imdb || 0);
  });

  // Sort cooling titles by earliest return so if user cycles through all ready picks,
  // Watch Next loops seamlessly back around (true roundtrip)
  cooling.sort((a, b) => a.returnAtStep - b.returnAtStep || b.matchPct - a.matchPct);

  const queue = ready.length > 0 ? ready : cooling;

  return {
    current: queue[0] || null,
    upNext: queue.slice(1, 4),
    readyCount: ready.length,
    coolingCount: cooling.length,
    totalCandidates: candidates.length,
  };
}

/**
 * Builds a "More Like This" recommendation strip for a given movie or series
 * by combining live TMDB recommendations (when synced) with local genre, mood,
 * cast, and director similarity.
 */
export function buildMoreLikeThis(targetItem, catalog, profile, ratings, limit = 8) {
  if (!targetItem) return [];
  const normKey = (it) =>
    `${it.type}:${(it.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}:${it.year || ''}`;

  const targetKey = normKey(targetItem);
  const targetGenres = new Set(getItemGenres(targetItem).map((g) => g.toLowerCase()));
  const targetMoods = new Set(
    (targetItem.moods || [])
      .map((m) => String(m || '').toLowerCase())
      .filter((m) => m && m !== 'live-discovery')
  );
  const targetCast = new Set((targetItem.cast || []).map((c) => c.toLowerCase()));
  const targetDir = (targetItem.director || '').toLowerCase();

  const catalogByKey = new Map();
  for (const c of catalog || []) {
    catalogByKey.set(normKey(c), c);
  }

  const out = [];
  const seenKeys = new Set([targetKey]);

  // 1. Live TMDB recommendations first (canonicalized against local catalog so posters/ratings stay intact)
  if (Array.isArray(targetItem.similarItems)) {
    for (const raw of targetItem.similarItems) {
      const k = normKey(raw);
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      const canonical = catalogByKey.get(k) || raw;
      if (ratings?.[canonical.id]?.tier === 'disliked') continue;
      const { matchPct, reason } = scoreItem(canonical, profile, ratings || {});
      out.push({ ...canonical, matchPct, reason, simScore: 100 });
    }
  }

  // 2. Local catalog similarity ranking
  const localScored = [];
  for (const cand of catalog || []) {
    const k = normKey(cand);
    if (seenKeys.has(k) || cand.id === targetItem.id) continue;
    if (ratings?.[cand.id]?.tier === 'disliked') continue;

    let sim = 0;
    const candGenres = getItemGenres(cand).map((g) => g.toLowerCase());
    for (const g of candGenres) {
      if (targetGenres.has(g)) sim += 3.0;
    }
    for (const m of cand.moods || []) {
      if (targetMoods.has(String(m || '').toLowerCase())) sim += 2.4;
    }
    if (
      targetDir &&
      !targetDir.includes('live') &&
      !targetDir.includes('tmdb') &&
      cand.director &&
      cand.director.toLowerCase() === targetDir
    ) {
      sim += 4.2;
    }
    for (const actor of cand.cast || []) {
      if (targetCast.has(actor.toLowerCase())) sim += 3.0;
    }
    if (cand.type === targetItem.type) sim += 2.0;

    if (sim <= 2.0) continue;

    const { matchPct, reason } = scoreItem(cand, profile, ratings || {});
    sim += matchPct * 0.035 + (cand.imdb || 7) * 0.15;
    localScored.push({ ...cand, matchPct, reason, simScore: sim, _key: k });
  }

  localScored.sort((a, b) => b.simScore - a.simScore || b.matchPct - a.matchPct);

  for (const item of localScored) {
    if (out.length >= limit) break;
    if (seenKeys.has(item._key)) continue;
    seenKeys.add(item._key);
    out.push(item);
  }

  return out.slice(0, limit);
}

