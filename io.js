/* HKIMG MockUp-Converter – Laden, Freistellen, Speichern, Exportieren. Alles lokal im Gerät. */

export const MAX_BYTES = 300 * 1024 * 1024;
const LOGO_MAX = 3072;

export const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => rej(new Error("Bild konnte nicht geladen werden: " + src)); i.src = src; });

export function canvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

/* ---------- Logo laden ---------- */
export async function readLogo(file, { bgMode = "outer", maxDim = LOGO_MAX } = {}) {
  if (file.size > MAX_BYTES) throw new Error("Die Datei ist größer als 300 MB.");
  const name = file.name.toLowerCase(), ext = name.split(".").pop();
  if (ext === "eps" || ext === "ps") throw new Error("EPS wird nicht unterstützt. Bitte das Logo als PDF, AI (PDF-kompatibel) oder SVG speichern.");
  let c;
  if (ext === "svg" || file.type === "image/svg+xml") c = await svgToCanvas(await file.text(), maxDim);
  else if (ext === "pdf" || ext === "ai") c = await pdfToCanvas(await file.arrayBuffer(), maxDim, ext);
  else {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) { throw new Error("Dieses Dateiformat kann der Browser nicht lesen. Möglich sind SVG, PNG, JPG, WebP, PDF und AI."); }
    const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    c = canvas(bmp.width * s, bmp.height * s); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  }
  let removed = false;
  // B: Hintergrund rund um das Logo entfernen (auch bei PNGs mit Alphakanal, deren Rand trotzdem deckend ist)
  if (bgMode !== "org" && opaqueBorder(c)) removed = removeFlatBackground(c, { pockets: false });
  // C: zusätzlich alle weißen Flächen im Logo transparent machen
  if (bgMode === "white") { removeWhite(c); removed = "white"; }
  const opaque = !removed && opaqueBorder(c);
  const t = trim(c);
  return { canvas: t, removed, opaque, name: file.name };
}

