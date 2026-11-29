/* FOCUS LAB × TAFRA OS — Google sign-in + Firestore sync (v2)
 *
 * Design rules:
 *  - Local-first: the app works fully without an account or internet.
 *  - The Firebase SDK is downloaded only for people who sign in (or were signed in before).
 *  - Nothing is ever overwritten silently: if cloud and device differ, the person chooses,
 *    and a local backup is kept before cloud data replaces anything.
 *  - Pushes use a transaction, so a stale device can't overwrite a newer version from another device.
 */
const cfg = window.FIREBASE_CONFIG || {};
const placeholder = (v) => !v || /^PASTE_/.test(String(v));
const configured = !placeholder(cfg.apiKey) && !placeholder(cfg.projectId) && !placeholder(cfg.appId);

const SDK = "10.12.2";
const SDK_BASE = `https://www.gstatic.com/firebasejs/${SDK}/`;
const SYNC_KEYS = ["focus_tafra_os_v1", "focus_student_data_v1"]; // theme + workflow stay per-device
const META_KEY = "focus_cloud_meta_v2";      // { uid, lastCloudMs, dirty }
const HINT_KEY = "focus_cloud_hint";          // "1" => load SDK at startup to restore session
const BACKUP_KEY = "focus_backup_pre_cloud";
const MAX_BYTES = 900 * 1024;                 // Firestore doc limit is 1 MiB
let rev = 0;                                  // bumps on every local edit; protects edits made during a push

const $ = (s, r = document) => r.querySelector(s);
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
             set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
             del: (k) => { try { localStorage.removeItem(k); } catch {} } };
const toast = (m) => (typeof window.toast === "function" ? window.toast(m) : console.log("[toast]", m));
const readMeta = () => { try { return JSON.parse(ls.get(META_KEY)) || {}; } catch { return {}; } };
const writeMeta = (patch) => { const m = { ...readMeta(), ...patch }; ls.set(META_KEY, JSON.stringify(m)); return m; };
const deviceId = (() => { let d = ls.get("focus_device_id"); if (!d) { d = Math.random().toString(36).slice(2, 12); ls.set("focus_device_id", d); } return d; })();

let sdk = null, app = null, auth = null, db = null, provider = null;
let currentUser = null, applying = false, pushTimer = null, pushing = false, status = "local", lastCheck = 0;

/* ---------- UI ---------- */
const STATUS_TEXT = {
  local: ["محفوظ على جهازك", "LOCAL FIRST"],
  syncing: ["جارٍ المزامنة…", "SYNCING"],
  synced: ["متزامن مع حسابك ✓", "CLOUD SYNC"],
  pending: ["بانتظار الاتصال", "OFFLINE"],
  error: ["تعذّرت المزامنة", "RETRY"],
  conflict: ["محتاج قرارك", "CHOOSE"],
};
function setStatus(s, extra) {
  status = s;
  const [t, sub] = STATUS_TEXT[s] || STATUS_TEXT.local;
  const txt = $("#syncStatusText"), sb = $("#syncStatusSub"), dot = $("#syncDot"), card = $("#syncStatusCard");
  if (txt) txt.textContent = t; if (sb) sb.textContent = sub;
  if (card) card.dataset.state = s; if (dot) dot.dataset.state = s;
  const long = $("#cloudStatusLong");
  if (long) {
    if (!configured) long.textContent = "الحفظ السحابي غير مفعّل على هذا الموقع. تقدمك محفوظ على جهازك.";
    else if (!currentUser) long.textContent = "أنت غير مسجّل. تقدمك محفوظ على هذا الجهاز فقط. سجّل بجوجل لتحفظه وتفتحه من أي جهاز.";
    else long.textContent = `مسجّل كـ ${currentUser.email || currentUser.displayName || "حسابك"} — ${({ synced: "كل بياناتك متزامنة.", syncing: "جارٍ حفظ التغييرات…", pending: "في انتظار الاتصال بالإنترنت لإرسال آخر تغييراتك.", error: "حصلت مشكلة في الحفظ السحابي، هنعيد المحاولة.", conflict: "في فرق بين الجهاز والسحابة، اختر النسخة المناسبة." })[s] || ""}${extra ? " " + extra : ""}`;
  }
}
function feedback(msg) { const f = $("#cloudFeedback"); if (f) f.textContent = msg || ""; }

