/** Engravings, blackboards and a carpet: everything flat that hangs or lies in the building, drawn with formulas at start-up. */
import * as THREE from 'three/webgpu';

const TAU = Math.PI * 2;
export const PRINTS = 12, PW = 512, PH = 660, COLS = 4, ROWS = 3;
type G = CanvasRenderingContext2D;
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

function curve(g: G, n: number, f: (t: number) => [number, number]): void { g.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = f(i / n); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }

/** The 240 roots of E8 seen along the Coxeter plane: the plane is found from the Coxeter element itself. */
function e8(): { p: [number, number][]; edges: [number, number][] } {
  const R: number[][] = [];
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const v = Array(8).fill(0); v[i] = a; v[j] = b; R.push(v); }
  for (let m = 0; m < 256; m++) { let bits = 0; for (let i = 0; i < 8; i++) bits += (m >> i) & 1; if (bits % 2 === 0) R.push(Array.from({ length: 8 }, (_, i) => ((m >> i) & 1 ? -0.5 : 0.5))); }
  const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
  const simple = [[0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5], [1, 1, 0, 0, 0, 0, 0, 0], ...Array.from({ length: 6 }, (_, k) => { const v = Array(8).fill(0); v[k] = -1; v[k + 1] = 1; return v; })];
  const cox = (v: number[]) => { let w = v; for (const s of simple) { const d = dot(w, s); w = w.map((x, i) => x - d * s[i]); } return w; };
  // project a generic vector onto the eigenplane with angle 2π/30 by averaging over the orbit
  const avg = (v: number[], sin: boolean) => { let w = v; const o = Array(8).fill(0); for (let k = 0; k < 30; k++) { const c = sin ? Math.sin((k * TAU) / 30) : Math.cos((k * TAU) / 30); for (let i = 0; i < 8; i++) o[i] += w[i] * c; w = cox(w); } return o; };
  const seed = [0.3, 1.1, -0.7, 0.5, 0.2, -1.3, 0.9, 0.4], norm = (v: number[]) => { const l = Math.sqrt(dot(v, v)); return v.map((x) => x / l); };
  const U = norm(avg(seed, false)), q = avg(seed, true), d = dot(q, U), V = norm(q.map((x, i) => x - d * U[i]));
  const p = R.map((r) => [dot(r, U), dot(r, V)] as [number, number]), max = Math.max(...p.map((x) => Math.hypot(...x))), edges: [number, number][] = [];
  for (let i = 0; i < 240; i++) for (let j = i + 1; j < 240; j++) if (Math.abs(dot(R[i], R[j]) - 1) < 1e-6) edges.push([i, j]);
  return { p: p.map(([x, y]) => [(x / max) * 212, (y / max) * 212]), edges };
}

