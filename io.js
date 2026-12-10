/* HKIMG MockUp-Converter – Laden, Freistellen, Speichern, Exportieren. Alles lokal im Gerät. */

export const MAX_BYTES = 300 * 1024 * 1024;
const LOGO_MAX = 3072;

export const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => rej(new Error("Bild konnte nicht geladen werden: " + src)); i.src = src; });

export function canvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

/* ---------- Logo laden ---------- */
export async function readLogo(file, { autoBg = true, maxDim = LOGO_MAX } = {}) {
  if (file.size > MAX_BYTES) throw new Error("Die Datei ist größer als 300 MB.");
  const name = file.name.toLowerCase(), ext = name.split(".").pop();
  if (ext === "eps" || ext === "ps") throw new Error("EPS wird nicht unterstützt. Bitte das Logo als PDF, AI (PDF-kompatibel) oder SVG speichern.");
  let c, hadAlpha = true;
  if (ext === "svg" || file.type === "image/svg+xml") c = await svgToCanvas(await file.text(), maxDim);
  else if (ext === "pdf" || ext === "ai") c = await pdfToCanvas(await file.arrayBuffer(), maxDim, ext);
  else {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) { throw new Error("Dieses Dateiformat kann der Browser nicht lesen. Möglich sind SVG, PNG, JPG, WebP, PDF und AI."); }
    const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    c = canvas(bmp.width * s, bmp.height * s); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    hadAlpha = hasTransparency(c);
  }
  let removed = false;
  if (!hadAlpha && autoBg) { removeFlatBackground(c); removed = true; }
  const t = trim(c);
  return { canvas: t, removed, name: file.name };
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

function hasTransparency(c) {
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  return false;
}

/* Gleichmäßigen Hintergrund vom Rand aus entfernen (für JPG-Logos ohne Transparenz) */
export function removeFlatBackground(c, tol = 38) {
  const ctx = c.getContext("2d"), W = c.width, H = c.height, im = ctx.getImageData(0, 0, W, H), d = im.data;
  const bg = borderColor(d, W, H);
  const seen = new Uint8Array(W * H), q = new Int32Array(W * H); let qh = 0, qt = 0;
  const dist = p => Math.abs(d[p * 4] - bg[0]) + Math.abs(d[p * 4 + 1] - bg[1]) + Math.abs(d[p * 4 + 2] - bg[2]);
  const push = p => { if (!seen[p] && dist(p) < tol) { seen[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (qh < qt) { const p = q[qh++], x = p % W; if (x > 0) push(p - 1); if (x < W - 1) push(p + 1); if (p >= W) push(p - W); if (p < W * (H - 1)) push(p + W); }
  for (let p = 0; p < W * H; p++) {
    if (seen[p]) { d[p * 4 + 3] = 0; continue; }
    // weiche Kante: Nachbar des Hintergrunds je nach Farbabstand halbtransparent
    const x = p % W;
    if ((x > 0 && seen[p - 1]) || (x < W - 1 && seen[p + 1]) || (p >= W && seen[p - W]) || (p < W * (H - 1) && seen[p + W])) {
      d[p * 4 + 3] = Math.min(255, Math.round(255 * Math.min(1, dist(p) / (tol * 2.2))));
    }
  }
  ctx.putImageData(im, 0, 0);
}

function borderColor(d, W, H) {
  const bins = new Map(); const add = p => { const k = (d[p * 4] >> 3) << 10 | (d[p * 4 + 1] >> 3) << 5 | (d[p * 4 + 2] >> 3); bins.set(k, (bins.get(k) || 0) + 1); };
  for (let x = 0; x < W; x += 2) { add(x); add((H - 1) * W + x); } for (let y = 0; y < H; y += 2) { add(y * W); add(y * W + W - 1); }
  let best = 0, bk = 0; for (const [k, n] of bins) if (n > best) { best = n; bk = k; }
  return [((bk >> 10) & 31) * 8 + 4, ((bk >> 5) & 31) * 8 + 4, (bk & 31) * 8 + 4];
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

/* ---------- Eigenes Produktfoto: Hintergrund und Umriss erkennen ---------- */
export function detectProduct(img) {
  const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, s = Math.min(1, 900 / Math.max(W0, H0));
  const c = canvas(W0 * s, H0 * s), ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0, c.width, c.height);
  const W = c.width, H = c.height, im = ctx.getImageData(0, 0, W, H), d = im.data;
  const bg = borderColor(d, W, H);
  // Toleranz an die Streuung des Randes anpassen
  let spread = 0, n = 0; for (let x = 0; x < W; x += 3) { const p = x * 4; spread += Math.abs(d[p] - bg[0]) + Math.abs(d[p + 1] - bg[1]) + Math.abs(d[p + 2] - bg[2]); n++; }
  const tol = Math.max(14, Math.min(60, spread / n * 2.2 + 10));
  const seen = new Uint8Array(W * H), q = new Int32Array(W * H); let qh = 0, qt = 0;
  // Verlaufshintergrund: Vergleich mit dem Nachbarpunkt statt mit einer festen Farbe
  const diff = (a, b) => Math.abs(d[a * 4] - d[b * 4]) + Math.abs(d[a * 4 + 1] - d[b * 4 + 1]) + Math.abs(d[a * 4 + 2] - d[b * 4 + 2]);
  const toBg = p => Math.abs(d[p * 4] - bg[0]) + Math.abs(d[p * 4 + 1] - bg[1]) + Math.abs(d[p * 4 + 2] - bg[2]);
  const push = (p, from) => { if (seen[p]) return; if (toBg(p) < tol * 2.2 && (from < 0 || diff(p, from) < tol * 0.35)) { seen[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < W; x++) { push(x, -1); push((H - 1) * W + x, -1); } for (let y = 0; y < H; y++) { push(y * W, -1); push(y * W + W - 1, -1); }
  while (qh < qt) { const p = q[qh++], x = p % W; if (x > 0) push(p - 1, p); if (x < W - 1) push(p + 1, p); if (p >= W) push(p - W, p); if (p < W * (H - 1)) push(p + W, p); }
  let x0 = W, y0 = H, x1 = 0, y1 = 0, cnt = 0;
  const m = new ImageData(W, H);
  for (let p = 0; p < W * H; p++) { const v = seen[p] ? 0 : 255; m.data[p * 4] = m.data[p * 4 + 1] = m.data[p * 4 + 2] = v; m.data[p * 4 + 3] = 255;
    if (v) { const x = p % W, y = (p / W) | 0; cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  const ok = cnt > W * H * 0.05 && cnt < W * H * 0.97;
  const small = canvas(W, H); small.getContext("2d").putImageData(m, 0, 0);
  const mask = canvas(W0, H0), mc = mask.getContext("2d"); mc.filter = `blur(${Math.max(1, 1.2 / s)}px)`; mc.drawImage(small, 0, 0, W0, H0);
  return { mask: ok ? mask : null, bbox: ok ? [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H] : [0.1, 0.1, 0.9, 0.9], ok };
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
