/* HKIMG MockUp-Converter – Bedienung */
import { PRODUCTS, TEMPLATES, AUTO_ZONES, TECHS, techWarning } from "./templates.js";
import { Engine } from "./engine.js";
import * as IO from "./io.js";

const $ = id => document.getElementById(id);
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const MAX_PIX = IOS ? 16.7e6 : 60e6;

let E;
try { E = new Engine(); } catch (e) { setTimeout(() => note("bad", "Dieser Browser kann keine 3D-Grafik (WebGL 2) berechnen. Bitte eine aktuelle Version von Chrome, Edge, Safari oder Firefox verwenden."), 50); }

const S = {
  logo: null, src: "lib", product: "tshirt", tpl: null, zones: [], sel: 0, cache: {},
  def: { tech: 2, recolor: false, hex: "#31b7bc", opacity: 1, light: .85, disp: .45, bend: 0 },
  mode: "edit", zoom: 1, panX: 0, panY: 0, cmp: 50, collect: [], mine: [], busy: false
};
window.__hkimg = S;

/* ---------- kleine Helfer ---------- */
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
let toastT; function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 3200); }
function note(kind, text) { const n = $("notes"), d = document.createElement("div"); d.className = "note " + kind; d.textContent = text; n.prepend(d); while (n.children.length > 4) n.lastChild.remove(); }
const setV = (id, v, s) => { const a = $(id); if (a.textContent !== String(v)) { a.textContent = v; a.classList.remove("bump"); void a.offsetWidth; a.classList.add("bump"); } if (s !== undefined) $(id + "-s").textContent = s; };
function busy(on, t) { S.busy = on; $("busy").hidden = !on; if (t) $("busy-t").textContent = t; }
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function rngFill(el) { const p = (el.value - el.min) / (el.max - el.min) * 100; el.style.setProperty("--p", p + "%"); }

/* ---------- Auswahllisten füllen ---------- */
function fillSelects() {
  const p = $("f-prod"); p.innerHTML = "";
  for (const x of PRODUCTS) { const o = new Option(x.ready ? x.name : `${x.name} – Version ${x.ver}`, x.id); o.disabled = !x.ready; p.add(o); }
  p.value = S.product;
  const t = $("f-tech"); t.innerHTML = "";
  for (const x of TECHS) t.add(new Option(`${x.name} – ${x.note}`, x.id));
  t.value = S.def.tech;
}

/* ---------- Grundmotive ---------- */
async function loadTemplate(t, quiet) {
  if (!quiet) busy(true, "Grundmotiv wird geladen");
  try {
    const img = t.imgEl || (t.imgEl = await IO.loadImage(t.img));
    const mask = t.mask ? (t.maskEl || (t.maskEl = await IO.loadImage(t.mask))) : (t.maskCanvas || null);
    if (!t.small) { const s = 256 / Math.max(img.naturalWidth, img.naturalHeight); t.small = IO.canvas(img.naturalWidth * s, img.naturalHeight * s); t.small.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, t.small.width, t.small.height); }
    const occ = t.occ ? (t.occEl || (t.occEl = await IO.loadImage(t.occ))) : null;
    if (S.tpl && S.zones.length) S.cache[S.tpl.id] = S.zones;
    S.tpl = t; E && E.setBase(img, mask, occ);
    S.zones = S.cache[t.id] || t.zones.map((z, i) => makeZone(z, i === 0));
    S.sel = Math.min(S.sel, S.zones.length - 1); if (S.sel < 0) S.sel = 0;
    $("img-org").src = t.img; $("img-org").hidden = S.mode !== "cmp";
    $("empty").hidden = !!S.logo;
    $("b-redetect").hidden = !t.own;
    S.zoom = 1; S.panX = S.panY = 0;
    renderZoneList(); syncZoneUI(); layout(); draw();
    markTpl();
  } catch (e) { note("bad", e.message); }
  if (!quiet) busy(false);
}

function makeZone(z, on) {
  const d = S.def;
  return { id: z.id, name: z.name, rect: z.rect, on, tech: d.tech, recolor: d.recolor, hex: d.hex, opacity: d.opacity, light: d.light, disp: d.disp, bend: d.bend,
    c: null, w: 0, h: 0, s: 1, r: 0, off: [[0, 0], [0, 0], [0, 0], [0, 0]], ref: .5, refDark: false };
}

