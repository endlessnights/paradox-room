// Drives any build of the museum along the benchmark tour and prints frame statistics.
// Usage: node tools/bench.mjs [--url=http://localhost:5418/] [--q=high] [--gl] [--size=1920x1080] [--speed=5] [--laps=cold,warm] [--stations] [--dpr=1] [--out=file.json] [--label=x]
// Works through window.paradox, so that older builds can be measured with the same camera path.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { ROUTE_LENGTH, STATIONS, frameStats, poseAt } from '../src/debug/route.ts';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const b = a.replace(/^--/, ''), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const [w, h] = (opt.size ?? '1920x1080').split('x').map(Number), url = opt.url ?? 'http://localhost:5418/', speed = +(opt.speed ?? 5), laps = (opt.laps ?? 'cold,warm').split(',').filter((x) => x !== 'none');
const b = await chromium.launch({ channel: 'chrome', headless: !opt.headed, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(opt.dpr ?? 1) });
p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
let errors = 0; p.on('console', (m) => { if (m.type() === 'error' && errors++ < 5) console.log('[error]', m.text().slice(0, 300)); });
const t0 = Date.now();
await p.goto(`${url}?fresh&auto&lang=ru&t=15&q=${opt.q ?? 'high'}${opt.gl ? '&backend=webgl2' : ''}${opt.query ? '&' + opt.query : ''}`);
await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 300000, polling: 250 });
const load = Date.now() - t0;
const gpu = await p.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); const i = a?.info; return i ? `${i.vendor} ${i.architecture} ${i.description}` : 'none'; });
await p.evaluate(() => {
  const P = window.paradox, A = P.app;
  window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); } catch {}
  // runs `seconds` of frames; pose(i) comes from a precomputed table of 50 poses a second
  window.__run = (table, seconds) => new Promise((done) => {
    const out = { ms: [], cpu: [], calls: [], tris: [], sims: [], heap: [], at: [], pass: {}, fp: { draws: 0, fast: 0, built: 0, deferred: 0, waiting: 0 }, n: 0 }; let start = 0, last = 0;
    const f = (t) => {
      if (!start) { start = last = t; } else { out.ms.push(t - last); last = t; out.cpu.push(A.frameStats.cpu); out.calls.push(A.frameStats.calls); out.tris.push(A.frameStats.tris); out.sims.push(A.scheduler.lastMs); out.heap.push(performance.memory?.usedJSHeapSize ?? 0); out.at.push((t - start) / 1000); if (A.fast) { out.n++; for (const k in out.fp) out.fp[k] += A.fast.stats[k]; for (const p of A.fast.passes.values()) if (p.runs) { const z = (out.pass[p.name] ??= [0, 0, 0, 0]); z[0] += p.ms; z[1] += p.runs; z[2] += p.draws; z[3] += p.fast; } } }
      const e = (t - start) / 1000; if (e >= seconds) return done(out);
      const q = table[Math.min(table.length - 1, Math.floor(e * 50))]; P.cam(...q);
      requestAnimationFrame(f);
    }; requestAnimationFrame(f);
  });
});
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), q = (a, k) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))];
const report = { label: opt.label ?? '', url, quality: opt.q ?? 'high', backend: opt.gl ? 'webgl2' : 'webgpu', size: `${w}x${h}`, gpu, load, parts: {} };
const add = (name, r) => {
  const s = { ...frameStats(r.ms), cpu: +avg(r.cpu).toFixed(2), cpu99: +q(r.cpu, 0.99).toFixed(1), calls: Math.round(avg(r.calls)), maxCalls: Math.max(...r.calls), tris: +(avg(r.tris) / 1e6).toFixed(2), sims: +avg(r.sims).toFixed(2), alloc: +(r.heap.reduce((a, v, i) => a + (i && v > r.heap[i - 1] ? v - r.heap[i - 1] : 0), 0) / 1048576 / Math.max(0.1, r.at.at(-1))).toFixed(1) };
  if (r.n) { s.passes = Object.fromEntries(Object.entries(r.pass).map(([k, z]) => [k, z.map((v) => +(v / r.n).toFixed(2))])); s.draws = Object.fromEntries(Object.entries(r.fp).map(([k, v]) => [k, +(v / r.n).toFixed(1)])); }
  report.parts[name] = s;
  console.log(`${name.padEnd(18)} fps ${s.fps.toFixed(1).padStart(6)}  med ${s.median.toFixed(1).padStart(5)}  p95 ${s.p95.toFixed(1).padStart(5)}  p99 ${s.p99.toFixed(1).padStart(6)}  1% ${s.low1.toFixed(1).padStart(5)}  max ${s.max.toFixed(0).padStart(4)}  >33/50/100 ${s.over33}/${s.over50}/${s.over100}  cpu ${s.cpu.toFixed(1)}/${s.cpu99}  calls ${s.calls}/${s.maxCalls}  tris ${s.tris}M  sims ${s.sims}  alloc ${s.alloc}MB/s`);
  if (opt.passes && s.passes) console.log('   ' + Object.entries(s.passes).sort((a, b) => b[1][0] - a[1][0]).map(([k, z]) => `${k} ${z[0].toFixed(1)}ms x${z[1]} ${z[2].toFixed(0)}/${z[3].toFixed(0)}`).join(' | ') + ` || draws ${s.draws.draws} fast ${s.draws.fast} built ${s.draws.built} deferred ${s.draws.deferred} waiting ${s.draws.waiting}`);
};
console.log(`${report.label} ${report.quality} ${report.backend} ${report.size} ${gpu} loaded in ${(load / 1000).toFixed(1)} s`);
const table = (v) => Array.from({ length: Math.ceil((ROUTE_LENGTH / v) * 50) }, (_, i) => { const a = poseAt((i / 50) * v); return [...a.eye, ...a.to]; });
for (const lap of laps) {
  const v = lap === 'slow' ? 1.6 : lap === 'fast' ? 9 : speed, sec = opt.seconds ? +opt.seconds : ROUTE_LENGTH / v, r = await p.evaluate(([t, s]) => window.__run(t, s), [table(v), sec]); add(`lap ${lap}`, r);
  if (opt.spikes) { const z = r.ms.map((m, i) => ({ m, s: r.at[i] * v, cpu: r.cpu[i] })).filter((x) => x.m > +(opt.spikes === true ? 40 : opt.spikes)); console.log('   spikes', z.slice(0, 60).map((x) => `${x.m.toFixed(0)}ms@${poseAt(x.s).zone}:${x.s.toFixed(0)}m(cpu ${x.cpu.toFixed(0)})`).join(' ')); }
}
if (opt.stations) {
  for (const s of STATIONS) { const t = [[...s.eye, ...s.to]]; await p.evaluate((x) => window.__run(x, 1.5), t); add(`at ${s.id}`, await p.evaluate((x) => window.__run(x, 3), t)); }
  const c = STATIONS[0], spin = Array.from({ length: 300 }, (_, i) => { const a = (i / 300) * Math.PI * 2; return [...c.eye, c.eye[0] + Math.sin(a) * 5, c.eye[1], c.eye[2] + Math.cos(a) * 5]; });
  add('rotation', await p.evaluate((x) => window.__run(x, 6), spin));
}
report.longTasks = await p.evaluate(() => window.__long.length);
if (opt.out) writeFileSync(opt.out, JSON.stringify(report, null, 1));
await b.close();