export async function svgToCanvas(text, maxDim) {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const svg = doc.documentElement;
  if (svg.nodeName !== "svg") throw new Error("Die SVG-Datei ist beschädigt.");
  let vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(isNaN)) { const w = parseFloat(svg.getAttribute("width")) || 1000, h = parseFloat(svg.getAttribute("height")) || 1000; vb = [0, 0, w, h]; svg.setAttribute("viewBox", vb.join(" ")); }
  const s = maxDim / Math.max(vb[2], vb[3]);
  svg.setAttribute("width", Math.round(vb[2] * s)); svg.setAttribute("height", Math.round(vb[3] * s));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  try {
    const img = await loadImage(url);
    const c = canvas(vb[2] * s, vb[3] * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}

let pdfjs = null;
async function pdfToCanvas(buf, maxDim, ext) {
  const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 1024)));
  if (!head.includes("%PDF")) throw new Error(ext === "ai" ? "Diese AI-Datei wurde ohne PDF-Kompatibilität gespeichert. Bitte in Illustrator mit „PDF-kompatible Datei erstellen“ sichern oder als PDF/SVG exportieren." : "Die PDF-Datei ist beschädigt.");
  if (!pdfjs) { pdfjs = await import("./vendor/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href; }
  const pdf = await pdfjs.getDocument({ data: buf, isEvalSupported: false }).promise;
  const page = await pdf.getPage(1);
  const v1 = page.getViewport({ scale: 1 }), s = maxDim / Math.max(v1.width, v1.height), vp = page.getViewport({ scale: s });
  const c = canvas(vp.width, vp.height);
  await page.render({ canvasContext: c.getContext("2d"), viewport: vp, background: "rgba(0,0,0,0)" }).promise;
  return c;
}

/* Hat das Bild einen sichtbaren, deckenden Hintergrund? (Rand überwiegend deckend) */
function opaqueBorder(c) {
  const W = c.width, H = c.height, d = c.getContext("2d").getImageData(0, 0, W, H).data;
  let n = 0, o = 0; const t = p => { n++; if (d[p * 4 + 3] > 240) o++; };
  for (let x = 0; x < W; x += 2) { t(x); t((H - 1) * W + x); } for (let y = 0; y < H; y += 2) { t(y * W); t(y * W + W - 1); }
  return o / n > 0.6;
}

/* Hintergrund entfernen (wie „Farbbereich auswählen“ in Photoshop):
   1. Hintergrundfarbe und Rauschen am Bildrand messen, Toleranz daraus ableiten
   2. vom Rand aus zusammenhängenden Hintergrund füllen (auch bei leichtem Verlauf)
   3. eingeschlossene Hintergrundinseln (Innenräume von A, O, R …) ebenfalls entfernen
   4. Kanten weich ausblenden und Farbsaum des alten Hintergrunds herausrechnen */
export function removeFlatBackground(c, { pockets = true } = {}) {
  const ctx = c.getContext("2d"), W = c.width, H = c.height, N = W * H, im = ctx.getImageData(0, 0, W, H), d = im.data;
  // Randfarbe (Median je Kanal, nur deckende Pixel)
  const rs = [], gs = [], bs = [];
  const take = p => { if (d[p * 4 + 3] > 240) { rs.push(d[p * 4]); gs.push(d[p * 4 + 1]); bs.push(d[p * 4 + 2]); } };
  for (let x = 0; x < W; x++) { take(x); take(W + x); take((H - 1) * W + x); take((H - 2) * W + x); }
  for (let y = 0; y < H; y++) { take(y * W); take(y * W + 1); take(y * W + W - 1); take(y * W + W - 2); }
  if (rs.length < 8) return false;
  const med = a => { const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
  const bg = [med(rs), med(gs), med(bs)];
  const D = new Float32Array(N);
  for (let p = 0; p < N; p++) { const r = d[p * 4] - bg[0], g = d[p * 4 + 1] - bg[1], b = d[p * 4 + 2] - bg[2]; D[p] = Math.sqrt(r * r + g * g + b * b); }
  // Rauschen am Rand → Toleranz
  const bd = []; for (let x = 0; x < W; x++) { bd.push(D[x], D[(H - 1) * W + x]); } for (let y = 0; y < H; y++) { bd.push(D[y * W], D[y * W + W - 1]); }
  bd.sort((x, y) => x - y);
  const q90 = bd[Math.floor(bd.length * 0.9)];
  const tol = Math.max(24, Math.min(90, q90 * 1.8 + 12));
  // Flutfüllung vom Rand; Nachbarschaftskriterium erlaubt sanfte Verläufe
  const seen = new Uint8Array(N), q = new Int32Array(N); let qh = 0, qt = 0;
  const cd = (p, r) => Math.abs(d[p * 4] - d[r * 4]) + Math.abs(d[p * 4 + 1] - d[r * 4 + 1]) + Math.abs(d[p * 4 + 2] - d[r * 4 + 2]);
  const push = (p, from) => {
    if (seen[p]) return;
    if (D[p] < tol || (from >= 0 && D[p] < tol * 1.7 && cd(p, from) < 9)) { seen[p] = 1; q[qt++] = p; }
  };
  for (let x = 0; x < W; x++) { push(x, -1); push((H - 1) * W + x, -1); }
  for (let y = 0; y < H; y++) { push(y * W, -1); push(y * W + W - 1, -1); }
  while (qh < qt) { const p = q[qh++], x = p % W; if (x > 0) push(p - 1, p); if (x < W - 1) push(p + 1, p); if (p >= W) push(p - W, p); if (p < N - W) push(p + W, p); }
  // eingeschlossene Inseln in Hintergrundfarbe
  if (pockets) {
  const tIn = tol * 0.8, lab = new Int32Array(N); let cur = 0;
  for (let s0 = 0; s0 < N; s0++) {
    if (seen[s0] || lab[s0] || D[s0] >= tIn) continue;
    cur++; qh = qt = 0; q[qt++] = s0; lab[s0] = cur;
    while (qh < qt) { const p = q[qh++], x = p % W;
      const nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < N - W ? p + W : -1];
      for (const r of nb) if (r >= 0 && !seen[r] && !lab[r] && D[r] < tIn) { lab[r] = cur; q[qt++] = r; } }
    if (qt >= 12) for (let i = 0; i < qt; i++) seen[q[i]] = 1;
  }
  }
  // Alpha: Hintergrund 0, Kanten weich, Farbsaum entfernen
  const t0 = tol * 0.55, t1 = Math.max(tol * 2.4, t0 + 40);
  for (let p = 0; p < N; p++) {
    if (seen[p]) { d[p * 4 + 3] = 0; continue; }
    const x = p % W, y = (p / W) | 0;
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (seen[yy * W + xx]) { near = true; break; }
    }
    if (!near) continue;
    const a = Math.max(0, Math.min(1, (D[p] - t0) / (t1 - t0)));
    if (a < 0.04) { d[p * 4 + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) d[p * 4 + k] = Math.max(0, Math.min(255, Math.round(bg[k] + (d[p * 4 + k] - bg[k]) / a)));
    d[p * 4 + 3] = Math.round(d[p * 4 + 3] * a);
  }
  ctx.putImageData(im, 0, 0);
  return true;
}

/* Alle weißen und fast weißen Flächen transparent machen, weiche Übergänge, weißen Saum herausrechnen */
export function removeWhite(c, t0 = 28, t1 = 95) {
  const ctx = c.getContext("2d"), W = c.width, H = c.height, im = ctx.getImageData(0, 0, W, H), d = im.data;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4; if (!d[i + 3]) continue;
    const r = 255 - d[i], g = 255 - d[i + 1], b = 255 - d[i + 2], D = Math.sqrt(r * r + g * g + b * b);
    if (D >= t1) continue;
    const a = Math.max(0, (D - t0) / (t1 - t0));
    if (a < 0.03) { d[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, Math.round(255 + (d[i + k] - 255) / a)));
    d[i + 3] = Math.round(d[i + 3] * a);
  }
  ctx.putImageData(im, 0, 0);
}

