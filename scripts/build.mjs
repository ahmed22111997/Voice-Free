// Build Voice free's static pages for Netlify (run by `node scripts/build.mjs`).
// Generates, into public/:
//   index.html (Arabic), en/index.html (English)      — text pre-rendered for search engines
//   privacy/, terms/, en/privacy/, en/terms/          — legal pages
//   manifest.webmanifest, en/manifest.webmanifest     — installable app (PWA)
//   sitemap.xml, robots.txt
// The site address comes from Netlify's URL variable, so a custom domain is picked up automatically.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legal, UPDATED } from '../src/legal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const SITE = (process.env.URL || 'https://voice-free.netlify.app').replace(/\/+$/, '');
const CONTACT_EMAIL = (process.env.CONTACT_EMAIL || '').trim();
const YEAR = new Date().getFullYear();

// i18n.js is a browser script that sets window.I18N
const win = {};
new Function('window', fs.readFileSync(path.join(PUB, 'i18n.js'), 'utf8'))(win);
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
  ar: { dir: 'rtl', home: '/', ogLocale: 'ar_AR', og: '/og-image.jpg' },
  en: { dir: 'ltr', home: '/en/', ogLocale: 'en_US', og: '/og-image-en.jpg' },
};
const other = (lang) => (lang === 'ar' ? 'en' : 'ar');
const pageUrl = (lang, page = '') => LANGS[lang].home + (page ? page + '/' : '');

function headTags(lang, { title, desc, keywords, page = '', noindex = false }) {
  const L = I18N[lang], o = other(lang);
  const url = SITE + pageUrl(lang, page);
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}" />`,
    keywords && `<meta name="keywords" content="${esc(keywords)}" />`,
    noindex ? '<meta name="robots" content="noindex" />' : '<meta name="robots" content="index, follow, max-image-preview:large" />',
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="${lang}" href="${url}" />`,
    `<link rel="alternate" hreflang="${o}" href="${SITE + pageUrl(o, page)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE + pageUrl('ar', page)}" />`,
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
    `<meta property="og:locale:alternate" content="${LANGS[o].ogLocale}" />`,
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
  const L = I18N[lang], o = other(lang);
  const info = renderInfo(L);
  let html = template
    .replaceAll('{{LANG}}', lang)
    .replaceAll('{{DIR}}', LANGS[lang].dir)
    .replace('{{HEAD}}', headTags(lang, { title: L.metaTitle, desc: L.metaDesc, keywords: L.metaKeywords }))
    .replaceAll('{{HOME}}', LANGS[lang].home)
    .replaceAll('{{ALT_URL}}', pageUrl(o))
    .replaceAll('{{ALT_LANG}}', o)
    .replaceAll('{{ALT_TITLE}}', I18N[o].langName)
    .replaceAll('{{ALT_LABEL}}', o === 'en' ? 'EN' : 'ع')
    .replaceAll('{{ALT_NAME}}', I18N[o].langName)
    .replaceAll('{{PRIVACY_URL}}', pageUrl(lang, 'privacy'))
    .replaceAll('{{TERMS_URL}}', pageUrl(lang, 'terms'))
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
  write(lang === 'ar' ? 'index.html' : 'en/index.html', html);
}

// ---------- legal pages ----------
function buildLegal(lang, kind) {
  const L = I18N[lang], G = legal[lang], doc = G[kind], o = other(lang);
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
      <div class="top-actions"><a id="langBtn" class="icon-btn" href="${pageUrl(o, kind)}" hreflang="${o}" lang="${o}">${o === 'en' ? 'EN' : 'ع'}</a></div>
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
      <nav class="footer-links"><a href="${pageUrl(lang, 'privacy')}">${esc(L.privacyPolicy)}</a><a href="${pageUrl(lang, 'terms')}">${esc(L.termsOfUse)}</a><a href="${pageUrl(o, kind)}" lang="${o}">${esc(I18N[o].langName)}</a></nav>
      <p class="muted small">© ${YEAR} Voice free</p>
    </div>
  </footer>
</body>
</html>
`;
  write(`${lang === 'ar' ? '' : 'en/'}${kind}/index.html`, html);
}

// ---------- PWA manifest ----------
function buildManifest(lang) {
  const L = I18N[lang];
  const manifest = {
    name: lang === 'ar' ? 'Voice free — تحويل النص إلى كلام' : 'Voice free — Text to Speech',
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
  write(`${lang === 'ar' ? '' : 'en/'}manifest.webmanifest`, JSON.stringify(manifest, null, 2));
}

// ---------- sitemap & robots ----------
function buildSitemap() {
  const pages = ['', 'privacy', 'terms'];
  const urls = pages.flatMap((page) => ['ar', 'en'].map((lang) => `  <url>
    <loc>${SITE + pageUrl(lang, page)}</loc>
    <lastmod>${UPDATED}</lastmod>
    <changefreq>${page ? 'yearly' : 'weekly'}</changefreq>
    <priority>${page ? '0.3' : lang === 'ar' ? '1.0' : '0.9'}</priority>
    <xhtml:link rel="alternate" hreflang="ar" href="${SITE + pageUrl('ar', page)}" />
    <xhtml:link rel="alternate" hreflang="en" href="${SITE + pageUrl('en', page)}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE + pageUrl('ar', page)}" />
  </url>`));
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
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
for (const lang of ['ar', 'en']) {
  buildTool(lang);
  buildLegal(lang, 'privacy');
  buildLegal(lang, 'terms');
  buildManifest(lang);
}
buildSitemap();
console.log('Done.');
