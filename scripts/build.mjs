// Build Voice free's static pages for Netlify (run by `node scripts/build.mjs`).
// Generates, into public/:
//   index.html (English, the main language), <lang>/index.html (ar, fr, es, tr, de, pt, id) — text pre-rendered for search engines
//   privacy/, terms/, ar/privacy/, ar/terms/          — legal pages (English and Arabic only)
//   manifest.webmanifest, <lang>/manifest.webmanifest — installable app (PWA)
//   sitemap.xml, robots.txt
// The site address comes from Netlify's URL variable, so a custom domain is picked up automatically.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legal, UPDATED } from '../src/legal.mjs';
import { developersBody, UPDATED_API } from '../src/developers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const SITE = (process.env.URL || 'https://voice-free.netlify.app').replace(/\/+$/, '');
const CONTACT_EMAIL = (process.env.CONTACT_EMAIL || '').trim();
// Accounts (Supabase): the project URL and the public "anon" key. Both are meant to be public;
// the database's row-level security protects the data. Without them the site works without accounts.
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const YEAR = new Date().getFullYear();
// Search engine ownership checks (Google Search Console / Bing Webmaster Tools "HTML tag" method):
// only the code from content="..." goes in these Netlify variables.
// Accepts the bare code, the whole <meta> tag, or "google-site-verification=CODE".
const metaCode = (v) => { const s = (v || '').trim(); const m = s.match(/content=["']([^"']+)["']/); return (m ? m[1] : s).replace(/^[\w.-]*verification=/i, '').replace(/[^\w-]/g, ''); };
// The site owner's Google code (public by design); a Netlify variable overrides it
const GOOGLE_VERIFY = metaCode(process.env.GOOGLE_SITE_VERIFICATION || 'ONvKJaEHa7WWHmY9_8zMbam1UFYXV-65LOtImjHa_Aw');
const BING_VERIFY = metaCode(process.env.BING_SITE_VERIFICATION);

