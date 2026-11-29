/* FOCUS LAB × TAFRA OS — platform layer (v2)
 * streak logic, live home stats, week chart, encyclopedia reader, onboarding, accessibility.
 * Loaded after app.js and student.js. Everything here is defensive: a failure never breaks the app. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { console.warn("[FocusPlus]", e); } };
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DAY_AR = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

  /* ---------- streak & history ---------- */
  function normalizeStudent(s) {
    if (!s || typeof s !== "object") return s;
    if (!s.history || typeof s.history !== "object") s.history = {};
    const today = ymd(), yest = ymd(addDays(-1));
    if (s.streak && s.lastActiveDate !== today && s.lastActiveDate !== yest) s.streak = 0; // missed a day
    return s;
  }
  function recordActivity(s) {
    normalizeStudent(s);
    const today = ymd(), yest = ymd(addDays(-1));
    if (s.lastActiveDate === today && s.streak >= 1) { /* already counted today */ }
    else if (s.lastActiveDate === yest && s.streak >= 1) s.streak += 1;
    else s.streak = 1;
    s.lastActiveDate = today;
    s.bestStreak = Math.max(s.bestStreak || 0, s.streak);
  }
  function recordMinutes(s, minutes) {
    normalizeStudent(s);
    const today = ymd();
    s.history[today] = (s.history[today] || 0) + (Number(minutes) || 0);
    const cutoff = ymd(addDays(-60));
    Object.keys(s.history).forEach((k) => { if (k < cutoff) delete s.history[k]; });
  }

  /* ---------- week chart in the student hub ---------- */
  function renderWeek() {
    const banner = $(".student-hero-banner");
    if (!banner || typeof window.getStudentState !== "function") return;
    let box = $("#weekChart");
    if (!box) {
      box = document.createElement("div");
      box.id = "weekChart"; box.className = "week-chart";
      const grid = $(".student-stats-grid", banner);
      (grid || banner).insertAdjacentElement(grid ? "afterend" : "beforeend", box);
    }
    const s = window.getStudentState();
    const hist = s.history || {};
    const days = [...Array(7)].map((_, i) => { const d = addDays(i - 6); return { d, key: ymd(d), v: hist[ymd(d)] || 0 }; });
    const max = Math.max(30, ...days.map((x) => x.v));
    const total = days.reduce((a, x) => a + x.v, 0);
    box.innerHTML = `<div class="week-chart-head"><b>آخر 7 أيام</b><span>${total} دقيقة مركّزة · أفضل سلسلة ${Number(s.bestStreak) || Number(s.streak) || 0} 🔥</span></div>
      <div class="week-bars" role="img" aria-label="دقائق المذاكرة في آخر سبعة أيام">${days.map((x) =>
        `<div class="week-col${x.key === ymd() ? " today" : ""}" title="${x.v} دقيقة"><i style="height:${Math.max(4, Math.round((x.v / max) * 100))}%"></i><small>${DAY_AR[x.d.getDay()]}</small></div>`).join("")}</div>`;
  }

  /* ---------- live home stats (no more fake numbers) ---------- */
  const syncHome = safe(() => {
    const D = (window.APP && window.APP.D) || window.FOCUS_DATA || {};
    const len = (k) => (Array.isArray(D[k]) ? D[k].length : 0);
    const total = ["arabic_books", "western_works", "people", "ideas", "research_cards", "tools", "journey"].reduce((a, k) => a + len(k), 0);
    const ribbon = $("#ribbonAssets"); if (ribbon && total) ribbon.textContent = total.toLocaleString("en");
    const st = window.APP && window.APP.getState && window.APP.getState();
    const done = new Set((st && st.journey && st.journey.completed) || []);
    const names = ["التطهير", "البناء", "التكثيف", "الماستري"];
    const weekDone = (w) => [...Array(7)].every((_, i) => done.has(w * 7 + i + 1));
    let current = names.findIndex((_, w) => !weekDone(w)); if (current < 0) current = 3;
    const pills = $("#bentoWeekPills");
    if (pills) pills.innerHTML = names.map((n, w) => {
      const cls = weekDone(w) ? "done" : (w === current ? "current" : "");
      return `<span class="week-pill ${cls}">الأسبوع ${w + 1}: ${n}${cls === "done" ? " ✓" : cls === "current" ? " ●" : ""}</span>`;
    }).join("");
    const meta = $("#bentoJourneyMeta");
    if (meta) meta.textContent = done.size ? `أنجزت ${done.size} / 28 يومًا` : "ابدأ يومك الأول";
    renderWeek();
  });

  /* ---------- encyclopedia reader (lazy: ~1MB of text is only fetched on demand) ---------- */
  const arch = { index: null, cache: {}, active: null, shown: 0 };
  const PAGE = 20000;
  async function loadIndex() {
    if (arch.index) return arch.index;
    const r = await fetch("content/index.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("index");
    arch.index = await r.json();
    return arch.index;
  }
  async function loadDoc(d) {
    if (arch.cache[d.id]) return arch.cache[d.id];
    const r = await fetch(d.file); if (!r.ok) throw new Error("doc");
    return (arch.cache[d.id] = await r.text());
  }
  async function renderArchive(host) {
    host.innerHTML = `<div class="archive-shell"><div class="archive-list" id="archList"><div class="empty-state">جارٍ التحميل…</div></div>
      <div class="archive-viewer"><div class="archive-bar"><h3 id="archTitle">اختر مستندًا</h3><a class="btn btn-secondary btn-small" id="archDl" hidden download>تحميل الملف ↓</a></div>
      <input class="field" id="archSearch" type="search" placeholder="ابحث داخل المستند…" aria-label="بحث داخل المستند" hidden/>
      <pre class="archive-pre" id="archText" dir="auto" tabindex="0"></pre><button class="btn btn-secondary" id="archMore" hidden>عرض المزيد ↓</button></div></div>`;
    try {
      const idx = await loadIndex();
      const list = $("#archList", host);
      list.innerHTML = idx.map((d) => `<button class="archive-doc-button${arch.active && arch.active.id === d.id ? " active" : ""}" data-doc="${esc(d.id)}">${esc(d.title)}<small>${esc(d.description)} · ${(d.bytes / 1024).toFixed(0)} KB</small></button>`).join("");
      $$("[data-doc]", list).forEach((b) => b.addEventListener("click", () => openDoc(idx.find((x) => x.id === b.dataset.doc), host)));
      if (arch.active) openDoc(arch.active, host);
    } catch (e) {
      $("#archList", host).innerHTML = `<div class="empty-state">تعذّر تحميل الموسوعة. تأكد من اتصالك بالإنترنت وجرّب تاني.</div>`;
    }
  }
  async function openDoc(d, host) {
    arch.active = d;
    $$("[data-doc]", host).forEach((b) => b.classList.toggle("active", b.dataset.doc === d.id));
    $("#archTitle", host).textContent = d.title;
    const dl = $("#archDl", host); dl.href = d.file; dl.hidden = false;
    const out = $("#archText", host), more = $("#archMore", host), q = $("#archSearch", host);
    out.textContent = "جارٍ التحميل…"; q.hidden = true; q.value = ""; more.hidden = true;
    let text;
    try { text = await loadDoc(d); } catch (e) { out.textContent = "تعذّر تحميل المستند."; return; }
    q.hidden = false; arch.shown = PAGE;
    const paint = () => {
      out.textContent = text.slice(0, arch.shown);
      more.hidden = arch.shown >= text.length;
    };
    paint();
    more.onclick = () => { arch.shown += PAGE; paint(); };
    let t;
    q.oninput = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const term = q.value.trim().toLowerCase();
        if (!term) { arch.shown = PAGE; paint(); return; }
        const low = text.toLowerCase(), snips = []; let pos = 0;
        while ((pos = low.indexOf(term, pos)) >= 0 && snips.length < 40) {
          snips.push(text.slice(Math.max(0, pos - 240), Math.min(text.length, pos + term.length + 420)).replace(/\n{3,}/g, "\n\n"));
          pos += term.length || 1;
        }
        more.hidden = true;
        out.textContent = snips.length ? `${snips.length} مقطع مطابق:\n\n` + snips.join("\n\n────────────────\n\n") : "لا توجد مطابقة داخل هذا المستند.";
      }, 250);
    };
  }

  /* ---------- notifications (opt-in only) ---------- */
  const askNotify = () => {};
  async function enableNotify() {
    if (!("Notification" in window)) { window.toast && window.toast("المتصفح ده مبيدعمش التنبيهات."); return; }
    const p = await Notification.requestPermission();
    window.toast && window.toast(p === "granted" ? "تم تفعيل تنبيه انتهاء الجلسة ✓" : "التنبيهات مقفولة من إعدادات المتصفح.");
  }
  function notifyDone(msg) {
    window.toast && window.toast(msg);
    try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
    if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
      const opts = { body: msg, icon: "assets/icons/icon-192.png", tag: "focus-session", lang: "ar", dir: "rtl" };
      navigator.serviceWorker && navigator.serviceWorker.ready
        ? navigator.serviceWorker.ready.then((r) => r.showNotification("FOCUS LAB", opts)).catch(() => new Notification("FOCUS LAB", opts))
        : new Notification("FOCUS LAB", opts);
    }
  }

  /* ---------- onboarding (first visit only) ---------- */
  const ONB = "focus_onboarded_v2";
  function onboarding() {
    try { if (localStorage.getItem(ONB)) return; } catch (e) { return; }
    const slides = [
      { i: "🎯", t: "أهلًا في FOCUS LAB", p: "مساحة واحدة للمذاكرة العميقة، وكسر التسويف، وتنفيذ المهام — بتشتغل بدون إنترنت." },
      { i: "☁️", t: "احفظ تقدمك", p: "تقدمك محفوظ على جهازك تلقائيًا. لو سجّلت بجوجل، هتلاقيه نفسه على أي جهاز تاني." },
      { i: "⚡", t: "ابدأ بخطوة صغيرة", p: "افتح «بوابة شباب الجامعة»، اضبط مؤقت 25 دقيقة، وخلّي أول جلسة هي البداية." },
    ];
    let n = 0;
    const el = document.createElement("div");
    el.className = "onb-overlay"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "مقدمة سريعة");
    const draw = () => {
      const s = slides[n], last = n === slides.length - 1;
      el.innerHTML = `<div class="onb-card"><div class="onb-ico" aria-hidden="true">${s.i}</div><h2>${s.t}</h2><p>${s.p}</p>
        <div class="onb-dots">${slides.map((_, k) => `<i class="${k === n ? "on" : ""}"></i>`).join("")}</div>
        <div class="onb-actions">${last ? `<button class="btn btn-secondary" data-onb="login">سجّل بجوجل</button><button class="btn btn-primary" data-onb="done">ابدأ</button>` : `<button class="btn btn-secondary" data-onb="skip">تخطّي</button><button class="btn btn-primary" data-onb="next">التالي</button>`}</div></div>`;
      const first = el.querySelector(".btn-primary"); first && first.focus();
    };
    const close = () => { try { localStorage.setItem(ONB, "1"); } catch (e) {} el.remove(); };
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-onb]"); if (!b) return;
      const a = b.dataset.onb;
      if (a === "next") { n++; draw(); } else if (a === "login") { close(); const l = $("#loginBtn"); l && l.click(); } else close();
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    draw(); document.body.appendChild(el);
  }

  /* ---------- accessibility ---------- */
  function a11y() {
    $$("button, a").forEach((el) => {
      if (!el.getAttribute("aria-label") && !el.textContent.trim() && el.title) el.setAttribute("aria-label", el.title);
    });
    $$(".nav-item.active, .mobile-nav-pill.active").forEach((el) => el.setAttribute("aria-current", "page"));
    const more = $("#mobileMoreBtn");
    if (more) more.addEventListener("click", () => { const sb = $("#sidebar"); sb && sb.classList.toggle("open"); });
    document.addEventListener("click", (e) => {
      const sb = $("#sidebar");
      if (sb && sb.classList.contains("open") && !e.target.closest("#sidebar, #mobileMoreBtn, #mobileMenuBtn")) sb.classList.remove("open");
    });
    // focus trap + restore for dialogs
    const sel = "#toolModal, #commandPalette, #neuroSosModal, #shareCardModal, .onb-overlay";
    const FOC = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
    const prev = new WeakMap();
    const isOpen = (m) => m.classList.contains("open") || m.classList.contains("active") || m.classList.contains("show");
    new MutationObserver((muts) => muts.forEach((mu) => {
      const m = mu.target; if (!m.matches || !m.matches(sel)) return;
      if (isOpen(m) && !prev.has(m)) { prev.set(m, document.activeElement); setTimeout(() => { const f = m.querySelector(FOC); f && f.focus(); }, 50); }
      else if (!isOpen(m) && prev.has(m)) { const p = prev.get(m); prev.delete(m); p && p.focus && p.focus(); }
    })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const m = $$(sel).find(isOpen); if (!m) return;
      const f = $$(FOC, m).filter((x) => x.offsetParent !== null); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  /* ---------- wiring ---------- */
  window.FocusPlus = { normalizeStudent, recordActivity, recordMinutes, syncHome, renderWeek, renderArchive, askNotify, notifyDone, enableNotify, ymd };
  window.__baseTitle = document.title;

  function boot() {
    safe(a11y)();
    safe(() => window.updateStudentBanner && window.updateStudentBanner())();
    safe(() => { if (typeof window.getStudentState === "function") { const s = window.getStudentState(); const el = $("#topbarStreakVal"); if (el) el.textContent = `${Number(s.streak) || 0} أيام`; } })();
    syncHome();
    const nb = $("#notifyBtn"); nb && nb.addEventListener("click", enableNotify);
    setTimeout(safe(onboarding), 1200);
  }
  document.addEventListener("focus:student-updated", safe(() => { renderWeek(); const s = window.getStudentState(); const el = $("#topbarStreakVal"); if (el) el.textContent = `${Number(s.streak) || 0} أيام`; }));
  document.addEventListener("focus:data-replaced", safe(() => { safe(() => window.updateStudentBanner && window.updateStudentBanner())(); syncHome(); }));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
