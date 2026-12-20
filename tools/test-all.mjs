// Runs the self-test of every installation in a real browser: node tools/test-all.mjs [--gl] [--only=id,id] [--out=file.json]
// Needs the dev server on 5417. Each group of exhibits gets a fresh page, so one crash does not spoil the rest.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const b = a.replace(/^--/, ''), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const browser = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const base = `${opt.url ?? 'http://localhost:5417/'}?fresh&auto&lang=en${opt.gl ? '&backend=webgl2' : ''}`, result = {};
let b = await browser(); const first = await b.newPage(); await first.goto(`${base}&solo=mug`); await first.waitForFunction(() => window.paradox?.ready(), null, { timeout: 60000 });
let ids = await first.evaluate(() => window.paradox.app.catalogue.map((d) => d.id)); await first.close();
if (opt.only) ids = opt.only.split(',');
for (const id of ids) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } }), errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    const t = Date.now();
    try {
      await p.goto(`${base}&solo=${id}`); await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 120000 });
      const r = await p.evaluate(async (x) => { const P = window.paradox; await P.frames(20); const bad = P.failed(); if (bad.length) return bad.join('; '); const e = await P.test(x); const t0 = performance.now(); await P.frames(30); return e ?? { ms: (performance.now() - t0) / 30, calls: P.stats().calls }; }, id);
      result[id] = { ok: typeof r === 'object' && !errors.length, ...(typeof r === 'object' ? { ms: +r.ms.toFixed(1), calls: r.calls } : { error: r }), ...(errors.length ? { errors } : {}), load: Date.now() - t };
    } catch (e) { result[id] = { ok: false, error: String(e).split('\n')[0], errors, load: Date.now() - t }; }
    await p.close().catch(() => {});
    if (result[id].ok) break;
    if (!b.isConnected() || attempt === 1) { await b.close().catch(() => {}); b = await browser(); }
  }
  const r = result[id]; console.log(r.ok ? 'ok  ' : 'FAIL', id, r.ok ? `${r.ms} ms` : `${r.error ?? ''} ${(r.errors ?? []).slice(0, 2).join(' | ')}`.slice(0, 500));
}
await b.close(); const all = Object.values(result); console.log(`${all.filter((r) => r.ok).length} of ${all.length} passed`); if (opt.out) writeFileSync(opt.out, JSON.stringify(result, null, 1));
