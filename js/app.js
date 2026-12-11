/* دفتر يوميات GitHub Pages — PAT + كلمة سر تشفّر كل البيانات (حفظ محلي دائم) */
const $ = (id) => document.getElementById(id);
const LS = localStorage;
// بيانات الدخول (المالك + الريبو + الفرع + PAT + كلمة سر التشفير) في localStorage الدائم
// بطلب صريح من المالك ليبقى الدخول بعد إغلاق المتصفح — على جهازك الخاص فقط.
const SS = localStorage;

// كل بيانات الدخول محفوظة محلياً بشكل دائم (لا تُمسح بإغلاق المتصفح، فقط بزر خروج). لا شيء آخر يُخزن.
const S = { owner: 'gj_s_owner', repo: 'gj_s_repo', branch: 'gj_s_branch', token: 'gj_s_token', pwd: 'gj_s_pwd' };

let MEM = { entries: [], sha: null, blobs: new Map(), pending: [], calCursor: new Date(), filterDate: '', filterTag: '', key: null, saltB64: null, loaded: false, open: new Set(), editing: null, editDel: new Set(), editNew: [], tab: 'journal', qedit: null, qdraft: null, books: [], booksSha: null, filterBook: '', formBooks: null, editBooks: null, bookEdit: null };

// الرفع لا يستمر بعد إغلاق المتصفح (لا شيء يعمل بعد موت الصفحة) — لذا:
// 1) نحذّر من إغلاق/تحديث التبويب أثناء الرفع. 2) إعادة الحفظ تُكمل من حيث توقفت (تتخطى المرفوع).
let uploading = false;
window.addEventListener('beforeunload', (e) => {
  if (uploading) { e.preventDefault(); e.returnValue = ''; }
});

// ---------- أدوات ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function status(el, msg, isErr) { el.textContent = msg; el.style.color = isErr ? '#b3261e' : ''; }
function todayISO() { return new Date().toISOString().slice(0, 10); }
function ctx() {
  return {
    owner: (SS.getItem(S.owner) || '').trim(),
    repo: (SS.getItem(S.repo) || '').trim(),
    branch: (SS.getItem(S.branch) || 'main').trim() || 'main',
    token: SS.getItem(S.token) || '',
    pwd: SS.getItem(S.pwd) || '',
  };
}
function setConn(ok) {
  $('conn-dot').className = ok ? 'ok' : '';
  $('conn-text').textContent = ok ? 'متصل بـ GitHub' : 'غير متصل';
}

// ---------- سياسة الذاكرة ----------
// - المرفوعات: تُزال من الذاكرة فور نجاح الحفظ (المصغّرات تكفي، والكامل يُحمّل عند الطلب).
// - المحمّلة (المفتوحة للعرض): تُحذف تلقائياً بعد 24 ساعة — لا لحظياً ولا للأبد.
// - كل شيء في RAM فقط أصلاً: لا كتابة على القرص إطلاقاً، ويُمسح كله بإغلاق التبويب/الخروج.
const DAY_MS = 24 * 3600 * 1000;
function cacheBlob(key, url) { MEM.blobs.set(key, url); (MEM.blobAt = MEM.blobAt || new Map()).set(key, Date.now()); }
function getBlob(key) {
  const at = MEM.blobAt && MEM.blobAt.get(key);
  if (at && (Date.now() - at > DAY_MS)) { dropBlob(key); return undefined; }
  return MEM.blobs.get(key);
}
function dropBlob(key) {
  const u = MEM.blobs.get(key);
  if (typeof u === 'string') { try { URL.revokeObjectURL(u); } catch {} }
  MEM.blobs.delete(key);
  if (MEM.blobAt) MEM.blobAt.delete(key);
}
function sweepBlobs() {
  let n = 0;
  const now = Date.now();
  if (MEM.blobAt) {
    for (const [k, at] of [...MEM.blobAt]) {
      if (k === '__rec') continue;
      if (now - at > DAY_MS) { dropBlob(k); n++; }
    }
  }
  if (MEM.zipCache && MEM.zipAt) {
    for (const [k, at] of [...MEM.zipAt]) {
      if (now - at > DAY_MS) { MEM.zipCache.delete(k); MEM.zipAt.delete(k); if (MEM.zipJobs) delete MEM.zipJobs[k]; n++; }
    }
  }
  return n;
}
setInterval(() => {
  try {
    if (sweepBlobs() > 0 && !$('screen-app').classList.contains('hidden') && ctx().token) renderAll();
  } catch {}
}, 15 * 60 * 1000);

// ---------- الثيم (الوحيد المسموح محلياً) — ثلاثة أوضاع: نهاري ← ليلي ← OLED ← نهاري ----------
function applyTheme(t) {
  if (!['light', 'dark', 'oled'].includes(t)) t = 'light'; // قيمة قديمة أو تالفة → النهاري
  document.documentElement.dataset.theme = t;
  LS.setItem('gj_theme', t);
  const lbl = t === 'light' ? '🌙' : t === 'dark' ? '⚫' : '☀️';
  $('btn-theme').textContent = lbl;
  if ($('btn-theme2')) $('btn-theme2').textContent = lbl; // زر المظهر في تبويب الإعدادات
  const info = $('theme-info');
  if (info) info.textContent = t === 'light' ? 'الوضع: ☀️ نهاري — اضغط للتبديل (الدورة: نهاري ← ليلي ← OLED)'
    : t === 'dark' ? 'الوضع: 🌙 ليلي — اضغط للتبديل (الدورة: ليلي ← OLED ← نهاري)'
    : 'الوضع: ⚫ OLED أسود تماماً — اضغط للتبديل (الدورة: OLED ← نهاري ← ليلي)';
  // مزامنة لون شريط المتصفح/التطبيق المثبّت مع الثيم الحالي
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'oled' ? '#000000' : t === 'dark' ? '#171310' : '#f6f1e7');
}
function initTheme() {
  applyTheme(LS.getItem('gj_theme') || 'light');
}
$('btn-theme').onclick = () => {
  const cur = document.documentElement.dataset.theme;
  applyTheme(cur === 'light' ? 'dark' : cur === 'dark' ? 'oled' : 'light');
};

// زر تثبيت PWA (يظهر فقط عندما يقرر المتصفح أن التطبيق قابل للتثبيت)
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const b = $('btn-install');
  if (b) b.classList.remove('hidden');
});
{
  const bi = $('btn-install');
  if (bi) bi.onclick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch {}
    deferredPrompt = null;
    bi.classList.add('hidden');
  };
}

// ---------- الدخول: PAT بصلاحية كتابة على ريبو محدد ----------
async function validateWritePat(owner, repo, token) {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: { 'Accept': 'application/vnd.github+json', 'Authorization': `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (res.status === 401) throw new Error('PAT غير صالح أو منتهي (401)');
  if (res.status === 403) throw new Error('ممنوع (403) — تحقق من الصلاحيات أو حد المعدل');
  if (res.status === 404) throw new Error('الريبو غير موجود أو هذا الـ PAT لا يصل إليه (404)');
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const j = await res.json();
  if (j.permissions && j.permissions.push !== true) {
    throw new Error('هذا الـ PAT للقراءة فقط — يلزم صلاحية كتابة (Contents: Read and write)');
  }
  return true;
}

function showLogin() {
  $('screen-login').classList.remove('hidden');
  $('screen-app').classList.add('hidden');
  $('btn-logout').classList.add('hidden');
  setConn(false);
}

function showApp() {
  $('screen-login').classList.add('hidden');
  $('screen-app').classList.remove('hidden');
  $('btn-logout').classList.remove('hidden');
  const c = ctx();
  $('sess-info').textContent = `متصل: ${c.owner}/${c.repo} (${c.branch}) — 🔐 التشفير مفعّل • محفوظ محلياً`;
  $('f-date').value = todayISO();
  renderOutbox();
}

// اختيار الريبو من القائمة بدل إدخاله يدوياً (المالك يُستنتج تلقائياً من full_name)
async function apiAuthed(url, token) {
  const res = await fetch(url, {
    headers: { 'Accept': 'application/vnd.github+json', 'Authorization': `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (res.status === 401) throw new Error('PAT غير صالح أو منتهي (401)');
  if (res.status === 403) throw new Error('ممنوع (403) — التوكن لا يملك الصلاحية أو تجاوز حد المعدل');
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

$('btn-fetch-repos').onclick = async () => {
  const token = $('in-token').value.trim();
  if (!token) return status($('login-status'), 'الصق الـ PAT أولاً', true);
  try {
    status($('login-status'), 'جارٍ جلب المستودعات... ⏳');
    $('btn-fetch-repos').disabled = true;
    const me = await apiAuthed('https://api.github.com/user', token);
    $('whoami').textContent = `مسجل كـ: ${me.login}`;
    const repos = await apiAuthed('https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member', token);
    const writable = repos.filter(r => r.permissions && r.permissions.push);
    if (!writable.length) {
      status($('login-status'), 'لا توجد مستودعات بصلاحية كتابة لهذا التوكن. أنشئ Fine-grained token على الريبو المطلوب بصلاحية Contents: Read and write.', true);
      return;
    }
    const sel = $('in-repo-select');
    sel.innerHTML = writable.map(r => `<option value="${esc(r.full_name)}">${esc(r.full_name)} ${r.private ? '🔒' : '🌍'}</option>`).join('');
    $('repo-wrap').classList.remove('hidden');
    await fillBranches();
    $('branch-wrap').classList.remove('hidden');
    $('pwd-wrap').classList.remove('hidden');
    $('pwd-warn').classList.remove('hidden');
    $('btn-login').classList.remove('hidden');
    status($('login-status'), `وجدنا ${writable.length} مستودعاً بصلاحية كتابة ✅ — اختر واحداً ثم ادخل`);
  } catch (e) { status($('login-status'), 'فشل: ' + e.message, true); }
  finally { $('btn-fetch-repos').disabled = false; }
};

async function fillBranches() {
  const token = $('in-token').value.trim();
  const full = $('in-repo-select').value; // owner/repo
  if (!full) return;
  const [owner, repo] = full.split('/');
  try {
    const brs = await apiAuthed(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`, token);
    const names = brs.map(b => b.name);
    if (!names.length) names.push('main');
    if (!names.includes('main')) names.unshift('main');
    $('in-branch-select').innerHTML = names.map(n => `<option ${n === 'main' ? 'selected' : ''}>${esc(n)}</option>`).join('');
  } catch {
    $('in-branch-select').innerHTML = '<option selected>main</option>';
  }
}
$('in-repo-select').onchange = fillBranches;

$('btn-login').onclick = async () => {
  const token = $('in-token').value.trim();
  const full = $('in-repo-select').value;
  const branch = $('in-branch-select').value || 'main';
  const pwd = $('in-pwd').value;
  if (!token) return status($('login-status'), 'أدخل الـ PAT — لا دخول بدونه', true);
  if (!full) return status($('login-status'), 'اختر الريبو من القائمة أولاً', true);
  if (!pwd || pwd.length < 4) return status($('login-status'), 'أدخل كلمة سر التشفير (4 أحرف على الأقل) — بدونها لا يمكن فك تشفير بياناتك', true);
  const [owner, repo] = full.split('/');
  try {
    status($('login-status'), 'جارٍ التحقق من صلاحية الكتابة... ⏳');
    $('btn-login').disabled = true;
    await validateWritePat(owner, repo, token);
    SS.setItem(S.owner, owner); SS.setItem(S.repo, repo);
    SS.setItem(S.branch, branch); SS.setItem(S.token, token);
    SS.setItem(S.pwd, pwd);
    MEM.key = null; MEM.saltB64 = null;
    $('in-token').value = ''; $('in-pwd').value = '';
    status($('login-status'), 'جارٍ تجهيز مفتاح التشفير... ⏳');
    await getKey(); // يجهّز الملح + يشتق المفتاح الآن لاكتشاف الخطأ مبكراً
    status($('login-status'), 'تم التحقق ✅');
    showApp();
    await loadEntries();
    syncOutbox(true); // بعد التحميل (تحتاج sha) — ترفع ما كان منتظراً دون إنترنت
  } catch (e) { status($('login-status'), 'فشل الدخول: ' + e.message, true); setConn(false); }
  finally { $('btn-login').disabled = false; }
};

async function logout() {
  try { MEM.blobs.forEach(u => { try { URL.revokeObjectURL(u); } catch {} }); } catch {}
  [S.owner, S.repo, S.branch, S.token, S.pwd].forEach(k => SS.removeItem(k));
  try { LS.removeItem('gj_index_cache'); } catch {} // آخر نسخة محفوظة محلياً تُمسح مع الخروج
  try { LS.removeItem('gj_books_cache'); } catch {}
  await fullCacheClear().catch(() => {}); // سجلات اليوميات المحلية (المصغّرات) تُمسح أيضاً — تبقى بعد إغلاق المتصفح لا بعد الخروج
  MEM = { entries: [], sha: null, blobs: new Map(), pending: [], calCursor: new Date(), filterDate: '', filterTag: '', key: null, saltB64: null, loaded: false, open: new Set(), editing: null, editDel: new Set(), editNew: [], tab: 'journal', qedit: null, qdraft: null, books: [], booksSha: null, filterBook: '', formBooks: null, editBooks: null, bookEdit: null };
  location.reload();
}
$('btn-logout').onclick = logout;
$('btn-relogin').onclick = logout;

// ---------- GitHub API (التوكن محفوظ محلياً) ----------
async function gh(path, opts = {}) {
  const c = ctx();
  if (!c.owner || !c.repo) throw new Error('بيانات الدخول مفقودة — سجّل الدخول من جديد');
  if (!c.token) throw new Error('لا يوجد PAT محفوظ');
  const res = await ghGate(() => fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${path}`, {
    ...opts,
    headers: { 'Accept': 'application/vnd.github+json', 'Authorization': `Bearer ${c.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) },
  }));
  if (res.status === 401) { logout(); throw new Error('PAT مرفوض — سجّل الدخول من جديد'); }
  if (res.status === 403 || res.status === 429) {
    const ra = Math.min(Number(res.headers.get('retry-after') || 0) || 0, 30);
    ghPause(ra > 0 ? ra * 1000 : 8000);
    throw new Error(`حد معدّل GitHub مؤقتاً — انتظر قليلاً ثم أعد المحاولة`);
  }
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`GitHub ${res.status}: ${t.slice(0, 200)}`);
  }
  return res.json();
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// بوابة واحدة لكل طلبات GitHub: تفرض فجوة قصيرة بين أي طلبين (يجمع الطلبات المتزامنة)
// وتوقف كل شيء تلقائياً عند تحديد المعدّل — طلبات الفيديو المتتابعة كانت تُقاطع الصور معها
let _gate = Promise.resolve();
let _gatePause = 0;
function ghGate(fn) {
  const run = _gate.then(async () => {
    const wait = _gatePause - Date.now();
    if (wait > 0) await sleep(wait);
    _gatePause = Date.now() + 130;
    return fn();
  });
  _gate = run.catch(() => {});
  return run;
}
function ghPause(ms) { _gatePause = Math.max(_gatePause, Date.now() + ms); }

// جلب بايتات ملف كاملة بطلب واحد: Accept: application/vnd.github.raw يعيد البايتات
// مباشرة (حتى ~100MB) — ومع إعادة محاولة تلقائية على تحديد المعدّل الثانوي (403/429)
async function getFileBytes(path, branch) {
  const c = ctx();
  const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${path}?ref=${encodeURIComponent(branch)}`;
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const r = await ghGate(() => fetch(url, { headers: { 'Authorization': `Bearer ${c.token}`, 'Accept': 'application/vnd.github.raw' } }));
      if (r.status === 401) { logout(); throw new Error('PAT مرفوض — سجّل الدخول من جديد'); }
      if (r.status === 403 || r.status === 429) {
        const ra = Math.min(Number(r.headers.get('retry-after') || 0) || 0, 30);
        const waitMs = ra > 0 ? ra * 1000 : 2000 * (attempt + 1);
        ghPause(waitMs); // أوقف كل الطلبات لا هذا فقط
        lastErr = new Error(`حد معدّل GitHub مؤقتاً — أعيد المحاولة (${Math.round(waitMs / 1000)}ث)...`);
        await sleep(waitMs);
        continue;
      }
      if (!r.ok) throw new Error(`فشل تحميل الملف الخام (GitHub ${r.status})`);
      const buf = new Uint8Array(await r.arrayBuffer());
      const cl = Number(r.headers.get('content-length') || 0);
      if (cl && buf.length !== cl) {
        lastErr = new Error(`وصل جزء ناقص (${buf.length} من ${cl}) — أعد المحاولة`);
        await sleep(900 * (attempt + 1));
        continue;
      }
      return buf;
    } catch (err) {
      if (/PAT مرفوض|فشل تحميل/.test(err.message || '')) throw err;
      lastErr = err;
      await sleep(900 * (attempt + 1));
    }
  }
  throw lastErr || new Error('تعذّر تحميل الملف');
}

const safeName = (n) => String(n || 'file').replace(/[^\w.\-\u0600-\u06FF]+/g, '_').slice(0, 80) || 'file';

// ---------- التشفير الكامل (AES-GCM + PBKDF2) ----------
// الملح محفوظ في data/crypto.json داخل الريبو (علني، وهذا آمن)، والمفتاح يُشتق من كلمة السر المحفوظة محلياً.
const ITER = 120000;
function b64e(u8) {
  // تجميع القطع في مصفوفة ودمج واحد — أسرع بكثير من += المتكرر للملفات الكبيرة
  const parts = [];
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CH)));
  return btoa(parts.join(''));
}
function b64d(s) {
  // حلقة عادية أسرع من Uint8Array.from + دالة لكل بايت للملفات الكبيرة
  const bin = atob(String(s).replace(/\n/g, ''));
  const n = bin.length;
  const u8 = new Uint8Array(n);
  for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

async function ensureSalt() {
  if (MEM.saltB64) return MEM.saltB64;
  // نسخة محلية من الملح (علني أصلاً) تتيح التشفير حتى دون إنترنت لقائمة الانتظار
  try { const ls = LS.getItem('gj_salt'); if (ls) { MEM.saltB64 = ls; return ls; } } catch {}
  const c = ctx();
  try {
    const j = await gh(`data/crypto.json?ref=${encodeURIComponent(c.branch)}`);
    const raw = new TextDecoder().decode(b64d(j.content));
    const o = JSON.parse(raw);
    if (!o.salt) throw new Error('salt');
    MEM.saltB64 = o.salt;
    try { LS.setItem('gj_salt', o.salt); } catch {}
    return MEM.saltB64;
  } catch (e) {
    if (String(e.message).includes('404') || String(e.message).includes('salt')) {
      // أول استخدام: ولّد ملحاً جديداً وارفعه (يتطلب كتابة — متوفرة)
      const salt = crypto.getRandomValues(new Uint8Array(16));
      MEM.saltB64 = b64e(salt);
      try { LS.setItem('gj_salt', MEM.saltB64); } catch {}
      const body = { message: 'journal: init crypto salt', content: btoa(JSON.stringify({ v: 1, alg: 'PBKDF2-SHA256-AES-GCM', iter: ITER, salt: MEM.saltB64 })), branch: c.branch };
      await gh('data/crypto.json', { method: 'PUT', body: JSON.stringify(body) });
      return MEM.saltB64;
    }
    throw e;
  }
}

async function getKey() {
  if (MEM.key) return MEM.key;
  const { pwd } = ctx();
  if (!pwd) throw new Error('كلمة سر التشفير مفقودة من التخزين — سجّل الدخول من جديد');
  const saltB64 = await ensureSalt();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveKey']);
  MEM.key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64d(saltB64), iterations: ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
  return MEM.key;
}

// bytes -> IV(12) || ciphertext
async function encBytes(rawU8) {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, rawU8));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0); out.set(ct, 12);
  return out;
}
async function decBytes(blob) {
  const key = await getKey();
  const iv = blob.slice(0, 12), data = blob.slice(12);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, key, new Uint8Array(data));
  return new Uint8Array(pt);
}