/* Auf den sichtbaren Inhalt zuschneiden */
export function trim(c) {
  const ctx = c.getContext("2d"), W = c.width, H = c.height, d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("Im Logo ist nichts zu sehen – die Datei ist leer oder komplett transparent.");
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.01) + 2;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const o = canvas(x1 - x0 + 1, y1 - y0 + 1); o.getContext("2d").drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

/* ---------- Eigenes Produktfoto: Hintergrund und Umriss erkennen ----------
   1. Hintergrund als glatte Fläche schätzen (Polynom aus dem Bildrand)
   2. Hintergrund = nah an dieser Fläche UND ohne Stoffstruktur, vom Rand aus verbunden
   3. größtes Teil behalten, Löcher füllen, Randsaum entfernen, Kante glätten */
function boxBlur(src, W, H, r) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += src[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      out[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
  return out;
}
function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
  for (let k = i + 1; k < n; k++) { const f = A[k][i] / (A[i][i] || 1e-12); for (let j = i; j < n; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; } }
  const x = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / (A[i][i] || 1e-12); } return x; }
const pct = (arr, p) => { const a = Float32Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.floor(a.length * p))] || 0; };

export function detectProduct(img) {
  const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, s = Math.min(1, 1600 / Math.max(W0, H0));
  const c = canvas(W0 * s, H0 * s), ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0, c.width, c.height);
  const W = c.width, H = c.height, N = W * H, d = ctx.getImageData(0, 0, W, H).data;
  const g = new Float32Array(N); for (let p = 0; p < N; p++) g[p] = .299 * d[p * 4] + .587 * d[p * 4 + 1] + .114 * d[p * 4 + 2];
  const b = Math.max(4, Math.round(0.02 * Math.min(W, H)));
  const isB = (x, y) => x < b || y < b || x >= W - b || y >= H - b;
  const feat = (x, y) => { x /= W; y /= H; return [1, x, y, x * x, y * y, x * y]; };
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), rhs = new Array(6).fill(0);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!isB(x, y)) continue; const f = feat(x, y), v = g[y * W + x];
    for (let i = 0; i < 6; i++) { rhs[i] += f[i] * v; for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j]; } }
  const co = solve(A, rhs);
  const g3 = boxBlur(g, W, H, 1), mu = boxBlur(g, W, H, 2), g2 = new Float32Array(N); for (let p = 0; p < N; p++) g2[p] = g[p] * g[p];
  const mu2 = boxBlur(g2, W, H, 2), sd0 = new Float32Array(N); for (let p = 0; p < N; p++) sd0[p] = Math.sqrt(Math.max(0, mu2[p] - mu[p] * mu[p]));
  const sd = boxBlur(sd0, W, H, 2), r = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const f = feat(x, y); let m = 0; for (let i = 0; i < 6; i++) m += co[i] * f[i]; r[y * W + x] = Math.abs(g3[y * W + x] - m); }
  const rb = [], sb = []; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (isB(x, y)) { rb.push(r[y * W + x]); sb.push(sd[y * W + x]); }
  const tol = Math.max(3, pct(rb, .98) * 1.6), sdt = pct(sb, .98) * 1.25 + .05;
  // Hintergrund vom Rand aus fluten
  const bg = new Uint8Array(N), q = new Int32Array(N); let qh = 0, qt = 0;
  const cand = p => r[p] < tol && sd[p] < sdt;
  const push = p => { if (!bg[p] && cand(p)) { bg[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < W; x++) for (let y = 0; y < b; y++) { push(y * W + x); push((H - 1 - y) * W + x); }
  for (let y = 0; y < H; y++) for (let x = 0; x < b; x++) { push(y * W + x); push(y * W + W - 1 - x); }
  while (qh < qt) { const p = q[qh++], x = p % W; if (x > 0) push(p - 1); if (x < W - 1) push(p + 1); if (p >= W) push(p - W); if (p < N - W) push(p + W); }
  // größtes Vordergrundteil
  const lab = new Int32Array(N); let best = 0, bestN = 0, L = 0;
  for (let p0 = 0; p0 < N; p0++) { if (bg[p0] || lab[p0]) continue; L++; let n = 0; qh = qt = 0; q[qt++] = p0; lab[p0] = L;
    while (qh < qt) { const p = q[qh++], x = p % W; n++; const nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < N - W ? p + W : -1];
      for (const k of nb) if (k >= 0 && !bg[k] && !lab[k]) { lab[k] = L; q[qt++] = k; } }
    if (n > bestN) { bestN = n; best = L; } }
  // Löcher füllen: alles, was vom Rand aus nicht erreichbar ist, gehört zum Produkt
  const out = new Uint8Array(N); qh = qt = 0;
  const pushO = p => { if (!out[p] && lab[p] !== best) { out[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < W; x++) { pushO(x); pushO(N - W + x); } for (let y = 0; y < H; y++) { pushO(y * W); pushO(y * W + W - 1); }
  while (qh < qt) { const p = q[qh++], x = p % W; if (x > 0) pushO(p - 1); if (x < W - 1) pushO(p + 1); if (p >= W) pushO(p - W); if (p < N - W) pushO(p + W); }
  // Randsaum: bis 4 Pixel vom Hintergrund und farblich nah am Hintergrund -> weg
  const dist = new Uint8Array(N).fill(255); qh = qt = 0;
  for (let p = 0; p < N; p++) if (out[p]) { dist[p] = 0; q[qt++] = p; }
  while (qh < qt) { const p = q[qh++], x = p % W, dd = dist[p] + 1; if (dd > 4) continue;
    for (const k of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p >= W ? p - W : -1, p < N - W ? p + W : -1]) if (k >= 0 && dist[k] > dd) { dist[k] = dd; q[qt++] = k; } }
  const m = new ImageData(W, H); let x0 = W, y0 = H, x1 = 0, y1 = 0, cnt = 0;
  for (let p = 0; p < N; p++) { let v = out[p] ? 0 : 255; if (v && dist[p] <= 4 && r[p] < tol * 1.6) v = 0;
    m.data[p * 4] = m.data[p * 4 + 1] = m.data[p * 4 + 2] = v; m.data[p * 4 + 3] = 255;
    if (v) { const x = p % W, y = (p / W) | 0; cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  const ok = cnt > N * 0.05 && cnt < N * 0.97;
  // Kante glätten: weichzeichnen und neu schwellen, dann weich hochskalieren
  const small = canvas(W, H); small.getContext("2d").putImageData(m, 0, 0);
  const sm2 = canvas(W, H), c2 = sm2.getContext("2d", { willReadFrequently: true });
  c2.filter = "blur(2px)"; c2.drawImage(small, 0, 0); c2.filter = "none";
  const sdd = c2.getImageData(0, 0, W, H);
  for (let i = 0; i < sdd.data.length; i += 4) { const v = sdd.data[i] > 140 ? 255 : 0; sdd.data[i] = sdd.data[i + 1] = sdd.data[i + 2] = v; sdd.data[i + 3] = 255; }
  c2.putImageData(sdd, 0, 0);
  const mask = canvas(W0, H0), mc = mask.getContext("2d");
  mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = "high";
  mc.filter = `blur(${Math.max(0.6, 0.6 / s)}px)`; mc.drawImage(sm2, 0, 0, W0, H0);
  return { mask: ok ? mask : null, bbox: ok ? [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H] : [0.1, 0.1, 0.9, 0.9], ok };
}

/* KI-Freistellung: präzise (BiRefNet, WebGPU) oder schnell (U²-Net), danach scharfe, geglättete Kante */
export async function detectProductAI(img, prog) {
  const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
  const sc = Math.min(1, 2400 / Math.max(W0, H0)), c = canvas(W0 * sc, H0 * sc), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  const KI = await import("./ki.js"), px = { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
  let m = null, model = "schnell";
  if (await KI.hqSupported()) {
    try { m = await KI.aiMaskHQ(px, prog, 2400); model = "präzise"; }
    catch (e) { console.warn("Präzisions-KI nicht verfügbar, nutze schnelle KI", e); }
  }
  if (!m) m = await KI.aiMask(px, prog, 2000);
  const hq = model === "präzise";
  const W = m.w, H = m.h, id = new ImageData(W, H);
  for (let i = 0; i < W * H; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = m.data[i]; id.data[i * 4 + 3] = 255; }
  const raw = canvas(W, H); raw.getContext("2d").putImageData(id, 0, 0);
  // weiche KI-Kante in eine saubere, leicht nach innen gezogene Kante umwandeln
  const sm = canvas(W, H), x = sm.getContext("2d", { willReadFrequently: true });
  x.filter = hq ? "blur(0.7px)" : "blur(1.2px)"; x.drawImage(raw, 0, 0); x.filter = "none";
  const d = x.getImageData(0, 0, W, H); let x0 = W, y0 = H, x1 = 0, y1 = 0, cnt = 0;
  const thr = hq ? 128 : 150;
  for (let p = 0; p < W * H; p++) { const v = d.data[p * 4] > thr ? 255 : 0; d.data[p * 4] = d.data[p * 4 + 1] = d.data[p * 4 + 2] = v; d.data[p * 4 + 3] = 255;
    if (v) { const px = p % W, py = (p / W) | 0; cnt++; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; } }
  x.putImageData(d, 0, 0);
  const ok = cnt > W * H * 0.03 && cnt < W * H * 0.97;
  const mask = canvas(W0, H0), mc = mask.getContext("2d"); mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = "high";
  mc.filter = `blur(${Math.max(0.6, 0.45 * W0 / W)}px)`; mc.drawImage(sm, 0, 0, W0, H0);
  return { mask: ok ? mask : null, bbox: ok ? [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H] : [0.1, 0.1, 0.9, 0.9], ok, model };
}

/* Mittlere Helligkeit einer Zone (Bezug für Licht und Schatten) */
export function zoneStats(small, rect) {
  const W = small.width, H = small.height, ctx = small.getContext("2d", { willReadFrequently: true });
  const x = Math.floor(rect[0] * W), y = Math.floor(rect[1] * H), w = Math.max(1, Math.ceil((rect[2] - rect[0]) * W)), h = Math.max(1, Math.ceil((rect[3] - rect[1]) * H));
  const d = ctx.getImageData(x, y, w, h).data; let L = 0, r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; L += (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]); n++; }
  return { lum: L / n / 255, rgb: [r / n / 255, g / n / 255, b / n / 255] };
}

/* ---------- Ausgabe ---------- */
export const toBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));

