import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import { settings } from '../../settings/settings';
import { blackbody } from '../../visual/color';
import { LINKS } from './starcat';
import { FROM_EQ, TO_EQ, milkyWay, starSet, turnSky } from './sky';

const { attribute, uniform, vec2, vec3, vec4, float, abs, min, max, normalize, cross, select, sign, length, exp, mix, smoothstep, varying, positionLocal, cameraProjectionMatrix, modelViewMatrix, viewportSize, fract, fwidth, atan, asin } = TSL;
/** Inner faces of the hall minus 4 cm, in exhibit coordinates (origin on the floor at z = -17). */
const X = 13.71, Z = 6.71, TOP = 15.93, LOW = 1.7, EYE = new THREE.Vector3(0, 3.2, 0.5);
const BAND0 = 5.36, BAND1 = 6.96, DOOR = { z: 0.5, r: 1.86, h: 4.36 }, ARCH = { r: 4.66, h: 9.78 };
import type { ModelKit } from '../../geometry/kit';

type P3 = [number, number, number];

/** Star dome painted on the flat walls: every star sits where its ray from the middle of the hall meets the wall. */
export class Planetarium extends Experiment {
  private at = uniform(EYE);
  constructor() {
    super({ id: 'planetarium', wing: 'cosmos', title: L('Звёздное небо', 'The sky'), category: 'simplified', hidden: true, console: false, spot: 0, size: { w: 27, d: 13, h: 15.8 },
      card: { summary: L('Небо над музеем 20 декабря. Яркие звёзды стоят на своих настоящих местах, слабые рассыпаны по закону их настоящего распределения.', 'The sky above the museum on 20 December. Bright stars are in their true places, faint ones follow the true statistics.'), change: L('Час суток.', 'The hour.'), observe: L('Небо поворачивается вокруг Полярной звезды.', 'The sky turns around the Pole Star.'), limits: L('Слабые звёзды случайны.', 'Faint stars are random.') }, params: {} });
  }

  /** Point of the box hit by direction d from the middle of the hall, and the outward axis of the wall. */
  private hit(d: N): { p: N; n: N } {
    const c = this.at, s = sign(d), far = vec3(s.x.mul(X), select(d.y.greaterThan(0), float(TOP), float(-0.5)), s.z.mul(Z)), t = far.sub(c).div(select(abs(d).lessThan(1e-5), vec3(1e-5), d)).toVar(), m = min(t.x, min(t.y, t.z)).toVar();
    return { p: c.add(d.mul(m)).toVar(), n: select(t.x.lessThanEqual(m), vec3(s.x, 0, 0), select(t.y.lessThanEqual(m), vec3(0, s.y, 0), vec3(0, 0, s.z))).toVar() };
  }
  /** 1 where the sky is painted, 0 over doors, panelling and the frieze. */
  private open(p: N, n: N): N {
    const arch = (u: N, y: N, r: number, h: number) => length(vec2(u, max(y.sub(h - r), 0))).lessThan(r);
    const side = abs(n.x).greaterThan(0.5), bad = p.y.lessThan(LOW + 0.04).or(side.and(p.y.greaterThan(BAND0 - 0.05)).and(p.y.lessThan(BAND1 + 0.05))).or(side.and(arch(p.z.sub(DOOR.z), p.y, DOOR.r + 0.05, DOOR.h + 0.05))).or(n.z.greaterThan(0.5).and(arch(p.x, p.y, ARCH.r + 0.05, ARCH.h + 0.05)));
    return select(bad, float(0), float(1));
  }

  protected build(): void { turnSky(settings.get('timeOfDay')); this.panels(); this.frieze(); this.stars(); this.figures(); }

