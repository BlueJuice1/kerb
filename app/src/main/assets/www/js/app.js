import * as R from './route.js';
import { History } from './history.js';
import * as store from './store.js';
import * as svc from './services.js';
import * as native from './native.js';
import * as M from './maps.js';
import { icon, logo, dots } from './icons.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (el, on) => { el.hidden = !on; };
const S = store.settings, app = native.info();
$$('[data-i]').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.i)));
$('[data-logo]').innerHTML = logo;

let toastTimer;
function toast(text, label, act, ms = 5000) {
  const t = $('#toast'); t.textContent = ''; t.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (label) { const b = Object.assign(document.createElement('button'), { textContent: label }); b.onclick = () => { show(t, false); act(); }; t.append(b); }
  show(t, true); clearTimeout(toastTimer); toastTimer = setTimeout(() => show(t, false), ms);
}

// ---------- map ----------
const map = L.map('map', { zoomControl: false, attributionControl: false, doubleClickZoom: false, minZoom: 3, maxZoom: 20, zoomSnap: .5, worldCopyJump: true });
// Off because this copy is private. Turn on before sharing the app: Google, Mapbox and OpenStreetMap all ask for it.
const MAP_CREDITS = false;
const CREDITS = { google: 'Google', mapbox: '© Mapbox © OpenStreetMap © Maxar' }, NAMES = { google: 'Google', mapbox: 'Mapbox' };
const NO_ROADS = 'Road and place names are not loading. Check your connection, then tap Hybrid again.';
let layers = [], roads = null, stopped = {};
// The chosen source first, then the other one if it stops working.
const usable = (s) => !stopped[s] && (s === 'google' || (!!S.mapboxKey && !M.spent()));
const source = () => [S.pics, S.pics === 'mapbox' ? 'google' : 'mapbox'].find(usable) || '';
const base = () => (S.base !== 'map' && source() ? S.base : 'map');
function leave(from, why) {
  if (stopped[from]) return; stopped[from] = true; M.flush(); const next = source();
  toast(`${why} ${next ? `Using ${NAMES[next]} instead.` : 'Showing the map instead.'}`, '', null, 8000); setBase();
}
function addLayer(url, o) { const t = L.tileLayer(url, { maxZoom: 20, keepBuffer: 1, crossOrigin: true, ...o }); layers.push(t); return t; }
// Calls back once when several tiles in a row fail. No signal is not the map maker's fault.
function watch(t, failed) {
  let bad = 0; t.on('tileload', () => { bad = 0; });
  t.on('tileerror', () => { if (++bad !== 6 || !layers.includes(t)) return; if (navigator.onLine) failed(); else toast('No internet connection, so the map cannot load.'); });
  return t;
}
// Roads are fainter close up, so the ground still shows through.
const roadFade = () => (map.getZoom() > 16 ? .6 : .85);
map.on('zoomend', () => { if (roads) roads.setOpacity(roadFade()); });
function setBase() {
  layers.forEach((t) => t.remove()); layers = []; roads = null;
  const kind = base(), from = kind === 'map' ? 'map' : source();
  if (from === 'map') watch(addLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19 }), () => toast('The map is not loading. Check your connection.'));
  if (from === 'google') {
    // Some places have no close up pictures, so a wider one sits underneath to fill any gaps.
    watch(addLayer(M.GOOGLE.pictures, { maxNativeZoom: 17 }), () => leave('google', 'Google pictures are not loading.'));
    addLayer(M.GOOGLE.pictures, { minZoom: 18, zIndex: 2 });
    if (kind === 'hybrid') roads = watch(addLayer(M.GOOGLE.roads, { zIndex: 3, opacity: roadFade() }), () => toast(NO_ROADS, '', null, 8000));
  }
  if (from === 'mapbox') {
    // These tiles are 512 px wide, so each one covers the ground of the zoom level below.
    watch(addLayer(M.mapbox(kind === 'hybrid', S.mapboxKey), { tileSize: 512, zoomOffset: -1 }), () => leave('mapbox', 'Mapbox pictures are not loading.'))
      .on('tileloadstart', () => { M.addOne(); if (M.spent()) setTimeout(() => leave('mapbox', "Today's Mapbox limit is used up."), 0); });
  }
  layers.forEach((t) => t.addTo(map));
  show($('#credit'), MAP_CREDITS && from !== 'map'); $('#credit').textContent = CREDITS[from] || '';
  press('#seg-base', kind); paintBars(); draw();
}
document.addEventListener('visibilitychange', () => M.flush());
const press = (sel, v) => $$(sel + ' button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
const dark = matchMedia('(prefers-color-scheme: dark)');
const paintBars = () => { if ($('#intro')) return native.bars(false, false); const page = !$('#page').hidden; native.bars(page ? !dark.matches : base() === 'map', !dark.matches); };
dark.addEventListener('change', paintBars);

const ll = (p) => ({ lat: p[0], lng: p[1] }), at = (e) => { const w = e.wrap ? e.wrap() : e; return [+w.lat.toFixed(6), +w.lng.toFixed(6)]; };
const drawn = L.layerGroup().addTo(map), waiting = L.layerGroup().addTo(map), here = L.layerGroup().addTo(map), scrub = L.layerGroup().addTo(map);
const dot = (cls, p, o = {}, n = '') => L.marker(ll(p), { icon: L.divIcon({ className: 'pt ' + cls, html: `<i>${n}</i>`, iconSize: [44, 44] }), keyboard: false, ...o });

// ---------- route ----------
const start = store.current();
let openId = start.id, selected = -1, startLabel = 'Start here';
const hist = new History(start.route, (what) => { if (what === 'idle') changed(); buttons(); });
const router = svc.makeRouter({
  onFail: () => toast('Could not follow roads there, so that section is a straight line.'),
  onFar: () => toast('No road or path near there, so the last part is a straight line.'),
});
const route = () => hist.state;
function edit(fn, ghost) {
  closeMenu();
  const g = ghost && dot('wait', ghost, { interactive: false }).addTo(waiting);
  return hist.run(fn).then(() => g && g.remove());
}
const addPoint = (p) => { const mode = S.mode; return edit((r) => R.addPoint(r, p, mode, router), p); };

function changed() { store.saveCurrent(route(), openId); draw(); if (!$('#p-elev').hidden) elevation(); }
// Shrinks the big number when the lettering is wider than expected, such as before the font has loaded.
function fitDistance() {
  const box = $('#dist'), big = $('.big'); big.style.fontSize = '';
  for (let n = parseFloat(getComputedStyle(big).fontSize); n > 22 && box.scrollWidth > box.clientWidth; n -= 2) big.style.fontSize = n + 'px';
}
document.fonts.addEventListener('loadingdone', fitDistance); addEventListener('resize', fitDistance);
function draw() {
  drawn.clearLayers();
  const r = route(), core = base() !== 'map' ? '#1FA354' : '#17693B';
  r.legs.forEach((l) => L.polyline(l.coords, { color: '#fff', weight: 12, interactive: false }).addTo(drawn));
  r.legs.forEach((l, i) => {
    L.polyline(l.coords, { color: core, weight: 7, interactive: false, dashArray: l.fallback ? '2 11' : null }).addTo(drawn);
    grab(L.polyline(l.coords, { color: '#000', opacity: 0, weight: 30, className: 'hit', bubblingMouseEvents: false }).addTo(drawn), i);
  });
  r.points.forEach((p, i) => {
    const m = dot((i ? '' : 'start') + (i === selected ? ' sel' : ''), p, { draggable: true, zIndexOffset: i ? 0 : 500, title: i ? 'Point ' + (i + 1) : 'Start' }, i + 1).addTo(drawn);
    m.on('click', () => pointMenu(i)).on('dragstart', closeMenu)
      .on('dragend', () => { const q = at(m.getLatLng()); edit((s) => (s.points[i] ? R.movePoint(s, i, q, router) : s)); });
  });
  const d = R.display(R.outward(r), S.units), big = r.back ? d.both : d.out;
  $('#d-val').textContent = big.value; $('#d-unit').textContent = big.unit;
  const some = r.legs.length > 0;
  $('#ready h2').textContent = r.points.length ? 'Start added' : 'Ready when you are';
  $('#ready p').textContent = r.points.length ? 'Tap the map to add points' : 'Or tap the map';
  show($('#ready'), !some); show($('#dist'), some); show($('#b-back'), some || !r.points.length); show($('#t-fit'), some);
  buttons();
  fitDistance();
}
function buttons() {
  const r = route(), b = $('#b-back'), busy = hist.queue.length > 0;
  const d = R.display(R.outward(r), S.units);
  b.innerHTML = !r.points.length ? icon('pin') + startLabel : `${icon(r.back ? 'tick' : 'undo')}<span>There and back<small>${r.back ? d.out.text + ' each way' : d.both.text}</small></span>`;
  b.setAttribute('aria-pressed', String(r.back)); b.classList.toggle('done', r.back);
  $('#b-undo').disabled = !hist.past.length && !busy; $('#b-redo').disabled = !hist.future.length || busy;
  $('#b-clear').disabled = !r.points.length && !busy; $('#b-save').disabled = !r.legs.length;
  $('#b-hill').disabled = !r.legs.length;
}
map.on('click', (e) => { if (!$('#menu').hidden) return closeMenu(); if (!$('#search').hidden) return closeSearch(); addPoint(at(e.latlng)); });
map.on('movestart', () => closeMenu());
map.on('moveend', () => { const c = map.getCenter().wrap(); store.saveView([+c.lat.toFixed(5), +c.lng.toFixed(5), map.getZoom()]); });

// Dragging a line adds a point. Tapping it opens its options.
function grab(line, i) {
  const el = line.getElement(); if (!el) return;
  L.DomEvent.on(el, 'click', L.DomEvent.stop);
  el.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button) return;
    map.dragging.disable(); const x = e.clientX, y = e.clientY; let mark = null;
    const pos = (v) => map.mouseEventToLatLng(v);
    const move = (v) => { if (v.pointerId !== e.pointerId) return; if (!mark && Math.hypot(v.clientX - x, v.clientY - y) > 9) { closeMenu(); mark = dot('wait', at(pos(v)), { interactive: false }).addTo(waiting); } if (mark) mark.setLatLng(pos(v)); };
    const end = (v) => {
      if (v.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); map.dragging.enable();
      const moved = mark; if (mark) mark.remove();
      if (v.type === 'pointercancel') return;
      const q = at(pos(v));
      if (moved) edit((r) => (r.legs[i] ? R.insertPoint(r, i, q, router) : r), q); else setTimeout(() => legMenu(i, q), 0);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}
function closeMenu() { show($('#menu'), false); if (selected >= 0) { selected = -1; draw(); } }
function openMenu(p, html) {
  const m = $('#menu'); m.innerHTML = html; show(m, true);
  const q = map.latLngToContainerPoint(ll(p)), box = $('#stage').getBoundingClientRect(), h = m.offsetHeight;
  m.style.left = Math.max(12, Math.min(q.x - 60, box.width - 280)) + 'px';
  m.style.top = Math.max(12, q.y + 28 + h < box.height - pad().bottom ? q.y + 28 : q.y - 28 - h) + 'px';
}
const far = (i) => R.display(route().legs.slice(0, i).reduce((t, l) => t + R.lineMetres(l.coords), 0), S.units).out.text;
function pointMenu(i) {
  if (!$('#menu').hidden && selected === i) return closeMenu();
  const r = route(), last = i === r.points.length - 1; selected = i; draw();
  openMenu(r.points[i], `<p>${i ? `Point ${i + 1}, ${far(i)} from start` : 'Start point'}</p>${last ? '' : `<button data-a="to">${icon('plus')}${i ? 'Extend route to here' : 'Finish at the start'}</button>`}<button data-a="del">${icon('trash')}Delete point</button>`);
  const p = r.points[i];
  $('#menu').onclick = (e) => { const a = e.target.closest('button')?.dataset.a; if (a === 'del') edit((s) => (s.points[i] ? R.deletePoint(s, i, router) : s)); if (a === 'to') addPoint(p); };
}
function legMenu(i, p) {
  const l = route().legs[i]; if (!l) return; closeMenu();
  openMenu(p, `<p>Change this section</p><div class="seg">${[['foot', 'Snap'], ['straight', 'Draw']].map(([m, n]) => `<button data-m="${m}" aria-pressed="${(m === 'straight') === (l.mode === 'straight')}">${n}</button>`).join('')}</div><button data-a="to">${icon('plus')}Extend route to here</button>`);
  $('#menu').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m) edit((r) => (r.legs[i] ? R.setLegMode(r, i, b.dataset.m, router) : r)); else addPoint(p); };
}

