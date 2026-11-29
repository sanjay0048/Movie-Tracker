const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_W780 = 'https://image.tmdb.org/t/p/w780';

const TMDB_GENRE_MAP = {
  28: 'Action',
  10759: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10765: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  10768: 'War',
  37: 'Western',
};

const LANG_CODE_MAP = {
  ta: 'Tamil',
  ml: 'Malayalam',
  en: 'Hollywood',
};

const PALETTE_BY_GENRE = {
  Thriller: ['#120E10', '#4A1F28', '#E5B44A'],
  Suspense: ['#0F1317', '#2B3E4C', '#D8A24A'],
  Action: ['#18100A', '#6E3216', '#F5C518'],
  Mystery: ['#101418', '#263D52', '#E0B252'],
  Crime: ['#13100E', '#4D2B22', '#D99B43'],
  'Sci-Fi': ['#0D161E', '#1F4B66', '#48A9A6'],
  Drama: ['#16120E', '#573B23', '#E8BD5C'],
  Comedy: ['#18130B', '#6B481A', '#F5C518'],
  Horror: ['#110C0D', '#4A191E', '#C96643'],
  Adventure: ['#0F1611', '#2B5238', '#E5B44A'],
  Romance: ['#180F14', '#5E243B', '#F0B6C8'],
  Fantasy: ['#11101C', '#382B61', '#D4B8FF'],
  Animation: ['#0E141C', '#244A6E', '#F5C518'],
  Family: ['#101614', '#2A5448', '#E8BD5C'],
  History: ['#17130E', '#544127', '#E5B44A'],
  War: ['#13120F', '#4A4331', '#D8A24A'],
  Western: ['#1A120B', '#663B1B', '#E8BD5C'],
  Documentary: ['#0E1414', '#264747', '#A5D8D8'],
  Music: ['#161019', '#4D2659', '#F5C518'],
};

const FREE_GENRE_MAP = {
  action: 'Action',
  'action & adventure': 'Action',
  adventure: 'Adventure',
  animation: 'Animation',
  biography: 'Biography',
  comedy: 'Comedy',
  crime: 'Crime',
  documentary: 'Documentary',
  drama: 'Drama',
  family: 'Family',
  fantasy: 'Fantasy',
  history: 'History',
  horror: 'Horror',
  music: 'Music',
  musical: 'Music',
  mystery: 'Mystery',
  romance: 'Romance',
  'sci-fi': 'Sci-Fi',
  'sci-fi & fantasy': 'Sci-Fi',
  'science-fiction': 'Sci-Fi',
  'science fiction': 'Sci-Fi',
  suspense: 'Suspense',
  thriller: 'Thriller',
  war: 'War',
  western: 'Western',
};

// In-memory cache so fallback lookups don't fire repeatedly
const livePosterMemo = new Map();

function mapTmdbLanguage(origLang) {
  return LANG_CODE_MAP[origLang] || 'Hollywood';
}