function updateAuthUI(user) {
  currentUser = user || null; window.currentUser = currentUser;
  const loginBtn = $("#loginBtn"), pill = $("#userAuthPill"), name = $("#authUserName"), dot = $("#userAuthPill .topbar-user-dot");
  const signIn = $("#cloudSignIn"), syncNow = $("#cloudSyncNow"), del = $("#cloudDelete");
  if (!configured) {
    if (loginBtn) loginBtn.style.display = "none";
    if (signIn) { signIn.disabled = true; signIn.textContent = "غير مفعّل"; }
    return;
  }
  if (currentUser) {
    if (loginBtn) loginBtn.style.display = "none";
    if (pill) pill.classList.add("show");
    if (name) name.textContent = currentUser.displayName || (currentUser.email || "").split("@")[0] || "حسابي";
    if (dot) {
      dot.title = "متصل بالسحابة — " + (currentUser.email || "");
      if (currentUser.photoURL) { dot.style.backgroundImage = `url("${String(currentUser.photoURL).replace(/"/g, "")}")`; dot.style.backgroundSize = "cover"; dot.style.backgroundPosition = "center"; }
    }
    if (signIn) { signIn.textContent = "تسجيل الخروج"; signIn.dataset.mode = "out"; }
    if (syncNow) syncNow.hidden = false; if (del) del.hidden = false;
  } else {
    if (loginBtn) loginBtn.style.display = "inline-flex";
    if (pill) pill.classList.remove("show");
    if (dot) dot.style.backgroundImage = "";
    if (signIn) { signIn.textContent = "تسجيل الدخول بجوجل"; signIn.dataset.mode = "in"; signIn.disabled = false; }
    if (syncNow) syncNow.hidden = true; if (del) del.hidden = true;
  }
}

function notice(message, actions = []) {
  let bar = $("#focusNotice");
  if (!bar) { bar = document.createElement("div"); bar.id = "focusNotice"; bar.className = "focus-notice"; bar.setAttribute("role", "status"); document.body.appendChild(bar); }
  bar.innerHTML = "";
  const span = document.createElement("span"); span.textContent = message; bar.appendChild(span);
  actions.forEach(([label, fn]) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", () => { bar.remove(); fn && fn(); }); bar.appendChild(b); });
  const x = document.createElement("button"); x.type = "button"; x.className = "x"; x.setAttribute("aria-label", "إغلاق"); x.textContent = "×"; x.addEventListener("click", () => bar.remove()); bar.appendChild(x);
}

function choose(title, body, options) {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "onb-overlay"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", title);
    const card = document.createElement("div"); card.className = "onb-card cloud-dialog";
    const h = document.createElement("h2"); h.textContent = title; const p = document.createElement("p"); p.textContent = body;
    const row = document.createElement("div"); row.className = "onb-actions stack";
    options.forEach((o, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn " + (i === 0 ? "btn-primary" : "btn-secondary"); b.textContent = o.label; b.addEventListener("click", () => { el.remove(); resolve(o.value); }); row.appendChild(b); });
    card.append(h, p, row); el.appendChild(card); document.body.appendChild(el); row.querySelector("button").focus();
  });
}

/* ---------- local data helpers ---------- */
const readLocal = () => { const o = {}; SYNC_KEYS.forEach((k) => { const v = ls.get(k); if (v !== null) o[k] = v; }); return o; };
const localHasData = () => SYNC_KEYS.some((k) => ls.get(k) !== null);
const same = (a, b) => SYNC_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));
function applyLocal(payload) {
  applying = true;
  try { SYNC_KEYS.forEach((k) => { if (typeof payload[k] === "string") ls.set(k, payload[k]); else ls.del(k); }); }
  finally { applying = false; }
}
function backupLocal() { ls.set(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), data: readLocal() })); }
function reloadOnce() {
  const last = Number(sessionStorage.getItem("focus_reload_at") || 0);
  if (Date.now() - last < 8000) { document.dispatchEvent(new Event("focus:data-replaced")); return; }
  sessionStorage.setItem("focus_reload_at", String(Date.now()));
  setTimeout(() => location.reload(), 350);
}

/* ---------- SDK ---------- */
async function loadSdk() {
  if (sdk) return sdk;
  const [a, au, fs] = await Promise.all([
    import(SDK_BASE + "firebase-app.js"), import(SDK_BASE + "firebase-auth.js"), import(SDK_BASE + "firebase-firestore.js")]);
  sdk = { ...a, ...au, ...fs };
  app = sdk.initializeApp(cfg); auth = sdk.getAuth(app); db = sdk.getFirestore(app);
  provider = new sdk.GoogleAuthProvider(); provider.setCustomParameters({ prompt: "select_account" });
  return sdk;
}
const stateRef = (uid) => sdk.doc(db, "users", uid, "state", "data");

