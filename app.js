// PelvisProjection. Draws an X-ray from a CT scan with WebGL 2 and links it to three CT planes.
const $ = (i) => document.getElementById(i),
  cv = $("c"),
  gl = cv.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
// PENGWIN cases in Find the fracture
const QUIZ = ["008", "018", "029", "032", "046", "049"];
// Notes shown for single cases
const NOTES = {
  "019":
    "The gap between the two hipbones at the front, the pubic symphysis, is 28 mm in this scan and 2 to 3 mm in the other scans used here. It was measured from the labels. The dataset does not label this gap.",
};
// Explore: PENGWIN case, number of fractures, bones with fractures
const CASES = [
  ["019", 1, "sacrum"],
  ["026", 2, "left hipbone"],
  ["042", 3, "right hipbone"],
  ["021", 7, "both hipbones"],
  ["031", 8, "all three bones"],
  ["024", 9, "all three bones"],
];
const VS = `#version 300 es
out vec2 p;void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);p=q*2.-1.;gl_Position=vec4(p,0,1);}`;
const MARCH = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 p;layout(location=0)out vec4 a;layout(location=1)out vec4 k;
uniform sampler3D ct,lab;uniform vec3 dim,iso,src,dir,rt,up;uniform float half_,stp;uniform vec3 pal[32];
void main(){vec3 tgt=iso+(p.x*rt+p.y*up)*half_;vec3 d=normalize(tgt-src);
vec3 t0=-src/d,t1=(dim-src)/d;vec3 lo=min(t0,t1),hi=max(t0,t1);float s=max(max(lo.x,lo.y),lo.z),e=min(min(hi.x,hi.y),hi.z);
a=vec4(0);k=vec4(0);if(e<=s)return;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5);
for(float t=s+stp*j;t<e;t+=stp){vec3 q=(src+d*t)/dim;float h=texture(ct,q).r*2600.-1000.;a.r+=max(0.,h+1000.);a.g+=max(0.,h-150.);
int l=int(texture(lab,q).r*255.+.5);if(l>0&&l<32){k+=vec4(pal[l],1.)*(l%10==1?.25:1.);}}
a=vec4((a.r*.35+a.g)*stp/1000.,0,0,1);k*=stp;}`;
const SHOW = `#version 300 es
precision highp float;in vec2 p;out vec4 o;uniform sampler2D a,k;uniform vec2 win;uniform float mixc;
void main(){vec2 u=p*.5+.5;float v=clamp((texture(a,u).r-win.x)/(win.y-win.x),0.,1.);v=pow(v,1.15);vec4 c=texture(k,u);
vec3 g=vec3(v);if(c.a>0.){vec3 t=c.rgb/c.a;g=mix(g,t*(.25+v*.95),mixc*clamp(c.a/6.,0.,.75));}o=vec4(g,1);}`;
function prog(f) {
  const P = gl.createProgram();
  for (const [t, s] of [
    [gl.VERTEX_SHADER, VS],
    [gl.FRAGMENT_SHADER, f],
  ]) {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h));
    gl.attachShader(P, h);
  }
  gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P));
  const m = {};
  return { P, u: (n) => (m[n] ??= gl.getUniformLocation(P, n)) };
}
let N = 640;
const HALF = 175,
  SRC = 1000,
  BONE = 250;
// C: case details, V: CT values, K: fragment labels, B: points on the fractures, P: chosen point (x, y, z in mm)
let M,
  D,
  C,
  V,
  K,
  B,
  P,
  T,
  tex = [],
  tilt = 0,
  turn = 0,
  colour = false,
  moving = false,
  queued = false,
  anim = 0,
  rest,
  g0,
  ray,
  cur = null,
  job = 0,
  view = null;
// The round in Find the fracture. step: 1 front view, 2 all views, 3 answers. marks: positions on the X-ray (0 to 1) for each view.
let game = null;
const playing = () => game && game.step < 3;
function target(n) {
  const f = gl.createFramebuffer(),
    tx = [0, 1].map((i) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, n, n);
      for (const w of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, w, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      return t;
    });
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  return { f, tx, n };
}
function vol(data, d, filter, unit) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, ...d);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, ...d, gl.RED, gl.UNSIGNED_BYTE, data);
  for (const w of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, w, filter);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  return t;
}
// Volume axes: x to the patient's left, y to the back, z to the head. The source starts in front of the patient.
function geom() {
  const a = (tilt * Math.PI) / 180,
    b = (turn * Math.PI) / 180,
    ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b);
  const s = [sb * ca, -cb * ca, sa],
    rt = [cb, sb, 0],
    up = [-sb * sa, cb * sa, ca];
  return { src: C.iso.map((v, i) => v + s[i] * 1000), rt, up };
}
function march(tg, stp) {
  const g = geom();
  gl.bindFramebuffer(gl.FRAMEBUFFER, tg.f);
  gl.viewport(0, 0, tg.n, tg.n);
  gl.useProgram(M.P);
  gl.uniform1i(M.u("ct"), 0);
  gl.uniform1i(M.u("lab"), 1);
  gl.uniform3fv(M.u("dim"), C.dim);
  gl.uniform3fv(M.u("iso"), C.iso);
  gl.uniform3fv(M.u("src"), g.src);
  gl.uniform3fv(M.u("rt"), g.rt);
  gl.uniform3fv(M.u("up"), g.up);
  gl.uniform1f(M.u("half_"), 175);
  gl.uniform1f(M.u("stp"), stp);
  gl.uniform3fv(M.u("pal"), C.pal);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const px = new Float32Array(48 * 48 * 4),
  css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function draw() {
  queued = false;
  if (!C) return;
  march(T.s, 4);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.readPixels(0, 0, 48, 48, gl.RGBA, gl.FLOAT, px);
  // Set the brightness from a small copy of the image, so views through more tissue are not too bright.
  const v = [];
  for (let i = 0; i < px.length; i += 4) if (px[i] > 5) v.push(px[i]);
  v.sort((x, y) => x - y);
  const q = (f) => v[Math.floor((v.length - 1) * f)] || 0,
    win = [q(0.12) * 0.8, q(0.985) * 1.1];
  const g = moving ? T.m : T.l;
  march(g, moving ? 1.6 : 0.8);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, N, N);
  gl.useProgram(D.P);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, g.tx[0]);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, g.tx[1]);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(D.u("a"), 2);
  gl.uniform1i(D.u("k"), 3);
  gl.uniform2fv(D.u("win"), win);
  gl.uniform1f(D.u("mixc"), colour ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  $("t").value = tilt;
  $("r").value = turn;
  $("to").value = Math.round(tilt) + "°";
  $("ro").value = Math.round(turn) + "°";
  $("xa").hidden = $("xb").hidden = Math.abs(turn) > 70;
  for (const b of $("views").children)
    b.setAttribute("aria-pressed", b.a[0] == Math.round(tilt) && b.a[1] == Math.round(turn));
  link();
}
function ask() {
  if (!queued && C) {
    queued = true;
    requestAnimationFrame(draw);
  }
}
const sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a) => {
    const l = Math.hypot(...a);
    return a.map((v) => v / l);
  },
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Position on the X-ray (0 to 1, from the top left) of a point in the scan. */
function project(p) {
  const g = geom(),
    s = unit(sub(C.iso, g.src)),
    d = sub(p, g.src),
    k = SRC / dot(d, s);
  return [((dot(d, g.rt) * k) / HALF + 1) / 2, (1 - (dot(d, g.up) * k) / HALF) / 2];
}
/** Ray through a position on the X-ray. */
function rayAt(u, v) {
  const g = geom(),
    a = (u * 2 - 1) * HALF,
    b = (1 - v * 2) * HALF,
    t = C.iso.map((c, i) => c + g.rt[i] * a + g.up[i] * b);
  return { o: g.src, d: unit(sub(t, g.src)) };
}
const at = (p) => {
  const x = Math.floor(p[0]),
    y = Math.floor(p[1]),
    z = Math.floor(p[2]);
  return x < 0 || y < 0 || z < 0 || x >= C.dim[0] || y >= C.dim[1] || z >= C.dim[2]
    ? -1
    : (z * C.dim[1] + y) * C.dim[0] + x;
};
const boneOf = (l) => ["Sacrum", "Left hipbone", "Right hipbone"][Math.floor((l - 1) / 10)];
/** What the ray passes through, one value per mm, and the fractures it crosses. */
function trace(r) {
  let e = -1e9,
    f = 1e9;
  for (let i = 0; i < 3; i++) {
    const a = -r.o[i] / r.d[i],
      b = (C.dim[i] - r.o[i]) / r.d[i];
    if (!isFinite(a) || !isFinite(b)) continue;
    e = Math.max(e, Math.min(a, b));
    f = Math.min(f, Math.max(a, b));
  }
  // Bone is anything inside a labelled fragment, or any other point of 250 HU or more, such as the thigh bones.
  let hu = [],
    isb = [],
    t0 = e;
  for (let t = e; t < f; t++) {
    const i = at(r.o.map((o, k) => o + r.d[k] * t)),
      h = i < 0 ? -1000 : (V[i] / 255) * 2600 - 1000;
    hu.push(h);
    isb.push(h >= BONE || (i >= 0 && K[i] > 0));
  }
  // Trim the air in front of and behind the body.
  const a = hu.findIndex((h) => h > -300);
  let b = hu.length - 1;
  while (b > a && hu[b] <= -300) b--;
  if (a < 0 || b - a < 5) return null;
  hu = hu.slice(a, b + 1);
  isb = isb.slice(a, b + 1);
  t0 += a;
  // A fracture counts as crossed when the ray passes within 2 mm of it.
  const hit = {};
  for (let i = 0; i < B.length; i += 4) {
    const p = [B[i] + 0.5 - r.o[0], B[i + 1] + 0.5 - r.o[1], B[i + 2] + 0.5 - r.o[2]],
      t = dot(p, r.d),
      q = dot(p, p) - t * t;
    if (q < 4) (hit[B[i + 3]] ??= []).push(t - t0);
  }
  const fr = Object.entries(hit)
    .map(([s, l]) => ({ s: +s, t: l.reduce((x, y) => x + y) / l.length }))
    .sort((x, y) => x.t - y.t);
  return { ...r, hu, isb, t0, fr, bone: isb.filter(Boolean).length };
}
/** Redraws everything that depends on the chosen point and the beam. */
function link() {
  const s = geom().src,
    d = sub(P, s);
  ray = trace({ o: s, d: unit(d) });
  if (ray) ray.to = clamp(Math.hypot(...d) - ray.t0, 0, ray.hu.length);
  $("cap").textContent = ray
    ? `This ray passes through ${ray.hu.length} mm of the body, ${ray.bone} mm of it bone. ${ray.fr.length ? `It crosses ${ray.fr.length == 1 ? "1 fracture" : ray.fr.length + " fractures"}: ${ray.fr.map((x) => C.fractures[x.s].name).join("; ")}.` : "It does not cross a labelled fracture."}`
    : "This ray misses the body.";
  const n = C.fractures.length;
  $("fn").textContent =
    cur == null
      ? `Go to a fracture (${n})`
      : `${C.fractures[cur].name} (${cur + 1} of ${n})${game?.found ? ", " + ["missed", "found in front view", "found in other view"][game.found[cur]] : ""}`;
  $("prev").disabled = $("next").disabled = n == 1 && cur == 0;
  overlay();
  for (const k in PL) ct(k);
  graph();
}
/** Moves the chosen point. f: index of a fracture, if the point was chosen from the list. */
function choose(p, f = null) {
  P = p.map((v, i) => clamp(v, 0.5, C.dim[i] - 0.5));
  cur = f;
  if (f == null) {
    let m = 9;
    for (let i = 0; i < B.length; i += 4) {
      const q = (B[i] + 0.5 - P[0]) ** 2 + (B[i + 1] + 0.5 - P[1]) ** 2 + (B[i + 2] + 0.5 - P[2]) ** 2;
      if (q < m) {
        m = q;
        cur = B[i + 3];
      }
    }
  }
  link();
}
const goF = (i) => {
  const n = C.fractures.length;
  i = (i + n) % n;
  choose(
    C.fractures[i].c.map((v) => v + 0.5),
    i,
  );
  if (view) zoom(view.s, mark());
};
$("next").onclick = () => C && goF(cur == null ? 0 : cur + 1);
$("prev").onclick = () => C && goF(cur == null ? -1 : cur - 1);
/** Keeps lines and markers the same size on the screen while an image is zoomed. */
const fine = (k) => (view && view.p.dataset.p == k ? 1 / view.s : 1);
function overlay() {
  if (playing()) return marks(true);
  const x = $("ov").getContext("2d"),
    q = project(P),
    k = N / 640,
    a = q[0] * 640,
    b = q[1] * 640;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, N, N);
  x.setTransform(k, 0, 0, k, 0, 0);
  const m = fine("x");
  x.lineWidth = 6 * m;
  x.strokeStyle = "#000";
  for (let i = 0; i < 2; i++) {
    x.beginPath();
    x.moveTo(a + 13 * m, b);
    x.arc(a, b, 13 * m, 0, 7);
    for (const [u, v] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      x.moveTo(a + u * 8 * m, b + v * 8 * m);
      x.lineTo(a + u * 24 * m, b + v * 24 * m);
    }
    x.stroke();
    x.lineWidth = 3 * m;
    x.strokeStyle = "#ffd84a";
  }
  if (game) marks(false);
}
// Each plane: axis it cuts across, axes drawn left to right and top to bottom, and the colours of the lines for the other two planes.
const PL = {
  ax: { n: 2, u: 0, v: 1, up: 0, cu: "#ff9fd2", cv: "#86dd8f" },
  co: { n: 1, u: 0, v: 2, up: 1, cu: "#ff9fd2", cv: "#6cc9ff" },
  sa: { n: 0, u: 1, v: 2, up: 1, cu: "#86dd8f", cv: "#6cc9ff" },
};
function ct(k) {
  const L = PL[k],
    c = $("v" + k),
    S = C.dim[0],
    w = C.dim[L.u],
    h = C.dim[L.v],
    s = Math.floor(P[L.n]),
    key = [job, s, colour].join();
  if (c.width != S * 2) c.width = c.height = S * 2;
  if (L.key != key) {
    L.key = key;
    if (!L.im || L.im.width != w || L.im.height != h) {
      L.im = new ImageData(w, h);
      L.buf = document.createElement("canvas");
      L.buf.width = w;
      L.buf.height = h;
    }
    const d = L.im.data,
      st = [1, C.dim[0], C.dim[0] * C.dim[1]];
    let o = 0;
    for (let j = 0; j < h; j++) {
      let i = s * st[L.n] + (L.up ? h - 1 - j : j) * st[L.v];
      for (let a = 0; a < w; a++, i += st[L.u], o += 4) {
        const g = clamp((((V[i] / 255) * 2600 - 750) / 1250) * 255, 0, 255),
          l = K[i];
        if (colour && l && l % 10 != 1) {
          d[o] = g * 0.45 + C.pal[l * 3] * 140;
          d[o + 1] = g * 0.45 + C.pal[l * 3 + 1] * 140;
          d[o + 2] = g * 0.45 + C.pal[l * 3 + 2] * 140;
        } else d[o] = d[o + 1] = d[o + 2] = g;
        d[o + 3] = 255;
      }
    }
    L.buf.getContext("2d").putImageData(L.im, 0, 0);
  }
  const x = c.getContext("2d"),
    ox = (S - w) / 2,
    oy = (S - h) / 2,
    f = (p) => [(p[L.u] + ox) * 2, ((L.up ? h - p[L.v] : p[L.v]) + oy) * 2];
  x.fillStyle = "#000";
  x.fillRect(0, 0, S * 2, S * 2);
  x.imageSmoothingQuality = "high";
  x.drawImage(L.buf, ox * 2, oy * 2, w * 2, h * 2);
  const q = f(P),
    m = fine(k);
  x.lineWidth = 2 * m;
  x.globalAlpha = 0.6;
  x.strokeStyle = L.cu;
  x.beginPath();
  x.moveTo(q[0], 0);
  x.lineTo(q[0], S * 2);
  x.stroke();
  x.strokeStyle = L.cv;
  x.beginPath();
  x.moveTo(0, q[1]);
  x.lineTo(S * 2, q[1]);
  x.stroke();
  x.globalAlpha = 1;
  if (ray) {
    const e = (t) => f(ray.o.map((v, i) => v + ray.d[i] * t));
    x.strokeStyle = "#ffd84a";
    x.lineWidth = 2.5 * m;
    x.setLineDash([9 * m, 7 * m]);
    x.beginPath();
    x.moveTo(...e(ray.t0));
    x.lineTo(...e(ray.t0 + ray.hu.length));
    x.stroke();
    x.setLineDash([]);
  }
  x.lineWidth = 4 * m;
  x.strokeStyle = "#ffd84a";
  x.beginPath();
  x.arc(...q, 13 * m, 0, 7);
  x.stroke();
  $("s" + k).value = s;
}
const G = { l: 44, r: 12, t: 24, b: 28 };
function graph() {
  const c = $("g");
  if (!C || !c.clientWidth) return;
  const k = devicePixelRatio || 1,
    w = c.clientWidth,
    h = c.clientHeight;
  c.width = w * k;
  c.height = h * k;
  const x = c.getContext("2d");
  x.scale(k, k);
  if (!ray) return;
  const n = ray.hu.length,
    W = w - G.l - G.r,
    X = (t) => G.l + (t / n) * W,
    Y = (u) => h - G.b - ((clamp(u, -200, 1600) + 200) / 1800) * (h - G.t - G.b);
  x.font = '13px "Plus Jakarta Sans",sans-serif';
  x.fillStyle = css("--soft");
  x.strokeStyle = css("--line");
  x.textAlign = "right";
  x.textBaseline = "middle";
  for (const u of [0, 500, 1000, 1500]) {
    x.beginPath();
    x.moveTo(G.l, Y(u));
    x.lineTo(w - G.r, Y(u));
    x.stroke();
    x.fillText(u, G.l - 6, Y(u));
  }
  x.textAlign = "left";
  x.textBaseline = "top";
  x.fillText("CT value (HU)", 4, 0);
  x.textBaseline = "bottom";
  x.textAlign = "center";
  for (let t = 0; t <= n; t += 50) if (X(t) < w - 52) x.fillText(t, X(t), h - 6);
  x.textAlign = "right";
  x.fillText("mm", w - G.r, h - 6);
  const cb = css("--bone"),
    cs = css("--tissue");
  for (let t = 0; t < n; t++) {
    x.fillStyle = ray.isb[t] ? cb : cs;
    const y = Y(ray.hu[t]);
    x.fillRect(X(t), y, W / n + 0.6, h - G.b - y);
  }
  x.strokeStyle = css("--mark");
  x.lineWidth = 2.5;
  for (const b of ray.fr) {
    x.beginPath();
    x.moveTo(X(b.t), G.t);
    x.lineTo(X(b.t), h - G.b);
    x.stroke();
  }
  x.strokeStyle = x.fillStyle = css("--ink");
  x.lineWidth = 1.5;
  x.beginPath();
  x.moveTo(X(ray.to), G.t - 4);
  x.lineTo(X(ray.to), h - G.b);
  x.stroke();
  x.beginPath();
  x.arc(X(ray.to), G.t - 6, 5, 0, 7);
  x.fill();
}
function scrub(e) {
  if (!ray) return;
  const b = $("g").getBoundingClientRect(),
    t = ray.t0 + clamp((e.clientX - b.left - G.l) / (b.width - G.l - G.r), 0, 1) * (ray.hu.length - 1);
  choose(ray.o.map((o, i) => o + ray.d[i] * t));
}
$("g").onpointerdown = (e) => {
  $("g").setPointerCapture(e.pointerId);
  scrub(e);
};
$("g").onpointermove = (e) => {
  if (e.buttons) scrub(e);
};
function move(t, r) {
  tilt = clamp(t, -60, 60);
  turn = clamp(r, -90, 90);
  moving = true;
  clearTimeout(rest);
  rest = setTimeout(() => {
    moving = false;
    ask();
  }, 180);
  ask();
}
function go(t, r) {
  cancelAnimationFrame(anim);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return move(t, r);
  const a = tilt,
    b = turn,
    s = performance.now();
  (function f(n) {
    const k = clamp((n - s) / 800, 0, 1),
      e = k * k * (3 - 2 * k);
    move(a + (t - a) * e, b + (r - b) * e);
    if (k < 1) anim = requestAnimationFrame(f);
  })(s);
}
for (const [n, t, r] of [
  ["Front (AP)", 0, 0],
  ["Inlet", 40, 0],
  ["Outlet", -40, 0],
  ["Oblique right", 0, -45],
  ["Oblique left", 0, 45],
  ["Side", 0, 90],
]) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn";
  b.innerHTML = `${n}<small>${t}°, ${r}°</small>`;
  b.a = [t, r];
  b.onclick = () => go(t, r);
  $("views").append(b);
}
$("t").oninput = (e) => {
  cancelAnimationFrame(anim);
  move(+e.target.value, turn);
};
$("r").oninput = (e) => {
  cancelAnimationFrame(anim);
  move(tilt, +e.target.value);
};
$("col").onclick = () => {
  colour = !colour;
  $("col").setAttribute("aria-pressed", colour);
  $("key").hidden = !colour;
  ask();
};
cv.onkeydown = (e) => {
  if (playing()) return keyMark(e);
  const k = { ArrowUp: [5, 0], ArrowDown: [-5, 0], ArrowLeft: [0, -5], ArrowRight: [0, 5] }[e.key];
  if (k) {
    e.preventDefault();
    cancelAnimationFrame(anim);
    move(tilt + k[0], turn + k[1]);
  }
};
// On a phone, one image is large and the other three are small. Tapping a small image makes it large.
const phone = matchMedia("(max-width:820px)"),
  small = (el) => phone.matches && !el.closest(".pane").classList.contains("main");
$("quad").addEventListener("click", (e) => {
  const p = e.target.closest(".pane");
  if (p && small(p)) {
    document.querySelector(".pane.main").classList.remove("main");
    p.classList.add("main");
  }
});
// Expands one image to fill the window. The expanded X-ray is drawn at a higher resolution.
function size(n) {
  if (n == N) return;
  N = n;
  cv.width = cv.height = $("ov").width = $("ov").height = n;
  if (T) {
    T.l.tx.forEach((t) => gl.deleteTexture(t));
    gl.deleteFramebuffer(T.l.f);
    gl.activeTexture(gl.TEXTURE2);
    T.l = target(n);
    gl.activeTexture(gl.TEXTURE0);
  }
  if (C) draw();
}
function expand(p) {
  fingers.clear();
  two = null;
  const old = document.querySelector(".pane.big"),
    on = p && p != old;
  for (const q of document.querySelectorAll(".pane")) {
    const b = on && q == p;
    q.classList.toggle("big", b);
    q.inert = on && !b;
    const e = q.querySelector(".ex");
    e.setAttribute("aria-expanded", b);
    e.setAttribute("aria-label", (b ? "Close " : "Expand ") + q.querySelector(".stage b").textContent);
  }
  for (const q of document.querySelectorAll("header,.modes,.pat,.play,.ctl,.along,.notes")) q.inert = !!on;
  document.documentElement.classList.toggle("expanded", !!on);
  if (old) old.querySelectorAll("canvas").forEach((c) => (c.style.cssText = ""));
  zb.remove();
  view = null;
  if (C) {
    overlay();
    for (const k in PL) ct(k);
  }
  size(on && p.dataset.p == "x" ? 1000 : 640);
  if (on) {
    p.querySelector(".stage").append(zb);
    view = { p, s: 1, c: [0.5, 0.5] };
    const b = p.querySelector(".stage");
    zoom(b.clientHeight / b.clientWidth, mark());
  }
}
// Zoom of the expanded image. view.c is the position in the image (0 to 1) shown at the centre.
const zb = document.createElement("div");
zb.className = "zoom";
zb.innerHTML =
  '<button type="button" aria-label="Zoom out">&minus;</button><button type="button" aria-label="Zoom in">+</button>';
/** Position of the chosen point in the expanded image. */
function mark() {
  if (!C) return [0.5, 0.5];
  const k = view.p.dataset.p;
  if (k == "x") return project(P);
  const L = PL[k],
    S = C.dim[0],
    w = C.dim[L.u],
    h = C.dim[L.v];
  return [(P[L.u] + (S - w) / 2) / S, ((L.up ? h - P[L.v] : P[L.v]) + (S - h) / 2) / S];
}
function zoom(s, c) {
  if (!view) return;
  const b = view.p.querySelector(".stage"),
    w = b.clientWidth,
    h = b.clientHeight,
    W = Math.min(w, h);
  s = view.s = clamp(s, 1, 6);
  if (c) view.c = c;
  const t = [w, h].map((l, i) => {
    const z = W * s,
      o = z <= l ? (l - z) / 2 : clamp(l / 2 - view.c[i] * z, l - z, 0);
    view.c[i] = (l / 2 - o) / z;
    return o;
  });
  b.querySelectorAll("canvas").forEach((e) => {
    e.style.width = e.style.height = W + "px";
    e.style.transform = `translate(${t[0]}px,${t[1]}px) scale(${s})`;
  });
  zb.children[0].disabled = s <= 1;
  zb.children[1].disabled = s >= 6;
  if (C) {
    const k = view.p.dataset.p;
    k == "x" ? overlay() : ct(k);
  }
}
zb.children[0].onclick = () => zoom(view.s / 1.4, mark());
zb.children[1].onclick = () => zoom(view.s * 1.4, mark());
$("quad").addEventListener(
  "wheel",
  (e) => {
    if (view) {
      e.preventDefault();
      zoom(view.s * Math.exp(-e.deltaY * 0.0015), e.deltaY < 0 ? mark() : null);
    }
  },
  { passive: false },
);
addEventListener("resize", () => view && zoom(view.s));
// Two fingers zoom and move the expanded image.
const fingers = new Map();
let two = null;
const gap = () => {
  const [a, b] = [...fingers.values()];
  return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
};
$("quad").addEventListener(
  "pointerdown",
  (e) => {
    if (!view || e.pointerType != "touch" || e.target.tagName != "CANVAS") return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size == 2) {
      two = { ...gap(), s: view.s, c: [...view.c] };
      g0 = null;
      for (const k in PL) PL[k].on = false;
    }
    if (fingers.size > 1) e.stopPropagation();
  },
  true,
);
$("quad").addEventListener(
  "pointermove",
  (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (two) {
      e.stopPropagation();
      if (fingers.size < 2) return;
      const g = gap(),
        b = view.p.querySelector(".stage"),
        W = Math.min(b.clientWidth, b.clientHeight),
        s = clamp((two.s * g.d) / two.d, 1, 6);
      zoom(
        s,
        two.c.map((v, i) => v - (g.m[i] - two.m[i]) / (W * s)),
      );
    }
  },
  true,
);
for (const t of ["pointerup", "pointercancel"])
  $("quad").addEventListener(
    t,
    (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (two) {
        e.stopPropagation();
        if (!fingers.size) two = null;
      }
    },
    true,
  );
document.querySelectorAll(".ex").forEach(
  (b) =>
    (b.onclick = (e) => {
      e.stopPropagation();
      expand(b.closest(".pane"));
    }),
);
addEventListener("keydown", (e) => {
  if (e.key == "Escape") expand(null);
});
const pos = (e, c) => {
  const b = c.getBoundingClientRect();
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
};
cv.onpointerdown = (e) => {
  if (!C || small(cv)) return;
  cancelAnimationFrame(anim);
  cv.setPointerCapture(e.pointerId);
  g0 = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, t: tilt, r: turn, drag: false };
};
cv.onpointermove = (e) => {
  if (!g0) return;
  const a = e.clientX - g0.x,
    b = e.clientY - g0.y;
  if (g0.drag || Math.hypot(a, b) > 6) {
    g0.drag = true;
    if (playing()) {
      if (view) {
        const W = cv.getBoundingClientRect().width;
        zoom(
          view.s,
          view.c.map((v, i) => v - [e.clientX - g0.px, e.clientY - g0.py][i] / W),
        );
        g0.px = e.clientX;
        g0.py = e.clientY;
      }
      return;
    }
    move(g0.t + b * 0.25, g0.r - a * 0.35);
  }
};
cv.onpointerup = (e) => {
  if (g0 && !g0.drag && playing()) toggleMark(pos(e, cv));
  else if (g0 && !g0.drag) {
    const r = trace(rayAt(...pos(e, cv)));
    if (!r) $("cap").textContent = "That ray misses the body. Tap a point on the pelvis.";
    else {
      // Go to the first fracture on the ray, or to the densest point.
      const t = r.t0 + (r.fr.length ? r.fr[0].t : r.hu.indexOf(Math.max(...r.hu)) + 0.5);
      choose(
        r.o.map((o, i) => o + r.d[i] * t),
        r.fr.length ? r.fr[0].s : null,
      );
    }
  }
  g0 = null;
};
cv.onpointercancel = () => (g0 = null);
for (const k in PL) {
  const L = PL[k],
    c = $("v" + k),
    set = (e) => {
      const S = C.dim[0],
        q = pos(e, c),
        p = [...P];
      p[L.u] = q[0] * S - (S - C.dim[L.u]) / 2;
      const v = q[1] * S - (S - C.dim[L.v]) / 2;
      p[L.v] = L.up ? C.dim[L.v] - v : v;
      choose(p);
    };
  c.onpointerdown = (e) => {
    if (!C || small(c)) return;
    c.setPointerCapture(e.pointerId);
    L.on = true;
    set(e);
  };
  c.onpointermove = (e) => {
    if (L.on) set(e);
  };
  c.onpointerup = c.onpointercancel = () => (L.on = false);
  $("s" + k).oninput = (e) => {
    if (!C) return;
    const p = [...P];
    p[L.n] = +e.target.value + 0.5;
    choose(p);
  };
}
$("theme").onclick = () => {
  const r = document.documentElement,
    m = r.dataset.mode == "dark" ? "light" : "dark";
  r.dataset.mode = m;
  try {
    localStorage.setItem("mode", m);
  } catch {}
  graph();
};
addEventListener("resize", graph);
document.fonts?.ready.then(graph);
let active = 0,
  wanted;
async function load(id, i = null) {
  const me = ++job;
  wanted = [id, i];
  $("cn").hidden = i == null || !NOTES[id];
  $("cn").textContent = NOTES[id] || "";
  if (i != null) active = i;
  C = null;
  cancelAnimationFrame(anim);
  $("msg").hidden = false;
  $("again").hidden = true;
  $("mt").textContent = "Loading the scan";
  [...$("strip").children].forEach((b, k) => b.setAttribute("aria-pressed", k == active));
  window.ready = 0;
  try {
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")))
      throw Error("This browser cannot draw the scan. Try a newer one.");
    const dir = `cases/${id}/`;
    let got = 0,
      all = 0;
    const get = async (f) => {
      let r, b;
      try {
        r = await fetch(dir + f);
        if (r.ok) b = await r.blob();
      } catch {}
      if (!b) throw Error("The scan did not download. Check your connection.");
      got += b.size;
      if (all && me == job) $("mt").textContent = `Loading the scan, ${Math.min(99, Math.round((got / all) * 100))}%`;
      return b;
    };
    const c = JSON.parse(await (await get("case.json")).text());
    all = c.bytes;
    const [lb, fb, ...parts] = await Promise.all(
      ["lab.bin", "fractures.bin", "ct0.jpg", "ct1.jpg", "ct2.jpg", "ct3.jpg"].map(get),
    );
    if (me != job) return;
    const [x, y, z] = c.dim,
      v = new Uint8Array(x * y * z);
    let k = new Uint8Array(await lb.arrayBuffer());
    if (k[0] == 31 && k[1] == 139)
      k = new Uint8Array(await new Response(lb.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    for (let p = 0; p < 4; p++) {
      const im = await createImageBitmap(parts[p]);
      if (me != job) return;
      const cc = document.createElement("canvas");
      cc.width = im.width;
      cc.height = im.height;
      const g = cc.getContext("2d", { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, cc.width, cc.height).data;
      for (let s = 0; s < c.cols * c.rowsPer; s++) {
        const n = p * c.cols * c.rowsPer + s;
        if (n >= z) break;
        const ox = (s % c.cols) * x,
          oy = Math.floor(s / c.cols) * y;
        for (let b = 0; b < y; b++) {
          let o = ((oy + b) * cc.width + ox) * 4,
            w = (n * y + b) * x;
          for (let a = 0; a < x; a++, o += 4) v[w++] = d[o];
        }
      }
      cc.width = 0;
      im.close();
    }
    const pts = new Int16Array(await fb.arrayBuffer());
    if (me != job) return;
    c.pal = new Float32Array(96);
    const hue = [
      [0.95, 0.62, 0.2],
      [0.25, 0.75, 0.95],
      [0.95, 0.4, 0.55],
      [0.5, 0.85, 0.4],
      [0.75, 0.55, 1],
      [1, 0.9, 0.35],
    ];
    let h = 0;
    $("key").textContent = "";
    for (const l of c.labels) {
      const m = l % 10 == 1,
        q = m ? [0.85, 0.85, 0.85] : hue[h++ % 6];
      c.pal.set(q, l * 3);
      if (!m) {
        const s = document.createElement("span"),
          e = document.createElement("i");
        e.style.background = `rgb(${q.map((v) => v * 255)})`;
        s.append(e, `${boneOf(l)}, fragment ${l % 10}`);
        $("key").append(s);
      }
    }
    if (i == null) c.fractures = merge(c.fractures, pts);
    const cnt = {};
    for (const f of c.fractures) {
      const n = boneOf(f.a);
      f.name = `${n}, fracture ${(cnt[n] = (cnt[n] || 0) + 1)}`;
    }
    tex.forEach((t) => gl.deleteTexture(t));
    C = c;
    V = v;
    K = k;
    B = pts;
    tex = [vol(V, C.dim, gl.LINEAR, 0), vol(K, C.dim, gl.NEAREST, 1)];
    gl.activeTexture(gl.TEXTURE2);
    M ??= prog(MARCH);
    D ??= prog(SHOW);
    T ??= { s: target(48), m: target(360), l: target(N) };
    for (const p in PL) $("s" + p).max = C.dim[PL[p].n] - 1;
    cur = 0;
    P = C.fractures[0].c.map((q) => q + 0.5);
    $("msg").hidden = true;
    moving = false;
    draw();
    window.ready = me;
  } catch (e) {
    if (me == job) {
      $("mt").textContent = e.message;
      $("again").hidden = !gl;
    }
  }
}
CASES.forEach(([c, n, w], i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.innerHTML = `<img src="cases/${c}/thumb.jpg" alt=""><span>Patient ${i + 1}<small>${n} fracture${n > 1 ? "s" : ""}, ${w}</small></span>`;
  b.onclick = () => {
    if (i != active || !C) load(c, i);
  };
  $("strip").append(b);
});
$("again").onclick = () => load(...wanted);
cv.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  C = null;
  $("msg").hidden = false;
  $("mt").textContent = "The browser cleared the image to save memory. Reload the page.";
});
/* Find the fracture */
/** Joins fractures of a patient that lie within 10 mm of each other, and renumbers their points. */
function merge(fr, pts) {
  const at = fr.map(() => []);
  for (let i = 0; i < pts.length; i += 4) at[pts[i + 3]].push([pts[i], pts[i + 1], pts[i + 2]]);
  const g = fr.map((_, i) => i),
    top = (i) => (g[i] == i ? i : top(g[i]));
  for (let a = 0; a < fr.length; a++)
    for (let b = a + 1; b < fr.length; b++)
      if (
        top(a) != top(b) &&
        at[a].some((p) => at[b].some((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 <= 100))
      )
        g[top(b)] = top(a);
  const ids = [...new Set(fr.map((_, i) => top(i)))];
  for (let i = 0; i < pts.length; i += 4) pts[i + 3] = ids.indexOf(top(pts[i + 3]));
  return ids.map((r) => fr.filter((_, i) => top(i) == r).sort((a, b) => b.n - a.n)[0]);
}
const NEAR = 10,
  FIVE = [
    ["Front (AP)", 0, 0],
    ["Inlet", 40, 0],
    ["Outlet", -40, 0],
    ["Oblique right", 0, -45],
    ["Oblique left", 0, 45],
  ],
  key = () => [Math.round(tilt), Math.round(turn)].join();
for (const [n, t, r] of FIVE) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn";
  b.dataset.k = [t, r];
  b.append(n, document.createElement("small"));
  b.onclick = () => {
    game.at = [t, r].join();
    go(t, r);
    panel();
  };
  $("pv").append(b);
}
/** Draws the marks placed in the view that is showing. */
function marks(clear) {
  const x = $("ov").getContext("2d"),
    k = N / 640,
    m = fine("x");
  if (clear) {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, N, N);
  }
  x.setTransform(k, 0, 0, k, 0, 0);
  if (!clear && game.hide) return;
  const l = game.marks[key()] || [];
  if (!clear) areas(x, m);
  for (const p of l)
    for (const [w, col] of [
      [8, "#000"],
      [4, p.ok == null ? "#fff" : p.ok ? "#7fe08a" : "#ff8f7a"],
    ]) {
      x.lineWidth = w * m;
      x.strokeStyle = col;
      x.beginPath();
      x.arc(p[0] * 640, p[1] * 640, 15 * m, 0, 7);
      if (p.ok === false) {
        x.moveTo(p[0] * 640 - 7 * m, p[1] * 640 - 7 * m);
        x.lineTo(p[0] * 640 + 7 * m, p[1] * 640 + 7 * m);
        x.moveTo(p[0] * 640 + 7 * m, p[1] * 640 - 7 * m);
        x.lineTo(p[0] * 640 - 7 * m, p[1] * 640 + 7 * m);
      }
      x.stroke();
    }
  if (clear && game.cursor && document.activeElement == cv) {
    const [a, b] = game.cursor.map((v) => v * 640);
    x.lineWidth = 2.5 * m;
    x.strokeStyle = "#ffd84a";
    x.beginPath();
    x.moveTo(a - 12 * m, b);
    x.lineTo(a + 12 * m, b);
    x.moveTo(a, b - 12 * m);
    x.lineTo(a, b + 12 * m);
    x.stroke();
  }
}
/** Colours and numbers each fracture after the answers are shown. Green and round: found. Orange and square: missed. */
function areas(x, m) {
  const n = C.fractures.length,
    sum = Array.from({ length: n }, () => [0, 0, 0]),
    col = (i) => (game.found[i] ? "#7fe08a" : "#ffb03b");
  x.globalAlpha = 0.3;
  for (let i = 0; i < B.length; i += 8) {
    const f = B[i + 3],
      q = project([B[i] + 0.5, B[i + 1] + 0.5, B[i + 2] + 0.5]);
    x.fillStyle = col(f);
    x.fillRect(q[0] * 640 - 2, q[1] * 640 - 2, 4, 4);
    const t = sum[f];
    t[0] += q[0];
    t[1] += q[1];
    t[2]++;
  }
  x.globalAlpha = 1;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `700 ${20 * m}px "Plus Jakarta Sans",sans-serif`;
  const put = [];
  sum.forEach((t, i) => {
    if (!t[2]) return;
    let a = (t[0] / t[2]) * 640 + 34 * m,
      b = (t[1] / t[2]) * 640 - 34 * m;
    while (put.some((q) => Math.hypot(q[0] - a, q[1] - b) < 32 * m)) b -= 33 * m;
    put.push([a, b]);
    x.strokeStyle = col(i);
    x.lineWidth = 2.5 * m;
    x.beginPath();
    x.moveTo((t[0] / t[2]) * 640, (t[1] / t[2]) * 640);
    x.lineTo(a, b);
    x.stroke();
    x.fillStyle = col(i);
    x.beginPath();
    game.found[i] ? x.arc(a, b, 15 * m, 0, 7) : x.rect(a - 14 * m, b - 14 * m, 28 * m, 28 * m);
    x.fill();
    x.fillStyle = "#111";
    x.fillText(i + 1, a, b + m);
  });
}
/** Adds a mark, or removes the one that was tapped. */
function toggleMark(p) {
  if (!C || key() != game.at || p.some((v) => v < 0 || v > 1)) return;
  const l = (game.marks[game.at] ??= []),
    W = cv.getBoundingClientRect().width,
    i = l.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) * W < 20);
  i < 0 ? l.push(p) : l.splice(i, 1);
  panel();
  overlay();
}
function keyMark(e) {
  const s = { ArrowUp: [0, -0.02], ArrowDown: [0, 0.02], ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0] }[e.key];
  if (!s && e.key != "Enter" && e.key != " ") return;
  e.preventDefault();
  game.cursor ??= [0.5, 0.5];
  if (s) game.cursor = game.cursor.map((v, i) => clamp(v + s[i], 0, 1));
  else toggleMark([...game.cursor]);
  overlay();
}
const count = (n) => (n == 1 ? "1 mark" : n + " marks");
function panel() {
  const n = game.n + 1,
    all = QUIZ.length,
    s = game.step;
  $("ph").textContent = `Round ${n} of ${all}`;
  $("pv").hidden = s != 2;
  $("res").hidden = s != 3;
  document.body.classList.toggle("playing", s < 3);
  for (const b of $("pv").children) {
    b.setAttribute("aria-pressed", b.dataset.k == game.at);
    b.lastChild.textContent = count((game.marks[b.dataset.k] || []).length);
  }
  const f = (game.marks["0,0"] || []).length;
  $("pt").textContent =
    s == 1
      ? `This is the front view. You have placed ${count(f)}.`
      : s == 2
        ? "Now look at the other views and mark anything else you find."
        : game.text;
  $("pgo").textContent =
    s == 1 ? "Show the other views" : s == 2 ? "Show the answers" : n < all ? "Next round" : "Start again";
  $("pn").textContent = s == 3 ? "" : "There may be more than one fracture.";
  $("xn").textContent =
    s < 3
      ? "Tap where you think there is a fracture. Tap a mark again to remove it."
      : "Your marks show in the view where you placed them.";
  $("leg").hidden = s < 3;
  $("hide").textContent = game.hide ? "Show marks" : "Hide marks";
}
function answers() {
  const t = tilt,
    r = turn,
    n = C.fractures.length,
    found = Array(n).fill(0);
  let stray = 0;
  for (const [, a, b] of FIVE) {
    tilt = a;
    turn = b;
    const l = game.marks[[a, b].join()] || [],
      pts = l.length
        ? Array.from({ length: B.length / 4 }, (_, i) => [
            project([B[i * 4] + 0.5, B[i * 4 + 1] + 0.5, B[i * 4 + 2] + 0.5]),
            B[i * 4 + 3],
          ])
        : [];
    for (const m of l) {
      const hit = new Set(
        pts.filter(([q]) => Math.hypot(q[0] - m[0], q[1] - m[1]) * 2 * HALF <= NEAR).map((q) => q[1]),
      );
      m.ok = hit.size > 0;
      if (!hit.size) stray++;
      for (const h of hit) if (!found[h]) found[h] = a || b ? 2 : 1;
    }
  }
  tilt = t;
  turn = r;
  game.found = found;
  const num = (v) => found.filter((q) => q == v).length;
  game.text = n == 1 ? "This patient has 1 labelled fracture." : `This patient has ${n} labelled fractures.`;
  game.sum = [num(1), num(2), num(0), stray];
  $("res").innerHTML = [
    ["Found in the front view", num(1)],
    ["Found only in the other views", num(2)],
    ["Missed", num(0)],
    ["Marks not on a labelled fracture", stray],
  ]
    .map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`)
    .join("");
}
$("hide").onclick = () => {
  game.hide = !game.hide;
  panel();
  overlay();
};
$("pgo").onclick = () => {
  if (game.step == 3) {
    let n = game.n + 1,
      o = game.order;
    if (n == QUIZ.length) {
      n = 0;
      o = shuffle();
    }
    return start(n, o);
  }
  if (!C) return;
  game.step++;
  if (game.step == 3) {
    answers();
    expand(null);
    plain();
    goF(Math.max(0, game.found.indexOf(0)));
  }
  panel();
  draw();
  $("ph").focus({ preventScroll: true });
  if (game.step == 3) scrollTo({ top: 0 });
};
const shuffle = () => {
  const a = [...QUIZ];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function main(k) {
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("main", p.dataset.p == k));
}
function plain() {
  cancelAnimationFrame(anim);
  tilt = turn = 0;
  colour = false;
  $("col").setAttribute("aria-pressed", false);
  $("key").hidden = true;
  main("x");
}
function start(n, order) {
  plain();
  game = { n, order, step: 1, at: "0,0", marks: {} };
  panel();
  load(order[n]);
}
function mode(find) {
  if (find == !!game && C) return;
  plain();
  document.body.classList.toggle("find", find);
  $("mE").setAttribute("aria-pressed", !find);
  $("mF").setAttribute("aria-pressed", find);
  $("play").hidden = !find;
  if (find) start(0, shuffle());
  else {
    game = null;
    $("leg").hidden = true;
    document.body.classList.remove("playing");
    $("xn").textContent = "Drag to turn the beam. Tap to choose a point.";
    load(CASES[active][0], active);
  }
}
$("mE").onclick = () => game && mode(false);
$("mF").onclick = () => game || mode(true);
if (location.hash == "#find") mode(true);
else load(CASES[0][0], 0);
