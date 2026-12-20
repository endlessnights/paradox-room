/** Furniture and laboratory equipment. Every function builds one piece at the origin of the kit, back to -Z, front to +Z. */
import * as THREE from 'three/webgpu';
import type { ModelKit, Mat } from '../geometry/kit';
import type { MatName, MaterialLibrary } from '../materials/library';
import type { RawGeo, V3 } from '../geometry/primitives';
import { COLS, PRINTS, ROWS } from './prints';

export type Rnd = () => number;
export interface FlatMats { print: THREE.Material; board: THREE.Material; carpet: THREE.Material; leaf: THREE.Material; leafDark: THREE.Material; soil: THREE.Material }
export const random = (s: number): Rnd => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const HALF = Math.PI / 2, TAU = Math.PI * 2;
const quad = (w: number, h: number, u0: number, v0: number, u1: number, v1: number): RawGeo => ({ pos: [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [u0, v0, u1, v0, u1, v1, u0, v1], idx: [0, 1, 2, 0, 2, 3] });
const BOOKS = [0x3a1712, 0x1a2a22, 0x161e36, 0x4a3216, 0x2c1830, 0x52402a, 0x141414, 0x5a2a14, 0x24343a, 0x3c3a20];

export function books(k: ModelKit, lib: MaterialLibrary, x0: number, x1: number, y: number, z: number, hMax: number, r: Rnd): void {
  let x = x0;
  while (x < x1 - 0.05) {
    if (r() < 0.04) { x += 0.06 + r() * 0.12; continue; }
    const w = 0.018 + r() * 0.035, h = hMax * (0.68 + r() * 0.28), d = 0.15 + r() * 0.04, m = lib.solid(BOOKS[Math.floor(r() * BOOKS.length)], 0.62), lean = r() < 0.05 ? 0.16 : 0;
    if (x + w > x1) break;
    const b = k.at(x + w / 2, y, z, 0, 0, -lean);
    b.box(m, w - 0.001, h, d, [0, h / 2, 0], { bevel: 0 });
    if (r() < 0.75) for (const f of r() < 0.5 ? [0.16, 0.84] : [0.78, 0.86]) b.box('gold', w, 0.003, d + 0.001, [0, h * f, 0.0008], { bevel: 0 });
    x += w + (lean ? h * 0.16 : 0);
  }
}

export function bench(k: ModelKit, w = 1.8, seat: MatName = 'leather'): void {
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.2);
    for (const z of [-1, 1]) { k.tube('brassDark', [[x, 0, z * 0.19], [x, 0.12, z * 0.16], [x, 0.26, z * 0.02], [x, 0.39, -z * 0.18]], 0.017, { smooth: 12 }); k.sphere('brass', 0.026, [x, 0.02, z * 0.19], 12); }
    k.cyl('brass', 0.034, 0.05, [x, 0.25, 0], { r: [0, 0, HALF] });
  }
  k.rod('brassDark', [-(w / 2 - 0.2), 0.25, 0], [w / 2 - 0.2, 0.25, 0], 0.012);
  k.block('walnutGloss', w, 0.045, 0.48, [0, 0.385, 0], { bevel: 0.012 });
  k.block(seat, w - 0.05, 0.085, 0.45, [0, 0.43, 0], { bevel: 0.032 });
  const n = Math.round(w / 0.18);
  for (let i = 0; i < n; i++) for (const z of [-0.12, 0, 0.12]) k.cyl('brassDark', 0.008, 0.004, [-w / 2 + (w * (i + 0.5)) / n, 0.517, z], { seg: 8, bevel: 0.001 });
  k.collider('box', [0, 0.26, 0], [w, 0.52, 0.5]);
}

export function armchair(k: ModelKit, hide: MatName = 'leather'): void {
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.lathe('walnutGloss', [[0.022, 0.02], [0.036, 0.07], [0.028, 0.14]], [x * 0.33, 0, z * 0.32], { seg: 14 }); k.cyl('brass', 0.024, 0.025, [x * 0.33, 0.0125, z * 0.32]); }
  k.block(hide, 0.82, 0.16, 0.8, [0, 0.13, 0], { bevel: 0.03 });
  k.block(hide, 0.54, 0.16, 0.62, [0, 0.28, 0.07], { bevel: 0.055 });
  const back = k.at(0, 0.28, -0.3, -0.17);
  back.block(hide, 0.6, 0.62, 0.17, [0, 0, 0], { bevel: 0.06 });
  back.cyl(hide, 0.085, 0.74, [0, 0.64, 0], { r: [0, 0, HALF], bevel: 0.04, seg: 24 });
  for (const x of [-0.18, 0, 0.18]) for (const y of [0.2, 0.36, 0.52]) back.sphere('brassDark', 0.009, [x, y, 0.083], 8);
  for (const x of [-1, 1]) {
    k.block(hide, 0.15, 0.34, 0.74, [x * 0.35, 0.22, 0.02], { bevel: 0.035 });
    k.cyl(hide, 0.095, 0.76, [x * 0.355, 0.575, 0.03], { r: [HALF, 0, 0], bevel: 0.03, seg: 24 });
    k.cyl('brass', 0.03, 0.01, [x * 0.355, 0.575, 0.413], { r: [HALF, 0, 0], seg: 20 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.sphere('brass', 0.005, [x * 0.355 + Math.cos(a) * 0.075, 0.575 + Math.sin(a) * 0.075, 0.41], 6); }
  }
  k.collider('box', [0, 0.45, -0.02], [0.86, 0.9, 0.84]);
}

