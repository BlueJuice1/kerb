// Route model and maths. Pure functions only, so they can be tested without a map.
// A point is [lat, lng]. A leg joins points[i] to points[i + 1].
const R = 6371008.8, RAD = Math.PI / 180;
export const MILE = 1609.344;
// Bike and car are no longer offered, but routes saved with them still open.
export const MODES = ['foot', 'bike', 'car', 'straight'];

export function metres(a, b) {
  const s1 = Math.sin((b[0] - a[0]) * RAD / 2), s2 = Math.sin((b[1] - a[1]) * RAD / 2);
  const h = s1 * s1 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function lineMetres(coords) {
  let t = 0;
  for (let i = 1; i < coords.length; i++) t += metres(coords[i - 1], coords[i]);
  return t;
}
export const empty = () => ({ points: [], legs: [], back: false });
export const outward = (r) => r.legs.reduce((t, l) => t + lineMetres(l.coords), 0);

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
export function path(r) {
  if (!r.points.length) return [];
  const out = [r.points[0]];
  for (const l of r.legs) for (const c of l.coords) if (!same(out[out.length - 1], c)) out.push(c);
  return out;
}

// The outward figure is rounded for display first and then doubled,
// so the there and back figure on screen is always exactly twice it.
export function display(outMetres, units) {
  const f = (n, u) => ({ value: n, unit: u, text: n + ' ' + u });
  if (units === 'mi') {
    const h = Math.round(outMetres / MILE * 100);
    return { out: f((h / 100).toFixed(2), 'mi'), both: f((h * 2 / 100).toFixed(2), 'mi') };
  }
  const m = Math.round(outMetres);
  if (m >= 1000) {
    const h = Math.round(outMetres / 10);
    return { out: f((h / 100).toFixed(2), 'km'), both: f((h * 2 / 100).toFixed(2), 'km') };
  }
  // From 500 m the doubled figure needs three decimals in km to stay exact.
  return { out: f(String(m), 'm'), both: m * 2 < 1000 ? f(String(m * 2), 'm') : f((m * 2 / 1000).toFixed(3).replace(/0$/, ''), 'km') };
}

// router(a, b) resolves to { coords, snapped, fallback }.
// A leg's "end" is where it finishes. A new or dragged point moves there, so it sits on the road.
export async function addPoint(r, p, mode, router) {
  if (!r.points.length) return { ...r, points: [p] };
  const leg = await makeLeg(r.points[r.points.length - 1], p, mode, router, true);
  return { ...r, points: [...r.points, leg.end], legs: [...r.legs, strip(leg)] };
}
const strip = ({ mode, coords, fallback }) => (fallback ? { mode, coords, fallback } : { mode, coords });
async function makeLeg(a, b, mode, router, mayMove) {
  if (mode === 'straight') return { mode, coords: [a, b], end: b };
  const got = await router(a, b);
  const coords = [a, ...got.coords.filter((c, i) => i || !same(c, a))];
  let end = coords[coords.length - 1];
  if (!mayMove || !got.snapped) { if (!same(end, b)) coords.push(b); end = b; }
  return { mode, coords, end, fallback: got.fallback };
}
export async function movePoint(r, i, p, router) {
  const points = r.points.slice(), legs = r.legs.slice();
  points[i] = p;
  if (i > 0) {
    const leg = await makeLeg(points[i - 1], p, legs[i - 1].mode, router, true);
    points[i] = leg.end; legs[i - 1] = strip(leg);
  }
  if (i < legs.length) legs[i] = strip(await makeLeg(points[i], points[i + 1], legs[i].mode, router, false));
  return { ...r, points, legs };
}
export async function insertPoint(r, legIndex, p, router) {
  const { mode } = r.legs[legIndex], points = r.points.slice(), legs = r.legs.slice();
  const first = await makeLeg(points[legIndex], p, mode, router, true);
  const second = await makeLeg(first.end, points[legIndex + 1], mode, router, false);
  points.splice(legIndex + 1, 0, first.end);
  legs.splice(legIndex, 1, strip(first), strip(second));
  return { ...r, points, legs };
}
export async function deletePoint(r, i, router) {
  const points = r.points.slice(), legs = r.legs.slice();
  points.splice(i, 1);
  if (!points.length) return empty();
  if (i === 0) legs.shift();
  else if (i === r.points.length - 1) legs.pop();
  else legs.splice(i - 1, 2, strip(await makeLeg(points[i - 1], points[i], legs[i].mode, router, false)));
  return { points, legs, back: r.back && legs.length > 0 };
}
export async function setLegMode(r, i, mode, router) {
  const legs = r.legs.slice();
  legs[i] = strip(await makeLeg(r.points[i], r.points[i + 1], mode, router, false));
  return { ...r, legs };
}

// Evenly spaced points along a line, always including both ends.
export function sample(coords, n) {
  const len = lineMetres(coords);
  if (coords.length < 2 || !len) return coords.slice(0, 1).map((p) => ({ p, d: 0 }));
  const out = []; let i = 1, before = 0, seg = metres(coords[0], coords[1]);
  for (let k = 0; k < n; k++) {
    const d = len * k / (n - 1);
    while (i < coords.length - 1 && before + seg < d) { before += seg; i++; seg = metres(coords[i - 1], coords[i]); }
    const t = seg ? Math.min(1, (d - before) / seg) : 0, a = coords[i - 1], b = coords[i];
    out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d });
  }
  return out;
}
// Climb ignores wobbles under 2 m, which are noise in coarse height data.
export function climb(heights, step = 2) {
  let up = 0, down = 0, ref = heights[0];
  heights.forEach((h, i) => {
    if (Math.abs(h - ref) >= step || i === heights.length - 1) { if (h > ref) up += h - ref; else down += ref - h; ref = h; }
  });
  return { up: Math.round(up), down: Math.round(down), high: Math.round(Math.max(...heights)) };
}
export const validPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
export function validRoute(r) {
  return !!r && Array.isArray(r.points) && Array.isArray(r.legs) && r.points.every(validPoint)
    && r.legs.length === Math.max(0, r.points.length - 1)
    && r.legs.every((l) => l && MODES.includes(l.mode) && Array.isArray(l.coords) && l.coords.length > 1 && l.coords.every(validPoint));
}
