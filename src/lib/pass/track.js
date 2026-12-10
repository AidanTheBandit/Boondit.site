// Track, timing and start phase for the "pass the ___ down" gif.
// Ported line for line from the trajectory.py / render.py that built
// pass-the-rigney-down.gif and pass-the-advaith.gif. Do not re-derive.

export const SIDE = 498;
export const N = 121;

// python's round() and np.round() are half-to-even; Math.round is not
export function pyRound(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length;
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid; else hi = mid;
  }
  if (x === xs[lo]) return ys[lo];
  const slope = (ys[hi] - ys[lo]) / (xs[hi] - xs[lo]);
  return slope * (x - xs[lo]) + ys[lo];
}

export function buildTrack(tr) {
  const t = [0];
  for (const [, d] of tr) t.push(t[t.length - 1] + d);
  const PERIOD = t[t.length - 1]; // 4030 ms
  const pos = tr.map(([i, , p]) => (i < 89 ? [...p[0]] : [...p[p.length - 1]]));
  for (let i = 107; i < 112; i++) { // bridge the original subpixel drift over its slowest section
    const a = (i - 106) / 6;
    pos[i][0] = -40 - 1.3 * Math.sin(a * Math.PI);
    pos[i][1] = 493.5 + a * (494.5 - 493.5);
  }
  const PER = [0, 498];
  const tt = t.slice(0, -1);
  const ts = [...tt.map((v) => v - PERIOD), ...tt, ...tt.map((v) => v + PERIOD)];
  const cs = [0, 1].map((ax) => [
    ...pos.map((p) => p[ax] - PER[ax]), ...pos.map((p) => p[ax]), ...pos.map((p) => p[ax] + PER[ax]),
  ]);

  const point = (z) => {
    const k = Math.floor(z / PERIOD);
    const q = z - k * PERIOD;
    return [0, 1].map((ax) => k * PER[ax] + interp(q, ts, cs[ax]));
  };
  const smooth = (z) => {
    const a = point(z - 18), b = point(z), c = point(z + 18);
    return [0, 1].map((ax) => (a[ax] + 2 * b[ax] + c[ax]) / 4);
  };

  const phase = t[32];
  const TIC = [];
  for (let i = 0; i <= N; i++) TIC.push(pyRound(i * PERIOD / N / 10) * 10);
  const PTS = TIC.slice(0, -1).map((dt) => smooth(phase + dt));
  const DURATIONS = TIC.slice(1).map((v, i) => v - TIC[i]);
  const total = DURATIONS.reduce((s, v) => s + v, 0);
  if (total !== PERIOD || PERIOD !== 4030 || PTS.length !== N) throw new Error('track drifted: ' + total);
  // where the badge centre lands each frame, already rounded like render.py
  const CENTRES = PTS.map(([x, y]) => [pyRound(x), pyRound(((y % SIDE) + SIDE) % SIDE)]);
  return { PERIOD, TIC, PTS, CENTRES, DURATIONS };
}
