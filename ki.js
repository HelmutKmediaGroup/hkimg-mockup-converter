/* HKIMG MockUp-Converter – KI-Freistellung direkt im Gerät. Kein externer Dienst, keine Bilder verlassen das Gerät.
   1) Präzise: BiRefNet lite (MIT) über WebGPU – für Rechner mit Grafikkarte (Chrome, Edge, Safari ab 26).
   2) Schnell/Notlösung: U²-Net (Apache-2.0) über WebAssembly – identisch mit dem Vektor-Converter.
   Laufzeit: ONNX Runtime Web (MIT). Modelle liegen im eigenen App-Ordner (ki/) und werden nach dem ersten Laden offline gespeichert. */

const SIZE = 320;          // Eingabegröße U²-Net
const HQ = 1024;           // Eingabegröße BiRefNet
const REFINE = 1600;       // Kantenverfeinerung bis zu dieser Kantenlänge
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
let sessP = null, ortMod = null, hqP = null, ortGpu = null, hqOk = null;

async function fetchBytes(url, prog, label, total, done = 0, all = total, buf = null) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`KI-Modell fehlt (${url.pathname.split("/").slice(-2).join("/")}).`);
  const reader = res.body.getReader(), parts = []; let got = 0;
  for (;;) {
    const { done: d, value } = await reader.read(); if (d) break;
    parts.push(value); got += value.length;
    prog && prog(`${label} ${Math.min(100, Math.round((done + got) / all * 100))} %`, 0.03 + 0.05 * (done + got) / all);
  }
  const out = buf || new Uint8Array(got); let o = buf ? done : 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return { out, got };
}