const PLATES: [string, (g: G) => void][] = [
  ['Figurae Lissajous', (g) => { for (let a = 1; a <= 4; a++) for (let b = 1; b <= 4; b++) curve(g, 260, (t) => [-165 + (a - 1) * 110 + 46 * Math.sin(a * t * TAU + 0.7), -165 + (b - 1) * 110 + 46 * Math.sin(b * t * TAU)]); }],
  ['Systema radicum E₈', (g) => { const { p, edges } = e8(); g.globalAlpha = 0.11; g.lineWidth = 0.55; g.beginPath(); for (const [a, b] of edges) { g.moveTo(...p[a]); g.lineTo(...p[b]); } g.stroke(); g.globalAlpha = 1; for (const q of p) { g.beginPath(); g.arc(q[0], q[1], 2.1, 0, TAU); g.fill(); } }],
  ['Phyllotaxis', (g) => { for (let i = 1; i < 620; i++) { const a = i * 2.399963, r = 8.3 * Math.sqrt(i); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 1 + r * 0.021, 0, TAU); if (i % 13) g.stroke(); else g.fill(); } }],
  ['Attractor Lorenzii', (g) => { let x = 1, y = 1, z = 20; g.lineWidth = 0.8; g.beginPath(); for (let i = 0; i < 9000; i++) { const h = 0.006, a = 10 * (y - x), b = x * (28 - z) - y, c = x * y - (8 / 3) * z; x += a * h; y += b * h; z += c * h; if (i === 200) g.moveTo(x * 10, 215 - z * 8.6); else if (i > 200) g.lineTo(x * 10, 215 - z * 8.6); } g.stroke(); }],
  ['Nodus toricus', (g) => { g.lineWidth = 0.8; for (let k = 0; k < 46; k++) { const o = (k / 46) * TAU; curve(g, 420, (t) => { const u = t * TAU * 2, v = t * TAU * 3, R = 125 + 46 * Math.cos(v) + 25 * Math.cos(o), z = 46 * Math.sin(v) + 25 * Math.sin(o); return [R * Math.cos(u), R * Math.sin(u) * 0.86 - z * 0.5]; }); } }],
  ['Filix Barnsleyi', (g) => { const r = rnd(7); let x = 0, y = 0; for (let i = 0; i < 42000; i++) { const p = r(); [x, y] = p < 0.01 ? [0, 0.16 * y] : p < 0.86 ? [0.85 * x + 0.04 * y, -0.04 * x + 0.85 * y + 1.6] : p < 0.93 ? [0.2 * x - 0.26 * y, 0.23 * x + 0.22 * y + 1.6] : [-0.15 * x + 0.28 * y, 0.26 * x + 0.24 * y + 0.44]; g.fillRect(x * 44, 220 - y * 43, 1, 1); } }],
  ['Circuli Apollonii', (g) => {
    type C = [number, number, number];
    const R = 210, r = R / (1 + 2 / Math.sqrt(3)), out: C[] = [], base: C[] = [0, 1, 2].map((i) => { const a = -Math.PI / 2 + (i / 3) * TAU; return [((R - r) * Math.cos(a)) / R, ((R - r) * Math.sin(a)) / R, R / r]; }), outer: C = [0, 0, -1];
    const rec = (a: C, b: C, c: C, d: C, n: number) => { const k = 2 * (a[2] + b[2] + c[2]) - d[2], x = (2 * (a[0] * a[2] + b[0] * b[2] + c[0] * c[2]) - d[0] * d[2]) / k, y = (2 * (a[1] * a[2] + b[1] * b[2] + c[1] * c[2]) - d[1] * d[2]) / k, e: C = [x, y, k]; if (k > 150 || n > 7) return; out.push(e); rec(a, b, e, c, n + 1); rec(a, c, e, b, n + 1); rec(b, c, e, a, n + 1); };
    const [a, b, c] = base; rec(a, b, c, outer, 0); rec(a, b, outer, c, 0); rec(b, c, outer, a, 0); rec(a, c, outer, b, 0);
    for (const q of [...base, outer, ...out]) { g.beginPath(); g.arc(q[0] * R, q[1] * R, Math.abs(R / q[2]), 0, TAU); g.stroke(); }
  }],
  ['Functio zeta', (g) => {
    g.globalAlpha = 0.4; curve(g, 1, (t) => [-200 + 400 * t, 0]); curve(g, 1, (t) => [-60, -200 + 400 * t]); g.globalAlpha = 1;
    curve(g, 2600, (q) => { const t = 46 * q, N = 90; let a = 0, b = 0; for (let n = 1; n <= N; n++) { const m = (n % 2 ? 1 : -1) / Math.sqrt(n), w = n === N ? 0.5 : 1; a += w * m * Math.cos(t * Math.log(n)); b -= w * m * Math.sin(t * Math.log(n)); } const l = Math.SQRT2, c = 1 - l * Math.cos(t * Math.LN2), d = l * Math.sin(t * Math.LN2), k = c * c + d * d; return [-60 + ((a * c + b * d) / k) * 62, -((b * c - a * d) / k) * 62]; });
  }],
  ['Superficies minima', (g) => { g.lineWidth = 0.8; const p = (r: number, a: number): [number, number] => { const x = r * Math.cos(a) - (r ** 3 * Math.cos(3 * a)) / 3, y = -r * Math.sin(a) - (r ** 3 * Math.sin(3 * a)) / 3, z = r * r * Math.cos(2 * a); return [(x * 0.82 - y * 0.58) * 88, (x * 0.3 + y * 0.42 - z * 0.86) * 88]; }; for (let i = 1; i <= 14; i++) curve(g, 160, (t) => p((i / 14) * 1.5, t * TAU)); for (let i = 0; i < 40; i++) curve(g, 40, (t) => p(t * 1.5, (i / 40) * TAU)); }],
  ['Undae interferentes', (g) => { g.lineWidth = 0.9; for (let j = 0; j < 74; j++) curve(g, 200, (t) => { const x = -200 + 400 * t, y = -200 + (400 * j) / 73, a = Math.hypot(x + 60, y * 1.4 - 10), b = Math.hypot(x - 60, y * 1.4 - 10); return [x, y * 0.8 - 11 * (Math.cos(a * 0.17) / (1 + a * 0.012) + Math.cos(b * 0.17) / (1 + b * 0.012))]; }); }],
  ['Sphaera armillaris', (g) => { for (let i = 0; i < 12; i++) curve(g, 90, (t) => [200 * Math.sin((i / 12) * Math.PI) * Math.cos(t * TAU), 200 * Math.sin(t * TAU)]); for (let i = -5; i <= 5; i++) { const y = (i / 6) * 200, r = Math.sqrt(40000 - y * y); curve(g, 90, (t) => [r * Math.cos(t * TAU), y + r * 0.14 * Math.sin(t * TAU)]); } g.lineWidth = 2.4; curve(g, 90, (t) => { const c = 214 * Math.cos(t * TAU), s = 60 * Math.sin(t * TAU); return [c * 0.918 - s * 0.397, c * 0.397 + s * 0.918]; }); }],
  ['Rosa epicyclica', (g) => { g.lineWidth = 0.9; for (let k = 0; k < 9; k++) curve(g, 900, (t) => { const a = t * TAU * 5, r = 60 + k * 10; return [r * Math.cos(a) + (0.42 * r + 6) * Math.cos((-a * 13) / 5), r * Math.sin(a) + (0.42 * r + 6) * Math.sin((-a * 13) / 5)]; }); }],
];

