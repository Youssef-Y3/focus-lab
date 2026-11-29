/* PWA: service worker registration, update notice, install button */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    const had = !!navigator.serviceWorker.controller;
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!had) return;
      const bar = document.createElement("div");
      bar.className = "focus-notice"; bar.setAttribute("role", "status");
      bar.innerHTML = '<span>تم تحديث التطبيق لنسخة أحدث.</span><button type="button">حدّث الآن</button><button type="button" class="x" aria-label="إغلاق">×</button>';
      bar.children[1].onclick = () => location.reload(); bar.children[2].onclick = () => bar.remove();
      document.body.appendChild(bar);
    });
  }
  let deferred = null;
  const btn = () => $("#installAppBtn"), help = () => $("#installHelp");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; if (btn()) btn().hidden = false; });
  window.addEventListener("appinstalled", () => { deferred = null; if (btn()) btn().hidden = true; window.toast && window.toast("تم تثبيت التطبيق ✓"); });
  document.addEventListener("DOMContentLoaded", () => {
    if (standalone) { if (help()) help().textContent = "التطبيق مثبّت عندك بالفعل ✓"; return; }
    if (btn()) btn().addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; btn().hidden = true; });
    if (/iphone|ipad|ipod/i.test(navigator.userAgent) && help()) help().textContent = "على آيفون: افتح الموقع في Safari، اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».";
  });
})();
