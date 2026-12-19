// Voice free — accounts (Supabase): log in / sign up / Google / reset password / log out,
// saving every generation to the account, the "My projects" window and account settings
// (change password, delete account).
// Turned on only when the build wrote a Supabase URL and public key into /config.js.
(() => {
  const cfg = window.VF_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const acc = (window.VFAccount = { enabled: !!(cfg.supabaseUrl && cfg.supabaseKey), user: null, profile: null });
  if (!acc.enabled) return;

  let sb = null;
  let VF = window.VF;
  const T = (k) => VF.T(k);
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
  const BUCKET = 'audio';

  const loadLib = () => new Promise((res, rej) => {
    if (window.supabase?.createClient) return res();
    const s = document.createElement('script');
    s.src = '/vendor/supabase.min.js'; s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });

  // ---------- header ----------
  function renderHeader() {
    const u = acc.user;
    $('loginBtn').classList.toggle('hidden', !!u);
    $('accountMenu').classList.toggle('hidden', !u);
    if (u) {
      const email = u.email || '';
      $('accountAvatar').textContent = (email[0] || '?').toUpperCase();
      $('accountEmail').textContent = email;
      $('accountPlan').textContent = planName(acc.profile?.plan || 'free');
    }
    VF.renderResults(); // shows or hides the "log in to save" hint
  }
  const planName = (id) => { const k = 'plan_' + id; const t = T(k); return t === k ? id : t; };
  document.addEventListener('click', (e) => { const m = $('accountMenu'); if (m.open && !m.contains(e.target)) m.open = false; });

  async function loadProfile() {
    if (!acc.user) { acc.profile = null; return; }
    const { data } = await sb.from('profiles').select('plan, plans(max_projects, max_storage_mb)').eq('id', acc.user.id).maybeSingle();
    acc.profile = data || { plan: 'free' };
  }

  // ---------- login window ----------
  let mode = 'login'; // login | signup | reset | newpass
  const dlg = $('authDialog');
  function setMode(m) {
    mode = m;
    $('authTitle').textContent = T({ login: 'authTitleLogin', signup: 'authTitleSignup', reset: 'authTitleReset', newpass: 'authTitleNewPass' }[m]);
    $('authSubmit').textContent = T({ login: 'login', signup: 'signup', reset: 'authSendReset', newpass: 'authSavePass' }[m]);
    // the Google button shows only when Google sign-in is turned on in Supabase
    $('authGoogleWrap').classList.toggle('hidden', !acc.google || m === 'reset' || m === 'newpass');
    $('authEmailRow').classList.toggle('hidden', m === 'newpass');
    $('authPassRow').classList.toggle('hidden', m === 'reset');
    $('authPassLabel').textContent = T(m === 'newpass' ? 'newPassword' : 'password');
    $('authPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    $('authForgot').classList.toggle('hidden', m !== 'login');
    $('authSwitchText').textContent = m === 'signup' ? T('authHaveAccount') : m === 'login' ? T('authNoAccount') : '';
    $('authSwitch').textContent = m === 'signup' ? T('login') : m === 'login' ? T('signup') : T('authBack');
    $('authSwitchWrap').classList.toggle('hidden', m === 'newpass');
    msg('');
  }
  function msg(text, ok) {
    const el = $('authMsg');
    el.textContent = text || ''; el.classList.toggle('hidden', !text); el.classList.toggle('ok', !!ok);
  }
  function errText(e) {
    const m = String(e?.message || e || '');
    if (/invalid login credentials/i.test(m)) return T('authBadLogin');
    if (/already registered|already been registered|user_already_exists/i.test(m)) return T('authExists');
    if (/email not confirmed/i.test(m)) return T('authNotConfirmed');
    if (/should be different|same_password/i.test(m)) return T('samePassword');
    if (/password should be|at least 6|weak/i.test(m)) return T('authWeakPass');
    if (/provider is not enabled|unsupported provider/i.test(m)) return T('authGoogleOff');
    if (/rate limit|too many/i.test(m)) return T('rateLimited');
    if (/delete_my_account/i.test(m)) return T('deleteNotSetUp');
    if (/failed to fetch|network/i.test(m)) return T('offline');
    return T('authError') + (m ? ` (${m})` : '');
  }
  acc.openLogin = async (m = 'login') => {
    await ready;
    setMode(m);
    if (!dlg.open) dlg.showModal();
    (m === 'newpass' ? $('authPass') : $('authEmail')).focus();
  };
  $('loginBtn').onclick = () => acc.openLogin('login');
  $('authSwitch').onclick = () => setMode(mode === 'login' ? 'signup' : 'login');
  $('authForgot').onclick = () => setMode('reset');
  const backUrl = () => location.origin + location.pathname;

  $('authGoogle').onclick = async () => {
    msg('');
    if (!acc.google) return msg(T('authGoogleOff'));
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: backUrl() } });
    if (error) msg(errText(error));
  };

  $('authForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('authEmail').value.trim(), pass = $('authPass').value;
    if (mode !== 'newpass' && !/^\S+@\S+\.\S+$/.test(email)) return msg(T('email') + '?');
    if (mode !== 'reset' && pass.length < 6) return msg(T('authWeakPass'));
    const btn = $('authSubmit'); btn.disabled = true;
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        dlg.close(); VF.toast(T('authWelcome'));
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: backUrl() } });
        if (error) throw error;
        // With "Confirm email" on, Supabase returns no session (and no identities for an address that already exists)
        if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('already registered');
        VF.track('signup');
        if (data.session) { dlg.close(); VF.toast(T('authWelcome')); } else msg(T('authCheckEmail'), true);
      } else if (mode === 'reset') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: backUrl() });
        if (error) throw error;
        msg(T('authResetSent'), true);
      } else if (mode === 'newpass') {
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) throw error;
        dlg.close(); VF.toast(T('authPassSaved'));
      }
    } catch (err) {
      msg(errText(err));
    } finally { btn.disabled = false; }
  };

  $('logoutBtn').onclick = async () => {
    $('accountMenu').open = false;
    await sb.auth.signOut();
    VF.toast(T('authLoggedOut'));
  };

  // ---------- saving generations ----------
  // The row goes in first (the database checks the plan limits), then the audio file.
  acc.save = async (item, { settings, voiceId }) => {
    await ready;
    if (!acc.user) return;
    item.cloud = 'saving'; VF.renderResults();
    const id = crypto.randomUUID();
    const path = `${acc.user.id}/${id}.${item.ext}`;
    const row = {
      id, title: item.text.replace(/\s+/g, ' ').trim().slice(0, 80), text: item.text,
      voice: voiceId, locale: item.locale || null, settings, cues: item.cues || [],
      audio_path: path, ext: item.ext, size: item.size, duration: item.duration,
      dialog: !!item.dialog, music: !!item.music, speakers: item.speakers || [],
    };
    try {
      let { error } = await sb.from('projects').insert(row);
      // audio space full (this account's or the whole site's): keep the project without its audio file
      if (error && /STORAGE_LIMIT|SITE_STORAGE_FULL/.test(error.message || '')) {
        ({ error } = await sb.from('projects').insert({ ...row, audio_path: null, size: 0 }));
        if (error) throw error;
        item.cloud = 'savedText'; item.cloudId = id;
        VF.toast(T('savedTextTip'));
      } else {
        if (error) throw error;
        const up = await sb.storage.from(BUCKET).upload(path, item.blob, { contentType: item.blob.type, upsert: false });
        if (up.error) { await sb.from('projects').delete().eq('id', id); throw up.error; }
        item.cloud = 'saved'; item.cloudId = id;
      }
    } catch (e) {
      item.cloud = 'error'; item.cloudErr = e.message;
      VF.toast(limitText(e) || T('saveFailed'));
    }
    VF.renderResults(); VF.persist(item);
  };
  function limitText(e) {
    const m = String(e?.message || ''), n = e?.hint || '';
    if (m.includes('PROJECT_LIMIT')) return fill(T('limitProjects'), { n });
    if (m.includes('STORAGE_LIMIT')) return fill(T('limitStorage'), { n });
    return '';
  }

  // ---------- My projects ----------
  const pdlg = $('projectsDialog');
  let projects = [], searchTimer;
  acc.openProjects = async () => {
    await ready;
    if (!acc.user) return acc.openLogin();
    $('accountMenu').open = false;
    if (!pdlg.open) pdlg.showModal();
    $('projectsSearch').value = '';
    await Promise.all([loadProfile(), refreshProjects()]);
  };
  $('myProjectsBtn').onclick = acc.openProjects;
  $('projectsSearch').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(refreshProjects, 300); };

  async function refreshProjects() {
    const list = $('projectsList');
    list.innerHTML = `<div class="muted pad">${VF.esc(T('loading'))}</div>`;
    const q = $('projectsSearch').value.trim();
    let query = sb.from('projects').select('id, title, voice, locale, created_at, duration, size, ext, dialog, music, speakers, audio_path')
      .order('created_at', { ascending: false }).limit(200);
    if (q) query = query.ilike('title', `%${q.replace(/[%_]/g, '\\$&')}%`);
    const [{ data, error }, usage] = await Promise.all([query, sb.from('projects').select('size')]);
    if (error) { list.innerHTML = `<div class="muted pad">${VF.esc(errText(error))}</div>`; return; }
    projects = data;
    renderUsage(usage.data || []);
    if (!projects.length) { list.innerHTML = `<div class="muted pad">${VF.esc(T(q ? 'projectsNoMatch' : 'projectsEmpty'))}</div>`; return; }
    list.innerHTML = projects.map((p) => {
      const v = VF.voiceById(p.voice);
      const who = p.speakers?.length ? p.speakers.join('، ') : v ? `${v.name} (${v.locale})` : (p.voice || '');
      const tags = [p.dialog && T('tagDialog'), p.music && T('tagMusic'), !p.audio_path && '📝 ' + T('textOnly')].filter(Boolean).map((t) => `<span class="tag">${VF.esc(t)}</span>`).join('');
      return `<div class="project" data-id="${p.id}">
        <div class="project-top"><b dir="auto">${VF.esc(p.title || '—')}</b>
          <span class="muted small"><bdi>${VF.fmtDur(p.duration)}</bdi> · <bdi>${VF.fmtSize(p.size)}</bdi> · <bdi>${new Date(p.created_at).toLocaleString(VF.state.ui, { dateStyle: 'short', timeStyle: 'short' })}</bdi></span></div>
        <div class="muted small" dir="auto">🔊 ${VF.esc(who)} ${tags}</div>
        <div class="project-actions">
          ${p.audio_path ? `<button class="btn secondary sm" data-act="play">▶ ${VF.esc(T('play'))}</button>
          <button class="btn primary sm" data-act="open">✏️ ${VF.esc(T('open'))}</button>
          <button class="btn ghost sm" data-act="audio">⬇ ${VF.esc(String(p.ext || 'mp3').toUpperCase())}</button>`
          : `<button class="btn primary sm" data-act="regen" title="${VF.esc(T('regenTip'))}">🔄 ${VF.esc(T('regenAudio'))}</button>
          <button class="btn secondary sm" data-act="open">✏️ ${VF.esc(T('open'))}</button>`}
          <button class="btn ghost sm" data-act="srt">⬇ SRT</button>
          <button class="btn ghost sm danger" data-act="delete">${VF.esc(T('delete'))}</button>
        </div>
      </div>`;
    }).join('');
  }
  function renderUsage(rows, textEl = $('usageText'), barEl = $('usageBar')) {
    const n = rows.length, bytes = rows.reduce((a, r) => a + (r.size || 0), 0);
    const lim = acc.profile?.plans || {};
    const mb = (bytes / 1048576).toFixed(bytes < 10485760 ? 2 : 1);
    const parts = [
      lim.max_projects ? fill(T('usageProjects'), { n, max: lim.max_projects }) : fill(T('usageProjectsUnlimited'), { n }),
      lim.max_storage_mb ? fill(T('usageStorage'), { mb, max: lim.max_storage_mb }) : fill(T('usageStorageUnlimited'), { mb }),
    ];
    textEl.textContent = `${planName(acc.profile?.plan || 'free')} · ${parts.join(' · ')}`;
    const ratio = Math.max(lim.max_projects ? n / lim.max_projects : 0, lim.max_storage_mb ? bytes / (lim.max_storage_mb * 1048576) : 0);
    const bar = barEl;
    bar.style.width = Math.min(100, Math.round(ratio * 100)) + '%';
    bar.classList.toggle('full', ratio >= 1);
  }

  const download = (href, name) => {
    // inside the open window: the page behind a modal window is inert
    const a = document.createElement('a'); a.href = href; a.download = name; a.hidden = true;
    (pdlg.open ? pdlg : document.body).appendChild(a); a.click(); a.remove();
  };
  // Latin-only names: some browsers drop download names with other scripts
  const fileBase = (p) => `voicefree-${String(p.created_at).slice(0, 10)}-${p.id.slice(0, 8)}`;

  $('projectsList').onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const el = btn.closest('.project'), p = projects.find((x) => x.id === el.dataset.id);
    if (!p) return;
    btn.disabled = true;
    try {
      if (btn.dataset.act === 'play') {
        if (el.querySelector('audio')) return;
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(p.audio_path, 3600);
        if (error) throw error;
        const audio = document.createElement('audio');
        audio.controls = true; audio.src = data.signedUrl;
        el.querySelector('.project-actions').before(audio);
        audio.play().catch(() => {});
      } else if (btn.dataset.act === 'audio') {
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(p.audio_path, 600, { download: `${fileBase(p)}.${p.ext || 'mp3'}` });
        if (error) throw error;
        download(data.signedUrl, `${fileBase(p)}.${p.ext || 'mp3'}`);
      } else if (btn.dataset.act === 'srt') {
        const { data, error } = await sb.from('projects').select('cues').eq('id', p.id).single();
        if (error) throw error;
        const url = URL.createObjectURL(new Blob([VF.makeSrt(data.cues || [])], { type: 'text/plain' }));
        download(url, `${fileBase(p)}.srt`); setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else if (btn.dataset.act === 'open' || btn.dataset.act === 'regen') {
        const { data, error } = await sb.from('projects').select('text, voice, settings').eq('id', p.id).single();
        if (error) throw error;
        pdlg.close();
        VF.loadProject({ text: data.text, voiceId: data.voice, settings: data.settings });
        if (btn.dataset.act === 'regen') VF.regenerate(); else VF.toast(T('projectOpened'));
      } else if (btn.dataset.act === 'delete') {
        if (!confirm(T('deleteConfirm'))) return;
        await sb.storage.from(BUCKET).remove([p.audio_path]);
        const { error } = await sb.from('projects').delete().eq('id', p.id);
        if (error) throw error;
        await refreshProjects();
      }
    } catch (err) {
      VF.toast(errText(err));
    } finally { btn.disabled = false; }
  };

  // ---------- Account settings: details, change password, delete account ----------
  const sdlg = $('settingsDialog');
  const smsg = (id, text, ok) => { const el = $(id); el.textContent = text || ''; el.classList.toggle('hidden', !text); el.classList.toggle('ok', !!ok); };
  acc.openSettings = async () => {
    await ready;
    if (!acc.user) return acc.openLogin();
    $('accountMenu').open = false;
    ['passForm', 'deleteForm'].forEach((f) => $(f).reset());
    smsg('passMsg'); smsg('deleteMsg');
    $('setEmail').textContent = acc.user.email || '';
    $('passUser').value = acc.user.email || '';
    $('setSince').textContent = new Date(acc.user.created_at).toLocaleDateString(VF.state.ui, { dateStyle: 'medium' });
    $('setUsageText').textContent = T('loading');
    if (!sdlg.open) sdlg.showModal();
    $('apiNew').classList.add('hidden'); $('apiNewKey').textContent = ''; smsg('apiMsg');
    await loadProfile();
    const [{ data }] = await Promise.all([sb.from('projects').select('size'), refreshApi()]);
    renderUsage(data || [], $('setUsageText'), $('setUsageBar'));
  };

  // ---------- API keys ----------
  async function refreshApi() {
    const list = $('apiKeyList');
    const today = new Date().toISOString().slice(0, 10); // the API counts days in UTC
    const [keys, usage, plan] = await Promise.all([
      sb.from('api_keys').select('id, name, prefix, created_at, last_used_at').order('created_at', { ascending: false }),
      sb.from('api_usage').select('chars').eq('day', today).maybeSingle(),
      sb.from('plans').select('api_chars_per_day').eq('id', acc.profile?.plan || 'free').maybeSingle(),
    ]);
    if (keys.error) { // the database part of the API is not installed yet
      $('apiUsage').textContent = ''; list.innerHTML = '';
      $('apiForm').classList.add('hidden'); smsg('apiMsg', T('apiNotSetUp'));
      return;
    }
    $('apiForm').classList.remove('hidden');
    const used = usage.data?.chars || 0, lim = plan.data?.api_chars_per_day;
    const num = (n) => Number(n).toLocaleString(VF.state.ui);
    $('apiUsage').textContent = lim ? fill(T('apiUsageToday'), { n: num(used), max: num(lim) }) : fill(T('apiUsageUnlimited'), { n: num(used) });
    const date = (d) => new Date(d).toLocaleDateString(VF.state.ui, { dateStyle: 'medium' });
    list.innerHTML = keys.data.length ? keys.data.map((k) => `<div class="api-key" data-id="${k.id}">
        <div><b dir="auto">${VF.esc(k.name || 'API key')}</b> <code dir="ltr">${VF.esc(k.prefix)}…</code>
          <span class="muted small">${VF.esc(T('created'))} <bdi>${date(k.created_at)}</bdi> · ${VF.esc(T('lastUsed'))} <bdi>${k.last_used_at ? date(k.last_used_at) : VF.esc(T('never'))}</bdi></span></div>
        <button type="button" class="btn ghost sm danger" data-revoke="${k.id}">${VF.esc(T('apiKeyRevoke'))}</button></div>`).join('')
      : `<div class="muted small">${VF.esc(T('apiNoKeys'))}</div>`;
  }
  $('apiForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('apiCreate'); btn.disabled = true; smsg('apiMsg');
    try {
      const { data, error } = await sb.rpc('create_api_key', { p_name: $('apiName').value.trim() });
      if (error) throw error;
      $('apiNewKey').textContent = data; $('apiNew').classList.remove('hidden');
      $('apiName').value = '';
      await refreshApi();
    } catch (err) {
      smsg('apiMsg', /API_KEY_LIMIT/.test(err.message || '') ? T('apiKeyLimit') : /create_api_key/.test(err.message || '') ? T('apiNotSetUp') : errText(err));
    } finally { btn.disabled = false; }
  };
  $('apiCopy').onclick = async () => {
    const k = $('apiNewKey').textContent;
    try { await navigator.clipboard.writeText(k); VF.toast(T('apiCopied')); }
    catch { const r = document.createRange(); r.selectNodeContents($('apiNewKey')); getSelection().removeAllRanges(); getSelection().addRange(r); }
  };
  $('apiKeyList').onclick = async (e) => {
    const btn = e.target.closest('[data-revoke]');
    if (!btn || !confirm(T('apiKeyRevokeConfirm'))) return;
    btn.disabled = true;
    const { error } = await sb.from('api_keys').delete().eq('id', btn.dataset.revoke);
    if (error) { smsg('apiMsg', errText(error)); btn.disabled = false; return; }
    await refreshApi();
  };
  $('settingsBtn').onclick = acc.openSettings;
  $('setProjectsBtn').onclick = () => { sdlg.close(); acc.openProjects(); };

  $('passForm').onsubmit = async (e) => {
    e.preventDefault();
    const p1 = $('newPass').value, p2 = $('newPass2').value;
    if (p1.length < 6) return smsg('passMsg', T('authWeakPass'));
    if (p1 !== p2) return smsg('passMsg', T('passMismatch'));
    const btn = $('passSubmit'); btn.disabled = true;
    try {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
      $('passForm').reset(); $('passUser').value = acc.user.email || '';
      smsg('passMsg', T('authPassSaved'), true);
    } catch (err) { smsg('passMsg', errText(err)); } finally { btn.disabled = false; }
  };

  // Deletes the audio files (Storage API), then the account itself (database function delete_my_account)
  $('deleteForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = (acc.user?.email || '').toLowerCase();
    if ($('deleteEmail').value.trim().toLowerCase() !== email) return smsg('deleteMsg', T('deleteAccountType'));
    if (!confirm(T('deleteAccountWarn'))) return;
    const btn = $('deleteSubmit'); btn.disabled = true;
    smsg('deleteMsg', T('deleting'), true);
    try {
      // 1. check the database function is installed before removing anything
      const check = await sb.rpc('delete_my_account', { really: false });
      if (check.error) throw check.error;
      // 2. remove every audio file in the user's folder
      const folder = acc.user.id;
      for (let round = 0; round < 100; round++) {
        const { data, error } = await sb.storage.from(BUCKET).list(folder, { limit: 100 });
        if (error) throw error;
        if (!data.length) break;
        const rm = await sb.storage.from(BUCKET).remove(data.map((f) => `${folder}/${f.name}`));
        if (rm.error) throw rm.error;
      }
      // 3. delete the projects, the profile and the login
      const del = await sb.rpc('delete_my_account', { really: true });
      if (del.error) throw del.error;
      await sb.auth.signOut({ scope: 'local' }).catch(() => {});
      acc.user = null; acc.profile = null;
      sdlg.close(); renderHeader();
      VF.toast(T('accountDeleted'));
    } catch (err) {
      smsg('deleteMsg', errText(err));
    } finally { btn.disabled = false; }
  };

  // Links from Supabase emails come back with details in the address (#type=signup, or #error=... when expired)
  const hashInfo = (() => {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    const q = new URLSearchParams(location.search);
    return { type: h.get('type'), error: h.get('error_description') || q.get('error_description'), code: h.get('error_code') || q.get('error_code') };
  })();
  function afterRedirect() {
    if (hashInfo.error) {
      history.replaceState(null, '', location.pathname + location.search.replace(/([?&])(error|error_code|error_description)=[^&]*/g, '$1').replace(/[?&]+$/, ''));
      const expired = /expired|invalid/i.test(`${hashInfo.code} ${hashInfo.error}`);
      acc.openLogin('login').then(() => msg(expired ? T('linkExpired') : errText(hashInfo.error)));
    } else if (hashInfo.type === 'signup' && acc.user) {
      VF.toast(T('emailConfirmed'));
    }
  }

  // ---------- start ----------
  let readyResolve;
  const ready = new Promise((r) => (readyResolve = r));
  async function start() {
    VF = window.VF;
    await loadLib();
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    acc.client = sb;
    sb.auth.onAuthStateChange((event, session) => {
      const before = acc.user?.id;
      acc.user = session?.user || null;
      if (event === 'PASSWORD_RECOVERY') setTimeout(() => acc.openLogin('newpass'));
      if (acc.user?.id !== before) {
        if (acc.user && event === 'SIGNED_IN' && !before) VF.track('login');
        loadProfile().finally(renderHeader);
      }
    });
    // Which sign-in methods are on (public settings). Supabase shows a bare error page for a provider that is off.
    acc.google = await fetch(`${cfg.supabaseUrl}/auth/v1/settings`, { headers: { apikey: cfg.supabaseKey } })
      .then((r) => r.json()).then((j) => !!j.external?.google).catch(() => false);
    const { data } = await sb.auth.getSession();
    acc.user = data.session?.user || null;
    await loadProfile().catch(() => {});
    renderHeader();
    readyResolve();
    afterRedirect();
  }
  const go = () => start().catch((e) => { console.error('Voice free accounts could not start', e); readyResolve(); });
  if (window.VF) go(); else window.addEventListener('vf:ready', go, { once: true });
})();