/* Logo in die Zone einpassen (Seitenverhältnis bleibt) */
function fitZone(z) {
  const [bw, bh] = E.baseSize, r = z.rect, zx = r[0] * bw, zy = r[1] * bh, zw = (r[2] - r[0]) * bw, zh = (r[3] - r[1]) * bh;
  const ar = S.logo ? S.logo.canvas.width / S.logo.canvas.height : 1.5;
  let w = zw, h = zw / ar; if (h > zh) { h = zh; w = zh * ar; }
  const top = z.id === "brust" || z.id === "ruecken";
  z.w = w; z.h = h; z.c = [zx + zw / 2, top ? zy + h / 2 : zy + zh / 2];
  z.s = 1; z.r = 0; z.off = [[0, 0], [0, 0], [0, 0], [0, 0]];
  updateRef(z);
}
function quadOf(z) {
  const cs = Math.cos(z.r * Math.PI / 180), sn = Math.sin(z.r * Math.PI / 180);
  const base = [[-z.w / 2, -z.h / 2], [z.w / 2, -z.h / 2], [z.w / 2, z.h / 2], [-z.w / 2, z.h / 2]];
  return base.map((b, k) => { const x = (b[0] + z.off[k][0]) * z.s, y = (b[1] + z.off[k][1]) * z.s; return [z.c[0] + x * cs - y * sn, z.c[1] + x * sn + y * cs]; });
}
function updateRef(z) {
  const [bw, bh] = E.baseSize, q = quadOf(z), xs = q.map(p => p[0] / bw), ys = q.map(p => p[1] / bh);
  const st = IO.zoneStats(S.tpl.small, [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(1, Math.max(...xs)), Math.min(1, Math.max(...ys))]);
  z.ref = st.lum; z.refDark = st.lum < 0.32;
}

/* ---------- Zeichnen ---------- */
let raf = 0, dirtyRef = false;
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawNow(); }); }
function engineZones(zones) {
  for (const z of zones) if (!z.c) fitZone(z);
  return zones.map(z => ({ on: z.on && !!S.logo, tech: z.tech, opacity: z.opacity, recolor: z.recolor, color: hexRgb(z.hex), bend: z.bend * Math.PI / 180,
    ref: z.ref, light: z.light, disp: z.disp * 22, quad: quadOf(z), logoW: S.logo ? S.logo.canvas.width : 1, logoH: S.logo ? S.logo.canvas.height : 1 }));
}
function drawNow() {
  if (!E || !S.tpl) return;
  for (const z of S.zones) if (!z.c) fitZone(z);
  const out = $("out"), st = $("stage").getBoundingClientRect(), [bw, bh] = E.baseSize;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const sc = Math.min(st.width / bw, st.height / bh) * S.zoom * dpr;
  const W = Math.max(64, Math.min(Math.round(bw * Math.min(sc, 1)), 2600)), H = Math.round(W * bh / bw);
  if (out.width !== W || out.height !== H) { out.width = W; out.height = H; }
  const t0 = performance.now();
  E.render(out, engineZones(S.zones), { transparent: $("f-bg").value === "cut" });
  const ms = performance.now() - t0;
  setV("k-time", ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(1) + " s");
  drawOverlay(); kpis();
}

function drawOverlay() {
  const ov = $("ov"), [bw, bh] = E.baseSize; ov.setAttribute("viewBox", `0 0 ${bw} ${bh}`);
  document.querySelectorAll(".hdl").forEach(h => h.remove());
  if (!S.logo) { ov.innerHTML = ""; return; }
  let html = "";
  S.zones.forEach((z, i) => {
    if (!z.on) return;
    const q = quadOf(z), pts = q.map(p => p.join(",")).join(" ");
    html += `<polygon class="q${i === S.sel ? "" : " other"}" data-i="${i}" points="${pts}"/>`;
    if (i !== S.sel) html += `<text class="zr-lbl" x="${q[0][0]}" y="${q[0][1] - 10}" font-size="${bw / 60}">${z.name}</text>`;
  });
  ov.innerHTML = html;
  const z = S.zones[S.sel];
  if (z && z.on && S.mode === "edit") quadOf(z).forEach((p, k) => {
    const h = document.createElement("div"); h.className = "hdl"; h.dataset.k = k;
    h.style.left = (p[0] / bw * 100) + "%"; h.style.top = (p[1] / bh * 100) + "%"; $("cv").appendChild(h);
  });
}

function layout() {
  if (!S.tpl || !E) return;
  const st = $("stage").getBoundingClientRect(), [bw, bh] = E.baseSize, cv = $("cv");
  const sc = Math.min((st.width - 24) / bw, (st.height - 24) / bh) * S.zoom, w = bw * sc, h = bh * sc;
  cv.style.width = w + "px"; cv.style.height = h + "px";
  cv.style.left = ((st.width - w) / 2 + S.panX) + "px"; cv.style.top = ((st.height - h) / 2 + S.panY) + "px";
  $("z-val").textContent = Math.round(S.zoom * 100) + " %";
  const hd = $("handle"); hd.style.left = (parseFloat(cv.style.left) + w * S.cmp / 100) + "px";
  $("img-org").style.clipPath = `inset(0 ${100 - S.cmp}% 0 0)`;
}

