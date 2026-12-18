// Voice free — anonymous usage counts: POST /api/stats { e, l }   GET /api/stats?days=30 (header x-stats-key)
// No cookies, no IDs, no IP stored: each event is one empty blob named by day, event and page language.
// GET adds up the events; whole past days are folded into one summary blob each and their events deleted.
import { getStore } from '@netlify/blobs';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const EVENTS = new Set(['view', 'view_app', 'generate', 'generate_dialog', 'preview', 'music',
  'import_txt', 'import_pdf', 'import_docx', 'install', 'audiobook', 'signup', 'login']);
const LANGS = new Set(['ar', 'en', 'fr', 'es', 'tr', 'de', 'pt', 'id']);
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const day = (d = new Date()) => d.toISOString().slice(0, 10);

const hits = new Map(); // ip -> [windowStart, count], memory only
function overLimit(ip) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const h = hits.get(ip);
  if (!h || now - h[0] > 60000) { hits.set(ip, [now, 1]); return false; }
  return ++h[1] > 60;
}
function sameSite(req) {
  const o = req.headers.get('origin') || req.headers.get('referer');
  try { const h = new URL(o).hostname; return h === new URL(req.url).hostname || h === 'localhost'; } catch { return false; }
}
function keyOk(given) {
  const want = process.env.STATS_KEY || '';
  const a = Buffer.from(String(given || '')), b = Buffer.from(want);
  return want.length >= 8 && a.length === b.length && timingSafeEqual(a, b);
}

async function record(store, e, l) {
  await store.set(`ev/${day()}/${e}~${l}/${Date.now()}-${randomBytes(4).toString('hex')}`, '');
}

async function countDay(store, d) {
  const counts = {};
  const { blobs } = await store.list({ prefix: `ev/${d}/` });
  for (const { key } of blobs) {
    const name = key.split('/')[2];
    counts[name] = (counts[name] || 0) + 1;
  }
  return { counts, keys: blobs.map((b) => b.key) };
}

async function report(store, days) {
  const today = day();
  const out = {};
  for (let i = 0; i < days; i++) {
    const d = day(new Date(Date.now() - i * 86400000));
    if (d === today) { out[d] = (await countDay(store, d)).counts; continue; }
    const saved = await store.get(`sum/${d}`, { type: 'json' });
    const { counts, keys } = await countDay(store, d);
    if (!keys.length) { if (saved) out[d] = saved; continue; }
    // fold this past day into its summary, then remove the single events
    const merged = { ...(saved || {}) };
    for (const [k, v] of Object.entries(counts)) merged[k] = (merged[k] || 0) + v;
    await store.setJSON(`sum/${d}`, merged);
    await Promise.all(keys.map((k) => store.delete(k)));
    out[d] = merged;
  }
  return out;
}

export default async (req, context) => {
  const store = getStore('stats');
  if (req.method === 'POST') {
    if (!sameSite(req)) return json({ ok: false }, 403);
    if (overLimit(context?.ip || 'unknown')) return json({ ok: false }, 429);
    let b = {};
    try { b = JSON.parse(await req.text()); } catch {}
    if (!EVENTS.has(b.e)) return json({ ok: false }, 400);
    await record(store, b.e, LANGS.has(b.l) ? b.l : 'en');
    return json({ ok: true });
  }
  if (req.method === 'GET') {
    if (!process.env.STATS_KEY) return json({ detail: 'STATS_KEY is not set in Netlify environment variables' }, 503);
    if (!keyOk(req.headers.get('x-stats-key'))) return json({ detail: 'Wrong password' }, 401);
    const days = Math.max(1, Math.min(90, parseInt(new URL(req.url).searchParams.get('days')) || 30));
    return json({ days: await report(store, days) });
  }
  return json({ detail: 'Method not allowed' }, 405);
};

export const config = { path: '/api/stats' };