export function sideTable(k: ModelKit, lib: MaterialLibrary, r: Rnd): void {
  k.lathe('walnutGloss', [[0.17, 0], [0.17, 0.025], [0.05, 0.06], [0.03, 0.12], [0.04, 0.3], [0.025, 0.5], [0.06, 0.56], [0.25, 0.565], [0.265, 0.58], [0.25, 0.595], [0, 0.595]], [0, 0, 0], { seg: 44 });
  k.torus('brass', 0.262, 0.005, [0, 0.58, 0]);
  const l = k.at(0.06, 0, -0.06);
  l.lathe('brass', [[0.075, 0.595], [0.075, 0.607], [0.02, 0.62], [0.011, 0.66], [0.011, 0.92], [0, 0.93]], [0, 0, 0], { seg: 24 });
  l.lathe('enamelGreen', [[0.15, 0.87], [0.145, 0.91], [0.1, 0.975], [0.03, 0.99], [0.012, 1.01], [0, 1.015]], [0, 0, 0], { seg: 40 });
  l.lathe('enamelCream', [[0.025, 0.982], [0.096, 0.968], [0.14, 0.908], [0.147, 0.87]], [0, 0, 0], { seg: 40 });
  l.sphere('lampWarm', 0.03, [0, 0.915, 0], 14);
  const a = k.at(-0.1, 0.595, 0.07, 0, 0.5); let y = 0;
  for (let i = 0; i < 3; i++) { const h = 0.02 + r() * 0.02; a.at(0, 0, 0, 0, r() * 0.4).box(lib.solid(BOOKS[Math.floor(r() * 10)], 0.6), 0.13, h, 0.19, [0, y + h / 2, 0], { bevel: 0.002 }); y += h; }
  k.collider('cylinder', [0, 0.3, 0], [0.24, 0.6, 0.24]);
}

export function bookcase(k: ModelKit, lib: MaterialLibrary, w: number, h: number, r: Rnd): void {
  const d = 0.36, n = Math.max(1, Math.round(w / 0.95)), cw = (w - 0.06) / n, base = 0.62, top = h - 0.16;
  k.box('walnut', w, h - 0.1, 0.02, [0, h / 2, -d / 2 + 0.01], { bevel: 0, grain: 'y' });
  k.block('walnut', w + 0.03, 0.09, d + 0.05, [0, 0, 0], { bevel: 0.012, grain: 'x' });
  k.block('walnut', w + 0.05, 0.03, d + 0.07, [0, base - 0.03, 0.01], { bevel: 0.01, grain: 'x' });
  k.block('walnut', w + 0.02, 0.07, d + 0.02, [0, h - 0.16, 0], { bevel: 0.01, grain: 'x' });
  k.block('walnut', w + 0.12, 0.06, d + 0.1, [0, h - 0.09, 0.02], { bevel: 0.024, grain: 'x' });
  k.box('brass', w + 0.01, 0.006, 0.006, [0, h - 0.175, d / 2 + 0.01], { bevel: 0 });
  for (let i = 0; i <= n; i++) k.block('walnut', 0.035, h - 0.15, d, [-w / 2 + 0.03 + cw * i, 0, 0], { bevel: 0.006, grain: 'y' });
  k.block('walnut', w - 0.05, base - 0.1, 0.03, [0, 0.08, d / 2 - 0.02], { bevel: 0.004, grain: 'y' });
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + 0.03 + cw * (i + 0.5), rows = Math.max(1, Math.round((top - base) / 0.34)), rh = (top - base) / rows;
    for (const s of [-1, 1]) { k.box('walnutGloss', cw / 2 - 0.07, base - 0.24, 0.016, [cx + (s * cw) / 4, 0.08 + (base - 0.1) / 2, d / 2], { bevel: 0.007, grain: 'y' }); k.sphere('brass', 0.011, [cx + s * 0.028, base * 0.62, d / 2 + 0.012], 10); }
    for (let j = 0; j < rows; j++) {
      const y = base + rh * j, a = cx - cw / 2 + 0.025, b = cx + cw / 2 - 0.025, kind = r();
      if (j) k.block('walnut', cw - 0.02, 0.022, d - 0.03, [cx, y - 0.011, 0], { bevel: 0.002, grain: 'x' });
      if (kind < 0.12) curio(k.at(cx, y + 0.011, 0.02), r, rh - 0.05);
      else if (kind < 0.34) { const m = a + (b - a) * (0.45 + r() * 0.2); books(k, lib, a, m, y + 0.011, -0.04, rh - 0.05, r); curio(k.at((m + b) / 2, y + 0.011, 0.02), r, Math.min(rh - 0.06, (b - m) * 0.9)); }
      else books(k, lib, a, b, y + 0.011, -0.04, rh - 0.05, r);
    }
  }
  k.collider('box', [0, h / 2, 0], [w + 0.1, h, d + 0.08]);
}

