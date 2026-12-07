(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'voicefree.v1';
  const store = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  const save = () => localStorage.setItem(KEY, JSON.stringify(store));

  const state = {
    ui: document.documentElement.lang === 'en' ? 'en' : 'ar',
    voices: [], locale: store.locale || null, gender: store.gender || 'all',
    voice: store.voice || null, query: '', results: [],
    previewAudio: null, previewCtrl: null, sampleBtn: null,
  };
  const T = (k) => (I18N[state.ui][k] ?? I18N.en[k] ?? k);

  // ---------- i18n ----------
  function applyI18n() {
    const lang = state.ui;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = T(el.dataset.i18nPh); });
    $('langBtn').textContent = lang === 'ar' ? 'EN' : 'ع';
    document.title = lang === 'ar' ? 'Voice free — تحويل النص إلى كلام مجاناً' : 'Voice free — Free Text to Speech Online';
    renderInfo();
    if (state.voices.length) { renderLocales(); renderVoices(); }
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

  $('langBtn').onclick = () => {
    state.ui = state.ui === 'ar' ? 'en' : 'ar';
    store.ui = state.ui; save(); applyI18n();
  };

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
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add("hidden"), msg.length > 60 ? 6000 : 2500);
  }
  function showError(msg) { const a = $('alert'); a.textContent = msg; a.classList.toggle('hidden', !msg); }
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function localeName(code) {
    try {
      const n = new Intl.DisplayNames([state.ui], { type: 'language' }).of(code);
      return n && n !== code ? `${n}` : code;
    } catch { return code; }
  }
  function download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

  // ---------- synthesis (browser splits text; /api/tts handles one chunk) ----------
  const CHUNK = 500, PARALLEL = 3, BYTES_PER_SEC = 48000 / 8;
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
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.detail || `HTTP ${res.status}`);
        const bin = atob(j.audio); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (j.prosodyIgnored) state.prosodyIgnored = true;
        return { bytes, cues: j.cues || [] };
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        lastErr = e;
        if (/Invalid voice|too long|empty/.test(e.message)) break;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    throw new Error(T('failed') + ': ' + lastErr.message);
  }

  function ts(sec, sep) {
    let ms = Math.round(sec * 1000);
    const h = Math.floor(ms / 3600000); ms %= 3600000;
    const m = Math.floor(ms / 60000); ms %= 60000;
    const s = Math.floor(ms / 1000); ms %= 1000;
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms, 3)}`;
  }

  async function toWav(mp3Blob) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ctx.decodeAudioData(await mp3Blob.arrayBuffer());
    ctx.close();
    const data = buf.getChannelData(0), rate = buf.sampleRate, n = data.length;
    const out = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
    return new Blob([out], { type: 'audio/wav' });
  }

  async function synth(text, opts = {}) {
    const voice = opts.voice || state.voice;
    // plan: [{chunk:i} | {pause:ms}]
    const plan = [], chunks = [];
    if (opts.preview) {
      const c = toChunks(text.replace(BREAK_RE, ' ').replace(/\n/g, ' '))[0];
      if (c) { plan.push({ chunk: 0 }); chunks.push(c); }
    } else {
      let last = 0;
      const pushText = (t) => toChunks(t).forEach((c) => { plan.push({ chunk: chunks.length }); chunks.push(c); });
      for (const m of text.matchAll(BREAK_RE)) {
        pushText(text.slice(last, m.index));
        const n = parseFloat(m[1]);
        plan.push({ pause: Math.min(60000, m[2].toLowerCase() === 'ms' ? n : n * 1000) });
        last = m.index + m[0].length;
      }
      pushText(text.slice(last));
    }
    if (!chunks.length) throw new Error(T('textRequired'));

    state.prosodyIgnored = false;
    const results = new Array(chunks.length);
    let next = 0, done = 0;
    opts.onProgress?.(0, chunks.length);
    const worker = async () => {
      while (next < chunks.length) {
        const i = next++;
        results[i] = await callApi(chunks[i], voice, opts.signal);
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
        const r = results[step.chunk];
        r.cues.forEach(([a, b, s]) => cues.push([a + t, b + t, s]));
        parts.push(r.bytes);
        t += r.bytes.length / BYTES_PER_SEC;
      }
    }
    if (state.prosodyIgnored) toast(T('prosodyIgnored'));
    let blob = new Blob(parts, { type: 'audio/mpeg' });
    if (!opts.preview && $('formatSel').value === 'wav') blob = await toWav(blob);
    const srt = cues.map(([a, b, s], i) => `${i + 1}\n${ts(a, ',')} --> ${ts(b, ',')}\n${s}\n`).join('\n');
    const vtt = 'WEBVTT\n\n' + cues.map(([a, b, s]) => `${ts(a, '.')} --> ${ts(b, '.')}\n${s}\n`).join('\n');
    return { blob, mime: blob.type, duration: Math.round(t * 100) / 100, srt, vtt };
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
    if (!state.locale || !locales.has(state.locale)) state.locale = state.ui === 'ar' ? 'ar-EG' : 'en-US';
    renderLocales(); renderVoices();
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
      if (!state.voices.some((v) => v.id === state.voice && v.locale === state.locale)) state.voice = list[0].id;
    }
    $('voiceList').innerHTML = list.length ? list.map((v) => `
      <div class="voice ${v.id === state.voice ? 'on' : ''}" data-id="${v.id}" role="button" tabindex="0">
        <span class="avatar ${v.gender}">${esc(v.name[0])}</span>
        <span class="meta"><b>${esc(v.name)}</b><small>${v.locale} · ${v.gender === 'Female' ? T('female') : T('male')}${v.tags.length ? ' · ' + esc(v.tags.join(', ')) : ''}</small></span>
        <button class="play-mini" data-play="${v.id}" title="${esc(T('previewAudio'))}">
          <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
        </button>
      </div>`).join('') : `<div class="muted pad">—</div>`;
    const sel = state.voices.find((v) => v.id === state.voice);
    $('selVoiceLabel').textContent = sel ? `${T('selected')} ${sel.name} (${sel.locale})` : '';
    store.voice = state.voice; store.locale = state.locale; store.gender = state.gender; save();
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
      const v = state.voices.find((x) => x.id === state.voice);
      if (v && v.locale !== state.locale) { state.locale = v.locale; renderLocales(); }
      renderVoices();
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
  function updCounts() {
    $('charCount').textContent = ta.value.length.toLocaleString();
    $('lineCount').textContent = ta.value ? ta.value.split('\n').filter((l) => l.trim()).length : 0;
    store.text = ta.value.slice(0, 20000); save();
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
  $('fileInput').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const txt = await f.text();
    if (txt.length > 100000) { toast(T('fileTooBig')); return; }
    ta.value = txt; updCounts(); toast(T('imported'));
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
    runPreview(text.slice(0, 3000), state.voice);
  };
  function playSample(voiceId, btn) {
    if (state.sampleBtn === btn) { stopPreview(); return; }
    const v = state.voices.find((x) => x.id === voiceId);
    const own = ta.value.trim().split('\n')[0].slice(0, 160);
    const lang = v.locale.slice(0, 2);
    const text = own || (lang === 'ar' ? I18N.ar.sample : lang === 'en' ? I18N.en.sample : `${v.name}. Voice free.`);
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
    const btn = $('generateBtn'); btn.disabled = true;
    btn.querySelector('span').textContent = T('generating');
    $('progress').classList.remove('hidden');
    const t0 = Date.now();
    let prog = '';
    const tick = setInterval(() => { $('progressText').textContent = `${T('generating')}${prog} · ${((Date.now() - t0) / 1000).toFixed(0)}s`; }, 250);
    try {
      const r = await synth(text, { onProgress: (d, n) => { prog = n > 1 ? ` ${d}/${n}` : ''; } });
      const blob = r.blob;
      const v = state.voices.find((x) => x.id === state.voice);
      const item = {
        id: Date.now(), text, voice: v ? v.name : state.voice, locale: v?.locale || '',
        ext: r.mime === 'audio/wav' ? 'wav' : 'mp3', size: blob.size, duration: r.duration,
        url: URL.createObjectURL(blob),
        srt: URL.createObjectURL(new Blob([r.srt], { type: 'text/plain' })),
        vtt: URL.createObjectURL(new Blob([r.vtt], { type: 'text/vtt' })),
        time: new Date(),
      };
      state.results.unshift(item);
      renderResults();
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

  // ---------- results ----------
  function renderResults() {
    const box = $('results');
    if (!state.results.length) { box.innerHTML = `<div class="empty muted">${esc(T('noResult'))}</div>`; return; }
    box.innerHTML = state.results.map((r) => {
      const base = `voicefree-${r.voice.replace(/\W+/g, '')}-${r.id}`;
      return `<div class="result" id="res-${r.id}">
        <div class="result-top"><b>🔊 ${esc(r.voice)} <span class="muted small">${r.locale}</span></b>
          <span class="muted small">${fmtDur(r.duration)} · ${fmtSize(r.size)} · ${r.time.toLocaleTimeString(state.ui)}</span></div>
        <p class="result-text" dir="auto">${esc(r.text)}</p>
        <audio controls preload="metadata" src="${r.url}"></audio>
        <div class="result-actions">
          <button class="btn primary sm" data-dl="${r.url}" data-name="${base}.${r.ext}">${esc(T('downloadAudio').replace('{f}', r.ext.toUpperCase()))}</button>
          <button class="btn ghost sm" data-dl="${r.srt}" data-name="${base}.srt">${esc(T('downloadSrt'))}</button>
          <button class="btn ghost sm" data-dl="${r.vtt}" data-name="${base}.vtt">${esc(T('downloadVtt'))}</button>
          <button class="btn ghost sm danger" data-del="${r.id}">${esc(T('delete'))}</button>
        </div></div>`;
    }).join('');
  }
  function revoke(r) { [r.url, r.srt, r.vtt].forEach((u) => URL.revokeObjectURL(u)); }
  $('results').onclick = (e) => {
    const dl = e.target.closest('[data-dl]');
    if (dl) return download(dl.dataset.dl, dl.dataset.name);
    const del = e.target.closest('[data-del]');
    if (del) {
      const i = state.results.findIndex((r) => r.id === +del.dataset.del);
      if (i >= 0) { revoke(state.results[i]); state.results.splice(i, 1); renderResults(); }
    }
  };
  $('clearResults').onclick = () => { state.results.forEach(revoke); state.results = []; renderResults(); };

  $('year').textContent = new Date().getFullYear();
  applyI18n();
  loadVoices();
})();