// ---------- ضغط الصور قبل التشفير ----------
// الصور: تصغير لأقصى 1920px + JPEG بجودة 0.82. الفيديو الكبير (>10MB): إعادة ترميز لـ720p. الصوت الكبير (>8MB): إعادة ترميز منخفضة. الكل تلقائي.
function loadImageEl(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); };
    img.src = url;
  });
}
async function compressImage(file) {
  try {
    const img = await loadImageEl(file);
    const MAX = 1920;
    const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale >= 1 && file.size < 800 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) return { blob: file, compressed: false };
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    const type = 'image/jpeg';
    const blob = await new Promise(r => cv.toBlob(r, type, 0.82));
    if (!blob || blob.size >= file.size) return { blob: file, compressed: false };
    return { blob: new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type }), compressed: true, ext: '.jpg' };
  } catch { return { blob: file, compressed: false }; }
}

// ---------- ضغط الفيديو والصوت تلقائياً (ترميز داخلي — بلا مكتبات ولا ffmpeg) ----------
// الطريقة: تشغيل الملف محلياً وإعادة تسجيله عبر MediaRecorder (فيديو 720p + صوت منخفض).
// يعمل بسرعة التشغيل (فيديو دقيقتين ≈ دقيقتان) مع نسبة تقدم. عند الفشل يُرفع الأصل كما هو.
function pickMime(cands) {
  try {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    return cands.find(c => { try { return MediaRecorder.isTypeSupported(c); } catch { return false; } }) || '';
  } catch { return ''; }
}
function loadMediaEl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('video'); // عنصر فيديو يشغّل الصوت أيضاً لالتقاط مساره
    el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = url;
    const timer = setTimeout(() => reject(new Error('timeout')), 25000);
    el.onloadedmetadata = () => { clearTimeout(timer); resolve({ el, url }); };
    el.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); reject(new Error('bad-media')); };
  });
}
async function transcodeMedia(file, opt, prog, label) {
  // opt: {video:bool, W,H,vbps,abps,mimes}
  let url = null, actx = null, raf = 0, drawing = false;
  try {
    const got = await loadMediaEl(file);
    const v = got.el; url = got.url;
    const dur = v.duration;
    if (!dur || !isFinite(dur) || dur <= 0) throw new Error('no-duration');
    if (dur > 20 * 60) throw new Error('too-long'); // أطول من 20 دقيقة: المعالجة أطول من المعقول
    const mime = pickMime(opt.mimes);
    if (!mime) throw new Error('no-recorder');
    const ext = mime.includes('mp4') ? '.mp4' : '.webm';
    const tracks = [];
    if (opt.video) {
      const canvas = document.createElement('canvas');
      canvas.width = opt.W; canvas.height = opt.H;
      const g = canvas.getContext('2d');
      drawing = true;
      const draw = () => { if (!drawing) return; try { g.drawImage(v, 0, 0, opt.W, opt.H); } catch {} raf = requestAnimationFrame(draw); };
      draw();
      tracks.push(...canvas.captureStream(30).getVideoTracks());
    }
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') { try { await actx.resume(); } catch {} }
      const src = actx.createMediaElementSource(v);
      const dst = actx.createMediaStreamDestination();
      src.connect(dst); // الصوت يُلتقط هنا (كتم العنصر لا يمنع الالتقاط)
      tracks.push(...dst.stream.getAudioTracks());
    } catch {}
    if (!tracks.length) throw new Error('no-tracks');
    const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, ...(opt.vbps ? { videoBitsPerSecond: opt.vbps } : {}), ...(opt.abps ? { audioBitsPerSecond: opt.abps } : {}) });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const finished = new Promise((res, rej) => { rec.onerror = () => rej(new Error('rec')); rec.onstop = res; });
    const onTime = () => { try { prog(`${label} ضغط تلقائي... ${Math.min(99, Math.round((v.currentTime / dur) * 100))}% ⏳ (لا تغلق الصفحة)`); } catch {} };
    v.addEventListener('timeupdate', onTime);
    rec.start(1000);
    await v.play();
    await new Promise((res) => { v.onended = res; v.onerror = res; });
    drawing = false; try { cancelAnimationFrame(raf); } catch {}
    try { if (rec.state !== 'inactive') rec.stop(); } catch {}
    await finished;
    try { actx && actx.close(); } catch {}
    URL.revokeObjectURL(url); url = null;
    const type = mime.split(';')[0];
    const out = new File([new Blob(chunks, { type })], (file.name || 'media').replace(/\.\w+$/, '') + ext, { type });
    if (!out.size || out.size >= file.size) return { blob: file, compressed: false };
    return { blob: out, compressed: true, ext, note: ` (ضُغط تلقائياً من ${(file.size / 1048576).toFixed(1)} إلى ${(out.size / 1048576).toFixed(1)}MB)` };
  } catch {
    drawing = false;
    try { cancelAnimationFrame(raf); } catch {}
    try { actx && actx.close(); } catch {}
    if (url) { try { URL.revokeObjectURL(url); } catch {} }
    return { blob: file, compressed: false };
  }
}
async function compressVideoAuto(file, prog, label) {
  let probe = null;
  try {
    const got = await loadMediaEl(file);
    probe = { w: got.el.videoWidth || 1280, h: got.el.videoHeight || 720, dur: got.el.duration || 0 };
    URL.revokeObjectURL(got.url);
  } catch { return { blob: file, compressed: false }; }
  if (!probe.dur || !isFinite(probe.dur)) return { blob: file, compressed: false };
  const avgKbps = (file.size * 8) / probe.dur / 1000;
  // صغير وفعال أصلاً؟ تخطَّ المعالجة كلها — الرفع المباشر أسرع ولا فائدة تُذكر من إعادة الترميز
  if (file.size <= 25 * 1048576 && avgKbps <= 1200) return { blob: file, compressed: false };
  // الطويل (>8 دقائق): 480p — نصف العمل تقريباً مقابل فرق جودة صغير على الهاتف
  const maxD = probe.dur > 8 * 60 ? 854 : 1280;
  const sc = Math.min(1, maxD / Math.max(probe.w, probe.h));
  const W = Math.max(2, Math.round(probe.w * sc / 2) * 2), H = Math.max(2, Math.round(probe.h * sc / 2) * 2);
  const targetBytes = Math.min(file.size * 0.5, 25 * 1048576);
  const vbps = Math.max(400000, Math.min(2500000, Math.floor((targetBytes * 8) / probe.dur)));
  // mp4/H.264 أولاً: ترميز عتاد (Hardware) في معظم الهواتف — أسرع بمرات من VP9 البرمجي
  return transcodeMedia(file, { video: true, W, H, vbps, abps: 64000, mimes: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] }, prog, label);
}
async function compressAudioAuto(file, prog, label) {
  let dur = 0;
  try { dur = await getMediaDuration(file); } catch {}
  if (dur && isFinite(dur)) {
    const avgKbps = (file.size * 8) / dur / 1000;
    if (avgKbps <= 128) return { blob: file, compressed: false }; // مضغوط بكفاءة أصلاً — لا تضيّع وقت المعالجة
    if (dur > 30 * 60) return { blob: file, compressed: false };   // أطول من 30 دقيقة: المعالجة أطول من المعقول
  }
  return transcodeMedia(file, { video: false, abps: 96000, mimes: ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'] }, prog, label);
}

// ---------- مصغّرات العرض (بدون تحميل الملف الكامل) ----------
// تُولّد وقت الرفع وتُخزن داخل اليومية (المشفرة أصلاً)، فتظهر القائمة فوراً بدون أي جلبة.
// الملف الكامل (خاصة الفيديو) لا يُحمّل إلا عند الضغط على مصغّره.
function fmtSize(b) {
  if (b == null) return '';
  return b > 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB';
}
function fmtDur(s) {
  if (!s || !isFinite(s)) return '';
  s = Math.round(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
async function makeImageThumb(blob) {
  try {
    const img = await loadImageEl(blob);
    const MAX = 320;
    const sc = Math.min(1, MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    const tb = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.7));
    if (!tb) return null;
    return { b64: b64e(new Uint8Array(await tb.arrayBuffer())), w, h };
  } catch { return null; }
}
function makeVideoThumb(file) {
  // إطار واحد صغير (أول نصف ثانية) + المدة — بدون تحميل لاحق، الملف محلي هنا
  return new Promise((resolve) => {
    let settled = false;
    const url = URL.createObjectURL(file);
    const done = (v) => { if (!settled) { settled = true; clearTimeout(timer); URL.revokeObjectURL(url); resolve(v); } };
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const timer = setTimeout(() => done(null), 15000);
    v.onerror = () => done(null);
    v.onloadeddata = () => {
      const dur = v.duration || 0;
      const grab = () => {
        try {
          const vw = v.videoWidth || 320, vh = v.videoHeight || 180;
          const sc = Math.min(1, 320 / Math.max(vw, vh));
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(vw * sc)); cv.height = Math.max(1, Math.round(vh * sc));
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
          cv.toBlob(async (b) => {
            if (!b) return done({ b64: null, w: 0, h: 0, dur });
            done({ b64: b64e(new Uint8Array(await b.arrayBuffer())), w: cv.width, h: cv.height, dur });
          }, 'image/jpeg', 0.7);
        } catch { done({ b64: null, w: 0, h: 0, dur }); }
      };
      try {
        const t = dur && isFinite(dur) ? Math.min(0.5, dur / 2) : 0;
        if (t > 0) { v.onseeked = grab; v.currentTime = t; }
        else grab();
      } catch { grab(); }
    };
  });
}
function getMediaDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
    el.preload = 'metadata'; el.src = url;
    const timer = setTimeout(() => { URL.revokeObjectURL(url); resolve(0); }, 10000);
    el.onloadedmetadata = () => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(el.duration || 0); };
    el.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(0); };
  });
}

// ---------- اليوميات: فهرس خفيف + ملف مستقل لكل يومية ----------
// data/index.json = ملخص كل اليوميات (عنوان/نص/تاريخ/مزاج/عداد مرفقات) — يُعاد كتابته كاملاً في كل حفظ
//   لكنه خفيف جداً (لا مصغّرات base64 ولا مسارات ملفات) → صغير حتى مع آلاف اليوميات.
// data/entries/<id>.json = السجل الكامل ليومية واحدة (بما فيها المرفقات) — يُكتب عند تغييرها فقط.
// لماذا الفصل؟ الملف الموحّد القديم كان يُعاد تشفيره ورفعه كاملاً مع أي تعديل بسيط — مع كثرة
// اليوميات يكبر ويبطئ ويُعطَل على ضعف الإنترنت. التقسيم يعزل كل يومية: حفظ صغير وسريع ومتين.
// شكل كل ملف مشفّر: {"v":1,"iv":"...","data":"..."} حيث data = AES-GCM-256(JSON).
async function encJSON(obj) {
  const key = await getKey();
  const json = JSON.stringify(obj);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)));
  return JSON.stringify({ v: 1, alg: 'AES-GCM-256-PBKDF2', iv: b64e(iv), data: b64e(ct) });
}
async function decJSON(str) {
  let parsed;
  try { parsed = JSON.parse(str); } catch { throw new Error('ملف اليوميات تالف'); }
  if (Array.isArray(parsed)) return parsed; // بيانات قديمة غير مشفرة (قبل التشفير)
  if (parsed && parsed.v === 1 && parsed.iv && parsed.data) {
    try {
      const key = await getKey();
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(parsed.iv) }, key, b64d(parsed.data));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch { throw new Error('تعذّر فك التشفير — كلمة السر خاطئة أو البيانات مشفرة بكلمة أخرى'); }
  }
  throw new Error('ملف اليوميات بصيغة غير معروفة');
}

function computeCounts(e) {
  const files = [...(e.bundle?.files || []), ...(e.attachments || [])];
  const counts = { image: 0, video: 0, audio: 0 };
  for (const f of files) if (counts[f.kind] !== undefined) counts[f.kind]++;
  return counts;
}
// الشكل الخفيف المحفوظ في الفهرس — يُشتق من اليومية إن كانت مرفقاتها محملة، وإلا يحتفظ بعداداتها الجاهزة
function toIndexEntry(e) {
  const loaded = e.attachments !== undefined;
  return {
    id: e.id, date: e.date, title: e.title, text: e.text, mood: e.mood,
    createdAt: e.createdAt, updatedAt: e.updatedAt,
    counts: loaded ? computeCounts(e) : (e.counts || { image: 0, video: 0, audio: 0 }),
    hasBundle: e.bundle ? true : !!e.hasBundle,
  };
}