// i18n.js (Arabic + English) and i18n/<lang>.js are browser scripts that fill window.I18N
const EXTRA = ['fr', 'es', 'tr', 'de', 'pt', 'id'];
const win = {};
new Function('window', fs.readFileSync(path.join(PUB, 'i18n.js'), 'utf8'))(win);
for (const l of EXTRA) new Function('window', fs.readFileSync(path.join(PUB, 'i18n', l + '.js'), 'utf8'))(win);
const I18N = win.I18N;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escAttr = (s) => esc(s).replace(/\n/g, '&#10;');
const stripTags = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const write = (rel, content) => {
  const f = path.join(PUB, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  console.log('  wrote', rel, `(${content.length} bytes)`);
};

const LANGS = {
  en: { dir: 'ltr', home: '/', ogLocale: 'en_US', og: '/og-image-en.jpg' },
  ar: { dir: 'rtl', home: '/ar/', ogLocale: 'ar_AR', og: '/og-image.jpg' },
  fr: { dir: 'ltr', home: '/fr/', ogLocale: 'fr_FR', og: '/og-image-en.jpg' },
  es: { dir: 'ltr', home: '/es/', ogLocale: 'es_ES', og: '/og-image-en.jpg' },
  tr: { dir: 'ltr', home: '/tr/', ogLocale: 'tr_TR', og: '/og-image-en.jpg' },
  de: { dir: 'ltr', home: '/de/', ogLocale: 'de_DE', og: '/og-image-en.jpg' },
  pt: { dir: 'ltr', home: '/pt/', ogLocale: 'pt_BR', og: '/og-image-en.jpg' },
  id: { dir: 'ltr', home: '/id/', ogLocale: 'id_ID', og: '/og-image-en.jpg' },
};
const ALL = Object.keys(LANGS);
const LEGAL_LANGS = ['en', 'ar'];
const MAIN = 'en'; // the main language: served at the site root
const outDir = (lang) => (lang === MAIN ? '' : lang + '/');
const pageUrl = (lang, page = '') => LANGS[lang].home + (page ? page + '/' : '');
// legal pages exist in English and Arabic; other languages link to the English ones
const legalUrl = (lang, page) => pageUrl(LEGAL_LANGS.includes(lang) ? lang : 'en', page);
const short = (l) => (l === 'ar' ? 'ع' : l.toUpperCase());

function langMenu(current, page = '') {
  const langs = page ? LEGAL_LANGS : ALL;
  const links = langs.map((l) => `<a href="${pageUrl(l, page)}" hreflang="${l}" lang="${l}"${l === current ? ' aria-current="page"' : ''}>${esc(I18N[l].langName)} <small>${l}</small></a>`).join('');
  return `<details class="lang-menu" id="langMenu"><summary id="langBtn" class="icon-btn" title="${esc(I18N[current].langName)}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20m6.9 6h-2.9a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8M12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4M4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h2.9c.3 1.3.8 2.5 1.4 3.6A8 8 0 0 1 5.1 16M8 8H5.1a8 8 0 0 1 4.3-3.6C8.8 5.5 8.3 6.7 8 8m4 12c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4m2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4m.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6m1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4z"/></svg><span>${short(current)}</span></summary><div class="lang-list">${links}</div></details>`;
}
const footerLangs = (current) => ALL.map((l) => `<a href="${pageUrl(l)}" hreflang="${l}" lang="${l}"${l === current ? ' aria-current="page"' : ''}>${esc(I18N[l].langName)}</a>`).join('');

function headTags(lang, { title, desc, keywords, page = '', noindex = false, only }) {
  const L = I18N[lang];
  const url = SITE + pageUrl(lang, page);
  const alts = only || (page ? LEGAL_LANGS : ALL);
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}" />`,
    keywords && `<meta name="keywords" content="${esc(keywords)}" />`,
    noindex ? '<meta name="robots" content="noindex" />' : '<meta name="robots" content="index, follow, max-image-preview:large" />',
    `<link rel="canonical" href="${url}" />`,
    ...alts.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE + pageUrl(l, page)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${SITE + pageUrl(MAIN, page)}" />`,
    GOOGLE_VERIFY && `<meta name="google-site-verification" content="${GOOGLE_VERIFY}" />`,
    BING_VERIFY && `<meta name="msvalidate.01" content="${BING_VERIFY}" />`,
    '<meta name="theme-color" content="#7c3aed" />',
    `<link rel="manifest" href="${LANGS[lang].home}manifest.webmanifest" />`,
    '<link rel="icon" href="/logo.svg" type="image/svg+xml" />',
    '<link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192" />',
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />',
    '<meta name="apple-mobile-web-app-title" content="Voice free" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Voice free" />',
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE + LANGS[lang].og}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(L.ogAlt)}" />`,
    `<meta property="og:locale" content="${LANGS[lang].ogLocale}" />`,
    ...alts.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${LANGS[l].ogLocale}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(desc)}" />`,
    `<meta name="twitter:image" content="${SITE + LANGS[lang].og}" />`,
  ];
  return tags.filter(Boolean).map((t) => '  ' + t).join('\n');
}

const themeScript = `  <script>
    (function () {
      var s = {};
      try { s = JSON.parse(localStorage.getItem('voicefree.v1') || '{}'); } catch (e) {}
      var h = new Date().getHours();
      document.documentElement.classList.toggle('dark', s.theme ? s.theme === 'dark' : (h >= 18 || h < 6));
    })();
  </script>`;

// ---------- main tool pages ----------
const template = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');

function renderInfo(L) {
  return {
    steps: L.steps.map(([t, d, body], i) =>
      `<details class="step"><summary><span class="num">${i + 1}</span><div><b>${t}</b><small>${d}</small></div></summary><div class="body">${body}</div></details>`).join(''),
    scenarios: L.scenarios.map(([ic, t, d]) => `<div class="scenario"><div class="ic">${ic}</div><b>${t}</b><p>${d}</p></div>`).join(''),
    faq: L.faqs.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(''),
  };
}