/** Small object for a shelf, not taller than s. */
export function curio(k: ModelKit, r: Rnd, s: number): void {
  const v = Math.floor(r() * 6), q = Math.min(0.24, s);
  k.lathe('walnutGloss', [[q * 0.28, 0], [q * 0.28, q * 0.08], [q * 0.2, q * 0.12], [0, q * 0.12]], [0, 0, 0], { seg: 24 });
  const t = k.at(0, q * 0.12, 0);
  if (v === 0) { t.rod('brass', [0, 0, 0], [0, q * 0.2, 0], q * 0.02); t.sphere('enamelBlue', q * 0.27, [0, q * 0.46, 0], 24); t.torus('brass', q * 0.31, q * 0.014, [0, q * 0.46, 0], { r: [HALF, 0, 0.4] }); }
  else if (v === 1) { const g = new THREE.IcosahedronGeometry(q * 0.3, 0); t.geo('brass', g, { p: [0, q * 0.32, 0] }); }
  else if (v === 2) { t.lathe('glass', [[q * 0.05, q * 0.01], [q * 0.22, q * 0.04], [q * 0.26, q * 0.18], [q * 0.2, q * 0.34], [q * 0.06, q * 0.46], [q * 0.055, q * 0.72], [q * 0.08, q * 0.74]], [0, 0, 0], { seg: 28 }); t.lathe('enamelGreen', [[q * 0.2, q * 0.05], [q * 0.235, q * 0.16], [0, q * 0.17]], [0, 0, 0], { seg: 24 }); }
  else if (v === 3) { const p: V3[] = []; for (let i = 0; i < 54; i++) { const a = (i / 54) * TAU, R = q * (0.2 + 0.08 * Math.cos(3 * a)); p.push([R * Math.cos(2 * a), q * (0.36 + 0.09 * Math.sin(3 * a)), R * Math.sin(2 * a)]); } t.tube('copper', p, q * 0.035, { closed: true, sides: 6 }); }
  else if (v === 4) { for (const x of [-1, 1]) t.rod('brass', [x * q * 0.2, 0, 0], [x * q * 0.2, q * 0.6, 0], q * 0.014); for (const y of [0, 0.6]) t.cyl('brass', q * 0.25, q * 0.03, [0, q * y + q * 0.01, 0]); t.lathe('glass', [[q * 0.15, q * 0.04], [q * 0.16, q * 0.15], [q * 0.02, q * 0.31], [q * 0.16, q * 0.46], [q * 0.15, q * 0.58]], [0, 0, 0], { seg: 24 }); t.lathe('copper', [[q * 0.14, q * 0.04], [q * 0.1, q * 0.11], [0, q * 0.18]], [0, 0, 0], { seg: 20 }); }
  else { t.rod('steel', [0, 0, 0], [0, q * 0.28, 0], q * 0.018); t.torus('brass', q * 0.22, q * 0.022, [0, q * 0.5, 0], { r: [HALF, 0, 0] }); t.cyl('glass', q * 0.2, q * 0.02, [0, q * 0.5, 0], { r: [HALF, 0, 0], seg: 30 }); }
}

