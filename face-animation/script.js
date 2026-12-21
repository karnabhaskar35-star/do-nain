"use strict";
const CONFIG = {
  duration: 24,          // seconds; the last frame (your photo) then stays
  maxParticles: 70000,
  minParticles: 16000,
  turns: 3,              // quarter turns that make girl.jpg upright
  eye: [0.45, 0.30]      // close-up target, as a fraction of the upright photo
};
const stage = document.getElementById("stage"), ctx = stage.getContext("2d");
const layer = document.createElement("canvas"), lctx = layer.getContext("2d");
const glow = document.createElement("canvas"), gctx = glow.getContext("2d");
const src = document.createElement("canvas"); // upright copy of the photo
const matrix = document.createElement("canvas"); // dot-matrix version

let photo = null, P = null, buffer, pixels;
let raf = 0, time = 0, last = 0, quality = 1;
let W, H, dpr, ldpr, rect;

const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function resize() {
  W = innerWidth; H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, 2);
  ldpr = Math.min(dpr, 1.25);
  stage.width = Math.round(W * dpr); stage.height = Math.round(H * dpr);
  layer.width = Math.round(W * ldpr); layer.height = Math.round(H * ldpr);
  glow.width = Math.ceil(layer.width / 6); glow.height = Math.ceil(layer.height / 6);
  buffer = lctx.createImageData(layer.width, layer.height);
  pixels = new Uint32Array(buffer.data.buffer);
  if (photo) { build(); draw(); }
}

/* Turn the photo's real pixels into particles */
function build() {
  const fit = Math.min(W * 0.94 / src.width, H * 0.92 / src.height);
  const w = src.width * fit, h = src.height * fit;
  rect = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  const target = Math.max(CONFIG.minParticles,
    Math.min(CONFIG.maxParticles, Math.round(W * H / 16)));
  const step = Math.max(1, Math.sqrt(src.width * src.height / target));
  const data = src.getContext("2d").getImageData(0, 0, src.width, src.height).data;
  const list = [];
  for (let y = step / 2; y < src.height; y += step) {
    for (let x = step / 2; x < src.width; x += step) {
      const i = ((y | 0) * src.width + (x | 0)) * 4;
      if (data[i + 3] < 20) continue;
      const angle = Math.random() * Math.PI * 2;
      const radius = (0.35 + Math.random() * 0.6) * Math.max(W, H);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      list.push({
        tx: rect.x + x * fit, ty: rect.y + y * fit,
        sx: W / 2 + Math.cos(angle) * radius, sy: H / 2 + Math.sin(angle) * radius,
        r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b,
        delay: 0.08 + 0.17 * (y / src.height) + Math.random() * 0.08,
        speed: 0.14 + Math.random() * 0.08,
        phase: Math.random() * 6.283,
        size: 0.65 + Math.random() * 0.5,
        alpha: 0.7 + Math.random() * 0.3
      });
    }
  }
  // Shuffle so that drawing fewer particles still covers the whole face
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [list[i], list[j]] = [list[j], list[i]];
  }
  // Stretch the photo's tonal range so features read clearly in silver
  const lums = list.map(q => q.lum).sort((a, b) => a - b);
  const low = lums[lums.length * 0.02 | 0] || 0, high = lums[lums.length * 0.98 | 0] || 255;
  for (const q of list) {
    q.tone = 14 + 230 * Math.pow(clamp((q.lum - low) / Math.max(1, high - low)), 1.7);
  }
  P = { list, cell: step * fit };
}