// كتابة ملف يومية واحدة — isNew: ملف جديد (بلا sha)؛ وإلا يُجلب sha الحالي أولاً (GitHub يتطلبها للتحديث)
async function putEntryFile(id, entryObj, msg, isNew) {
  const c = ctx();
  const wrapper = await encJSON(entryObj);
  const body = { message: msg, content: b64e(new TextEncoder().encode(wrapper)), branch: c.branch };
  if (!isNew) {
    try { const meta = await gh(`data/entries/${id}.json?ref=${encodeURIComponent(c.branch)}`); body.sha = meta.sha; }
    catch (err) { if (!String(err.message).includes('404')) throw err; } // غير موجود بعد → إنشاء بلا sha
  }
  const j = await gh(`data/entries/${id}.json`, { method: 'PUT', body: JSON.stringify(body) });
  return j.content.sha;
}

// كتابة الفهرس كاملاً — عبر toIndexEntry فلا يحمل المحفوظ في الذاكرة مرفقات ولا مصغّرات
async function persistIndex(msg) {
  const c = ctx();
  const wrapper = await encJSON(MEM.entries.map(toIndexEntry));
  const content = b64e(new TextEncoder().encode(wrapper));
  const put = async () => {
    const body = { message: msg, content, branch: c.branch };
    if (MEM.sha) body.sha = MEM.sha;
    return gh('data/index.json', { method: 'PUT', body: JSON.stringify(body) });
  };
  try {
    const j = await put();
    MEM.sha = j.content.sha;
    cacheIndex(wrapper); // الكاش يتبع آخر حفظ فعلي
  } catch (err) {
    if (!/GitHub (409|422)/.test(err.message || '')) throw err;
    // تعارض sha (جهاز آخر سبقك) — حدّث الـ sha وأعد المحاولة مرة واحدة
    try { const meta = await gh(`data/index.json?ref=${encodeURIComponent(c.branch)}`); MEM.sha = meta.sha; }
    catch (e2) { if (!String(e2.message).includes('404')) throw err; }
    const j = await put();
    MEM.sha = j.content.sha;
    cacheIndex(wrapper);
  }
}

// جلب السجل الكامل ليومية (مرفقاتها) عند فتحها فقط — الفهرس لا يحملها
// أولوية العرض: كاش محلي مطابق لآخر تحديث (إن كان «سجلات ومصغّرات الوسائط» مفعّلاً) → بلا شبكة إطلاقاً؛
// وإلا الشبكة ثم التخزين مرة واحدة. ودون إنترنت تُستخدم النسخة المحفوظة وإن كانت أقدم.
async function ensureFull(e) {
  if (!e || e.attachments !== undefined) return e;
  if (stOn('gj_st_media')) {
    const upd = e.updatedAt || e.createdAt || '';
    const hit = await fullCacheGet(e.id);
    if (hit && (hit.upd === upd || !navigator.onLine)) {
      e.attachments = hit.attachments;
      e.bundle = hit.bundle || undefined;
      return e;
    }
  }
  const c = ctx();
  const cs = e.counts || {};
  if (!(cs.image || cs.video || cs.audio) && !e.hasBundle && !e.bundle) { e.attachments = []; return e; } // بلا مرفقات → بلا طلب
  const j = await (async () => {
    try { return await gh(`data/entries/${e.id}.json?ref=${encodeURIComponent(c.branch)}`); }
    catch (err) {
      if (String(err.message).includes('404')) { e.attachments = []; return null; } // ملف مفقود — نكمل بنص سليم بدل تعليق
      throw err;
    }
  })();
  if (!j) return e;
  const parsed = await decJSON(new TextDecoder().decode(b64d(j.content)));
  e.attachments = (parsed && parsed.attachments) || [];
  e.bundle = (parsed && parsed.bundle) || undefined;
  fullCachePut(e); // غير منتظَر — لا يبطئ العرض
  return e;
}

// كاش محلي للفهرس — الحاوية نفسها كما هي (مشفّرة) لا نص صريح، ومشتقة بكلمة السر نفسها.
// الغرض: أن تظهر القائمة والوسوم والتقويم والبحث دون إنترنت (آخر نسخة محفوظة على هذا الجهاز).
// لا نخزّن شيئاً في اللحظة غير الضروري: الفهرس فقط — والملفات تبقى كما كانت (API أو لا شيء).
function cacheRepoKey() { const c = ctx(); return `${c.owner}/${c.repo}`; }
// مفاتيح «تخزين دون إنترنت» في الإعدادات — كل عنصر على حدة، والافتراضي مفعّل ('0' = مُعطَّل)
function stOn(k) { try { return LS.getItem(k) !== '0'; } catch { return true; } }
function cacheIndex(wrapperStr) {
  if (!stOn('gj_st_index')) return; // مُعطَّل من الإعدادات — لا كتابة ولا كاش
  try { LS.setItem('gj_index_cache', JSON.stringify({ repo: cacheRepoKey(), s: wrapperStr })); }
  catch { try { LS.removeItem('gj_index_cache'); } catch {} } // تجاوز حصة localStorage → نفضّل بلا كاش
}
async function loadCachedIndex() {
  let o;
  try { o = JSON.parse(LS.getItem('gj_index_cache') || 'null'); } catch { return false; }
  if (!o || !o.s || o.repo !== cacheRepoKey()) return false; // دفعة ريبو مختلف → لا نعرض محتوى الغير
  try {
    const arr = await decJSON(o.s);
    if (!Array.isArray(arr) || !arr.length) return false;
    MEM.entries = arr.map(x => ({ ...x, attachments: undefined, bundle: undefined }));
    return true;
  } catch { return false; } // ملح مختلف أو ملف تالف → لا نعرض بيانات خاطئة
}

// ---------- كاش سجلات اليوميات الكاملة (IndexedDB، مشفّر) — مصغّرات بلا إعادة تحميل ----------
// الغرض: بعد أول عرض لليومية تُخزَّن مرفقاتها (بمصغّراتها) مرة واحدة — فلا تُعاد مع كل تحديث،
// وتعمل في المعرض دون إنترنت. المطابقة بـ updatedAt من الفهرس: إن تغيّت اليومية في الريبو → جلب جديد.
async function fullCacheGet(id) {
  try {
    const db = await idb();
    const rec = await new Promise((res, rej) => {
      const tx = db.transaction('fulls', 'readonly');
      const rq = tx.objectStore('fulls').get(id);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => rej(rq.error);
      tx.oncomplete = () => db.close();
    });
    if (!rec || rec.repo !== cacheRepoKey()) return null; // ريبو مختلف → لا نعرض بيانات الغير
    const o = await decJSON(rec.s);
    if (!o) return null;
    return { upd: rec.upd || '', attachments: o.attachments || [], bundle: o.bundle || undefined };
  } catch { return null; }
}
async function fullCachePut(e) {
  if (!stOn('gj_st_media') || !e || e.attachments === undefined) return; // مُعطَّل → لا كتابة
  try {
    const wrapper = await encJSON({ attachments: e.attachments, bundle: e.bundle || null });
    const db = await idb();
    await new Promise((res, rej) => {
      const tx = db.transaction('fulls', 'readwrite');
      tx.objectStore('fulls').put({ id: e.id, repo: cacheRepoKey(), upd: e.updatedAt || e.createdAt || '', s: wrapper });
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    });
  } catch { /* الكاش تحسين لا شرط — فشله لا يمنع العرض */ }
}
async function fullCacheDel(id) {
  try {
    const db = await idb();
    await new Promise((res, rej) => {
      const tx = db.transaction('fulls', 'readwrite');
      tx.objectStore('fulls').delete(id);
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    });
  } catch {}
}
async function fullCacheClear() {
  try {
    const db = await idb();
    await new Promise((res, rej) => {
      const tx = db.transaction('fulls', 'readwrite');
      tx.objectStore('fulls').clear();
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    });
  } catch {}
}

// ---------- الكتب: حاويات تجمع يومياتها بقواعد (data/books.json — مشفّر) ----------
// شكل الكتاب: { id, name, desc?, tag?, from?, to?, manual?: [entryIds] }
// الانضمام بمنطق «أو»: وسم مطابق أو تاريخ داخل النطاق أو تعيين يدوي — ويومية قد تنضم لعدة كتب.
// لا يُكتب شيء داخل ملفات اليوميات: كل شيء هنا → تغيير القواعد فوري وبلا إعادة حفظ أي يومية.
function normalizeBook(b) { return { ...b, manual: Array.isArray(b.manual) ? b.manual : [] }; }
function inDateRange(b, date) {
  if (!b.from && !b.to) return false;
  if (!date) return false;
  if (b.from && date < b.from) return false;
  if (b.to && date > b.to) return false;
  return true;
}
function bookHasEntry(b, e) {
  if (!b || !e) return false;
  if ((b.manual || []).includes(e.id)) return true;
  if (b.tag && entryTags(e).includes(b.tag)) return true;
  return inDateRange(b, e.date);
}
// عضوية القواعد فقط (بلا اليدوي) — لعرض «عضو تلقائياً» في نماذج التعديل
function bookRuleMember(b, e) {
  if (!b || !e) return false;
  if (b.tag && entryTags(e).includes(b.tag)) return true;
  return inDateRange(b, e.date);
}
function bookEntries(b) { return MEM.entries.filter(e => bookHasEntry(b, e)); }
function bookStats(b) {
  const dates = bookEntries(b).map(e => e.date).filter(Boolean).sort();
  return { n: dates.length, from: dates[0] || '', to: dates[dates.length - 1] || '' };
}
function cacheBooks(wrapperStr) {
  if (!stOn('gj_st_books')) return; // مُعطَّل من الإعدادات — لا كتابة ولا كاش
  try { LS.setItem('gj_books_cache', JSON.stringify({ repo: cacheRepoKey(), s: wrapperStr })); }
  catch { try { LS.removeItem('gj_books_cache'); } catch {} }
}
async function loadCachedBooks() {
  let o;
  try { o = JSON.parse(LS.getItem('gj_books_cache') || 'null'); } catch { return false; }
  if (!o || !o.s || o.repo !== cacheRepoKey()) return false;
  try {
    const arr = await decJSON(o.s);
    if (!Array.isArray(arr)) return false;
    MEM.books = arr.map(normalizeBook);
    return true;
  } catch { return false; }
}
async function loadBooks() {
  const c = ctx();
  try {
    const j = await gh(`data/books.json?ref=${encodeURIComponent(c.branch)}`);
    MEM.booksSha = j.sha;
    const raw = new TextDecoder().decode(b64d(j.content));
    const arr = await decJSON(raw);
    MEM.books = (Array.isArray(arr) ? arr : []).map(normalizeBook);
    cacheBooks(raw);
  } catch (e) {
    MEM.booksSha = null;
    if (String(e.message).includes('404')) { MEM.books = []; return; } // أول استخدام — لا كتب بعد
    await loadCachedBooks().catch(() => {}); // خطأ شبكة/معدل — الكاش المحلي يعوض إن وُجد
  }
}
async function persistBooks(msg) {
  const c = ctx();
  const wrapper = await encJSON(MEM.books);
  const content = b64e(new TextEncoder().encode(wrapper));
  const put = async () => {
    const body = { message: msg, content, branch: c.branch };
    if (MEM.booksSha) body.sha = MEM.booksSha;
    return gh('data/books.json', { method: 'PUT', body: JSON.stringify(body) });
  };
  try {
    const j = await put();
    MEM.booksSha = j.content.sha;
    cacheBooks(wrapper);
  } catch (err) {
    if (!/GitHub (409|422)/.test(err.message || '')) throw err; // تعارض sha (جهاز آخر سبقك) — sha جديد ثم إعادة مرة واحدة
    try { const meta = await gh(`data/books.json?ref=${encodeURIComponent(c.branch)}`); MEM.booksSha = meta.sha; }
    catch (e2) { if (!String(e2.message).includes('404')) throw err; }
    const j = await put();
    MEM.booksSha = j.content.sha;
    cacheBooks(wrapper);
  }
}

async function loadEntries() {
  const c = ctx();
  try {
    const j = await gh(`data/index.json?ref=${encodeURIComponent(c.branch)}`);
    MEM.sha = j.sha;
    const raw = new TextDecoder().decode(b64d(j.content));
    const arr = await decJSON(raw);
    cacheIndex(raw); // آخر نسخة سليمة → لتعمل بدون إنترنت
    MEM.entries = (Array.isArray(arr) ? arr : []).map(x => ({ ...x, attachments: undefined, bundle: undefined }));
    setConn(true);
  } catch (e) {
    if (String(e.message).includes('404')) {
      // لا فهرس بعد — جرّب الملف القديم الموحّد ورحّله (مرة واحدة وبانتظار اكتمالها)
      const ok = await migrateLegacy();
      if (!ok) { MEM.entries = []; MEM.sha = null; setConn(true); }
    } else { setConn(false); throw e; }
  }
  // يوميات كانت مفتوحة قبل التحديث: أعد جلب مرفقاتها (بدونها يبقى مؤشر التحميل)
  if (MEM.open.size) {
    await Promise.all([...MEM.open].map(id => {
      const e = MEM.entries.find(x => x.id === id);
      return e ? ensureFull(e).catch(() => {}) : null;
    }));
  }
  await loadBooks().catch(() => {}); // الكتب — فشلها لا يمنع عرض اليوميات
  MEM.loaded = true;
  renderAll();
}

// ترحيل الملف القديم data/entries.json → فهرس + ملف لكل يومية (مرة واحدة، وبانتظارها كي لا يُكتب
// فهرس يشير ليوميات بلا ملفات كاملة)
async function migrateLegacy() {
  const c = ctx();
  let arr;
  try {
    const j = await gh(`data/entries.json?ref=${encodeURIComponent(c.branch)}`);
    arr = await decJSON(new TextDecoder().decode(b64d(j.content)));
  } catch (e) { if (String(e.message).includes('404')) return false; throw e; }
  if (!Array.isArray(arr)) return false;
  for (const e of arr) {
    try { await putEntryFile(e.id, e, `journal: migrate ${e.id}`, true); }
    catch (err) { if (!/GitHub 422/.test(err.message || '')) throw err; } // موجود من محاولة سابقة — محتواه نفسه
  }
  MEM.entries = arr;
  MEM.sha = null;
  await persistIndex('journal: migrate to per-entry files');
  try { await delPath('data/entries.json', c.branch); } catch { /* حذف الملف القديم غير مصيري — الفهرس يُقرأ أولاً */ }
  return true;
}

function addFiles(list) {
  for (const f of list) {
    MEM.pending.push({ uid: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file: f, name: f.name, note: '' });
  }
  renderPending();
}
$('f-files').onchange = () => { addFiles($('f-files').files); $('f-files').value = ''; };

// أزرار رفع مخصصة وواضحة: كل زر يفتح الاختيار على نوعه مباشرة (خاصة الصوت 🔊)
function pickAs(accept) {
  const i = $('f-files');
  i.accept = accept;
  i.click();
  setTimeout(() => { i.accept = 'image/*,video/*,audio/*'; }, 2000);
}
{
  const pa = $('btn-pick-audio'), pi = $('btn-pick-image'), pv = $('btn-pick-video');
  if (pa) pa.onclick = () => pickAs('audio/*');
  if (pi) pi.onclick = () => pickAs('image/*');
  if (pv) pv.onclick = () => pickAs('video/*');
}

// سحب وإفلات عدة ملفات دفعة واحدة (سطح المكتب) — على الهاتف: حدّد عدة عناصر من المعرض مباشرة
{
  const dz = $('entry-card');
  if (dz) {
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag-over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag-over'); }));
    dz.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
  }
}
function renderPending() {
  const ac = $('att-count');
  if (ac) ac.textContent = MEM.pending.length ? `— المرفق الآن: ${MEM.pending.length} ملفات` : '';
  $('pending-files').innerHTML = MEM.pending.map((it, i) => {
    const f = it.file;
    return `<div class="pend-row">
      <div class="pend-top"><span class="chip">📎 ${esc(f.name)} (${(f.size / 1024 / 1024).toFixed(1)}MB)</span><a href="#" data-rm="${i}">✕</a></div>
      <input data-nm="${i}" placeholder="✏️ اسم العرض (اختياري — يظهر بدل اسم الملف)" value="${esc(it.name)}" />
      <input data-nt="${i}" placeholder="📝 ملاحظة على هذا الملف (اختياري)" value="${esc(it.note)}" />
    </div>`;
  }).join('');
  $('pending-files').querySelectorAll('[data-rm]').forEach(a => a.onclick = (e) => { e.preventDefault(); MEM.pending.splice(+a.dataset.rm, 1); renderPending(); });
  $('pending-files').querySelectorAll('[data-nm]').forEach(inp => inp.oninput = () => { MEM.pending[+inp.dataset.nm].name = inp.value; });
  $('pending-files').querySelectorAll('[data-nt]').forEach(inp => inp.oninput = () => { MEM.pending[+inp.dataset.nt].note = inp.value; });
}

