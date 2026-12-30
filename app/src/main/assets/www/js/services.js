// The outside services Kerb talks to, each kept within its published limits.
import { metres, sample, path, validPoint } from './route.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// At most one request per second, in order.
export function spaced(gap = 1100, now = () => Date.now()) {
  let last = -Infinity, chain = Promise.resolve();
  return (job) => (chain = chain.catch(() => {}).then(async () => {
    const left = last + gap - now(); if (left > 0) await wait(left);
    last = now(); return job();
  }));
}
export async function getJson(url, ms = 12000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { signal: stop.signal, referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const FAR = 100;
export function makeRouter({ get = getJson, slot = spaced(), onFail = () => {}, onFar = () => {} } = {}) {
  return async (a, b) => {
    const at = (p) => p[1].toFixed(6) + ',' + p[0].toFixed(6);
    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${at(a)};${at(b)}?overview=full&geometries=geojson`;
    try {
      const d = await slot(() => get(url));
      if (d.code !== 'Ok' || !d.routes?.[0]?.geometry?.coordinates?.length) throw new Error(d.code || 'No route');
      const coords = d.routes[0].geometry.coordinates.map(([x, y]) => [y, x]);
      if (!coords.every(validPoint)) throw new Error('Bad route');
      const far = metres(coords[coords.length - 1], b) > FAR;
      if (far) onFar();
      return { coords, snapped: !far };
    } catch (e) { onFail(e); return { coords: [a, b], snapped: false, fallback: true }; }
  };
}

const slotSearch = spaced();
// Search only needs a rough area, so it is told the nearest tenth of a degree and no closer.
export async function search(text, near) {
  const n = (x) => x.toFixed(1);
  const box = `&viewbox=${n(near[1] - .3)},${n(near[0] + .2)},${n(near[1] + .3)},${n(near[0] - .2)}`;
  const d = await slotSearch(() => getJson('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6' + box + '&q=' + encodeURIComponent(text)));
  return d.map((r) => ({ name: r.name || r.display_name.split(',')[0], detail: r.display_name, at: [+r.lat, +r.lon] }))
    .filter((r) => validPoint(r.at));
}

export async function heights(route) {
  const line = path(route), pts = sample(line, 60);
  const q = (i) => pts.map((s) => s.p[i].toFixed(5)).join(',');
  const d = await getJson(`https://api.open-meteo.com/v1/elevation?latitude=${q(0)}&longitude=${q(1)}`);
  if (!Array.isArray(d.elevation) || d.elevation.length !== pts.length || !d.elevation.every(Number.isFinite)) throw new Error('No heights');
  return pts.map((s, i) => ({ ...s, h: d.elevation[i] }));
}

export const newer = (a, b) => {
  const n = (v) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0), x = n(a), y = n(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
export async function latestRelease(repo) {
  const d = await getJson(`https://api.github.com/repos/${repo}/releases/latest`);
  const apk = (d.assets || []).find((a) => a.name.endsWith('.apk'));
  const home = `https://github.com/${repo}/releases/download/`, url = apk && new URL(apk.browser_download_url).href;
  return apk && url.startsWith(home) ? { version: d.tag_name.replace(/^v/, ''), url } : null;
}
