// Voice free — Netlify Function: POST /api/tts
// Body: { text, voice, rate, pitch, volume }  (text up to MAX_CHARS; the browser splits long texts)
// Returns: { audio: <base64 mp3>, cues: [[start, end, text], ...] }  (seconds)
import WebSocket from 'ws';
import { randomUUID, randomBytes } from 'node:crypto';
import { secMsGec, TRUSTED_CLIENT_TOKEN } from './drm.mjs';

const MAX_CHARS = 3000;
const CHROMIUM_FULL_VERSION = '143.0.3650.75';
const MAJOR = CHROMIUM_FULL_VERSION.split('.')[0];
const WSS_URL = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}`;
const HEADERS = {
  Pragma: 'no-cache',
  'Cache-Control': 'no-cache',
  Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
  'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAJOR}.0.0.0 Safari/537.36 Edg/${MAJOR}.0.0.0`,
  'Accept-Encoding': 'gzip, deflate, br, zstd',
  'Accept-Language': 'en-US,en;q=0.9',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const signed = (n, unit) => `${n >= 0 ? '+' : ''}${n}${unit}`;
const xmlEscape = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
// Characters the service rejects (e.g. vertical tab from OCR'd PDFs)
const cleanChars = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
const jsDate = () => new Date().toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+)/, '$1 $3 $2 $4') + '+0000 (Coordinated Universal Time)';

function parseHeaders(text) {
  const h = {};
  for (const line of text.split('\r\n')) {
    const i = line.indexOf(':');
    if (i > 0) h[line.slice(0, i)] = line.slice(i + 1);
  }
  return h;
}

// The service needs the long voice name for some voices (as Edge and edge-tts send it):
// "ar-EG-ShakirNeural" -> "Microsoft Server Speech Text to Speech Voice (ar-EG, ShakirNeural)"
export function longVoiceName(voice) {
  const m = /^([a-z]{2,})-([A-Z]{2,})-(.+Neural)$/.exec(voice);
  if (!m) return voice;
  let [, lang, region, name] = m;
  const dash = name.indexOf('-');
  if (dash !== -1) { region = `${region}-${name.slice(0, dash)}`; name = name.slice(dash + 1); }
  return `Microsoft Server Speech Text to Speech Voice (${lang}-${region}, ${name})`;
}