function mapTmdbGenres(genreIds = []) {
  const out = [];
  for (const gid of genreIds) {
    const mapped = TMDB_GENRE_MAP[gid];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  if (out.length === 0) out.push('Drama');
  return out.slice(0, 3);
}

function normalizeFreeGenres(rawList = []) {
  const out = [];
  for (const g of rawList) {
    const key = String(g || '').toLowerCase().trim();
    const mapped = FREE_GENRE_MAP[key];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  if (out.length === 0) out.push('Drama');
  return out.slice(0, 3);
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Real-time zero-key CORS poster resolver (iTunes / TVMaze / Wikipedia).
 * Used automatically if a title has no posterUrl or if a CDN image fails.
 */
export async function fetchFreeLivePoster(item) {
  if (!item?.title) return null;
  const cacheKey = `${item.type}:${item.title}:${item.year || ''}`;
  if (livePosterMemo.has(cacheKey)) {
    return livePosterMemo.get(cacheKey);
  }

  const resolver = (async () => {
    try {
      // 1. For Series: TVMaze (CORS *, instant HD official posters)
      if (item.type === 'series') {
        const res = await fetch(
          `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(item.title)}`
        );
        if (res.ok) {
          const data = await res.json();
          const img = data?.image?.original || data?.image?.medium;
          if (img) return img.replace(/^http:/, 'https:');
        }
      }

      // 2. For Movies: iTunes Search API (CORS *, official 600x900 theatrical posters)
      if (item.type === 'movie') {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            item.title
          )}&media=movie&entity=movie&limit=6`
        );
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data.results) ? data.results : [];
          const match =
            list.find((r) => {
              const yr = r.releaseDate ? parseInt(r.releaseDate.slice(0, 4), 10) : 0;
              return !item.year || Math.abs(yr - item.year) <= 1;
            }) || list[0];
          if (match?.artworkUrl100) {
            return match.artworkUrl100.replace(/100x100bb/i, '600x900bb');
          }
        }
      }

      // 3. Universal Fallback: Wikipedia REST + pilicense=any search (CORS *, official theatrical posters)
      const q = item.type === 'series' ? `${item.title} TV series` : `${item.title} ${item.year || ''} film`;
      const wikiRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          q.trim()
        )}&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=any&format=json&origin=*`
      );
      if (wikiRes.ok) {
        const wikiData = await wikiRes.json();
        const pages = Object.values(wikiData?.query?.pages || {}).sort(
          (a, b) => (a.index || 99) - (b.index || 99)
        );
        for (const p of pages) {
          const thumb = p?.thumbnail?.source;
          if (thumb && !thumb.endsWith('.svg')) {
            return thumb;
          }
        }
      }
    } catch {
      return null;
    }
    return null;
  })();

  livePosterMemo.set(cacheKey, resolver);
  return resolver;
}

/**
 * Zero-API-key real-time search for Movies (iTunes) & Series (TVMaze)
 * so live discovery + real posters work out of the box without any key!
 */
export async function searchFreeLive(query, type) {
  if (!query || query.trim().length < 2) return [];
  const q = query.trim();

  if (type === 'series') {
    const res = await fetch(
      `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`
    );
    if (!res.ok) throw new Error(`Live series search failed (HTTP ${res.status})`);
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : [])
      .slice(0, 12)
      .map((row) => row.show)
      .filter(Boolean)
      .map((show) => {
        const genres = normalizeFreeGenres(show.genres);
        const langRaw = (show.language || '').toLowerCase();
        const language =
          langRaw === 'tamil'
            ? 'Tamil'
            : langRaw === 'malayalam'
            ? 'Malayalam'
            : 'Hollywood';
        const year = show.premiered ? parseInt(show.premiered.slice(0, 4), 10) : 2024;
        const score = show.rating?.average ? Number(show.rating.average.toFixed(1)) : 7.5;
        const poster = (show.image?.original || show.image?.medium || '').replace(
          /^http:/,
          'https:'
        );

        return {
          id: `live-series-${show.id}`,
          title: show.name || 'Untitled Series',
          type: 'series',
          language,
          year: Number.isNaN(year) ? 2024 : year,
          genres,
          seasons: 1,
          imdb: score,
          rt: Math.min(98, Math.max(60, Math.round(score * 10 + 7))),
          tmdb: score,
          imdbId: show.externals?.imdb || undefined,
          director: show.network?.name || show.webChannel?.name || 'Live Discovery',
          cast: [],
          synopsis:
            stripHtml(show.summary) ||
            'Discovered live via TVMaze. Tap to rate or save to your SMDB Watchlist.',
          moods: ['live-discovery', genres[0].toLowerCase()],
          starter: false,
          hiddenGem: score >= 7.8,
          posterUrl: poster || null,
          palette: PALETTE_BY_GENRE[genres[0]] || PALETTE_BY_GENRE.Drama,
          motif: 'aperture',
          isLiveResult: true,
        };
      });
  }

  // Movies via iTunes Search API (official theatrical 600x900 posters, CORS *)
  const res = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(
      q
    )}&country=us&media=movie&entity=movie&limit=12`
  );
  let rows = [];
  if (res.ok) {
    const data = await res.json();
    rows = Array.isArray(data.results) ? data.results : [];
  }

  // Fallback to India storefront or Wikipedia for Tamil/Malayalam regional titles
  if (rows.length === 0) {
    const resIn = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        q
      )}&country=in&media=movie&entity=movie&limit=12`
    );
    if (resIn.ok) {
      const dataIn = await resIn.json();
      rows = Array.isArray(dataIn.results) ? dataIn.results : [];
    }
  }

  if (rows.length > 0) {
    return rows.map((m) => {
      const genres = normalizeFreeGenres([m.primaryGenreName]);
      const year = m.releaseDate ? parseInt(m.releaseDate.slice(0, 4), 10) : 2024;
      const runtimeMins = m.trackTimeMillis
        ? Math.max(60, Math.round(m.trackTimeMillis / 60000))
        : 124;
      const poster = m.artworkUrl100
        ? m.artworkUrl100.replace(/100x100bb/i, '600x900bb')
        : null;

      return {
        id: `live-movie-${m.trackId}`,
        title: m.trackName || 'Untitled Movie',
        type: 'movie',
        language: 'Hollywood',
        year: Number.isNaN(year) ? 2024 : year,
        genres,
        runtimeMins,
        imdb: 7.4,
        rt: 82,
        tmdb: 7.3,
        director: m.artistName || 'Live Discovery',
        cast: [],
        synopsis:
          m.longDescription ||
          m.shortDescription ||
          'Discovered live. Tap to rate or add to your SMDB Watchlist.',
        moods: ['live-discovery', genres[0].toLowerCase()],
        starter: false,
        hiddenGem: false,
        posterUrl: poster,
        palette: PALETTE_BY_GENRE[genres[0]] || PALETTE_BY_GENRE.Drama,
        motif: 'aperture',
        isLiveResult: true,
      };
    });
  }

  // Keyless live fallback: Wikipedia film search with official theatrical posters (pilicense=any, CORS *)
  const wikiRes = await fetch(
    `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${q} film`
    )}&gsrlimit=10&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=500&pilicense=any&exintro=1&explaintext=1&exsentences=2&format=json&origin=*`
  );
  if (!wikiRes.ok) return [];
  const wikiData = await wikiRes.json();
  const pages = Object.values(wikiData?.query?.pages || {}).sort(
    (a, b) => (a.index || 99) - (b.index || 99)
  );
  return pages
    .filter((p) => {
      const ext = (p.extract || '').toLowerCase();
      return (
        p.thumbnail?.source &&
        !p.thumbnail.source.endsWith('.svg') &&
        (ext.includes('film') || ext.includes('movie') || ext.includes('directed by'))
      );
    })
    .slice(0, 8)
    .map((p) => {
      const cleanTitle = p.title.replace(/\s*\([^)]*film[^)]*\)\s*$/i, '').trim();
      const extract = p.extract || '';
      const yearMatch = extract.match(/\b(19|20)\d{2}\b/);
      const dirMatch = extract.match(/directed by ([A-Z][a-zA-Z.\-'\s]{2,34}?)(?:,| and | from |\.|\()/);
      const lower = extract.toLowerCase();
      const language = lower.includes('tamil')
        ? 'Tamil'
        : lower.includes('malayalam')
        ? 'Malayalam'
        : 'Hollywood';
      const detectedGenres = [];
      for (const [kw, g] of [
        ['thriller', 'Thriller'],
        ['suspense', 'Suspense'],
        ['action', 'Action'],
        ['mystery', 'Mystery'],
        ['crime', 'Crime'],
        ['science fiction', 'Sci-Fi'],
        ['sci-fi', 'Sci-Fi'],
        ['horror', 'Horror'],
        ['comedy', 'Comedy'],
        ['adventure', 'Adventure'],
        ['drama', 'Drama'],
      ]) {
        if (lower.includes(kw) && !detectedGenres.includes(g)) detectedGenres.push(g);
      }
      if (detectedGenres.length === 0) detectedGenres.push('Drama');

      return {
        id: `live-wiki-${p.pageid}`,
        title: cleanTitle,
        type: 'movie',
        language,
        year: yearMatch ? parseInt(yearMatch[0], 10) : 2024,
        genres: detectedGenres.slice(0, 3),
        runtimeMins: 132,
        imdb: 7.5,
        rt: 84,
        tmdb: 7.4,
        director: dirMatch ? dirMatch[1].trim() : 'Live Discovery',
        cast: [],
        synopsis: extract || 'Discovered live. Tap to rate or save to your Watchlist.',
        moods: ['live-discovery', detectedGenres[0].toLowerCase()],
        starter: false,
        hiddenGem: false,
        posterUrl: p.thumbnail.source,
        palette: PALETTE_BY_GENRE[detectedGenres[0]] || PALETTE_BY_GENRE.Drama,
        motif: 'aperture',
        isLiveResult: true,
      };
    });
}

/**
 * Supports both TMDB v3 API keys (?api_key=...) AND TMDB v4 Read Access Tokens (Bearer JWT).
 */
async function tmdbFetch(pathAndQuery, tmdbKey) {
  const key = (tmdbKey || '').trim();
  const isBearer = key.length > 45 || key.startsWith('eyJ');
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  const url = isBearer
    ? `${TMDB_BASE}${pathAndQuery}`
    : `${TMDB_BASE}${pathAndQuery}${sep}api_key=${encodeURIComponent(key)}`;
  const headers = isBearer ? { Authorization: `Bearer ${key}`, Accept: 'application/json' } : {};
  return fetch(url, { headers });
}

/**
 * Fetches HD poster, backdrop, and live TMDB rating for a single catalog item.
 */
export async function fetchTmdbForItem(item, tmdbKey) {
  if (!tmdbKey) return null;

  try {
    let match = null;
    const isSeries = item.type === 'series';

    // 1. Prefer exact IMDb ID lookup if available
    if (item.imdbId) {
      const findRes = await tmdbFetch(
        `/find/${encodeURIComponent(item.imdbId)}?external_source=imdb_id`,
        tmdbKey
      );
      if (findRes.ok) {
        const findData = await findRes.json();
        const list = isSeries ? findData.tv_results : findData.movie_results;
        if (Array.isArray(list) && list.length > 0) {
          match = list[0];
        }
      }
    }

    // 2. Fallback to title + year search
    if (!match) {
      const endpoint = isSeries ? '/search/tv' : '/search/movie';
      const yearParam = item.year
        ? isSeries
          ? `&first_air_date_year=${item.year}`
          : `&year=${item.year}`
        : '';
      const res = await tmdbFetch(
        `${endpoint}?query=${encodeURIComponent(item.title)}${yearParam}`,
        tmdbKey
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.results) && data.results.length > 0) {
          match = data.results[0];
        }
      }
    }

    if (!match) return null;

    const out = {
      tmdbId: match.id,
      tmdb: match.vote_average ? Number(match.vote_average.toFixed(1)) : item.tmdb,
      syncedAt: Date.now(),
    };
    if (match.poster_path) out.posterUrl = `${TMDB_IMG_W500}${match.poster_path}`;
    if (match.backdrop_path) out.backdropUrl = `${TMDB_IMG_W780}${match.backdrop_path}`;
    return out;
  } catch {
    return null;
  }
}

/**
 * Fetches live IMDb and Rotten Tomatoes scores from OMDb.
 */
export async function fetchOmdbForItem(item, omdbKey) {
  if (!omdbKey) return null;

  try {
    const query = item.imdbId
      ? `i=${encodeURIComponent(item.imdbId)}`
      : `t=${encodeURIComponent(item.title)}${item.year ? `&y=${item.year}` : ''}&type=${
          item.type === 'series' ? 'series' : 'movie'
        }`;

    const res = await fetch(
      `https://www.omdbapi.com/?apikey=${encodeURIComponent(omdbKey)}&${query}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.Response === 'False') return null;

    const imdbVal = parseFloat(data.imdbRating);
    const rtObj = Array.isArray(data.Ratings)
      ? data.Ratings.find((r) => r.Source === 'Rotten Tomatoes')
      : null;
    const rtVal = rtObj ? parseInt(rtObj.Value.replace('%', ''), 10) : NaN;

    const patch = { omdbSyncedAt: Date.now() };
    if (!Number.isNaN(imdbVal) && imdbVal > 0) patch.imdb = Number(imdbVal.toFixed(1));
    if (!Number.isNaN(rtVal) && rtVal > 0) patch.rt = rtVal;
    if (data.imdbID) patch.imdbId = data.imdbID;
    if (data.Poster && data.Poster.startsWith('http')) {
      patch.posterUrl = data.Poster;
    }
    if (data.Runtime && item.type === 'movie') {
      const m = parseInt(data.Runtime, 10);
      if (!Number.isNaN(m) && m > 20) patch.runtimeMins = m;
    }
    if (data.totalSeasons && item.type === 'series') {
      const s = parseInt(data.totalSeasons, 10);
      if (!Number.isNaN(s) && s > 0) patch.seasons = s;
    }
    if (data.Rated && data.Rated !== 'N/A' && data.Rated !== 'Not Rated') {
      patch.certification = data.Rated;
    }
    if (data.Awards && data.Awards !== 'N/A') {
      patch.awards = data.Awards;
    }
    if (data.Genre && data.Genre !== 'N/A' && (!item.genres || item.genres.length === 0)) {
      patch.genres = normalizeFreeGenres(data.Genre.split(','));
    }
    return patch;
  } catch {
    return null;
  }
}

