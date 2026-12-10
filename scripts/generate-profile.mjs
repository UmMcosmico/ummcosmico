import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CONFIG = {
  username: process.env.GITHUB_USERNAME || 'ummcosmico',
  displayName: 'Marcos Portela',
  subtitle: 'Desenvolvedor Full Stack',
  linkedinUrl: 'https://www.linkedin.com/in/marcos-portela-984939246/',
  githubUrl: 'https://github.com/ummcosmico',
  token: process.env.GITHUB_TOKEN || '',
  maxFeaturedRepos: 4,
  maxLanguages: 6,
  // Repositórios de terceiros onde você é contribuidor/colaborador
  contributedRepos: ['bellacarmobrito/challenge-wtc'],
};

const LANG_COLORS = {
  TypeScript: ['#6378ff', '#9aa8ff'],
  JavaScript: ['#f7df1e', '#ffe97d'],
  Python: ['#4b8bbe', '#7cc6fe'],
  HTML: ['#e34c26', '#ff8566'],
  CSS: ['#563d7c', '#9d7cd8'],
  SCSS: ['#c6538c', '#f08bb8'],
  Java: ['#b07219', '#e3a857'],
  'C#': ['#178600', '#5fd35f'],
  'C++': ['#f34b7d', '#ff8fb1'],
  C: ['#555555', '#9aa4c8'],
  Go: ['#00add8', '#66e0ff'],
  Rust: ['#dea584', '#f5cba7'],
  PHP: ['#4f5d95', '#8b99d6'],
  SQL: ['#e38c00', '#ffb84d'],
  Shell: ['#89e051', '#c1f59e'],
  Vue: ['#41b883', '#7fe3b6'],
  Dart: ['#00b4ab', '#64ede5'],
  Kotlin: ['#a97bff', '#d1b8ff'],
  Swift: ['#f05138', '#ff907d'],
};

const DEFAULT_LANG_GRADIENT = ['#7c83ff', '#56d4dd'];

function escapeXml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function truncate(str = '', max = 72) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1).trim()}…` : str;
}

function wrapLines(text = '', maxChars = 40, maxLines = 2) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['Sem descrição cadastrada.'];
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(truncate(current, maxChars));
  }
  if (lines.length === maxLines) {
    const joined = words.join(' ');
    if (joined.length > lines.join(' ').length) {
      lines[maxLines - 1] = truncate(lines[maxLines - 1], maxChars - 1) + '…';
    }
  }
  return lines;
}

function formatRelativeDate(isoDate) {
  if (!isoDate) return 'sem data';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const days = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  if (days === 0) return 'atualizado hoje';
  if (days === 1) return 'atualizado ontem';
  if (days < 30) return `atualizado há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months === 1) return 'atualizado há 1 mês';
  if (months < 12) return `atualizado há ${months} meses`;
  const years = Math.floor(months / 12);
  return years === 1 ? 'atualizado há 1 ano' : `atualizado há ${years} anos`;
}

