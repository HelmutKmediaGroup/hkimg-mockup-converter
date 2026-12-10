/* HKIMG MockUp-Converter – Offline-Cache. Version 2026-12-10k */
const CACHE = "hkimg-mockup-20261210k";
const V = ["tshirt-schwarz-vorne", "tshirt-weiss-vorne", "tshirt-schwarz-hinten", "hoodie-schwarz-vorne", "hoodie-weiss-vorne", "hoodie-schwarz-hinten"];
const KI_CACHE = "hkimg-mockup-ki";
const FILES = ["index.html", "app.js", "engine.js", "io.js", "templates.js", "ki.js", "fonts.css", "manifest.webmanifest",
  "vendor/jszip.min.js", "vendor/jspdf.umd.min.js", "vendor/ag-psd.mjs", "vendor/pdf.min.mjs", "vendor/pdf.worker.min.mjs",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon-64.png",
  ...V.flatMap(n => [`vorlagen/${n}.jpg`, `vorlagen/${n}.mask.png`, `vorlagen/${n}.thumb.jpg`]), "vorlagen/hoodie-schwarz-vorne.occ.png", "vorlagen/hoodie-weiss-vorne.occ.png"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  // nur eigene alte Versionen löschen (Vektor-Converter und Einteilungsbogen auf derselben Domain bleiben unberührt)
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hkimg-mockup-") && k !== CACHE && k !== KI_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin) return;
  // KI-Modell und KI-Laufzeit: beim ersten Einsatz laden, danach offline
  if (url.pathname.includes("/ki/") || url.pathname.includes("/vendor/ort")) {
    e.respondWith(caches.open(KI_CACHE).then(async c => { const hit = await c.match(r); if (hit) return hit; const res = await fetch(r); if (res.ok) c.put(r, res.clone()); return res; }));
    return;
  }
  if (url.pathname.endsWith("/manifest.webmanifest")) {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); return res; }).catch(() => caches.match(r)));
    return;
  }
  // Eigener Programmcode (HTML, JS, CSS): immer zuerst aus dem Netz, damit Seite und Code nie aus verschiedenen Versionen stammen
  if (!url.pathname.includes("/vendor/") && /\.(m?js|css)$/.test(url.pathname)) {
    e.respondWith(fetch(r, { cache: "no-cache" }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true })));
    return;
  }
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put("index.html", cp)); return res; }).catch(() => caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r)));
});