// تجهيز الملفات (ضغط + مصغّر + بايتات + مسار ثابت) — مشترك بين الحفظ المباشر وقائمة الانتظار
async function prepareItems(items, date, prog) {
  const prepared = [];
  let totalRaw = 0, fi = 0;
  for (const it of items) {
    fi++;
    const f = it.file;
    let disp = ((it.name || f.name) + '').trim() || f.name;
    const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : 'audio';
    let upFile = f, compNote = '';
    if (kind === 'image') {
      prog(`ضغط الصورة ${fi}/${items.length}... 🗜️`);
      const r = await compressImage(f);
      upFile = r.blob;
      if (r.compressed) { compNote = ` (ضُغطت من ${(f.size / 1048576).toFixed(1)} إلى ${(upFile.size / 1048576).toFixed(1)}MB)`; disp = disp.replace(/\.\w+$/, '') + '.jpg'; }
    } else if (kind === 'video' && f.size > 10 * 1048576) {
      // فيديو كبير: إعادة ترميز تلقائية لـ720p — أنت لا تفعل شيئاً
      const r = await compressVideoAuto(f, prog, `🎬 ${fi}/${items.length}`);
      upFile = r.blob;
      if (r.compressed) { compNote = r.note || ''; if (r.ext) disp = disp.replace(/\.\w+$/, '') + r.ext; }
    } else if (kind === 'audio' && f.size > 8 * 1048576) {
      // صوت كبير: إعادة ترميز تلقائية منخفضة — أنت لا تفعل شيئاً
      const r = await compressAudioAuto(f, prog, `🔊 ${fi}/${items.length}`);
      upFile = r.blob;
      if (r.compressed) { compNote = r.note || ''; if (r.ext) disp = disp.replace(/\.\w+$/, '') + r.ext; }
    }
    if (upFile.size > 500 * 1048576) throw new Error(`الملف "${disp}" أكبر من 500MB — ذاكرة المتصفح لا تستوعبه. قسّمه لأجزاء أصغر.`);
    const bytes = new Uint8Array(await upFile.arrayBuffer());
    totalRaw += bytes.length;
    let thumb = null, tw = 0, th = 0, dur = 0;
    try {
      if (kind === 'image') {
        prog(`مصغّر الصورة ${fi}/${items.length}... 🖼️`);
        const t = await makeImageThumb(upFile);
        if (t) { thumb = t.b64; tw = t.w; th = t.h; }
      } else if (kind === 'video') {
        prog(`مصغّر الفيديو ${fi}/${items.length}... 🎬`);
        const t = await makeVideoThumb(upFile);
        if (t) { thumb = t.b64; tw = t.w || 0; th = t.h || 0; dur = t.dur || 0; }
        if (!dur) dur = await getMediaDuration(upFile);
      } else {
        dur = await getMediaDuration(upFile);
      }
    } catch { /* المصغّر اختياري — يُعرض زر تحميل بدلاً منه */ }
    prepared.push({ src: disp, kind, mime: upFile.type || 'application/octet-stream', bytes, url: URL.createObjectURL(upFile), compNote, note: ((it.note || '') + '').trim(), thumb, tw, th, dur, path: `media/${date}/${Date.now()}_${fi}_${safeName(disp)}.enc` });
  }
  if (totalRaw > 800 * 1048576) throw new Error('مجموع الملفات أكبر من 800MB — وزّعها على أكثر من يومية.');
  return prepared;
}

// ---------- الرفع المجمّع: ملف واحد أو مجزأ لقطع (للملفات الضخمة بلا حد من التطبيق) ----------
// سقف GitHub الصلب: ~100MB للملف الواحد عبر API + ~1GB لحجم الموقع — لذلك الملفات الكبيرة
// تُقسّم لقطع 20MB (كل قطعة مشفرة بـIV مستقل) وتُجمّع عند العرض. سقف الأمان الوحيد: 500MB لذاكرة الجهاز.
const CHUNK = 20 * 1048576, SINGLE_MAX = 40 * 1048576;
async function existsPath(path, branch) {
  try { await gh(`${path}?ref=${encodeURIComponent(branch)}`); return true; }
  catch (err) { if (String(err.message).includes('404')) return false; throw err; }
}
async function putPath(path, u8, branch, msg) {
  await gh(path, { method: 'PUT', body: JSON.stringify({ message: msg || `journal: add ${path}`, content: b64e(u8), branch }) });
}
// حذف ملف من الريبو عبر contents API (يحتاج sha من GET أولاً) — الملف غير موجود يُتخطى بصمت
async function delPath(path, branch) {
  const j = await gh(`${path}?ref=${encodeURIComponent(branch)}`);
  await gh(path, { method: 'DELETE', body: JSON.stringify({ message: `journal: delete ${path}`, sha: j.sha, branch }) });
}
// جمع كل مسارات ملفات اليومية (حزمة + مرفقات + قطع مجزّأة) — كي تُحذف من الريبو كلها
function entryFilePaths(e) {
  const paths = [];
  if (e.bundle?.path) paths.push(e.bundle.path);
  for (const a of e.attachments || []) {
    if (a.chunked && a.parts?.length) paths.push(...a.parts);
    else if (a.path) paths.push(a.path);
  }
  return [...new Set(paths)];
}
// p: {path, src, kind, mime, thumb, tw, th, dur, note, compNote} + rawU8 — يعيد وصف المرفق
async function uploadPayload(p, rawU8, c, prog, idx, total) {
  const tag = total > 1 ? `${idx}/${total}: ` : '';
  const meta = { path: p.path, kind: p.kind, name: p.src, size: rawU8.length, enc: true, mime: p.mime, thumb: p.thumb, tw: p.tw, th: p.th, dur: p.dur, note: p.note };
  if (rawU8.length <= SINGLE_MAX) {
    if (await existsPath(p.path, c.branch)) {
      prog(`تخطي ${tag}${p.src} (مرفوع سابقاً) ✅`);
    } else {
      prog(`تشفير ورفع ${tag}${p.src}${p.compNote || ''} 🔐`);
      await putPath(p.path, await encBytes(rawU8), c.branch);
    }
    return meta;
  }
  const prefix = p.path.replace(/\.enc$/, '');
  const n = Math.ceil(rawU8.length / CHUNK);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const pp = `${prefix}.part${String(i + 1).padStart(3, '0')}.enc`;
    parts.push(pp);
    if (await existsPath(pp, c.branch)) { prog(`تخطي قطعة ${i + 1}/${n} من ${p.src} ✅`); continue; }
    prog(`رفع قطعة ${i + 1}/${n} من ${p.src}... 🧩`);
    await putPath(pp, await encBytes(rawU8.subarray(i * CHUNK, Math.min(rawU8.length, (i + 1) * CHUNK))), c.branch, `journal: part ${i + 1}/${n} ${pp}`);
  }
  meta.chunked = true;
  meta.parts = parts;
  return meta;
}

// رفع المعدّ (يتخطى الموجود — للاستئناف) ويعيد بيانات المرفقات — مشترك بين المباشر والمزامنة
async function uploadPrepared(prepared, c, prog) {
  const atts = [];
  let ui = 0;
  for (const p of prepared) {
    ui++;
    atts.push(await uploadPayload(p, p.bytes, c, prog, ui, prepared.length));
    cacheBlob(p.path, p.url); // مؤقت فقط — يُزال من الذاكرة فور نجاح الحفظ
  }
  return atts;
}

function clearEntryForm() {
  $('f-title').value = $('f-text').value = '';
  MEM.pending = []; MEM.blobs.delete('__rec'); MEM.formBooks = null;
  try { const rp = $('rec-preview'); if (rp.src && rp.src.startsWith('blob:')) URL.revokeObjectURL(rp.src); rp.removeAttribute('src'); } catch {}
  $('rec-preview').classList.add('hidden');
  renderPending();
}

$('btn-save-entry').onclick = async () => {
  const title = $('f-title').value.trim(), text = $('f-text').value.trim();
  const date = $('f-date').value || todayISO();
  if (!title && !text && MEM.pending.length === 0 && !MEM.blobs.has('__rec')) return alert('اكتب شيئاً أو أرفق ملفاً أولاً');
  if (MEM.pending.some(p => p.file.size > 500 * 1024 * 1024)) return alert('ملف أكبر من 500MB — المتصفح لا يستطيع معالجته. قسّمه أولاً.');
  const prog = (m) => status($('save-status'), m);
  try {
    const c = ctx();
    if (!c.pwd) throw new Error('كلمة سر التشفير مفقودة — سجّل الدخول من جديد');
    uploading = true;
    const items = [...MEM.pending];
    const recBlob = MEM.blobs.get('__rec');
    if (recBlob) items.push({ uid: 'rec' + Date.now(), file: new File([recBlob], `voice_${Date.now()}.webm`, { type: recBlob.type || 'audio/webm' }), name: '🎙️ تسجيل صوتي', note: '' });
    const mood = $('f-mood').value;

    // دون إنترنت: حفظ محلي في قائمة الانتظار (IndexedDB) والرفع تلقائياً عند عودته
    if (!navigator.onLine) {
      prog('لا إنترنت — تجهيز وحفظ محلياً... 📥');
      const prepared = await prepareItems(items, date, prog);
      // تُخزن خاماً دائماً هنا (التشفير لحظة الرفع — يدعم التجزئة للضخم)، والمصغّرات جاهزة للعرض المحلي
      const files = [];
      for (const p of prepared) {
        files.push({ path: p.path, src: p.src, kind: p.kind, mime: p.mime, size: p.bytes.length, thumb: p.thumb, tw: p.tw, th: p.th, dur: p.dur, note: p.note, blob: new Blob([p.bytes], { type: 'application/octet-stream' }), enc: false });
        try { URL.revokeObjectURL(p.url); } catch {}
      }
      await outboxPut({ id: 'q' + Date.now(), date, title: title || '(بدون عنوان)', text: text || '', mood, createdAt: new Date().toISOString(), books: [...(MEM.formBooks || [])], files, status: 'pending', error: '' });
      clearEntryForm();
      prog('حُفظ محلياً 📥 — سيُشفّر ويُرفع تلقائياً عند عودة الاتصال');
      renderOutbox();
      return;
    }

    const prepared = await prepareItems(items, date, prog);
    const atts = await uploadPrepared(prepared, c, prog);
    prog('تشفير اليومية وحفظها... 🔐');
    const entryObj = { id: 'e' + Date.now(), date, title: title || '(بدون عنوان)', text: text || '', mood, createdAt: new Date().toISOString(), attachments: atts };
    await putEntryFile(entryObj.id, entryObj, `journal: new entry ${date}`, true); // ملف اليومية أولاً
    MEM.entries.unshift({ ...toIndexEntry(entryObj), attachments: atts }); // والكامل في الذاكرة — يُعرض فوراً
    await persistIndex(`journal: new entry ${date}`);
    fullCachePut(entryObj); // مصغّرات هذا الحفظ تُخزَّن فوراً — لا جلب لاحقاً مع كل تحديث
    // تعيين الكتب اليدوية (إن اختيرت) — بعد نجاح اليومية، وفشلها لا يبطل الحفظ
    let bookNote = '';
    if (MEM.formBooks && MEM.formBooks.size) {
      for (const bid of MEM.formBooks) {
        const bk = MEM.books.find(x => x.id === bid);
        if (bk && !(bk.manual || []).includes(entryObj.id)) bk.manual.push(entryObj.id);
      }
      try { await persistBooks('journal: assign entry to books'); }
      catch (err) { bookNote = ' — ⚠️ تعذّر تحديث الكتب: ' + err.message; }
    }
    clearEntryForm();
    // إزالة المرفوعات من الذاكرة فوراً — المصغّرات تكفي للعرض، والكامل يُحمّل عند الضغط عليه
    for (const a of atts) dropBlob(a.path);
    prog('تم الحفظ في GitHub ✅ — المرفوعات أُزيلت من الذاكرة، اضغط أي مصغّر للعرض (يُحذف تلقائياً بعد 24 ساعة)' + bookNote);
    renderAll();
  } catch (e) { prog('خطأ: ' + e.message + ' — اضغط حفظ مجدداً وسيُكمل من حيث توقف (المرفوع يُتخطى)', true); }
  finally { uploading = false; }
};

// ---------- قائمة الانتظار دون إنترنت (IndexedDB — تبقى بعد إغلاق المتصفح) ----------
// اليومية تُحفظ محلياً (مشفرة إن توفر الملح، وإلا خاماً لتُشفّر لحظة الرفع) وتُرفع تلقائياً عند عودة الاتصال.
// تنبيه صدق: البنود غير المشفرة (enc:false) تبقى خاماً على هذا الجهاز حتى تُرفع — جهازك الخاص فقط.
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ghjournal', 2); // v2: + مخزن 'fulls' (سجلات اليوميات للمصغّرات)
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('fulls')) db.createObjectStore('fulls', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function outboxPut(item) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(item);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror = () => { db.close(); rej(tx.error); };
  });
}
async function outboxDel(id) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').delete(id);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror = () => { db.close(); rej(tx.error); };
  });
}
async function outboxList() {
  try {
    const db = await idb();
    return new Promise((res, rej) => {
      const tx = db.transaction('outbox', 'readonly');
      const q = tx.objectStore('outbox').getAll();
      q.onsuccess = () => { db.close(); res(q.result || []); };
      q.onerror = () => { db.close(); rej(q.error); };
    });
  } catch { return []; }
}

async function renderOutbox(fromEdit) {
  const card = $('outbox-card');
  if (!card) return;
  let items = [];
  try { items = await outboxList(); } catch {}
  items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  card.classList.toggle('hidden', items.length === 0);
  if (!items.length) return;
  $('outbox-info').textContent = navigator.onLine
    ? 'متصل — جارٍ الرفع التلقائي...' : 'غير متصل — محفوظة على هذا الجهاز وستُرفع تلقائياً عند عودة الإنترنت';
  // أثناء تعديل يومية لا نعيد بناء القائمة (يفقد النموذج تركيزه ونصه) — إلا إذا طلبته عملية التعديل نفسها
  if (MEM.qedit && !fromEdit) return;
  $('outbox-list').innerHTML = items.map(it => {
    if (MEM.qedit === it.id && MEM.qdraft) return outboxEditHTML(MEM.qdraft);
    const st = it.status === 'uploading' ? '⏳ يُرفع...' : it.status === 'failed' ? `⚠️ فشل: ${esc(it.error || '')}` : (it.enc === false || (it.files || []).some(f => !f.enc) ? '📥 محفوظة محلياً (غير مشفرة بعد)' : '📥 محفوظة محلياً (مشفرة)');
    return `<div class="pend-row">
      <div class="pend-top"><strong>${esc(it.title)}</strong><span class="muted">${esc(it.date)} • ${it.files.length} ملفات</span></div>
      <div class="muted">${st}</div>
      <div class="row">${it.status === 'uploading' ? '' : `<button data-qedit="${it.id}">✏️ تعديل</button>`}<button data-sync="${it.id}">↻ رفع الآن</button><button data-qdel="${it.id}">🗑 حذف</button></div>
    </div>`;
  }).join('');
  $('outbox-list').querySelectorAll('[data-sync]').forEach(b => b.onclick = () => syncOutbox(false, b.dataset.sync));
  $('outbox-list').querySelectorAll('[data-qdel]').forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذه اليومية من قائمة الانتظار؟ (لن تُرفع — انتبه: ما رُفع جزئياً يبقى في الريبو)')) return;
    if (MEM.qedit === b.dataset.qdel) closeOutboxEdit();
    await outboxDel(b.dataset.qdel);
    renderOutbox(true);
  });
  $('outbox-list').querySelectorAll('[data-qedit]').forEach(b => b.onclick = () => openOutboxEdit(b.dataset.qedit));
  if (MEM.qedit) wireOutboxEdit();
}

