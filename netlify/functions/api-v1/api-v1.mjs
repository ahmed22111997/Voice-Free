// Voice free public API (v1), for developers with an API key from Account settings.
//   POST /api/v1/tts    text -> MP3 (or JSON with base64 audio and subtitles)
//   GET  /api/v1/usage  characters used today and the daily limit
// GET /api/v1/voices is served from /voices.json (see netlify.toml).
// Keys are checked, and characters counted, by database functions in Supabase (api_use / api_info),
// called with the public anon key: only someone who holds an API key can use it.
import { synthWithRetry, VOICE_RE } from '../tts/tts.mjs';

const MAX_CHARS = 1200;     // per request: up to 8 parts made in parallel, within Netlify's 10 s (Arabic is slowest)
const PART = 150;
const BYTES_PER_SEC = 6000; // audio-24khz-48kbitrate-mono-mp3

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Characters-Used, X-Characters-Limit, X-Characters-Remaining, X-Prosody-Ignored',
};
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS, ...extra } });
const fail = (status, code, message, extra) => json({ error: { code, message } }, status, extra);

// The key from "Authorization: Bearer vf_..." or "X-API-Key: vf_...".
// Tolerates stray quotes or spaces (common when the key is read from a file).
// Returns { key }, { missing: true } or { malformed: true }.
function apiKey(req) {
  const auth = (req.headers.get('authorization') || '').trim();
  const raw = auth ? auth.replace(/^Bearer\s+/i, '') : req.headers.get('x-api-key') || '';
  const k = raw.replace(/["'\s]/g, '');
  if (!k) return { missing: true };
  return /^vf_[0-9a-f]{64}$/.test(k) ? { key: k } : { malformed: true };
}
function keyProblem(k) {
  if (k.missing) return fail(401, 'missing_api_key', 'Send your API key as "Authorization: Bearer vf_...".');
  return fail(401, 'invalid_api_key', 'The API key is malformed: it should be "vf_" followed by 64 characters 0-9 and a-f. Copy it again from Account settings.');
}

// Calls a Supabase database function; returns { data } or { code, hint }
async function rpc(name, args) {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return { code: 'NOT_CONFIGURED' };
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
    });
    const body = await r.json().catch(() => ({}));
    if (r.ok) return { data: body };
    const m = String(body.message || '');
    return { code: (m.match(/API_[A-Z_]+/) || [/function|schema cache/i.test(m) ? 'NOT_CONFIGURED' : 'UNKNOWN'])[0], hint: body.hint };
  } catch (e) {
    console.error('api rpc failed', e.message);
    return { code: 'UNAVAILABLE' };
  }
}
function keyError(code, hint) {
  if (code === 'API_KEY_INVALID') return fail(401, 'invalid_api_key', 'The API key is not valid or was revoked.');
  if (code === 'API_DAILY_LIMIT') return fail(429, 'daily_limit', `Daily character limit reached (${hint} characters). It resets at 00:00 UTC.`, { 'Retry-After': String(secondsToMidnightUtc()) });
  if (code === 'NOT_CONFIGURED') return fail(503, 'not_configured', 'The API is not set up on this server yet.');
  return fail(503, 'unavailable', 'The API is temporarily unavailable. Try again shortly.');
}
const secondsToMidnightUtc = () => { const n = new Date(); return Math.ceil((Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1) - n) / 1000); };
const usageHeaders = (u) => ({
  'X-Characters-Used': String(u.used),
  ...(u.limit != null ? { 'X-Characters-Limit': String(u.limit), 'X-Characters-Remaining': String(u.remaining) } : {}),
});

// Split at sentence ends (then spaces) into parts of at most PART characters
function split(text) {
  const parts = [];
  let rest = text;
  while (rest.length > PART) {
    const win = rest.slice(0, PART);
    let cut = Math.max(...['. ', '! ', '? ', '؟ ', '。', '\n', '، ', ', ', '; '].map((s) => { const i = win.lastIndexOf(s); return i > PART * 0.4 ? i + s.length : -1; }));
    if (cut < 0) cut = win.lastIndexOf(' ') > PART * 0.4 ? win.lastIndexOf(' ') + 1 : PART;
    parts.push(rest.slice(0, cut).trim()); rest = rest.slice(cut);
  }
  if (rest.trim()) parts.push(rest.trim());
  return parts;
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const path = new URL(req.url).pathname.replace(/\/+$/, '');

  if (path === '/api/v1/usage') {
    if (req.method !== 'GET') return fail(405, 'method_not_allowed', 'Use GET.');
    const k = apiKey(req);
    if (!k.key) return keyProblem(k);
    const key = k.key;
    const r = await rpc('api_info', { p_key: key });
    if (!r.data) return keyError(r.code, r.hint);
    return json({ ...r.data, resets_in_seconds: secondsToMidnightUtc() }, 200, usageHeaders(r.data));
  }

  if (path !== '/api/v1/tts') return fail(404, 'not_found', 'Unknown endpoint. See https://voice-free.netlify.app/developers/');
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST.');
  const k = apiKey(req);
  if (!k.key) return keyProblem(k);
  const key = k.key;
  let body;
  try { body = await req.json(); } catch { return fail(400, 'invalid_json', 'The body must be JSON.'); }
  const text = String(body?.text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').trim();
  const voice = String(body?.voice || 'en-US-AriaNeural');
  const format = body?.format === 'json' ? 'json' : 'mp3';
  if (!text) return fail(400, 'empty_text', '"text" is required.');
  if (text.length > MAX_CHARS) return fail(400, 'text_too_long', `"text" can be at most ${MAX_CHARS} characters per request. Split longer texts.`);
  if (!VOICE_RE.test(voice)) return fail(400, 'invalid_voice', '"voice" must be a voice id from /api/v1/voices, e.g. en-US-AriaNeural.');

  // check the key and count the characters before making the audio
  const use = await rpc('api_use', { p_key: key, p_chars: text.length });
  if (!use.data) return keyError(use.code, use.hint);

  const parts = split(text);
  const results = await Promise.all(parts.map((t) => synthWithRetry({ text: t, voice, rate: body.rate, pitch: body.pitch, volume: body.volume }, 9000)));
  const bad = results.find((r) => r.error);
  if (bad) return fail(502, 'synthesis_failed', `The voice service failed: ${bad.error}. Try again, or try another voice.`, usageHeaders(use.data));

  // join the parts; shift each part's subtitles by the length of the audio before it
  let offset = 0;
  const cues = [];
  for (const r of results) {
    for (const [a, b, t] of r.cues) cues.push([+(a + offset).toFixed(3), +(b + offset).toFixed(3), t]);
    offset += r.audio.length / BYTES_PER_SEC;
  }
  const audio = Buffer.concat(results.map((r) => r.audio));
  const prosodyIgnored = results.some((r) => r.prosodyIgnored);
  const extra = { ...usageHeaders(use.data), ...(prosodyIgnored ? { 'X-Prosody-Ignored': 'true' } : {}) };
  if (format === 'json') {
    return json({ audio: audio.toString('base64'), format: 'mp3', duration: +offset.toFixed(3), cues, characters: text.length, prosody_ignored: prosodyIgnored, usage: use.data }, 200, extra);
  }
  return new Response(audio, { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(audio.length), 'Cache-Control': 'no-store', ...CORS, ...extra } });
};

export const config = { path: ['/api/v1/tts', '/api/v1/usage'] };