function drawParticles(p, seconds) {
  pixels.fill(0);
  const lw = layer.width, lh = layer.height;
  const colour = ramp(0.55, 0.72, p), solid = ramp(0.64, 0.78, p);
  const scanY = rect.y + rect.h * ((p - 0.45) / 0.18);
  const count = P.list.length * quality | 0;
  for (let n = 0; n < count; n++) {
    const q = P.list[n];
    const t = clamp((p - q.delay) / q.speed);
    const e = 1 - Math.pow(1 - t, 3);
    const swirl = Math.sin(e * Math.PI) * 60;
    const float = (1 - solid) * 1.1;
    let x = q.sx + (q.tx - q.sx) * e + Math.cos(q.phase + e * 3) * swirl
          + Math.sin(seconds * 1.4 + q.phase) * float;
    let y = q.sy + (q.ty - q.sy) * e + Math.sin(q.phase + e * 3) * swirl
          + Math.cos(seconds * 1.1 + q.phase) * float;
    let scan = 0;
    if (p > 0.45 && p < 0.65) {
      const d = Math.abs(y - scanY);
      if (d < 30) { scan = 1 - d / 30; x += Math.sin(y * 0.3 + seconds * 20) * scan * 5; }
    }
    const silver = q.tone;
    const r = Math.min(255, silver + (q.r - silver) * colour + scan * 70) | 0;
    const g = Math.min(255, silver + 3 + (q.g - silver - 3) * colour + scan * 80) | 0;
    const b = Math.min(255, silver + 12 + (q.b - silver - 12) * colour + scan * 100) | 0;
    const dot = P.cell * ldpr * ((0.72 + q.size * 0.25) * (1 - solid) + 1.15 * solid);
    const s = Math.max(1, Math.round(dot));
    const a = (ramp(0, 0.3, t) * (q.alpha + (1 - q.alpha) * solid) * 255) | 0;
    const value = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    const px = (x * ldpr - s / 2) | 0, py = (y * ldpr - s / 2) | 0;
    if (px < 0 || py < 0 || px + s > lw || py + s > lh) continue;
    for (let row = 0; row < s; row++) {
      const start = (py + row) * lw + px;
      for (let c = 0; c < s; c++) pixels[start + c] = value;
    }
  }
  lctx.putImageData(buffer, 0, 0);
}

const CODE = ["import cv2, numpy as np", "", "def load_frames(path, cols=240):",
  "    image = cv2.imread(path)", "    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)",
  "    ratio = gray.shape[0] / gray.shape[1]", "    rows = int(ratio * cols)",
  "    small = cv2.resize(gray, (cols, rows))", "    low, high = np.percentile(small, (2, 98))",
  "    norm = np.clip((small - low) / (high - low), 0, 1)", "    return norm", "",
  "def render(frame, surface):", "    for y, row in enumerate(frame):",
  "        for x, value in enumerate(row):", "            radius = (1 - value) * CELL / 2",
  "            surface.dot(x * CELL, y * CELL, radius)", "", "if __name__ == \"__main__\":",
  "    render(load_frames(\"assets/girl.jpg\"), screen)"];

function editor(t) {
  const f = Math.max(10, Math.min(W / 75, H / 40)), lh = f * 1.45;
  ctx.fillStyle = "#1b1d22"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#262930"; ctx.fillRect(0, 0, W, lh * 1.6);
  ctx.font = f + "px Consolas, monospace"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ddd"; ctx.fillText("portrait.py", f * 2, lh * 0.8);
  const colours = ["#d58fd0", "#8fc7ff", "#d6d6d6", "#e0b078", "#98c88a"];
  let typed = Math.floor(t * 260) + 60;
  CODE.forEach((line, i) => {
    const y = lh * (2.4 + i);
    ctx.fillStyle = "#666c78"; ctx.fillText(i + 1, f, y);
    ctx.fillStyle = colours[(i * 3) % 5]; ctx.fillText(line.slice(0, Math.max(0, typed)), f * 4, y);
    typed -= line.length;
  });
  ctx.fillStyle = "#121317"; ctx.fillRect(0, H * 0.78, W, H * 0.22);
  ctx.fillStyle = "#bbb";
  ["> python portrait.py", "loading and processing image...",
   "building particles " + Math.round(ramp(0.5, 3.8, t) * 100) + "%"]
    .forEach((line, i) => ctx.fillText(line, f, H * 0.78 + lh * (i + 1)));
}

/* Dots in rows: darker areas get heavier dots */
function buildMatrix() {
  const cols = 240, rows = Math.round(cols * src.height / src.width), cell = 16;
  const small = document.createElement("canvas"), soft = document.createElement("canvas");
  small.width = cols; small.height = rows;
  soft.width = cols / 8; soft.height = Math.ceil(rows / 8);
  const s = small.getContext("2d"), o = soft.getContext("2d");
  s.drawImage(src, 0, 0, cols, rows);
  const sharp = s.getImageData(0, 0, cols, rows).data;
  o.drawImage(small, 0, 0, soft.width, soft.height);
  s.drawImage(soft, 0, 0, cols, rows);
  const blur = s.getImageData(0, 0, cols, rows).data;
  const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  matrix.width = cols * cell; matrix.height = rows * cell;
  const m = matrix.getContext("2d");
  m.fillStyle = "#d8d3ca"; m.fillRect(0, 0, matrix.width, matrix.height);
  m.fillStyle = "#1a1615";
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = (y * cols + x) * 4, v = lum(sharp, i);
    const dark = clamp((225 - v - (v - lum(blur, i)) * 1.3) / 185);
    const r = 1.2 + dark * cell * 0.48;
    m.beginPath();
    m.ellipse(x * cell + cell / 2, y * cell + cell / 2, r * 1.1, r * 0.9, 0, 0, 6.283);
    m.fill();
  }
}