/* ---------- sync ---------- */
function buildDoc(payload, ms) { return { schema: 2, updatedMs: ms, updatedAt: new Date(ms).toISOString(), deviceId, payload }; }

let reconciling = false;

async function push(force = false) {
  if (!currentUser || !configured || pushing) return;
  const meta = readMeta();
  if (!force && !meta.dirty) return;
  if (!navigator.onLine) { setStatus("pending"); return; }
  const payload = readLocal();
  const size = new Blob([JSON.stringify(payload)]).size;
  if (size > MAX_BYTES) { setStatus("error"); notice("بياناتك كبيرة جدًا للحفظ السحابي. صدّر نسخة احتياطية وقلّل الملاحظات الطويلة.", [["الإعدادات", () => window.openPage && window.openPage("settings")]]); return; }
  pushing = true; const myRev = rev; setStatus("syncing");
  try {
    const ref = stateRef(currentUser.uid);
    const ms = Date.now();
    let conflict = false;
    await sdk.runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const known = Number(readMeta().lastCloudMs || 0);
      if (snap.exists() && Number(snap.data().updatedMs || 0) > known && snap.data().deviceId !== deviceId) { conflict = true; return; }
      tx.set(ref, buildDoc(payload, ms));
    });
    if (conflict) {
      pushing = false;
      if (reconciling) {
        setStatus("conflict");
        notice("في نسخة أحدث على حسابك من جهاز آخر.", [["راجع", () => { reconciling = false; reconcile(); }]]);
      } else { await reconcile(); }
      return;
    }
    writeMeta({ uid: currentUser.uid, lastCloudMs: ms, dirty: rev !== myRev });
    setStatus("synced");
    if (rev !== myRev) schedulePush();
  } catch (e) {
    console.warn("[cloud] push failed", e && e.code || e);
    writeMeta({ dirty: true });
    setStatus(navigator.onLine ? "error" : "pending");
  } finally { pushing = false; }
}
function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(() => push(), 1500); }

async function reconcile() {
  if (!currentUser || !configured || reconciling) return;
  reconciling = true;
  try { await reconcileInner(); } finally { reconciling = false; }
}
async function reconcileInner() {
  setStatus("syncing");
  let snap;
  try { snap = await sdk.getDoc(stateRef(currentUser.uid)); }
  catch (e) { console.warn("[cloud] read failed", e && e.code || e); setStatus(navigator.onLine ? "error" : "pending"); return; }
  const meta = readMeta();
  const cloud = snap.exists() ? snap.data() : null;
  const local = readLocal(), has = localHasData();
  const linked = meta.uid === currentUser.uid;

  if (meta.uid && meta.uid !== currentUser.uid && has) {   // device holds ANOTHER account's data
    backupLocal(); applyLocal({});
    writeMeta({ uid: currentUser.uid, lastCloudMs: 0, dirty: false });
    if (cloud) { applyLocal(cloud.payload || {}); writeMeta({ lastCloudMs: Number(cloud.updatedMs || 0) }); }
    setStatus("synced");
    toast("تم تبديل الحساب. بيانات الحساب السابق اتشالت من الجهاز (محفوظ منها نسخة احتياطية) ☁️");
    reloadOnce(); return;
  }
  if (!cloud) {                       // nothing in the cloud yet
    if (has) { await push(true); toast("تم ربط حسابك وحفظ تقدمك ☁️"); } else { writeMeta({ uid: currentUser.uid, lastCloudMs: 0, dirty: false }); setStatus("synced"); }
    return;
  }
  const cloudPayload = cloud.payload || {};
  const cloudMs = Number(cloud.updatedMs || 0);
  if (has && same(local, cloudPayload)) { writeMeta({ uid: currentUser.uid, lastCloudMs: cloudMs, dirty: false }); setStatus("synced"); return; }
  if (!has) {                          // fresh device: just download
    applyLocal(cloudPayload); writeMeta({ uid: currentUser.uid, lastCloudMs: cloudMs, dirty: false });
    toast("تمت استعادة بياناتك المحفوظة ☁️"); setStatus("synced"); reloadOnce(); return;
  }
  if (linked && cloudMs === Number(meta.lastCloudMs || 0)) {   // we are ahead of cloud
    await push(true); return;
  }
  if (linked && !meta.dirty) {         // cloud is newer and we have no unsynced edits
    backupLocal(); applyLocal(cloudPayload); writeMeta({ lastCloudMs: cloudMs, dirty: false });
    toast("تم تحديث بياناتك من جهاز آخر ☁️"); setStatus("synced"); reloadOnce(); return;
  }
  // real conflict (first link with data on both sides, or edits on two devices)
  setStatus("conflict");
  const when = cloud.updatedAt ? new Date(cloud.updatedAt).toLocaleString("ar-EG") : "غير معروف";
  const pick = await choose("لقينا بيانات مختلفة",
    `في حسابك نسخة محفوظة (آخر تحديث: ${when}) وعلى هذا الجهاز نسخة مختلفة. اختر اللي تكمل بيه — وهنحتفظ بنسخة من بيانات الجهاز احتياطيًا.`,
    [{ label: "استخدم نسخة حسابي (السحابة)", value: "cloud" }, { label: "استخدم بيانات هذا الجهاز وارفعها", value: "local" }, { label: "لاحقًا", value: "later" }]);
  if (pick === "cloud") { backupLocal(); applyLocal(cloudPayload); writeMeta({ uid: currentUser.uid, lastCloudMs: cloudMs, dirty: false }); setStatus("synced"); toast("تم تحميل نسخة حسابك ☁️"); reloadOnce(); }
  else if (pick === "local") { backupLocal(); writeMeta({ uid: currentUser.uid, lastCloudMs: cloudMs, dirty: true }); await push(true); toast("تم رفع بيانات جهازك لحسابك ☁️"); }
  else { setStatus("pending"); }
}