/**
 * Live search on TMDB for Movies or Series, returning SMDB-ready title objects.
 */
export async function searchTmdbLive(query, type, tmdbKey) {
  if (!tmdbKey || !query || query.trim().length < 2) return [];

  const isSeries = type === 'series';
  const endpoint = isSeries ? '/search/tv' : '/search/movie';

  const res = await tmdbFetch(
    `${endpoint}?query=${encodeURIComponent(query.trim())}&include_adult=false`,
    tmdbKey
  );

  if (!res.ok) {
    throw new Error(`TMDB search failed (HTTP ${res.status})`);
  }

  const data = await res.json();
  const results = Array.isArray(data.results) ? data.results.slice(0, 12) : [];

  return results.map((r) => {
    const genres = mapTmdbGenres(r.genre_ids);
    const title = isSeries ? r.name || r.original_name : r.title || r.original_title;
    const dateStr = isSeries ? r.first_air_date : r.release_date;
    const year = dateStr ? parseInt(dateStr.slice(0, 4), 10) : new Date().getFullYear();
    const tmdbScore = r.vote_average ? Number(r.vote_average.toFixed(1)) : 7.0;
    const estImdb = Number(Math.min(9.4, Math.max(5.5, tmdbScore + 0.1)).toFixed(1));
    const estRt = Math.min(98, Math.max(55, Math.round(tmdbScore * 10 + 8)));

    return {
      id: `tmdb-${type}-${r.id}`,
      tmdbId: r.id,
      title: title || 'Untitled',
      type,
      language: mapTmdbLanguage(r.original_language),
      year: Number.isNaN(year) ? 2024 : year,
      genres,
      runtimeMins: isSeries ? undefined : 128,
      seasons: isSeries ? 1 : undefined,
      imdb: estImdb,
      rt: estRt,
      tmdb: tmdbScore,
      director: 'Live TMDB Discovery',
      cast: [],
      synopsis:
        r.overview && r.overview.trim().length > 0
          ? r.overview
          : 'Discovered live via TMDB. Tap OMDb refresh or rate to add to your Taste DNA.',
      moods: ['live-discovery', genres[0].toLowerCase()],
      starter: false,
      hiddenGem: tmdbScore >= 7.5 && (r.popularity || 0) < 30,
      posterUrl: r.poster_path ? `${TMDB_IMG_W500}${r.poster_path}` : null,
      backdropUrl: r.backdrop_path ? `${TMDB_IMG_W780}${r.backdrop_path}` : null,
      palette: PALETTE_BY_GENRE[genres[0]] || PALETTE_BY_GENRE.Drama,
      motif: 'aperture',
      isLiveResult: true,
    };
  });
}

