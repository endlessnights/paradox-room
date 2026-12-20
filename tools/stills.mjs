// Reference pictures of every benchmark station and of one exhibit per hall, to compare builds.
// Usage: node tools/stills.mjs --url=http://localhost:5418/ --out=dir [--q=high] [--t=15] [--gl] [--size=1280x720]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { STATIONS, HANDS_ON } from '../src/debug/route.ts';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const b = a.replace(/^--/, ''), i = b.indexOf('='); return i < 0 ? [b, true] : [b.slice(0, i), b.slice(i + 1)]; }));
const [w, h] = (opt.size ?? '1280x720').split('x').map(Number); mkdirSync(opt.out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
await p.goto(`${opt.url}?fresh&auto&lang=ru&t=${opt.t ?? 15}&q=${opt.q ?? 'high'}${opt.gl ? '&backend=webgl2' : ''}`);
await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 300000, polling: 250 });
await p.evaluate(() => window.paradox.app.toggleHud(false));
for (const s of STATIONS) { await p.evaluate(async (c) => { window.paradox.cam(...c); await window.paradox.frames(150); }, [...s.eye, ...s.to]); await p.screenshot({ path: `${opt.out}/st-${s.id}.jpg`, type: 'jpeg', quality: 88 }); }
for (const id of [...HANDS_ON, 'moebius', 'optical-bench', 'penrose-triangle', 'two-doors', 'infinite-corridor', 'lorenz', 'gyroid', 'hopf']) { await p.evaluate(async (i) => { await window.paradox.teleport(i); await window.paradox.frames(150); }, id); await p.screenshot({ path: `${opt.out}/ex-${id}.jpg`, type: 'jpeg', quality: 88 }); }
await b.close(); console.log('done', opt.out);