async function checkRemote() {
  if (!currentUser || !navigator.onLine || Date.now() - lastCheck < 60000 || readMeta().dirty) return;
  lastCheck = Date.now();
  try {
    const snap = await sdk.getDoc(stateRef(currentUser.uid));
    if (snap.exists() && Number(snap.data().updatedMs || 0) > Number(readMeta().lastCloudMs || 0) && snap.data().deviceId !== deviceId) {
      notice("في تحديثات جديدة على حسابك من جهاز آخر.", [["حدّث الآن", () => reconcile()]]);
    }
  } catch { /* silent */ }
}

/* ---------- auth actions ---------- */
const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|Twitter|; wv\)|WhatsApp/i.test(navigator.userAgent);

async function signIn() {
  if (!configured) { toast("الحفظ السحابي غير مفعّل على هذا الموقع."); return; }
  if (inApp) {
    notice("جوجل بتمنع تسجيل الدخول من داخل متصفح التطبيقات (فيسبوك/إنستجرام/واتساب…). افتح الرابط في Chrome أو Safari.",
      [["نسخ الرابط", () => { navigator.clipboard && navigator.clipboard.writeText(location.href).then(() => toast("تم نسخ الرابط")); }]]);
    return;
  }
  if (!navigator.onLine) { toast("تسجيل الدخول محتاج اتصال بالإنترنت."); return; }
  try {
    setStatus("syncing"); await loadSdk(); ls.set(HINT_KEY, "1");
    attachAuthListener();
    const r = await sdk.signInWithPopup(auth, provider);
    toast("أهلاً " + (r.user.displayName || "بيك") + " ✓");
  } catch (err) {
    setStatus(currentUser ? status : "local");
    const c = err && err.code;
    if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return;
    if (c === "auth/popup-blocked") { try { await sdk.signInWithRedirect(auth, provider); return; } catch {} toast("المتصفح منع النافذة المنبثقة. اسمح بالـ Popups للموقع وجرّب تاني."); }
    else if (c === "auth/unauthorized-domain" || c === "auth/operation-not-allowed") { console.error("[cloud] add this domain in Firebase → Authentication → Settings → Authorized domains:", location.hostname); toast("تسجيل الدخول غير مُعدّ لهذا الدومين بعد."); }
    else if (c === "auth/network-request-failed") toast("مشكلة في الاتصال. جرّب تاني.");
    else { console.error("[cloud] sign-in", err); toast("تعذّر تسجيل الدخول. جرّب تاني."); }
  }
}
async function signOutUser() {
  try { if (auth) await sdk.signOut(auth); } catch {}
  ls.del(HINT_KEY); // keep meta.uid: it records WHICH account the data on this device belongs to
  updateAuthUI(null); setStatus("local"); feedback("");
  toast("تم تسجيل الخروج. بياناتك لسه على هذا الجهاز — امسحها من الإعدادات لو الجهاز مش بتاعك.");
}
async function deleteAccount() {
  if (!currentUser) return;
  const ok = await choose("حذف الحساب نهائيًا؟", "هيتم حذف بياناتك المحفوظة في السحابة وحساب الدخول نهائيًا. بيانات هذا الجهاز مش هتتمسح. لا يمكن التراجع.",
    [{ label: "إلغاء", value: false }, { label: "نعم، احذف حسابي", value: true }]);
  if (!ok) return;
  const run = async () => {
    const uid = currentUser.uid;
    await sdk.deleteDoc(stateRef(uid)).catch(() => {});
    await sdk.deleteDoc(sdk.doc(db, "users", uid));
    await sdk.deleteUser(auth.currentUser);
  };
  try { await run(); }
  catch (e) {
    if (e && e.code === "auth/requires-recent-login") {
      try { await sdk.reauthenticateWithPopup(auth.currentUser, provider); await run(); }
      catch (e2) { feedback("تعذّر الحذف. سجّل خروج ودخول من جديد وجرّب تاني."); return; }
    } else { feedback("تعذّر الحذف. جرّب تاني."); return; }
  }
  ls.del(HINT_KEY); ls.del(BACKUP_KEY); writeMeta({ uid: null, dirty: false }); updateAuthUI(null); setStatus("local");
  toast("تم حذف حسابك وبياناتك السحابية.");
}