/** Glazed cabinet with instruments on glass shelves. */
export function vitrine(k: ModelKit, w: number, h: number, r: Rnd): void {
  const d = 0.42, mid = 0.6 + (h - 0.64) / 2;
  k.cabinet(w, 0.6, d, [0, 0, 0], { collide: false });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('brassDark', 0.022, h - 0.6, 0.022, [x * (w / 2 - 0.02), 0.6 + (h - 0.6) / 2, z * (d / 2 - 0.02)], { bevel: 0.003 });
  k.box('walnut', w - 0.04, h - 0.62, 0.015, [0, 0.6 + (h - 0.6) / 2, -d / 2 + 0.012], { bevel: 0, grain: 'y' });
  k.block('walnutGloss', w + 0.04, 0.05, d + 0.04, [0, h - 0.04, 0], { bevel: 0.015 });
  k.box('brass', w, 0.008, 0.008, [0, h - 0.05, d / 2 + 0.005], { bevel: 0 });
  k.box('glass', w - 0.06, h - 0.66, 0.006, [0, mid, d / 2 - 0.015], { bevel: 0 });
  k.box('brassDark', 0.014, h - 0.66, 0.014, [0, mid, d / 2 - 0.012], { bevel: 0 });
  const rows = Math.max(1, Math.round((h - 0.7) / 0.36)), rh = (h - 0.68) / rows, n = Math.max(2, Math.round(w / 0.3));
  for (let j = 0; j < rows; j++) {
    const y = 0.6 + rh * j;
    if (j) { k.box('glass', w - 0.07, 0.008, d - 0.07, [0, y, 0], { bevel: 0 }); k.box('brass', w - 0.05, 0.01, 0.006, [0, y, d / 2 - 0.035], { bevel: 0 }); }
    for (let i = 0; i < n; i++) if (r() < 0.86) curio(k.at(-w / 2 + (w * (i + 0.5)) / n, y + 0.005, r() * 0.06 - 0.03, 0, r() * 6), r, rh - 0.08);
  }
  k.noShadow('glass'); k.collider('box', [0, h / 2, 0], [w, h, d]);
}

/** Light versions of the dial and the knob for equipment that only stands along the walls. */
function dial(k: ModelKit, r: number, p: V3): void { k.cyl('enamelCream', r, 0.006, p, { r: [HALF, 0, 0], seg: 18, bevel: 0 }); k.torus('brass', r * 1.04, r * 0.1, p, { r: [HALF, 0, 0], seg: 20, sides: 5 }); for (let i = -3; i <= 3; i++) { const a = i * 0.5; k.box('black', r * 0.03, r * 0.16, 0.001, [p[0] + Math.sin(a) * r * 0.78, p[1] + Math.cos(a) * r * 0.78, p[2] + 0.0032], { r: [0, 0, -a], bevel: 0 }); } }
function turn(k: ModelKit, m: MatName, r: number, p: V3): void { k.cyl(m, r, 0.018, p, { r: [HALF, 0, 0], seg: 12, bevel: 0.002 }); k.box('ivory', 0.002, r * 0.8, 0.001, [p[0], p[1] + r * 0.5, p[2] + 0.0093], { bevel: 0 }); }

/** Electronics rack with meters, knobs and lamps. */
export function rack(k: ModelKit, h: number, r: Rnd): void {
  const w = 0.6, d = 0.5;
  k.block('steelDark', w, 0.08, d, [0, 0, 0]);
  k.box('enamelBlack', w, h - 0.08, d - 0.02, [0, 0.08 + (h - 0.08) / 2, -0.01], { bevel: 0.01 });
  for (const x of [-1, 1]) k.box('steel', 0.02, h - 0.16, 0.012, [x * 0.275, 0.1 + (h - 0.16) / 2, d / 2 - 0.016], { bevel: 0.002 });
  let y = 0.14;
  while (y < h - 0.16) {
    const u = [0.133, 0.178, 0.222, 0.266][Math.floor(r() * 4)]; if (y + u > h - 0.05) break;
    const f = k.at(0, y + u / 2, d / 2 - 0.012), m: MatName = r() < 0.5 ? 'enamelBlack' : r() < 0.5 ? 'steel' : 'enamelGreen';
    f.box(m, 0.53, u - 0.006, 0.02, [0, 0, 0], { bevel: 0.002 });
    for (const x of [-1, 1]) for (const e of [-1, 1]) f.cyl('iron', 0.006, 0.004, [x * 0.253, e * (u / 2 - 0.02), 0.011], { r: [HALF, 0, 0], seg: 6, bevel: 0 });
    for (const x of [-1, 1]) f.tube('chrome', [[x * 0.225, -u * 0.28, 0.01], [x * 0.225, -u * 0.28, 0.04], [x * 0.225, u * 0.28, 0.04], [x * 0.225, u * 0.28, 0.01]], 0.005, { sides: 5 });
    const t = r();
    if (t < 0.3) for (const x of [-0.12, 0, 0.12]) { dial(f, Math.min(0.048, u * 0.32), [x, 0, 0.018]); f.box('enamelRed', 0.002, 0.034, 0.001, [x + 0.008, 0.008, 0.0215], { r: [0, 0, -0.5 + r()], bevel: 0 }); }
    else if (t < 0.55) for (let i = 0; i < 5; i++) { turn(f, 'rubber', 0.015, [-0.16 + i * 0.08, -u * 0.18, 0.02]); f.sphere(i % 2 ? 'lampWarm' : 'lampCool', 0.005, [-0.16 + i * 0.08, u * 0.22, 0.012], 6); }
    else if (t < 0.75) { f.box('screenOff', 0.2, u * 0.7, 0.012, [-0.08, 0, 0.008], { bevel: 0.003 }); for (const e of [-1, 1]) for (const x of [0.07, 0.13]) turn(f, 'chrome', 0.014, [x, e * u * 0.2, 0.019]); }
    else for (let i = 0; i < 9; i++) f.box('black', 0.03, u * 0.5, 0.002, [-0.17 + i * 0.0425, 0, 0.0105], { bevel: 0 });
    y += u;
  }
  k.cable([0.2, h - 0.1, -d / 2], [0.22, 0.02, -d / 2 - 0.02], 0.02, 0.012);
  k.collider('box', [0, h / 2, 0], [w, h, d]);
}

