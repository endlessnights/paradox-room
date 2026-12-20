// Usage: node tools/shot.mjs "name|query|js" ...   (dev server on 5417 must be running)
//   name  -> shots/name.png      query -> e.g. solo=moebius&t=16&cam=x,y,z,tx,ty,tz
//   js    -> runs in the page before the shot, `P` = window.paradox, may await; its return value is printed
// Options: --size=1280x720  --wait=ms  --gl (WebGL 2)  --all (every exhibit, one page; with --q=<query>)  --jpg  --out=dir
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const b = a.slice(2), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const [w, h] = (opt.size ?? '1280x720').split('x').map(Number), base = opt.url ?? 'http://localhost:5417/', out = opt.out ?? 'shots';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
const seen = new Map(); let total = 0;
const log = (type, text) => {
  if (/\[vite\]|powerPreference|404 \(Not|font-size:0/.test(text)) return;
  const k = text.replace(/[0-9a-f]+/gi, '#').slice(0, 90); seen.set(k, (seen.get(k) ?? 0) + 1);
  if (seen.get(k) > 1 || total > 40) return; total++;
  console.log(`[${type}]`, text.slice(0, opt.long ? 4000 : 600).replace(/\n+/g, '\n  '));
};
p.on('console', (m) => log(m.type(), m.text())); p.on('pageerror', (e) => log('pageerror', e.stack ?? String(e)));
const open = async (q, all) => {
  const t = Date.now();
  await p.goto(`${base}?fresh&auto&${opt.gl ? 'backend=webgl2&' : ''}${q}`);
  await p.waitForFunction((a) => window.paradox && (a ? window.paradox.ready() : window.paradox.app.pipe && (window.paradox.app.solo ? window.paradox.ready() : window.paradox.app.frameStats.cpu > 0)), all, { timeout: +(opt.timeout ?? 100) * 1000, polling: 100 }).catch(() => console.log('TIMEOUT waiting for the hall'));
  return Date.now() - t;
};
const stats = () => p.evaluate(async () => { const P = window.paradox; const n = 40, t = performance.now(); await P.frames(n); const s = P.stats(); return `${((performance.now() - t) / n).toFixed(1)} ms/frame, cpu ${s.cpu.toFixed(1)}, calls ${s.calls}, tris ${(s.tris / 1e6).toFixed(2)}M, sims ${s.active}/${s.sims.toFixed(1)}ms, lum ${s.lum.toFixed(3)} exp ${s.exposure.toFixed(2)} ${s.hall}`; });
if (opt.all) {
  await open(opt.q ?? '', true);
  const failed = await p.evaluate(() => window.paradox.failed()); if (failed.length) console.log('FAILED', failed);
  for (const e of await p.evaluate(() => window.paradox.list())) {
    if (e.state !== 'ready' || (opt.wing && e.wing !== opt.wing)) continue;
    await p.evaluate(async (id) => { await window.paradox.teleport(id); await window.paradox.frames(150); }, e.id);
    await p.screenshot(opt.jpg ? { path: `${out}/${e.wing}-${e.id}.jpg`, type: 'jpeg', quality: 86 } : { path: `${out}/${e.wing}-${e.id}.png` }); console.log(e.wing, e.id, await stats());
  }
}
for (const a of process.argv.slice(2).filter((x) => !x.startsWith('--'))) {
  const [name, q = '', js] = a.split('|'); seen.clear();
  const ms = await open(q, !!opt.full);
  await p.evaluate(async (n) => { await window.paradox.frames(n); }, +(opt.frames ?? 60));
  const failed = await p.evaluate(() => window.paradox.failed()); if (failed.length) console.log('FAILED', failed.join('\n'));
  if (js) { const r = await p.evaluate(async (s) => { const P = window.paradox; return JSON.stringify(await new Function('P', `return (async () => { ${s} })()`)(P)); }, js).catch((e) => `JS ERROR ${e.message}`); if (r) console.log('  =>', r); await p.evaluate(async () => { await window.paradox.frames(20); }); }
  if (opt.wait) await p.waitForTimeout(+opt.wait);
  const s = await stats().catch((e) => String(e));
  await p.screenshot(opt.jpg ? { path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 } : { path: `${out}/${name}.png` }); console.log(`${name}: loaded in ${ms} ms, ${s}`);
}
for (const [k, n] of seen) if (n > 20) console.log(`(repeated ${n}x) ${k}`);
await b.close();