// ---------- location: used to place a dot, never recorded ----------
let me = null;
function locate(quiet) {
  $('#t-locate').classList.add('on');
  return new Promise((done) => {
    const fail = (e) => { $('#t-locate').classList.remove('on'); if (!quiet) toast(e && e.code === 1 ? 'Kerb needs location permission for this. You can allow it in Android settings.' : 'Could not find your location. Try again outside.'); done(null); };
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition((g) => {
      $('#t-locate').classList.remove('on'); const p = [+g.coords.latitude.toFixed(6), +g.coords.longitude.toFixed(6)]; me = p; here.clearLayers();
      L.circle(ll(p), { radius: g.coords.accuracy, color: '#fff', weight: 1.5, fillColor: '#2F7BFF', fillOpacity: .22, interactive: false }).addTo(here);
      L.marker(ll(p), { icon: L.divIcon({ className: 'me', html: '<i></i>', iconSize: [30, 30] }), interactive: false, keyboard: false }).addTo(here);
      done(p);
    }, fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  });
}
// The map runs behind the panels, so "centre" means the middle of the part you can see.
function pad() {
  const h = $('#stage').clientHeight, top = $('#top').getBoundingClientRect().bottom, low = ['#credit', '#panel'].map((q) => $(q)).find((e) => !e.hidden).getBoundingClientRect().top;
  return { top: Math.max(0, top), bottom: Math.max(0, h - low) };
}
function goTo(p, z) { const d = pad(), q = map.project(ll(p), z).add([0, (d.bottom - d.top) / 2]); map.setView(map.unproject(q, z), z); }
$('#t-locate').onclick = async () => { const p = await locate(); if (p) goTo(p, Math.max(map.getZoom(), 17)); };
$('#b-back').onclick = async () => {
  const r = route();
  if (!r.points.length) { const p = me || await locate(); if (p && !route().points.length) { goTo(p, Math.max(map.getZoom(), 17)); addPoint(p); } return; }
  if (!r.legs.length && !hist.queue.length) return toast('Tap the map to add where you turn round.');
  edit((s) => (s.legs.length ? { ...s, back: !s.back } : s));
};
$('#b-undo').onclick = () => { closeMenu(); hist.undo(); }; $('#b-redo').onclick = () => { closeMenu(); hist.redo(); };
$('#b-clear').onclick = () => { hist.cancelPending(); openId = null; edit((r) => (r.points.length ? R.empty() : r)); toast('Route cleared.', 'Undo', () => hist.undo()); };
const fit = () => { const p = R.path(route()), d = pad(); if (p.length) map.fitBounds(L.latLngBounds(p), { paddingTopLeft: [40, d.top + 24], paddingBottomRight: [76, d.bottom + 20], maxZoom: 18 }); };
$('#t-fit').onclick = fit;
function modeButton() {
  const snap = S.mode !== 'straight', b = $('#b-mode');
  b.innerHTML = icon(snap ? 'snap' : 'line') + (snap ? 'Snap' : 'Draw'); b.setAttribute('aria-pressed', String(snap));
  b.setAttribute('aria-label', snap ? 'Snap to paths is on' : 'Snap to paths is off, drawing straight lines');
}
$('#b-mode').onclick = () => {
  store.saveSettings({ mode: S.mode === 'straight' ? 'foot' : 'straight' }); modeButton();
  toast(S.mode === 'straight' ? 'Draw: straight lines between your points.' : 'Snap: follows streets and paths.', '', null, 2200);
};
const pickUnits = (v) => { store.saveSettings({ units: v }); draw(); if (!$('#p-elev').hidden) chart(); };
// Choosing a map style also gives a source that stopped working another try.
const pickBase = (v) => { stopped = {}; store.saveSettings({ base: v }); setBase(); };
$('#seg-base').onclick = (e) => { if (e.target.dataset.v) pickBase(e.target.dataset.v); };

// ---------- panels ----------
function panel(id) {
  ['#p-main', '#p-elev', '#p-save'].forEach((p) => show($(p), p === id)); closeMenu();
  show($('#tools'), id !== '#p-save'); if (id !== '#p-elev') scrub.clearLayers();
}
$$('[data-close]').forEach((b) => { b.onclick = () => panel('#p-main'); });
new ResizeObserver(() => map.invalidateSize({ pan: false })).observe($('#stage'));

let prof = null, profKey = '';
$('#b-hill').onclick = async () => { panel('#p-elev'); await elevation(); if (!$('#p-elev').hidden) fit(); };
async function elevation() {
  const r = route(); if (!r.legs.length) return panel('#p-main');
  const key = JSON.stringify(R.path(r)); if (prof && key === profKey) return chart();
  profKey = key; prof = null; $('#chart').innerHTML = '<p class="soft">Loading heights</p>'; $('#e-stats').innerHTML = ''; $('#e-note').textContent = '';
  try { const p = await svc.heights(r); if (profKey === key) { prof = p; chart(); } }
  catch { if (profKey === key) { profKey = ''; $('#chart').innerHTML = '<p class="soft">Heights could not be loaded. Check your connection and try again.</p>'; } }
}
function chart() {
  if (!prof) return;
  const hs = prof.map((p) => p.h), lo = Math.min(...hs), hi = Math.max(...hs), pad = Math.max(0, 10 - (hi - lo)) / 2, a = Math.floor(lo - pad), b = Math.ceil(hi + pad);
  const len = prof[prof.length - 1].d, X = (d) => 44 + d / len * 300, Y = (h) => 118 - (h - a) / (b - a) * 106, line = prof.map((p, i) => (i ? 'L' : 'M') + X(p.d).toFixed(1) + ' ' + Y(p.h).toFixed(1)).join('');
  const t = (x, y, s, an = 'start') => `<text x="${x}" y="${y}" text-anchor="${an}" fill="var(--soft)">${s}</text>`;
  $('#chart').innerHTML = `<svg viewBox="0 0 358 142" role="img" aria-label="Elevation from ${Math.round(lo)} to ${Math.round(hi)} metres"><path d="M44 12H344M44 118H344" stroke="var(--line)"/><path d="${line}V118H44z" fill="var(--fill)"/><path d="${line}" fill="none" stroke="var(--path)" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>${t(0, 17, b + ' m')}${t(0, 122, a + ' m')}${t(44, 138, 'Start')}${t(344, 138, R.display(len, S.units).out.text, 'end')}<g id="cur"></g></svg>`;
  const c = R.climb(hs), back = route().back, up = back ? c.up + c.down : c.up, down = back ? c.up + c.down : c.down;
  $('#e-stats').innerHTML = [['Climb', up], ['Descent', down], ['Highest', c.high]].map(([n, v]) => `<div><b>${v}<small> m</small></b>${n}</div>`).join('');
  $('#e-note').textContent = (back ? 'Totals include the way back. ' : '') + 'Heights are a guide on short routes. Data: Open-Meteo, Copernicus.';
  const svg = $('#chart svg');
  svg.onpointerdown = svg.onpointermove = (e) => {
    if (e.type === 'pointermove' && !e.buttons) return;
    const box = svg.getBoundingClientRect(), d = Math.max(0, Math.min(1, ((e.clientX - box.left) / box.width * 358 - 44) / 300)) * len, p = prof.reduce((m, q) => (Math.abs(q.d - d) < Math.abs(m.d - d) ? q : m));
    const x = X(p.d), end = x > 200;
    $('#cur').innerHTML = `<path d="M${x} 12V118" stroke="var(--ink)" stroke-width="2"/><circle cx="${x}" cy="${Y(p.h)}" r="6" fill="var(--ink)"/><text x="${x + (end ? -8 : 8)}" y="26" text-anchor="${end ? 'end' : 'start'}" fill="var(--ink)" font-weight="700">${Math.round(p.h)} m</text>`;
    scrub.clearLayers(); dot('wait', p.p, { interactive: false }).addTo(scrub);
  };
}

// ---------- save ----------
$('#b-save').onclick = () => {
  if (!route().legs.length) return;
  const was = store.routes().find((r) => r.id === openId), d = R.display(R.outward(route()), S.units);
  $('#s-name').value = was ? was.name : (route().back ? d.both.text : d.out.text) + ' run'; show($('#s-new'), !!was); panel('#p-save'); fit();
};
function saveRoute(asNew) {
  const list = store.routes(), name = $('#s-name').value.trim() || 'My run', id = !asNew && list.some((r) => r.id === openId) ? openId : store.newId();
  const item = { id, name, route: route() }, i = list.findIndex((r) => r.id === id);
  if (i >= 0) list[i] = item; else list.unshift(item);
  if (!store.saveRoutes(list)) return toast('Could not save. Your phone may be out of space.');
  openId = id; store.saveCurrent(route(), openId); panel('#p-main'); toast(`Saved "${name}".`);
}
$('#p-save').onsubmit = (e) => { e.preventDefault(); saveRoute(false); }; $('#s-new').onclick = () => saveRoute(true);
// ---------- search ----------
function closeSearch() { show($('#search'), false); show($('#top'), true); $('#q').blur(); }
$('#t-search').onclick = () => { closeMenu(); show($('#top'), false); show($('#search'), true); $('#results').innerHTML = ''; $('#q').value = ''; $('#q').focus(); };
$('#q-close').onclick = closeSearch;
$('#search').onsubmit = async (e) => {
  e.preventDefault(); const text = $('#q').value.trim(), box = $('#results'); if (!text) return; $('#q').blur(); box.innerHTML = '<p class="soft">Searching</p>';
  try {
    const c = map.getCenter(), list = await svc.search(text, [c.lat, c.lng]);
    if (!list.length) { box.innerHTML = '<p class="soft">Nothing found. Try adding a town or postcode.</p>'; return; }
    box.innerHTML = list.map((r, i) => `<button type="button" data-n="${i}">${icon('pin')}<span><b>${esc(r.name)}</b><small>${esc(r.detail)}</small></span></button>`).join('') + '<p class="soft">Search by OpenStreetMap contributors</p>';
    box.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { closeSearch(); goTo(list[b.dataset.n].at, 17); } };
  } catch { box.innerHTML = '<p class="soft">Search is not working right now. Check your connection.</p>'; }
};

