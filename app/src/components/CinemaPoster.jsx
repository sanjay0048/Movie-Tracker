import React, { useState } from 'react';
import { fetchFreeLivePoster } from '../services/liveApis';

function hashStr(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function renderMotif(motif, accent, mid, seed) {
  const rot = (seed % 5) * 6 - 12;
  switch (motif) {
    case 'labyrinth':
      return (
        <g opacity="0.55" transform={`translate(100 112) rotate(${rot})`}>
          <rect x="-56" y="-56" width="112" height="112" fill="none" stroke={accent} strokeWidth="2.2" />
          <rect x="-42" y="-42" width="84" height="84" fill="none" stroke={accent} strokeWidth="1.6" strokeDasharray="34 12" />
          <rect x="-28" y="-28" width="56" height="56" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.4" />
          <rect x="-14" y="-14" width="28" height="28" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="1.6" />
          <circle cx="0" cy="0" r="4" fill={accent} />
        </g>
      );
    case 'orbit':
      return (
        <g opacity="0.62" transform="translate(100 108)">
          <ellipse cx="0" cy="0" rx="68" ry="26" fill="none" stroke={accent} strokeWidth="1.8" transform={`rotate(${rot - 18})`} />
          <ellipse cx="0" cy="0" rx="52" ry="52" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="1.2" strokeDasharray="4 5" />
          <circle cx="0" cy="0" r="24" fill={mid} stroke={accent} strokeWidth="2" />
          <circle cx="0" cy="0" r="10" fill="#000" fillOpacity="0.65" />
          <circle cx="48" cy="-16" r="5" fill={accent} />
        </g>
      );
    case 'crosshair':
      return (
        <g opacity="0.58" transform="translate(100 110)">
          <circle cx="0" cy="0" r="52" fill="none" stroke={accent} strokeWidth="1.8" />
          <circle cx="0" cy="0" r="32" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="1.2" />
          <line x1="-68" y1="0" x2="-16" y2="0" stroke={accent} strokeWidth="1.8" />
          <line x1="16" y1="0" x2="68" y2="0" stroke={accent} strokeWidth="1.8" />
          <line x1="0" y1="-68" x2="0" y2="-16" stroke={accent} strokeWidth="1.8" />
          <line x1="0" y1="16" x2="0" y2="68" stroke={accent} strokeWidth="1.8" />
          <circle cx="0" cy="0" r="4.5" fill={accent} />
        </g>
      );
    case 'horizon':
      return (
        <g opacity="0.65">
          <circle cx="100" cy="116" r="46" fill={accent} fillOpacity="0.22" />
          <circle cx="100" cy="116" r="30" fill={accent} fillOpacity="0.85" />
          <rect x="0" y="122" width="200" height="44" fill="#000" fillOpacity="0.58" />
          <line x1="18" y1="122" x2="182" y2="122" stroke={accent} strokeWidth="1.8" />
          <line x1="42" y1="132" x2="158" y2="132" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="64" y1="142" x2="136" y2="142" stroke={accent} strokeOpacity="0.25" strokeWidth="1" />
        </g>
      );
    case 'rain':
      return (
        <g opacity="0.55">
          {Array.from({ length: 14 }).map((_, i) => {
            const x = 16 + i * 13;
            const y = 32 + ((i * 29 + seed) % 65);
            const len = 34 + ((i * 17) % 42);
            return (
              <line
                key={i}
                x1={x}
                y1={y}
                x2={x - 10}
                y2={y + len}
                stroke={i % 3 === 0 ? accent : '#FFFFFF'}
                strokeOpacity={i % 3 === 0 ? 0.65 : 0.25}
                strokeWidth={i % 4 === 0 ? 2 : 1.2}
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="100" cy="112" r="34" fill="none" stroke={accent} strokeOpacity="0.45" strokeWidth="1.6" />
        </g>
      );
    case 'monolith':
      return (
        <g opacity="0.65">
          <polygon points="100,44 156,162 44,162" fill="none" stroke={accent} strokeOpacity="0.35" strokeWidth="1.5" />
          <rect x="82" y="54" width="36" height="106" fill="#050507" stroke={accent} strokeWidth="2" />
          <line x1="100" y1="64" x2="100" y2="150" stroke={accent} strokeOpacity="0.45" strokeWidth="1.2" />
        </g>
      );
    case 'waves':
      return (
        <g opacity="0.55" fill="none">
          {[0, 1, 2, 3, 4].map((idx) => (
            <path
              key={idx}
              d={`M 14 ${84 + idx * 16} Q 58 ${68 + idx * 16}, 100 ${84 + idx * 16} T 186 ${84 + idx * 16}`}
              stroke={idx === 2 ? accent : '#FFFFFF'}
              strokeOpacity={idx === 2 ? 0.8 : 0.28}
              strokeWidth={idx === 2 ? 2.2 : 1.3}
            />
          ))}
        </g>
      );
    case 'aperture':
    default:
      return (
        <g opacity="0.6" transform="translate(100 110)">
          <circle cx="0" cy="0" r="54" fill="none" stroke={accent} strokeWidth="1.6" />
          <circle cx="0" cy="0" r="38" fill="none" stroke="#fff" strokeOpacity="0.32" strokeWidth="1.3" strokeDasharray="16 8" />
          <polygon points="0,-24 21,12 -21,12" fill="none" stroke={accent} strokeWidth="1.8" />
          <circle cx="0" cy="0" r="6" fill={accent} />
        </g>
      );
  }
}

export default function CinemaPoster({ item, className = '', variant = 'card' }) {
  const candidates = React.useMemo(() => {
    const list = [];
    if (item?.posterUrl) list.push(item.posterUrl);
    if (item?.backupPosterUrl && !list.includes(item.backupPosterUrl)) {
      list.push(item.backupPosterUrl);
    }
    return list;
  }, [item?.posterUrl, item?.backupPosterUrl]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [liveFallbackUrl, setLiveFallbackUrl] = useState(null);
  const [liveFallbackFailed, setLiveFallbackFailed] = useState(false);
  const [triedLiveFallback, setTriedLiveFallback] = useState(false);
  const [loadedUrl, setLoadedUrl] = useState(null);
  const imgRef = React.useRef(null);

  // Reset only when the item itself changes
  React.useEffect(() => {
    setCandidateIdx(0);
    setLiveFallbackUrl(null);
    setLiveFallbackFailed(false);
    setTriedLiveFallback(false);
  }, [item?.id]);

  const activeUrl =
    candidateIdx < candidates.length
      ? candidates[candidateIdx]
      : !liveFallbackFailed
      ? liveFallbackUrl
      : null;

  // If image is already cached in memory/browser, mark loaded immediately so it never gets stuck at opacity 0
  React.useEffect(() => {
    const el = imgRef.current;
    if (el && activeUrl && el.complete && el.naturalWidth > 0) {
      setLoadedUrl(activeUrl);
    }
  }, [activeUrl]);

  // If all primary/backup candidates exhausted, resolve live poster in real time (Wikipedia/TVMaze)
  React.useEffect(() => {
    if (candidateIdx < candidates.length) return;
    if (triedLiveFallback || !item?.title) return;
    let cancelled = false;
    setTriedLiveFallback(true);
    fetchFreeLivePoster(item).then((url) => {
      if (!cancelled && url) {
        setLiveFallbackUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [candidateIdx, candidates.length, triedLiveFallback, item]);

  const handleImgError = () => {
    if (candidateIdx < candidates.length) {
      setCandidateIdx((prev) => prev + 1);
    } else {
      setLiveFallbackFailed(true);
    }
  };

  const isLoaded = Boolean(activeUrl && loadedUrl === activeUrl);

  const palette = item?.palette || ['#121216', '#323645', '#F5C518'];
  const [dark, mid, accent] = palette;
  const seed = hashStr(item?.id || item?.title || 'smdb');
  const gradId = `pg-${seed}`;
  const titleLines = splitTitle(item?.title || '', variant === 'hero' ? 18 : 14);

  return (
    <div className={`cinema-poster ${className}`}>
      {/* Always-available bespoke art-directed cinema poster SVG (instant placeholder & offline fallback) */}
      <svg
        className="cinema-poster-svg"
        viewBox="0 0 200 300"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0.85" y2="1">
            <stop offset="0%" stopColor={mid} />
            <stop offset="58%" stopColor={dark} />
            <stop offset="100%" stopColor="#050507" />
          </linearGradient>
          <radialGradient id={`${gradId}-glow`} cx="50%" cy="38%" r="55%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={dark} stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect x="0" y="0" width="200" height="300" fill={`url(#${gradId})`} />
        <rect x="0" y="0" width="200" height="300" fill={`url(#${gradId}-glow)`} />

        {/* Subtle cinema framing lines */}
        <rect
          x="10"
          y="10"
          width="180"
          height="280"
          rx="4"
          fill="none"
          stroke={accent}
          strokeOpacity="0.18"
          strokeWidth="0.9"
        />

        {/* Genre-specific geometric art motif positioned cleanly below top badges */}
        <g transform={variant === 'stack' ? 'translate(0, -10)' : 'translate(0, 2)'}>
          {renderMotif(item?.motif || 'aperture', accent, mid, seed)}
        </g>

        {/* Bottom cinema vignette */}
        <defs>
          <linearGradient id={`${gradId}-shade`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <stop offset="48%" stopColor="#000000" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <rect x="0" y="168" width="200" height="132" fill={`url(#${gradId}-shade)`} />

        {/* Condensed Display Poster Title — hidden on Swipe Stack where overlay shows full title */}
        {variant !== 'stack' && (
          <g
            fill="#F6F6F8"
            fontFamily="'Bebas Neue', 'Oswald', Impact, sans-serif"
            textAnchor="middle"
            letterSpacing="1.2"
          >
            {titleLines.map((line, idx) => {
              const baseY = titleLines.length === 1 ? 232 : titleLines.length === 2 ? 216 : 204;
              const fontSize = line.length > 13 ? 20 : line.length > 10 ? 24 : 28;
              return (
                <text key={idx} x="100" y={baseY + idx * 24} fontSize={fontSize}>
                  {line.toUpperCase()}
                </text>
              );
            })}
            <line
              x1="66"
              y1="252"
              x2="134"
              y2="252"
              stroke={accent}
              strokeOpacity="0.45"
              strokeWidth="1"
            />
          </g>
        )}
      </svg>

      {/* Official Real-Time HD Poster Overlay */}
      {activeUrl && (
        <img
          ref={imgRef}
          key={activeUrl}
          src={activeUrl}
          alt={`${item.title} poster`}
          loading={variant === 'stack' || variant === 'hero' ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          className={`cinema-poster-img ${isLoaded ? 'is-loaded' : ''}`}
          onLoad={() => setLoadedUrl(activeUrl)}
          onError={handleImgError}
        />
      )}
    </div>
  );
}

function splitTitle(title, maxChars) {
  if (!title) return ['SMDB'];
  if (title.length <= maxChars) return [title];
  const words = title.split(' ');
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 3) {
    return [lines[0], lines[1], lines.slice(2).join(' ').slice(0, maxChars)];
  }
  return lines;
}