/** Twelve plates on one sheet of warm paper. */
export function engravings(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = PW * COLS; c.height = PH * ROWS; const g = c.getContext('2d')!, r = rnd(3);
  PLATES.forEach(([name, draw], i) => {
    g.save(); g.beginPath(); g.rect((i % COLS) * PW, Math.floor(i / COLS) * PH, PW, PH); g.clip(); g.translate((i % COLS) * PW, Math.floor(i / COLS) * PH);
    g.fillStyle = '#d9c8a2'; g.fillRect(0, 0, PW, PH); for (let j = 0; j < 500; j++) { g.fillStyle = `rgba(120,86,40,${r() * 0.05})`; g.beginPath(); g.arc(r() * PW, r() * PH, r() * 22, 0, TAU); g.fill(); }
    g.strokeStyle = g.fillStyle = '#35240f'; g.lineWidth = 2; g.strokeRect(26, 26, PW - 52, PH - 52); g.lineWidth = 0.8; g.strokeRect(32, 32, PW - 64, PH - 64);
    g.textAlign = 'center'; g.font = 'italic 600 31px Cormorant, Georgia, serif'; g.fillText(name, PW / 2, PH - 66); g.font = '500 17px Cormorant, Georgia, serif'; g.fillText(`Tab. ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][i]}`, PW - 78, 60);
    g.translate(PW / 2, 298); g.lineWidth = 1.1; draw(g); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.name = 'engravings'; return t;
}

const BOARDS: [string, number, number, number][][] = [
  [['∮ E·dl = −dΦ/dt', 60, 110, 52], ['∇·B = 0', 620, 100, 52], ['c = 1/√(ε₀μ₀)', 640, 210, 44], ['δS = 0', 80, 230, 60], ['S = ∫ L(q, q̇, t) dt', 60, 330, 44], ['?', 910, 400, 96], ['L = T − V', 70, 440, 46]],
  [['χ = V − E + F = 2 − 2g', 60, 110, 54], ['∫∫ K dA = 2πχ', 70, 230, 52], ['π₁(S¹) = ℤ', 620, 270, 46], ['e^(iπ) + 1 = 0', 90, 400, 54], ['ζ(s) = ∏ 1/(1 − p⁻ˢ)', 520, 420, 44]],
];
export function blackboards(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d')!, r = rnd(11); g.fillStyle = '#12201b'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 240; i++) { g.save(); g.translate(r() * 1024, r() * 1024); g.rotate(r() * 0.5 - 0.25); g.fillStyle = `rgba(215,225,215,${r() * 0.028})`; g.fillRect(-160, -18, 320, 36); g.restore(); }
  BOARDS.forEach((b, k) => {
    g.save(); g.translate(0, k * 512); g.fillStyle = g.strokeStyle = 'rgba(232,232,218,0.86)';
    for (const [s, x, y, z] of b) { g.save(); g.translate(x, y); g.rotate(r() * 0.05 - 0.03); g.font = `italic 500 ${z}px Cormorant, Georgia, serif`; g.fillText(s, 0, 0); g.restore(); }
    g.lineWidth = 3;
    if (k) { g.beginPath(); g.ellipse(800, 110, 120, 60, 0.1, 0, TAU); g.stroke(); g.beginPath(); g.ellipse(800, 102, 46, 14, 0.1, 0, Math.PI); g.stroke(); } else curve(g, 200, (q) => { const i = q * 200; return [520 + i * 1.7, 380 - 60 * Math.exp(-(((i - 100) / 34) ** 2)) * Math.cos(i * 0.28)]; });
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.name = 'blackboards'; return t;
}

/** A carpet whose pattern is x² + y² mod 5: a well known way to weave arithmetic. */
export function carpet(): THREE.CanvasTexture {
  const n = 192, c = document.createElement('canvas'); c.width = n; c.height = n; const g = c.getContext('2d')!, d = g.createImageData(n, n), pal = [[52, 14, 16], [78, 22, 20], [26, 26, 44], [128, 92, 48], [38, 12, 16]], r = rnd(5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x - n / 2 + 0.5, v = y - n / 2 + 0.5, e = Math.max(Math.abs(u), Math.abs(v)), k = e > 92 ? 2 : e > 89 ? 3 : e > 78 ? ((Math.abs(u) + Math.abs(v)) % 14 < 7 ? 1 : 2) : e > 75 ? 3 : Math.floor(((u * u + v * v) * 0.021) % 5), q = 0.85 + r() * 0.3, o = (y * n + x) * 4;
    for (let j = 0; j < 3; j++) d.data[o + j] = pal[k][j] * q;
    d.data[o + 3] = 255;
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.name = 'carpet'; return t;
}
