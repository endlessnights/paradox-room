// CPU profile of the benchmark tour: where an average frame goes, and what the slow frames have in common.
// Usage: node tools/profile.mjs [--url=http://localhost:5417/] [--q=high] [--gl] [--from=0] [--to=999] (metres) [--speed=5] [--warm] [--slow=40] [--station=gallery] [--sec=5]
import { chromium } from '@playwright/test';
import { ROUTE_LENGTH, STATIONS, frameStats, poseAt } from '../src/debug/route.ts';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const b = a.replace(/^--/, ''), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(`${opt.url ?? 'http://localhost:5417/'}?fresh&auto&lang=ru&t=15&q=${opt.q ?? 'high'}${opt.gl ? '&backend=webgl2' : ''}`);
await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 300000, polling: 250 });
const run = (t, s) => p.evaluate(([table, seconds]) => new Promise((done) => {
  const P = window.paradox, out = { ms: [], end: [] }; let start = 0, last = 0;
  const f = (t) => { const n = performance.now(); if (!start) start = last = t; else { out.ms.push(t - last); out.end.push(n); last = t; } const e = (t - start) / 1000; if (e >= seconds) return done(out); P.cam(...table[Math.min(table.length - 1, Math.floor(e * 50))]); requestAnimationFrame(f); }; requestAnimationFrame(f);
}), [t, s]);
const v = +(opt.speed ?? 5), from = +(opt.from ?? 0), to = Math.min(ROUTE_LENGTH, +(opt.to ?? 1e9)), st = STATIONS.find((x) => x.id === opt.station);
const table = st ? [[...st.eye, ...st.to]] : Array.from({ length: Math.ceil(((to - from) / v) * 50) }, (_, i) => { const a = poseAt(from + (i / 50) * v); return [...a.eye, ...a.to]; }), sec = st ? +(opt.sec ?? 5) : (to - from) / v;
if (st) await run(table, 2); else if (opt.warm) await run(table, sec);
const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 250 });
await c.send('Profiler.start'); const t0 = await p.evaluate(() => performance.now()); const r = await run(table, sec); const { profile } = await c.send('Profiler.stop');
await b.close();
const N = new Map(profile.nodes.map((n) => [n.id, n])); for (const n of profile.nodes) for (const k of n.children ?? []) N.get(k).parent = n.id;
const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
const slow = +(opt.slow ?? 40), bad = []; r.ms.forEach((m, i) => { if (m > slow) bad.push([r.end[i] - m, r.end[i]]); });
let t = profile.startTime; const frames = r.ms.length; const acc = () => ({ self: new Map(), total: new Map(), ms: 0 }), all = acc(), spk = acc();
const off = profile.startTime / 1000 - t0;
for (let i = 0; i < profile.samples.length; i++) {
  t += profile.timeDeltas[i]; const d = (profile.timeDeltas[i + 1] ?? 250) / 1000, now = t / 1000 - off, isBad = bad.some(([a, z]) => now >= a && now <= z), n0 = N.get(profile.samples[i]);
  for (const A of isBad ? [all, spk] : [all]) { A.ms += d; const k = name(n0); A.self.set(k, (A.self.get(k) ?? 0) + d); const seen = new Set(); for (let n = n0; n; n = N.get(n.parent)) { const q = name(n); if (!seen.has(q)) { seen.add(q); A.total.set(q, (A.total.get(q) ?? 0) + d); } } }
}
const top = (m, n, div) => [...m].sort((a, z) => z[1] - a[1]).slice(0, n).map(([k, x]) => `${(x / div).toFixed(2).padStart(8)}  ${k}`).join('\n');
console.log(JSON.stringify(frameStats(r.ms)));
console.log(`\n== self, ms per frame (${frames} frames)\n${top(all.self, +(opt.n ?? 30), frames)}\n\n== total, ms per frame\n${top(all.total, +(opt.n ?? 30) * 2, frames)}`);
if (bad.length) console.log(`\n== ${bad.length} slow frames > ${slow} ms: self, ms per slow frame\n${top(spk.self, 25, bad.length)}\n\n== total, ms per slow frame\n${top(spk.total, 50, bad.length)}`);
