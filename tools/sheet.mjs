/** Contact sheet: node tools/sheet.mjs out.jpg a.png b.png ... puts pictures of shots/ side by side for quick review. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const [out, ...names] = process.argv.slice(2), cols = names.length > 4 ? 3 : Math.min(2, names.length), w = cols === 3 ? 760 : 900;
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage({ viewport: { width: cols * w, height: 400 } });
const img = names.map((n) => { const f = n.includes('/') ? n : `shots/${n}`, e = f.endsWith('.jpg') ? 'jpeg' : 'png'; return `<div style="position:relative"><img src="data:image/${e};base64,${readFileSync(f).toString('base64')}" width=${w} style="display:block"><b style="position:absolute;left:6px;top:4px;font:14px Arial;color:#fff;background:#0009;padding:2px 5px">${n}</b></div>`; }).join('');
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${img}`); await p.waitForTimeout(200);
await p.screenshot({ path: `shots/${out}`, fullPage: true, type: 'jpeg', quality: 88 }); await b.close();