/* ---------- Kennzahlen ---------- */
function kpis() {
  const t = S.tpl; if (!t) return;
  const z = S.zones[S.sel], on = S.zones.filter(z => z.on);
  const pn = (PRODUCTS.find(p => p.id === t.product) || {}).name || t.name;
  setV("k-prod", pn, `${t.own ? "eigenes Foto" : (t.color || "")} · ${t.view === "hinten" ? "Rückseite" : "Vorderseite"}`);
  setV("k-zones", S.logo ? on.length + " / " + S.zones.length : "–", on.map(z => z.name).join(", "));
  setV("k-tech", z ? TECHS[z.tech].name : "–", z ? (z.recolor ? "einfarbig " + z.hex.toUpperCase() : "Originalfarben") : "");
  setV("k-logo", S.logo ? `${S.logo.canvas.width} px` : "–", S.logo ? `× ${S.logo.canvas.height} · ${S.logo.name}` : "");
  const [W, H] = outSize(); setV("k-out", `${Math.max(W, H)} px`, `${W} × ${H} · ${$("f-fmt").value.toUpperCase()}${$("f-bg").value === "cut" ? " · transparent" : ""}`);
  $("out-hint").textContent = IOS && +$("f-res").value === 6000 ? "iPhone/iPad: max. ca. 4400 px" : "";
}
function outSize(res) {
  const [bw, bh] = E ? E.baseSize : [3, 4]; let L = res || +$("f-res").value;
  let W = bw >= bh ? L : Math.round(L * bw / bh), H = bw >= bh ? Math.round(L * bh / bw) : L;
  if (W * H > MAX_PIX) { const k = Math.sqrt(MAX_PIX / (W * H)); W = Math.floor(W * k); H = Math.floor(H * k); }
  return [W, H];
}

/* ---------- Zonen-Liste und Regler ---------- */
function renderZoneList() {
  const box = $("zones"); box.innerHTML = "";
  S.zones.forEach((z, i) => {
    const r = document.createElement("div"); r.className = "zr" + (i === S.sel ? " sel" : "");
    r.innerHTML = `<input type="checkbox" ${z.on ? "checked" : ""} aria-label="${z.name} aktiv"><b>${z.name}</b><span>${TECHS[z.tech].name}</span>`;
    r.querySelector("input").addEventListener("click", e => { e.stopPropagation(); z.on = e.target.checked; if (z.on) { S.sel = i; } renderZoneList(); syncZoneUI(); draw(); });
    r.addEventListener("click", () => { S.sel = i; if (!z.on) z.on = true; renderZoneList(); syncZoneUI(); draw(); });
    box.appendChild(r);
  });
}
function syncZoneUI() {
  const z = S.zones[S.sel]; if (!z) return;
  $("f-tech").value = z.tech;
  $("f-size").value = Math.round(z.s * 100); $("f-rot").value = z.r;
  $("f-light").value = Math.round(z.light * 100); $("f-disp").value = Math.round(z.disp * 100);
  $("f-bend").value = z.bend; $("f-opa").value = Math.round(z.opacity * 100);
  document.querySelectorAll(".sw-b").forEach(b => b.classList.toggle("on", z.recolor ? b.dataset.c === z.hex : b.dataset.c === "orig"));
  if (z.recolor) $("f-col").value = z.hex;
  outputs(); techWarn();
}
function outputs() {
  $("o-size").textContent = $("f-size").value + " %"; $("o-rot").textContent = $("f-rot").value + "°";
  $("o-light").textContent = $("f-light").value + " %"; $("o-disp").textContent = $("f-disp").value + " %";
  $("o-bend").textContent = $("f-bend").value + "°"; $("o-opa").textContent = $("f-opa").value + " %";
  document.querySelectorAll(".rng").forEach(rngFill);
}
function techWarn() { const z = S.zones[S.sel]; $("tech-warn").textContent = z && S.tpl ? techWarning(z.tech, S.tpl.product, z.refDark) : ""; }

function bindZoneControls() {
  const cur = () => S.zones[S.sel];
  $("f-tech").addEventListener("change", e => { const z = cur(); if (!z) return; z.tech = S.def.tech = +e.target.value; renderZoneList(); techWarn(); draw(); });
  const live = (id, fn) => $(id).addEventListener("input", e => { const z = cur(); if (!z) return; fn(z, +e.target.value); outputs(); draw(); });
  live("f-size", (z, v) => { z.s = v / 100; });
  live("f-rot", (z, v) => { z.r = v; });
  live("f-light", (z, v) => { z.light = S.def.light = v / 100; });
  live("f-disp", (z, v) => { z.disp = S.def.disp = v / 100; });
  live("f-bend", (z, v) => { z.bend = v; });
  live("f-opa", (z, v) => { z.opacity = S.def.opacity = v / 100; });
  ["f-size", "f-rot"].forEach(id => $(id).addEventListener("change", () => { const z = cur(); if (z) { updateRef(z); techWarn(); draw(); } }));
  document.querySelectorAll(".sw-b").forEach(b => b.addEventListener("click", () => {
    const z = cur(); if (!z) return;
    if (b.dataset.c === "orig") { z.recolor = S.def.recolor = false; } else { z.recolor = S.def.recolor = true; z.hex = S.def.hex = b.dataset.c; }
    syncZoneUI(); draw();
  }));
  $("f-col").addEventListener("input", e => { const z = cur(); if (!z) return; z.recolor = S.def.recolor = true; z.hex = S.def.hex = e.target.value; document.querySelectorAll(".sw-b").forEach(b => b.classList.remove("on")); draw(); });
  $("b-center").addEventListener("click", () => { const z = cur(); if (!z || !z.c) return; z.c[0] = (z.rect[0] + z.rect[2]) / 2 * E.baseSize[0]; updateRef(z); draw(); });
  $("b-reset").addEventListener("click", () => { const z = cur(); if (!z) return; fitZone(z); syncZoneUI(); draw(); });
  $("b-redetect").addEventListener("click", () => { if (S.tpl && S.tpl.own) { autoZones(S.tpl); S.cache[S.tpl.id] = null; S.zones = S.tpl.zones.map((z, i) => makeZone(z, i === 0)); renderZoneList(); syncZoneUI(); draw(); toast("Zonen neu erkannt"); } });
}

