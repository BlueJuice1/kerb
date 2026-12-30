// Everything Kerb remembers stays in this app's storage on the phone.
import { validRoute, validPoint, empty } from './route.js';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem('kerb.' + k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem('kerb.' + k, JSON.stringify(v)); return true; } catch { return false; } };

export const DEFAULTS = { base: 'satellite', pics: 'google', units: 'km', mode: 'foot', mapboxKey: '' };
export const settings = { ...DEFAULTS, ...read('settings', {}) };
if (settings.mode !== 'straight') settings.mode = 'foot';
export const saveSettings = (o) => { Object.assign(settings, o); return write('settings', settings); };
// Kerb used to use Google and Esri keys. They do nothing now, so they are not left lying around.
if ('googleKey' in settings || 'esriKey' in settings) { delete settings.googleKey; delete settings.esriKey; saveSettings({}); ['gsession', 'gcount'].forEach((k) => localStorage.removeItem('kerb.' + k)); }
export const lastView = () => { const v = read('view', null); return Array.isArray(v) && validPoint(v.slice(0, 2)) && Number.isFinite(v[2]) ? v : null; };
export const saveView = (v) => write('view', v);
export const current = () => { const c = read('current', null); return c && validRoute(c.route) ? c : { route: empty(), id: null }; };
export const saveCurrent = (route, id) => write('current', { route, id });
export const cache = { get: (k) => read(k, null), set: write };

const okSaved = (r) => r && typeof r.id === 'string' && typeof r.name === 'string' && validRoute(r.route) && r.route.legs.length > 0;
export const routes = () => { const l = read('routes', []); return Array.isArray(l) ? l.filter(okSaved) : []; };
export const saveRoutes = (list) => write('routes', list);
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
