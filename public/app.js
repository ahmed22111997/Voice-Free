(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'voicefree.v1';
  const store = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };
  store.dict ||= [];
  store.speakers ||= {};

  const state = {
    ui: I18N[document.documentElement.lang] ? document.documentElement.lang : 'en',
    voices: [], locale: null, gender: 'all',
    voice: null, query: '', results: [],
    previewAudio: null, previewCtrl: null, sampleBtn: null,
    music: null, // { name, buffer: ArrayBuffer, url }
  };
  const T = (k) => (I18N[state.ui][k] ?? I18N.en[k] ?? k);

  // ---------- i18n ----------
  function applyI18n() {
    const lang = state.ui;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = T(el.dataset.i18nPh); });
    renderInfo();
    if (state.voices.length) { renderLocales(); renderVoices(); renderSpeakers(); }
    renderDict(); renderMusic(); renderBook();
    renderResults();
    setPreviewLabel();
  }

  function renderInfo() {
    const L = I18N[state.ui];
    $('steps').innerHTML = L.steps.map(([t, d, body], i) =>
      `<details class="step"><summary><span class="num">${i + 1}</span><div><b>${t}</b><small>${d}</small></div></summary><div class="body">${body}</div></details>`).join('');
    $('scenarios').innerHTML = L.scenarios.map(([ic, t, d]) =>
      `<div class="scenario"><div class="ic">${ic}</div><b>${t}</b><p>${d}</p></div>`).join('');
    $('faqList').innerHTML = L.faqs.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');
    $('toggleAll').textContent = T('expandAll');
  }

  $('toggleAll').onclick = () => {
    const steps = [...document.querySelectorAll('.step')];
    const open = !steps.every((s) => s.open);
    steps.forEach((s) => (s.open = open));
    $('toggleAll').textContent = T(open ? 'collapseAll' : 'expandAll');
  };

  // Language menu: each language has its own page; remember the choice and close the menu on outside clicks
  $('langMenu')?.addEventListener('click', (e) => { const a = e.target.closest('a[hreflang]'); if (a) { store.ui = a.hreflang; save(); } });
  document.addEventListener('click', (e) => { const m = $('langMenu'); if (m?.open && !m.contains(e.target)) m.open = false; });
  // Default voice language for each interface language
  const UI_LOCALE = { ar: 'ar-EG', en: 'en-US', fr: 'fr-FR', es: 'es-ES', tr: 'tr-TR', de: 'de-DE', pt: 'pt-BR', id: 'id-ID' };
  const uiLocale = () => UI_LOCALE[state.ui] || 'en-US';
  // A friendly default voice for each page's language (otherwise the first in the list)
  const DEFAULT_VOICE = { 'en-US': 'en-US-AriaNeural', 'ar-EG': 'ar-EG-SalmaNeural', 'fr-FR': 'fr-FR-YvetteNeural', 'es-ES': 'es-ES-ElviraNeural',
    'tr-TR': 'tr-TR-EmelNeural', 'de-DE': 'de-DE-TanjaNeural', 'pt-BR': 'pt-BR-FranciscaNeural', 'id-ID': 'id-ID-GadisNeural' };
  // Each interface language remembers its own voice, so an English voice never carries over to the Arabic page
  store.byUi ||= {};
  {
    const mine = store.byUi[state.ui];
    const legacy = store.locale && store.locale.split('-')[0] === uiLocale().split('-')[0]; // choice saved before this change
    state.voice = mine ? mine.voice : legacy ? store.voice : null;
    state.locale = mine ? mine.locale : legacy ? store.locale : null;
    state.gender = (mine || (legacy && store)) ? (mine || store).gender || 'all' : 'all';
  }

  // ---------- anonymous usage counts (no cookies, no IDs) ----------
  function track(e) {
    try {
      const body = JSON.stringify({ e, l: state.ui });
      if (!navigator.sendBeacon?.('/api/stats', new Blob([body], { type: 'application/json' })))
        fetch('/api/stats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    } catch {}
  }

  // ---------- theme ----------
  const sun = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10M11 1h2v3h-2zm0 19h2v3h-2zM3.5 4.9l1.4-1.4l2.1 2.1l-1.4 1.4zm13 13l1.4-1.4l2.1 2.1l-1.4 1.4zM1 11h3v2H1zm19 0h3v2h-3zM3.5 19.1l2.1-2.1L7 18.4l-2.1 2.1zm13-13l2.1-2.1l1.4 1.4L17.9 7.5z"/></svg>';
  const moon = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36A5.4 5.4 0 0 1 12 4.1c0-.36.04-.72.1-1.07Q12.05 3 12 3"/></svg>';
  const setThemeIcon = () => { $('themeBtn').innerHTML = document.documentElement.classList.contains('dark') ? sun : moon; };
  $('themeBtn').onclick = () => {
    const dark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', dark);
    store.theme = dark ? 'dark' : 'light'; save(); setThemeIcon();
  };
  setThemeIcon();

  // ---------- helpers ----------
  let toastTimer;
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), msg.length > 60 ? 6000 : 2500);
  }
  function showError(msg) { const a = $('alert'); a.textContent = msg; a.classList.toggle('hidden', !msg); }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function localeName(code) {
    try {
      const n = new Intl.DisplayNames([state.ui], { type: 'language' }).of(code);
      return n && n !== code ? `${n}` : code;
    } catch { return code; }
  }
  function download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
  function downloadText(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    download(url, name); setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const voiceById = (id) => state.voices.find((v) => v.id === id);
  const SPEAKER_COLORS = ['#7c3aed', '#db2777', '#0891b2', '#ea580c', '#16a34a', '#ca8a04', '#4f46e5', '#be123c'];

  // ---------- pronunciation dictionary ----------
  const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function applyDict(text) {
    const entries = [...store.dict].filter(([w]) => w.trim()).sort((a, b) => b[0].length - a[0].length);
    for (const [w, say] of entries) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${reEscape(w.trim())}(?![\\p{L}\\p{N}])`, 'giu');
      text = text.replace(re, say);
    }
    return text;
  }
  function renderDict() {
    $('dictCount').textContent = store.dict.length || '';
    $('dictList').innerHTML = store.dict.length
      ? store.dict.map(([w, s], i) => `<span class="dict-item" dir="auto"><b>${esc(w)}</b> → ${esc(s)}<button data-dict-del="${i}" aria-label="${esc(T('delete'))}">×</button></span>`).join('')
      : `<span class="muted small">${esc(T('dictEmpty'))}</span>`;
  }
  function addDict() {
    const w = $('dictWord').value.trim(), s = $('dictSay').value.trim();
    if (!w || !s) return;
    const i = store.dict.findIndex(([x]) => x.toLowerCase() === w.toLowerCase());
    if (i >= 0) store.dict[i] = [w, s]; else store.dict.push([w, s]);
    save(); renderDict();
    $('dictWord').value = ''; $('dictSay').value = ''; $('dictWord').focus();
  }
  $('dictAddBtn').onclick = addDict;
  [$('dictWord'), $('dictSay')].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addDict(); } }));
  $('dictList').onclick = (e) => {
    const b = e.target.closest('[data-dict-del]');
    if (b) { store.dict.splice(+b.dataset.dictDel, 1); save(); renderDict(); }
  };

  // ---------- dialogue mode ----------
  const SPEAKER_RE = /^\s*([^\s:：\[\]][^:：\n\[\]]{0,23}?)\s*[:：]\s*(.*)$/u;
  const isSpeakerName = (n) => /\p{L}/u.test(n) && !/^https?$/i.test(n) && n.split(/\s+/).length <= 3;
  const dialogOn = () => $('dialogOn').checked;

  function parseDialogue(text) {
    const segs = [];
    let cur = null;
    for (const line of text.split('\n')) {
      const m = SPEAKER_RE.exec(line);
      const speaker = m && isSpeakerName(m[1]) ? m[1].trim() : null;
      const body = speaker ? m[2] : line;
      if (speaker && (!cur || cur.speaker !== speaker)) { cur = { speaker, text: body }; segs.push(cur); }
      else if (!cur) { cur = { speaker: null, text: body }; segs.push(cur); }
      else cur.text += '\n' + body;
    }
    return segs.filter((s) => s.text.trim());
  }
  const speakersIn = (text) => [...new Set(parseDialogue(text).map((s) => s.speaker).filter(Boolean))];

  function autoVoiceFor(name, index, taken) {
    const main = voiceById(state.voice);
    if (index === 0 && main) return main.id;
    const lang = (main?.locale || 'en-US').split('-')[0];
    const pool = state.voices.filter((v) => v.locale.split('-')[0] === lang)
      .sort((a, b) => (b.locale === main?.locale) - (a.locale === main?.locale));
    const prevGender = index > 0 ? voiceById(taken[index - 1])?.gender : main?.gender;
    const want = prevGender === 'Male' ? 'Female' : 'Male';
    return (pool.find((v) => v.gender === want && !taken.includes(v.id)) ||
            pool.find((v) => !taken.includes(v.id)) || main || state.voices[0]).id;
  }
  function speakerVoices(names) {
    const out = {}, taken = [];
    names.forEach((n, i) => {
      let id = store.speakers[n];
      if (!id || !voiceById(id)) { id = autoVoiceFor(n, i, taken); store.speakers[n] = id; }
      out[n] = id; taken.push(id);
    });
    save();
    return out;
  }

  let voiceOptionsCache = '';
  function voiceOptions() {
    if (voiceOptionsCache) return voiceOptionsCache;
    const byLocale = {};
    state.voices.forEach((v) => (byLocale[v.locale] ||= []).push(v));
    voiceOptionsCache = Object.keys(byLocale).sort((a, b) => localeName(a).localeCompare(localeName(b), state.ui)).map((loc) =>
      `<optgroup label="${esc(localeName(loc))} (${loc})">${byLocale[loc].map((v) =>
        `<option value="${v.id}">${esc(v.name)} — ${v.gender === 'Female' ? T('female') : T('male')}</option>`).join('')}</optgroup>`).join('');
    return voiceOptionsCache;
  }

  function renderSpeakers() {
    voiceOptionsCache = '';
    const box = $('speakers');
    if (!dialogOn() || !state.voices.length) { box.innerHTML = ''; return; }
    const segs = parseDialogue(ta.value);
    const names = [...new Set(segs.map((s) => s.speaker).filter(Boolean))];
    if (!names.length) { box.innerHTML = `<div class="muted small">${esc(T('noSpeakers'))}</div>`; return; }
    const map = speakerVoices(names);
    const rows = names.map((n, i) => `<div class="speaker">
        <b dir="auto"><span class="dot" style="background:${SPEAKER_COLORS[i % SPEAKER_COLORS.length]}"></span>${esc(n)}</b>
        <select data-speaker="${esc(n)}">${voiceOptions()}</select>
        <button class="play-mini" data-speaker-play="${esc(n)}" title="${esc(T('previewAudio'))}"><svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M8 5v14l11-7z"/></svg></button>
      </div>`);
    if (segs.some((s) => !s.speaker)) {
      const main = voiceById(state.voice);
      rows.unshift(`<div class="speaker"><b>${esc(T('narrator'))}</b><span class="muted small">${esc(main ? main.name + ' (' + main.locale + ')' : '')}</span><span></span></div>`);
    }
    box.innerHTML = rows.join('');
    box.querySelectorAll('select[data-speaker]').forEach((sel) => { sel.value = map[sel.dataset.speaker]; });
  }
  $('speakers').onchange = (e) => {
    const sel = e.target.closest('select[data-speaker]');
    if (sel) { store.speakers[sel.dataset.speaker] = sel.value; save(); }
  };
  $('speakers').onclick = (e) => {
    const b = e.target.closest('[data-speaker-play]');
    if (!b) return;
    const name = b.dataset.speakerPlay;
    const seg = parseDialogue(ta.value).find((s) => s.speaker === name);
    runPreview((seg?.text || name).replace(BREAK_RE, ' ').slice(0, 200), store.speakers[name], b);
  };
  $('dialogOn').checked = !!store.dialog;
  $('dialogOn').onchange = () => {
    store.dialog = dialogOn(); save();
    if (store.dialog) $('dialogTool').open = true;
    renderSpeakers();
  };
  $('dialogExample').onclick = () => {
    ta.value = T('dialogExampleText'); updCounts();
    // The example's first speaker is male and the second female: match voices to that
    const [male, female] = [...new Set(parseDialogue(ta.value).map((s) => s.speaker))];
    const lang = (voiceById(state.voice)?.locale || uiLocale()).split('-')[0];
    const pick = (g) => state.voices.find((v) => v.locale.startsWith(lang + '-') && v.gender === g && v.locale === voiceById(state.voice)?.locale)
      || state.voices.find((v) => v.locale.startsWith(lang + '-') && v.gender === g);
    if (male && pick('Male')) store.speakers[male] = pick('Male').id;
    if (female && pick('Female')) store.speakers[female] = pick('Female').id;
    save();
    $('dialogOn').checked = true; $('dialogOn').onchange();
  };

  // ---------- synthesis (browser splits text; /api/tts handles one chunk) ----------
  const CHUNK = 500, PARALLEL = 3, BYTES_PER_SEC = 48000 / 8, TURN_GAP_MS = 350;
  const BREAK_RE = /\[break:(\d+(?:\.\d+)?)(ms|s)\]/gi;
  // One silent MPEG-2 Layer III frame (24 kHz, 48 kbps, mono) = 24 ms
  const SILENT_FRAME = (() => { const f = new Uint8Array(144); f.set([0xff, 0xf3, 0x64, 0xc4]); return f; })();
  const cleanText = (t) => t.replace(/[*#_~`|<>]+/g, ' ').replace(/(^|\s)-{2,}(?=\s|$)/g, ' ');

  function splitLong(line) {
    const out = [];
    let rest = line.trim();
    while (rest.length > CHUNK) {
      const win = rest.slice(0, CHUNK);
      let cut = -1;
      for (const re of [/[.!?؟。！？…]["'»”)]?\s/g, /[,،;؛:]\s/g, /\s/g]) {
        let m, last = -1;
        while ((m = re.exec(win))) last = m.index + m[0].length;
        if (last > CHUNK * 0.4) { cut = last; break; }
      }
      if (cut < 0) cut = CHUNK;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
    return out;
  }
  function toChunks(text) {
    const chunks = [];
    let cur = '';
    for (const raw of text.split('\n')) {
      const line = cleanText(raw).replace(/\s+/g, ' ').trim();
      if (!line) continue;
      for (const piece of splitLong(line)) {
        if (cur && cur.length + piece.length + 1 > CHUNK) { chunks.push(cur); cur = ''; }
        cur = cur ? cur + '\n' + piece : piece;
      }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  async function callApi(text, voice, signal) {
    const body = JSON.stringify({ text, voice, rate: +$('rate').value, pitch: +$('pitch').value, volume: +$('volume').value });
    let lastErr, waits = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal });
        const j = await res.json().catch(() => ({}));
        if (res.status === 429) {
          // audiobook mode waits for the limit to reset instead of failing
          if (state.waitOn429 && waits < 10) { waits++; state.onLimitWait?.(); await sleep(60000, signal); attempt--; continue; }
          const e = new Error(T('rateLimited')); e.fatal = true; throw e;
        }
        if (res.status === 403) { const e = new Error(T('forbidden')); e.fatal = true; throw e; }
        if (!res.ok) throw new Error(j.detail || `HTTP ${res.status}`);
        const bin = atob(j.audio); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (j.prosodyIgnored) state.prosodyIgnored = true;
        return { bytes, cues: j.cues || [] };
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        if (e.fatal) throw e;
        if (!navigator.onLine) throw new Error(T('offline'));
        lastErr = e;
        if (/Invalid voice|too long|empty/.test(e.message)) break;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    throw new Error(T('failed') + ': ' + lastErr.message);
  }

  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });

  function ts(sec, sep) {
    let ms = Math.round(sec * 1000);
    const h = Math.floor(ms / 3600000); ms %= 3600000;
    const m = Math.floor(ms / 60000); ms %= 60000;
    const s = Math.floor(ms / 1000); ms %= 1000;
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms, 3)}`;
  }
  const cueText = ([, , s, who]) => (who ? `${who}: ${s}` : s);
  const makeSrt = (cues) => cues.map((c, i) => `${i + 1}\n${ts(c[0], ',')} --> ${ts(c[1], ',')}\n${cueText(c)}\n`).join('\n');
  const makeVtt = (cues) => 'WEBVTT\n\n' + cues.map((c) => `${ts(c[0], '.')} --> ${ts(c[1], '.')}\n${c[3] ? `<v ${c[3]}>` : ''}${c[2]}\n`).join('\n');

  // Segments to speak: [{ voice, label, text }]
  function buildSegments(text, voiceOverride) {
    if (voiceOverride || !dialogOn()) return [{ voice: voiceOverride || state.voice, label: null, text }];
    const segs = parseDialogue(text);
    const map = speakerVoices([...new Set(segs.map((s) => s.speaker).filter(Boolean))]);
    return segs.map((s) => ({ voice: s.speaker ? map[s.speaker] : state.voice, label: s.speaker, text: s.text }));
  }

  async function synth(text, opts = {}) {
    // plan: [{ chunk: i } | { pause: ms }]; chunks: [{ text, voice, label }]
    const plan = [], chunks = [];
    const segments = buildSegments(opts.preview ? text.replace(BREAK_RE, ' ') : text, opts.voice);
    segments.forEach((seg, si) => {
      if (si > 0 && !opts.preview) plan.push({ pause: TURN_GAP_MS });
      const body = applyDict(seg.text);
      const pushText = (t) => toChunks(t).forEach((c) => { plan.push({ chunk: chunks.length }); chunks.push({ text: c, voice: seg.voice, label: seg.label }); });
      let last = 0;
      for (const m of body.matchAll(BREAK_RE)) {
        pushText(body.slice(last, m.index));
        const n = parseFloat(m[1]);
        plan.push({ pause: Math.min(60000, m[2].toLowerCase() === 'ms' ? n : n * 1000) });
        last = m.index + m[0].length;
      }
      pushText(body.slice(last));
    });
    if (opts.preview) { plan.length = 0; chunks.length = Math.min(chunks.length, 1); if (chunks.length) plan.push({ chunk: 0 }); }
    if (!chunks.length) throw new Error(T('textRequired'));

    state.prosodyIgnored = false;
    const results = new Array(chunks.length);
    let next = 0, done = 0;
    opts.onProgress?.(0, chunks.length);
    const worker = async () => {
      while (next < chunks.length) {
        const i = next++;
        results[i] = await callApi(chunks[i].text, chunks[i].voice, opts.signal);
        opts.onProgress?.(++done, chunks.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, chunks.length) }, worker));

    const parts = [], cues = [];
    let t = 0;
    for (const step of plan) {
      if (step.pause != null) {
        const frames = Math.round(step.pause / 24);
        for (let i = 0; i < frames; i++) parts.push(SILENT_FRAME);
        t += frames * 0.024;
      } else {
        const r = results[step.chunk], label = chunks[step.chunk].label;
        r.cues.forEach(([a, b, s]) => cues.push([+(a + t).toFixed(3), +(b + t).toFixed(3), s, label || undefined]));
        parts.push(r.bytes);
        t += r.bytes.length / BYTES_PER_SEC;
      }
    }
    if (state.prosodyIgnored) toast(T('prosodyIgnored'));
    return { blob: new Blob(parts, { type: 'audio/mpeg' }), duration: t, cues };
  }

  // ---------- audio encoding & background music ----------
  function encodeWav(buf) {
    const ch = buf.numberOfChannels, rate = buf.sampleRate, n = buf.length;
    const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVEfmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, n * ch * 2, true);
    const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
    return new Blob([out], { type: 'audio/wav' });
  }

  let lamePromise;
  const loadLame = () => (lamePromise ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = '/vendor/lame.min.js';
    s.onload = () => res(window.lamejs); s.onerror = rej; document.head.appendChild(s);
  }));
  async function encodeMp3(buf) {
    const lamejs = await loadLame();
    const ch = Math.min(2, buf.numberOfChannels);
    const enc = new lamejs.Mp3Encoder(ch, buf.sampleRate, ch === 2 ? 128 : 96);
    const toInt16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff; return o; };
    const L = toInt16(buf.getChannelData(0)), R = ch === 2 ? toInt16(buf.getChannelData(1)) : null;
    const out = [];
    for (let i = 0; i < L.length; i += 1152) {
      const m = ch === 2 ? enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)) : enc.encodeBuffer(L.subarray(i, i + 1152));
      if (m.length) out.push(new Uint8Array(m));
      if (i % (1152 * 200) === 0) await new Promise((r) => setTimeout(r)); // keep the page responsive
    }
    const end = enc.flush(); if (end.length) out.push(new Uint8Array(end));
    return new Blob(out, { type: 'audio/mpeg' });
  }

  async function decode(arrayBuffer) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { return await ctx.decodeAudioData(arrayBuffer.slice(0)); } finally { ctx.close(); }
  }

  async function mixMusic(voiceBlob, voiceDur) {
    const [voice, music] = await Promise.all([decode(await voiceBlob.arrayBuffer()), decode(state.music.buffer)]);
    const fade = $('musicFade').checked;
    const rate = 44100, tail = fade ? 2.5 : 0.5;
    const total = voice.duration + tail;
    const ctx = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
    const v = ctx.createBufferSource(); v.buffer = voice; v.connect(ctx.destination); v.start(0);
    const m = ctx.createBufferSource(); m.buffer = music; m.loop = true;
    const g = ctx.createGain(); const vol = +$('musicVol').value / 100;
    g.gain.setValueAtTime(vol, 0);
    if (fade) { g.gain.setValueAtTime(vol, Math.max(0, total - 3)); g.gain.linearRampToValueAtTime(0, total); }
    m.connect(g); g.connect(ctx.destination); m.start(0);
    return ctx.startRendering();
  }

  function renderMusic() {
    const has = !!state.music;
    $('musicName').textContent = has ? '🎵 ' + state.music.name : '';
    $('musicRemove').classList.toggle('hidden', !has);
    $('musicPreview').classList.toggle('hidden', !has);
    $('musicState').textContent = has ? T('musicOn') : '';
  }
  $('musicInput').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const buffer = await f.arrayBuffer();
      await decode(buffer); // validate
      if (state.music) URL.revokeObjectURL(state.music.url);
      state.music = { name: f.name, buffer, url: URL.createObjectURL(f) };
      $('musicPreview').src = state.music.url;
      $('musicPreview').volume = +$('musicVol').value / 100;
    } catch { toast(T('musicError')); }
    renderMusic();
  };
  $('musicRemove').onclick = () => {
    if (state.music) URL.revokeObjectURL(state.music.url);
    state.music = null; $('musicPreview').removeAttribute('src'); renderMusic();
  };
  if (store.musicVol) $('musicVol').value = store.musicVol;
  if (store.musicFade != null) $('musicFade').checked = store.musicFade;
  const updMusicVol = () => {
    $('musicVolVal').textContent = $('musicVol').value + '%';
    $('musicPreview').volume = +$('musicVol').value / 100;
    store.musicVol = +$('musicVol').value; save();
  };
  $('musicVol').oninput = updMusicVol; updMusicVol();
  $('musicFade').onchange = () => { store.musicFade = $('musicFade').checked; save(); };

  // ---------- history (IndexedDB) ----------
  const MAX_HISTORY = 30;
  const db = (() => {
    let p;
    const open = () => (p ||= new Promise((res, rej) => {
      const r = indexedDB.open('voicefree', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('results', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
      const d = await open();
      return new Promise((res, rej) => {
        const t = d.transaction('results', mode); const st = t.objectStore('results');
        const out = fn(st);
        t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      });
    };
    return {
      all: () => tx('readonly', (s) => s.getAll()),
      put: (item) => tx('readwrite', (s) => s.put(item)),
      del: (id) => tx('readwrite', (s) => s.delete(id)),
      clear: () => tx('readwrite', (s) => s.clear()),
    };
  })();
  const persistable = ({ url, ...rest }) => rest;

  async function loadHistory() {
    try {
      const items = (await db.all()) || [];
      items.sort((a, b) => b.id - a.id);
      state.results = items.map((it) => ({ ...it, url: URL.createObjectURL(it.blob) }));
      renderResults();
    } catch {}
  }

  // ---------- voices ----------
  async function loadVoices() {
    try {
      const res = await fetch('/voices.json');
      if (!res.ok) throw new Error();
      state.voices = await res.json();
    } catch {
      $('voiceList').innerHTML = `<div class="muted pad">${esc(T('loadError'))}</div>`;
      return;
    }
    const locales = new Set(state.voices.map((v) => v.locale));
    if (!state.locale || !locales.has(state.locale)) state.locale = uiLocale();
    renderLocales(); renderVoices(); renderSpeakers();
  }

  function renderLocales() {
    const locales = [...new Set(state.voices.map((v) => v.locale))]
      .map((c) => ({ c, n: localeName(c) }))
      .sort((a, b) => a.n.localeCompare(b.n, state.ui));
    const count = (c) => state.voices.filter((v) => v.locale === c).length;
    $('localeSel').innerHTML = locales.map(({ c, n }) =>
      `<option value="${c}" ${c === state.locale ? 'selected' : ''}>${esc(n)} — ${c} (${count(c)})</option>`).join('');
  }

  function filteredVoices() {
    const q = state.query.trim().toLowerCase();
    return state.voices.filter((v) =>
      (q ? (v.name + ' ' + v.id).toLowerCase().includes(q) : v.locale === state.locale) &&
      (state.gender === 'all' || v.gender === state.gender));
  }

  function renderVoices() {
    document.querySelectorAll('#genderSeg button').forEach((b) => b.classList.toggle('on', b.dataset.g === state.gender));
    const list = filteredVoices();
    if (!list.some((v) => v.id === state.voice) && list.length && !state.query) {
      if (!state.voices.some((v) => v.id === state.voice && v.locale === state.locale)) state.voice = (list.find((v) => v.id === DEFAULT_VOICE[state.locale]) || list[0]).id;
    }
    $('voiceList').innerHTML = list.length ? list.map((v) => `
      <div class="voice ${v.id === state.voice ? 'on' : ''}" data-id="${v.id}" role="button" tabindex="0">
        <span class="avatar ${v.gender}">${esc(v.name[0])}</span>
        <span class="meta"><b>${esc(v.name)}</b><small>${v.locale} · ${v.gender === 'Female' ? T('female') : T('male')}${v.tags.length ? ' · ' + esc(v.tags.join(', ')) : ''}</small></span>
        <button class="play-mini" data-play="${v.id}" title="${esc(T('previewAudio'))}">
          <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
        </button>
      </div>`).join('') : `<div class="muted pad">—</div>`;
    const sel = voiceById(state.voice);
    $('selVoiceLabel').textContent = sel ? `${T('selected')} ${sel.name} (${sel.locale})` : '';
    store.byUi[state.ui] = { voice: state.voice, locale: state.locale, gender: state.gender }; save();
  }

  $('localeSel').onchange = (e) => { state.locale = e.target.value; state.query = ''; $('voiceSearch').value = ''; renderVoices(); };
  $('voiceSearch').oninput = (e) => { state.query = e.target.value; renderVoices(); };
  $('genderSeg').onclick = (e) => { const g = e.target.closest('button')?.dataset.g; if (g) { state.gender = g; renderVoices(); } };
  $('voiceList').onclick = (e) => {
    const play = e.target.closest('[data-play]');
    if (play) { e.stopPropagation(); playSample(play.dataset.play, play); return; }
    const row = e.target.closest('.voice');
    if (row) {
      state.voice = row.dataset.id;
      const v = voiceById(state.voice);
      if (v && v.locale !== state.locale) { state.locale = v.locale; renderLocales(); }
      renderVoices(); renderSpeakers();
    }
  };
  $('voiceList').onkeydown = (e) => { if (e.key === 'Enter') e.target.closest('.voice')?.click(); };

  // ---------- sliders ----------
  const sliders = { rate: '%', pitch: 'Hz', volume: '%' };
  for (const [id, unit] of Object.entries(sliders)) {
    const el = $(id);
    if (store[id] != null) el.value = store[id];
    const upd = () => { $(id + 'Val').textContent = (el.value > 0 ? '+' : '') + el.value + unit; store[id] = +el.value; save(); };
    el.oninput = upd; upd();
  }
  $('resetBtn').onclick = () => { for (const id in sliders) { $(id).value = 0; $(id).oninput(); } };
  if (store.format) $('formatSel').value = store.format;
  $('formatSel').onchange = (e) => { store.format = e.target.value; save(); };
  if (store.autoplay != null) $('autoplay').checked = store.autoplay;
  $('autoplay').onchange = (e) => { store.autoplay = e.target.checked; save(); };

  // ---------- text ----------
  const ta = $('text');
  ta.value = store.text || '';
  let speakerTimer;
  function updCounts() {
    $('charCount').textContent = ta.value.length.toLocaleString();
    $('lineCount').textContent = ta.value ? ta.value.split('\n').filter((l) => l.trim()).length : 0;
    store.text = ta.value.slice(0, 20000); save();
    clearTimeout(speakerTimer); speakerTimer = setTimeout(renderSpeakers, 300);
  }
  ta.oninput = updCounts; updCounts();

  function insertBreak() {
    const s = ta.selectionStart, e = ta.selectionEnd, ins = '[break:500ms]';
    ta.setRangeText(ins, s, e, 'end'); ta.focus(); updCounts();
  }
  $('breakBtn').onclick = insertBreak;
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); insertBreak(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); }
  });
  $('clearText').onclick = () => { ta.value = ''; updCounts(); ta.focus(); };

  // ---------- import: TXT, PDF, DOCX ----------
  async function readPdf(buffer) {
    const pdfjs = await import('/vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      let page = '';
      for (const it of content.items) page += it.str + (it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : ''));
      pages.push(page.replace(/[ \t]+\n/g, '\n').trim());
    }
    return pages.filter(Boolean).join('\n\n');
  }

  // Minimal .docx reader: find word/document.xml in the zip and inflate it with the browser's DecompressionStream
  async function readDocx(buffer) {
    const bytes = new Uint8Array(buffer), dv = new DataView(buffer);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true), xml = null;
    for (let k = 0; k < count && dv.getUint32(p, true) === 0x02014b50; k++) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
      const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nLen));
      if (name === 'word/document.xml') {
        const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
        const data = bytes.subarray(start, start + size);
        xml = method === 0 ? new TextDecoder().decode(data)
          : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
        break;
      }
      p += 46 + nLen + xLen + cLen;
    }
    if (!xml) throw new Error('docx');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const paras = [...doc.getElementsByTagNameNS(W, 'p')].map((pEl) => {
      let s = '';
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.namespaceURI === W && c.localName === 't') s += c.textContent;
          else if (c.namespaceURI === W && c.localName === 'tab') s += ' ';
          else if (c.namespaceURI === W && (c.localName === 'br' || c.localName === 'cr')) s += '\n';
          else if (c.nodeType === 1) walk(c);
        }
      };
      walk(pEl);
      return s;
    });
    return paras.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  $('fileInput').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const ext = f.name.split('.').pop().toLowerCase();
    const busy = $('importing'); busy.textContent = T('importing'); busy.classList.remove('hidden');
    try {
      let txt;
      if (ext === 'txt' || f.type === 'text/plain') txt = await f.text();
      else if (ext === 'pdf') { txt = await readPdf(await f.arrayBuffer()); if (!txt.trim()) { toast(T('pdfNoText')); return; } }
      else if (ext === 'docx') txt = await readDocx(await f.arrayBuffer());
      else { toast(T('unsupportedFile')); return; }
      if (txt.length > 1000000) { toast(T('fileTooBig')); return; }
      ta.value = txt; updCounts(); toast(T('imported')); track('import_' + (ext === 'docx' ? 'docx' : ext === 'pdf' ? 'pdf' : 'txt'));
    } catch (err) {
      console.error(err); toast(T('fileReadError'));
    } finally { busy.classList.add('hidden'); }
  };

  // ---------- preview ----------
  function stopPreview() {
    state.previewCtrl?.abort(); state.previewCtrl = null;
    if (state.previewAudio) { state.previewAudio.pause(); URL.revokeObjectURL(state.previewAudio.src); state.previewAudio = null; }
    state.sampleBtn?.classList.remove('busy'); state.sampleBtn = null;
    setPreviewLabel();
  }
  function setPreviewLabel() {
    const active = !!(state.previewAudio || state.previewCtrl) && !state.sampleBtn;
    $('previewBtn').querySelector('span').textContent = T(active ? 'stopPreview' : 'previewAudio');
  }
  async function runPreview(text, voice, btn) {
    stopPreview();
    state.sampleBtn = btn || null; btn?.classList.add('busy');
    const ctrl = new AbortController(); state.previewCtrl = ctrl; setPreviewLabel();
    try {
      const r = await synth(text, { preview: true, voice, signal: ctrl.signal });
      if (state.previewCtrl !== ctrl) return;
      state.previewCtrl = null;
      const audio = new Audio(URL.createObjectURL(r.blob));
      state.previewAudio = audio; setPreviewLabel();
      audio.onended = stopPreview;
      await audio.play();
    } catch (err) {
      if (err.name !== 'AbortError') { showError(err.message); stopPreview(); }
    } finally { btn?.classList.remove('busy'); }
  }
  $('previewBtn').onclick = () => {
    if ((state.previewAudio || state.previewCtrl) && !state.sampleBtn) { stopPreview(); return; }
    showError('');
    if (!state.voice) return showError(T('chooseVoice'));
    const text = ta.value.trim();
    if (!text) return showError(T('textRequired'));
    runPreview(text.slice(0, 3000), undefined);
    track('preview');
  };
  function playSample(voiceId, btn) {
    if (state.sampleBtn === btn) { stopPreview(); return; }
    const v = voiceById(voiceId);
    let own = ta.value.trim().split('\n')[0];
    if (dialogOn()) { const m = SPEAKER_RE.exec(own); if (m && isSpeakerName(m[1])) own = m[2]; }
    own = own.replace(BREAK_RE, ' ').slice(0, 160).trim();
    const lang = v.locale.slice(0, 2);
    const text = own || (I18N[lang]?.sample || `${v.name}. Voice free.`);
    runPreview(text, voiceId, btn);
  }

  // ---------- generate ----------
  let generating = false;
  async function generate() {
    if (generating) return;
    showError('');
    if (!state.voice) return showError(T('chooseVoice'));
    const text = ta.value.trim();
    if (!text) return showError(T('textRequired'));
    generating = true;
    track(dialogOn() ? 'generate_dialog' : 'generate');
    if (state.music) track('music');
    const btn = $('generateBtn'); btn.disabled = true;
    btn.querySelector('span').textContent = T('generating');
    $('progress').classList.remove('hidden');
    const t0 = Date.now();
    let prog = '', label = T('generating');
    const tick = setInterval(() => { $('progressText').textContent = `${label}${prog} · ${((Date.now() - t0) / 1000).toFixed(0)}s`; }, 250);
    try {
      const dialog = dialogOn();
      const r = await synth(text, { onProgress: (d, n) => { prog = n > 1 ? ` ${d}/${n}` : ''; } });
      let blob = r.blob, duration = r.duration;
      const wantWav = $('formatSel').value === 'wav';
      const withMusic = !!state.music;
      if (withMusic) {
        label = T('mixing'); prog = '';
        const mixed = await mixMusic(r.blob, r.duration);
        duration = mixed.duration;
        blob = wantWav ? encodeWav(mixed) : await encodeMp3(mixed);
      } else if (wantWav) {
        blob = encodeWav(await decode(await r.blob.arrayBuffer()));
      }
      const names = dialog ? [...new Set(r.cues.map((c) => c[3]).filter(Boolean))] : [];
      const v = voiceById(state.voice);
      const item = {
        id: Date.now(), text, voice: names.length ? names.join('، ') : (v ? v.name : state.voice),
        locale: names.length ? '' : (v?.locale || ''), ext: blob.type === 'audio/wav' ? 'wav' : 'mp3',
        size: blob.size, duration, time: Date.now(), blob, cues: r.cues, dialog: names.length > 0, music: withMusic,
        speakers: names,
      };
      item.url = URL.createObjectURL(blob);
      state.results.unshift(item);
      // keep the newest MAX_HISTORY
      while (state.results.length > MAX_HISTORY) {
        const old = state.results.pop(); URL.revokeObjectURL(old.url); db.del(old.id).catch(() => {});
      }
      renderResults();
      db.put(persistable(item)).catch(() => toast(T('storageFull')));
      // audio made again for a project saved without audio stays on this device (the project is already saved)
      if (noCloudOnce) noCloudOnce = false;
      else window.VFAccount?.save?.(item, { settings: currentSettings(), voiceId: state.voice });
      if ($('autoplay').checked) document.querySelector(`#res-${item.id} audio`)?.play().catch(() => {});
    } catch (err) {
      showError(err.message);
    } finally {
      clearInterval(tick); generating = false; btn.disabled = false;
      btn.querySelector('span').textContent = T('generate');
      $('progress').classList.add('hidden');
    }
  }
  $('generateBtn').onclick = generate;
  let noCloudOnce = false;
  const regenerate = () => { noCloudOnce = true; generate(); };

  // ---------- results + live transcript ----------
  function transcriptHtml(r) {
    if (!r.cues?.length) return `<p class="result-text" dir="auto">${esc(r.text)}</p>`;
    const colors = {}; (r.speakers || []).forEach((n, i) => (colors[n] = SPEAKER_COLORS[i % SPEAKER_COLORS.length]));
    let prev;
    return `<div class="transcript" dir="auto">${r.cues.map((c, i) => {
      const who = c[3] && c[3] !== prev ? `${i ? '<br>' : ''}<span class="who" style="color:${colors[c[3]] || ''}">${esc(c[3])}:</span> ` : '';
      prev = c[3];
      return `${who}<span class="cue" data-i="${i}" data-start="${c[0]}">${esc(c[2])}</span> `;
    }).join('')}</div>`;
  }
  function renderResults() {
    const box = $('results');
    if (!state.results.length) { box.innerHTML = `<div class="empty muted">${esc(T('noResult'))}</div>`; return; }
    const acc = window.VFAccount;
    const hint = acc?.enabled && !acc.user ? `<div class="login-hint"><span>☁️ ${esc(T('loginToSave'))}</span><button class="btn primary sm" data-login>${esc(T('login'))}</button></div>` : '';
    box.innerHTML = hint + `<p class="muted small" style="margin:0 0 10px">💾 ${esc(T('historyNote'))}</p>` + state.results.map((r) => {
      const base = `voicefree-${String(r.voice).replace(/[^\p{L}\p{N}]+/gu, '-')}-${r.id}`;
      const cloud = r.cloud === 'saved' ? `<span class="tag cloud-tag">☁️ ${esc(T('savedCloud'))}</span>`
        : r.cloud === 'savedText' ? `<span class="tag cloud-tag" title="${esc(T('savedTextTip'))}">☁️ ${esc(T('savedCloudText'))}</span>`
        : r.cloud === 'saving' ? `<span class="tag">⏳ ${esc(T('savingCloud'))}</span>`
        : r.cloud === 'error' ? `<span class="tag cloud-tag err" title="${esc(r.cloudErr || '')}">⚠️ ${esc(T('saveFailed'))}</span>` : '';
      const tags = [r.dialog && T('tagDialog'), r.music && T('tagMusic')].filter(Boolean).map((t) => `<span class="tag">${esc(t)}</span>`).join('') + cloud;
      return `<div class="result" id="res-${r.id}" data-id="${r.id}">
        <div class="result-top"><b dir="auto">🔊 ${esc(r.voice)} <span class="muted small">${r.locale || ''}</span></b>
          <span class="muted small"><bdi>${fmtDur(r.duration)}</bdi> · <bdi>${fmtSize(r.size)}</bdi> · <bdi>${new Date(r.time).toLocaleString(state.ui, { dateStyle: 'short', timeStyle: 'short' })}</bdi></span></div>
        ${tags ? `<div class="result-tags">${tags}</div>` : ''}
        ${transcriptHtml(r)}
        <audio controls preload="metadata" src="${r.url}"></audio>
        <div class="result-actions">
          <button class="btn primary sm" data-dl="audio" data-name="${base}.${r.ext}">${esc(T('downloadAudio').replace('{f}', r.ext.toUpperCase()))}</button>
          ${r.cues?.length ? `<button class="btn ghost sm" data-dl="srt" data-name="${base}.srt">${esc(T('downloadSrt'))}</button>
          <button class="btn ghost sm" data-dl="vtt" data-name="${base}.vtt">${esc(T('downloadVtt'))}</button>` : ''}
          <button class="btn ghost sm danger" data-del="${r.id}">${esc(T('delete'))}</button>
        </div></div>`;
    }).join('');
  }
  const resultOf = (el) => state.results.find((r) => r.id === +el.closest('.result')?.dataset.id);

  $('results').onclick = (e) => {
    const dl = e.target.closest('[data-dl]');
    if (dl) {
      const r = resultOf(dl);
      if (dl.dataset.dl === 'audio') return download(r.url, dl.dataset.name);
      if (dl.dataset.dl === 'srt') return downloadText(makeSrt(r.cues), dl.dataset.name, 'text/plain');
      return downloadText(makeVtt(r.cues), dl.dataset.name, 'text/vtt');
    }
    const cue = e.target.closest('.cue');
    if (cue) {
      const audio = cue.closest('.result').querySelector('audio');
      audio.currentTime = +cue.dataset.start + 0.01; audio.play().catch(() => {});
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      const i = state.results.findIndex((r) => r.id === +del.dataset.del);
      if (i >= 0) {
        URL.revokeObjectURL(state.results[i].url); db.del(state.results[i].id).catch(() => {});
        state.results.splice(i, 1); renderResults();
      }
    }
  };
  // timeupdate doesn't bubble: listen in the capture phase
  $('results').addEventListener('timeupdate', (e) => {
    const audio = e.target, el = audio.closest('.result'), r = el && resultOf(el);
    if (!r?.cues?.length) return;
    const t = audio.currentTime;
    let idx = -1;
    for (let i = 0; i < r.cues.length; i++) { if (r.cues[i][0] <= t) idx = i; else break; }
    if (idx >= 0 && t > r.cues[idx][1] + 0.6) idx = -1; // in a pause
    const prev = el.querySelector('.cue.on');
    const cur = idx >= 0 ? el.querySelector(`.cue[data-i="${idx}"]`) : null;
    if (prev === cur) return;
    prev?.classList.remove('on');
    if (cur) {
      cur.classList.add('on');
      const box = cur.closest('.transcript');
      const top = cur.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 30) box.scrollTop = top - 20;
    }
  }, true);
  $('clearResults').onclick = () => {
    state.results.forEach((r) => URL.revokeObjectURL(r.url));
    state.results = []; renderResults(); db.clear().catch(() => {});
  };


  // ---------- audiobook mode ----------
  const book = { source: '', parts: [], running: false, ctrl: null };
  const STRONG_HEAD = 'chapter|chapitre|cap[ií]tulo|kapitel|b[öo]l[üu]m|bab|глава|الفصل|فصل|الباب';
  const WEAK_HEAD = 'part|partie|parte|teil|kısım|bagian|الجزء|الحلقة';
  const HEADING_RE = new RegExp(`^\\s*(?:#{1,3}\\s+\\S.*|(?:${STRONG_HEAD})\\s+\\S.*|(?:${WEAK_HEAD})\\s+(?:\\p{N}+|[IVXLC]+)\\b.*)$`, 'iu');
  const SEP_RE = /^\s*(?:-{3,}|\*{3,}|={3,})\s*$/;
  const isHeading = (line) => line.trim().length <= 80 && HEADING_RE.test(line) && !/[.!?؟،,;:]\s*$/.test(line.trim());

  function bySize(text, size, title = '') {
    const out = []; let cur = '';
    const push = () => { if (cur.trim()) out.push({ title: out.length || !title ? '' : title, text: cur.trim() }); cur = ''; };
    for (const para of text.split(/\n\s*\n/)) {
      const pieces = para.length > size * 1.5 ? para.split(/(?<=[.!?؟。])\s+/) : [para];
      for (const piece of pieces) {
        if (cur && cur.length + piece.length > size) push();
        cur += (cur ? (pieces.length > 1 ? ' ' : '\n\n') : '') + piece;
      }
    }
    push();
    if (title && out[0]) out[0].title = title;
    return out;
  }
  function splitBook(text, mode) {
    if (mode !== 'auto') return bySize(text, +mode);
    const parts = []; let cur = { title: '', lines: [] };
    const flush = () => { const body = cur.lines.join('\n').trim(); if (body) parts.push({ title: cur.title, text: body }); };
    for (const line of text.split(/\r?\n/)) {
      if (SEP_RE.test(line)) { flush(); cur = { title: '', lines: [] }; continue; }
      if (isHeading(line)) { flush(); const t = line.replace(/^\s*#+\s*/, '').trim(); cur = { title: t, lines: [t] }; continue; }
      cur.lines.push(line);
    }
    flush();
    if (parts.length < 2) return bySize(text, 6000);
    return parts.flatMap((p) => (p.text.length > 20000 ? bySize(p.text, 6000, p.title) : [p]));
  }

  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
  const bookStatus = (msg) => { $('bookStatus').textContent = msg || ''; };
  function renderBook() {
    const n = book.parts.length;
    $('bookState').textContent = n ? fill(T('bookParts'), { n }) : '';
    $('bookActions').classList.toggle('hidden', !n);
    $('bookList').innerHTML = book.parts.map((p, i) => {
      const st = p.status === 'working' ? fill(T('bookWorking'), { p: p.prog || '' }) : p.status === 'done' ? T('bookDone') + ' · ' + fmtDur(p.duration)
        : p.status === 'error' ? T('bookFailed') : T('bookWaiting');
      return `<div class="book-item ${p.status}" id="book-${i}"><span class="n">${String(i + 1).padStart(2, '0')}</span>
        <span class="t" dir="auto" title="${esc(p.err || '')}">${esc(p.title || fill(T('bookChapter'), { n: i + 1 }))} <span class="muted small">· ${fill(T('bookChars'), { n: p.text.length.toLocaleString(state.ui) })}</span></span>
        <span class="st">${esc(st)}</span>${p.url ? `<audio controls preload="none" src="${p.url}"></audio>` : ''}</div>`;
    }).join('');
    const done = book.parts.filter((p) => p.status === 'done').length;
    $('bookZip').disabled = !done || book.running;
    $('bookGo').textContent = T(done && done < n ? 'bookResume' : 'bookGenerateAll');
    $('bookGo').classList.toggle('hidden', book.running || (n > 0 && done === n));
    $('bookStop').classList.toggle('hidden', !book.running);
    $('bookSplit').disabled = $('bookClear').disabled = book.running;
  }
  function clearBook() {
    book.parts.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    book.parts = []; book.source = ''; bookStatus(''); renderBook();
  }
  $('bookSplit').onclick = () => {
    showError('');
    const text = ta.value.trim();
    if (!text) return showError(T('textRequired'));
    clearBook();
    book.source = text;
    book.parts = splitBook(text, $('bookMode').value).map((p) => ({ ...p, status: 'waiting' }));
    bookStatus(T('bookMp3Only'));
    renderBook();
  };
  $('bookClear').onclick = clearBook;
  $('bookStop').onclick = () => book.ctrl?.abort();
  $('bookGo').onclick = async () => {
    if (book.running) return;
    showError('');
    if (!state.voice) return showError(T('chooseVoice'));
    if (ta.value.trim() !== book.source) return bookStatus(T('bookTextChanged'));
    book.running = true; book.ctrl = new AbortController(); state.waitOn429 = true;
    state.onLimitWait = () => bookStatus(T('bookLimitWait'));
    track('audiobook');
    renderBook();
    const n = book.parts.length;
    try {
      for (let i = 0; i < n; i++) {
        const p = book.parts[i];
        if (p.status === 'done') continue;
        p.status = 'working'; p.prog = ''; p.err = '';
        renderBook();
        bookStatus(fill(T('bookProgress'), { i: i + 1, n }));
        document.getElementById('book-' + i)?.scrollIntoView({ block: 'nearest' });
        try {
          const r = await synth(p.text, {
            signal: book.ctrl.signal,
            onProgress: (d, m) => {
              p.prog = m > 1 ? `${d}/${m}` : '';
              const st = document.querySelector(`#book-${i} .st`); if (st) st.textContent = fill(T('bookWorking'), { p: p.prog });
              bookStatus(fill(T('bookProgress'), { i: i + 1, n }));
            },
          });
          Object.assign(p, { status: 'done', blob: r.blob, cues: r.cues, duration: r.duration, url: URL.createObjectURL(r.blob) });
        } catch (e) {
          if (e.name === 'AbortError') { p.status = 'waiting'; throw e; }
          p.status = 'error'; p.err = e.message;
        }
        renderBook();
      }
      const done = book.parts.filter((p) => p.status === 'done').length;
      bookStatus(fill(T(done === n ? 'bookAllDone' : 'bookSomeFailed'), { d: done, n }));
    } catch (e) {
      if (e.name === 'AbortError') bookStatus(T('bookStopped')); else showError(e.message);
    } finally {
      book.running = false; state.waitOn429 = false; state.onLimitWait = null;
      renderBook();
    }
  };

  // ZIP without compression (MP3 doesn't compress); UTF-8 file names
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let offset = 0;
    for (const f of files) {
      const data = typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(await f.data.arrayBuffer());
      const name = enc.encode(f.name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      parts.push(h, name, data); central.push(c, name);
      offset += 30 + name.length + data.length;
      await new Promise((r) => setTimeout(r));
    }
    const size = central.reduce((a, x) => a + x.byteLength, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, size, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, e], { type: 'application/zip' });
  }
  $('bookZip').onclick = async () => {
    const done = book.parts.map((p, i) => ({ p, i })).filter(({ p }) => p.status === 'done');
    if (!done.length) return;
    $('bookZip').disabled = true; bookStatus(T('bookZipping'));
    try {
      const safe = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      const files = [], m3u = ['#EXTM3U'];
      for (const { p, i } of done) {
        const base = `${String(i + 1).padStart(2, '0')} - ${safe(p.title || fill(T('bookChapter'), { n: i + 1 }))}`;
        files.push({ name: base + '.mp3', data: p.blob });
        if (p.cues?.length) files.push({ name: base + '.srt', data: makeSrt(p.cues) });
        m3u.push(`#EXTINF:${Math.round(p.duration)},${base}`, base + '.mp3');
      }
      files.push({ name: 'playlist.m3u', data: m3u.join('\n') + '\n' });
      const zip = await makeZip(files);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip); a.download = `voicefree-audiobook-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      bookStatus('');
    } finally { $('bookZip').disabled = false; }
  };

  // ---------- install as app (PWA) ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('installBtn').classList.remove('hidden'); });
  $('installBtn').onclick = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => {});
    installEvt = null; $('installBtn').classList.add('hidden');
  };
  window.addEventListener('appinstalled', () => { $('installBtn').classList.add('hidden'); toast(T('installed')); track('install'); });
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

  // ---------- bridge for account.js ----------
  function currentSettings() {
    return { rate: +$('rate').value, pitch: +$('pitch').value, volume: +$('volume').value, dialog: dialogOn(),
      speakers: dialogOn() ? { ...store.speakers } : {}, format: $('formatSel').value };
  }
  // Put a saved project back in the editor: text, voice and settings
  function loadProject(p) {
    ta.value = p.text || ''; updCounts();
    const st = p.settings || {};
    for (const id in sliders) if (st[id] != null) { $(id).value = st[id]; $(id).oninput(); }
    if (st.dialog != null) { $('dialogOn').checked = !!st.dialog; store.dialog = !!st.dialog; save(); }
    if (st.speakers) { Object.assign(store.speakers, st.speakers); save(); }
    const v = voiceById(p.voiceId);
    if (v) { state.voice = v.id; state.locale = v.locale; state.query = ''; $('voiceSearch').value = ''; renderLocales(); renderVoices(); }
    renderSpeakers();
    $('app')?.scrollIntoView({ behavior: 'smooth' });
  }
  $('results').addEventListener('click', (e) => { if (e.target.closest('[data-login]')) window.VFAccount?.openLogin?.(); });
  window.VF = { T, toast, track, esc, fmtDur, fmtSize, makeSrt, makeVtt, voiceById, loadProject, regenerate, renderResults, state, persist: (item) => db.put(persistable(item)).catch(() => {}) };
  window.dispatchEvent(new Event('vf:ready'));

  $('year').textContent = new Date().getFullYear();
  applyI18n();
  track(new URLSearchParams(location.search).get('source') === 'pwa' ? 'view_app' : 'view');
  loadVoices();
  loadHistory();
})();