/* ---------- Logo ---------- */
document.addEventListener("change", e => { if (e.target && e.target.name === "logo-bg" && lastLogoFile) takeLogo(lastLogoFile); });
let lastLogoFile = null;
async function takeLogo(file) {
  if (!file) return;
  lastLogoFile = file;
  busy(true, "Logo wird gelesen");
  try {
    const r = await IO.readLogo(file, { bgMode: (document.querySelector('input[name="logo-bg"]:checked') || {}).value || "outer", maxDim: Math.min(3072, E ? E.maxTex : 3072) });
    S.logo = r;
    E.setLogo(0, r.canvas); E.setLogo(1, r.canvas); E.setLogo(2, r.canvas); E.setLogo(3, r.canvas);
    $("logo-th").src = r.canvas.toDataURL("image/png");
    $("logo-nm").textContent = r.name;
    $("logo-sub").textContent = `${r.canvas.width} × ${r.canvas.height} px · ${r.removed === "white" ? "Weiß entfernt und freigestellt" : r.removed ? "außen freigestellt" : r.opaque ? "mit Hintergrund" : "transparent"}`;
    $("logo-prev").hidden = false; $("empty").hidden = true;
    for (const id in S.cache) if (S.cache[id]) S.cache[id].forEach(z => z.c = null);
    S.zones.forEach(z => z.c = null);
    ["b-dl", "b-batch", "b-batch-top", "b-add", "b-vprompt"].forEach(id => $(id).disabled = false);
    if (!S.tpl) await loadTemplate(TEMPLATES[0]); else draw();
    toast("Logo geladen – Ecken ziehen für Perspektive");
  } catch (e) { note("bad", e.message); toast(e.message); }
  busy(false);
}

/* ---------- Vorlagenauswahl ---------- */
function libFor(product) { return TEMPLATES.filter(t => t.product === product); }
function tplCard(t, mine) {
  const b = document.createElement("div"); b.className = "tpl"; b.dataset.id = t.id; b.tabIndex = 0; b.setAttribute("role", "button");
  b.innerHTML = `<img alt="" loading="lazy" src="${t.thumb || t.img}"><b>${t.name}</b><span>${t.view === "hinten" ? "Rückseite" : "Vorderseite"}</span>`;
  b.addEventListener("click", () => loadTemplate(t));
  b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); loadTemplate(t); } });
  if (mine) { const d = document.createElement("button"); d.className = "del"; d.type = "button"; d.title = "Vorlage löschen"; d.textContent = "×";
    d.addEventListener("click", async e => { e.stopPropagation(); await IO.deleteTemplate(t.id); await refreshMine(); toast("Vorlage gelöscht"); }); b.appendChild(d); }
  return b;
}
function renderLib() {
  const g = $("tpl-lib"); g.innerHTML = ""; libFor(S.product).forEach(t => g.appendChild(tplCard(t)));
  const m = $("w-mine"); m.innerHTML = "";
  const mine = S.mine.filter(t => t.product === S.product);
  if (mine.length) {
    const by = {}; mine.forEach(t => (by[t.kunde || "Ohne Kunde"] ||= []).push(t));
    for (const k of Object.keys(by).sort()) { const h = document.createElement("div"); h.className = "grp"; h.textContent = "Eigene Vorlagen · " + k; m.appendChild(h);
      const gg = document.createElement("div"); gg.className = "tpl-grid"; by[k].forEach(t => gg.appendChild(tplCard(t, true))); m.appendChild(gg); }
  }
  markTpl();
}
function markTpl() { document.querySelectorAll(".tpl").forEach(b => b.classList.toggle("sel", S.tpl && b.dataset.id === S.tpl.id)); }
async function refreshMine() {
  for (const t of S.mine) { if (t.img && t.img.startsWith("blob:")) URL.revokeObjectURL(t.img); }
  const list = await IO.listTemplates();
  S.mine = list.map(r => ({ id: r.id, product: r.product, name: r.name, view: r.view, kunde: r.kunde, own: true, img: URL.createObjectURL(r.img), mask: r.mask ? URL.createObjectURL(r.mask) : null, zones: r.zones }));
  renderLib();
}