export function gasBottles(k: ModelKit): void {
  (['enamelBlue', 'enamelGreen', 'enamelRed'] as MatName[]).forEach((m, i) => {
    const x = (i - 1) * 0.27;
    k.lathe(m, [[0.1, 0.01], [0.115, 0.03], [0.115, 1.2], [0.1, 1.29], [0.06, 1.36], [0.035, 1.38], [0.035, 1.42], [0, 1.42]], [x, 0, 0], { seg: 32 });
    k.cyl('brass', 0.022, 0.09, [x, 1.46, 0]); k.knob('steelDark', 0.028, 0.02, [x, 1.505, 0]); dial(k, 0.032, [x + 0.05, 1.47, 0.03]); k.rod('brass', [x, 1.46, 0], [x + 0.05, 1.47, 0.02], 0.008);
    k.cable([x, 1.47, -0.02], [x + 0.12, 1.1, -0.18], 0.16, 0.006, 'copper');
  });
  for (const y of [0.45, 1.0]) { k.box('steelDark', 0.86, 0.04, 0.012, [0, y, -0.14]); const p: V3[] = []; for (let i = 0; i <= 20; i++) { const a = Math.PI * (i / 20); p.push([Math.cos(a) * 0.42, y - 0.02 * Math.sin(a), Math.sin(a) ** 0.35 * 0.26 - 0.13]); } k.tube('steel', p, 0.006); }
  k.block('steelDark', 0.88, 0.02, 0.32, [0, 0, 0]); k.collider('box', [0, 0.7, 0], [0.86, 1.4, 0.3]);
}

export function stool(k: ModelKit): void {
  k.cyl('leather', 0.17, 0.05, [0, 0.645, 0], { bevel: 0.018 }); k.cyl('steelDark', 0.16, 0.012, [0, 0.612, 0]); k.rod('chrome', [0, 0.25, 0], [0, 0.61, 0], 0.016); k.cyl('iron', 0.04, 0.08, [0, 0.34, 0]);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4, x = Math.cos(a), z = Math.sin(a); k.tube('iron', [[x * 0.02, 0.36, z * 0.02], [x * 0.1, 0.3, z * 0.1], [x * 0.2, 0.02, z * 0.2]], 0.012, { smooth: 8 }); k.cyl('rubber', 0.017, 0.02, [x * 0.2, 0.01, z * 0.2]); }
  k.torus('steel', 0.15, 0.008, [0, 0.17, 0]); k.collider('cylinder', [0, 0.33, 0], [0.2, 0.66, 0.2]);
}

export function radiator(k: ModelKit, w: number): void {
  const n = Math.round(w / 0.075);
  for (let i = 0; i < n; i++) { const x = -w / 2 + (w * (i + 0.5)) / n; for (const z of [-0.045, 0.045]) k.rod('iron', [x, 0.12, z], [x, 0.66, z], 0.02, 8); for (const y of [0.12, 0.66]) k.cyl('iron', 0.034, 0.066, [x, y, 0], { r: [0, 0, HALF], seg: 12 }); if (i === 0 || i === n - 1) k.rod('iron', [x, 0, 0], [x, 0.12, 0], 0.022, 8); }
  k.rod('copper', [w / 2, 0.12, 0], [w / 2 + 0.12, 0.12, 0], 0.013); k.rod('copper', [w / 2 + 0.12, 0, 0], [w / 2 + 0.12, 0.12, 0], 0.013); k.knob('brass', 0.024, 0.03, [w / 2 + 0.06, 0.135, 0]);
  k.collider('box', [0, 0.35, 0], [w + 0.1, 0.7, 0.2]);
}