// ---------- تعديل يومية في قائمة الانتظار (قبل رفعها) ----------
// نسخة العمل (qdraft) تُحدَّث فورياً وتُحفظ تلقائياً محلياً — إغلاق المتصفح لا يضيّع تعديلاً.
// إلغاء = استعادة النسخة الأصلية (qorig) كما كانت قبل فتح التعديل.
function closeOutboxEdit() {
  if (MEM.qtimer) { clearTimeout(MEM.qtimer); MEM.qtimer = null; }
  MEM.qedit = null;
  MEM.qdraft = null;
  MEM.qorig = null;
}
async function openOutboxEdit(id) {
  if (syncing) return alert('جارٍ رفع الآن — انتظر انتهائه ثم عدّل');
  let it;
  try { it = (await outboxList()).find(x => x.id === id); } catch {}
  if (!it) return;
  MEM.qedit = id;
  MEM.qdraft = { ...it, files: [...(it.files || [])], books: [...(it.books || [])] }; // نسخة عمل — الإلغاء يهملها
  MEM.qorig = it; // لاستعادتها عند الإلغاء
  renderOutbox(true);
}

// رقائق الكتب في تعديل القائمة — القواعد تُقيَّم على مسودة اليومية (لا معرّف لها بعد الرفع)
function outboxBookChips(d) {
  if (!MEM.books.length) return '';
  const pseudo = { id: '', date: d.date, title: d.title, text: d.text };
  return '<span class="muted" style="width:100%">📚 الكتب:</span>' + MEM.books.map(b => {
    if (bookRuleMember(b, pseudo)) return `<span class="chip sel" title="عضو تلقائياً بقاعدة الكتاب (وسم أو تواريخ)">📚 ${esc(b.name)} ✓</span>`;
    const on = (d.books || []).includes(b.id);
    return `<button type="button" class="chip${on ? ' sel' : ''}" data-qb="${b.id}">📚 ${esc(b.name)}${on ? ' ✕' : ' ＋'}</button>`;
  }).join('');
}

function outboxEditHTML(d) {
  const moods = ['', '😊 سعيد', '😐 عادي', '😔 حزين', '🤩 متحمس', '😴 متعب'];
  return `<div class="pend-row">
    <div class="pend-top"><strong>✏️ تعديل محلي (لم تُرفع بعد)</strong><span class="muted">${d.files.length} ملفات</span></div>
    <div class="grid2">
      <label>التاريخ<input type="date" id="q-date" value="${esc(d.date)}" /></label>
      <label>المزاج<select id="q-mood">${moods.map(m => `<option value="${esc(m)}"${d.mood === m ? ' selected' : ''}>${m || '—'}</option>`).join('')}</select></label>
    </div>
    <label>العنوان<input id="q-title" value="${esc(d.title)}" /></label>
    <label>النص<textarea id="q-text" rows="3">${esc(d.text)}</textarea></label>
    <div class="chips">${outboxBookChips(d)}</div>
    <div class="muted">📎 المرفقات — أضف أو احذف، ويمكن تعديل اسم العرض وملاحظته:</div>
    <div id="q-files">${d.files.map((f, i) => `<div class="pend-row">
      <div class="pend-top"><span class="chip">${f.kind === 'image' ? '🖼️' : f.kind === 'video' ? '🎬' : '🔊'} ${esc(f.name)} • ${((f.size || 0) / 1048576).toFixed(1)}MB</span><a href="#" data-qrm="${i}">✕ حذف</a></div>
      <input data-qfn="${i}" placeholder="✏️ اسم العرض (اختياري)" value="${esc(f.name || '')}" />
      <input data-qnt="${i}" placeholder="📝 ملاحظة على هذا الملف (اختياري)" value="${esc(f.note || '')}" />
    </div>`).join('') || '<p class="muted">لا مرفقات — يومية نصية فقط.</p>'}</div>
    <div class="row">
      <button id="q-addfiles">＋ إرفاق ملفات</button>
      <input type="file" id="q-fileinput" multiple accept="image/*,video/*,audio/*" class="hidden" />
      <button id="q-save" class="primary">💾 حفظ التعديل</button>
      <button id="q-cancel">إلغاء</button>
    </div>
    <p class="muted" id="q-status">يُحفظ كل تعديل تلقائياً في هذا الجهاز — <b>💾 حفظ</b> ينهي ويُرفع فوراً إن كنت متصلًا، و<b>إلغاء</b> يعيد اليومية كما كانت قبل التعديل.</p>
  </div>`;
}

function wireOutboxEdit() {
  const d = MEM.qdraft;
  if (!d) return;
  // حفظ تلقائي مؤجّل لتعديلات النص — يمنع ضياع الكتابة بإغلاق المتصفح فجأة
  const flushTimer = () => { if (MEM.qtimer) { clearTimeout(MEM.qtimer); MEM.qtimer = null; } };
  const scheduleSave = () => {
    flushTimer();
    MEM.qtimer = setTimeout(() => { MEM.qtimer = null; outboxPut(d).catch(() => {}); }, 700);
  };
  // الحقول: التحديث في نسخة العمل عند كل ضغطة مفتاح (بلا إعادة بناء — لا يضيع التركيز)
  ['q-date', 'q-mood', 'q-title', 'q-text'].forEach(id => {
    const el = $(id);
    if (el) el.oninput = el.onchange = () => { d[id.slice(2)] = el.value; scheduleSave(); };
  });
  $('outbox-list').querySelectorAll('[data-qrm]').forEach(a => a.onclick = async (e) => {
    e.preventDefault();
    if (!confirm('حذف هذا المرفق من اليومية؟')) return;
    d.files.splice(+a.dataset.qrm, 1);
    flushTimer();
    try { await outboxPut(d); } catch {}
    renderOutbox(true);
  });
  $('outbox-list').querySelectorAll('[data-qfn]').forEach(inp => inp.oninput = () => { d.files[+inp.dataset.qfn].name = inp.value; scheduleSave(); });
  $('outbox-list').querySelectorAll('[data-qnt]').forEach(inp => inp.oninput = () => { d.files[+inp.dataset.qnt].note = inp.value; scheduleSave(); });
  $('outbox-list').querySelectorAll('[data-qb]').forEach(c => c.onclick = () => {
    d.books = d.books || [];
    const i = d.books.indexOf(c.dataset.qb);
    i >= 0 ? d.books.splice(i, 1) : d.books.push(c.dataset.qb);
    flushTimer();
    outboxPut(d).catch(() => {});
    renderOutbox(true);
  });
  const addb = $('q-addfiles'), finp = $('q-fileinput');
  if (addb && finp) {
    addb.onclick = () => finp.click();
    finp.onchange = async () => {
      const fs = [...finp.files];
      finp.value = '';
      if (!fs.length) return;
      addb.disabled = true;
      const st = $('q-status');
      try {
        // نفس معالجة الحفظ العادية (ضغط + مصغّر) — تعمل دون إنترنت لأنها من المتصفح وحده
        const newItems = fs.map(f => ({ uid: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file: f, name: f.name, note: '' }));
        const prepared = await prepareItems(newItems, d.date || todayISO(), (m) => { if (st) st.textContent = m; });
        for (const p of prepared) {
          d.files.push({ path: p.path, src: p.src, kind: p.kind, mime: p.mime, size: p.bytes.length, thumb: p.thumb, tw: p.tw, th: p.th, dur: p.dur, note: p.note, blob: new Blob([p.bytes], { type: 'application/octet-stream' }), enc: false });
          try { URL.revokeObjectURL(p.url); } catch {}
        }
        flushTimer();
        await outboxPut(d); // الملفات المضافة تُحفظ فوراً (معالجة ثقيلة لا تُهمل)
        if (st) st.textContent = '✅ أُضيفت الملفات وحُفظت محلياً';
        renderOutbox(true);
      } catch (err) {
        if (st) st.textContent = '⚠️ ' + err.message;
        addb.disabled = false;
      }
    };
  }
  const sv = $('q-save');
  if (sv) sv.onclick = async () => {
    d.date = $('q-date').value || d.date || todayISO();
    d.mood = $('q-mood').value;
    d.title = $('q-title').value.trim() || '(بدون عنوان)';
    d.text = $('q-text').value;
    if (!d.title && !d.text && !d.files.length) return alert('لا يمكن حفظ يومية فارغة');
    sv.disabled = true;
    const old = sv.textContent;
    sv.textContent = '⏳ جارٍ الحفظ...';
    try {
      d.status = 'pending'; d.error = ''; // كانت فشلت؟ تُعاد محاولة رفعها بعد الحفظ
      flushTimer();
      await outboxPut(d);
      closeOutboxEdit();
      renderOutbox(true);
      if (navigator.onLine) syncOutbox(false, d.id); // متصل → تُرفع فوراً كما لو حُفظت للتو
    } catch (err) {
      alert('تعذّر الحفظ: ' + err.message);
      sv.disabled = false;
      sv.textContent = old;
    }
  };
  const cc = $('q-cancel');
  if (cc) cc.onclick = async () => {
    const orig = MEM.qorig;
    closeOutboxEdit();
    // استعادة الأصل: ما كُتب تلقائياً أثناء التعديل يُلغى (إن فشلت الاستعادة يبقى المحدث — والنص الأصلي في الريبو لم يُمس)
    if (orig) { try { await outboxPut(orig); } catch {} }
    renderOutbox(true);
  };
}

let syncing = false;
async function syncOutbox(auto, onlyId) {
  if (syncing) return;
  if (!navigator.onLine) { renderOutbox(); return; }
  const c = ctx();
  if (!c.token || !c.pwd) return;
  // المزامنة تكتب فوق الفهرس فتحتاج sha محمّلاً — حمّل أولاً إن لزم
  if (!MEM.loaded) {
    try { await loadEntries(); } catch { renderOutbox(); return; }
  }
  let items = await outboxList();
  if (onlyId) items = items.filter(x => x.id === onlyId);
  if (!items.length) { renderOutbox(); return; }
  syncing = true;
  try { await getKey(); } catch (e) { syncing = false; renderOutbox(); return; }
  for (const it of items) {
    if (!navigator.onLine) break;
    if (MEM.qedit === it.id) continue; // قيد التعديل الآن — تُرفع بعد حفظها (أو تبقى إن أُلغي التعديل)
    it.status = 'uploading'; it.error = '';
    await outboxPut(it); renderOutbox();
    try {
      const atts = [];
      let si = 0;
      for (const f of it.files) {
        si++;
        const raw = new Uint8Array(await f.blob.arrayBuffer());
        atts.push(await uploadPayload({ path: f.path, src: f.src, kind: f.kind, mime: f.mime, thumb: f.thumb, tw: f.tw, th: f.th, dur: f.dur, note: f.note, compNote: '' }, raw, c, () => {}, si, it.files.length));
      }
      const entryObj = { id: 'e' + Date.now(), date: it.date, title: it.title, text: it.text, mood: it.mood, createdAt: it.createdAt, attachments: atts };
      await putEntryFile(entryObj.id, entryObj, `journal: sync offline ${it.date}`, true);
      MEM.entries.unshift({ ...toIndexEntry(entryObj), attachments: atts });
      await persistIndex(`journal: sync offline ${it.date}`);
      fullCachePut(entryObj); // المصغّرات تُخزَّن فوراً (كانت المعالجة جاهزة أصلاً)
      // الكتب التي اختيرت أثناء الحفظ المحلي — تُطبَّق الآن بمعرّف اليومية الحقيقي
      if (it.books && it.books.length) {
        for (const bid of it.books) {
          const bk = MEM.books.find(x => x.id === bid);
          if (bk && !(bk.manual || []).includes(entryObj.id)) bk.manual.push(entryObj.id);
        }
        await persistBooks('journal: sync offline assign books').catch(() => {}); // اليومية رُفعت — فشل الكتب لا يُعيد الرفع (يمنع التكرار)
      }
      await outboxDel(it.id);
    } catch (e) {
      it.status = 'failed'; it.error = String(e.message || e).slice(0, 120);
      await outboxPut(it);
    }
  }
  syncing = false;
  renderOutbox();
  renderAll();
}

// عودة الإنترنت: إن كنا داخل التطبيق دون بيانات (دخول دون إنترنت) حمّلها أولاً ثم زامن
async function goOnlineRefresh() {
  renderOutbox();
  const c = ctx();
  if (!c.token || !c.pwd) return;
  if ($('screen-app').classList.contains('hidden')) return;
  if (!MEM.loaded) {
    try {
      await validateWritePat(c.owner, c.repo, c.token);
      await getKey();
      showApp();
      await loadEntries();
    } catch { return; }
  }
  syncOutbox(true);
}
window.addEventListener('online', goOnlineRefresh);
window.addEventListener('offline', () => renderOutbox());

// ---------- عرض + تقويم + بحث ----------
function renderAll() { renderCalendar(); renderEntries(); renderFormBooks(); }

function renderCalendar() {
  const cur = MEM.calCursor, y = cur.getFullYear(), m = cur.getMonth();
  $('cal-title').textContent = cur.toLocaleDateString('ar', { month: 'long', year: 'numeric' });
  const counts = {};
  MEM.entries.forEach(e => counts[e.date] = (counts[e.date] || 0) + 1);
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  let html = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < (first + 1) % 7; i++) html += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const n = counts[iso] || 0;
    html += `<div class="day ${n ? 'has' : ''} ${MEM.filterDate === iso ? 'sel' : ''}" data-day="${iso}">${d}${n ? `<span class="dot">• ${n}</span>` : ''}</div>`;
  }
  $('calendar').innerHTML = html;
  $('calendar').querySelectorAll('[data-day]').forEach(el => el.onclick = () => {
    MEM.filterDate = MEM.filterDate === el.dataset.day ? '' : el.dataset.day;
    $('q-date').value = MEM.filterDate;
    renderAll();
  });
}
$('cal-prev').onclick = () => { MEM.calCursor.setMonth(MEM.calCursor.getMonth() - 1); renderCalendar(); };
$('cal-next').onclick = () => { MEM.calCursor.setMonth(MEM.calCursor.getMonth() + 1); renderCalendar(); };
$('q-search').oninput = renderEntries;
$('q-date').onchange = (e) => { MEM.filterDate = e.target.value; renderEntries(); };
$('btn-reload').onclick = async () => { try { await loadEntries(); } catch (e) { alert(e.message); } };
$('btn-tags').onclick = () => {
  const hidden = LS.getItem('gj_tags_hidden') === '1';
  try { LS.setItem('gj_tags_hidden', hidden ? '0' : '1'); } catch {}
  renderEntries();
};

// ---------- معالجات تبويب الإعدادات ----------
$('btn-theme2').onclick = () => $('btn-theme').click(); // نفس مفتاح الثيم في الشريط العلوي
$('btn-clear-cache').onclick = () => {
  if (!confirm('مسح كل الكاش المحلي (الفهرس والكتب وسجلات الوسائط)؟ لن تُعرض بياناتك دون إنترنت حتى أول تحديث ناجح. بيانات الريبو لا تُمس.')) return;
  try { LS.removeItem('gj_index_cache'); } catch {}
  try { LS.removeItem('gj_books_cache'); } catch {}
  fullCacheClear();
  renderSettings();
};
// مفاتيح فردية لكل تخزين دون إنترنت — الإيقاف يوقف الكتابة ويُمسح المحفوظ فوراً من هذا الجهاز
[['st-index', 'gj_st_index', async () => { try { LS.removeItem('gj_index_cache'); } catch {} }],
 ['st-books', 'gj_st_books', async () => { try { LS.removeItem('gj_books_cache'); } catch {} }],
 ['st-media', 'gj_st_media', () => fullCacheClear()]].forEach(([id, key, clear]) => {
  const el = $(id);
  if (el) el.onchange = async () => {
    if (el.checked) { try { LS.removeItem(key); } catch {} } // تشغيل → يعود الافتراضي (كتابة عند أول فرصة)
    else { try { LS.setItem(key, '0'); } catch {} await clear(); }
    renderSettings();
  };
});
{
  const el = $('st-app'); // ملفات التطبيق (PWA): الإيقاف يلغي التسجيل ويمسح كاش الملفات فوراً
  if (el) el.onchange = async () => {
    if (el.checked) {
      try { LS.removeItem('gj_st_app'); } catch {}
      if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
    } else {
      try { LS.setItem('gj_st_app', '0'); } catch {}
      try { (await navigator.serviceWorker.getRegistrations()).forEach(r => r.unregister()); } catch {}
      try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch {}
    }
    renderSettings();
  };
}
$('btn-reload2').onclick = async () => {
  const b = $('btn-reload2'), old = b.textContent;
  b.disabled = true; b.textContent = '⏳ جارٍ التحديث...';
  try { await loadEntries(); renderSettings(); } catch (e) { alert(e.message); }
  b.disabled = false; b.textContent = old;
};