export function flatten(c, color = "#ffffff") {
  const o = canvas(c.width, c.height), x = o.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o;
}

export async function exportImage(c, fmt, transparent) {
  if (fmt === "png") return toBlob(c, "image/png");
  if (fmt === "webp") return toBlob(transparent ? c : flatten(c), "image/webp", 0.94);
  if (fmt === "jpg") return toBlob(flatten(c), "image/jpeg", 0.93);
  if (fmt === "pdf") return pdfFromCanvas(c, transparent);
  throw new Error("Unbekanntes Format");
}

async function pdfFromCanvas(c, transparent) {
  const { jsPDF } = window.jspdf;
  const wmm = 210, hmm = wmm * c.height / c.width;
  const doc = new jsPDF({ orientation: hmm > wmm ? "p" : "l", unit: "mm", format: [wmm, hmm], compress: true });
  const data = transparent ? c.toDataURL("image/png") : flatten(c).toDataURL("image/jpeg", 0.93);
  doc.addImage(data, transparent ? "PNG" : "JPEG", 0, 0, wmm, hmm, undefined, "SLOW");
  return doc.output("blob");
}

let agpsd = null;
export async function exportPsd(w, h, layers, composite) {
  if (!agpsd) { const m = await import("./vendor/ag-psd.mjs"); agpsd = m.writePsd ? m : m.default; }
  const psd = { width: w, height: h, canvas: composite, children: layers.map(l => ({ name: l.name, canvas: l.canvas, hidden: !!l.hidden, left: 0, top: 0 })) };
  const buf = agpsd.writePsd(psd, { generateThumbnail: true });
  return new Blob([buf], { type: "image/vnd.adobe.photoshop" });
}