async function session(prog) {
  if (sessP) return sessP;
  sessP = (async () => {
    ortMod = await import("./vendor/ort/ort.wasm.min.mjs");
    ortMod.env.wasm.wasmPaths = new URL("./vendor/ort/", import.meta.url).href;
    ortMod.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    const { out } = await fetchBytes(new URL("./ki/u2net.onnx", import.meta.url), prog, "KI-Modell wird geladen", 88e6);
    return ortMod.InferenceSession.create(out, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  })();
  sessP.catch(() => { sessP = null; });
  return sessP;
}

/* Kann dieses Gerät die präzise Freistellung? (WebGPU mit Halbgenauigkeit) */
export async function hqSupported() {
  if (self.__hkimgForceHQ) return true;   // nur für Tests
  if (hqOk !== null) return hqOk;
  try {
    if (!navigator.gpu) return (hqOk = false);
    const a = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    hqOk = !!a && a.features.has("shader-f16");
  } catch { hqOk = false; }
  return hqOk;
}

async function hqSession(prog) {
  if (hqP) return hqP;
  hqP = (async () => {
    ortGpu = await import("./vendor/ort-gpu/ort.webgpu.min.mjs");
    ortGpu.env.wasm.wasmPaths = new URL("./vendor/ort-gpu/", import.meta.url).href;
    ortGpu.env.wasm.numThreads = 1; ortGpu.env.logLevel = "error";
    const base = new URL("./ki/birefnet/", import.meta.url);
    const meta = await (await fetch(new URL("model_fp16.json", base))).json();
    const buf = new Uint8Array(meta.bytes); let done = 0;
    for (const p of meta.teile) {
      const { got } = await fetchBytes(new URL(p, base), prog, "Präzisions-KI wird geladen (einmalig)", 0, done, meta.bytes, buf);
      done += got;
    }
    if (done !== meta.bytes) throw new Error("KI-Modell unvollständig geladen.");
    prog && prog("Präzisions-KI wird gestartet", 0.08);
    return ortGpu.InferenceSession.create(buf, { executionProviders: ["webgpu"], graphOptimizationLevel: "all" });
  })();
  hqP.catch(() => { hqP = null; });
  return hqP;
}

function toCanvas(img) {
  const c = new OffscreenCanvas(img.w, img.h);
  c.getContext("2d").putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
  return c;
}
function scaled(src, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

// Mittelwertfilter über Integralbild (Radius r)
function boxMean(a, W, H, r) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += a[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + s; } }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      out[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

function inputTensor(src, S, ort, maxNorm) {
  const px = scaled(src, S, S), n = S * S, x = new Float32Array(3 * n);
  let mx = 255; if (maxNorm) { mx = 1; for (let i = 0; i < n; i++) mx = Math.max(mx, px[i * 4], px[i * 4 + 1], px[i * 4 + 2]); }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (px[i * 4 + c] / mx - MEAN[c]) / STD[c];
  return new ort.Tensor("float32", x, [1, 3, S, S]);
}

// Rohmaske (S×S, 0..1) auf Verfeinerungsgröße bringen und Kanten am Originalbild ausrichten (Guided Filter)
function refineMask(src, img, mask01, S, refine, eps) {
  const n = S * S, m8 = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const v = mask01[i] * 255; m8[i * 4] = m8[i * 4 + 1] = m8[i * 4 + 2] = v; m8[i * 4 + 3] = 255; }
  const s = Math.min(1, refine / Math.max(img.w, img.h)), W = Math.max(1, Math.round(img.w * s)), H = Math.max(1, Math.round(img.h * s));
  const mc = new OffscreenCanvas(S, S); mc.getContext("2d").putImageData(new ImageData(m8, S, S), 0, 0);
  const pm = scaled(mc, W, H), gi = scaled(src, W, H), N = W * H;
  const I = new Float32Array(N), p = new Float32Array(N);
  for (let i = 0; i < N; i++) { I[i] = (0.299 * gi[i * 4] + 0.587 * gi[i * 4 + 1] + 0.114 * gi[i * 4 + 2]) / 255; p[i] = pm[i * 4] / 255; }
  const r = Math.max(2, Math.round(Math.max(W, H) / S * 1.5));
  const II = new Float32Array(N), Ip = new Float32Array(N);
  for (let i = 0; i < N; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
  const mI = boxMean(I, W, H, r), mp = boxMean(p, W, H, r), mII = boxMean(II, W, H, r), mIp = boxMean(Ip, W, H, r);
  const a = new Float32Array(N), b = new Float32Array(N);
  for (let i = 0; i < N; i++) { const v = mII[i] - mI[i] * mI[i], cv = mIp[i] - mI[i] * mp[i]; a[i] = cv / (v + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = boxMean(a, W, H, r), mb = boxMean(b, W, H, r);
  const data = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    // geführtes Ergebnis, an den sicheren Stellen der Rohmaske verankert
    let q = ma[i] * I[i] + mb[i];
    if (p[i] > 0.97) q = Math.max(q, p[i]); else if (p[i] < 0.03) q = Math.min(q, p[i]);
    data[i] = Math.max(0, Math.min(255, Math.round(q * 255)));
  }
  return { w: W, h: H, data };
}

// Schnell: U²-Net. Ergebnis: {w, h, data: Uint8Array} Alphamaske (0 = Hintergrund, 255 = Motiv)
export async function aiMask(img, prog, refine = REFINE) {
  const sess = await session(prog);
  prog && prog("KI erkennt das Motiv", 0.09);
  const src = toCanvas(img);
  const out = await sess.run({ [sess.inputNames[0]]: inputTensor(src, SIZE, ortMod, true) });
  const y = out[sess.outputNames[0]].data, n = SIZE * SIZE, m = new Float32Array(n);
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (y[i] < lo) lo = y[i]; if (y[i] > hi) hi = y[i]; }
  for (let i = 0; i < n; i++) m[i] = (y[i] - lo) / (hi - lo || 1);
  prog && prog("KI-Kanten werden verfeinert", 0.11);
  return refineMask(src, img, m, SIZE, refine, 2e-3);
}

// Präzise: BiRefNet lite über WebGPU (1024 px Eingabe, erkennt auch schmale Lücken zwischen Ärmel und Körper)
export async function aiMaskHQ(img, prog, refine = REFINE) {
  const sess = await hqSession(prog);
  prog && prog("Präzisions-KI stellt frei", 0.09);
  const src = toCanvas(img);
  const out = await sess.run({ [sess.inputNames[0]]: inputTensor(src, HQ, ortGpu, false) });
  const t = out[sess.outputNames[0]], y = await (t.getData ? t.getData() : t.data), n = HQ * HQ, m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = 1 / (1 + Math.exp(-y[i]));
  t.dispose && t.dispose();
  prog && prog("KI-Kanten werden verfeinert", 0.11);
  return refineMask(src, img, m, HQ, refine, 1e-3);
}