/**
 * Verifies a TMDB v3 API key or v4 Bearer Read Access Token quickly.
 */
export async function testTmdbKey(tmdbKey) {
  if (!tmdbKey) return { ok: false, message: 'Enter a TMDB API key or Read Access Token first.' };
  try {
    const res = await tmdbFetch('/configuration', tmdbKey);
    if (res.ok) return { ok: true, message: 'TMDB key verified! Ready for live search & sync.' };
    return { ok: false, message: `TMDB returned HTTP ${res.status}. Check your API key or Bearer token.` };
  } catch {
    return { ok: false, message: 'Network error reaching TMDB (some ISPs throttle api.themoviedb.org).' };
  }
}

/**
 * Verifies an OMDb API key quickly.
 */
export async function testOmdbKey(omdbKey) {
  if (!omdbKey) return { ok: false, message: 'Enter an OMDb API key first.' };
  try {
    const res = await fetch(
      `https://www.omdbapi.com/?apikey=${encodeURIComponent(omdbKey.trim())}&i=tt1375666`
    );
    const data = await res.json();
    if (data && data.Response === 'True') {
      return { ok: true, message: 'OMDb key verified! Live IMDb & Rotten Tomatoes scores enabled.' };
    }
    return { ok: false, message: data?.Error || 'Invalid OMDb key.' };
  } catch {
    return { ok: false, message: 'Network error reaching OMDb.' };
  }
}

