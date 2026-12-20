/** Bakes the global illumination volumes of the building into public/gi.bin. Needs the dev server. */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-gpu-watchdog'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
let n = 0;
p.on('console', (m) => { const t = m.text(); if (t.startsWith('[bake]') || (m.type() === 'error' && n++ < 6 && !t.includes('404'))) console.log(t.slice(0, 500)); });
p.on('pageerror', (e) => console.log('ERR', e.stack?.slice(0, 800)));
await p.goto((process.env.URL ?? 'http://localhost:5417/') + '?bake=1');
const data = await p.waitForFunction(() => window.__giData, null, { timeout: 1500000, polling: 1000 });
const s = await data.evaluate((x) => x);
writeFileSync('public/gi.bin', Buffer.from(s, 'base64'));
console.log('public/gi.bin', (s.length * 0.75 / 1e6).toFixed(2), 'MB');
await b.close();
