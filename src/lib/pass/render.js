// Browser port of render.py: caption, avatar decode, 121 frames on the original
// track, one 256-colour palette, gif out. Nothing leaves the page.
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { parseGIF, decompressFrames } from 'gifuct-js';
import { buildTrack, pyRound, SIDE, N } from './track.js';
import TRACK from '../../data/pass-track.json';

export const MAX_BYTES = 8 * 1024 * 1024;
const BADGE = 178;
const MAX_IN_FRAMES = 240;
const T = buildTrack(TRACK);

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
};
const ctx2d = (c) => {
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  return x;
};

// downscale in halving steps so a big source keeps detail like LANCZOS does
function resized(src, w, h) {
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 >= w && ch / 2 >= h) {
    const c = canvas(Math.round(cw / 2), Math.round(ch / 2));
    ctx2d(c).drawImage(cur, 0, 0, c.width, c.height);
    cur = c; cw = c.width; ch = c.height;
  }
  const out = canvas(w, h);
  ctx2d(out).drawImage(cur, 0, 0, w, h);
  return out;
}

function alphaBox(c) {
  const { data, width, height } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

function crop(c, [x0, y0, x1, y1]) {
  const o = canvas(x1 - x0, y1 - y0);
  ctx2d(o).drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return o;
}

// ── caption, from render.py ────────────────────────────────
let assets;
async function loadAssets() {
  if (assets) return assets;
  const face = new FontFace('PassLiberation', 'url(/pass/LiberationSans-Regular.ttf)');
  await face.load();
  document.fonts.add(face);
  const img = new Image();
  img.src = '/pass/bg.png';
  await img.decode();
  const bg = canvas(SIDE, SIDE);
  const bx = ctx2d(bg);
  bx.drawImage(img, 0, 0);
  const p = bx.getImageData(290, 94, 1, 1).data;
  const col = `rgb(${p[0]},${p[1]},${p[2]})`;
  const prefix = crop(bg, [257, 96, 361, 131]); // "Pass the " ink, 104px
  const q = bx.getImageData(480, 420, 1, 1).data;
  assets = { bg, col, bgCol: `rgb(${q[0]},${q[1]},${q[2]})`, prefix, orig: word('Spoingus') };
  return assets;
}

function word(s) {
  const probe = ctx2d(canvas(1, 1));
  probe.font = '224px PassLiberation';
  const c = canvas(Math.ceil(probe.measureText(s).width) + 200, 400);
  const x = ctx2d(c);
  x.font = '224px PassLiberation';
  x.textBaseline = 'alphabetic';
  x.fillStyle = 'rgb(254,254,255)';
  x.fillText(s, 30, 275);
  const box = alphaBox(c);
  return box ? crop(c, box) : canvas(1, 1);
}

const NAME_X = 108, LEFT = 160, RIGHT = 494, CENTER = 379.5;

function captionFrame(name, a) {
  const im = canvas(SIDE, SIDE);
  const x = ctx2d(im);
  x.drawImage(a.bg, 0, 0);
  x.fillStyle = a.col;
  x.fillRect(255, 95, 479 - 255, 130 - 95);
  const w = word(name);
  let nw = pyRound(109 * w.width / a.orig.width);
  let nh = pyRound(26 * w.height / a.orig.height);
  const s = Math.min(1, (RIGHT - LEFT) / (NAME_X + nw)); // shrink long names to fit
  const pre = s < 1 ? resized(a.prefix, pyRound(a.prefix.width * s), pyRound(a.prefix.height * s)) : a.prefix;
  nw = Math.max(1, pyRound(nw * s)); nh = Math.max(1, pyRound(nh * s));
  const total = pyRound(NAME_X * s) + nw;
  let x0 = pyRound(Math.min(CENTER - total / 2, RIGHT - total));
  x0 = Math.max(LEFT, x0);
  const fx0 = Math.min(x0, 255), fx1 = Math.max(x0 + total + 2, 479);
  x.fillRect(fx0, 95, fx1 - fx0, 131 - 95);
  const ytop = 96 + pyRound((35 - 35 * s) / 2);
  x.drawImage(pre, x0, ytop);
  x.drawImage(resized(w, nw, nh), x0 + pyRound(NAME_X * s), ytop + pyRound(4 * s));
  return im;
}

// ── avatar decode: animated gif/webp stay animated ─────────
async function decodeFrames(blob) {
  const type = blob.type || '';
  if ('ImageDecoder' in window) {
    try {
      const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: type || 'image/png' });
      await dec.tracks.ready;
      const count = Math.min(dec.tracks.selectedTrack?.frameCount || 1, MAX_IN_FRAMES);
      const out = [];
      for (let i = 0; i < count; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        const c = canvas(image.displayWidth, image.displayHeight);
        ctx2d(c).drawImage(image, 0, 0);
        const us = image.duration;
        out.push({ c, ms: us ? Math.round(us / 1000) : 0 });
        image.close();
      }
      dec.close();
      if (out.length) return out;
    } catch { /* fall through */ }
  }
  const head = new Uint8Array(await blob.slice(0, 6).arrayBuffer());
  if (String.fromCharCode(...head).startsWith('GIF8')) {
    const gif = parseGIF(await blob.arrayBuffer());
    const fr = decompressFrames(gif, true).slice(0, MAX_IN_FRAMES);
    const W = gif.lsd.width, H = gif.lsd.height;
    const acc = canvas(W, H), ax = ctx2d(acc);
    const out = [];
    for (const f of fr) {
      const { left, top, width, height } = f.dims;
      const prev = f.disposalType === 3 ? ax.getImageData(0, 0, W, H) : null;
      const patch = canvas(width, height);
      ctx2d(patch).putImageData(new ImageData(f.patch, width, height), 0, 0);
      ax.drawImage(patch, left, top);
      const c = canvas(W, H);
      ctx2d(c).drawImage(acc, 0, 0);
      out.push({ c, ms: f.delay || 0 });
      if (f.disposalType === 2) ax.clearRect(left, top, width, height);
      else if (prev) ax.putImageData(prev, 0, 0);
    }
    if (out.length) return out;
  }
  const bmp = await createImageBitmap(blob); // still images, or no animation support
  const c = canvas(bmp.width, bmp.height);
  ctx2d(c).drawImage(bmp, 0, 0);
  return [{ c, ms: 0 }];
}