/**
 * Batch syncs HD posters (TMDB) and/or live IMDb/RT scores (OMDb) with gentle concurrency.
 */
export async function syncCatalogEnrichment(catalog, existingCache, { tmdbKey, omdbKey }, onProgress) {
  const nextCache = { ...existingCache };
  const targets = catalog.filter((item) => {
    const cached = nextCache[item.id];
    const needsTmdb = tmdbKey && !cached?.syncedAt;
    const needsOmdb = omdbKey && !cached?.omdbSyncedAt;
    return needsTmdb || needsOmdb;
  });

  if (targets.length === 0) {
    onProgress?.(1, 1, 'All catalog titles are already synced.');
    return nextCache;
  }

  let completed = 0;
  const concurrency = 4;
  let index = 0;

  async function worker() {
    while (index < targets.length) {
      const currentIdx = index++;
      const item = targets[currentIdx];
      const patch = { ...(nextCache[item.id] || {}) };

      if (tmdbKey && !patch.syncedAt) {
        const tmdbData = await fetchTmdbForItem(item, tmdbKey);
        if (tmdbData) Object.assign(patch, tmdbData);
      }

      if (omdbKey && !patch.omdbSyncedAt) {
        const omdbData = await fetchOmdbForItem(item, omdbKey);
        if (omdbData) Object.assign(patch, omdbData);
      }

      if (Object.keys(patch).length > 0) {
        nextCache[item.id] = patch;
      }

      completed += 1;
      onProgress?.(completed, targets.length, `Synced ${completed} / ${targets.length} titles...`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
  return nextCache;
}

const GENRE_TO_TMDB_MOVIE = {
  Action: 28,
  Adventure: 12,
  Comedy: 35,
  Crime: 80,
  Drama: 18,
  Horror: 27,
  Mystery: 9648,
  'Sci-Fi': 878,
  Thriller: 53,
  Suspense: 53,
};

const GENRE_TO_TMDB_TV = {
  Action: 10759,
  Adventure: 10759,
  Comedy: 35,
  Crime: 80,
  Drama: 18,
  Horror: 9648,
  Mystery: 9648,
  'Sci-Fi': 10765,
  Thriller: 80,
  Suspense: 9648,
};

function mapTmdbResultToItem(r, type) {
  const isSeries = type === 'series';
  const genres = mapTmdbGenres(r.genre_ids);
  const title = isSeries ? r.name || r.original_name : r.title || r.original_title;
  const dateStr = isSeries ? r.first_air_date : r.release_date;
  const year = dateStr ? parseInt(dateStr.slice(0, 4), 10) : 2024;
  const tmdbScore = r.vote_average ? Number(r.vote_average.toFixed(1)) : 7.2;
  const estImdb = Number(Math.min(9.2, Math.max(5.8, tmdbScore + 0.1)).toFixed(1));
  const estRt = Math.min(98, Math.max(55, Math.round(tmdbScore * 10 + 8)));

  return {
    id: `tmdb-${type}-${r.id}`,
    tmdbId: r.id,
    title: title || 'Untitled',
    type,
    language: 'Hollywood',
    year: Number.isNaN(year) ? 2024 : year,
    genres,
    runtimeMins: isSeries ? undefined : 122,
    seasons: isSeries ? 1 : undefined,
    imdb: estImdb,
    rt: estRt,
    tmdb: tmdbScore,
    director: 'Hollywood • TMDB Live',
    cast: [],
    synopsis:
      r.overview && r.overview.trim().length > 0
        ? r.overview
        : 'Live Hollywood discovery from TMDB. Tap to rate or add to your Watchlist.',
    moods: ['live-discovery', genres[0].toLowerCase()],
    starter: false,
    hiddenGem: tmdbScore >= 7.5 && (r.vote_count || 0) < 1800,
    posterUrl: r.poster_path ? `${TMDB_IMG_W500}${r.poster_path}` : null,
    backdropUrl: r.backdrop_path ? `${TMDB_IMG_W780}${r.backdrop_path}` : null,
    palette: PALETTE_BY_GENRE[genres[0]] || PALETTE_BY_GENRE.Drama,
    motif: 'aperture',
    isLiveResult: true,
  };
}

/**
 * Fetches a live page of Hollywood (English-language) Movies or Series from TMDB.
 * Supports optional genre filtering and sort mode ('popular' | 'top_rated' | 'recent').
 */
export async function fetchTmdbHollywoodFeed(
  type,
  page,
  tmdbKey,
  { genre = 'All', mode = 'popular' } = {}
) {
  if (!tmdbKey) return [];
  const isSeries = type === 'series';
  const endpoint = isSeries ? '/discover/tv' : '/discover/movie';
  const minVotes = isSeries ? 140 : 300;

  let sortBy = 'popularity.desc';
  if (mode === 'top_rated') sortBy = 'vote_average.desc';
  if (mode === 'recent') sortBy = isSeries ? 'first_air_date.desc' : 'primary_release_date.desc';

  let genreQuery = '';
  if (genre && genre !== 'All') {
    const gid = isSeries ? GENRE_TO_TMDB_TV[genre] : GENRE_TO_TMDB_MOVIE[genre];
    if (gid) genreQuery = `&with_genres=${gid}`;
  }

  const res = await tmdbFetch(
    `${endpoint}?with_original_language=en&include_adult=false&sort_by=${sortBy}&vote_count.gte=${minVotes}&page=${page}${genreQuery}`,
    tmdbKey
  );
  if (!res.ok) throw new Error(`TMDB discover failed (HTTP ${res.status})`);
  const data = await res.json();
  const rows = Array.isArray(data.results) ? data.results : [];
  return rows
    .filter((r) => r.original_language === 'en' && r.poster_path)
    .map((r) => mapTmdbResultToItem(r, type));
}

/**
 * Pulls a curated multi-page live Hollywood wave (Popular + Top Rated) for Movies & Series
 * automatically once a TMDB key is connected so the user gets 250-350+ Hollywood titles right away.
 */
export async function fetchTmdbHollywoodWave(tmdbKey) {
  if (!tmdbKey) return [];
  const tasks = [
    fetchTmdbHollywoodFeed('movie', 1, tmdbKey, { mode: 'popular' }).catch(() => []),
    fetchTmdbHollywoodFeed('movie', 2, tmdbKey, { mode: 'popular' }).catch(() => []),
    fetchTmdbHollywoodFeed('movie', 1, tmdbKey, { mode: 'top_rated' }).catch(() => []),
    fetchTmdbHollywoodFeed('movie', 2, tmdbKey, { mode: 'top_rated' }).catch(() => []),
    fetchTmdbHollywoodFeed('series', 1, tmdbKey, { mode: 'popular' }).catch(() => []),
    fetchTmdbHollywoodFeed('series', 2, tmdbKey, { mode: 'popular' }).catch(() => []),
    fetchTmdbHollywoodFeed('series', 1, tmdbKey, { mode: 'top_rated' }).catch(() => []),
  ];
  const batches = await Promise.all(tasks);
  return batches.flat();
}

const EXCLUDED_TV_GENRES = new Set([10763, 10764, 10767]); // News, Reality, Talk shows

/**
 * Searches TMDB for actors, actresses, and directors by name.
 */
export async function searchTmdbPeople(query, tmdbKey) {
  if (!tmdbKey || !query || query.trim().length < 2) return [];
  try {
    const res = await tmdbFetch(
      `/search/person?query=${encodeURIComponent(query.trim())}&include_adult=false`,
      tmdbKey
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data.results) ? data.results : [])
      .slice(0, 10)
      .map((p) => ({
        id: p.id,
        name: p.name,
        department: p.known_for_department || 'Acting',
        profileUrl: p.profile_path ? `${TMDB_IMG_W500}${p.profile_path}` : null,
        knownFor: (p.known_for || [])
          .map((k) => k.title || k.name)
          .filter(Boolean)
          .slice(0, 2)
          .join(', '),
      }));
  } catch {
    return [];
  }
}

/**
 * Fetches an actor, actress, or director's full Hollywood (English) Movies & Series filmography from TMDB.
 */
export async function fetchTmdbPersonFilmography(personName, tmdbKey) {
  if (!tmdbKey || !personName) return { person: null, items: [] };
  try {
    const searchRes = await tmdbFetch(
      `/search/person?query=${encodeURIComponent(personName.trim())}&include_adult=false`,
      tmdbKey
    );
    if (!searchRes.ok) return { person: null, items: [] };
    const searchData = await searchRes.json();
    const match = Array.isArray(searchData.results) ? searchData.results[0] : null;
    if (!match) return { person: null, items: [] };

    const credRes = await tmdbFetch(`/person/${match.id}/combined_credits`, tmdbKey);
    if (!credRes.ok) return { person: null, items: [] };
    const credData = await credRes.json();

    const isDirectorPrimary = match.known_for_department === 'Directing';
    const castList = Array.isArray(credData.cast) ? credData.cast : [];
    const crewList = (Array.isArray(credData.crew) ? credData.crew : []).filter(
      (c) => c.job === 'Director' || c.job === 'Creator'
    );

    const combined = isDirectorPrimary
      ? [...crewList, ...castList]
      : [...castList, ...crewList];

    const seen = new Set();
    const mapped = [];

    for (const r of combined) {
      const mediaType = r.media_type === 'tv' ? 'series' : r.media_type === 'movie' ? 'movie' : null;
      if (!mediaType) continue;
      if (r.original_language && r.original_language !== 'en') continue;
      if (!r.poster_path) continue;
      if ((r.vote_count || 0) < 35) continue;
      if (
        mediaType === 'series' &&
        Array.isArray(r.genre_ids) &&
        r.genre_ids.some((g) => EXCLUDED_TV_GENRES.has(g))
      ) {
        continue;
      }

      const key = `${mediaType}-${r.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const base = mapTmdbResultToItem(r, mediaType);
      const isCrewDir = r.job === 'Director' || r.job === 'Creator';
      base.director = isCrewDir ? match.name : base.director;
      base.cast = isCrewDir ? [] : [match.name];
      base.popularity = r.popularity || 0;
      base.voteCount = r.vote_count || 0;
      mapped.push(base);
    }

    // Sort by prominence & quality so iconic movies surface first
    mapped.sort(
      (a, b) =>
        b.voteCount * 0.02 + b.imdb * 10 - (a.voteCount * 0.02 + a.imdb * 10)
    );

    return {
      person: {
        id: match.id,
        name: match.name,
        department: match.known_for_department || 'Acting',
        profileUrl: match.profile_path ? `${TMDB_IMG_W500}${match.profile_path}` : null,
      },
      items: mapped.slice(0, 36),
    };
  } catch {
    return { person: null, items: [] };
  }
}

/**
 * Fetches Director/Creator and top 5 Cast members for a live TMDB title when opened in DetailSheet.
 */
export async function fetchTmdbCreditsForItem(item, tmdbKey) {
  if (!tmdbKey || !item?.tmdbId) return null;
  try {
    const endpoint =
      item.type === 'series'
        ? `/tv/${item.tmdbId}/credits`
        : `/movie/${item.tmdbId}/credits`;
    const res = await tmdbFetch(endpoint, tmdbKey);
    if (!res.ok) return null;
    const data = await res.json();
    const cast = (Array.isArray(data.cast) ? data.cast : [])
      .slice(0, 5)
      .map((c) => c.name)
      .filter(Boolean);
    const directorObj = (Array.isArray(data.crew) ? data.crew : []).find(
      (c) => c.job === 'Director' || c.job === 'Executive Producer'
    );
    const patch = {};
    if (cast.length > 0) patch.cast = cast;
    if (directorObj?.name) patch.director = directorObj.name;
    return Object.keys(patch).length > 0 ? patch : null;
  } catch {
    return null;
  }
}

/**
 * Fetches a fresh batch of Hollywood Movies or Series from TMDB when the user taps Refresh,
 * cycling through Trending, Now Playing / On Air, Top Taste Genre, Deep Top Rated, and Popular.
 */
export async function fetchTmdbFreshBatch(mediaType, refreshEpoch, tmdbKey, topGenre = 'All') {
  if (!tmdbKey) return [];
  const types = mediaType === 'all' ? ['movie', 'series'] : [mediaType];
  const slot = refreshEpoch % 5;
  const page = Math.floor(refreshEpoch / 5) + 1;

  const fetchOneType = async (t) => {
    const isSeries = t === 'series';
    try {
      if (slot === 0) {
        const res = await tmdbFetch(
          `/trending/${isSeries ? 'tv' : 'movie'}/week?page=${page}`,
          tmdbKey
        );
        if (res.ok) {
          const data = await res.json();
          return (Array.isArray(data.results) ? data.results : [])
            .filter((r) => r.original_language === 'en' && r.poster_path)
            .map((r) => ({ ...mapTmdbResultToItem(r, t), refreshedAt: Date.now() }));
        }
      }
      if (slot === 1) {
        const ep = isSeries ? '/tv/on_the_air' : '/movie/now_playing';
        const res = await tmdbFetch(`${ep}?page=${page}`, tmdbKey);
        if (res.ok) {
          const data = await res.json();
          return (Array.isArray(data.results) ? data.results : [])
            .filter((r) => r.original_language === 'en' && r.poster_path)
            .map((r) => ({ ...mapTmdbResultToItem(r, t), refreshedAt: Date.now() }));
        }
      }
      if (slot === 2 && topGenre && topGenre !== 'All') {
        const list = await fetchTmdbHollywoodFeed(t, page, tmdbKey, {
          genre: topGenre,
          mode: 'popular',
        });
        return list.map((item) => ({ ...item, refreshedAt: Date.now() }));
      }
      const mode = slot === 3 ? 'top_rated' : 'popular';
      const list = await fetchTmdbHollywoodFeed(t, page + 2, tmdbKey, { mode });
      return list.map((item) => ({ ...item, refreshedAt: Date.now() }));
    } catch {
      return [];
    }
  };

  const results = await Promise.all(types.map(fetchOneType));
  return results.flat();
}

function detectUserRegion() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.includes('Kolkata') || tz.includes('Calcutta')) return 'IN';
    if (tz.includes('London')) return 'GB';
    if (tz.includes('Toronto') || tz.includes('Vancouver')) return 'CA';
    if (tz.includes('Sydney') || tz.includes('Melbourne')) return 'AU';
    const lang = (navigator.language || '').split('-')[1];
    if (lang && lang.length === 2) return lang.toUpperCase();
  } catch {
    // Fallback to US
  }
  return 'US';
}

/**
 * Fetches rich "Should I Watch This?" decision metadata in a single TMDB call:
 * exact runtime/episodes, age certification (PG-13/R/TV-MA), official YouTube trailer key,
 * regional streaming providers (Netflix/Prime/Max/etc.), tagline, genres, and cast/director.
 */
export async function fetchTmdbDecisionDetails(item, tmdbKey) {
  if (!tmdbKey || !item) return null;
  try {
    let tmdbId = item.tmdbId;
    const patch = {};

    if (!tmdbId) {
      const found = await fetchTmdbForItem(item, tmdbKey);
      if (!found?.tmdbId) return null;
      tmdbId = found.tmdbId;
      Object.assign(patch, found);
    }

    const isSeries = item.type === 'series';
    const append = isSeries
      ? 'credits,videos,watch/providers,content_ratings'
      : 'credits,videos,watch/providers,release_dates';

    const res = await tmdbFetch(
      `/${isSeries ? 'tv' : 'movie'}/${tmdbId}?append_to_response=${append}`,
      tmdbKey
    );
    if (!res.ok) return Object.keys(patch).length > 0 ? patch : null;
    const data = await res.json();

    patch.tmdbId = tmdbId;
    patch.detailsSyncedAt = Date.now();

    if (data.vote_average) {
      patch.tmdb = Number(data.vote_average.toFixed(1));
    }
    if (data.tagline && data.tagline.trim().length > 0) {
      patch.tagline = data.tagline.trim();
    }
    if (!isSeries && data.runtime && data.runtime > 20) {
      patch.runtimeMins = data.runtime;
    }
    if (isSeries) {
      if (data.number_of_seasons && data.number_of_seasons > 0) {
        patch.seasons = data.number_of_seasons;
      }
      if (data.number_of_episodes && data.number_of_episodes > 0) {
        patch.episodeCount = data.number_of_episodes;
      }
    }

    // Ensure rich accurate genres (especially for live TMDB items)
    if (Array.isArray(data.genres) && data.genres.length > 0) {
      const mappedGenres = [];
      for (const g of data.genres) {
        const mapped = TMDB_GENRE_MAP[g.id] || g.name;
        if (mapped && !mappedGenres.includes(mapped)) mappedGenres.push(mapped);
      }
      if (mappedGenres.length > 0 && (item.isLiveResult || !item.genres || item.genres.length === 0)) {
        patch.genres = mappedGenres.slice(0, 3);
      }
    }

    // Cast & Director (if missing or placeholder)
    if (data.credits) {
      const cast = (Array.isArray(data.credits.cast) ? data.credits.cast : [])
        .slice(0, 5)
        .map((c) => c.name)
        .filter(Boolean);
      if (cast.length > 0 && (!item.cast || item.cast.length === 0)) {
        patch.cast = cast;
      }
      const dirObj = (Array.isArray(data.credits.crew) ? data.credits.crew : []).find(
        (c) => c.job === 'Director' || c.job === 'Executive Producer'
      );
      const creatorName =
        isSeries && Array.isArray(data.created_by) && data.created_by[0]?.name
          ? data.created_by[0].name
          : dirObj?.name;
      if (
        creatorName &&
        (!item.director ||
          item.director.includes('Live') ||
          item.director.includes('TMDB'))
      ) {
        patch.director = creatorName;
      }
    }

    // Age / Maturity Certification (prefer user region or US)
    const userRegion = detectUserRegion();
    if (!isSeries && Array.isArray(data.release_dates?.results)) {
      const regionEntry =
        data.release_dates.results.find((r) => r.iso_3166_1 === 'US') ||
        data.release_dates.results.find((r) => r.iso_3166_1 === userRegion) ||
        data.release_dates.results[0];
      const cert = regionEntry?.release_dates?.find((rd) => rd.certification)?.certification;
      if (cert) patch.certification = cert;
    } else if (isSeries && Array.isArray(data.content_ratings?.results)) {
      const regionEntry =
        data.content_ratings.results.find((r) => r.iso_3166_1 === 'US') ||
        data.content_ratings.results.find((r) => r.iso_3166_1 === userRegion) ||
        data.content_ratings.results[0];
      if (regionEntry?.rating) patch.certification = regionEntry.rating;
    }

    // Official YouTube Trailer key
    const videos = Array.isArray(data.videos?.results) ? data.videos.results : [];
    const ytVideos = videos.filter((v) => v.site === 'YouTube' && v.key);
    const bestTrailer =
      ytVideos.find((v) => v.type === 'Trailer' && v.official) ||
      ytVideos.find((v) => v.type === 'Trailer') ||
      ytVideos.find((v) => v.type === 'Teaser') ||
      ytVideos[0];
    if (bestTrailer?.key) {
      patch.trailerKey = bestTrailer.key;
    }

    // Regional Watch Providers (Stream / Rent)
    const wpResults = data['watch/providers']?.results || {};
    const chosenRegion = wpResults[userRegion]
      ? userRegion
      : wpResults.US
      ? 'US'
      : Object.keys(wpResults)[0];
    const regionWp = chosenRegion ? wpResults[chosenRegion] : null;
    if (regionWp) {
      const mapProv = (arr = []) =>
        arr.slice(0, 5).map((p) => ({
          id: p.provider_id,
          name: p.provider_name,
          logoUrl: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null,
        }));
      const stream = mapProv(regionWp.flatrate);
      const rent = mapProv(regionWp.rent);
      if (stream.length > 0 || rent.length > 0) {
        patch.watchProviders = {
          region: chosenRegion,
          stream,
          rent,
          link: regionWp.link || null,
        };
      }
    }

    return patch;
  } catch {
    return null;
  }
}