function leaf(k: ModelKit, mat: Mat, len: number, wid: number, p: V3, yaw: number, lift: number, droop: number): void {
  k.at(p[0], p[1], p[2], 0, -yaw, 0).surface(mat, (u, v) => { const s = u * len, a = lift - droop * u * 0.5, w = wid * Math.sin(Math.PI * Math.pow(Math.max(u, 1e-4), 0.7)) * (v - 0.5); return [s * Math.cos(a), s * Math.sin(a) + Math.abs(v - 0.5) * wid * 0.5 * Math.sin(Math.PI * u), w]; }, 9, 2);
}
/** Plant in a pot; returns its height. */
export function plant(k: ModelKit, M: FlatMats, r: Rnd, kind: number): number {
  k.lathe(kind ? 'enamelBlack' : 'copper', [[0.15, 0], [0.16, 0.02], [0.2, 0.2], [0.225, 0.38], [0.245, 0.4], [0.245, 0.43], [0.215, 0.43], [0.205, 0.38]], [0, 0, 0], { seg: 40 });
  k.torus('brass', 0.206, 0.006, [0, 0.22, 0]); k.cyl(M.soil, 0.205, 0.02, [0, 0.375, 0]); k.collider('cylinder', [0, 0.5, 0], [0.24, 1, 0.24]);
  if (kind === 0) {
    for (let i = 0; i < 26; i++) { const a = i * 2.4 + r() * 0.3, t = i / 26; leaf(k, i % 3 ? M.leaf : M.leafDark, 0.75 + r() * 0.35, 0.085, [Math.cos(a) * 0.05, 0.4 + (1 - t) * 0.25, Math.sin(a) * 0.05], a, 1.45 - t, 0.9 + r() * 0.7); }
    return 1.5;
  }
  const H = 1.5 + r() * 0.5;
  k.tube('walnut', [[0, 0.36, 0], [0.03, 0.7, 0.02], [-0.02, 1.05, -0.02], [0.02, H, 0.01]], 0.018, { smooth: 16 });
  for (let i = 0; i < 150; i++) {
    const t = 0.35 + 0.65 * Math.sqrt(r()), a = i * 2.4, y = 0.36 + (H - 0.36) * t + r() * 0.12, d = 0.34 * Math.sin(Math.PI * Math.min(1, (t - 0.25) / 0.8)) * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (i % 6 === 0) k.rod('walnut', [0, y - 0.15, 0], [x, y, z], 0.005, 5);
    leaf(k, i % 3 ? M.leaf : M.leafDark, 0.14 + r() * 0.07, 0.085, [x, y, z], a + r() - 0.5, 0.5 - r() * 0.9, 0.6);
  }
  return H + 0.15;
}

export function bigGlobe(k: ModelKit): void {
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4, x = Math.cos(a) * 0.36, z = Math.sin(a) * 0.36; k.lathe('walnutGloss', [[0.02, 0], [0.04, 0.05], [0.025, 0.1], [0.035, 0.35], [0.022, 0.55], [0.035, 0.7], [0.03, 0.78]], [x, 0, z], { seg: 18 }); k.rod('walnut', [x, 0.16, z], [0, 0.2, 0], 0.014); }
  k.lathe('walnutGloss', [[0.37, 0.77], [0.44, 0.775], [0.45, 0.79], [0.44, 0.81], [0.37, 0.81], [0.37, 0.77]], [0, 0, 0], { seg: 72 }); k.sphere('brassDark', 0.04, [0, 0.2, 0]);
  const g = k.at(0, 0.8, 0, 0, 0, 0.41); g.sphere('enamelBlue', 0.33, [0, 0, 0], 56);
  for (let i = 0; i < 9; i++) g.torus('brass', 0.3305, 0.0012, [0, 0, 0], { r: [HALF, 0, (i / 9) * Math.PI], seg: 64, sides: 3 });
  for (let i = -4; i <= 4; i++) { const y = i * 0.066; g.torus('brass', Math.sqrt(0.3305 ** 2 - y * y), 0.0012, [0, y, 0], { seg: 64, sides: 3 }); }
  k.torus('brass', 0.358, 0.009, [0, 0.8, 0], { r: [HALF, 0, 0], seg: 120 }); g.rod('brass', [0, -0.37, 0], [0, 0.37, 0], 0.009); g.sphere('brass', 0.018, [0, 0.375, 0]);
  k.collider('cylinder', [0, 0.6, 0], [0.45, 1.2, 0.45]);
}

