// Counts WebGPU calls during the benchmark tour: pipelines created on the spot, bind groups, buffers, uploads, and who asks for them.
// Usage: node tools/gputrace.mjs [--url=http://localhost:5417/] [--q=high] [--from --to --speed] [--station=topology] [--warm]
import { chromium } from '@playwright/test';
import { ROUTE_LENGTH, STATIONS, poseAt } from '../src/debug/route.ts';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const b = a.replace(/^--/, ''), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.addInitScript(() => {
  const T = (window.__t = { on: false, frames: 0, rows: new Map(), pipes: [], bytes: 0, where: '' });
  const obj = () => { const r = window.paradox?.app?.renderer, o = r?.__cur; if (!o) return '-'; let e = o, n = ''; while (e) { if (e.name?.startsWith('exp:')) { n = e.name; break; } if (['museum'].includes(e.parent?.name)) { n = e.name || e.type; break; } e = e.parent; } return `${n}/${o.name || o.type}/${r.__mat ?? ''}`; };
  const pass = () => { const s = new Error().stack; return /portals\.ts/.test(s) ? 'portal' : /atriumFloor/.test(s) ? 'floor' : /updateShadow|renderShadow/.test(s) ? 'shadow' : /probes\.ts/.test(s) ? 'probe' : /compileAsync|_compile/.test(s) ? 'compile' : /scheduler\.ts/.test(s) ? 'sim' : /keySpots|consoles/.test(s) ? 'ui' : 'main'; };
  window.__cur = obj;
  const add = (k, n, ms, full) => { const q = `${k} ${pass()} ${full ? obj() : obj().split('/')[0]}`, r = T.rows.get(q) ?? { n: 0, b: 0, ms: 0 }; r.n++; r.b += n; r.ms += ms; T.rows.set(q, r); };
  const D = GPUDevice.prototype, Q = GPUQueue.prototype;
  for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createBindGroup', 'createBuffer', 'createTexture', 'createShaderModule']) { const f = D[k]; D[k] = function (...a) { const t = performance.now(), r = f.apply(this, a); if (T.on) { if (/Pipeline/.test(k)) T.pipes.push([T.where, k, pass(), obj(), a[0].label ?? '']); add(k, a[0].size ?? 0, performance.now() - t, true); } return r; }; }
  for (const k of ['writeBuffer', 'writeTexture', 'copyExternalImageToTexture']) { const f = Q[k]; Q[k] = function (...a) { const t = performance.now(), r = f.apply(this, a); if (T.on) add(k, k === 'writeBuffer' ? (a[4] ?? (a[2].byteLength ?? 0)) * (a[4] && a[2].BYTES_PER_ELEMENT ? a[2].BYTES_PER_ELEMENT : 1) : 0, performance.now() - t, true); return r; }; }
});
await p.goto(`${opt.url ?? 'http://localhost:5417/'}?fresh&auto&lang=ru&t=15&q=${opt.q ?? 'high'}`);
await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 300000, polling: 250 });
await p.evaluate(() => { const r = window.paradox.app.renderer, f = r._renderObjectDirect; const g = function (o, m, ...a) { const q = r.__cur, w = r.__mat; r.__cur = o; r.__mat = m.name || m.type; try { return f.call(this, o, m, ...a); } finally { r.__cur = q; r.__mat = w; } }; if (r._handleObjectFunction === f) r._handleObjectFunction = g; r._renderObjectDirect = g; });
const run = (t, s, on) => p.evaluate(([table, seconds, on]) => new Promise((done) => { const P = window.paradox; let start = 0, n = 0; window.__t.on = on; const f = (t) => { start ||= t; n++; const e = (t - start) / 1000; if (e >= seconds) { window.__t.on = false; return done(n); } window.__t.where = e.toFixed(1); P.cam(...table[Math.min(table.length - 1, Math.floor(e * 50))]); requestAnimationFrame(f); }; requestAnimationFrame(f); }), [t, s, on]);
const v = +(opt.speed ?? 5), from = +(opt.from ?? 0), to = Math.min(ROUTE_LENGTH, +(opt.to ?? 1e9)), st = STATIONS.find((x) => x.id === opt.station);
const table = st ? [[...st.eye, ...st.to]] : Array.from({ length: Math.ceil(((to - from) / v) * 50) }, (_, i) => { const a = poseAt(from + (i / 50) * v); return [...a.eye, ...a.to]; }), sec = st ? 4 : (to - from) / v;
if (st) await run(table, 3, false); else if (opt.warm) await run(table, sec, false);
const n = await run(table, sec, true);
const { rows, pipes } = await p.evaluate(() => ({ rows: [...window.__t.rows], pipes: window.__t.pipes }));
await b.close();
console.log(`${n} frames, ${pipes.length} pipelines`);
const by = new Map(); for (const [w, k, ps, o] of pipes) { const q = `${k} ${ps} ${o}`; by.set(q, [...(by.get(q) ?? []), (from + w * v).toFixed(0)]); }
for (const [k, w] of [...by].sort((a, z) => z[1].length - a[1].length).slice(0, +(opt.n ?? 60))) console.log(String(w.length).padStart(4), k, `@${[...new Set(w)].slice(0, 4).join(',')}m`);
for (const key of ['createBindGroup', 'writeBuffer', 'createBuffer', 'createTexture', 'writeTexture', 'copyExternalImageToTexture']) { const R = rows.filter(([k]) => k.startsWith(key + ' ')), sum = R.reduce((a, [, r]) => [a[0] + r.n, a[1] + r.b, a[2] + r.ms], [0, 0, 0]); console.log(`\n== ${key}: ${(sum[0] / n).toFixed(1)} calls, ${(sum[1] / n / 1024).toFixed(0)} KB, ${(sum[2] / n).toFixed(2)} ms per frame`); for (const [k, r] of R.sort((a, z) => z[1].ms - a[1].ms).slice(0, +(opt.m ?? 22))) console.log(`  ${(r.ms / n).toFixed(2)} ms  ${(r.n / n).toFixed(1)} calls  ${(r.b / n / 1024).toFixed(0)} KB  ${k.slice(key.length + 1)}`); }
