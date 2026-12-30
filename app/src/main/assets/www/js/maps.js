// Where the satellite pictures come from. The plain map always comes from OpenStreetMap.
import { cache } from './store.js';

// Google's open tile server. It is not an official service, so it may change or stop, and Mapbox is the backup.
const VT = 'https://mt1.google.com/vt/';
const PLACE = '&hl=en-GB&gl=GB&x={x}&y={y}&z={z}&scale=2';
// Google's own hybrid draws roads in faint grey and drops them close up. This asks for only
// white roads and names on a clear background, to lay over the picture.
// s.t is the kind of thing (3 road, 1 area, 40 park, 6 water), s.e the part of it, and p.* how it looks.
const names = (t) => `s.t:${t}|s.e:l.t|p.v:on,s.t:${t}|s.e:l.t.f|p.c:#ffffffff,s.t:${t}|s.e:l.t.s|p.c:#ff000000`;
const ROADS = ['p.v:off', 's.t:3|s.e:g.f|p.v:on|p.c:#ffffffff', ...[3, 1, 40, 6].map(names)].join(',');
export const GOOGLE = { pictures: `${VT}lyrs=s${PLACE}`, roads: `${VT}lyrs=m${PLACE}&apistyle=${encodeURIComponent(ROADS)}` };

// Mapbox needs a free key. Its hybrid already has the roads and names drawn in.
export const mapbox = (hybrid, key) => `https://api.mapbox.com/styles/v1/mapbox/${hybrid ? 'satellite-streets-v12' : 'satellite-v9'}/tiles/512/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(key)}`;

// Mapbox charges after 200,000 pictures a month, so Kerb counts them and stops at DAY_LIMIT.
// 6,000 a day is 186,000 in the longest month.
export const DAY_LIMIT = 6000;
const today = () => new Date().toLocaleDateString('en-CA');
let count = cache.get('mcount'), unsaved = 0;
const fresh = () => { if (!count || count.day !== today() || !(Number.isInteger(count.n) && count.n >= 0)) count = { day: today(), n: 0 }; return count; };
export const used = () => fresh().n;
export const spent = () => used() >= DAY_LIMIT;
export function flush() { if (unsaved) { unsaved = 0; cache.set('mcount', count); } }
export function addOne() { fresh().n++; if (++unsaved >= 10) flush(); }