function paintFullHTML(kind, name, url, note) {
  // عرض مضمّن داخل المتصفح + زر تنزيل لفتح الملف في عارض/معرض الهاتف
  const media = kind === 'image' ? `<img loading="lazy" src="${url}" alt="${esc(name)}" />`
    : kind === 'video' ? `<video controls autoplay preload="metadata" playsinline src="${url}"></video>`
    : `<audio controls autoplay preload="metadata" src="${url}"></audio>`;
  return `<div class="full-media">${media}${note ? `<div class="full-note">📝 ${esc(note)}</div>` : ''}<a class="dl-btn" href="${url}" download="${esc(name)}" title="تنزيل الملف لفتحه في عارض الهاتف">⬇ تنزيل / فتح في عارض الهاتف</a></div>`;
}

function thumbCardHTML(o) {
  // بطاقة مصغّرة: لا تُحدث أي جلبة — الضغط عليها يجمّل هذا الملف وحده
  const sub = [fmtSize(o.size), fmtDur(o.dur)].filter(Boolean).join(' • ');
  const visual = o.thumb
    ? `<img loading="lazy" src="data:image/jpeg;base64,${o.thumb}" alt="${esc(o.name)}" />`
    : `<div class="tc-icon">${o.kind === 'image' ? '🖼️' : o.kind === 'video' ? '🎬' : '🔊'}</div>`;
  const badge = o.kind === 'video' ? '<span class="tc-play">▶</span>' : o.kind === 'audio' ? '<span class="tc-play">🔊</span>' : '<span class="tc-play">🔍</span>';
  const ref = o.t === 'zip'
    ? `data-t="zip" data-bp="${esc(o.bp)}" data-in="${esc(o.inner)}"`
    : `data-t="file" data-path="${esc(o.path)}"${o.parts ? ` data-parts="${encodeURIComponent(JSON.stringify(o.parts))}"` : ''}`;
  return `<button class="thumb-card" data-eid="${esc(o.eid)}" data-kind="${esc(o.kind)}" data-nm="${esc(o.name)}" data-mime="${esc(o.mime || '')}" data-note="${esc(o.note || '')}" ${ref}>${visual}${badge}<span class="tc-meta">${esc(o.name)}${sub ? ' • ' + esc(sub) : ''}</span>${o.note ? `<span class="tc-note">📝 ${esc(o.note)}</span>` : ''}</button>`;
}

function mediaTag(a, idx, eid) {
  const cached = getBlob(a.path);
  if (cached) return paintFullHTML(a.kind, a.name, cached, a.note);
  return thumbCardHTML({ t: 'file', eid, kind: a.kind, name: a.name, mime: a.mime, size: a.size, dur: a.dur, thumb: a.thumb, path: a.path, note: a.note, parts: a.parts });
}

function bundleTag(e, f, idx) {
  const key = e.bundle.path + '#' + f.zip;
  const cached = getBlob(key);
  if (cached) return paintFullHTML(f.kind, f.name, cached, f.note);
  return thumbCardHTML({ t: 'zip', eid: e.id, kind: f.kind, name: f.name, mime: f.mime, size: f.size, dur: f.dur, thumb: f.thumb, bp: e.bundle.path, inner: f.zip, note: f.note });
}

function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}

async function downloadEntry(id) {
  const e = MEM.entries.find(x => x.id === id);
  if (!e) return;
  try {
    status($('save-status'), 'تجهيز ZIP للتنزيل... ⏳');
    if (e.bundle) {
      // الحزمة المفكوكة هي ZIP صالح جاهز للتنزيل مباشرة
      const c = ctx();
      const zipBytes = await decBytes(await getFileBytes(e.bundle.path, c.branch));
      saveBlob(new Blob([zipBytes], { type: 'application/zip' }), `journal_${e.date}_${e.id}.zip`);
    } else if (e.attachments?.length) {
      if (typeof fflate === 'undefined' || !fflate.zipSync) return alert('مكتبة ZIP غير متاحة (CDN محجوب) — لا يمكن التجميع');
      const c = ctx();
      const inner = {};
      for (const a of e.attachments) {
        const cached = getBlob(a.path);
        if (cached) {
          inner[safeName(a.name)] = new Uint8Array(await (await fetch(cached)).arrayBuffer());
        } else if (a.chunked && a.parts) {
          const chunks = [];
          for (let i = 0; i < a.parts.length; i++) {
            chunks.push(await decBytes(await getFileBytes(a.parts[i], c.branch)));
            if (i < a.parts.length - 1) await sleep(200);
          }
          const total = chunks.reduce((s, x) => s + x.length, 0);
          const all = new Uint8Array(total);
          let off = 0;
          for (const x of chunks) { all.set(x, off); off += x.length; }
          inner[safeName(a.name)] = all;
        } else {
          inner[safeName(a.name)] = await decBytes(await getFileBytes(a.path, c.branch));
        }
      }
      saveBlob(new Blob([fflate.zipSync(inner, { level: 6 })], { type: 'application/zip' }), `journal_${e.date}_${e.id}.zip`);
    } else return alert('لا مرفقات في هذه اليومية');
    status($('save-status'), 'تم تنزيل ZIP ✅ (ملفات مفكوكة التشفير — احفظه في مكان آمن)');
  } catch (err) { alert('تعذّر التنزيل: ' + err.message); status($('save-status'), '', false); }
}

// ---------- اليوميات مغلقة (أكورديون): الضغط يفتح، وبداخلها تعديل وحذف ----------
function entryCounts(e) {
  // محفّرة المرفقات إن كانت محملة (دقيقة دائماً)، وإلا عدّاد الفهرس (يعمل قبل تحميل المرفقات)
  const c = e.attachments !== undefined ? computeCounts(e) : (e.counts || { image: 0, video: 0, audio: 0 });
  const parts = [];
  if (c.image) parts.push(`🖼️${c.image}`);
  if (c.video) parts.push(`🎬${c.video}`);
  if (c.audio) parts.push(`🔊${c.audio}`);
  return parts.join(' ');
}
function entryHTML(e) {
  const isOpen = MEM.open.has(e.id);
  const counts = entryCounts(e);
  const head = `<div class="entry-head" data-toggle="${e.id}">
    <span class="chev">${isOpen ? '▼' : '▶'}</span>
    <span class="eh-title">${esc(e.title)}</span>
    <span class="meta">📅 ${esc(e.date)}${e.mood ? ' ' + esc(e.mood) : ''}${counts ? ' • ' + counts : ''}</span>
  </div>`;
  if (!isOpen) return head;
  // مرفقات اليومية لم تُحمَّل بعد (التفصيل يأتي من ملفها المستقل عند الفتح) — مؤشر ثم محتوى
  if (e.attachments === undefined) return head + `<div class="entry-body"><p class="muted">⏳ جارٍ تحميل المرفقات...</p></div>`;
  if (MEM.editing === e.id) return head + entryEditHTML(e);
  const tags = entryTags(e);
  return head + `<div class="entry-body">
    <div class="emeta muted">أُنشئت: ${new Date(e.createdAt).toLocaleString('ar')}${e.updatedAt ? ' • عُدّلت: ' + new Date(e.updatedAt).toLocaleString('ar') : ''}</div>
    <div>${esc(e.text).replace(/\n/g, '<br>')}</div>
    ${tags.length ? `<div class="chips">${tags.map(t => `<button class="chip${MEM.filterTag === t ? ' sel' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
    ${e.bundle?.files?.length ? `<div class="atts">${e.bundle.files.map((f, j) => bundleTag(e, f, e.id + '_b' + j)).join('')}</div>` : ''}
    ${e.attachments?.length ? `<div class="atts">${e.attachments.map((a, j) => mediaTag(a, e.id + '_' + j, e.id)).join('')}</div>` : ''}
    <div class="row">${(e.bundle?.files?.length || e.attachments?.length) ? `<button data-all="${e.id}">▶ تحميل الكل</button>` : ''}<button data-edit="${e.id}">✏️ تعديل</button><button data-dl="${e.id}">⬇️ تنزيل ZIP</button><button data-del="${e.id}">🗑 حذف اليومية</button></div>
  </div>`;
}
// رقائق الكتب داخل تعديل يومية: أعضاء القواعد مقفلون (✓ تلقائي) واليدوي قابل للتبديل — يُطبَّق عند الحفظ
function bookChipsForEntry(e) {
  if (!MEM.books.length) return '';
  const manual = MEM.editBooks || new Set();
  return '<span class="muted" style="width:100%">📚 الكتب:</span>' + MEM.books.map(b => {
    if (bookRuleMember(b, e)) return `<span class="chip sel" title="عضو تلقائياً بقاعدة الكتاب (وسم أو نطاق تواريخ)">📚 ${esc(b.name)} ✓</span>`;
    const on = manual.has(b.id);
    return `<button type="button" class="chip${on ? ' sel' : ''}" data-eb="${b.id}">📚 ${esc(b.name)}${on ? ' ✕' : ' ＋'}</button>`;
  }).join('');
}

function entryEditHTML(e) {
  const moods = ['', '😊 سعيد', '😐 عادي', '😔 حزين', '🤩 متحمس', '😴 متعب'];
  return `<div class="entry-body">
    <label>العنوان<input id="ee-title" value="${esc(e.title)}" /></label>
    <div class="grid2">
      <label>التاريخ<input id="ee-date" type="date" value="${esc(e.date)}" /></label>
      <label>المزاج<select id="ee-mood">${moods.map(m => `<option value="${esc(m)}"${e.mood === m ? ' selected' : ''}>${m || '—'}</option>`).join('')}</select></label>
    </div>
    <label>ملاحظات<textarea id="ee-text" rows="4">${esc(e.text)}</textarea></label>
    <div class="chips" id="ee-books">${bookChipsForEntry(e)}</div>

    <div class="atts-edit">
      <h4>📎 المرفقات</h4>
      <div id="ee-atts"></div>
      <div class="row">
        <button id="ee-addfiles" type="button">📎 إضافة ملفات</button>
        <input type="file" id="ee-fileinput" multiple accept="image/*,video/*,audio/*" style="display:none">
      </div>
    </div>

    <div class="row"><button data-esave="${e.id}" class="primary">💾 حفظ التعديل</button><button data-ecancel>إلغاء</button></div>
  </div>`;
}

function renderEditAtts(e) {
  const cont = $('ee-atts');
  if (!cont) return;
  const atts = e.attachments || [];
  let html = atts.map((a, j) => {
    const deleted = MEM.editDel.has(j);
    const emoji = a.kind === 'image' ? '🖼️' : a.kind === 'video' ? '🎬' : '🔊';
    const thumbHtml = a.thumb ? `<img src="data:${a.mime};base64,${a.thumb}" class="att-thumb-sm" alt="">` : `<span class="att-kind">${emoji}</span>`;
    return `<div class="pend-row${deleted ? ' att-del' : ''}">
      <div class="pend-top">
        <span class="chip">${thumbHtml} ${esc(a.name)}${a.size ? ' (' + (a.size / 1048576).toFixed(1) + 'MB)' : ''}</span>
        <a href="#" data-attdel="${j}">${deleted ? '↩️ إرجاع' : '🗑 حذف'}</a>
      </div>
      <input data-anm="${j}" placeholder="✏️ اسم العرض (اختياري)" value="${esc(a.name)}" ${deleted ? 'disabled' : ''} />
      <input data-ant="${j}" placeholder="📝 ملاحظة على هذا الملف (اختياري)" value="${esc(a.note || '')}" ${deleted ? 'disabled' : ''} />
    </div>`;
  }).join('');

  html += (MEM.editNew || []).map((it, i) => {
    const f = it.file;
    return `<div class="pend-row">
      <div class="pend-top"><span class="chip">📎 ${esc(f.name)} (${(f.size / 1048576).toFixed(1)}MB)</span><a href="#" data-newrm="${i}">✕</a></div>
      <input data-newnm="${i}" placeholder="✏️ اسم العرض (اختياري)" value="${esc(it.name)}" />
      <input data-newnt="${i}" placeholder="📝 ملاحظة على هذا الملف (اختياري)" value="${esc(it.note)}" />
    </div>`;
  }).join('');

  cont.innerHTML = html || '<p class="muted">لا مرفقات — أضف صوراً أو فيديو أو صوت بالزر أدناه</p>';

  cont.querySelectorAll('[data-attdel]').forEach(a => a.onclick = (ev) => {
    ev.preventDefault();
    const j = +a.getAttribute('data-attdel');
    if (MEM.editDel.has(j)) MEM.editDel.delete(j); else MEM.editDel.add(j);
    renderEditAtts(e);
  });
  cont.querySelectorAll('[data-anm]').forEach(inp => inp.oninput = () => { e.attachments[+inp.getAttribute('data-anm')].name = inp.value; });
  cont.querySelectorAll('[data-ant]').forEach(inp => inp.oninput = () => { e.attachments[+inp.getAttribute('data-ant')].note = inp.value; });
  cont.querySelectorAll('[data-newrm]').forEach(a => a.onclick = (ev) => { ev.preventDefault(); MEM.editNew.splice(+a.getAttribute('data-newrm'), 1); renderEditAtts(e); });
  cont.querySelectorAll('[data-newnm]').forEach(inp => inp.oninput = () => { MEM.editNew[+inp.getAttribute('data-newnm')].name = inp.value; });
  cont.querySelectorAll('[data-newnt]').forEach(inp => inp.oninput = () => { MEM.editNew[+inp.getAttribute('data-newnt')].note = inp.value; });
}

// استخراج الوسوم من النص (#وسم) — تدعم العربية واللاتينية والأرقام
function extractTags(text) {
  const m = (text || '').match(/#[\p{L}\p{N}_]+/gu) || [];
  return [...new Set(m.map(t => t.slice(1)))]; // إزالة # وتجريد التكرار
}
function entryTags(e) {
  return extractTags((e.title || '') + ' ' + (e.text || ''));
}

// قائمة الكتب في صف البحث — مع عدد يوميات كل كتاب (من الفهرس بلا طلب)
function renderBookFilter() {
  const sel = $('q-book');
  if (!sel) return;
  if (MEM.filterBook && !MEM.books.some(b => b.id === MEM.filterBook)) MEM.filterBook = '';
  sel.innerHTML = '<option value="">📚 كل الكتب</option>' + MEM.books.map(b =>
    `<option value="${esc(b.id)}"${MEM.filterBook === b.id ? ' selected' : ''}>📚 ${esc(b.name)} (${bookStats(b).n})</option>`
  ).join('');
}
$('q-book').onchange = () => { MEM.filterBook = $('q-book').value; renderEntries(); };

// رقائق اختيار الكتب في نموذج اليومية الجديدة (تعيين يدوي — كتب الوسوم/التواريخ تنضم تلقائياً أصلاً)
function renderFormBooks() {
  const box = $('f-books');
  if (!box) return;
  if (!MEM.books.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  box.innerHTML = '<span class="muted" style="width:100%">📚 الكتب (اختياري — تعيين يدوي لليومية الجديدة):</span>' +
    MEM.books.map(b => `<button type="button" class="chip${MEM.formBooks && MEM.formBooks.has(b.id) ? ' sel' : ''}" data-fb="${b.id}">📚 ${esc(b.name)}</button>`).join('');
}
$('f-books').onclick = (ev) => {
  const c = ev.target.closest('[data-fb]');
  if (!c) return;
  MEM.formBooks = MEM.formBooks || new Set();
  MEM.formBooks.has(c.dataset.fb) ? MEM.formBooks.delete(c.dataset.fb) : MEM.formBooks.add(c.dataset.fb);
  renderFormBooks();
};

function renderEntries() {
  renderBookFilter();
  const q = ($('q-search').value || '').trim();
  const fb = MEM.filterBook ? MEM.books.find(b => b.id === MEM.filterBook) : null;
  const list = MEM.entries.filter(e =>
    (!MEM.filterDate || e.date === MEM.filterDate) &&
    (!MEM.filterTag || entryTags(e).includes(MEM.filterTag)) &&
    (!fb || bookHasEntry(fb, e)) &&
    (!q || (e.title + ' ' + e.text).includes(q))
  );
  // شريط الوسوم: جمع كل الوسوم من كل اليوميات مع عدّاد، والنشط مظلّل
  // يمكن إخفاؤه (زر 🏷️) — يُحفظ الاختيار، وحين مخفي لا يُظهر سوى الوسم النشط وحده كي يُلغى
  {
    const counts = {};
    for (const e of MEM.entries) for (const t of entryTags(e)) counts[t] = (counts[t] || 0) + 1;
    const bar = $('tag-bar');
    const hidden = LS.getItem('gj_tags_hidden') === '1';
    const tbtn = $('btn-tags');
    if (tbtn) tbtn.classList.toggle('on', !hidden);
    if (bar) {
      const keys = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
      const visible = hidden ? (MEM.filterTag ? [MEM.filterTag] : []) : keys;
      bar.classList.toggle('hidden', hidden && !MEM.filterTag);
      bar.innerHTML = visible.length ? visible.map(t =>
        `<button class="chip${MEM.filterTag === t ? ' sel' : ''}" data-tag="${esc(t)}">#${esc(t)}${hidden ? ' ✕' : ` <span class="muted">${counts[t] || 0}</span>`}</button>`
      ).join('') : (hidden ? '' : '<span class="muted" style="font-size:12px">اكتب #وسم داخل النص ليظهر هنا</span>');
      bar.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
        MEM.filterTag = MEM.filterTag === b.dataset.tag ? '' : b.dataset.tag;
        renderEntries();
      });
    }
  }
  $('entries').innerHTML = list.length ? '' : '<p class="muted">لا توجد يوميات بعد. أضف أول يومية بالأعلى ✍️</p>';
  for (const e of list) {
    const div = document.createElement('div');
    div.className = 'entry' + (MEM.open.has(e.id) ? ' open' : '');
    div.innerHTML = entryHTML(e);
    $('entries').appendChild(div);
  }
  // الفتح/الطي + التعديل — المصغّرات والتحميل يعملان فقط لليوميات المفتوحة
  $('entries').querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
    MEM.filterTag = MEM.filterTag === b.dataset.tag ? '' : b.dataset.tag;
    renderEntries();
  });
  $('entries').querySelectorAll('[data-toggle]').forEach(h => h.onclick = async () => {
    const id = h.dataset.toggle;
    if (MEM.open.has(id)) { MEM.open.delete(id); if (MEM.editing === id) MEM.editing = null; renderEntries(); }
    else {
      MEM.open.add(id);
      renderEntries(); // فوري: مؤشر التحميل
      const e = MEM.entries.find(x => x.id === id);
      if (e && e.attachments === undefined) {
        try { await ensureFull(e); } catch (err) { alert('تعذّر تحميل المرفقات: ' + err.message); }
        renderEntries(); // المحتوى والأزرار — بعد وصول المرفقات فقط
      }
    }
  });
  $('entries').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { MEM.editing = b.dataset.edit; MEM.open.add(b.dataset.edit); MEM.editDel = new Set(); MEM.editNew = []; MEM.editBooks = new Set(MEM.books.filter(x => (x.manual || []).includes(b.dataset.edit)).map(x => x.id)); renderEntries(); });
  $('entries').querySelectorAll('[data-ecancel]').forEach(b => b.onclick = () => { MEM.editing = null; MEM.editDel = new Set(); MEM.editNew = []; MEM.editBooks = null; renderEntries(); });
  if (MEM.editing) {
    const ed = MEM.entries.find(x => x.id === MEM.editing);
    if (ed) {
      renderEditAtts(ed);
      $('entries').querySelectorAll('[data-eb]').forEach(c => c.onclick = () => {
        MEM.editBooks.has(c.dataset.eb) ? MEM.editBooks.delete(c.dataset.eb) : MEM.editBooks.add(c.dataset.eb);
        const box = $('ee-books');
        if (box) box.innerHTML = bookChipsForEntry(ed);
      });
      const ebtn = $('ee-addfiles'), einp = $('ee-fileinput');
      if (ebtn && einp) {
        ebtn.onclick = () => einp.click();
        einp.onchange = () => {
          for (const f of einp.files) MEM.editNew.push({ uid: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file: f, name: f.name, note: '' });
          einp.value = '';
          renderEditAtts(ed);
        };
      }
    }
  }
  $('entries').querySelectorAll('[data-esave]').forEach(b => b.onclick = async () => {
    const it = MEM.entries.find(x => x.id === b.dataset.esave);
    if (!it) return;
    b.disabled = true;
    const oldText = b.textContent;
    b.textContent = '⏳ جارٍ الحفظ...';
    try {
      const c = ctx();
      // 1. حذف الملفات المعلّمة للحذف من الريبو (قبل تعديل السجل)
      const toDeleteIdx = [...MEM.editDel].sort((x, y) => y - x);
      const failedDel = [];
      for (const j of toDeleteIdx) {
        const a = it.attachments[j];
        if (!a) continue;
        const repoPaths = (a.chunked && a.parts?.length) ? a.parts : [a.path];
        for (const p of repoPaths) {
          try { await delPath(p, c.branch); }
          catch (err) { if (!/404/.test(err.message || '')) failedDel.push(p); }
        }
      }
      // 2. رفع الملفات الجديدة (إن وُجدت)
      const newDate = $('ee-date').value || it.date;
      const newAtts = [];
      if (MEM.editNew.length) {
        const prepared = await prepareItems(MEM.editNew, newDate, (m) => { b.textContent = m; });
        for (let i = 0; i < prepared.length; i++) {
          newAtts.push(await uploadPayload(prepared[i], prepared[i].bytes, c, (m) => { b.textContent = m; }, i + 1, prepared.length));
        }
      }
      // 3. بناء المرفقات النهائية: الاحتفاظ بما لم يُحذف (مع الاسم/الملاحظة المعدّلة) + الجديد
      it.attachments = [
        ...(it.attachments || []).filter((a, j) => !MEM.editDel.has(j)),
        ...newAtts
      ];
      it.title = $('ee-title').value.trim() || '(بدون عنوان)';
      it.date = newDate;
      it.mood = $('ee-mood').value;
      it.text = $('ee-text').value.trim();
      it.updatedAt = new Date().toISOString();
      await putEntryFile(it.id, it, 'journal: edit entry'); // ملف اليومية أولاً ثم الفهرس
      MEM.editing = null;
      MEM.editDel = new Set();
      MEM.editNew = [];
      await persistIndex('journal: edit entry');
      fullCachePut(it); // المرفقات تغيّرت → نسخة الكاش الجديدة بديلة القديمة
      // تطبيق فرق الكتب اليدوية (عضوية الوسم/النطاق تلقائية ولا تحتاج تخزيناً)
      const manualWant = MEM.editBooks || new Set();
      let booksChanged = false;
      for (const bk of MEM.books) {
        const has = (bk.manual || []).includes(it.id);
        const want = manualWant.has(bk.id);
        if (has && !want) { bk.manual = bk.manual.filter(x => x !== it.id); booksChanged = true; }
        else if (!has && want) { bk.manual.push(it.id); booksChanged = true; }
      }
      MEM.editBooks = null;
      let bookNote = '';
      if (booksChanged) {
        try { await persistBooks('journal: edit entry books'); }
        catch (e2) { bookNote = '⚠️ حُفظ اليومية، لكن تعذّر تحديث الكتب في الريبو: ' + e2.message; }
      }
      renderAll();
      let alertMsg = '';
      if (failedDel.length) alertMsg = 'حُفظ التعديل، لكن تعذّر حذف ' + failedDel.length + ' ملف من الريبو:\n' + failedDel.join('\n');
      if (bookNote) alertMsg += (alertMsg ? '\n' : '') + bookNote;
      if (alertMsg) alert(alertMsg);
    } catch (err) { alert('خطأ: ' + err.message); b.disabled = false; b.textContent = oldText; }
  });
  // لا تحميل تلقائي إطلاقاً — المصغّرات معروضة سلفاً، والضغط يجمّل الملف المطلوب وحده
  $('entries').querySelectorAll('.thumb-card').forEach(card => card.onclick = () => openCard(card));
  $('entries').querySelectorAll('[data-all]').forEach(b => b.onclick = () => loadAllEntry(b.dataset.all));
  $('entries').querySelectorAll('[data-dl]').forEach(b => b.onclick = () => downloadEntry(b.dataset.dl));
  $('entries').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const id = b.dataset.del;
    const it = MEM.entries.find(x => x.id === id);
    if (!it) return;
    const paths = entryFilePaths(it);
    const extra = paths.length ? ` وسيُحذف كل ملفاته (${paths.length} ملف) من الريبو` : '';
    if (!confirm(`حذف هذه اليومية نهائياً من الريبو؟${extra} — لا يمكن التراجع`)) return;
    b.disabled = true;
    try {
      const c = ctx();
      // حذف ملفات الوسائط ثم ملف اليومية المستقل (إن فشل ملف نكمل الباقي ثم نُبقي السجل)
      const failed = [];
      for (const p of paths) {
        try { await delPath(p, c.branch); }
        catch (e) { if (!/404/.test(e.message || '')) failed.push(p); }
      }
      try { await delPath(`data/entries/${id}.json`, c.branch); }
      catch (e) { if (!/404/.test(e.message || '')) failed.push(`data/entries/${id}.json`); }
      MEM.entries = MEM.entries.filter(x => x.id !== id);
      fullCacheDel(id); // لا يبقى كاش محلي ليومية محذوفة
      // إزالة اليومية من الكتب اليدوية (عضويتها التلقائية تزول تلقائياً مع اختفائها)
      let booksChanged = false;
      for (const bk of MEM.books) {
        if ((bk.manual || []).includes(id)) { bk.manual = bk.manual.filter(x => x !== id); booksChanged = true; }
      }
      if (booksChanged) await persistBooks('journal: delete entry books').catch(() => {}); // اليومية حُذفت أصلاً — فشل الكتب بسيط وغير مؤذٍ
      await persistIndex('journal: delete entry');
      renderAll();
      if (failed.length) alert(`حُذفت اليومية، لكن تعذّر حذف ${failed.length} ملف من الريبو (حاول حذفها يدوياً):\n` + failed.join('\n'));
    } catch (e) { alert('خطأ: ' + e.message); b.disabled = false; }
  });
}