/* Camera keyframes: time, zoom, tilt, focus ("c" centre or "e" eye) */
const SHOTS = [[0, 1, 0, "c"], [10, 1, 0, "c"], [13, 2.3, 0, "e"], [15.5, 2.5, 0, "e"],
  [18, 9, 0, "e"], [19, 9.5, 0, "e"], [21.5, 1, 0, "c"], [24, 1, 0, "c"]];

function camera(t) {
  let i = 0;
  while (i < SHOTS.length - 2 && t > SHOTS[i + 1][0]) i++;
  const a = SHOTS[i], b = SHOTS[i + 1], k = ramp(a[0], b[0], t);
  const focus = f => f === "e"
    ? [rect.x + rect.w * CONFIG.eye[0], rect.y + rect.h * CONFIG.eye[1]] : [W / 2, H / 2];
  const p = focus(a[3]), q = focus(b[3]);
  ctx.translate(W / 2, H / 2);
  const z = a[1] * Math.pow(b[1] / a[1], k);
  ctx.scale(z, z);
  ctx.translate(-(p[0] + (q[0] - p[0]) * k), -(p[1] + (q[1] - p[1]) * k));
}

function draw() {
  const t = time;
  const reveal = ramp(20, 22.5, t);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (reveal < 1) {
    ctx.save();
    camera(t);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (t < 4.6) editor(t);
    ctx.globalAlpha = ramp(3.8, 4.5, t);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (t > 4 && t < 12) {
      drawParticles(0.08 + 0.5 * clamp((t - 4) / 6.5), t);
      ctx.drawImage(layer, 0, 0, W, H);
      gctx.clearRect(0, 0, glow.width, glow.height);
      gctx.drawImage(layer, 0, 0, glow.width, glow.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha *= 0.3;
      ctx.drawImage(glow, 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
    const dots = ramp(9.5, 11.5, t);
    ctx.globalAlpha = dots;
    ctx.fillStyle = "#d8d3ca"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(matrix, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
    ctx.restore();
  }
  // The actual photograph, full colour, straight and uncropped
  ctx.globalAlpha = reveal;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h);
  ctx.globalAlpha = 1;
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now; time += dt;
  // Draw fewer particles on a slow machine, more again when there is headroom
  if (dt > 0.024) quality = Math.max(0.45, quality - 0.01);
  else if (dt < 0.018) quality = Math.min(1, quality + 0.003);
  draw();
  if (time < CONFIG.duration) raf = requestAnimationFrame(frame);
}

/* Loading: girl.jpg first; the embedded copy covers Windows double-click,
   where browsers block reading pixels from local files */
function fail(text) {
  const el = document.getElementById("error");
  el.textContent = text; el.hidden = false;
}

function prepare(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  src.width = CONFIG.turns % 2 ? h : w; src.height = CONFIG.turns % 2 ? w : h;
  const c = src.getContext("2d", { willReadFrequently: true });
  c.translate(src.width / 2, src.height / 2);
  c.rotate(CONFIG.turns * Math.PI / 2);
  c.drawImage(img, -w / 2, -h / 2, w, h);
  c.getImageData(0, 0, 1, 1); // throws if the browser blocks pixel access
}

function start(img) {
  photo = img;
  buildMatrix();
  build();
  cancelAnimationFrame(raf);
  time = 0; last = performance.now();
  raf = requestAnimationFrame(frame);
}

function load(url, isFallback) {
  const img = new Image();
  img.onload = () => {
    try { prepare(img); }
    catch (err) {
      if (!isFallback && typeof GIRL_DATA === "string") load(GIRL_DATA, true);
      else fail("The photo loaded but its pixels couldn't be read: " + err.message);
      return;
    }
    start(img);
  };
  img.onerror = () => fail("Couldn't load the photo. Check that assets/girl.jpg exists.");
  img.src = url;
}

addEventListener("resize", resize);
resize();
load("assets/girl.jpg", false);