let listening = false;
function attachAuthListener() {
  if (listening || !sdk) return; listening = true;
  sdk.onAuthStateChanged(auth, async (user) => {
    updateAuthUI(user);
    if (!user) { setStatus("local"); return; }
    ls.set(HINT_KEY, "1");
    try { await sdk.setDoc(sdk.doc(db, "users", user.uid), { name: user.displayName || "", email: user.email || "", photoURL: user.photoURL || "", lastVisit: sdk.serverTimestamp() }, { merge: true }); } catch {}
    await reconcile();
  });
}

/* ---------- hooks ---------- */
const proto = Storage.prototype, origSet = proto.setItem, origDel = proto.removeItem;
function markDirty(key) {
  if (applying || !currentUser || !SYNC_KEYS.includes(key)) return;
  rev++; writeMetaRaw(); schedulePush();
}
function writeMetaRaw() { const m = JSON.parse(origGet(META_KEY) || "{}"); m.dirty = true; origSet.call(localStorage, META_KEY, JSON.stringify(m)); }
const origGet = (k) => { try { return Storage.prototype.getItem.call(localStorage, k); } catch { return null; } };
proto.setItem = function (k, v) { origSet.call(this, k, v); if (this === localStorage) markDirty(k); };
proto.removeItem = function (k) { origDel.call(this, k); if (this === localStorage) markDirty(k); };

window.addEventListener("online", () => { if (currentUser && readMeta().dirty) push(); });
window.addEventListener("offline", () => { if (currentUser) setStatus("pending"); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkRemote(); });

window.FocusCloud = {
  configured, get status() { return status; }, get user() { return currentUser; },
  signIn, signOut: signOutUser, deleteAccount,
  syncNow: async () => { lastCheck = 0; feedback(""); if (!currentUser) return; await reconcile(); feedback(status === "synced" ? "تمت المزامنة ✓" : ""); },
  afterLocalReset: () => { if (currentUser) { writeMeta({ dirty: true }); schedulePush(); } },
};

/* ---------- boot ---------- */
function wire() {
  updateAuthUI(null); setStatus("local");
  const lb = $("#loginBtn"); if (lb) lb.addEventListener("click", signIn);
  const lo = $("#logoutBtn"); if (lo) lo.addEventListener("click", signOutUser);
  const si = $("#cloudSignIn"); if (si) si.addEventListener("click", () => (si.dataset.mode === "out" ? signOutUser() : signIn()));
  const sn = $("#cloudSyncNow"); if (sn) sn.addEventListener("click", () => window.FocusCloud.syncNow());
  const dl = $("#cloudDelete"); if (dl) dl.addEventListener("click", deleteAccount);
  if (configured && ls.get(HINT_KEY) === "1" && navigator.onLine) {
    loadSdk().then(() => { attachAuthListener(); sdk.getRedirectResult && sdk.getRedirectResult(auth).catch(() => {}); }).catch((e) => console.warn("[cloud] sdk load failed", e));
  } else if (!configured) {
    console.info("[cloud] firebase-config.js still has PASTE_ placeholders — cloud sync is disabled (the site itself works normally).");
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
