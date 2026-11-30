import React, { useMemo, useRef, useState } from 'react';
import {
  Dna,
  Download,
  Upload,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Bookmark,
  Heart,
  ThumbsUp,
  Minus,
  ThumbsDown,
  Smartphone,
  Star,
  PlusCircle,
  Loader2,
  MonitorPlay,
  Check,
} from 'lucide-react';
import { GENRES } from '../data/catalog';
import { formatRuntimeOrSeasons, getItemGenres, scoreItem } from '../engine/tasteEngine';
import {
  syncCatalogEnrichment,
  testOmdbKey,
  testTmdbKey,
} from '../services/liveApis';
import { DEFAULT_STREAMING_APPS, STREAMING_APP_OPTIONS } from '../services/storage';
import CinemaPoster from './CinemaPoster';

const HISTORY_FILTERS = [
  { id: 'all', label: 'All Seen' },
  { id: 'loved', label: 'Loved' },
  { id: 'liked', label: 'Liked' },
  { id: 'okayish', label: 'Okayish' },
  { id: 'disliked', label: 'Disliked' },
];

export default function ProfileTab({
  catalog,
  ratings,
  watchlist,
  streamingApps = DEFAULT_STREAMING_APPS,
  profile,
  apiKeys,
  enrichmentCache,
  installPrompt,
  isStandalone,
  loadingMore,
  onToggleStreamingApp,
  onSaveApiKeys,
  onBatchEnrichment,
  onExpandHollywoodFromTmdb,
  onExportBackup,
  onImportBackup,
  onResetAll,
  onSelectTitle,
  onNavigateTab,
  onTriggerInstall,
}) {
  const [historyFilter, setHistoryFilter] = useState('all');
  const [seenMediaFilter, setSeenMediaFilter] = useState('all'); // 'all' | 'movie' | 'series'
  const [seenQuery, setSeenQuery] = useState('');
  const [tmdbInput, setTmdbInput] = useState(apiKeys.tmdbKey || '');
  const [omdbInput, setOmdbInput] = useState(apiKeys.omdbKey || '');
  const [keyStatus, setKeyStatus] = useState({ type: '', message: '' });
  const [syncState, setSyncState] = useState({ running: false, pct: 0, text: '' });
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef(null);

  const movieCount = useMemo(
    () => catalog.filter((c) => c.type === 'movie').length,
    [catalog]
  );
  const seriesCount = useMemo(
    () => catalog.filter((c) => c.type === 'series').length,
    [catalog]
  );

  // Already Seen list (exclusive home of all watched / rated movies & series)
  const displayedList = useMemo(() => {
    const q = seenQuery.trim().toLowerCase();
    return profile.ratedItems
      .filter((r) => historyFilter === 'all' || r.tier === historyFilter)
      .filter((r) => seenMediaFilter === 'all' || r.item.type === seenMediaFilter)
      .filter((r) => {
        if (!q) return true;
        const hay = `${r.item.title} ${(r.item.genres || []).join(' ')} ${r.item.year || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (b.ratedAt || 0) - (a.ratedAt || 0))
      .map((r) => ({
        item: r.item,
        tier: r.tier,
        ...scoreItem(r.item, profile, ratings),
      }));
  }, [historyFilter, seenMediaFilter, seenQuery, profile, ratings]);

  const handleSaveKeys = async () => {
    const cleaned = { tmdbKey: tmdbInput.trim(), omdbKey: omdbInput.trim() };
    onSaveApiKeys(cleaned);
    setKeyStatus({ type: 'ok', message: 'API keys saved locally on this device.' });
  };

  const handleTestKeys = async () => {
    const tKey = tmdbInput.trim();
    const oKey = omdbInput.trim();
    onSaveApiKeys({ tmdbKey: tKey, omdbKey: oKey });

    if (!tKey && !oKey) {
      setKeyStatus({ type: 'err', message: 'Enter at least one API key (TMDB or OMDb) to verify.' });
      return;
    }

    setKeyStatus({ type: 'info', message: 'Testing API keys...' });
    const msgs = [];
    let allOk = true;

    if (tKey) {
      const res = await testTmdbKey(tKey);
      msgs.push(res.message);
      if (!res.ok) allOk = false;
    }
    if (oKey) {
      const res = await testOmdbKey(oKey);
      msgs.push(res.message);
      if (!res.ok) allOk = false;
    }

    setKeyStatus({ type: allOk ? 'ok' : 'err', message: msgs.join(' ') });
  };

  const handleSyncCatalog = async () => {
    const tKey = tmdbInput.trim();
    const oKey = omdbInput.trim();
    if (!tKey && !oKey) {
      setKeyStatus({
        type: 'err',
        message: 'Add a free TMDB key or OMDb key first.',
      });
      return;
    }
    onSaveApiKeys({ tmdbKey: tKey, omdbKey: oKey });
    setSyncState({ running: true, pct: 4, text: 'Starting live sync...' });
    try {
      const updated = await syncCatalogEnrichment(
        catalog,
        enrichmentCache,
        { tmdbKey: tKey, omdbKey: oKey },
        (done, total, msg) => {
          setSyncState({
            running: true,
            pct: Math.round((done / Math.max(1, total)) * 100),
            text: msg,
          });
        }
      );
      onBatchEnrichment(updated);
      setSyncState({
        running: false,
        pct: 100,
        text: 'Sync complete! Live metadata & scores cached offline.',
      });
    } catch {
      setSyncState({ running: false, pct: 0, text: 'Sync interrupted. Try again when online.' });
    }
  };

  const handleExpandLibrary = async () => {
    const tKey = tmdbInput.trim();
    if (!tKey) {
      setKeyStatus({ type: 'err', message: 'Enter and save your TMDB API key first.' });
      return;
    }
    onSaveApiKeys({ tmdbKey: tKey, omdbKey: omdbInput.trim() });
    await onExpandHollywoodFromTmdb?.(tKey);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImportBackup(String(reader.result || ''));
        setKeyStatus({ type: 'ok', message: 'Backup imported successfully!' });
      } catch (err) {
        setKeyStatus({ type: 'err', message: err.message || 'Invalid JSON backup file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const topGenreBars = useMemo(() => {
    const maxScore = Math.max(
      1,
      ...GENRES.map((g) => Math.abs(profile.genreScores[g] || 0))
    );
    return profile.rankedGenres.slice(0, 7).map((g) => {
      const raw = profile.genreScores[g] || 0;
      const pct = Math.round((Math.max(0, raw) / maxScore) * 100);
      return { genre: g, raw, pct, count: profile.genreCounts[g] || 0 };
    });
  }, [profile]);

  return (
    <section className="tab-view profile-tab" aria-label="Taste DNA and Settings">
      <div className="discover-top__head">
        <h1 className="page-heading">Profile &amp; Taste DNA</h1>
        {isStandalone ? (
          <span className="pwa-pill pwa-pill--installed">
            <Smartphone size={12} />
            <span>Installed PWA</span>
          </span>
        ) : installPrompt ? (
          <button type="button" className="pwa-pill pwa-pill--install" onClick={onTriggerInstall}>
            <Smartphone size={12} />
            <span>Install SMDB</span>
          </button>
        ) : null}
      </div>

      {/* ==================== TASTE DNA HERO CARD ==================== */}
      <div className="dna-card">
        <div className="dna-card__head">
          <div className="dna-badge">
            <Dna size={16} />
          </div>
          <div>
            <div className="dna-eyebrow">YOUR HOLLYWOOD PERSONA</div>
            <h2 className="dna-persona">{profile.persona.title}</h2>
          </div>
        </div>
        <p className="dna-subtitle">{profile.persona.subtitle}</p>

        {/* 4-tier stats + watchlist strip */}
        <div className="dna-stats-grid">
          <div className="dna-stat">
            <span className="dna-stat__num gold">{profile.tierCounts.loved}</span>
            <span className="dna-stat__lbl">Loved</span>
          </div>
          <div className="dna-stat">
            <span className="dna-stat__num emerald">{profile.tierCounts.liked}</span>
            <span className="dna-stat__lbl">Liked</span>
          </div>
          <div className="dna-stat">
            <span className="dna-stat__num slate">{profile.tierCounts.okayish}</span>
            <span className="dna-stat__lbl">Okayish</span>
          </div>
          <div className="dna-stat">
            <span className="dna-stat__num crimson">{profile.tierCounts.disliked}</span>
            <span className="dna-stat__lbl">Disliked</span>
          </div>
          <button
            type="button"
            className="dna-stat dna-stat--link"
            onClick={() => onNavigateTab?.('watchlist')}
            title="Open your Watchlist"
          >
            <span className="dna-stat__num">{watchlist.length}</span>
            <span className="dna-stat__lbl">Watchlist ›</span>
          </button>
        </div>

        {/* Genre Affinity Bars */}
        <div className="dna-section">
          <h3 className="dna-section__title">Genre Affinity</h3>
          {profile.totalRated === 0 ? (
            <p className="muted-note">Rate a few movies or series to illuminate your genre DNA.</p>
          ) : (
            <div className="affinity-bars">
              {topGenreBars.map((row) => (
                <div key={row.genre} className="affinity-row">
                  <span className="affinity-row__label">{row.genre}</span>
                  <div className="affinity-row__track">
                    <div
                      className="affinity-row__fill"
                      style={{ width: `${Math.max(row.raw > 0 ? 10 : 0, row.pct)}%` }}
                    />
                  </div>
                  <span className="affinity-row__val">
                    {row.raw > 0 ? `+${row.raw.toFixed(1)}` : row.raw.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Hollywood Library Overview */}
        <div className="dna-section">
          <h3 className="dna-section__title">Hollywood Library</h3>
          <div className="lang-balance-grid">
            <div className="lang-balance-box">
              <span className="badge-lang">Movies</span>
              <strong>{movieCount}</strong>
              <span className="muted-tiny">{profile.mediaCounts.movie} rated</span>
            </div>
            <div className="lang-balance-box">
              <span className="badge-lang">Series</span>
              <strong>{seriesCount}</strong>
              <span className="muted-tiny">{profile.mediaCounts.series} rated</span>
            </div>
            <div className="lang-balance-box">
              <span className="badge-lang">Total Pool</span>
              <strong>{catalog.length}</strong>
              <span className="muted-tiny">{apiKeys.tmdbKey ? 'TMDB live on' : 'Built-in'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== ALREADY SEEN ==================== */}
      <div id="already-seen-section" className="settings-panel">
        <div className="shelf-head">
          <h2>Already Seen</h2>
          <span className="shelf-count">{displayedList.length}</span>
        </div>

        <p className="muted-note">
          Watched &amp; rated movies and series move here exclusively and won’t appear in Movies,
          Series, Genres, Watch Next, or Watchlist.
        </p>

        {/* All / Movies / Series toggle inside Already Seen */}
        {profile.totalRated > 0 && (
          <div className="pill-row pill-row--tight" role="group" aria-label="Filter Already Seen by type">
            {[
              { id: 'all', label: `All (${profile.totalRated})` },
              { id: 'movie', label: `Movies (${profile.mediaCounts.movie})` },
              { id: 'series', label: `Series (${profile.mediaCounts.series})` },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`filter-pill filter-pill--sm ${seenMediaFilter === m.id ? 'is-active' : ''}`}
                onClick={() => setSeenMediaFilter(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        <div className="pill-row pill-row--tight">
          {HISTORY_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-pill filter-pill--sm ${historyFilter === f.id ? 'is-active' : ''}`}
              onClick={() => setHistoryFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {profile.totalRated > 5 && (
          <div className="seen-search-wrap">
            <input
              type="search"
              id="already-seen-search"
              className="seen-search-input"
              placeholder="Search your Already Seen movies & series..."
              value={seenQuery}
              onChange={(e) => setSeenQuery(e.target.value)}
            />
          </div>
        )}

        {displayedList.length === 0 ? (
          <p className="muted-note">
            {profile.totalRated === 0
              ? 'No watched titles yet. Any movie or series you rate moves here automatically.'
              : 'No watched titles match this filter.'}
          </p>
        ) : (
          <div className="history-list">
            {displayedList.slice(0, 200).map(({ item, tier, matchPct }) => (
              <button
                key={item.id}
                type="button"
                className="history-row"
                onClick={() => onSelectTitle(item)}
              >
                <div className="history-row__thumb">
                  <CinemaPoster item={item} />
                </div>
                <div className="history-row__info">
                  <div className="history-row__title">{item.title}</div>
                  <div className="history-row__sub">
                    <span>{item.type === 'series' ? 'Series' : 'Movie'}</span>
                    <span className="dot">•</span>
                    <span>{item.year}</span>
                    <span className="dot">•</span>
                    <span>{formatRuntimeOrSeasons(item)}</span>
                  </div>
                  <div className="history-row__genres">
                    {getItemGenres(item).slice(0, 3).join(' · ')}
                  </div>
                  <div className="history-row__scores">
                    <span className="inline-imdb">
                      <Star size={11} fill="#F5C518" stroke="#F5C518" /> {item.imdb.toFixed(1)}
                    </span>
                    <span className="dot">•</span>
                    <span className="inline-match">{matchPct}% Match</span>
                  </div>
                </div>
                <div className="history-row__badge">
                  {tier === 'loved' && (
                    <span className="tier-pill tier-pill--loved">
                      <Heart size={11} fill="currentColor" /> Loved
                    </span>
                  )}
                  {tier === 'liked' && (
                    <span className="tier-pill tier-pill--liked">
                      <ThumbsUp size={11} /> Liked
                    </span>
                  )}
                  {tier === 'okayish' && (
                    <span className="tier-pill tier-pill--okayish">
                      <Minus size={11} /> Okayish
                    </span>
                  )}
                  {tier === 'disliked' && (
                    <span className="tier-pill tier-pill--disliked">
                      <ThumbsDown size={11} /> Disliked
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ==================== MY STREAMING APPS ==================== */}
      <div className="settings-panel">
        <div className="panel-title-row">
          <MonitorPlay size={16} className="gold-icon" />
          <h2>My Streaming Apps</h2>
        </div>
        <p className="muted-note">
          SMDB highlights titles streaming on your apps inside every movie’s detail sheet (so you
          know right away whether to play on your app or download elsewhere).
        </p>
        <div className="streaming-apps-grid" role="group" aria-label="My Streaming Apps">
          {STREAMING_APP_OPTIONS.map((app) => {
            const active = (streamingApps || []).includes(app);
            return (
              <button
                key={app}
                type="button"
                className={`streaming-app-chip ${active ? 'is-active' : ''}`}
                onClick={() => onToggleStreamingApp?.(app)}
                aria-pressed={active}
              >
                {active && <Check size={12} />}
                <span>{app}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== LIVE API KEYS (OPTIONAL) ==================== */}
      <div className="settings-panel">
        <div className="panel-title-row">
          <KeyRound size={16} className="gold-icon" />
          <h2>Live APIs — Unlimited Hollywood TMDB &amp; OMDb</h2>
        </div>
        <p className="muted-note">
          SMDB ships with {movieCount} Hollywood movies &amp; {seriesCount} series with verified
          posters. Connecting a free TMDB key streams hundreds more Hollywood releases directly into
          your Movies, Series, and Rate feeds. Keys stay strictly on your device in{' '}
          <code>localStorage</code>.
        </p>

        <div className="api-form">
          <label className="field-group" htmlFor="tmdb-api-key">
            <span>TMDB API Key (v3) or Read Access Token (v4) — optional</span>
            <input
              id="tmdb-api-key"
              type="password"
              autoComplete="off"
              placeholder="Paste v3 key or v4 Bearer token..."
              value={tmdbInput}
              onChange={(e) => setTmdbInput(e.target.value)}
            />
          </label>

          <label className="field-group" htmlFor="omdb-api-key">
            <span>OMDb API Key (free at omdbapi.com) — optional</span>
            <input
              id="omdb-api-key"
              type="password"
              autoComplete="off"
              placeholder="e.g. 9f8e7d6c"
              value={omdbInput}
              onChange={(e) => setOmdbInput(e.target.value)}
            />
          </label>

          <div className="btn-row">
            <button type="button" className="secondary-btn" onClick={handleSaveKeys}>
              Save Keys
            </button>
            <button type="button" className="secondary-btn" onClick={handleTestKeys}>
              Verify Keys
            </button>
            <button
              type="button"
              className="primary-gold-btn"
              onClick={handleExpandLibrary}
              disabled={loadingMore}
            >
              {loadingMore ? <Loader2 size={14} className="spin" /> : <PlusCircle size={14} />}
              <span>{loadingMore ? 'Expanding...' : 'Pull +100 Hollywood from TMDB'}</span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={handleSyncCatalog}
              disabled={syncState.running}
            >
              <RefreshCw size={14} className={syncState.running ? 'spin' : ''} />
              <span>{syncState.running ? 'Syncing...' : 'Sync Live Scores'}</span>
            </button>
          </div>

          {syncState.text && (
            <div className="sync-progress-box">
              <div className="sync-progress-bar">
                <div style={{ width: `${syncState.pct}%` }} />
              </div>
              <span>{syncState.text}</span>
            </div>
          )}

          {keyStatus.message && (
            <div className={`status-banner status-banner--${keyStatus.type}`}>
              {keyStatus.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{keyStatus.message}</span>
            </div>
          )}
        </div>
      </div>

      {/* ==================== BACKUP & DEVICE STORAGE ==================== */}
      <div className="settings-panel">
        <h2>On-Device Backup &amp; Storage</h2>
        <p className="muted-note">
          Export your ratings, Taste DNA, watchlist, and TMDB-discovered titles as JSON anytime, or
          restore from a previous backup.
        </p>

        <div className="btn-row">
          <button type="button" id="export-backup-btn" className="secondary-btn" onClick={onExportBackup}>
            <Download size={15} />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            id="import-backup-btn"
            className="secondary-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            <span>Import JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
        </div>

        <div className="danger-zone">
          {!confirmReset ? (
            <button
              type="button"
              className="danger-btn"
              onClick={() => setConfirmReset(true)}
            >
              <Trash2 size={14} />
              <span>Reset Ratings &amp; Watchlist</span>
            </button>
          ) : (
            <div className="confirm-row">
              <span>Clear all ratings, skipped &amp; watchlist?</span>
              <button
                type="button"
                className="danger-btn danger-btn--solid"
                onClick={() => {
                  onResetAll();
                  setConfirmReset(false);
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="secondary-btn secondary-btn--sm"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