export function synthesize({ text, voice, rate, pitch, volume }, timeoutMs = 9000) {
  voice = longVoiceName(voice);
  return new Promise((resolve, reject) => {
    const url = `${WSS_URL}&ConnectionId=${randomUUID().replace(/-/g, '')}&Sec-MS-GEC=${secMsGec()}&Sec-MS-GEC-Version=2-${CHROMIUM_FULL_VERSION}`;
    const ws = new WebSocket(url, {
      agent: globalThis.__voicefreeAgent, // undefined on Netlify; set only by local tests behind a proxy
      headers: { ...HEADERS, Cookie: `muid=${randomBytes(16).toString('hex').toUpperCase()};` },
      perMessageDeflate: true,
    });
    const audio = [];
    const cues = [];
    let done = false;
    let opened = false;
    const paths = [];
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) return reject(err);
      if (!audio.length) return reject(new Error('No audio received — try another voice'));
      resolve({ audio: Buffer.concat(audio), cues });
    };
    const timer = setTimeout(() => finish(new Error('Synthesis timed out')), timeoutMs);

    ws.on('open', () => {
      opened = true;
      ws.send(
        `X-Timestamp:${jsDate()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},' +
        '"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
      );
      const ssml =
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>" +
        `<voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}' volume='${volume}'>` +
        `${xmlEscape(cleanChars(text))}</prosody></voice></speak>`;
      ws.send(
        `X-RequestId:${randomUUID().replace(/-/g, '')}\r\nContent-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${jsDate()}Z\r\nPath:ssml\r\n\r\n${ssml}`
      );
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const headLen = data.readUInt16BE(0);
        const h = parseHeaders(data.subarray(2, 2 + headLen).toString('utf8'));
        const body = data.subarray(2 + headLen);
        if (h.Path === 'audio' && h['Content-Type'] === 'audio/mpeg' && body.length) audio.push(body);
        return;
      }
      const s = data.toString('utf8');
      const sep = s.indexOf('\r\n\r\n');
      const h = parseHeaders(s.slice(0, sep));
      if (h.Path) paths.push(h.Path);
      if (h.Path === 'audio.metadata') {
        try {
          for (const m of JSON.parse(s.slice(sep + 4)).Metadata || []) {
            if (m.Type === 'SentenceBoundary' || m.Type === 'WordBoundary') {
              const start = m.Data.Offset / 1e7;
              cues.push([start, start + m.Data.Duration / 1e7, m.Data.text.Text]);
            }
          }
        } catch {}
      } else if (h.Path === 'turn.end') {
        finish();
      }
    });
    ws.on('unexpected-response', (_req, res) => finish(new Error(`Voice service refused the connection (HTTP ${res.statusCode})`)));
    ws.on('error', (e) => finish(e));
    ws.on('close', (code, reason) => {
      if (audio.length) return finish();
      const why = [`code ${code}`, reason?.length ? `reason "${reason.toString()}"` : '', opened ? 'after open' : 'before open',
        paths.length ? `got ${paths.join(',')}` : 'no messages'].filter(Boolean).join(', ');
      const err = new Error(`Connection closed before audio was received (${why})`);
      err.retryable = code !== 1007; // 1007 = request rejected (e.g. unsupported voice): retrying will not help
      finish(err);
    });
  });
}

export default async (req) => {
  if (req.method !== 'POST') return json({ detail: 'Method not allowed' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ detail: 'Invalid JSON' }, 400); }
  const text = String(body.text || '').trim();
  const voice = String(body.voice || '');
  if (!text) return json({ detail: 'Text is empty' }, 400);
  if (text.length > MAX_CHARS) return json({ detail: `Text too long (max ${MAX_CHARS} per request)` }, 400);
  if (!/^[A-Za-z]{2,3}-[A-Za-z0-9-]+Neural$/.test(voice)) return json({ detail: 'Invalid voice' }, 400);

  const params = {
    text, voice,
    rate: signed(clamp(body.rate, -50, 100), '%'),
    pitch: signed(clamp(body.pitch, -50, 50), 'Hz'),
    volume: signed(clamp(body.volume, -50, 50), '%'),
  };
  // The service sometimes drops a connection before sending audio; retry while time allows
  // (Netlify stops synchronous functions after 10 s). Some voices (e.g. ar-EG-ShakirNeural) also
  // fail on certain texts whenever rate/pitch/volume differ from the default: the same happens with
  // edge-tts. So the second attempt drops those settings and tells the browser it did.
  const neutral = { ...params, rate: '+0%', pitch: '+0Hz', volume: '+0%' };
  const custom = params.rate !== '+0%' || params.pitch !== '+0Hz' || params.volume !== '+0%';
  const started = Date.now();
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const left = 9000 - (Date.now() - started);
    if (left < 2500) break;
    const useNeutral = custom && attempt >= 2;
    try {
      const r = await synthesize(useNeutral ? neutral : params, left);
      return json({ audio: r.audio.toString('base64'), cues: r.cues, prosodyIgnored: useNeutral || undefined });
    } catch (e) {
      lastErr = e;
      console.error(`tts attempt ${attempt}${useNeutral ? ' (default settings)' : ''} failed: ${e.message}`);
      if (!e.retryable && !/ECONNRESET|socket hang up|EAI_AGAIN/.test(e.message)) break;
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
  return json({ detail: `Synthesis failed: ${lastErr?.message || 'timed out'}` }, 502);
};

export const config = { path: '/api/tts' };
