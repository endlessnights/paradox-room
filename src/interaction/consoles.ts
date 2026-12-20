/**
 * Instrument consoles. Every exhibit describes its parameters with a schema;
 * this file turns the schema into a physical lectern with an information
 * plaque, knobs, switches, buttons and a transport section.
 *
 * Bodies and controls are instanced across the whole building. The printed face
 * (labels, scales, read-outs) is a canvas, and only the few consoles next to the
 * visitor own one at a time.
 */
import * as THREE from 'three/webgpu';
import { TSL } from '../rendering/tsl';
import { ModelKit } from '../geometry/kit';
import type { MaterialLibrary } from '../materials/library';
import { GLOW } from '../rendering/adapt';
import { FONTS } from '../geometry/labels';
import { L, i18nEvents, t } from '../core/i18n';
import { formatNumber, fromUnit, toUnit, type ParamStore } from '../core/params';
import type { Category, ExperimentDef, L10n, NumberParam, ParamDef } from '../core/types';
import type { Interaction } from './interaction';

const DEPTH = 0.58, PLAQUE = 0.42, CELL_W = 0.118, ROW_H = 0.2, TILT = 0.62, DESK_Y = 0.98;
type Size = 'S' | 'M' | 'L';
const WIDTH: Record<Size, number> = { S: 0.82, M: 1.06, L: 1.42 };

export const CATEGORY: Record<Category, { name: L10n; color: string }> = {
  exact: { name: L('Математически точная модель', 'Mathematically exact model'), color: '#2f7d5b' },
  simplified: { name: L('Упрощённая физическая симуляция', 'Simplified physical simulation'), color: '#a8731c' },
  artistic: { name: L('Художественная визуализация', 'Artistic visualisation'), color: '#7a3f8f' },
};
export const TABS: { key: 'about' | 'try' | 'math' | 'limits'; name: L10n }[] = [
  { key: 'about', name: L('Что это', 'About') }, { key: 'try', name: L('Что делать', 'Try it') },
  { key: 'math', name: L('Модель', 'Model') }, { key: 'limits', name: L('Границы', 'Limits') },
];

/** What a console drives; implemented by the experiment host. */
export interface ConsoleTarget {
  readonly def: ExperimentDef;
  readonly params: ParamStore;
  paused: boolean;
  speed: number;
  step(): void;
  reset(): void;
}

interface Control { kind: 'knob' | 'button' | 'toggle'; key: string; def: ParamDef; x: number; y: number; small?: boolean; anchor: THREE.Object3D; press: number; pressT: number; hover: boolean; color: THREE.Color }
export interface Console { target: ConsoleTarget; size: Size; root: THREE.Object3D; face: THREE.Object3D; controls: Control[]; tab: number; page: number; dirty: boolean; slot: Slot | null; off: (() => void)[]; visible: boolean }
interface Slot { mesh: THREE.Mesh; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; owner: Console | null; fine: boolean; scale: number }
/** Metres: up to FINE the printing is sharp enough to read, up to FAR it is still drawn, on small textures. */
const FINE = 11, FAR = 24;

const SPEED: NumberParam = { type: 'number', label: L('Темп', 'Pace'), min: 0.1, max: 4, default: 1, log: true, unit: '×', digits: 2 };
const SWEEP = (270 * Math.PI) / 180;

const pickSize = (n: number): Size => (n <= 6 ? 'S' : n <= 10 ? 'M' : 'L');

export class ConsoleSystem {
  readonly group = new THREE.Group();
  private consoles: Console[] = [];
  private bodies: Record<Size, THREE.InstancedMesh[]>;
  private parts: { knob: THREE.InstancedMesh[]; button: THREE.InstancedMesh[]; buttonCap: THREE.InstancedMesh; toggleBase: THREE.InstancedMesh[]; toggleLever: THREE.InstancedMesh[] };
  private slots: Slot[] = [];
  private ppm: number;
  private static MAX = 260;
  /** The visitor wants to read the plaque comfortably. */
  onRead: (target: ConsoleTarget) => void = () => {};
  onFeedback: (kind: 'click' | 'tick' | 'switch', at: THREE.Vector3) => void = () => {};