// decode, trim to the visible pixels, fit inside a w x h box (thumbnail((720, 720)) first)
async function loadSeq(blob, bw, bh) {
  let frames = await decodeFrames(blob);
  const delays = frames.map(({ ms }) => (ms ? (ms >= 20 ? ms : 100) : 100)); // browsers clamp tiny gif delays the same way
  frames = frames.map(({ c }) => {
    const k = Math.min(1, 720 / Math.max(c.width, c.height));
    return k < 1 ? resized(c, Math.max(1, pyRound(c.width * k)), Math.max(1, pyRound(c.height * k))) : c;
  });
  const boxes = frames.map(alphaBox).filter(Boolean);
  if (boxes.length) {
    const box = [
      Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
      Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
    ];
    frames = frames.map((f) => crop(f, box));
  }
  const { width: w, height: h } = frames[0];
  const k = Math.min(bw / w, bh / h);
  const size = [Math.max(1, pyRound(w * k)), Math.max(1, pyRound(h * k))];
  const ends = [];
  delays.reduce((s, d) => (ends.push(s + d), s + d), 0);
  const last = ends[ends.length - 1];
  return { av: frames.map((f) => resized(f, ...size)), ends, last, cycles: Math.max(1, pyRound(T.PERIOD / last)) };
}
const loadAvatar = (blob) => loadSeq(blob, BADGE, BADGE); // fit inside the original 178px badge

// the fish: x 271-497, y 168-375 on a flat background, bleeding off the right edge
const FISH = [258, 166, 498, 378];
const loadFish = (blob) => loadSeq(blob, FISH[2] - FISH[0], FISH[3] - FISH[1]);
function fishOut(im, col) {
  const x = ctx2d(im);
  x.fillStyle = col;
  x.fillRect(FISH[0], FISH[1], FISH[2] - FISH[0], FISH[3] - FISH[1]);
}
function drawFish(x, f) {
  x.drawImage(f, FISH[2] - f.width, pyRound((FISH[1] + FISH[3]) / 2 - f.height / 2));
}