// ---------- pages ----------
const page = $('#page');
// A main tab has the logo. A page inside a tab has a back arrow.
function openPage(title, html, tab, onBack) {
  closeMenu(); closeSheet(); if (!$('#search').hidden) closeSearch();
  page.innerHTML = `<div class="title${onBack ? ' sub' : ''}">${onBack ? `<button aria-label="Back">${icon('back')}</button>` : ''}<h2>${title}</h2>${onBack ? '' : `<span class="logo">${logo}</span>`}</div>` + html;
  if (onBack) $('.title button', page).onclick = onBack; page.back = onBack || closePage; page.onclick = null; show(page, true); page.scrollTop = 0; tabs(tab); paintBars();
}
function closePage() { closeSheet(); show(page, false); page.innerHTML = ''; tabs('map'); paintBars(); }
function tabs(on) { $$('#nav button').forEach((b) => (b.dataset.n === on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'))); }
$('#nav').onclick = (e) => { const n = e.target.closest('button')?.dataset.n; if (n === 'map') { closePage(); panel('#p-main'); } if (n === 'routes') routesPage(); if (n === 'settings') settingsPage(); };
function closeSheet() { show($('#sheet'), false); show($('#scrim'), false); }
$('#scrim').onclick = closeSheet;
function thumb(r) {
  const p = R.sample(R.path(r), 40).map((s) => s.p), k = Math.cos(p[0][0] * Math.PI / 180), xs = p.map((q) => q[1] * k), ys = p.map((q) => -q[0]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = 40 / Math.max(w, h, 1e-9);
  const line = p.map((q, i) => (i ? 'L' : 'M') + (30 + (xs[i] - x0 - w / 2) * s).toFixed(1) + ' ' + (30 + (ys[i] - y0 - h / 2) * s).toFixed(1)).join('');
  return `<svg class="thumb" viewBox="0 0 60 60" aria-hidden="true"><path d="${line}" fill="none" stroke="var(--path)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const kind = (r) => (r.back ? 'There and back' : R.metres(r.points[0], r.points[r.points.length - 1]) < 30 ? 'Loop' : 'One way');
function routesPage() {
  const list = store.routes();
  openPage('My routes', list.length ? list.map((r) => { const d = R.display(R.outward(r.route), S.units), n = esc(r.name); return `<div class="item" data-id="${esc(r.id)}"><button class="open" data-a="open">${thumb(r.route)}<span class="nm"><b>${n}</b><small>${kind(r.route)}</small></span><span class="far">${r.route.back ? d.both.text : d.out.text}</span></button><button class="ic" data-a="more" aria-label="Options for ${n}">${dots}</button></div>`; }).join('') + `<button class="cta" data-a="plan">${icon('pin')}Plan a new route</button>`
    : `<div class="none"><svg class="art" viewBox="0 0 160 120" aria-hidden="true"><path d="M24 98L34 40L78 28L96 70L136 58" fill="none" stroke="#8FD3A6" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="98" r="13" fill="#4CC274" stroke="#fff" stroke-width="4"/><circle cx="136" cy="58" r="13" fill="#000" stroke="#fff" stroke-width="4"/></svg><h2>No routes yet</h2><p>Measure one on the map and save it, so it is ready for your next workout.</p><button class="cta" data-a="plan">${icon('pin')}Plan a route</button></div>`, 'routes');
  page.onclick = (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'plan') { closePage(); panel('#p-main'); return keepOld(() => { openId = null; hist.reset(R.empty()); }); }
    const id = b.closest('.item').dataset.id; if (b.dataset.a === 'open') openRoute(id); else routeSheet(id);
  };
}
// Swaps the route on the map, and offers the old one back if it was not saved.
function keepOld(swap) {
  const before = route(), oldId = openId, unsaved = before.legs.length && !store.routes().some((x) => JSON.stringify(x.route) === JSON.stringify(before));
  swap(); if (unsaved) toast('Your last route was not saved.', 'Bring back', () => { openId = oldId; hist.reset(before); fit(); }, 8000);
}
function openRoute(id) {
  const r = store.routes().find((x) => x.id === id); if (!r) return;
  closePage(); panel('#p-main'); keepOld(() => { openId = id; hist.reset(r.route); fit(); });
}
function routeSheet(id) {
  const all = store.routes(), i = all.findIndex((r) => r.id === id), r = all[i], f = $('#sheet'); if (!r) return;
  f.innerHTML = `<h2>${esc(r.name)}</h2><label class="soft">Rename<input maxlength="80" autocomplete="off" value="${esc(r.name)}"></label><button class="cta">${icon('tick')}Save name</button><div class="pair"><button type="button" class="opt" data-a="open">${icon('map')}Open</button><button type="button" class="opt" data-a="del">${icon('trash')}Delete</button></div>`;
  show($('#scrim'), true); show(f, true);
  f.onsubmit = (e) => { e.preventDefault(); r.name = $('input', f).value.trim() || r.name; store.saveRoutes(all); routesPage(); };
  f.onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'open') openRoute(id);
    if (a === 'del') { all.splice(i, 1); store.saveRoutes(all); routesPage(); toast(`Deleted "${r.name}".`, 'Undo', () => { const now = store.routes(); now.splice(i, 0, r); store.saveRoutes(now); if ($('#nav [data-n=routes]').hasAttribute('aria-current')) routesPage(); }); }
  };
}

let update = null;
async function checkUpdate(loud) {
  if (!app.repo) { if (loud) toast('Updates start working once Kerb is on GitHub.'); return; }
  const seen = store.cache.get('update');
  if (!loud && seen && Date.now() - seen.when < 6 * 3600e3) update = seen.rel;
  else try { update = await svc.latestRelease(app.repo); store.cache.set('update', { when: Date.now(), rel: update }); } catch { if (loud) toast('Could not check for updates. Try again later.'); return; }
  if (update && !svc.newer(update.version, app.version)) update = null;
  $('#nav [data-n=settings]').classList.toggle('dot', !!update);
  if (loud) { if (update) settingsPage(); else toast('You have the latest version.'); } else if (update) toast(`Kerb ${update.version} is ready.`, 'Install', () => native.open(update.url), 8000);
}
function settingsPage() {
  const seg = (id, on, o) => `<div class="seg" id="${id}">${o.map(([v, n]) => `<button data-v="${v}" aria-pressed="${v === on}">${n}</button>`).join('')}</div>`;
  const row = (a, b, c) => `<div class="row"><div><b>${a}</b><small>${b}</small></div>${c}</div>`, btn = (id, t) => `<button class="plain" id="${id}">${t}</button>`;
  openPage('Settings', (update ? `<div class="up"><div><b>Kerb ${esc(update.version)} is ready</b><small>Your saved routes stay put</small></div><button id="x-up">Install</button></div>` : '')
    + `<div class="rows">${row('Distance', 'Used everywhere', seg('x-units', S.units, [['km', 'km'], ['mi', 'miles']]))}${row('Start with', 'Map on opening', seg('x-base', S.base, [['satellite', 'Satellite'], ['hybrid', 'Hybrid'], ['map', 'Map']]))}${row('Mapping from', 'The other is the backup', seg('x-pics', S.pics, [['google', 'Google'], ['mapbox', 'Mapbox']]))}${row('Mapbox key', S.mapboxKey ? `${M.used().toLocaleString()} of ${M.DAY_LIMIT.toLocaleString()} pictures used today` : 'Free, needed for Mapbox', btn('x-key', S.mapboxKey ? 'Change' : 'Add'))}${row('Updates', 'Version ' + esc(app.version), btn('x-check', 'Check'))}</div>`, 'settings');
  page.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const g = b.parentElement.id;
    if (g === 'x-units') { pickUnits(b.dataset.v); press('#x-units', b.dataset.v); }
    if (g === 'x-base') { pickBase(b.dataset.v); press('#x-base', b.dataset.v); }
    if (g === 'x-pics') { if (b.dataset.v === 'mapbox' && !S.mapboxKey) return keyPage(); stopped = {}; store.saveSettings({ pics: b.dataset.v }); setBase(); press('#x-pics', b.dataset.v); }
    if (b.id === 'x-up') native.open(update.url); if (b.id === 'x-key') keyPage(); if (b.id === 'x-check') checkUpdate(true);
  };
}

// Returns what is wrong with a Mapbox key, or nothing if it works. Tries a picture of a London park.
async function checkMapbox(key) {
  if (key.startsWith('sk.')) return 'That is a secret key. Use the public one, which starts with pk.';
  const get = (hybrid) => fetch(M.mapbox(hybrid, key).replace('{z}', 14).replace('{x}', 8184).replace('{y}', 5448), { referrerPolicy: 'no-referrer' }).then((q) => q.ok);
  const [plain, hybrid] = await Promise.all([get(false), get(true)]);
  return plain && hybrid ? '' : 'Mapbox did not accept that key. Use your default public token, with no web address limits.';
}
function keyPage() {
  const steps = ['Make a free account at mapbox.com', 'Open Tokens and copy your default public token. It starts with pk.', 'Paste it below'];
  openPage('Mapbox key', `<p class="soft">Mapbox is the backup if Google's pictures stop. The first 200,000 pictures a month are free, and Kerb stops at ${M.DAY_LIMIT.toLocaleString()} a day.</p>
    <div class="steps">${steps.map((t, i) => `<div><i>${i + 1}</i><span>${t}</span></div>`).join('')}<button class="plain" id="k-open">Open Mapbox</button></div>
    <form class="fields"><label class="soft">Your key<input id="k-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(S.mapboxKey)}"></label><button class="cta">${icon('tick')}Check and save</button>${S.mapboxKey ? '<button type="button" class="plain" id="k-del">Remove key</button>' : ''}</form><p class="soft small">The key stays on this phone. It is never put on GitHub.</p>`, 'settings', settingsPage);
  page.onclick = (e) => { if (e.target.id === 'k-open') native.open('https://account.mapbox.com/access-tokens/'); if (e.target.id === 'k-del') { store.saveSettings({ mapboxKey: '', pics: 'google' }); setBase(); settingsPage(); } };
  $('form', page).onsubmit = async (e) => {
    e.preventDefault(); const key = $('#k-in').value.trim(), b = $('.cta', page); if (!key) return; b.disabled = true;
    try {
      const wrong = await checkMapbox(key);
      if (wrong) toast(wrong, '', null, 8000);
      else { stopped = {}; store.saveSettings({ mapboxKey: key }); setBase(); settingsPage(); toast('Mapbox works and is ready as your backup.'); }
    } catch { toast('Could not reach Mapbox. Check your connection and try again.'); }
    b.disabled = false;
  };
}

// The Android back button closes whatever is open. Returns false when there is nothing left to close.
window.kerbBack = () => {
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (!page.hidden) { page.back(); return true; } if (!$('#menu').hidden) { closeMenu(); return true; }
  if (!$('#search').hidden) { closeSearch(); return true; } if ($('#p-main').hidden) { panel('#p-main'); return true; } return false;
};

// ---------- opening ----------
// Streets run in and form the logo, then the map opens out. Tap to skip.
const opened = new Promise((done) => {
  const box = $('#app'), intro = $('#intro'); let left = false;
  const finish = () => { box.className = ''; intro.remove(); document.body.style.background = 'var(--bg)'; paintBars(); done(); };
  const go = () => {
    if (left) return; left = true; const d = pad(), h = $('#stage').clientHeight;
    box.style.setProperty('--oy', (d.top + (h - d.bottom - d.top) / 2) + 'px'); box.className = 'opening'; setTimeout(finish, 600);
  };
  if (app.again || matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(finish, 0);
  else { intro.onpointerdown = go; setTimeout(go, 1600); }
});

// ---------- start ----------
modeButton(); tabs('map');
const v = store.lastView(); map.setView(v ? [v[0], v[1]] : [54.2, -2.8], v ? v[2] : 6);
setBase();
const findMe = () => locate(true).then((p) => { if (p && !route().points.length && !moved) goTo(p, 17); });
let moved = false; map.once('dragstart', () => { moved = true; });
if (route().points.length && !v) fit();
// On the very first opening, the location question waits for the intro to finish.
if (v) findMe(); else opened.then(findMe);
opened.then(() => {
  setTimeout(() => checkUpdate(false), 4000);
});