// ---------- التحميل عند الطلب فقط (لا جلب تلقائي) ----------
// الحزمة تُجلب مرة واحدة للجلسة وتُحفظ مفكوكة في الذاكرة؛ كل ملف إضافي منها بلا جلبة جديدة.
async function getUnzippedBundle(bpath) {
  MEM.zipCache = MEM.zipCache || {};
  MEM.zipJobs = MEM.zipJobs || {};
  if (MEM.zipCache[bpath]) return MEM.zipCache[bpath];
  if (!MEM.zipJobs[bpath]) {
    MEM.zipJobs[bpath] = (async () => {
      const c = ctx();
      const map = fflate.unzipSync(await decBytes(await getFileBytes(bpath, c.branch)));
      MEM.zipCache[bpath] = map;
      (MEM.zipAt = MEM.zipAt || new Map()).set(bpath, Date.now());
      return map;
    })().catch(err => { delete MEM.zipJobs[bpath]; throw err; });
  }
  return MEM.zipJobs[bpath];
}

async function openCard(card) {
  if (!card || card.disabled) return;
  card.disabled = true;
  const meta = card.querySelector('.tc-meta');
  const orig = meta ? meta.textContent : '';
  if (meta) meta.textContent = '⏳ تحميل وفك تشفير...';
  try {
    const kind = card.dataset.kind, nm = card.dataset.nm, mime = card.dataset.mime || 'application/octet-stream';
    const note = card.dataset.note || '';
    let url;
    if (card.dataset.t === 'zip') {
      const bpath = card.dataset.bp, inner = card.dataset.in;
      const key = bpath + '#' + inner;
      url = getBlob(key);
      if (!url) {
        if (typeof fflate === 'undefined' || !fflate.unzipSync) throw new Error('مكتبة ZIP غير متاحة');
        const map = await getUnzippedBundle(bpath);
        const raw = map[inner];
        if (!raw) throw new Error('الملف غير موجود داخل الحزمة');
        url = URL.createObjectURL(new Blob([raw], { type: mime }));
        cacheBlob(key, url);
      }
    } else {
      const path = card.dataset.path;
      url = getBlob(path);
      if (!url) {
        const c = ctx();
        const parts = card.dataset.parts ? JSON.parse(decodeURIComponent(card.dataset.parts)) : null;
        if (parts && parts.length) {
          // ملف مجزأ: جلب القطع بالتتابع مع تقدم ثم تجميعها وفك تشفيرها
          const chunks = [];
          for (let i = 0; i < parts.length; i++) {
            if (meta) meta.textContent = `⏳ تحميل قطعة ${i + 1}/${parts.length}...`;
            chunks.push(await decBytes(await getFileBytes(parts[i], c.branch)));
            if (i < parts.length - 1) await sleep(200); // توقف قصير بين القطع — يمنع قطع GitHub المعدّل الثانوي
          }
          const total = chunks.reduce((s, x) => s + x.length, 0);
          const all = new Uint8Array(total);
          let off = 0;
          for (const x of chunks) { all.set(x, off); off += x.length; }
          url = URL.createObjectURL(new Blob([all], { type: mime }));
        } else {
          url = URL.createObjectURL(new Blob([await decBytes(await getFileBytes(path, c.branch))], { type: mime }));
        }
        cacheBlob(path, url);
      }
    }
    const tmp = document.createElement('div');
    tmp.innerHTML = paintFullHTML(kind, nm, url, note);
    card.replaceWith(tmp.firstChild);
  } catch (err) {
    card.disabled = false;
    let msg = err.message || 'تعذّر التحميل';
    if (/too small/i.test(msg)) msg = 'وصلت بيانات ناقصة من GitHub — أعد المحاولة (ملفاتك في الريبو سليمة، لم يُفقد شيء)';
    if (meta) meta.textContent = '⚠️ ' + msg + ' — اضغط لإعادة المحاولة';
    else card.title = String(msg);
    void orig;
  }
}

async function loadAllEntry(id) {
  const cards = [...document.querySelectorAll(`.thumb-card[data-eid="${CSS.escape(id)}"]`)];
  for (const card of cards) await openCard(card);
}

// ---------- التبويبات: اليوميات | الصور | الفيديو | الصوت | الإعدادات ----------
const MEDIA_TABS = { images: 'image', videos: 'video', audio: 'audio' };

// عنصر معرض: مصغّر — أو الملف الكامل إن كان محمّلاً سابقاً (بلا طلب جديد)
function galleryItem(o) {
  const key = o.t === 'zip' ? o.bp + '#' + o.inner : o.path;
  const cached = getBlob(key);
  if (cached) return paintFullHTML(o.kind, o.name, cached, o.note);
  return thumbCardHTML(o);
}

// معرض تبويب وسائط واحد: يجمع ملفات كل يومياتك من عدّادات الفهرس (بلا طلب)،
// ثم يجلب سجلات اليوميات الناقصة (المصغّرات داخلها) مرة واحدة في الجلسة.
async function renderMediaTab(name) {
  const kind = MEDIA_TABS[name];
  const panel = $('panel-' + name);
  if (!kind || !panel) return;
  const label = kind === 'image' ? 'الصور' : kind === 'video' ? 'الفيديوهات' : 'الملفات الصوتية';
  if (!MEM.entries.length) { panel.innerHTML = '<p class="muted">لا توجد يوميات بعد — أضف أول يومية من تبويب 📓 اليوميات.</p>'; return; }
  const withMedia = MEM.entries.filter(e => {
    const c = e.attachments !== undefined ? computeCounts(e) : (e.counts || {});
    return (c[kind] || 0) > 0 || (e.bundle && e.hasBundle);
  });
  if (!withMedia.length) { panel.innerHTML = `<p class="muted">لا توجد ${label} في يومياتك بعد.</p>`; return; }
  // جلب سجلات اليوميات الناقصة — من الكاش المحلي أولاً (إن كانت محفوظة) ثم الشبكة، بتتابع وبتقدم مرئي
  const todo = withMedia.filter(e => e.attachments === undefined);
  let failed = 0;
  if (todo.length) {
    panel.innerHTML = `<p class="muted">⏳ جارٍ تحميل مصغّرات ${todo.length} يومية... (تُخزَّن مرة واحدة فلا تُعاد مع كل تحديث)</p>`;
    let done = 0;
    for (const e of todo) {
      try { await ensureFull(e); } catch { failed++; }
      done++;
      const p = panel.querySelector('p');
      if (p) p.textContent = `⏳ جارٍ تحميل مصغّرات ${todo.length} يومية... ${done}/${todo.length}`;
    }
    if (failed === todo.length) {
      panel.innerHTML = navigator.onLine
        ? '<p class="muted">⚠️ تعذّر تحميل المرفقات (انقطاع أو حد معدّل مؤقتاً) — اضغط التبويب مجدداً لإعادة المحاولة.</p>'
        : '<p class="muted">📴 لا توجد مصغّرات مخزّنة محلياً لهذه اليوميات — اتصل بالإنترنت لتحميلها مرة واحدة، ثم تبقى محفوظة (مفتاح «سجلات ومصغّرات الوسائط» في الإعدادات).</p>';
      return;
    }
  }

  // التجميع حسب اليومية — الأحدث أولاً
  const groups = [...withMedia].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  let html = '', total = 0;
  for (const e of groups) {
    const items = [];
    if (e.bundle?.files?.length) for (const f of e.bundle.files) if (f.kind === kind) items.push(galleryItem({ t: 'zip', eid: e.id, kind: f.kind, name: f.name, mime: f.mime, size: f.size, dur: f.dur, thumb: f.thumb, bp: e.bundle.path, inner: f.zip, note: f.note }));
    if (e.attachments?.length) for (const a of e.attachments) if (a.kind === kind) items.push(galleryItem({ t: 'file', eid: e.id, kind: a.kind, name: a.name, mime: a.mime, size: a.size, dur: a.dur, thumb: a.thumb, path: a.path, note: a.note, parts: a.parts }));
    if (!items.length) continue;
    total += items.length;
    html += `<div class="media-group">
      <button class="mg-head" data-jump="${esc(e.id)}"><span>📅 ${esc(e.date)} • ${esc(e.title)}</span><span class="muted">${items.length} ملف — فتح اليومية ↩</span></button>
      <div class="atts">${items.join('')}</div>
    </div>`;
  }
  panel.innerHTML = html
    ? `<p class="muted">${total} ملف — اضغط أي مصغّر لتحميله كاملاً، أو رأس المجموعة لفتح يوميته</p>` + html
    : `<p class="muted">لا توجد ${label} — اضغط التبويب مجدداً لإعادة المحاولة.</p>`;
  panel.querySelectorAll('.thumb-card').forEach(card => card.onclick = () => openCard(card));
  panel.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => jumpToEntry(b.dataset.jump));
}

