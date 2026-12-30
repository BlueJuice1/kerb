// Runs in Node (GitHub) and in a browser page (see tests/index.html).
const base = '../app/src/main/assets/www/js/';
const R = await import(base + 'route.js'), { History } = await import(base + 'history.js'), S = await import(base + 'services.js');
const results = []; const test = async (n, f) => { try { await f(); results.push('ok   ' + n); } catch (e) { results.push('FAIL ' + n + ': ' + e.message); } };
const eq = (a, b, m = '') => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${m} got ${x}, wanted ${y}`); };
const near = (a, b, t, m = '') => { if (Math.abs(a - b) > t) throw new Error(`${m} got ${a}, wanted ${b}`); };
const straight = async () => { throw new Error('router should not be used'); };
const A = [51.5, -0.1], B = [51.501, -0.1], C = [51.501, -0.098];
const road = async (a, b) => ({ coords: [[a[0] + 1e-5, a[1]], [a[0], b[1]], [b[0], b[1] + 1e-5]], snapped: true });
const build = async (mode, r = road) => { let s = R.empty(); for (const p of [A, B, C]) s = await R.addPoint(s, p, mode, r); return s; };

await test('one degree of latitude is 111.195 km', () => near(R.metres([0, 0], [1, 0]), 111195, 1));
await test('there and back is exactly double for every whole metre to 12 km', () => {
  for (let m = 0; m <= 12000; m++) for (const u of ['km', 'mi']) {
    const d = R.display(m + .37, u), metres = (x) => Math.round(+x.value * (x.unit === 'm' ? 100 : 100000));
    if (u === 'mi' || d.out.unit === d.both.unit) { if (Math.round(d.out.value * 100) * 2 !== Math.round(d.both.value * 100)) throw new Error(m + u); }
    else if (metres(d.out) * 2 !== metres(d.both)) throw new Error(m + u + d.out.text + d.both.text);
  }
});
await test('CrossFit distances read plainly', () => eq([100, 200, 300, 400].map((m) => R.display(m, 'km').both.text), ['200 m', '400 m', '600 m', '800 m']));
await test('straight legs never call the router', async () => { const r = await build('straight', straight); eq(r.points, [A, B, C]); near(R.outward(r), R.metres(A, B) + R.metres(B, C), 1e-9); });
await test('a broken map server answer becomes a straight line', async () => {
  for (const c of [[['<b>', 51]], [[NaN, 51], [0, 51]], [[-0.1, 9e9], [-0.1, 51.5]], [[null, null], [null, null]]]) {
    const rt = S.makeRouter({ get: async () => ({ code: 'Ok', routes: [{ geometry: { coordinates: c } }] }), slot: (j) => j() });
    const r = await R.addPoint(await R.addPoint(R.empty(), A, 'foot', rt), B, 'foot', rt); if (!R.validRoute(r)) throw new Error(JSON.stringify(c)); eq(r.legs[0].fallback, true);
  }
});
await test('legs always join up after every kind of edit', async () => {
  const joined = (r) => { if (!R.validRoute(r)) throw new Error('invalid'); r.legs.forEach((l, i) => { eq(l.coords[0], r.points[i], 'start ' + i); eq(l.coords[l.coords.length - 1], r.points[i + 1], 'end ' + i); }); };
  let r = await build('foot'); joined(r);
  r = await R.movePoint(r, 1, [51.502, -0.101], road); joined(r);
  r = await R.movePoint(r, 0, [51.499, -0.101], road); joined(r);
  r = await R.insertPoint(r, 1, [51.5015, -0.099], road); joined(r); eq(r.points.length, 4);
  r = await R.setLegMode(r, 1, 'straight', road); joined(r); eq(r.legs.map((l) => l.mode), ['foot', 'straight', 'foot']);
  for (const i of [1, 2, 0]) { r = await R.deletePoint(r, i, road); joined(r); }
  r = await R.deletePoint(r, 0, road); eq(r, R.empty());
});
await test('failed routing draws a straight line and says so', async () => { let said = 0; const rt = S.makeRouter({ get: async () => { throw new Error('offline'); }, slot: (j) => j(), onFail: () => said++ }); const r = await R.addPoint(await R.addPoint(R.empty(), A, 'foot', rt), B, 'foot', rt); eq(r.legs[0], { mode: 'foot', coords: [A, B], fallback: true }); eq(said, 1); });
await test('a tap far from any road is still reached', async () => { let said = 0; const rt = S.makeRouter({ get: async () => ({ code: 'Ok', routes: [{ geometry: { coordinates: [[-0.1, 51.5], [-0.1, 51.501]] } }] }), slot: (j) => j(), onFar: () => said++ }); const far = [51.51, -0.1]; const r = await R.addPoint({ points: [A], legs: [], back: false }, far, 'foot', rt); eq(r.points[1], far); eq(said, 1); });
await test('quick taps stay in order', async () => { const h = new History(R.empty(), () => {}); let n = 0; const slow = async (a, b) => { await new Promise((r) => setTimeout(r, [30, 1, 12, 0][n++])); return { coords: [a, b], snapped: true }; }; const pts = [A, B, C, [51.5, -0.097], [51.499, -0.097]]; await Promise.all(pts.map((p) => h.run((r) => R.addPoint(r, p, 'foot', slow)))); eq(h.state.points, pts); });
await test('undo, redo and dropping a pending tap', async () => {
  const h = new History(R.empty(), () => {}); for (const p of [A, B, C]) await h.run((r) => R.addPoint(r, p, 'straight'));
  h.undo(); eq(h.state.points, [A, B]); h.redo(); eq(h.state.points, [A, B, C]); h.undo();
  let go; const held = async (a, b) => { await new Promise((r) => { go = r; }); return { coords: [a, b], snapped: true }; };
  const w = h.run((r) => R.addPoint(r, C, 'foot', held)); await Promise.resolve(); h.undo(); go(); await w; await new Promise((r) => setTimeout(r, 5)); eq(h.state.points, [A, B]);
  await h.run((r) => R.addPoint(r, A, 'straight')); eq(h.state.points, [A, B, A]); eq(h.future.length, 0);
});
await test('requests are spaced out and keep their order', async () => { const slot = S.spaced(40), at = [], t = Date.now(); await Promise.all([1, 2, 3].map((n) => slot(async () => at.push([n, Date.now() - t])))); eq(at.map((x) => x[0]), [1, 2, 3]); if (at[1][1] - at[0][1] < 38 || at[2][1] - at[1][1] < 38) throw new Error('too fast ' + JSON.stringify(at)); });
await test('sampling keeps both ends', () => { const s = R.sample([A, B, C], 60); eq(s.length, 60); near(R.metres(s[0].p, A), 0, .01); near(R.metres(s[59].p, C), 0, .01); });
await test('climb', () => eq(R.climb([41, 42, 44, 43, 45, 47]), { up: 6, down: 0, high: 47 }));
await test('version comparison', () => eq([['1.1.0', '1.0.9'], ['v1.10.0', '1.9.0'], ['1.0.0', '1.0.0'], ['1.0.0', '1.0.1']].map((x) => S.newer(...x)), [true, true, false, false]));
await test('bad saved data is refused', () => eq([null, {}, { points: [A], legs: [{}] }, { points: [[999, 0]], legs: [] }, { points: [], legs: [] }].map(R.validRoute), [false, false, false, false, true]));

const text = results.join('\n'), failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(text + `\n${results.length} tests, ${failed} failed`);
if (typeof document !== 'undefined') { document.title = failed ? 'FAILED' : 'PASSED'; document.body.innerText = text; document.body.dataset.done = '1'; }
else if (failed) process.exitCode = 1;