/** Longcase clock; hands and pendulum are separate. */
export function clockCase(k: ModelKit): void {
  k.block('walnutGloss', 0.56, 0.1, 0.32, [0, 0, 0], { bevel: 0.012 }); k.block('walnut', 0.5, 0.5, 0.28, [0, 0.1, 0], { bevel: 0.01, grain: 'y' }); k.box('walnutGloss', 0.36, 0.34, 0.016, [0, 0.36, 0.142], { bevel: 0.007 }); k.block('walnutGloss', 0.54, 0.05, 0.31, [0, 0.6, 0], { bevel: 0.018 });
  k.box('walnut', 0.36, 0.98, 0.016, [0, 1.14, -0.11], { bevel: 0 }); for (const x of [-1, 1]) { k.box('walnut', 0.04, 0.98, 0.24, [x * 0.18, 1.14, 0], { bevel: 0.006, grain: 'y' }); k.box('brass', 0.008, 0.96, 0.01, [x * 0.158, 1.14, 0.114], { bevel: 0 }); } k.box('glass', 0.32, 0.96, 0.005, [0, 1.14, 0.11], { bevel: 0 });
  k.block('walnutGloss', 0.52, 0.05, 0.31, [0, 1.63, 0], { bevel: 0.018 }); k.block('walnut', 0.46, 0.46, 0.26, [0, 1.68, 0], { bevel: 0.008, grain: 'y' }); k.block('walnutGloss', 0.54, 0.05, 0.32, [0, 2.14, 0], { bevel: 0.02 });
  k.extrude('walnutGloss', [[-0.25, 0], [0.25, 0], [0.2, 0.05], [0.07, 0.1], [0.05, 0.16], [-0.05, 0.16], [-0.07, 0.1], [-0.2, 0.05]], 0.05, [0, 2.19, 0.08], { bevel: 0.01 });
  for (const x of [-0.22, 0, 0.22]) k.lathe('brass', [[0.016, 0], [0.026, 0.03], [0.01, 0.055], [0, 0.08]], [x, x ? 2.2 : 2.35, 0.1], { seg: 16 });
  k.cyl('enamelCream', 0.185, 0.008, [0, 1.91, 0.132], { r: [HALF, 0, 0], seg: 60 }); k.torus('brass', 0.188, 0.011, [0, 1.91, 0.136], { r: [HALF, 0, 0], seg: 90 });
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU; k.box('black', i % 5 ? 0.0015 : 0.004, i % 5 ? 0.008 : 0.014, 0.001, [Math.sin(a) * 0.17, 1.91 + Math.cos(a) * 0.17, 0.1365], { r: [0, 0, -a], bevel: 0 }); }
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((s, i) => { const a = (i / 12) * TAU; k.label(s, [Math.sin(a) * 0.14, 1.91 + Math.cos(a) * 0.14, 0.1368], 0.026, { font: 'serif', weight: 700, color: '#17120c' }); });
  for (const x of [-0.09, 0.09]) { k.cyl('brass', 0.026, 0.15, [x, 1.2 + x, -0.04]); k.rod('brassDark', [x, 1.27 + x, -0.04], [x, 1.62, -0.04], 0.0025, 5); }
  k.noShadow('glass'); k.collider('box', [0, 1.15, 0], [0.54, 2.3, 0.32]);
}

/** Framed engraving, centred at the origin of the kit, back on the wall. */
export function frame(k: ModelKit, M: FlatMats, id: number, w = 0.62): void {
  const h = w * 1.29, i = id % PRINTS, u = (i % COLS) / COLS, v = 1 - (Math.floor(i / COLS) + 1) / ROWS, e = 0.002;
  k.raw(M.print, quad(w, h, u + e, v + e, u + 1 / COLS - e, v + 1 / ROWS - e), { p: [0, 0, 0.022] }); k.box('walnut', w + 0.06, h + 0.06, 0.012, [0, 0, 0.008], { bevel: 0 });
  for (const s of [-1, 1]) {
    k.box('walnutGloss', w + 0.13, 0.06, 0.04, [0, s * (h / 2 + 0.034), 0.022], { bevel: 0.012, grain: 'x' }); k.box('walnutGloss', 0.06, h + 0.13, 0.04, [s * (w / 2 + 0.034), 0, 0.022], { bevel: 0.012, grain: 'y' });
    k.box('brass', w, 0.006, 0.008, [0, s * (h / 2), 0.026], { bevel: 0 }); k.box('brass', 0.006, h, 0.008, [s * (w / 2), 0, 0.026], { bevel: 0 });
  }
}