// فتح يومية من المعرض: الانتقال لتبويب اليوميات + توسيعها + التمرير إليها
function jumpToEntry(id) {
  MEM.open.add(id);
  switchTab('journal');
  renderEntries();
  const head = document.querySelector(`#entries [data-toggle="${CSS.escape(id)}"]`);
  if (head) head.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const e = MEM.entries.find(x => x.id === id);
  if (e && e.attachments === undefined) ensureFull(e).then(() => renderEntries()).catch(() => {});
}

// تبديل التبويب — المعرض يُعاد بناؤه عند كل فتح (ومحمّل سابقاً في الجلسة → فوري بلا طلب)
function switchTab(name) {
  if (name !== 'journal' && name !== 'settings' && name !== 'books' && !MEDIA_TABS[name]) name = 'journal';
  MEM.tab = name;
  document.querySelectorAll('#tabs .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  ['journal', 'images', 'videos', 'audio', 'books', 'settings'].forEach(n => {
    const el = $('panel-' + n);
    if (el) el.classList.toggle('hidden', n !== name);
  });
  if (name === 'journal') renderAll(); // يجدد فلتر الكتب ورقائقها بعد أي تغيير في تبويب الكتب
  else if (name === 'settings') renderSettings();
  else if (name === 'books') renderBooks();
  else if (MEDIA_TABS[name]) renderMediaTab(name);
}
document.querySelectorAll('#tabs .tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

// محتوى تبويب الإعدادات — يُحسب عند كل فتح (بلا أي طلب للريبو)
function renderSettings() {
  const c = ctx();
  // حالة المفاتيح الفردية (الافتراضي مفعّل — '0' يعني مُعطَّل)
  [['st-index', 'gj_st_index'], ['st-books', 'gj_st_books'], ['st-media', 'gj_st_media'], ['st-app', 'gj_st_app']].forEach(([id, key]) => {
    const el = $(id);
    if (el) el.checked = LS.getItem(key) !== '0';
  });
  let idxBytes = 0, bookBytes = 0, totalBytes = 0, nkeys = 0;
  try {
    for (let i = 0; i < LS.length; i++) {
      const k = LS.key(i) || '';
      const v = LS.getItem(k) || '';
      totalBytes += (k.length + v.length) * 2; // localStorage يُخزّن UTF-16: بايتان لكل حرف
      nkeys++;
      if (k === 'gj_index_cache') idxBytes = v.length * 2;
      if (k === 'gj_books_cache') bookBytes = v.length * 2;
    }
  } catch {}
  const base =
    `الفهرس: ${idxBytes ? fmtSize(idxBytes) : 'لا يوجد'} • الكتب: ${bookBytes ? fmtSize(bookBytes) : 'لا يوجد'} • ` +
    `localStorage: ${fmtSize(totalBytes)} من حدّ ~5MB (${nkeys} مفتاح)`;
  $('store-info').textContent = base;
  if (navigator.storage && navigator.storage.estimate) {
    navigator.storage.estimate().then(est => {
      const el = $('store-info');
      if (el && est && est.usage) el.textContent = base + ` • إجمالي تخزين الموقع (مع سجلات الوسائط): ${fmtSize(est.usage)}`;
    }).catch(() => {});
  }
  const sums = { image: 0, video: 0, audio: 0 };
  for (const e of MEM.entries) {
    const cc = e.attachments !== undefined ? computeCounts(e) : (e.counts || {});
    for (const k in sums) sums[k] += cc[k] || 0;
  }
  $('about-info').textContent =
    `${MEM.entries.length} يومية • 📚 ${MEM.books.length} كتب • 🖼️ ${sums.image} صورة • 🎬 ${sums.video} فيديو • 🔊 ${sums.audio} صوت — ` +
    `${$('conn-text').textContent} • ${c.owner}/${c.repo} (${c.branch})`;
}

// ---------- تبويب الكتب: إنشاء/تعديل/حذف + فتح مفلتر في اليوميات ----------
function renderBooks() {
  const panel = $('panel-books');
  if (!panel) return;
  const ed = MEM.bookEdit; // null | 'new' | bookId
  const editing = ed && ed !== 'new' ? MEM.books.find(b => b.id === ed) : null;
  if (ed && ed !== 'new' && !editing) MEM.bookEdit = null; // حُذف وهو مفتوح
  let html = `<section class="card">
    <h2>📚 الكتب</h2>
    <p class="muted">كل كتاب يجمع يومياته بقواعد <b>بمنطق أو</b>: وسم تلقائي + نطاق تواريخ + تعيين يدوي — تنضم اليومية إن طابقت أي قاعدة، وقد تكون يومية في عدة كتب. حذف الكتاب لا يحذف يومياته.</p>`;
  html += MEM.bookEdit ? bookFormHTML(MEM.bookEdit === 'new' ? null : editing)
    : '<div class="row"><button id="bk-new" class="primary">＋ كتاب جديد</button></div>';
  html += '</section>';
  html += MEM.books.length ? MEM.books.map(b => bookCardHTML(b)).join('')
    : '<section class="card"><p class="muted">لا كتب بعد — أنشئ أول كتاب بالأعلى لتجمع يومياتك بدل تكرار الوسم.</p></section>';
  panel.innerHTML = html;

  const nb = $('bk-new');
  if (nb) nb.onclick = () => { MEM.bookEdit = 'new'; renderBooks(); };
  panel.querySelectorAll('[data-bedit]').forEach(b => b.onclick = () => { MEM.bookEdit = b.dataset.bedit; renderBooks(); });
  panel.querySelectorAll('[data-bopen]').forEach(b => b.onclick = () => { MEM.filterBook = b.dataset.bopen; switchTab('journal'); });
  panel.querySelectorAll('[data-bdel]').forEach(b => b.onclick = async () => {
    const bk = MEM.books.find(x => x.id === b.dataset.bdel);
    if (!bk) return;
    if (!confirm(`حذف الكتاب «${bk.name}»؟ يومياته تبقى كما هي (لم تُحذف).`)) return;
    MEM.books = MEM.books.filter(x => x.id !== bk.id);
    if (MEM.filterBook === bk.id) MEM.filterBook = '';
    if (MEM.bookEdit === bk.id) MEM.bookEdit = null;
    try { await persistBooks('journal: delete book'); }
    catch (err) { alert('حُذف محلياً — تعذّر حذفه من الريبو: ' + err.message); }
    renderBooks();
  });
  const sb = $('bk-save');
  if (sb) sb.onclick = async () => {
    const name = ($('bk-name').value || '').trim();
    if (!name) return alert('اسم الكتاب مطلوب');
    const data = {
      name,
      desc: ($('bk-desc').value || '').trim(),
      tag: ($('bk-tag').value || '').trim().replace(/^#/, ''),
      from: $('bk-from').value || '',
      to: $('bk-to').value || '',
    };
    if (data.from && data.to && data.from > data.to) return alert('تاريخ البداية بعد النهاية — صحّحه');
    sb.disabled = true;
    const old = sb.textContent;
    sb.textContent = '⏳ جارٍ الحفظ...';
    // لقطة للتراجع إن فشل الحفظ (يبقى النموذج مفتوحاً بقيمها للمحاولة مجدداً)
    const isNew = MEM.bookEdit === 'new';
    const target = isNew ? null : MEM.books.find(x => x.id === MEM.bookEdit);
    const snap = target ? { ...target } : null;
    let addedId = null;
    try {
      if (isNew) {
        const nbk = { id: 'b' + Date.now(), createdAt: new Date().toISOString(), manual: [], ...data };
        MEM.books.push(nbk);
        addedId = nbk.id;
      } else {
        if (!target) throw new Error('الكتاب غير موجود');
        Object.assign(target, data);
      }
      await persistBooks('journal: save book');
      MEM.bookEdit = null;
      renderBooks();
    } catch (err) {
      if (addedId) MEM.books = MEM.books.filter(x => x.id !== addedId);
      if (snap && target) Object.assign(target, snap);
      alert('تعذّر الحفظ في الريبو: ' + err.message);
      sb.disabled = false;
      sb.textContent = old;
    }
  };
  const cb = $('bk-cancel');
  if (cb) cb.onclick = () => { MEM.bookEdit = null; renderBooks(); };
}

function bookFormHTML(b) {
  const tags = [...new Set(MEM.entries.flatMap(e => entryTags(e)))].sort();
  return `<div class="pend-row">
    <div class="pend-top"><strong>${b ? '✏️ تعديل: ' + esc(b.name) : '＋ كتاب جديد'}</strong></div>
    <label>الاسم (مطلوب)<input id="bk-name" value="${esc(b?.name || '')}" placeholder="مثال: رحلة اليابان" /></label>
    <label>الوصف (اختياري)<textarea id="bk-desc" rows="2" placeholder="ملاحظة قصيرة عن الكتاب...">${esc(b?.desc || '')}</textarea></label>
    <label>🏷️ وسم تلقائي (اختياري) — كل يومية تحمله تنضم للكتاب تلقائياً
      <input id="bk-tag" list="bk-taglist" value="${esc(b?.tag || '')}" placeholder="مثال: سفر" />
      <datalist id="bk-taglist">${tags.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    </label>
    <div class="grid2">
      <label>🗓️ من تاريخ (اختياري)<input type="date" id="bk-from" value="${esc(b?.from || '')}" /></label>
      <label>🗓️ إلى تاريخ (اختياري)<input type="date" id="bk-to" value="${esc(b?.to || '')}" /></label>
    </div>
    <p class="muted">القواعد تعمل بمنطق <b>أو</b>: تنضم اليومية إن طابقت الوسم أو وقعت في النطاق أو عيّنتها يدوياً من تعديل اليومية.</p>
    <div class="row"><button id="bk-save" class="primary">💾 حفظ</button><button id="bk-cancel">إلغاء</button></div>
  </div>`;
}

function bookCardHTML(b) {
  const st = bookStats(b);
  const rules = [];
  if (b.tag) rules.push(`🏷️ #${esc(b.tag)}`);
  if (b.from || b.to) rules.push(`🗓️ ${esc(b.from || '...')} ← ${esc(b.to || '...')}`);
  if ((b.manual || []).length) rules.push(`✋ يدوي: ${b.manual.length}`);
  return `<div class="media-group">
    <div class="mg-head" style="cursor:default"><span>📚 ${esc(b.name)}</span><span class="muted">${st.n} يومية</span></div>
    ${b.desc ? `<p class="muted">${esc(b.desc)}</p>` : ''}
    <div class="chips">
      ${st.from ? `<span class="chip">📅 ${st.from} ← ${st.to}</span>` : '<span class="chip">لا يوميات بعد</span>'}
      ${rules.map(r => `<span class="chip">${r}</span>`).join('')}
    </div>
    <div class="row">
      <button data-bopen="${b.id}">📖 فتح في اليوميات</button>
      <button data-bedit="${b.id}">✏️ تعديل</button>
      <button data-bdel="${b.id}" class="danger-outline">🗑 حذف الكتاب</button>
    </div>
  </div>`;
}

// ---------- تسجيل الصوت ----------
let MR = null, chunks = [], recTimer = null, recSec = 0;
$('btn-record').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    MR = new MediaRecorder(stream);
    MR.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    MR.onstop = () => {
      const blob = new Blob(chunks, { type: MR.mimeType || 'audio/webm' });
      MEM.blobs.set('__rec', blob);
      $('rec-preview').src = URL.createObjectURL(blob);
      $('rec-preview').classList.remove('hidden');
      stream.getTracks().forEach(t => t.stop());
    };
    MR.start();
    recSec = 0;
    $('btn-record').classList.add('hidden');
    $('btn-stop-record').classList.remove('hidden');
    $('btn-stop-record').disabled = false;
    clearInterval(recTimer);
    recTimer = setInterval(() => { recSec++; $('rec-time').textContent = recSec; }, 1000);
  } catch { alert('تعذّر الوصول للمايك — تحقق من إذن المتصفح (HTTPS مطلوب)'); }
};
$('btn-stop-record').onclick = () => {
  MR?.stop();
  clearInterval(recTimer);
  $('btn-stop-record').classList.add('hidden');
  $('btn-record').classList.remove('hidden');
};

// ---------- بدء: استعد الدخول المحفوظ إن وجد، وإلا شاشة الدخول ----------
// دون إنترنت وبيانات محفوظة: دخول لوضع عدم الاتصال (إضافة لقائمة الانتظار تعمل، العرض يحتاج شبكة).
// مهم: انقطاع الشبكة لا يمسح المحفوظ أبداً — المسح فقط عند رفض المصادقة (401/403/404).
function isAuthError(e) {
  return /401|403|404|مرفوض|صلاحية|غير موجود/.test(String((e && e.message) || e || ''));
}
function clearCreds() { [S.owner, S.repo, S.branch, S.token, S.pwd].forEach(k => SS.removeItem(k)); MEM.key = null; }
// دون إنترنت: تُعرض آخر نسخة محفوظة محلياً (الفهرس نفسه مشفّر — فكّه بكلمة السر المحفوظة نفسها)
async function enterOffline() {
  showApp();
  MEM.sha = null; MEM.loaded = false;
  const c = ctx();
  const cached = await loadCachedIndex();
  await loadCachedBooks().catch(() => {}); // كتب آخر نسخة — ليعمل الفلتر والتبويب دون إنترنت
  $('sess-info').textContent = cached
    ? `📴 دون إنترنت — ${c.owner}/${c.repo} — تُعرض آخر نسخة محفوظة على هذا الجهاز، والإضافة تدخل قائمة الانتظار`
    : `📴 دون إنترنت — ${c.owner}/${c.repo} — يمكنك الإضافة وستُحفظ في قائمة الانتظار`;
  renderAll();
  renderOutbox();
}
(async function boot() {
  initTheme();
  // نظافة: امسح أي بقايا قديمة من النسخة السابقة (كلمة سر/توكن دائم)
  ['gj_lock_hash', 'gj_device_id', 'gj_bind', 'gj_settings', 'gj_token_local', 'gj_token'].forEach(k => LS.removeItem(k));
  const c = ctx();
  if (c.token && c.owner && c.repo && c.pwd) {
    if (!navigator.onLine) { await enterOffline(); return; }
    try {
      await validateWritePat(c.owner, c.repo, c.token);
      await getKey();
      showApp();
      await loadEntries();
      syncOutbox(true);
      return;
    } catch (e) {
      if (!navigator.onLine || !isAuthError(e)) { await enterOffline(); return; }
      clearCreds();
    }
  }
  showLogin();
})();