export async function zipBlobs(files) {
  const zip = new window.JSZip();
  for (const f of files) zip.file(f.name, f.blob);
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}

export function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export const safeName = s => s.normalize("NFC").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss").replace(/[^A-Za-z0-9._ -]+/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "mockup";

/* ---------- Freigabe-PDF im HKIMG-Layout ---------- */
export const FREIGABE_MAIL = "Helmut-Kammermeier@hk-media-group.de";

export async function freigabePdf({ kunde, projekt, datum, items, logoPng }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "l", unit: "mm", format: "a4", compress: true });
  const W = 297, H = 210, navy = [18, 38, 66], petrol = [49, 183, 188];
  const head = (title) => {
    doc.setFillColor(...navy); doc.rect(0, 0, W, 22, "F");
    if (logoPng) doc.addImage(logoPng, "PNG", 12, 4.5, 20, 13);
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(title, 38, 13.6);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(159, 201, 212);
    doc.text(`${kunde || "Kunde"}  ·  ${datum}`, W - 12, 13.6, { align: "right" });
  };
  const foot = (n, total) => {
    doc.setDrawColor(219, 226, 232); doc.line(12, H - 12, W - 12, H - 12);
    doc.setFontSize(8); doc.setTextColor(93, 107, 124);
    doc.text("HKIMG · Helmut Kammermeier Media Group · Burglengenfeld/Regensburg", 12, H - 7);
    doc.text(`Seite ${n} von ${total}`, W - 12, H - 7, { align: "right" });
  };
  const total = items.length + 2;
  // Deckblatt
  doc.setFillColor(...navy); doc.rect(0, 0, W, H, "F");
  doc.setFillColor(...petrol); doc.rect(0, H - 6, W, 6, "F");
  if (logoPng) doc.addImage(logoPng, "PNG", 24, 26, 72, 48);
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(30); doc.text("Mockup-Freigabe", 24, 104);
  doc.setFont("helvetica", "normal"); doc.setFontSize(14); doc.setTextColor(191, 244, 246);
  doc.text(projekt || "Mockups zur Freigabe", 24, 116);
  doc.setFontSize(11); doc.setTextColor(255, 255, 255);
  const rows = [["Kunde", kunde || "–"], ["Datum", datum], ["Motive", String(items.length)]];
  rows.forEach(([k, v], i) => { doc.setTextColor(159, 201, 212); doc.text(k, 24, 136 + i * 8); doc.setTextColor(255, 255, 255); doc.text(v, 60, 136 + i * 8); });
  doc.setFontSize(9); doc.setTextColor(159, 201, 212);
  doc.text("Bitte alle Seiten prüfen. Freigabe oder Änderungswunsch auf der letzten Seite per Klick senden.", 24, 176);
  // Motive
  items.forEach((it, i) => {
    doc.addPage(); head(it.title);
    const maxW = 190, maxH = H - 22 - 22, r = Math.min(maxW / it.w, maxH / it.h), iw = it.w * r, ih = it.h * r;
    doc.setFillColor(238, 242, 245); doc.roundedRect(12, 28, maxW, maxH, 3, 3, "F");
    doc.addImage(it.jpg, "JPEG", 12 + (maxW - iw) / 2, 28 + (maxH - ih) / 2, iw, ih, undefined, "SLOW");
    let y = 34; const x = 212;
    doc.setTextColor(...navy); doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(`Motiv ${i + 1}`, x, y); y += 9;
    doc.setFontSize(9);
    for (const [k, v] of it.facts) {
      doc.setFont("helvetica", "normal"); doc.setTextColor(93, 107, 124); doc.text(k, x, y); y += 4.6;
      doc.setFont("helvetica", "bold"); doc.setTextColor(...navy);
      const lines = doc.splitTextToSize(v, 72); doc.text(lines, x, y); y += lines.length * 4.4 + 3.4;
    }
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(139, 151, 166);
    doc.text(doc.splitTextToSize("Mockup zur Ansicht. Farben am Bildschirm können vom Druck abweichen. Maßgeblich sind Druckdaten und Andruck.", 72), x, H - 30);
    foot(i + 2, total);
  });
  // Freigabe
  doc.addPage(); head("Freigabe");
  doc.setTextColor(...navy); doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.text("Passt alles?", 24, 52);
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(51, 68, 90);
  doc.text(doc.splitTextToSize(`Mit Klick auf „Freigabe erteilen“ öffnet sich eine vorbereitete E-Mail an ${FREIGABE_MAIL}. Einfach absenden – danach geht der Auftrag in die Produktion.`, 200), 24, 64);
  const subj = `Freigabe Mockups – ${kunde || "Kunde"} – ${datum}`;
  const list = items.map((it, i) => `${i + 1}. ${it.title}`).join("\n");
  const okBody = `Hallo Herr Kammermeier,\n\nhiermit gebe ich die folgenden Mockups frei:\n${list}\n\nProjekt: ${projekt || "–"}\nDatum: ${datum}\n\nViele Grüße\n`;
  const chBody = `Hallo Herr Kammermeier,\n\nbitte folgende Änderungen vornehmen:\n\n(Motiv-Nummer und Änderung)\n\n${list}\n\nViele Grüße\n`;
  const mail = (s, b) => `mailto:${FREIGABE_MAIL}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`;
  doc.setFillColor(...petrol); doc.roundedRect(24, 88, 92, 18, 9, 9, "F");
  doc.setTextColor(11, 26, 48); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text("Freigabe erteilen", 70, 99.4, { align: "center" });
  doc.link(24, 88, 92, 18, { url: mail(subj, okBody) });
  doc.setDrawColor(...navy); doc.setLineWidth(0.5); doc.roundedRect(124, 88, 92, 18, 9, 9, "S");
  doc.setTextColor(...navy); doc.text("Änderung anfragen", 170, 99.4, { align: "center" });
  doc.link(124, 88, 92, 18, { url: mail(`Änderungswunsch Mockups – ${kunde || "Kunde"} – ${datum}`, chBody) });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(93, 107, 124);
  doc.text(`Funktioniert der Knopf nicht? Bitte eine E-Mail an ${FREIGABE_MAIL} mit dem Betreff „${subj}“ senden.`, 24, 122);
  foot(total, total);
  return doc.output("blob");
}

/* ---------- Eigene Vorlagen (IndexedDB, bleibt im Gerät) ---------- */
const DB = "hkimg-mockup", STORE = "vorlagen";
function db() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
export async function saveTemplate(t) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(t); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
export async function listTemplates() { try { const d = await db(); return await new Promise((res, rej) => { const r = d.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }); } catch (e) { return []; } }
export async function deleteTemplate(id) { const d = await db(); return new Promise(res => { const tx = d.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(id); tx.oncomplete = res; }); }