/* ---------- Eigenes Produktfoto ---------- */
function autoZones(t) {
  const b = t.bbox, key = `${t.product}-${t.view}`, def = AUTO_ZONES[key] || AUTO_ZONES["tshirt-vorne"];
  t.zones = def.map(z => ({ id: z.id, name: z.name, rect: [b[0] + z.rel[0] * (b[2] - b[0]), b[1] + z.rel[1] * (b[3] - b[1]), b[0] + z.rel[2] * (b[2] - b[0]), b[1] + z.rel[3] * (b[3] - b[1])] }));
}
let ownFile = null;
async function takeOwn(file) {
  if (!file) return; if (file.size > IO.MAX_BYTES) { note("bad", "Die Datei ist größer als 300 MB."); return; }
  busy(true, "Produkt wird erkannt");
  try {
    const url = URL.createObjectURL(file), img = await IO.loadImage(url);
    let det;
    try { det = await IO.detectProductAI(img, t => { $("busy-t").textContent = t; }); } catch (e) { console.warn(e); det = null; }
    if (!det || !det.ok) det = IO.detectProduct(img);
    const t = { id: "own-" + Date.now(), own: true, product: S.product, view: $("f-view").value, name: (PRODUCTS.find(p => p.id === S.product) || {}).name + " (eigenes Foto)", img: url, imgEl: img, maskCanvas: det.mask, mask: null, bbox: det.bbox };
    autoZones(t); ownFile = { file, t };
    if (!det.ok) note("warn", "Der Produktumriss war nicht eindeutig. Die Druckzonen bitte von Hand ziehen – Ecken und Fläche lassen sich frei bewegen.");
    $("b-save-tpl").disabled = false;
    busy(false); await loadTemplate(t);
    toast(det.ok ? `Produkt erkannt (${det.model === "präzise" ? "Präzisions-KI" : det.model === "schnell" ? "schnelle KI" : "Bildanalyse"}) – Druckzonen gesetzt` : "Zonen bitte prüfen");
  } catch (e) { note("bad", e.message); busy(false); }
}
async function saveOwn() {
  if (!ownFile || !S.tpl || !S.tpl.own) return;
  const t = S.tpl, kunde = $("f-kunde-t").value.trim();
  const [bw, bh] = E.baseSize;
  const zones = S.zones.map(z => { const q = quadOf(z), xs = q.map(p => p[0] / bw), ys = q.map(p => p[1] / bh); return { id: z.id, name: z.name, rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; });
  const mask = t.maskCanvas ? await IO.toBlob(t.maskCanvas, "image/png") : null;
  await IO.saveTemplate({ id: t.id, product: t.product, view: t.view, kunde, name: `${(PRODUCTS.find(p => p.id === t.product) || {}).name} ${kunde ? "– " + kunde : "(eigen)"}`, img: ownFile.file, mask, zones });
  await refreshMine(); toast("Vorlage gespeichert – sie bleibt auf diesem Gerät");
}

/* ---------- Ausgabe ---------- */
function fileBase(t, extra = "") { return IO.safeName(`mockup-${t.name}-${t.view}${extra}`).toLowerCase(); }
async function renderFull(res, transparent, opt = {}) {
  const [W, H] = outSize(res), c = IO.canvas(W, H);
  E.render(c, engineZones(S.zones), { transparent, ...opt });
  return c;
}
async function downloadCurrent() {
  if (!S.logo || !S.tpl) return;
  const fmt = $("f-fmt").value, tr = $("f-bg").value === "cut";
  busy(true, "Mockup wird in voller Auflösung berechnet"); await tick();
  try {
    const t0 = performance.now(); let blob, ext = fmt;
    if (fmt === "psd") {
      const comp = await renderFull(null, tr);
      const layers = [{ name: "Produkt (Grundmotiv)", canvas: await renderFull(null, tr, { mode: 2 }) }];
      S.zones.forEach((z, i) => { if (z.on) { const c = IO.canvas(comp.width, comp.height); E.render(c, engineZones(S.zones), { transparent: tr, mode: 1, layer: i }); layers.push({ name: `Logo – ${z.name} (${TECHS[z.tech].name})`, canvas: c }); } });
      blob = await IO.exportPsd(comp.width, comp.height, layers, comp);
    } else blob = await IO.exportImage(await renderFull(null, tr), fmt, tr);
    IO.download(blob, fileBase(S.tpl) + "." + ext);
    const ms = performance.now() - t0; toast(`Fertig in ${(ms / 1000).toFixed(1)} s – ${(blob.size / 1048576).toFixed(1)} MB`);
    draw();
  } catch (e) { note("bad", "Export fehlgeschlagen: " + e.message); }
  busy(false);
}

async function batchAll() {
  if (!S.logo) return;
  const fmt = $("f-fmt").value === "psd" ? "png" : $("f-fmt").value, tr = $("f-bg").value === "cut";
  const all = [...TEMPLATES.filter(t => (PRODUCTS.find(p => p.id === t.product) || {}).ready), ...S.mine];
  const keep = S.tpl, files = [];
  busy(true, "Alle Vorlagen werden berechnet");
  try {
    for (let i = 0; i < all.length; i++) {
      $("busy-t").textContent = `Vorlage ${i + 1} von ${all.length}: ${all[i].name}`; await tick();
      await loadTemplate(all[i], true);
      const c = await renderFull(Math.min(+$("f-res").value, 4000), tr);
      files.push({ name: fileBase(all[i], "-" + (i + 1)) + "." + fmt, blob: await IO.exportImage(c, fmt, tr) });
      addStrip(c, all[i].name + (all[i].view === "hinten" ? " hinten" : ""));
    }
    $("busy-t").textContent = "ZIP wird gepackt"; await tick();
    IO.download(await IO.zipBlobs(files), IO.safeName(`mockups-${$("f-kunde").value || "hkimg"}`).toLowerCase() + ".zip");
    toast(`${files.length} Mockups als ZIP gespeichert`);
    if ($("f-fmt").value === "psd") note("info", "Im ZIP liegen PNG-Dateien. PSD mit Ebenen gibt es über „Mockup herunterladen“ einzeln.");
  } catch (e) { note("bad", "Stapel fehlgeschlagen: " + e.message); }
  if (keep) await loadTemplate(keep, true); busy(false);
}

function addStrip(c, label, removable) {
  const s = IO.canvas(184, Math.min(244, 184 * c.height / c.width)); s.getContext("2d").drawImage(c, 0, 0, s.width, s.height);
  const f = document.createElement("figure"); f.innerHTML = `<img alt=""><figcaption></figcaption>`;
  f.querySelector("img").src = s.toDataURL("image/jpeg", .85); f.querySelector("figcaption").textContent = label;
  if (removable) { const b = document.createElement("button"); b.type = "button"; b.textContent = "×"; b.title = "Aus Freigabe entfernen"; b.onclick = () => { f.remove(); S.collect.splice(S.collect.findIndex(x => x.fig === f), 1); updFree(); }; f.appendChild(b); removable.fig = f; }
  $("strip").appendChild(f); f.scrollIntoView({ block: "nearest", inline: "end" });
}

/* ---------- Freigabe ---------- */
function updFree() { $("b-free").disabled = !S.collect.length; $("b-free").textContent = S.collect.length ? `Freigabe-PDF erstellen (${S.collect.length})` : "Freigabe-PDF erstellen"; }
async function addToFree() {
  if (!S.logo || !S.tpl) return;
  const c = await renderFull(1800, false);
  const on = S.zones.filter(z => z.on);
  const item = { title: `${S.tpl.name} – ${S.tpl.view === "hinten" ? "Rückseite" : "Vorderseite"}`, jpg: c.toDataURL("image/jpeg", .9), w: c.width, h: c.height,
    facts: [["Produkt", S.tpl.name], ["Ansicht", S.tpl.view === "hinten" ? "Rückseite" : "Vorderseite"], ["Druckzonen", on.map(z => z.name).join(", ") || "–"],
      ["Veredelung", [...new Set(on.map(z => TECHS[z.tech].name))].join(", ")], ["Logofarbe", on.map(z => z.recolor ? z.hex.toUpperCase() : "Originalfarben").filter((v, i, a) => a.indexOf(v) === i).join(", ")], ["Logodatei", S.logo.name]] };
  S.collect.push(item); addStrip(c, item.title, item); updFree(); toast("Zur Freigabe hinzugefügt");
}
async function makeFree() {
  if (!S.collect.length) return;
  busy(true, "Freigabe-PDF wird erstellt"); await tick();
  try {
    const path = document.querySelector("#logo-top path").getAttribute("d");
    const logo = await IO.svgToCanvas(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="24 26 1144 578"><path d="${path}" fill="#31b7bc"/></svg>`, 900);
    const datum = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const blob = await IO.freigabePdf({ kunde: $("f-kunde").value.trim(), projekt: $("f-proj").value.trim(), datum, items: S.collect, logoPng: logo.toDataURL("image/png") });
    IO.download(blob, IO.safeName(`freigabe-${$("f-kunde").value || "kunde"}-${datum}`).toLowerCase() + ".pdf");
    toast("Freigabe-PDF gespeichert");
  } catch (e) { note("bad", "PDF fehlgeschlagen: " + e.message); }
  busy(false);
}

/* ---------- Video-Prompt ---------- */
const MOVES = {
  turn: "the camera slowly orbits 360 degrees around the product, smooth and steady, the product stays centered",
  push: "slow cinematic push-in towards the logo, shallow depth of field, gentle parallax",
  wind: "a soft breeze moves the fabric naturally, subtle folds ripple across the print, camera static",
  light: "studio light slowly sweeps from left to right, highlights glide over the fabric and the print"
};
async function videoPrompt() {
  if (!S.logo || !S.tpl) return;
  const on = S.zones.filter(z => z.on), tech = [...new Set(on.map(z => TECHS[z.tech].name))].join(" and ");
  const tool = $("f-vtool").value, mv = MOVES[$("f-vmove").value];
  const p = `Product video, 5 seconds, photorealistic. Start frame is the attached mockup of a ${S.tpl.name.toLowerCase().replace("schwarz", "black").replace("weiß", "white").replace("t-shirt", "t-shirt").replace("hoodie", "hoodie")} with a ${tech} logo print. ${mv}. Keep the logo exactly as in the start frame: same shape, same letters, same colors, no distortion, no new text. Clean studio background, soft diffused light, high detail fabric texture.${tool === "kling" ? " Mode: Professional, 1080p." : tool === "veo" ? " 1080p, no audio." : ""}`;
  try { await navigator.clipboard.writeText(p); } catch (e) { note("info", p); }
  const c = await renderFull(2000, false); IO.download(await IO.exportImage(c, "png", false), fileBase(S.tpl, "-video-start") + ".png");
  const names = { veo: "Google Flow/Veo", kling: "Kling", seedance: "Seedance", higgsfield: "Higgsfield" };
  toast(`Prompt kopiert und Startbild gespeichert – in ${names[tool]} als Image-to-Video einfügen`);
}

/* ---------- Bühne: Ziehen, Zoomen, Vergleich ---------- */
function toBase(e) { const r = $("cv").getBoundingClientRect(), [bw, bh] = E.baseSize; return [(e.clientX - r.left) / r.width * bw, (e.clientY - r.top) / r.height * bh]; }
function bindStage() {
  const st = $("stage"); let drag = null;
  st.addEventListener("pointerdown", e => {
    if (!S.tpl || !E) return;
    const t = e.target;
    if (t.classList.contains("hdl")) drag = { kind: "corner", k: +t.dataset.k };
    else if (t.classList.contains("q") && S.mode === "edit") {
      const i = +t.dataset.i; if (i !== S.sel) { S.sel = i; renderZoneList(); syncZoneUI(); draw(); }
      const z = S.zones[S.sel]; drag = { kind: "move", p: toBase(e), c: [...z.c] };
    } else if (t.closest("#knob")) drag = { kind: "cmp" };
    else drag = { kind: "pan", x: e.clientX, y: e.clientY, px: S.panX, py: S.panY };
    st.setPointerCapture(e.pointerId); if (drag.kind === "pan") st.classList.add("grab"); e.preventDefault();
  });
  st.addEventListener("pointermove", e => {
    if (!drag) return; const z = S.zones[S.sel];
    if (drag.kind === "corner") {
      const p = toBase(e), cs = Math.cos(-z.r * Math.PI / 180), sn = Math.sin(-z.r * Math.PI / 180);
      const dx = p[0] - z.c[0], dy = p[1] - z.c[1], lx = (dx * cs - dy * sn) / z.s, ly = (dx * sn + dy * cs) / z.s;
      const b = [[-z.w / 2, -z.h / 2], [z.w / 2, -z.h / 2], [z.w / 2, z.h / 2], [-z.w / 2, z.h / 2]][drag.k];
      z.off[drag.k] = [lx - b[0], ly - b[1]]; draw();
    } else if (drag.kind === "move") { const p = toBase(e); z.c = [drag.c[0] + p[0] - drag.p[0], drag.c[1] + p[1] - drag.p[1]]; draw(); }
    else if (drag.kind === "cmp") { const r = $("cv").getBoundingClientRect(); S.cmp = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)); layout(); }
    else { S.panX = drag.px + e.clientX - drag.x; S.panY = drag.py + e.clientY - drag.y; layout(); }
  });
  const end = () => { if (drag && (drag.kind === "corner" || drag.kind === "move")) { const z = S.zones[S.sel]; updateRef(z); techWarn(); draw(); } drag = null; st.classList.remove("grab"); };
  st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
  st.addEventListener("wheel", e => { if (!S.tpl) return; e.preventDefault(); zoomTo(S.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
  $("z-in").onclick = () => zoomTo(S.zoom * 1.25); $("z-out").onclick = () => zoomTo(S.zoom / 1.25); $("z-fit").onclick = () => { S.panX = S.panY = 0; zoomTo(1); };
  document.querySelectorAll("#t-mode button").forEach(b => b.addEventListener("click", () => {
    S.mode = b.dataset.mode; document.querySelectorAll("#t-mode button").forEach(x => x.setAttribute("aria-pressed", x === b));
    const c = S.mode === "cmp"; st.classList.toggle("cmp", c); $("img-org").hidden = !c; $("handle").hidden = !c; $("tag-l").hidden = !c; $("tag-r").hidden = !c;
    layout(); draw();
  }));
  document.querySelectorAll("#t-bg button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("#t-bg button").forEach(x => x.setAttribute("aria-pressed", x === b));
    st.classList.remove("bg-check", "bg-white", "bg-dark"); st.classList.add("bg-" + b.dataset.bg);
  }));
  $("knob").addEventListener("keydown", e => { if (e.key === "ArrowLeft") S.cmp = Math.max(0, S.cmp - 5); else if (e.key === "ArrowRight") S.cmp = Math.min(100, S.cmp + 5); else return; e.preventDefault(); layout(); });
  addEventListener("keydown", e => {
    if (S.mode !== "edit" || !S.logo || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const z = S.zones[S.sel]; if (!z || !z.c) return; const st = e.shiftKey ? 20 : 4;
    const m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key]; if (!m) return;
    e.preventDefault(); z.c = [z.c[0] + m[0], z.c[1] + m[1]]; draw();
  });
  new ResizeObserver(() => { layout(); draw(); }).observe(st);
}
function zoomTo(z) { S.zoom = Math.max(0.5, Math.min(8, z)); if (S.zoom <= 1) { S.panX = S.panY = 0; } layout(); draw(); }

/* ---------- Dateien ziehen ---------- */
function bindDrop(el, input, fn) {
  el.addEventListener("click", e => { if (e.target !== input) input.click(); });
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  input.addEventListener("click", e => e.stopPropagation());
  input.addEventListener("change", () => { fn(input.files[0]); input.value = ""; });
  ["dragenter", "dragover"].forEach(t => el.addEventListener(t, e => { e.preventDefault(); el.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => el.addEventListener(t, e => { e.preventDefault(); el.classList.remove("over"); }));
  el.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) fn(f); });
}

/* ---------- Start ---------- */
function init() {
  fillSelects(); outputs();
  bindDrop($("drop"), $("f-logo"), takeLogo);
  $("b-logo-dl").onclick = async () => {
    if (!S.logo) return;
    const mode = (document.querySelector('input[name="logo-bg"]:checked') || {}).value;
    const base = S.logo.name.replace(/\.[^.]+$/, ""), extra = S.logo.removed === "white" ? "-ohne-weiss" : S.logo.removed ? "-freigestellt" : "";
    IO.download(await IO.toBlob(S.logo.canvas, "image/png"), IO.safeName(base + extra) + ".png");
    toast(mode === "org" ? "Logo heruntergeladen" : "Freigestelltes Logo heruntergeladen");
  };
  $("b-logo-del").onclick = () => {
    if (!S.logo) return;
    S.logo = null; lastLogoFile = null; $("f-logo").value = "";
    $("logo-prev").hidden = true; $("logo-th").removeAttribute("src"); $("empty").hidden = false;
    ["b-dl", "b-batch", "b-batch-top", "b-add", "b-vprompt"].forEach(id => $(id).disabled = true);
    S.zones.forEach(z => z.c = null); for (const id in S.cache) if (S.cache[id]) S.cache[id].forEach(z => z.c = null);
    draw(); toast("Logo entfernt");
  };
  bindDrop($("drop-own"), $("f-own"), takeOwn);
  $("b-logo").onclick = () => $("f-logo").click();
  const st = $("stage");
  st.addEventListener("dragover", e => { e.preventDefault(); st.classList.add("drag-over"); });
  st.addEventListener("dragleave", () => st.classList.remove("drag-over"));
  st.addEventListener("drop", e => { e.preventDefault(); st.classList.remove("drag-over"); const f = e.dataTransfer.files[0]; if (f) takeLogo(f); });
  $("f-src").addEventListener("change", e => { S.src = e.target.value; $("w-lib").hidden = S.src !== "lib"; $("w-own").hidden = S.src !== "own"; });
  $("f-prod").addEventListener("change", e => { S.product = e.target.value; renderLib(); const t = libFor(S.product)[0]; if (t && S.src === "lib") loadTemplate(t); });
  $("f-view").addEventListener("change", () => { if (S.tpl && S.tpl.own) { S.tpl.view = $("f-view").value; $("b-redetect").click(); } });
  $("b-save-tpl").onclick = saveOwn;
  ["f-fmt", "f-res"].forEach(id => $(id).addEventListener("change", kpis));
  $("f-bg").addEventListener("change", () => { if ($("f-bg").value === "cut" && S.tpl && !S.tpl.mask && !S.tpl.maskCanvas) note("warn", "Für dieses Foto gibt es keine Freistellmaske – der Hintergrund bleibt sichtbar."); draw(); });
  $("b-dl").onclick = downloadCurrent; $("b-batch").onclick = batchAll; $("b-batch-top").onclick = batchAll;
  $("b-add").onclick = addToFree; $("b-free").onclick = makeFree; $("b-vprompt").onclick = videoPrompt;
  bindZoneControls(); bindStage();
  let dip = null; addEventListener("beforeinstallprompt", e => { e.preventDefault(); dip = e; $("b-install").hidden = false; });
  $("b-install").onclick = async () => { if (!dip) return; dip.prompt(); await dip.userChoice; dip = null; $("b-install").hidden = true; };
  renderLib(); refreshMine();
  if (E) loadTemplate(TEMPLATES[0]);
}
init();