async function githubFetch(url) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ummcosmico-profile-generator',
  };
  if (CONFIG.token) {
    headers.Authorization = `Bearer ${CONFIG.token}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchAvatarDataUri(avatarUrl) {
  if (!avatarUrl) return null;
  try {
    const sep = avatarUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${avatarUrl}${sep}s=180`, {
      headers: { 'User-Agent': 'ummcosmico-profile-generator' },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function collectGitHubData() {
  try {
    const user = await githubFetch(`https://api.github.com/users/${CONFIG.username}`);
    const avatarDataUri = await fetchAvatarDataUri(user.avatar_url);
    const reposRaw = await githubFetch(
      `https://api.github.com/users/${CONFIG.username}/repos?per_page=100&sort=updated&type=owner`
    );

    // Filter out forks and the special profile repo itself
    const ownedRepos = reposRaw.filter(
      (r) => !r.fork && r.name.toLowerCase() !== CONFIG.username.toLowerCase()
    );

    // Also fetch external repositories where the user is a contributor/collaborator
    const extraRepos = [];
    for (const fullName of CONFIG.contributedRepos || []) {
      try {
        const repo = await githubFetch(`https://api.github.com/repos/${fullName}`);
        if (repo && !repo.private) {
          extraRepos.push(repo);
        }
      } catch (err) {
        console.warn(`Aviso: não foi possível buscar repo contribuído ${fullName} (${err.message}).`);
      }
    }

    const seen = new Set();
    const repos = [...ownedRepos, ...extraRepos].filter((r) => {
      const key = (r.full_name || r.name).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const totalStars = repos.reduce((acc, r) => acc + (r.stargazers_count || 0), 0);

    // Fetch per-repo language bytes so the stack updates accurately across all projects
    const languageTotals = {};
    for (const repo of repos) {
      try {
        const langs = await githubFetch(repo.languages_url);
        for (const [lang, bytes] of Object.entries(langs)) {
          languageTotals[lang] = (languageTotals[lang] || 0) + bytes;
        }
      } catch {
        if (repo.language) {
          languageTotals[repo.language] = (languageTotals[repo.language] || 0) + 1000;
        }
      }
    }

    const totalBytes = Object.values(languageTotals).reduce((a, b) => a + b, 0);
    const languages = Object.entries(languageTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, CONFIG.maxLanguages)
      .map(([name, bytes]) => ({
        name,
        bytes,
        percent: totalBytes > 0 ? Math.max(1, Math.round((bytes / totalBytes) * 100)) : 0,
      }));

    // Sort featured repos by stars, then recent updates
    const featuredRepos = [...repos]
      .sort((a, b) => {
        if (b.stargazers_count !== a.stargazers_count) {
          return b.stargazers_count - a.stargazers_count;
        }
        return new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime();
      })
      .slice(0, CONFIG.maxFeaturedRepos);

    return {
      followers: user.followers || 0,
      avatarDataUri,
      publicRepos: repos.length,
      totalStars,
      repos,
      featuredRepos,
      languages,
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn(`Aviso: não foi possível consultar a API do GitHub (${err.message}). Usando estado inicial.`);
    return {
      followers: 0,
      avatarDataUri: null,
      publicRepos: 0,
      totalStars: 0,
      repos: [],
      featuredRepos: [],
      languages: [],
      fetchedAt: new Date().toISOString(),
    };
  }
}

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildHeaderBannerSvg(data) {
  const width = 840;
  const height = 214;
  const topLangNames = data.languages.slice(0, 4).map((l) => l.name);
  const stackLine =
    topLangNames.length > 0
      ? `${CONFIG.subtitle} | ${topLangNames.join(' | ')}`
      : CONFIG.subtitle;

  const pills = (topLangNames.length > 0 ? topLangNames : ['TypeScript', 'Python', 'React'])
    .slice(0, 4)
    .map((label, idx) => {
      const x = 44 + idx * 124;
      const w = 112;
      return `
      <rect x="${x}" y="148" width="${w}" height="30" rx="15" fill="#0b1022" fill-opacity="0.72" stroke="#534696" stroke-opacity="0.75" stroke-width="1"/>
      <text x="${x + w / 2}" y="167" text-anchor="middle" fill="#e6ebff" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12" font-weight="600">${escapeXml(label)}</text>`;
    })
    .join('\n');

  const metricValue = data.totalStars > 0 ? data.totalStars : data.publicRepos;
  const metricLabel =
    data.totalStars > 0
      ? data.totalStars === 1
        ? 'ESTRELA'
        : 'TOTAL ESTRELAS'
      : data.publicRepos === 1
        ? 'REPOSITÓRIO'
        : 'REPOSITÓRIOS';

  const avatarMarkup = data.avatarDataUri
    ? `<image href="${data.avatarDataUri}" x="46" y="34" width="94" height="94" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>`
    : `<circle cx="93" cy="81" r="47" fill="#182040"/>
       <text x="93" y="92" text-anchor="middle" fill="#c7d2fe" font-family="'Segoe UI', sans-serif" font-size="30" font-weight="700">MP</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="hdrOuter" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#141332"/>
      <stop offset="50%" stop-color="#1c1544"/>
      <stop offset="100%" stop-color="#102138"/>
    </linearGradient>
    <linearGradient id="hdrInner" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0a0e1d"/>
      <stop offset="55%" stop-color="#0f1229"/>
      <stop offset="100%" stop-color="#091322"/>
    </linearGradient>
    <linearGradient id="hdrBorder" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6e40c9"/>
      <stop offset="50%" stop-color="#7c83ff"/>
      <stop offset="100%" stop-color="#20a4b3"/>
    </linearGradient>
    <radialGradient id="hdrGlow1" cx="22%" cy="15%" r="55%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hdrGlow2" cx="85%" cy="80%" r="55%">
      <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#06b6d4" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="hdrClip">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="18"/>
    </clipPath>
    <clipPath id="avatarClip">
      <circle cx="93" cy="81" r="46"/>
    </clipPath>
  </defs>

  <g clip-path="url(#hdrClip)">
    <!-- Outer Aurora Frame -->
    <rect width="${width}" height="${height}" fill="url(#hdrOuter)"/>
    <rect width="${width}" height="${height}" fill="url(#hdrGlow1)"/>
    <rect width="${width}" height="${height}" fill="url(#hdrGlow2)"/>

    <!-- Inner Glass Card -->
    <rect x="18" y="16" width="${width - 36}" height="${height - 32}" rx="14" fill="url(#hdrInner)" fill-opacity="0.88" stroke="#3b356e" stroke-width="1"/>

    <!-- Subtle decorative orbital arc above handle -->
    <path d="M 160 66 Q 260 36 392 70" stroke="#7c83ff" stroke-opacity="0.28" stroke-width="1.2" fill="none"/>

    <!-- Circular Avatar with Cosmic Ring -->
    <circle cx="93" cy="81" r="49" fill="none" stroke="url(#hdrBorder)" stroke-width="2.4"/>
    ${avatarMarkup}

    <!-- Identity -->
    <text x="164" y="60" fill="#818cf8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="13" font-weight="600" letter-spacing="1.2">@${escapeXml(CONFIG.username)}</text>
    <text x="164" y="102" fill="#eef2ff" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="38" font-weight="800" letter-spacing="-0.6">${escapeXml(CONFIG.displayName)}</text>
    <text x="164" y="126" fill="#a5b4fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5" font-weight="500">${escapeXml(truncate(stackLine, 68))}</text>

    <!-- Tech Pills -->
    ${pills}

    <!-- Right Metric Highlight -->
    <text x="720" y="96" text-anchor="middle" fill="#67e8f9" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="36" font-weight="800">${metricValue}</text>
    <circle cx="748" cy="84" r="3.5" fill="#7c83ff"/>
    <text x="724" y="116" text-anchor="middle" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5" font-weight="700" letter-spacing="1.6">${metricLabel}</text>

    <text x="${width - 26}" y="${height - 8}" text-anchor="end" fill="#4b5675" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="9.5">auto-sync · github actions</text>
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="18" stroke="url(#hdrBorder)" stroke-opacity="0.7" stroke-width="1.3"/>
</svg>
`;
}

function buildHeroGalaxySvg(data) {
  const width = 840;
  const height = 320;
  const cx = 602;
  const cy = 164;
  const rand = seededRandom(4207);

  // Background ambient stars
  const bgStars = [];
  for (let i = 0; i < 95; i++) {
    const x = Math.round(rand() * (width - 24) + 12);
    const y = Math.round(rand() * (height - 24) + 12);
    const r = (rand() * 1.1 + 0.35).toFixed(2);
    const op = (rand() * 0.55 + 0.12).toFixed(2);
    bgStars.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#c9d6ff" opacity="${op}"/>`);
  }

  // Each published repository leaves its own sweeping spiral stardust trail in its language color
  // All trails sit inside the rotating .galaxy-spin group so they animate smoothly in perspective
  const trailSources =
    data.featuredRepos.length > 0
      ? data.featuredRepos.slice(0, 6).map((repo) => ({
          name: repo.name,
          colors: LANG_COLORS[repo.language] || DEFAULT_LANG_GRADIENT,
        }))
      : [
          { name: 'arm-0', colors: ['#7c83ff', '#a5b4fc'] },
          { name: 'arm-1', colors: ['#20a4b3', '#67e8f9'] },
        ];

  const spiralDots = [];
  const totalTrails = trailSources.length;
  const dotsPerTrail = totalTrails <= 2 ? 105 : totalTrails <= 4 ? 75 : 58;

  trailSources.forEach((trail, armIdx) => {
    const baseAngle = (armIdx / totalTrails) * Math.PI * 2 + 0.35;
    const [cPrimary, cHighlight] = trail.colors;

    for (let i = 0; i < dotsPerTrail; i++) {
      const t = i / dotsPerTrail;
      // Wide, sweeping logarithmic spiral curve like comet/galactic arms
      const angle = baseAngle + Math.pow(t, 0.88) * Math.PI * 2.15 + (rand() - 0.5) * (0.18 + t * 0.24);
      const radius = 16 + Math.pow(t, 1.12) * 165;
      const spread = (rand() - 0.5) * (5 + t * 22);
      const x = Math.cos(angle) * (radius + spread);
      const y = Math.sin(angle) * (radius + spread);

      // Denser, brighter particles near the inner/mid trail, tapering softly outward
      const isHighlight = rand() > 0.65;
      const r = ((1 - t * 0.45) * (rand() * 1.45 + 0.85)).toFixed(2);
      const op = ((1 - t * 0.72) * (rand() * 0.5 + 0.45)).toFixed(2);
      const color = isHighlight ? cHighlight : cPrimary;

      spiralDots.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${color}" opacity="${op}"/>`
      );
    }
  });

  // Real repository stars in upright screen coords with readable project name + stars next to each star
  const starSlots = [
    { dx: 52, dy: 24, side: 'right' },
    { dx: -48, dy: -34, side: 'left' },
    { dx: 64, dy: -52, side: 'right' },
    { dx: -58, dy: 44, side: 'left' },
    { dx: 36, dy: 76, side: 'right' },
    { dx: -36, dy: -78, side: 'left' },
  ];

  const repoStars = data.featuredRepos.slice(0, 6).map((repo, idx) => {
    const slot = starSlots[idx % starSlots.length];
    const x = cx + slot.dx;
    const y = cy + slot.dy;
    const size = Math.min(5.2, 3.0 + Math.log2((repo.stargazers_count || 0) + 1) * 1.1);
    const [c1] = LANG_COLORS[repo.language] || DEFAULT_LANG_GRADIENT;
    const isRight = slot.side === 'right';
    const textX = isRight ? x + 11 : x - 11;
    const anchor = isRight ? 'start' : 'end';
    const shortName = truncate(repo.name, 22);
    const starsCount = repo.stargazers_count || 0;

    return `
    <g>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(size * 2.6).toFixed(1)}" fill="${c1}" opacity="0.28" class="core-pulse"/>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(1)}" fill="${c1}" stroke="#ffffff" stroke-width="1"/>
      <text x="${textX.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchor}" fill="#f0f6fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12" font-weight="600">${escapeXml(shortName)} <tspan fill="#818cf8" font-weight="500">★ ${starsCount}</tspan></text>
    </g>`;
  });

  // Dynamic BRAÇOS legend showing real languages when available
  const legendItems =
    data.languages.length > 0
      ? data.languages.slice(0, 4).map((lang, i) => {
          const y = 248 + i * 21;
          const [c1] = LANG_COLORS[lang.name] || DEFAULT_LANG_GRADIENT;
          return `
    <circle cx="44" cy="${y - 4}" r="4" fill="${c1}"/>
    <text x="56" y="${y}" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12">${escapeXml(lang.name)}</text>
    <text x="176" y="${y}" text-anchor="end" fill="#818cf8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11.5">${lang.percent}%</text>`;
        })
      : [
          `
    <circle cx="44" cy="244" r="4" fill="#7c83ff"/>
    <text x="56" y="248" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12.5">Código</text>
    <circle cx="44" cy="268" r="4" fill="#56d4dd"/>
    <text x="56" y="272" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12.5">Open source</text>`,
        ];

  const starLabel = data.totalStars === 1 ? 'estrela' : 'estrelas';
  const repoLabel = data.publicRepos === 1 ? 'repositório' : 'repositórios';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <style>
    @keyframes galaxySpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes corePulse {
      0%, 100% { opacity: 0.82; }
      50% { opacity: 1; }
    }
    .galaxy-spin {
      transform-origin: 0px 0px;
      animation: galaxySpin 35s linear infinite;
    }
    .core-pulse {
      animation: corePulse 4s ease-in-out infinite;
    }
  </style>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0a0e1a"/>
      <stop offset="55%" stop-color="#0d1328"/>
      <stop offset="100%" stop-color="#080c17"/>
    </linearGradient>
    <linearGradient id="borderGrad" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2c3760"/>
      <stop offset="50%" stop-color="#53428c"/>
      <stop offset="100%" stop-color="#23374d"/>
    </linearGradient>
    <radialGradient id="auroraTop" cx="65%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#6e40c9" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#6e40c9" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="auroraBottom" cx="30%" cy="95%" r="50%">
      <stop offset="0%" stop-color="#20a4b3" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#20a4b3" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="22%" stop-color="#9ca6ff" stop-opacity="0.55"/>
      <stop offset="55%" stop-color="#4e59c4" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#4e59c4" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="cardClip">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16"/>
    </clipPath>
  </defs>

  <g clip-path="url(#cardClip)">
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <rect width="${width}" height="${height}" fill="url(#auroraTop)"/>
    <rect width="${width}" height="${height}" fill="url(#auroraBottom)"/>

    ${bgStars.join('\n    ')}

    <!-- Rotating Spiral Galaxy in Tilted Perspective -->
    <g transform="translate(${cx}, ${cy}) scale(1, 0.62)">
      <g class="galaxy-spin">
        ${spiralDots.join('\n        ')}
      </g>
    </g>

    <!-- Galaxy Core -->
    <ellipse cx="${cx}" cy="${cy}" rx="46" ry="20" fill="none" stroke="#7c83ff" stroke-opacity="0.22" stroke-width="1"/>
    <ellipse cx="${cx}" cy="${cy}" rx="28" ry="12" fill="none" stroke="#9aa8ff" stroke-opacity="0.32" stroke-width="1"/>
    <circle cx="${cx}" cy="${cy}" r="52" fill="url(#coreGlow)" class="core-pulse"/>
    <circle cx="${cx}" cy="${cy}" r="4.5" fill="#ffffff"/>

    <!-- Labeled Repository Stars -->
    ${repoStars.join('\n    ')}

    <!-- Left Content -->
    <text x="38" y="54" fill="#818cf8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11" font-weight="600" letter-spacing="2.2">GALÁXIA DE REPOSITÓRIOS</text>
    <text x="38" y="90" fill="#f0f6fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="30" font-weight="700">@${escapeXml(CONFIG.username)}</text>
    <text x="38" y="116" fill="#c9d1d9" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5" font-weight="500">${data.totalStars} ${starLabel} · ${data.publicRepos} ${repoLabel}</text>
    <text x="38" y="138" fill="#8b949e" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12">Cada estrela é um repositório,</text>
    <text x="38" y="155" fill="#8b949e" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12">dimensionado pelas suas estrelas.</text>

    <!-- Legend -->
    <text x="38" y="226" fill="#8b949e" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5" font-weight="600" letter-spacing="1.8">BRAÇOS</text>
    ${legendItems.join('\n    ')}

    <text x="${width - 22}" y="${height - 16}" text-anchor="end" fill="#4b5675" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10">auto-sync · github actions</text>
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke="url(#borderGrad)" stroke-width="1.2"/>
</svg>
`;
}

function buildAboutCardSvg() {
  const width = 840;
  const height = 228;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="bgA" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0a0e1a"/>
      <stop offset="55%" stop-color="#0d1326"/>
      <stop offset="100%" stop-color="#090d18"/>
    </linearGradient>
    <linearGradient id="borderA" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2c3760"/>
      <stop offset="50%" stop-color="#6046a6"/>
      <stop offset="100%" stop-color="#205060"/>
    </linearGradient>
    <radialGradient id="glowA1" cx="72%" cy="15%" r="55%">
      <stop offset="0%" stop-color="#6e40c9" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#6e40c9" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowA2" cx="20%" cy="95%" r="50%">
      <stop offset="0%" stop-color="#20a4b3" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#20a4b3" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clipA">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16"/>
    </clipPath>
  </defs>

  <g clip-path="url(#clipA)">
    <rect width="${width}" height="${height}" fill="url(#bgA)"/>
    <rect width="${width}" height="${height}" fill="url(#glowA1)"/>
    <rect width="${width}" height="${height}" fill="url(#glowA2)"/>

    <rect x="18" y="16" width="${width - 36}" height="${height - 32}" rx="14" fill="#0b0f1d" fill-opacity="0.52" stroke="#252f4f" stroke-width="1"/>

    <!-- Terminal Header -->
    <text x="38" y="43" fill="#7c83ff" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11.5" font-weight="700" letter-spacing="1.6">SOBRE.MIM</text>
    <text x="136" y="43" fill="#6e7a99" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11">./perfil.sh --resumo</text>
    <text x="${width - 54}" y="43" text-anchor="end" fill="#8b949e" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5">Salvador, BA</text>
    <circle cx="${width - 40}" cy="39" r="3.5" fill="#34d399"/>
    <line x1="36" y1="54" x2="${width - 36}" y2="54" stroke="#1e2742" stroke-width="1"/>

    <!-- Bio Text (all together) -->
    <text x="40" y="82" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5">
      Olá! Sou <tspan fill="#f0f6fc" font-weight="700">Marcos Portela</tspan>, formado em <tspan fill="#c7d2fe" font-weight="600">Análise e Desenvolvimento de Sistemas (FIAP)</tspan>
    </text>
    <text x="40" y="102" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5">
      e técnico em <tspan fill="#c7d2fe" font-weight="600">Automação Industrial (IFBA)</tspan>. Com base em eletrônica, robótica e projetos de
    </text>
    <text x="40" y="122" fill="#9aa4c8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5">
      extensão voltados à inclusão tecnológica, atuo no desenvolvimento <tspan fill="#f0f6fc" font-weight="600">Full Stack</tspan> com
    </text>
    <text x="40" y="142" fill="#a5b4fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5" font-weight="600">
      TypeScript, React, Next.js, Node.js e SQL (Prisma/Drizzle)<tspan fill="#9aa4c8" font-weight="400">.</tspan>
    </text>

    <!-- Highlight Pill: FIAP NEXT (bottom) -->
    <rect x="40" y="160" width="${width - 80}" height="34" rx="10" fill="#6e40c9" fill-opacity="0.16" stroke="#7c83ff" stroke-opacity="0.45" stroke-width="1"/>
    <text x="56" y="181.5" fill="#e0e7ff" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13" font-weight="600">
      <tspan fill="#67e8f9">★</tspan>  Campeão do FIAP NEXT 2026 <tspan fill="#9aa4c8" font-weight="400">· Projeto em parceria com o World Trade Center (WTC)</tspan>
    </text>
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke="url(#borderA)" stroke-width="1.2"/>
</svg>
`;
}

function buildSingleProjectCardSvg(card, idx = 0) {
  const width = 410;
  const height = 166;
  const [accent1, accent2] = LANG_COLORS[card.language] || DEFAULT_LANG_GRADIENT;
  const descLines = wrapLines(card.description, 42, 2);
  const tagWidth = Math.max(70, card.language.length * 7.2 + 24);
  const g = `p${idx}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="bg_${g}" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0a0e1a"/>
      <stop offset="55%" stop-color="#0e1428"/>
      <stop offset="100%" stop-color="#090d18"/>
    </linearGradient>
    <linearGradient id="border_${g}" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2c3760"/>
      <stop offset="50%" stop-color="${accent1}"/>
      <stop offset="100%" stop-color="#224459"/>
    </linearGradient>
    <radialGradient id="glow1_${g}" cx="78%" cy="15%" r="60%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2_${g}" cx="20%" cy="95%" r="55%">
      <stop offset="0%" stop-color="${accent2}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${accent2}" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clip_${g}">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14"/>
    </clipPath>
  </defs>

  <g clip-path="url(#clip_${g})">
    <rect width="${width}" height="${height}" fill="url(#bg_${g})"/>
    <rect width="${width}" height="${height}" fill="url(#glow1_${g})"/>
    <rect width="${width}" height="${height}" fill="url(#glow2_${g})"/>

    <!-- Terminal Header -->
    <line x1="1" y1="34" x2="${width - 1}" y2="34" stroke="#1e2742" stroke-width="1"/>
    <circle cx="18" cy="17" r="3.5" fill="${accent1}"/>
    <text x="30" y="21" fill="#9aa4c8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5">${escapeXml(truncate(card.name, 28))}</text>
    <text x="${width - 30}" y="21" text-anchor="end" fill="#818cf8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10">${card.isPlaceholder ? 'em breve' : 'abrir ↗'}</text>
    <circle cx="${width - 16}" cy="17" r="3.5" fill="${card.isPlaceholder ? '#4b5563' : '#34d399'}"/>

    <!-- Content -->
    <text x="20" y="66" fill="#f0f6fc" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="16" font-weight="700">${escapeXml(truncate(card.name, 26))}<tspan fill="${accent1}"> _</tspan></text>
    <text x="20" y="88" fill="#9aa4c8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12.2">${escapeXml(descLines[0] || '')}</text>
    <text x="20" y="106" fill="#9aa4c8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12.2">${escapeXml(descLines[1] || '')}</text>

    <!-- Footer -->
    <rect x="20" y="124" width="${tagWidth.toFixed(0)}" height="22" rx="11" fill="${accent1}" fill-opacity="0.16" stroke="${accent1}" stroke-opacity="0.5" stroke-width="0.9"/>
    <text x="${(20 + tagWidth / 2).toFixed(0)}" y="138.5" text-anchor="middle" fill="#dbe2ff" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5">${escapeXml(card.language)}</text>

    <text x="${width - 20}" y="139" text-anchor="end" fill="#7a86a8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10.5">★ ${card.stars} · ${escapeXml(card.updated)}</text>
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" stroke="url(#border_${g})" stroke-opacity="0.85" stroke-width="1.2" ${card.isPlaceholder ? 'stroke-dasharray="5 4"' : ''}/>
</svg>
`;
}

function buildLanguagesSvg(data) {
  const width = 840;
  const hasLangs = data.languages.length > 0;
  const rowHeight = 32;
  const baseTop = 104;
  const height = hasLangs ? Math.max(210, baseTop + data.languages.length * rowHeight + 36) : 200;

  let contentMarkup = '';

  if (hasLangs) {
    const barX = 270;
    const barMaxW = 516;
    contentMarkup = data.languages
      .map((lang, idx) => {
        const y = baseTop + idx * rowHeight;
        const [c1, c2] = LANG_COLORS[lang.name] || DEFAULT_LANG_GRADIENT;
        const fillW = Math.max(10, Math.round((lang.percent / 100) * barMaxW));
        const gradId = `langGrad${idx}`;
        return `
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${c1}"/>
            <stop offset="100%" stop-color="${c2}"/>
          </linearGradient>
        </defs>
        <circle cx="46" cy="${y - 4}" r="4" fill="${c1}"/>
        <text x="60" y="${y}" fill="#f0f6fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13.5" font-weight="600">${escapeXml(lang.name)}</text>
        <text x="250" y="${y}" text-anchor="end" fill="#9aa8ff" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="12" font-weight="600">${lang.percent}%</text>
        <rect x="${barX}" y="${y - 9}" width="${barMaxW}" height="8" rx="4" fill="#181f36"/>
        <rect x="${barX}" y="${y - 9}" width="${fillW}" height="8" rx="4" fill="url(#${gradId})"/>`;
      })
      .join('\n');
  } else {
    contentMarkup = `
      <rect x="42" y="106" width="${width - 84}" height="52" rx="10" fill="#0b1020" fill-opacity="0.75" stroke="#2d3759" stroke-width="1" stroke-dasharray="5 4"/>
      <text x="62" y="129" fill="#d2d9e8" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13" font-weight="600">Scanner dinâmico ativo</text>
      <text x="62" y="147" fill="#8b949e" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="11.5">As barras e porcentagens serão preenchidas automaticamente assim que seus projetos forem publicados.</text>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="bgL" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0a0e1a"/>
      <stop offset="55%" stop-color="#0d1326"/>
      <stop offset="100%" stop-color="#090d18"/>
    </linearGradient>
    <linearGradient id="borderL" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2c3760"/>
      <stop offset="50%" stop-color="#53428c"/>
      <stop offset="100%" stop-color="#205060"/>
    </linearGradient>
    <radialGradient id="glowL1" cx="78%" cy="22%" r="50%">
      <stop offset="0%" stop-color="#6e40c9" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#6e40c9" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowL2" cx="55%" cy="100%" r="48%">
      <stop offset="0%" stop-color="#20a4b3" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#20a4b3" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clipL">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16"/>
    </clipPath>
  </defs>

  <g clip-path="url(#clipL)">
    <rect width="${width}" height="${height}" fill="url(#bgL)"/>
    <rect width="${width}" height="${height}" fill="url(#glowL1)"/>
    <rect width="${width}" height="${height}" fill="url(#glowL2)"/>

    <rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="14" fill="#0b0f1d" fill-opacity="0.45" stroke="#252f4f" stroke-width="1"/>

    <text x="42" y="56" fill="#f0f6fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="22" font-weight="700">Stack de Linguagens</text>
    <text x="42" y="76" fill="#8b949e" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="12">Tecnologias ponderadas automaticamente pelos repositórios publicados</text>
    <text x="${width - 42}" y="56" text-anchor="end" fill="#818cf8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="12" font-weight="600">&gt; stack.scan _</text>

    ${contentMarkup}
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke="url(#borderL)" stroke-width="1.2"/>
</svg>
`;
}

function buildContactPillSvg({ title, handle, accentStart, accentEnd, iconPath }) {
  const width = 390;
  const height = 92;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="bgC" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0b0f1f"/>
      <stop offset="100%" stop-color="#11162c"/>
    </linearGradient>
    <linearGradient id="borderC" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${accentStart}"/>
      <stop offset="100%" stop-color="${accentEnd}"/>
    </linearGradient>
    <radialGradient id="glowC" cx="50%" cy="0%" r="75%">
      <stop offset="0%" stop-color="${accentStart}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${accentStart}" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clipC">
      <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16"/>
    </clipPath>
  </defs>

  <g clip-path="url(#clipC)">
    <rect width="${width}" height="${height}" fill="url(#bgC)"/>
    <rect width="${width}" height="${height}" fill="url(#glowC)"/>

    <!-- Inner Glass Pill -->
    <rect x="76" y="20" width="238" height="52" rx="26" fill="#090d1a" fill-opacity="0.88" stroke="#3c4978" stroke-width="1.1"/>
    <circle cx="106" cy="46" r="15" fill="#18203c"/>
    <g transform="translate(96, 36)" fill="#f0f6fc">
      ${iconPath}
    </g>
    <text x="132" y="42" fill="#f0f6fc" font-family="'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif" font-size="13" font-weight="700">${escapeXml(title)}</text>
    <text x="132" y="58" fill="#9aa4c8" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11.5">${escapeXml(handle)}</text>
  </g>

  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" stroke="url(#borderC)" stroke-opacity="0.65" stroke-width="1.2"/>
</svg>
`;
}

function shortHash(content) {
  return crypto.createHash('sha1').update(content).digest('hex').slice(0, 8);
}

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'projeto';
}

function updateReadme(data, generatedFiles) {
  const readmePath = path.resolve('README.md');
  const repoWord = data.publicRepos === 1 ? 'repositório público' : 'repositórios públicos';
  const starWord = data.totalStars === 1 ? 'estrela' : 'estrelas';
  const followerWord = data.followers === 1 ? 'seguidor' : 'seguidores';

  const statsLine = `<strong>${data.publicRepos}</strong> ${repoWord}, <strong>${data.totalStars}</strong> ${starWord} e <strong>${data.followers}</strong> ${followerWord}.`;

  const projectsHtml = generatedFiles.projects
    .map((item) => {
      const widthAttr = generatedFiles.projects.length === 1 ? '62%' : '49%';
      return `  <a href="${item.url}">\n    <img src="./assets/${item.file}" alt="${escapeXml(item.name)}" width="${widthAttr}" />\n  </a>`;
    })
    .join('\n');

  if (fs.existsSync(readmePath)) {
    let updated = fs.readFileSync(readmePath, 'utf8');
    updated = updated.replace(
      /<!-- STATS:START -->[\s\S]*?<!-- STATS:END -->/,
      `<!-- STATS:START -->${statsLine}<!-- STATS:END -->`
    );
    updated = updated.replace(
      /<!-- PROJECTS:START -->[\s\S]*?<!-- PROJECTS:END -->/,
      `<!-- PROJECTS:START -->\n${projectsHtml}\n  <!-- PROJECTS:END -->`
    );
    updated = updated.replace(
      /\.\/assets\/header-banner(?:-[a-f0-9]+)?\.svg(?:\?v=\d+)?/g,
      `./assets/${generatedFiles.header}`
    );
    updated = updated.replace(
      /\.\/assets\/about-card(?:-[a-f0-9]+)?\.svg(?:\?v=\d+)?/g,
      `./assets/${generatedFiles.about}`
    );
    updated = updated.replace(
      /\.\/assets\/hero-galaxy(?:-[a-f0-9]+)?\.svg(?:\?v=\d+)?/g,
      `./assets/${generatedFiles.hero}`
    );
    updated = updated.replace(
      /\.\/assets\/languages(?:-[a-f0-9]+)?\.svg(?:\?v=\d+)?/g,
      `./assets/${generatedFiles.languages}`
    );
    fs.writeFileSync(readmePath, updated, 'utf8');
  }
}

async function main() {
  const assetsDir = path.resolve('assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const data = await collectGitHubData();

  // Remove SVGs dinâmicos antigos para evitar acúmulo e garantir cache-bust real por nome de arquivo
  for (const existing of fs.readdirSync(assetsDir)) {
    if (
      /^header-banner(?:-[a-f0-9]+)?\.svg$/.test(existing) ||
      /^about-card(?:-[a-f0-9]+)?\.svg$/.test(existing) ||
      /^hero-galaxy(?:-[a-f0-9]+)?\.svg$/.test(existing) ||
      /^languages(?:-[a-f0-9]+)?\.svg$/.test(existing) ||
      /^project-.*\.svg$/.test(existing) ||
      existing === 'projects.svg'
    ) {
      fs.unlinkSync(path.join(assetsDir, existing));
    }
  }

  const headerSvg = buildHeaderBannerSvg(data);
  const headerFile = `header-banner-${shortHash(headerSvg)}.svg`;
  fs.writeFileSync(path.join(assetsDir, headerFile), headerSvg, 'utf8');

  const aboutSvg = buildAboutCardSvg();
  const aboutFile = `about-card-${shortHash(aboutSvg)}.svg`;
  fs.writeFileSync(path.join(assetsDir, aboutFile), aboutSvg, 'utf8');

  const heroSvg = buildHeroGalaxySvg(data);
  const heroFile = `hero-galaxy-${shortHash(heroSvg)}.svg`;
  fs.writeFileSync(path.join(assetsDir, heroFile), heroSvg, 'utf8');

  const languagesSvg = buildLanguagesSvg(data);
  const languagesFile = `languages-${shortHash(languagesSvg)}.svg`;
  fs.writeFileSync(path.join(assetsDir, languagesFile), languagesSvg, 'utf8');

  const projectCards =
    data.featuredRepos.length > 0
      ? data.featuredRepos.map((repo) => ({
          name: repo.name,
          description: repo.description || 'Repositório publicado no GitHub.',
          language: repo.language || 'Código',
          stars: repo.stargazers_count || 0,
          updated: formatRelativeDate(repo.pushed_at),
          url: repo.html_url,
          isPlaceholder: false,
        }))
      : [
          {
            name: 'em-breve-projeto-01',
            description: 'Primeiro projeto do portfólio em preparação. Atualiza automaticamente ao publicar.',
            language: 'em breve',
            stars: 0,
            updated: 'aguardando deploy',
            url: `${CONFIG.githubUrl}?tab=repositories`,
            isPlaceholder: true,
          },
        ];

  const generatedProjects = projectCards.map((card, i) => {
    const svg = buildSingleProjectCardSvg(card, i);
    const file = `project-${slugify(card.name)}-${shortHash(svg)}.svg`;
    fs.writeFileSync(path.join(assetsDir, file), svg, 'utf8');
    return { name: card.name, url: card.url, file };
  });

  const githubIcon = `<path d="M10 1.67a8.33 8.33 0 0 0-2.63 16.24c.42.08.57-.18.57-.4v-1.42c-2.32.5-2.81-1.12-2.81-1.12-.38-.96-.93-1.22-.93-1.22-.76-.52.06-.51.06-.51.84.06 1.28.86 1.28.86.75 1.28 1.96.91 2.44.7.08-.54.29-.91.53-1.12-1.85-.21-3.8-.93-3.8-4.12 0-.91.33-1.66.86-2.24-.09-.21-.37-1.06.08-2.21 0 0 .7-.22 2.29.86a7.95 7.95 0 0 1 4.17 0c1.59-1.08 2.29-.86 2.29-.86.45 1.15.17 2 .08 2.21.54.58.86 1.33.86 2.24 0 3.2-1.95 3.91-3.81 4.11.3.26.57.77.57 1.55v2.3c0 .22.15.48.58.4A8.33 8.33 0 0 0 10 1.67Z"/>`;
  const linkedinIcon = `<path d="M5.4 7.5H2.8v8.7h2.6V7.5ZM4.1 3.3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm13.1 7.6c0-2.4-1.3-3.6-3.2-3.6-1.5 0-2.2.8-2.6 1.4V7.5H8.8v8.7h2.6v-4.6c0-1.2.2-2.3 1.7-2.3 1.4 0 1.5 1.3 1.5 2.4v4.5h2.6v-5.3Z"/>`;

  fs.writeFileSync(
    path.join(assetsDir, 'btn-github.svg'),
    buildContactPillSvg({
      title: 'GitHub',
      handle: `@${CONFIG.username}`,
      accentStart: '#6e40c9',
      accentEnd: '#20a4b3',
      iconPath: githubIcon,
    }),
    'utf8'
  );

  fs.writeFileSync(
    path.join(assetsDir, 'btn-linkedin.svg'),
    buildContactPillSvg({
      title: 'LinkedIn',
      handle: 'Marcos Portela',
      accentStart: '#0a66c2',
      accentEnd: '#6e40c9',
      iconPath: linkedinIcon,
    }),
    'utf8'
  );

  updateReadme(data, {
    header: headerFile,
    about: aboutFile,
    hero: heroFile,
    languages: languagesFile,
    projects: generatedProjects,
  });
  console.log(
    `Perfil gerado com sucesso para @${CONFIG.username} (${data.publicRepos} repos, ${data.languages.length} linguagens).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