export function board(k: ModelKit, M: FlatMats, id: number): void {
  const w = 2.0, h = 1.0, v = id % 2 ? 0 : 0.5;
  k.raw(M.board, quad(w, h, 0, v, 1, v + 0.5), { p: [0, 1.5, 0.03] }); k.box('walnut', w + 0.08, h + 0.08, 0.02, [0, 1.5, 0.018], { bevel: 0 });
  for (const s of [-1, 1]) {
    k.box('walnutGloss', w + 0.16, 0.07, 0.045, [0, 1.5 + s * (h / 2 + 0.035), 0.022], { bevel: 0.012, grain: 'x' }); k.box('walnutGloss', 0.07, h + 0.14, 0.045, [s * (w / 2 + 0.035), 1.5, 0.022], { bevel: 0.012, grain: 'y' });
    k.block('walnut', 0.07, 2.1, 0.04, [s * (w / 2 - 0.2), 0, -0.02], { bevel: 0.01, grain: 'y' }); k.block('walnut', 0.08, 0.06, 0.4, [s * (w / 2 - 0.2), 0, 0.06], { bevel: 0.015 });
  }
  k.box('walnutGloss', w, 0.02, 0.08, [0, 0.93, 0.07], { bevel: 0.006 });
  for (let i = 0; i < 4; i++) k.rod(i % 2 ? 'ivory' : 'paper', [-0.6 + i * 0.13, 0.946, 0.07], [-0.53 + i * 0.13, 0.946, 0.075], 0.006, 8);
  k.block('walnut', 0.14, 0.025, 0.05, [0.5, 0.94, 0.07]); k.collider('box', [0, 1, 0.06], [w + 0.1, 2, 0.3]);
}

export function rug(k: ModelKit, M: FlatMats, w: number, d: number): void {
  k.raw(M.carpet, quad(w, d, 0, 0, 1, 1), { p: [0, 0.012, 0], r: [-HALF, 0, 0] }); const n = Math.round(w / 0.03);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) k.box('paper', 0.005, 0.004, 0.05, [-w / 2 + (w * (i + 0.5)) / n, 0.006, s * (d / 2 + 0.022)], { bevel: 0 });
}

/** A run of pipes and a ventilation duct below a ceiling, from x = 0 to len, wall at -Z. */
export function pipes(k: ModelKit, len: number, r: Rnd, duct: boolean): void {
  if (duct) {
    const R = 0.17; k.cyl('steel', R, len, [len / 2, 0, 0.26], { r: [0, 0, HALF], seg: 28, bevel: 0 });
    for (let x = 0.6; x < len; x += 1.2) { k.at(x, 0, 0.26, 0, 0, HALF).torus('steelDark', R + 0.003, 0.009, [0, 0, 0], { seg: 40 }); k.rod('iron', [x, 0, 0.26], [x, 0.36, 0.26], 0.006, 6); }
    for (let x = 1.8; x < len - 0.6; x += 3.6) { k.box('steelDark', 0.42, 0.03, 0.16, [x, -R - 0.006, 0.26], { bevel: 0.006 }); for (let i = 0; i < 7; i++) k.box('black', 0.03, 0.004, 0.12, [x - 0.15 + i * 0.05, -R - 0.023, 0.26], { bevel: 0 }); }
  }
  const ms: [MatName, number, number][] = [['copper', 0.028, -0.28], ['copper', 0.02, -0.36], ['brassDark', 0.016, -0.43]];
  for (const [m, q, y] of ms) { k.rod(m, [0, y, 0.09], [len, y, 0.09], q, 12); for (let x = 1.1; x < len; x += 2.2) k.cyl(m, q * 1.5, 0.05, [x + y, y, 0.09], { r: [0, 0, HALF], seg: 14 }); }
  for (let x = 0.7; x < len; x += 1.9) { k.box('iron', 0.03, 0.26, 0.012, [x, -0.355, 0.03], { bevel: 0.002 }); for (const [, , y] of ms) k.box('iron', 0.024, 0.01, 0.075, [x, y - 0.03, 0.065], { bevel: 0 }); }
  for (let x = 1.5 + r(); x < len - 1; x += 3.4 + r() * 2) {
    k.lathe('brass', [[0.03, 0], [0.03, 0.02], [0.014, 0.04], [0.014, 0.09]], [x, -0.28, 0.12], { r: [HALF, 0, 0], seg: 16 });
    const v = k.at(x, -0.28, 0.215, HALF); v.torus('enamelRed', 0.055, 0.008, [0, 0, 0], { seg: 30 }); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; v.rod('enamelRed', [0, 0, 0], [Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055], 0.005, 6); }
    if (x + 0.5 < len) { k.rod('brass', [x + 0.5, -0.36, 0.09], [x + 0.5, -0.36, 0.15], 0.008); dial(k, 0.05, [x + 0.5, -0.36, 0.17]); k.box('enamelRed', 0.003, 0.036, 0.001, [x + 0.492, -0.35, 0.175], { r: [0, 0, 0.5], bevel: 0 }); }
  }
}