  private panels(): void {
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.85, specularIntensity: 0 });
    const d = normalize(TO_EQ.mul(normalize(positionLocal.sub(this.at)))).toVar(), ra = atan(d.y, d.x), dec = asin(d.z.clamp(-1, 1));
    const line = (v: N, n: number, wide: number) => { const q = v.mul(n), w = max(fwidth(q), 1e-5), fade = smoothstep(0.35, 0.08, w); return smoothstep(w.mul(wide).add(0.0011), w.mul(wide * 0.3), abs(fract(q.sub(0.5)).sub(0.5))).mul(fade); };
    const hours = line(ra.div(Math.PI * 2), 12, 0.9).mul(smoothstep(1.46, 1.38, abs(dec))), circles = line(dec.div(Math.PI), 9, 0.9), ring = hours.add(circles).clamp(0, 1);
    // finely divided scales along the celestial equator and the ecliptic
    const tick = (a: N, b: N) => line(a.div(Math.PI * 2), 144, 0.8).mul(smoothstep(0.013, 0.011, abs(b)));
    const se = Math.sin(0.4091), ce = Math.cos(0.4091), ecb = asin(d.z.mul(ce).sub(d.y.mul(se))), ecw = max(fwidth(ecb), 1e-5), ecline = smoothstep(ecw.mul(1.2).add(0.0012), ecw.mul(0.3), abs(ecb)), ecla = atan(d.y.mul(ce).add(d.z.mul(se)), d.x);
    const metal = ring.mul(0.3).add(tick(ra, dec)).add(ecline.mul(0.8)).add(tick(ecla, ecb).mul(0.8)).clamp(0, 1), brass = vec3(0.62, 0.4, 0.16);
    m.colorNode = mix(vec3(0.0045, 0.0062, 0.0125), brass, metal.mul(0.6)); m.metalnessNode = metal; m.roughnessNode = mix(float(0.9), float(0.42), metal);
    m.emissiveNode = milkyWay(this.ctx.renderer, d).mul(vec3(0.1, 0.105, 0.125)).add(vec3(0.0016, 0.0024, 0.0055)).add(brass.mul(metal).mul(0.022)).mul(GLOW);
    const add = (shape: THREE.Shape, place: (x: number, y: number) => P3, flip: boolean) => {
      const g = new THREE.ShapeGeometry(shape, 24), p = g.attributes.position, q = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); p.setXYZ(i, ...place(q.x, q.y)); }
      if (flip) { const ix = g.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'sky-panel'; this.add(mesh);
    };
    const rect = (a: number, b: number, c: number, e: number) => new THREE.Shape([[a, b], [c, b], [c, e], [a, e]].map((q) => new THREE.Vector2(q[0], q[1])));
    const notch = (x0: number, x1: number, y0: number, y1: number, at: number, r: number, h: number) => { const s = new THREE.Shape(); s.moveTo(x0, y0); s.lineTo(at - r, y0); s.lineTo(at - r, h - r); s.absarc(at, h - r, r, Math.PI, 0, true); s.lineTo(at + r, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath(); return s; };
    const top = 15.8;
    add(rect(-X, LOW, X, top), (x, y) => [x, y, -Z], false);
    add(notch(-X, X, LOW, top, 0, ARCH.r, ARCH.h), (x, y) => [x, y, Z], true);
    add(rect(-X, -Z, X, Z), (x, y) => [x, TOP, y], false);
    for (const s of [-1, 1]) { add(notch(-Z, Z, LOW, BAND0, DOOR.z, DOOR.r, DOOR.h), (u, y) => [s * X, y, u], s < 0); add(rect(-Z, BAND1, Z, top), (u, y) => [s * X, y, u], s < 0); }
  }

  /** Brass mouldings around the painted sky and a frieze with the names of those who drew the map. */
  private frieze(): void {
    const k = this.kit(), names = ['ΑΡΙΣΤΑΡΧΟΣ', 'COPERNICUS', 'KEPLER', 'GALILEO', 'NEWTON', 'EINSTEIN'], mid = (BAND0 + BAND1) / 2;
    for (const s of [-1, 1]) {
      const q = k.at(s * 13.75, 0, 0, 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0), dz = s < 0 ? -DOOR.z : DOOR.z;
      q.box('enamelBlack', 13.5, BAND1 - BAND0, 0.11, [0, mid, 0.055], { bevel: 0.004 });
      for (const y of [BAND0, BAND0 + 0.13, BAND1 - 0.13, BAND1]) q.box('brass', 13.5, y === BAND0 || y === BAND1 ? 0.05 : 0.012, 0.05, [0, y, 0.105], { bevel: 0.006 });
      for (let i = 0; i < 3; i++) q.label(names[(s < 0 ? 0 : 3) + i], [(i - 1) * 4.3, mid, 0.113], 0.5, { font: 'serif', weight: 600, color: '#d9b36a' });
      for (const x of [-6.2, -2.15, 2.15, 6.2]) {
        q.cyl('brass', 0.16, 0.02, [x, mid, 0.12], { r: [Math.PI / 2, 0, 0], seg: 32 });
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.27 : 0.36; q.rod('brass', [x + Math.cos(a) * 0.17, mid + Math.sin(a) * 0.17, 0.118], [x + Math.cos(a) * r, mid + Math.sin(a) * r, 0.118], 0.007, 6); }
      }
      const pts: P3[] = [[dz - DOOR.r, LOW, 0.05]]; for (let i = 0; i <= 28; i++) { const a = Math.PI - (i / 28) * Math.PI; pts.push([dz + Math.cos(a) * DOOR.r, DOOR.h - DOOR.r + Math.sin(a) * DOOR.r, 0.05]); }
      pts.push([dz + DOOR.r, LOW, 0.05]); q.tube('brass', pts, 0.018, { sides: 8 });
      q.box('enamelBlack', 13.5, 0.34, 0.3, [0, 13.15, 0.15], { bevel: 0.02 }); for (const y of [12.98, 13.32]) q.box('brass', 13.5, 0.03, 0.33, [0, y, 0.165], { bevel: 0.008 }); // hides the edge of the wing roof
      for (const e of [-1, 1]) q.box('brass', 0.03, 15.8 - BAND1, 0.03, [e * 6.72, (15.8 + BAND1) / 2, 0.05], { bevel: 0.006 });
    }
    // rail that closes the joint between the panelling and the sky
    const rail = (q: ModelKit, a: number, b: number): void => { q.box('enamelBlack', b - a, LOW - 1.56, 0.07, [(a + b) / 2, (LOW + 1.6) / 2, 0.035], { bevel: 0.008 }); q.box('brass', b - a, 0.016, 0.085, [(a + b) / 2, LOW + 0.015, 0.0425], { bevel: 0.004 }); };
    for (const s of [-1, 1]) { const q = k.at(s * 13.75, 0, 0, 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0), dz = s < 0 ? -DOOR.z : DOOR.z; rail(q, -6.75, dz - DOOR.r - 0.12); rail(q, dz + DOOR.r + 0.12, 6.75); }
    rail(k.at(0, 0, -6.75), -13.75, 13.75); const south = k.at(0, 0, 6.75, 0, Math.PI, 0); rail(south, -13.75, -ARCH.r - 0.12); rail(south, ARCH.r + 0.12, 13.75);
    const pts: P3[] = [[-ARCH.r, LOW, 6.7]]; for (let i = 0; i <= 48; i++) { const a = Math.PI - (i / 48) * Math.PI; pts.push([Math.cos(a) * ARCH.r, ARCH.h - ARCH.r + Math.sin(a) * ARCH.r, 6.7]); }
    pts.push([ARCH.r, LOW, 6.7]); k.tube('brass', pts, 0.03, { sides: 10 });
    k.noShadow('brass', 'enamelBlack'); this.addKit(k);
  }

  private stars(): void {
    const s = starSet(Math.round(5200 * Math.max(0.6, this.ctx.quality.simScale))), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(s.n * 4), c = new Float32Array(s.n * 3), q = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < s.n; i++) {
      const flux = 10 ** (-0.4 * (s.mag[i] - 2)); a.set([s.dir[i * 3], s.dir[i * 3 + 1], s.dir[i * 3 + 2], 0.0085 + 0.0125 * Math.min(2.8, flux ** 0.4)], i * 4);
      blackbody(s.temp[i], q).lerp(white, 0.25).multiplyScalar(0.5 + 1.15 * Math.min(3.2, flux ** 0.42)).toArray(c, i * 3);
    }
    g.setAttribute('sD', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('sC', new THREE.InstancedBufferAttribute(c, 3)); g.instanceCount = s.n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), A = attribute('sD', 'vec4'), { p, n } = this.hit(FROM_EQ.mul(A.xyz));
    const u = select(abs(n.y).greaterThan(0.5), vec3(1, 0, 0), vec3(0, 1, 0)), v = cross(n, u), vc = modelViewMatrix.mul(vec4(p, 1)), px = vc.z.negate().max(0.05).mul(2).div(cameraProjectionMatrix.element(1).y.mul(viewportSize.y)), want = A.w, r = max(want, px.mul(1.45)).toVar(), ok = this.open(p, n);
    m.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(p.sub(n.mul(0.006)).add(u.mul(positionLocal.x).add(v.mul(positionLocal.y)).mul(r).mul(ok)), 1));
    const w = varying(positionLocal.xy), dd = length(w), k = varying(want.div(r).pow(2));
    m.colorNode = varying(attribute('sC', 'vec3')).mul(exp(dd.mul(dd).mul(-4.2)).sub(0.015).max(0)).mul(k).mul(GLOW).mul(1.9);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'stars'; this.add(mesh);
  }
  private figures(): void {
    const A: number[] = [], B: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), o = new THREE.Vector3();
    for (const [s, e] of LINKS) {
      a.set(...s.dir); b.set(...e.dir);
      const w = a.angleTo(b), gap = Math.min(0.014, w * 0.2) / w, n = Math.max(2, Math.ceil(w / 0.035)), at = (t: number, out: THREE.Vector3) => out.copy(a).multiplyScalar(Math.sin((1 - t) * w)).addScaledVector(b, Math.sin(t * w)).normalize();
      for (let i = 0; i < n; i++) { at(gap + ((1 - 2 * gap) * i) / n, p); at(gap + ((1 - 2 * gap) * (i + 1)) / n, o); A.push(p.x, p.y, p.z); B.push(o.x, o.y, o.z); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('lA', new THREE.InstancedBufferAttribute(new Float32Array(A), 3)); g.setAttribute('lB', new THREE.InstancedBufferAttribute(new Float32Array(B), 3)); g.instanceCount = A.length / 3;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), h = this.hit(FROM_EQ.mul(attribute('lA', 'vec3'))), e = this.hit(FROM_EQ.mul(attribute('lB', 'vec3')));
    const same = select(length(h.n.sub(e.n)).lessThan(0.1), float(1), float(0)), ok = same.mul(this.open(h.p, h.n)).mul(this.open(e.p, e.n)), q = mix(h.p, e.p, positionLocal.x).toVar(), side = normalize(cross(h.n, e.p.sub(h.p)).add(vec3(0, 1e-6, 0)));
    const z = modelViewMatrix.mul(vec4(q, 1)).z.negate().max(0.05), px = z.mul(2).div(cameraProjectionMatrix.element(1).y.mul(viewportSize.y)), want = float(0.0045), w = max(want, px.mul(0.95)).toVar();
    m.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(q.sub(h.n.mul(0.004)).add(side.mul(positionLocal.y).mul(w).mul(ok)), 1));
    const v = varying(positionLocal.y); m.colorNode = vec3(0.85, 0.55, 0.22).mul(exp(v.mul(v).mul(-3))).mul(varying(want.div(w))).mul(0.42).mul(GLOW);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'constellations'; this.add(mesh);
  }
  protected frame(): void { turnSky(settings.get('timeOfDay')); }
}
