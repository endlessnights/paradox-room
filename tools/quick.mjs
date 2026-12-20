import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const seen = new Set(); let total = 0;
const log = (type, text) => {
  if (/\[vite\]|powerPreference|404 \(Not/.test(text)) return;
  const k = text.replace(/[0-9a-f]+/gi, '#').slice(0, 70);
  if ((seen.has(k) && !process.env.ALL) || total > 60) return; seen.add(k); total++;
  console.log(`[${type}]`, text.slice(0, 420).replace(/\n+/g, '\n  '));
};
p.on('console', m => { log(m.type(), m.text()); }); p.on('pageerror', e => console.log('ERR', e.stack?.slice(0, 900)));
for (const a of process.argv.slice(2)) {
  const [name, qs] = a.split('|');
  await p.goto('http://localhost:5417/?' + qs);
  try { await p.waitForFunction(() => window.ready, null, { timeout: 60000 }); } catch { console.log('timeout', name); }
  console.log(name, 'ms/frame', await p.evaluate(() => new Promise(r => { let n = 0, t = performance.now(); (function f() { n++; performance.now() - t > 1500 ? r((1500 / n).toFixed(1)) : requestAnimationFrame(f); })(); })));
  await p.screenshot({ path: `shots/${name}.png` });
}
await b.close();