// which source frame shows at gif time tic, so the source loops a whole number of times per gif loop
const pick = (s, tic) => s.av[Math.min(s.av.length - 1, bisectRight(s.ends, ((tic * s.last * s.cycles) / T.PERIOD) % s.last))];

function bisectRight(a, x) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (x < a[m]) hi = m; else lo = m + 1; }
  return lo;
}

export async function render(name, blob, fishBlob, onProgress = () => {}) {
  const a = await loadAssets();
  const avs = await loadAvatar(blob);
  const fish = fishBlob ? await loadFish(fishBlob) : null;
  const im = captionFrame(name, a);
  if (fish) fishOut(im, a.bgCol);
  const { av } = avs;
  const W = av[0].width, H = av[0].height;

  // one palette from the caption plus four avatar looks (and the fish), like render.py
  const sample = canvas(SIDE, SIDE), sx = ctx2d(sample);
  sx.drawImage(im, 0, 0);
  if (fish) {
    drawFish(sx, fish.av[0]);
    const mid = fish.av[Math.floor(fish.av.length / 2)];
    if (fish.av.length > 1) sx.drawImage(mid, 0, SIDE - mid.height);
  }
  av.filter((_, i) => i % Math.max(1, Math.floor(av.length / 4)) === 0).slice(0, 4)
    .forEach((f, j) => sx.drawImage(f, 65 + 90 * (j % 2), 250 - 120 * Math.floor(j / 2)));
  const palette = quantize(sx.getImageData(0, 0, SIDE, SIDE).data, 256);

  const gif = GIFEncoder();
  const fr = canvas(SIDE, SIDE), fx = ctx2d(fr);
  for (let i = 0; i < N; i++) {
    const [cx, cy] = T.CENTRES[i];
    const f = pick(avs, T.TIC[i]);
    fx.drawImage(im, 0, 0);
    if (fish) drawFish(fx, pick(fish, T.TIC[i]));
    for (const yy of [cy - SIDE, cy, cy + SIDE]) {
      fx.drawImage(f, cx - Math.floor(W / 2), yy - Math.floor(H / 2));
    }
    const idx = applyPalette(fx.getImageData(0, 0, SIDE, SIDE).data, palette);
    gif.writeFrame(idx, SIDE, SIDE, i === 0
      ? { palette, delay: T.DURATIONS[i], repeat: 0, dispose: 1 }
      : { delay: T.DURATIONS[i], dispose: 1 });
    if (i % 8 === 7) { onProgress((i + 1) / N); await new Promise((r) => setTimeout(r, 0)); }
  }
  gif.finish();
  onProgress(1);
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

// live preview: one still frame (frame 0 of the gif), redrawn as you type or pick files
const seqCache = new WeakMap();
function cached(blob, load) {
  let p = seqCache.get(blob);
  if (!p) { p = load(blob); seqCache.set(blob, p); p.catch(() => seqCache.delete(blob)); }
  return p;
}
export async function preview(target, name, blob, fishBlob) {
  const a = await loadAssets();
  const [avs, fish] = await Promise.all([cached(blob, loadAvatar), fishBlob ? cached(fishBlob, loadFish) : null]);
  const im = captionFrame(name, a);
  const x = ctx2d(target);
  x.drawImage(im, 0, 0);
  if (fish) { fishOut(target, a.bgCol); drawFish(x, fish.av[0]); }
  const f = pick(avs, T.TIC[0]);
  const [cx, cy] = T.CENTRES[0];
  for (const yy of [cy - SIDE, cy, cy + SIDE]) x.drawImage(f, cx - Math.floor(f.width / 2), yy - Math.floor(f.height / 2));
}

// url input: the browser fetches it directly, so a site without CORS headers can't be read
export async function fetchImage(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error('that isn\'t a valid url.'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('use an http or https image url.');
  let r;
  try {
    r = await fetch(u.href, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error('that site blocks other pages from reading its images (cors). save the image and upload it instead.');
  }
  if (!r.ok) throw new Error(`that url answered ${r.status}.`);
  if (+(r.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('image is over 8 MB.');
  const b = await r.blob();
  if (b.size > MAX_BYTES) throw new Error('image is over 8 MB.');
  return b;
}
