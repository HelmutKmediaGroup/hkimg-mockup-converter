/* HKIMG MockUp-Converter – Render-Engine (WebGL 2, läuft komplett im Gerät).
   Pro Bildpunkt: Logo perspektivisch setzen (Homografie), Stofffalten als Verschiebung,
   Licht und Schatten aus dem Grundmotiv übernehmen, Veredelung simulieren. */

const MAXZ = 4;

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uBase, uMask, uL0, uL1, uL2, uL3, uOcc;
uniform int uHasOcc;
uniform vec2 uBaseSize, uOut;
uniform vec4 uTile;            // x, y, w, h des Ausschnitts in Ausgabepixeln
uniform int uMode;             // 0 = Mockup, 1 = nur Ebene uLayer, 2 = nur Grundmotiv
uniform int uLayer, uBgOff;
uniform int uOn[4], uTech[4], uRecolor[4];
uniform mat3 uH[4];
uniform float uOpa[4], uBend[4], uRef[4], uLight[4], uDisp[4], uLod[4];
uniform vec3 uCol[4];
uniform vec2 uTexel[4];
out vec4 o;

float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

vec4 logoAt(int i, vec2 uv, float lod){
  if(i==0) return textureLod(uL0, uv, lod);
  if(i==1) return textureLod(uL1, uv, lod);
  if(i==2) return textureLod(uL2, uv, lod);
  return textureLod(uL3, uv, lod);
}
float inside(vec2 uv){ vec2 a = step(vec2(0.), uv) * step(uv, vec2(1.)); return a.x*a.y; }
float alphaAt(int i, vec2 uv, float lod){ return logoAt(i, uv, lod).a * inside(uv); }

// Druck einer Zone auf den aktuellen Bildpunkt: rgb = Druckfarbe, a = Deckung
vec4 zone(int i, vec2 bp, vec2 uv, vec3 base, float L){
  float lodS = 1.2;
  vec2 e = exp2(2.5) / uBaseSize;
  float gx = lum(textureLod(uBase, uv + vec2(e.x,0.), 2.5).rgb) - lum(textureLod(uBase, uv - vec2(e.x,0.), 2.5).rgb);
  float gy = lum(textureLod(uBase, uv + vec2(0.,e.y), 2.5).rgb) - lum(textureLod(uBase, uv - vec2(0.,e.y), 2.5).rgb);
  float ref = max(uRef[i], .035);
  vec2 g = vec2(gx, gy) / ref;
  vec2 q = bp + g * uDisp[i];                         // Stofffalten verschieben das Motiv
  vec3 h = uH[i] * vec3(q, 1.);
  vec2 luv = h.xy / h.z;
  float shadeEdge = 1.;
  if(uBend[i] > .001){                                // Wölbung (Zylinder)
    float k = sin(uBend[i]); float xp = (luv.x - .5) * 2. * k;
    if(abs(xp) >= 1.) return vec4(0.);
    float th = asin(xp); luv.x = .5 + th / (2. * asin(k));
    shadeEdge = mix(1., cos(th), .55);
  }
  float Ls = lum(textureLod(uBase, uv, lodS).rgb);
  float shade = clamp(Ls / ref, .25, 2.2);
  shade = mix(1., shade, uLight[i]) * shadeEdge;
  float det = clamp((L - Ls) / max(ref, .05), -.6, .6);      // Stoffstruktur
  float lb = uLod[i];
  vec2 t = uTexel[i] * exp2(lb);
  int tech = uTech[i];
  float soft = (tech == 0 || tech == 3) ? 0.55 : (tech == 4 ? 0.8 : 0.0);
  vec4 lg = logoAt(i, luv, lb + soft);
  float a = lg.a * inside(luv);
  // Relief aus der Logoform (Licht von oben links)
  float rl = lb + ((tech == 4) ? 2.2 : 1.3);
  float ax = alphaAt(i, luv + vec2(t.x*3.,0.), rl) - alphaAt(i, luv - vec2(t.x*3.,0.), rl);
  float ay = alphaAt(i, luv + vec2(0.,t.y*3.), rl) - alphaAt(i, luv - vec2(0.,t.y*3.), rl);
  float rel = clamp(-(ax + ay) * 1.4, -1., 1.);
  // Schlagschatten für erhabene Veredelungen
  float sh = 0.;
  if(tech == 4 || tech == 1 || tech == 5) sh = alphaAt(i, luv - vec2(t.x*5., t.y*7.), lb + 1.8);
  if(a < .002 && sh < .002) return vec4(0.);
  vec3 c = uRecolor[i] == 1 ? uCol[i] : lg.rgb;
  vec3 ink; float cov = a * uOpa[i];
  float env = .5 + .5 * sin(bp.x * .0035 - bp.y * .009 + shade * 3.2 + noise(bp * .004) * 2.);
  if(tech == 0){ ink = c * shade * (1. + det * .9); cov *= .96; }
  else if(tech == 1){ ink = c * shade * (1. + det * .3) * (1. + rel * .22); }
  else if(tech == 2){ ink = c * shade * (1. + det * .12) * (1. + rel * .1); ink += vec3(.38) * pow(max(shade - .85, 0.), 1.4) + vec3(.06) * env; }
  else if(tech == 3){ ink = c * clamp(base / .92, 0., 1.05) * (1. + det * 1.1); }
  else if(tech == 4){
    float th = sin((bp.x * .72 + bp.y * .69) / 1.45 + noise(bp * .05) * 1.6);
    float ridge = .5 + .5 * th;
    float fill = noise(bp * .012);
    ink = c * shade * (.72 + .42 * ridge) * (1. + rel * .55) * (.92 + .16 * fill);
    ink += vec3(.10) * pow(ridge, 6.) * shade;
  }
  else if(tech == 5){ ink = c * shade * (1. + rel * .9); }
  else if(tech == 6){ ink = base * (1. + rel * 1.1) * (.94 + .06 * shade); }
  else if(tech == 7 || tech == 8){
    vec3 tint = tech == 7 ? vec3(.95,.76,.36) : vec3(.86,.88,.92);
    float m = .3 + .95 * env * clamp(shade, .4, 1.6);
    ink = tint * m + vec3(1.) * pow(env, 9.) * .55;
    ink *= 1. + rel * .35 + det * .1;
  }
  else if(tech == 9){ ink = base * .9 + vec3(.32) * pow(env, 6.) + vec3(.05) * (1. + rel); }
  else { // Lasergravur
    ink = ref < .4 ? vec3(.58,.53,.47) * shade * (1. + det * .5) : base * vec3(.52,.45,.38);
    ink *= 1. - rel * .35; cov *= .9;
  }
  return vec4(clamp(ink, 0., 1.), clamp(cov, 0., 1.));
}