  constructor(private lib: MaterialLibrary, private interaction: Interaction, slots = 7, ppm = 1350, distant = 14) {
    this.group.name = 'consoles';
    this.ppm = ppm;
    const inst = (g: THREE.Group, n: number, colored = false): THREE.InstancedMesh[] => g.children.map((c) => {
      const src = c as THREE.Mesh, m = new THREE.InstancedMesh(src.geometry, src.material, n);
      m.count = 0; m.castShadow = src.castShadow; m.receiveShadow = true; m.frustumCulled = false; m.name = `console:${src.name}`;
      if (colored) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      this.group.add(m); return m;
    });
    this.bodies = { S: inst(this.body('S'), 90), M: inst(this.body('M'), 90), L: inst(this.body('L'), 60) };
    const K = (f: (k: ModelKit) => void) => { const k = new ModelKit(lib); f(k); return k.build('control'); };
    const N = ConsoleSystem.MAX;
    const capMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1 });
    capMat.name = 'buttonCap';
    this.parts = {
      knob: inst(K((k) => {
        k.lathe('brass', [[0.03, 0], [0.03, 0.003], [0.027, 0.005], [0, 0.005]], [0, 0, 0], { seg: 32 });
        k.knob('enamelBlack', 0.0215, 0.022, [0, 0.004, 0]);
        k.cyl('brass', 0.0135, 0.002, [0, 0.0275, 0], { seg: 24 });
        k.box('ivory', 0.0028, 0.002, 0.013, [0, 0.0272, -0.0135], { bevel: 0 });
        k.box('ivory', 0.0028, 0.014, 0.0012, [0, 0.013, -0.0216], { bevel: 0 });
      }), N),
      button: inst(K((k) => { k.lathe('chrome', [[0.0225, 0], [0.0225, 0.005], [0.019, 0.0085], [0.0165, 0.0085], [0.0165, 0.002]], [0, 0, 0], { seg: 32 }); }), N),
      buttonCap: inst(K((k) => { k.lathe(capMat, [[0.0158, 0], [0.0158, 0.011], [0.0135, 0.0145], [0.008, 0.0155], [0, 0.0158]], [0, 0, 0], { seg: 28, crease: 60 }); }), N, true)[0],
      toggleBase: inst(K((k) => { k.cyl('steel', 0.0155, 0.004, [0, 0.002, 0], { seg: 6, bevel: 0.001 }); k.lathe('chrome', [[0.0105, 0.004], [0.0105, 0.009], [0.008, 0.012], [0.005, 0.0125]], [0, 0, 0], { seg: 20 }); }), N),
      toggleLever: inst(K((k) => { k.lathe('chrome', [[0.0026, 0], [0.0036, 0.016], [0.0052, 0.026], [0.0048, 0.031], [0, 0.0335]], [0, 0, 0], { seg: 14, crease: 70 }); }), N),
    };
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < slots + distant; i++) {
      const fine = i < slots, scale = fine ? 1 : 0.3, canvas = document.createElement('canvas'); canvas.width = Math.round(WIDTH.L * ppm * scale); canvas.height = Math.round(DEPTH * ppm * scale);
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
      const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0 });
      const s = TSL.texture(tex); mat.colorNode = s.rgb.mul(0.24).mul(GLOW.pow(0.7)); mat.emissiveNode = s.rgb.mul(s.rgb).mul(0.36).mul(GLOW); // partly self-lit: readable in the dark, calm under a spotlight
      mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1;
      const mesh = new THREE.Mesh(geo.clone(), mat); mesh.visible = false; mesh.receiveShadow = true; mesh.name = `console-face-${i}`;
      this.group.add(mesh);
      this.slots.push({ mesh, canvas, ctx: canvas.getContext('2d')!, tex, owner: null, fine, scale });
    }
    i18nEvents.on('change', () => { for (const c of this.consoles) c.dirty = true; });
  }

  /** The lectern: origin on the floor, visitor stands at +Z. */
  private body(size: Size): THREE.Group {
    const w = WIDTH[size], k = new ModelKit(this.lib), cols = size === 'L' ? [-0.36, 0.36] : [0];
    for (const x of cols) {
      k.lathe('steelDark', [[0.2, 0], [0.2, 0.012], [0.185, 0.026], [0.07, 0.04], [0.05, 0.07]], [x, 0, 0], { seg: 36 });
      k.lathe('brass', [[0.052, 0.07], [0.06, 0.08], [0.052, 0.095]], [x, 0, 0], { seg: 28 });
      k.lathe('walnutGloss', [[0.04, 0.09], [0.046, 0.2], [0.04, 0.45], [0.032, 0.68]], [x, 0, 0], { seg: 24 });
      k.lathe('brass', [[0.034, 0.67], [0.045, 0.69], [0.045, 0.71], [0.03, 0.74], [0.028, 0.86]], [x, 0, 0], { seg: 24 });
      k.box('brassDark', 0.1, 0.05, 0.18, [x, DESK_Y - 0.12, 0], { bevel: 0.01, r: [TILT, 0, 0] });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; k.hexBolt([x + Math.cos(a) * 0.15, 0.028, Math.sin(a) * 0.15], [0, 0, 0], 0.009, 'brass'); }
    }
    const d = k.at(0, DESK_Y, 0, TILT, 0, 0);
    d.box('walnut', w + 0.07, 0.07, DEPTH + 0.07, [0, -0.043, 0], { bevel: 0.016, grain: 'x' });
    d.box('walnut', w + 0.02, 0.03, DEPTH + 0.02, [0, -0.09, 0], { bevel: 0.01, grain: 'x' });
    d.box('enamelBlack', w, 0.004, DEPTH, [0, -0.002, 0], { bevel: 0 });
    for (const s of [-1, 1]) {
      d.box('brass', w + 0.016, 0.01, 0.009, [0, 0.001, s * (DEPTH / 2 + 0.004)], { bevel: 0.002 });
      d.box('brass', 0.009, 0.01, DEPTH + 0.016, [s * (w / 2 + 0.004), 0.001, 0], { bevel: 0.002 });
    }
    d.screws4(w + 0.045, DEPTH + 0.045, -0.008, 0.0065);
    return k.build(`body-${size}`);
  }

  /** Creates the console of an exhibit. `parent` is the exhibit root. */
  add(target: ConsoleTarget, parent: THREE.Object3D, at: { x: number; z: number; y?: number; rot?: number }): Console {
    const def = target.def, entries = Object.entries(def.params), transport = def.transport !== false;
    const size = pickSize(entries.length), w = WIDTH[size];
    const root = new THREE.Object3D(); root.position.set(at.x, at.y ?? 0, at.z); root.rotation.y = at.rot ?? 0; parent.add(root);
    const face = new THREE.Object3D(); face.position.y = DESK_Y; face.rotation.x = TILT; root.add(face);
    const c: Console = { target, size, root, face, controls: [], tab: 0, page: 0, dirty: true, slot: null, off: [], visible: true };
    // controls fill a grid right of the plaque
    const x0 = -w / 2 + PLAQUE + 0.02, areaW = w / 2 - x0 - 0.02, cols = Math.max(1, Math.floor(areaW / CELL_W + 0.02)), cw = areaW / cols;
    const rows = Math.max(1, Math.ceil(entries.length / cols));
    entries.forEach(([key, d], i) => {
      const r = Math.floor(i / cols), inRow = r === rows - 1 ? entries.length - r * cols : cols, off = ((cols - inRow) * cw) / 2;
      this.control(c, key, d, x0 + off + cw * ((i % cols) + 0.5), -DEPTH / 2 + 0.02 + ROW_H * (r + 0.5) + (rows === 1 ? 0.07 : 0) + 0.012);
    });
    if (transport) {
      const y = DEPTH / 2 - 0.062, g = areaW / 4;
      this.control(c, '$pause', { type: 'action', label: L('Пауза', 'Pause'), color: 0xd8a23a }, x0 + g * 0.5, y, true);
      this.control(c, '$step', { type: 'action', label: L('Шаг', 'Step'), color: 0xd9d4c4 }, x0 + g * 1.5, y, true);
      this.control(c, '$speed', SPEED, x0 + g * 2.5, y, true);
      this.control(c, '$reset', { type: 'action', label: L('Сброс', 'Reset'), color: 0xb3261c }, x0 + g * 3.5, y, true);
    } else this.control(c, '$reset', { type: 'action', label: L('Сброс', 'Reset'), color: 0xb3261c }, x0 + areaW / 2, DEPTH / 2 - 0.062, true);
    // plaque tabs and body
    const tabW = PLAQUE / 4;
    TABS.forEach((tab, i) => {
      const a = new THREE.Object3D(); a.position.set(-w / 2 + tabW * (i + 0.5), 0, DEPTH / 2 - 0.025); face.add(a);
      c.off.push(this.interaction.add({ object: a, box: new THREE.Box3(new THREE.Vector3(-tabW / 2, -0.02, -0.025), new THREE.Vector3(tabW / 2, 0.02, 0.025)), cursor: 'press', hint: tab.name, onPress: () => { c.tab = i; c.page = 0; c.dirty = true; this.onFeedback('click', a.getWorldPosition(new THREE.Vector3())); } }));
    });
    const body = new THREE.Object3D(); body.position.set(-w / 2 + PLAQUE / 2, 0, -0.03); face.add(body);
    c.off.push(this.interaction.add({ object: body, box: new THREE.Box3(new THREE.Vector3(-PLAQUE / 2, -0.01, -DEPTH / 2 + 0.03), new THREE.Vector3(PLAQUE / 2, 0.01, DEPTH / 2 - 0.03)), cursor: 'read', hint: L('прочитать · колесо листает', 'read · the wheel turns pages'), onPress: () => this.onRead(target), onWheel: (s) => { c.page = Math.max(0, c.page + Math.sign(s)); c.dirty = true; } }));
    c.off.push(target.params.events.on('change', () => { c.dirty = true; }));
    this.consoles.push(c);
    return c;
  }

  remove(c: Console): void {
    for (const f of c.off) f();
    if (c.slot) { c.slot.owner = null; c.slot.mesh.visible = false; }
    this.consoles = this.consoles.filter((x) => x !== c);
  }
  markDirty(target: ConsoleTarget): void { for (const c of this.consoles) if (c.target === target) c.dirty = true; }

  private control(c: Console, key: string, def: ParamDef, x: number, y: number, small = false): void {
    const anchor = new THREE.Object3D(); anchor.position.set(x, 0, y); c.face.add(anchor);
    const kind = def.type === 'bool' ? 'toggle' : def.type === 'action' ? 'button' : 'knob';
    const ctl: Control = { kind, key, def, x, y, small, anchor, press: 0, pressT: 0, hover: false, color: new THREE.Color(def.type === 'action' ? def.color ?? 0x2f6f9e : 0xffffff) };
    c.controls.push(ctl);
    const T = c.target, P = T.params, at = () => anchor.getWorldPosition(new THREE.Vector3());
    const feedback = (k: 'click' | 'tick' | 'switch') => this.onFeedback(k, at());
    let unit = 0, lastTick = 0;
    const setUnit = (u: number) => {
      unit = Math.min(1, Math.max(0, u));
      if (def.type === 'number') { const v = fromUnit(def, unit); if (key === '$speed') { T.speed = v; c.dirty = true; } else P.set(key, v); } else if (def.type === 'enum') P.set(key, def.options[Math.round(unit * (def.options.length - 1))].value);
      const tk = Math.round(unit * 40); if (tk !== lastTick) { lastTick = tk; feedback('tick'); }
    };
    const cycle = (d: number) => { if (def.type !== 'enum') return; const n = def.options.length, i = def.options.findIndex((o) => o.value === P.str(key)); P.set(key, def.options[(i + d + n) % n].value); feedback('switch'); };
    let moved = 0;
    const hint: L10n = kind === 'knob' ? (def.type === 'enum' ? L('клик или колесо: переключить', 'click or wheel: switch') : L('зажать и вести, или колесо', 'hold and drag, or wheel')) : L('нажать', 'press');
    c.off.push(this.interaction.add({
      object: anchor, box: new THREE.Box3(new THREE.Vector3(-0.034, -0.01, -0.034), new THREE.Vector3(0.034, 0.045, 0.034)), cursor: kind === 'knob' ? 'turn' : 'press',
      hint: () => ({ ru: `${def.label.ru} · ${hint.ru}`, en: `${def.label.en} · ${hint.en}` }),
      onHover: (on) => { ctl.hover = on; },
      onPress: () => {
        moved = 0; unit = this.unitOf(c, ctl);
        if (kind === 'button') {
          ctl.press = 1; feedback('click');
          if (key === '$pause') T.paused = !T.paused; else if (key === '$step') T.step(); else if (key === '$reset') T.reset(); else P.trigger(key);
          c.dirty = true;
        } else if (kind === 'toggle') { P.set(key, !P.bool(key)); feedback('switch'); }
      },
      onDrag: kind === 'knob' ? (i) => { const d = (i.dx - i.dy) * (i.fine ? 0.0006 : 0.0032); moved += Math.abs(i.dx) + Math.abs(i.dy); setUnit(unit + d); } : undefined,
      onRelease: () => { ctl.press = 0; if (def.type === 'enum' && moved < 4) cycle(1); },
      onWheel: kind === 'knob' ? (s, fine) => { if (def.type === 'enum') cycle(Math.sign(s)); else { unit = this.unitOf(c, ctl); const nd = def as NumberParam, st = nd.step ? Math.max(nd.step / (nd.max - nd.min), fine ? 0 : 0.02) : fine ? 0.005 : 0.025; setUnit(unit + Math.sign(s) * st); } } : undefined,
    }));
  }

  private unitOf(c: Console, ctl: Control): number {
    const d = ctl.def;
    if (d.type === 'number') return toUnit(d, ctl.key === '$speed' ? c.target.speed : c.target.params.num(ctl.key));
    if (d.type === 'enum') return d.options.length < 2 ? 0 : d.options.findIndex((o) => o.value === c.target.params.str(ctl.key)) / (d.options.length - 1);
    if (d.type === 'bool') return c.target.params.bool(ctl.key) ? 1 : 0;
    return 0;
  }

  /** Per frame: refresh instance lists around the visitor and repaint dirty faces (at most one per frame). */
  update(eye: THREE.Vector3, dt: number): void {
    const near: { c: Console; d: number }[] = [], n = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const count: Record<Size, number> = { S: 0, M: 0, L: 0 };
    for (const c of this.consoles) {
      if (!c.visible) continue;
      c.face.updateWorldMatrix(true, false);
      const d = p.setFromMatrixPosition(c.face.matrixWorld).distanceTo(eye);
      if (d > 34) continue;
      c.root.updateWorldMatrix(false, false);
      for (const b of this.bodies[c.size]) b.setMatrixAt(count[c.size], c.root.matrixWorld);
      count[c.size]++;
      if (d < FAR && n.set(0, 1, 0).transformDirection(c.face.matrixWorld).dot(p.sub(eye)) < 0) near.push({ c, d }); // the back of a lectern has nothing to show
    }
    for (const s of ['S', 'M', 'L'] as Size[]) for (const b of this.bodies[s]) { b.count = count[s]; b.instanceMatrix.needsUpdate = true; }
    near.sort((a, b) => a.d - b.d);
    // faces
    const want = near.map((x) => x.c), sharp = new Set(near.filter((x) => x.d < FINE).slice(0, this.slots.filter((x) => x.fine).length).map((x) => x.c));
    const free = (s: Slot) => { if (s.owner) s.owner.slot = null; s.owner = null; s.mesh.visible = false; };
    for (const s of this.slots) if (s.owner && !want.includes(s.owner)) free(s);
    let budget = 1, small = 2; // faces painted in this frame: one large, two small
    for (const c of want) {
      const fine = sharp.has(c), left = () => (fine ? budget : small);
      if ((!c.slot || (fine && !c.slot.fine)) && left() > 0) {
        // a large texture whose lectern is now far away is handed over; until then it stays with its owner
        const s = this.slots.find((x) => x.fine === fine && !x.owner) ?? (fine ? this.slots.find((x) => x.fine && !sharp.has(x.owner!)) : undefined);
        if (s) {
          free(s); if (c.slot) free(c.slot); s.owner = c; c.slot = s; c.dirty = true;
          const uv = s.mesh.geometry.attributes.uv as THREE.BufferAttribute, u1 = WIDTH[c.size] / WIDTH.L;
          uv.setXY(0, 0, 1); uv.setXY(1, u1, 1); uv.setXY(2, 0, 0); uv.setXY(3, u1, 0); uv.needsUpdate = true;
        }
      }
      if (!c.slot) continue;
      if (c.dirty && (c.slot.fine ? budget : small) > 0) { this.paint(c); c.dirty = false; if (c.slot.fine) budget--; else small--; }
      const s = c.slot!;
      s.mesh.visible = true; s.mesh.matrixAutoUpdate = false;
      s.mesh.matrix.copy(c.face.matrixWorld).multiply(m.compose(p.set(0, 0.0015, 0), q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(WIDTH[c.size], DEPTH, 1)));
      s.mesh.matrixWorldNeedsUpdate = true;
    }
    // controls
    let nk = 0, nb = 0, nt = 0;
    const N = ConsoleSystem.MAX, yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0), P = this.parts;
    for (const { c } of near) for (const ctl of c.controls) {
      ctl.pressT += (Math.max(ctl.press, ctl.key === '$pause' && c.target.paused ? 0.7 : 0) - ctl.pressT) * (1 - Math.exp(-22 * dt));
      ctl.anchor.updateMatrix(); ctl.anchor.matrixWorld.multiplyMatrices(c.face.matrixWorld, ctl.anchor.matrix);
      const W = ctl.anchor.matrixWorld, sc = ctl.small ? 0.82 : 1;
      if (ctl.kind === 'knob' && nk < N) {
        m.compose(p.set(0, 0, 0), q.setFromAxisAngle(yAxis, SWEEP / 2 - this.unitOf(c, ctl) * SWEEP), one.setScalar(sc * (ctl.hover ? 1.06 : 1))).premultiply(W);
        for (const k of P.knob) k.setMatrixAt(nk, m);
        nk++;
      } else if (ctl.kind === 'button' && nb < N) {
        m.makeScale(sc, sc, sc).premultiply(W); for (const k of P.button) k.setMatrixAt(nb, m);
        m.compose(p.set(0, 0.001 - ctl.pressT * 0.005, 0), q.identity(), one.setScalar(sc)).premultiply(W); P.buttonCap.setMatrixAt(nb, m);
        const g = ctl.hover ? 1.5 : 1; P.buttonCap.instanceColor!.setXYZ(nb, ctl.color.r * g, ctl.color.g * g, ctl.color.b * g);
        nb++;
      } else if (ctl.kind === 'toggle' && nt < N) {
        for (const k of P.toggleBase) k.setMatrixAt(nt, W);
        ctl.pressT = 0; const target = c.target.params.bool(ctl.key) ? -0.5 : 0.5; ctl.press += (target - ctl.press) * (1 - Math.exp(-25 * dt));
        m.compose(p.set(0, 0.008, 0), q.setFromAxisAngle(xAxis, ctl.press), one.setScalar(1)).premultiply(W); for (const k of P.toggleLever) k.setMatrixAt(nt, m);
        nt++;
      }
    }
    const flush = (list: THREE.InstancedMesh[], n: number) => { for (const k of list) { k.count = n; k.instanceMatrix.needsUpdate = true; } };
    flush(P.knob, nk); flush(P.button, nb); flush([P.buttonCap], nb); flush(P.toggleBase, nt); flush(P.toggleLever, nt);
    P.buttonCap.instanceColor!.needsUpdate = true;
  }

  // ------------------------------------------------------------- printing
  private paint(c: Console): void {
    const s = c.slot!, g = s.ctx, k = this.ppm, w = WIDTH[c.size] * k, h = DEPTH * k, def = c.target.def;
    g.setTransform(s.scale, 0, 0, s.scale, 0, 0); g.textBaseline = 'alphabetic';
    // instrument panel: near-black crackle enamel with a fine engraved frame
    g.fillStyle = '#14161a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6d5a34'; g.lineWidth = 2; g.strokeRect(PLAQUE * k + 8, 8, w - PLAQUE * k - 16, h - 16);
    // plaque
    const pw = PLAQUE * k; g.fillStyle = '#ece3cd'; g.fillRect(0, 0, pw, h);
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(120,90,40,0.10)'); grad.addColorStop(0.2, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(120,90,40,0.14)'); g.fillStyle = grad; g.fillRect(0, 0, pw, h);
    g.strokeStyle = '#8a6c34'; g.lineWidth = 2; g.strokeRect(9, 9, pw - 18, h - 18); g.lineWidth = 1; g.strokeRect(14, 14, pw - 28, h - 28);
    const pad = 28, tw = pw - pad * 2; let y = pad + 26;
    g.fillStyle = '#120c05'; g.textAlign = 'left';
    const title = t(def.title); let ts = 46;
    const fit = (): string[] => { g.font = `700 ${ts}px ${FONTS.serif}`; return wrap(g, title, tw); };
    let tl = fit(); while ((tl.length > 2 || tl.some((l) => g.measureText(l).width > tw)) && ts > 24) { ts -= 2; tl = fit(); }
    for (const l of tl) { g.fillText(l, pad, y + 4); y += ts * 0.98; }
    const cat = CATEGORY[def.category]; y += 2;
    g.fillStyle = cat.color; g.beginPath(); g.arc(pad + 7, y - 6, 7, 0, 7); g.fill();
    g.font = `700 22px ${FONTS.sans}`; g.fillText(t(cat.name), pad + 22, y + 1); y += 14;
    g.strokeStyle = '#b89a5e'; g.beginPath(); g.moveTo(pad, y); g.lineTo(pw - pad, y); g.stroke(); y += 12;
    // body text, paged
    const tabH = 0.05 * k, bottom = h - tabH - 22, card = def.card, tab = TABS[c.tab].key;
    const blocks: { head?: string; text: string; mono?: boolean }[] = tab === 'about' ? [{ text: t(card.summary) }] : tab === 'try' ? [{ head: t(L('Что можно менять', 'What you can change')), text: t(card.change) }, { head: t(L('За чем следить', 'What to watch')), text: t(card.observe) }] : tab === 'math' ? [{ text: card.math ? t(card.math) : t(L('Здесь формулы не нужны: всё видно глазами.', 'No formula is needed here: look and see.')), mono: true }] : [{ text: t(card.limits) }];
    let fs = tab === 'about' ? 35 : tab === 'math' ? 27 : 30;
    type Line = { s: string; font: string; color: string; dy: number };
    const layout = (): Line[] => {
      const out: Line[] = [];
      for (const b of blocks) {
        if (b.head) out.push({ s: b.head, font: `700 24px ${FONTS.sans}`, color: '#7a4a10', dy: 31 });
        const font = b.mono ? `600 ${fs - 4}px ${FONTS.mono}` : `700 ${fs}px ${FONTS.serif}`; g.font = font;
        for (const para of b.text.split('\n')) for (const l of wrap(g, para, tw)) out.push({ s: l, font, color: '#120c05', dy: b.mono ? fs * 1.12 : fs * 1.06 });
        out.push({ s: '', font, color: '', dy: 10 });
      }
      return out;
    };
    const total = (ls: Line[]) => ls.reduce((a, l) => a + l.dy, 0);
    let lines = layout(); while (total(lines) > bottom - y && fs > 25) { fs--; lines = layout(); }
    const pages: Line[][] = [[]]; let acc = 0;
    for (const l of lines) { if (acc + l.dy > bottom - y) { pages.push([]); acc = 0; } pages[pages.length - 1].push(l); acc += l.dy; }
    const full = pages.filter((p) => p.some((l) => l.s)); const page = full.length ? ((c.page % full.length) + full.length) % full.length : 0;
    let yy = y + 14; for (const l of full[page] ?? []) { g.font = l.font; g.fillStyle = l.color; g.fillText(l.s, pad, yy + 8); yy += l.dy; }
    if (full.length > 1) { g.font = `600 17px ${FONTS.sans}`; g.fillStyle = '#8a5a1c'; g.textAlign = 'right'; g.fillText(`${page + 1} / ${full.length}`, pw - pad, bottom + 8); }
    // tabs
    g.textAlign = 'center';
    TABS.forEach((tb, i) => {
      const bw = (pw - 28) / 4, x = 14 + bw * i, on = i === c.tab;
      g.fillStyle = on ? '#3a2a17' : '#d8c9a4'; g.fillRect(x + 2, h - tabH - 12, bw - 4, tabH - 2);
      g.fillStyle = on ? '#f0dfb4' : '#4a3820'; g.font = `700 22px ${FONTS.sans}`; g.fillText(t(tb.name), x + bw / 2, h - tabH / 2 - 7);
    });
    // controls
    for (const ctl of c.controls) this.paintControl(g, c, ctl, (ctl.x + WIDTH[c.size] / 2) * k, (ctl.y + DEPTH / 2) * k);
    if (def.transport !== false) { const yl = h - 0.128 * k; g.strokeStyle = '#4b4030'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(pw + 22, yl); g.lineTo(w - 22, yl); g.stroke(); }
    s.tex.needsUpdate = true;
  }

  private paintControl(g: CanvasRenderingContext2D, c: Console, ctl: Control, x: number, y: number): void {
    const k = this.ppm, d = ctl.def, small = ctl.small, R = (small ? 0.031 : 0.037) * k;
    g.textAlign = 'center';
    if (ctl.kind === 'knob') {
      const n = d.type === 'enum' ? d.options.length - 1 : 10, a0 = Math.PI * 0.75;
      g.strokeStyle = '#cbb681'; g.lineWidth = 2;
      for (let i = 0; i <= n; i++) { const a = a0 + (SWEEP * i) / Math.max(1, n), major = d.type === 'enum' || i % 5 === 0; g.beginPath(); g.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); g.lineTo(x + Math.cos(a) * (R + (major ? 9 : 5)), y + Math.sin(a) * (R + (major ? 9 : 5))); g.stroke(); }
      // lit arc up to the current value
      g.strokeStyle = '#ffb24a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R - 3, a0, a0 + SWEEP * this.unitOf(c, ctl)); g.stroke();
    }
    const labelY = y - R - (small ? 10 : 16), maxW = (small ? 0.1 : CELL_W * 0.98) * k;
    let fs = small ? 21 : 25; const label = ctl.key === '$pause' && c.target.paused ? t(L('Пуск', 'Play')) : t(d.label);
    g.fillStyle = '#e9d8a9';
    let ls: string[]; do { g.font = `700 ${fs}px ${FONTS.sans}`; ls = small ? [label] : wrap(g, label, maxW); fs--; } while (fs > 12 && (ls.length > 2 || ls.some((l) => g.measureText(l).width > maxW)));
    ls.forEach((l, i) => g.fillText(l, x, labelY - (ls.length - 1 - i) * (fs + 1)));
    if (small && ctl.kind !== 'knob') return;
    // value read-out
    let v = '';
    if (d.type === 'number') { const val = ctl.key === '$speed' ? c.target.speed : c.target.params.num(ctl.key); v = `${formatNumber(d, val)}${d.unit ? ' ' + t(d.unit) : ''}`; }
    else if (d.type === 'enum') v = t(d.options.find((o) => o.value === c.target.params.str(ctl.key))?.label);
    else if (d.type === 'bool') v = c.target.params.bool(ctl.key) ? t(L('вкл', 'on')) : t(L('выкл', 'off'));
    if (!v) return;
    const by = y + R + (small ? -3 : 6); let vs = small ? 19 : 23;
    do { g.font = `600 ${vs}px ${d.type === 'enum' ? FONTS.sans : FONTS.mono}`; vs--; } while (vs > 10 && g.measureText(v).width > maxW - 12);
    const bw = Math.min(maxW, Math.max(g.measureText(v).width + 14, small ? 40 : 64));
    g.fillStyle = '#050608'; g.fillRect(x - bw / 2, by, bw, 24); g.strokeStyle = '#5a4a2a'; g.lineWidth = 1; g.strokeRect(x - bw / 2, by, bw, 24);
    g.fillStyle = d.type === 'bool' && !c.target.params.bool(ctl.key) ? '#8c7a50' : '#ffb24a'; g.fillText(v, x, by + 18);
  }
}

export function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of text.split(' ')) { const n = line ? `${line} ${w}` : w; if (line && g.measureText(n).width > width) { out.push(line); line = w; } else line = n; }
  out.push(line); return out;
}