function jsonLd(lang) {
  const L = I18N[lang];
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Voice free',
      url: SITE + pageUrl(lang),
      description: L.metaDesc,
      inLanguage: lang,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      image: SITE + LANGS[lang].og,
      featureList: [L.dialogTitle, L.dictTitle, L.musicTitle, 'MP3 / WAV', 'SRT / VTT', 'PDF / Word'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: lang,
      mainEntity: L.faqs.map(([q, a]) => ({ '@type': 'Question', name: stripTags(q), acceptedAnswer: { '@type': 'Answer', text: stripTags(a) } })),
    },
  ];
  return `  <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function buildTool(lang) {
  const L = I18N[lang];
  const info = renderInfo(L);
  let html = template
    .replaceAll('{{LANG}}', lang)
    .replaceAll('{{DIR}}', LANGS[lang].dir)
    .replace('{{HEAD}}', headTags(lang, { title: L.metaTitle, desc: L.metaDesc, keywords: L.metaKeywords }))
    .replaceAll('{{HOME}}', LANGS[lang].home)
    .replace('{{LANG_MENU}}', langMenu(lang))
    .replace('{{LANG_LINKS}}', footerLangs(lang))
    .replace('{{LANG_SCRIPT}}', EXTRA.includes(lang) ? `\n  <script src="/i18n/${lang}.js"></script>` : '')
    .replaceAll('{{PRIVACY_URL}}', legalUrl(lang, 'privacy'))
    .replaceAll('{{TERMS_URL}}', legalUrl(lang, 'terms'))
    .replaceAll('{{YEAR}}', YEAR)
    .replace('{{JSONLD}}', jsonLd(lang));
  // pre-render translated text and placeholders
  html = html.replace(/(<([a-z0-9]+)\b[^>]*\sdata-i18n="(\w+)"[^>]*>)(<\/\2>)/g, (m, open, tag, key, close) => {
    if (!(key in L)) throw new Error(`Missing i18n key "${key}" (${lang})`);
    return open + esc(L[key]) + close;
  });
  html = html.replace(/\sdata-i18n-ph="(\w+)"/g, (m, key) => `${m} placeholder="${escAttr(L[key])}"`);
  html = html
    .replace('<div class="steps" id="steps"></div>', `<div class="steps" id="steps">${info.steps}</div>`)
    .replace('<div class="scenarios" id="scenarios"></div>', `<div class="scenarios" id="scenarios">${info.scenarios}</div>`)
    .replace('<div class="faq" id="faqList"></div>', `<div class="faq" id="faqList">${info.faq}</div>`);
  const left = html.match(/\{\{\w+\}\}/);
  if (left) throw new Error(`Unfilled placeholder ${left[0]} (${lang})`);
  write(`${outDir(lang)}index.html`, html);
}

// ---------- legal pages ----------
function buildLegal(lang, kind) {
  const L = I18N[lang], G = legal[lang], doc = G[kind];
  const sections = doc.sections.map(([h, body]) => `<section><h2>${esc(h)}</h2>${/^</.test(body) || body.includes('<ul>') ? `<div>${body}</div>` : `<p>${esc(body)}</p>`}</section>`).join('\n      ');
  const contact = CONTACT_EMAIL ? `<p><strong>${esc(G.contact)}:</strong> <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a></p>` : '';
  const html = `<!doctype html>
<html lang="${lang}" dir="${LANGS[lang].dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${headTags(lang, { title: `${doc.title} — Voice free`, desc: doc.intro, page: kind })}
${themeScript}
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <header class="topbar">
    <div class="wrap topbar-in">
      <a class="brand" href="${LANGS[lang].home}"><img src="/logo.svg" alt="" width="32" height="32" /><span>Voice free</span></a>
      <nav class="nav"><a href="${LANGS[lang].home}">${esc(L.home)}</a></nav>
      <div class="top-actions">${langMenu(lang, kind)}</div>
    </div>
  </header>
  <main class="wrap">
    <article class="card legal">
      <h1>${esc(doc.title)}</h1>
      <p class="muted">${esc(doc.intro)}</p>
      ${sections}
      ${contact}
      <p class="muted small">${esc(G.updated)}: ${UPDATED}</p>
      <p><a class="btn primary sm" href="${LANGS[lang].home}">${esc(G.back)}</a></p>
    </article>
  </main>
  <footer class="footer">
    <div class="wrap footer-in">
      <div class="brand"><img src="/logo.svg" alt="" width="24" height="24" /><span>Voice free</span></div>
      <nav class="footer-links"><a href="${pageUrl(lang, 'privacy')}">${esc(L.privacyPolicy)}</a><a href="${pageUrl(lang, 'terms')}">${esc(L.termsOfUse)}</a><a href="/developers/">API</a></nav>
      <nav class="footer-langs">${footerLangs(lang)}</nav>
      <p class="muted small">© ${YEAR} Voice free</p>
    </div>
  </footer>