float shadowOf(int i, vec2 bp){
  int tech = uTech[i];
  if(!(tech == 4 || tech == 1 || tech == 5)) return 0.;
  vec3 h = uH[i] * vec3(bp, 1.); vec2 luv = h.xy / h.z; vec2 t = uTexel[i] * exp2(uLod[i]);
  float a = alphaAt(i, luv, uLod[i]);
  float sh = alphaAt(i, luv - vec2(t.x*5., t.y*7.), uLod[i] + 1.8);
  return sh * (1. - a) * (tech == 4 ? .45 : .22) * uOpa[i];
}

void main(){
  vec2 op = vec2(uTile.x + gl_FragCoord.x, uTile.y + (uTile.w - gl_FragCoord.y));
  vec2 uv = op / uOut;
  vec2 bp = uv * uBaseSize;
  vec4 b4 = texture(uBase, uv);
  vec3 base = b4.rgb;
  float L = lum(base);
  float m = uBgOff == 1 ? texture(uMask, uv).r : 1.;
  if(uMode == 2){ o = vec4(base, m); return; }
  vec3 col = uMode == 1 ? vec3(0.) : base;
  float layerA = 0.;
  for(int i = 0; i < 4; i++){
    if(uOn[i] == 0) continue;
    if(uMode == 1 && i != uLayer) continue;
    float s = shadowOf(i, bp);
    vec4 z = zone(i, bp, uv, base, L);
    if(uMode == 1){ col = z.rgb; layerA = max(z.a, 0.); }
    else { col *= 1. - s; col = mix(col, z.rgb, z.a); }
  }
  float occ = uHasOcc == 1 ? texture(uOcc, uv).r : 0.;   // Kordeln u. Ä. liegen über dem Druck
  if(uMode == 1){ o = vec4(col, layerA * m * (1. - occ)); return; }
  col = mix(col, base, occ);
  o = vec4(col, m);
}`;

export class Engine {
  constructor() {
    this.cv = document.createElement("canvas");
    const gl = this.cv.getContext("webgl2", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error("WebGL 2 wird von diesem Browser nicht unterstützt.");
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.maxRb = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0], 4096);
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    this.pr = pr; gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = n => gl.getUniformLocation(pr, n);
    ["uBase", "uMask", "uL0", "uL1", "uL2", "uL3", "uOcc"].forEach((n, i) => gl.uniform1i(this.u(n), i));
    this.empty = this._tex(new ImageData(1, 1), false);
    this.tex = { base: null, mask: this.empty, occ: this.empty, logos: [this.empty, this.empty, this.empty, this.empty] };
    this.baseSize = [1, 1];
  }
  _tex(src, mip) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const ext = gl.getExtension("EXT_texture_filter_anisotropic"); if (ext && mip) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  /* Bild auf die Grafikkarten-Grenze verkleinern, falls nötig */
  fit(src) {
    const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, m = this.maxTex;
    if (w <= m && h <= m) return src;
    const s = m / Math.max(w, h), c = document.createElement("canvas");
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height); return c;
  }
  setBase(img, mask, occ) {
    const gl = this.gl;
    if (this.tex.base) gl.deleteTexture(this.tex.base);
    for (const k of ["mask", "occ"]) if (this.tex[k] && this.tex[k] !== this.empty) gl.deleteTexture(this.tex[k]);
    this.tex.base = this._tex(this.fit(img), true);
    this.tex.mask = mask ? this._tex(this.fit(mask), false) : this.empty;
    this.tex.occ = occ ? this._tex(this.fit(occ), false) : this.empty;
    this.hasOcc = !!occ;
    this.baseSize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
    this.hasMask = !!mask;
  }
  setLogo(i, canvas) {
    const gl = this.gl;
    if (this.tex.logos[i] && this.tex.logos[i] !== this.empty) gl.deleteTexture(this.tex.logos[i]);
    this.tex.logos[i] = canvas ? this._tex(canvas, true) : this.empty;
  }
  /* zones: [{on, tech, opacity, recolor, color:[r,g,b], bend, ref, light, disp, quad:[[x,y]x4] in Bildpunkten, logoW, logoH}] */
  render(out, zones, opt = {}) {
    const gl = this.gl, W = out.width, H = out.height, ctx = out.getContext("2d");
    const mode = opt.mode || 0, layer = opt.layer || 0, bgOff = opt.transparent && this.hasMask ? 1 : 0;
    gl.uniform2f(this.u("uBaseSize"), this.baseSize[0], this.baseSize[1]);
    gl.uniform2f(this.u("uOut"), W, H);
    gl.uniform1i(this.u("uMode"), mode); gl.uniform1i(this.u("uHasOcc"), this.hasOcc ? 1 : 0); gl.uniform1i(this.u("uLayer"), layer); gl.uniform1i(this.u("uBgOff"), bgOff);
    const on = [], tech = [], rec = [], opa = [], bend = [], ref = [], light = [], disp = [], col = [], tx = [], Hs = [], lod = [];
    const outScale = W / this.baseSize[0];
    for (let i = 0; i < MAXZ; i++) {
      const z = zones[i];
      on.push(z && z.on ? 1 : 0); tech.push(z ? z.tech : 0); rec.push(z && z.recolor ? 1 : 0);
      opa.push(z ? z.opacity : 1); bend.push(z ? z.bend : 0); ref.push(z ? z.ref : .5); light.push(z ? z.light : 1);
      disp.push(z ? z.disp * this.baseSize[0] / 3500 : 0);
      col.push(...(z ? z.color : [1, 1, 1])); tx.push(z ? 1 / z.logoW : 0, z ? 1 / z.logoH : 0);
      Hs.push(...(z ? invHomography(z.quad) : [1, 0, 0, 0, 1, 0, 0, 0, 1]));
      if (z) { const q = z.quad, qw = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * outScale, qh = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) * outScale;
        lod.push(Math.max(0, Math.log2(Math.max(z.logoW / Math.max(qw, 1), z.logoH / Math.max(qh, 1))))); } else lod.push(0);
    }
    gl.uniform1iv(this.u("uOn"), on); gl.uniform1iv(this.u("uTech"), tech); gl.uniform1iv(this.u("uRecolor"), rec);
    gl.uniform1fv(this.u("uOpa"), opa); gl.uniform1fv(this.u("uBend"), bend); gl.uniform1fv(this.u("uRef"), ref);
    gl.uniform1fv(this.u("uLight"), light); gl.uniform1fv(this.u("uDisp"), disp); gl.uniform1fv(this.u("uLod"), lod);
    gl.uniform3fv(this.u("uCol"), col); gl.uniform2fv(this.u("uTexel"), tx);
    gl.uniformMatrix3fv(this.u("uH"), false, Hs);
    const units = [this.tex.base, this.tex.mask, ...this.tex.logos, this.tex.occ];
    units.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    const T = this.maxRb;
    ctx.clearRect(0, 0, W, H);
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
      const tw = Math.min(T, W - x), th = Math.min(T, H - y);
      if (this.cv.width !== tw || this.cv.height !== th) { this.cv.width = tw; this.cv.height = th; }
      gl.viewport(0, 0, tw, th);
      gl.uniform4f(this.u("uTile"), x, y, tw, th);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.drawImage(this.cv, x, y);
    }
  }
}

/* Homografie: Einheitsquadrat (Logo) -> Viereck (Bildpunkte), invertiert für den Shader. Ecken: oben links, oben rechts, unten rechts, unten links */
export function invHomography(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g, h;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) { a = x1 - x0; b = x3 - x0; c = x0; d = y1 - y0; e = y3 - y0; f = y0; g = 0; h = 0; }
  else {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
  }
  // M = [[a,b,c],[d,e,f],[g,h,1]] invertieren
  const A = e - f * h, B = f * g - d, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const i = [A, c * h - b, b * f - c * e, B, a - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / det);
  // GLSL erwartet Spaltenreihenfolge
  return [i[0], i[3], i[6], i[1], i[4], i[7], i[2], i[5], i[8]];
}