</body>
</html>
`;
  write(`${outDir(lang)}${kind}/index.html`, html);
}

// ---------- PWA manifest ----------
function buildManifest(lang) {
  const L = I18N[lang];
  const manifest = {
    name: lang === 'ar' ? 'Voice free — تحويل النص إلى كلام' : lang === 'en' ? 'Voice free — Text to Speech' : `Voice free — ${L.appTitle}`,
    short_name: 'Voice free',
    description: L.metaDesc,
    lang, dir: LANGS[lang].dir,
    id: LANGS[lang].home,
    start_url: LANGS[lang].home + '?source=pwa',
    scope: '/',
    display: 'standalone',
    background_color: '#f1f5f9',
    theme_color: '#7c3aed',
    categories: ['productivity', 'utilities', 'education'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  write(`${outDir(lang)}manifest.webmanifest`, JSON.stringify(manifest, null, 2));
}

// ---------- API documentation (English) ----------
function buildDevelopers() {
  const L = I18N.en;
  const html = `<!doctype html>
<html lang="en" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${headTags('en', { title: 'Free Text to Speech API — Voice free', desc: 'Free text to speech API: turn text into natural MP3 speech with 300+ neural voices in 70+ languages, with subtitle timings. Get a free API key.', page: 'developers', only: ['en'] })}
${themeScript}
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <header class="topbar">
    <div class="wrap topbar-in">
      <a class="brand" href="/"><img src="/logo.svg" alt="" width="32" height="32" /><span>Voice free</span></a>
      <nav class="nav"><a href="/">${esc(L.home)}</a></nav>
    </div>
  </header>
  <main class="wrap">
    <article class="card legal docs">${developersBody(SITE)}
      <p class="muted small">${esc(legal.en.updated)}: ${UPDATED_API}</p>
    </article>
  </main>
  <footer class="footer">
    <div class="wrap footer-in">
      <div class="brand"><img src="/logo.svg" alt="" width="24" height="24" /><span>Voice free</span></div>
      <nav class="footer-links"><a href="/privacy/">${esc(L.privacyPolicy)}</a><a href="/terms/">${esc(L.termsOfUse)}</a><a href="/developers/" aria-current="page">API</a></nav>
      <p class="muted small">© ${YEAR} Voice free</p>
    </div>
  </footer>
</body>
</html>
`;
  write('developers/index.html', html);
}

// ---------- sitemap & robots ----------
function buildSitemap() {
  const pages = ['', 'privacy', 'terms'];
  const urls = pages.flatMap((page) => {
    const langs = page ? LEGAL_LANGS : ALL;
    return langs.map((lang) => `  <url>
    <loc>${SITE + pageUrl(lang, page)}</loc>
    <lastmod>${UPDATED}</lastmod>
    <changefreq>${page ? 'yearly' : 'weekly'}</changefreq>
    <priority>${page ? '0.3' : lang === MAIN ? '1.0' : '0.9'}</priority>
${langs.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE + pageUrl(l, page)}" />`).join('\n')}
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE + pageUrl(MAIN, page)}" />
  </url>`);
  });
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
  <url>
    <loc>${SITE}/developers/</loc>
    <lastmod>${UPDATED_API}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
</urlset>
`);
  write('robots.txt', `User-agent: *
Allow: /
Disallow: /api/
Disallow: /stats/

Sitemap: ${SITE}/sitemap.xml
`);
}

console.log(`Building Voice free for ${SITE}`);
for (const lang of ALL) {
  buildTool(lang);
  buildManifest(lang);
  if (LEGAL_LANGS.includes(lang)) { buildLegal(lang, 'privacy'); buildLegal(lang, 'terms'); }
}
buildDevelopers();
buildSitemap();
write('config.js', `// Generated by scripts/build.mjs from Netlify environment variables\nwindow.VF_CONFIG = ${JSON.stringify(
  SUPABASE_URL && SUPABASE_ANON_KEY ? { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_ANON_KEY } : {})};\n`);
console.log(SUPABASE_URL && SUPABASE_ANON_KEY ? `Accounts: on (${SUPABASE_URL})` : 'Accounts: off (set SUPABASE_URL and SUPABASE_ANON_KEY to turn them on)');
console.log(`Search verification: Google ${GOOGLE_VERIFY ? 'on' : 'off'}, Bing ${BING_VERIFY ? 'on' : 'off'}`);
console.log('Done.');
