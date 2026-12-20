import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { VOICES, partials } from '../../science/shepard';
import { INK, Screen, screenCase } from '../../visual/screen';

const R = 0.3, Y0 = 0.98, STEP = 0.2, N = VOICES * 12, TAU = Math.PI * 2;
const at = (o: number): [number, number, number] => { const a = o * TAU; return [Math.sin(a) * R, Y0 + o * STEP, Math.cos(a) * R]; };

/** A glass tower with a spiral stair of light: the scale climbs for ever and never gets any higher. */
export class Shepard extends Experiment {
  private pos = 0; private beads: THREE.Mesh[] = []; private lamps!: THREE.InstancedMesh; private heat = new Float32Array(N); private screen!: Screen; private nodes: { out: GainNode; pan: PannerNode; v: { o: OscillatorNode; g: GainNode }[] } | null = null; private hold = 0; private quiz = 0; private near = 0;

  constructor() {
    super({
      id: 'endless-scale', wing: 'lounge', title: L('Лестница, которая звучит вечно вверх', 'A stair that sounds upwards for ever'), category: 'exact', size: { w: 1.0, d: 1.0, h: 3.0 }, console: { x: 1.15, z: 0.55, rot: -0.4 }, view: { x: 0, z: 2.7, look: 1.7 }, spot: 0.35, transport: true,
      card: {
        summary: L('Звук всё поднимается и поднимается, но выше не становится. Это невозможная лестница Пенроуза, только для ушей.', 'The sound keeps climbing and climbing, yet never gets higher. It is the impossible Penrose staircase, built for the ears.'),
        change: L('Ступени или плавное скольжение, вверх или вниз, темп. Кнопка «Тритон» сыграет два звука: решите, второй выше или ниже. Спросите соседа, он может ответить наоборот.', 'Steps or a smooth glide, up or down, the pace. The “Tritone” button plays two sounds: decide whether the second is higher or lower. Ask someone else, they may answer the opposite.'),
        observe: L('Следите за бусинами. Каждая поднимается по спирали, наверху тихо гаснет, а внизу так же тихо рождается новая. Через один виток картина в точности повторяется.', 'Watch the beads. Each climbs the spiral, fades out quietly at the top, while a new one is born just as quietly at the bottom. After one turn the picture repeats exactly.'),
        math: L('Звучат сразу 9 октав:\nfᵢ = 27.5 · 2^(i + s) Гц\nГромкость по колоколу:\naᵢ = exp(−(i + s − c)²/(2σ²))\nПри s = 1 всё совпадает с s = 0', 'Nine octaves sound together:\nfᵢ = 27.5 · 2^(i + s) Hz\nLoudness follows a bell:\naᵢ = exp(−(i + s − c)²/(2σ²))\nAt s = 1 all is as at s = 0'),
        limits: L('Звук строится по формуле Роджера Шепарда, подделки нет. Маленькие колонки плохо передают низ, в наушниках обман сильнее.', 'The sound follows the formula of Roger Shepard, nothing is faked. Small speakers lose the low notes; with headphones the illusion is stronger.'),
      },
      params: {
        mode: { type: 'enum', label: L('Движение', 'Motion'), default: 'steps', options: [{ value: 'steps', label: L('ступени', 'steps') }, { value: 'glide', label: L('скольжение', 'glide') }] },
        dir: { type: 'enum', label: L('Куда', 'Direction'), default: 'up', options: [{ value: 'up', label: L('вверх', 'up') }, { value: 'down', label: L('вниз', 'down') }] },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.2, max: 4, default: 1.4, digits: 1 },
        bell: { type: 'number', label: L('Колокол', 'Bell width'), min: 0.4, max: 3, default: 1.25, digits: 2 },
        volume: { type: 'number', label: L('Громкость', 'Volume'), min: 0, max: 1, default: 0.5, digits: 2 },
        tritone: { type: 'action', label: L('Тритон', 'Tritone') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), top = Y0 + VOICES * STEP; k.plinth(0.42, 0.9, [0, 0, 0], { body: 'marbleBlack', top: 'walnutGloss' }); k.collider('cylinder', [0, 1.8, 0], [0.42, 2.0, 0.42]);
    const spiral: [number, number, number][] = []; for (let i = 0; i <= VOICES * 48; i++) spiral.push(at(i / 48)); k.tube('brass', spiral, 0.007, { sides: 8 }); k.rod('steel', [0, 0.9, 0], [0, top + 0.04, 0], 0.016, 20);
    for (let i = 0; i < N; i++) { const p = at(i / 12), a = (i / 12) * TAU, black = [1, 3, 6, 8, 10].includes(i % 12); k.rod('brassDark', [0, p[1], 0], [p[0] * 0.98, p[1], p[2] * 0.98], 0.0026, 6); k.at(0, p[1], 0, 0, a).box(black ? 'enamelBlack' : 'ivory', 0.05, 0.007, black ? 0.11 : 0.15, [0, 0.006, R - (black ? 0.12 : 0.09)], { bevel: 0.002 }); }
    k.lathe('glass', [[0.385, 0.9], [0.385, top + 0.05]], [0, 0, 0], { seg: 72 }); k.noShadow('glass'); k.lathe('brass', [[0.4, 0.9], [0.4, 0.93], [0.38, 0.935]], [0, 0, 0], { seg: 72 }); k.lathe('brass', [[0.39, top + 0.03], [0.405, top + 0.04], [0.405, top + 0.07], [0.33, top + 0.1], [0.12, top + 0.15], [0.05, top + 0.2], [0.02, top + 0.26], [0, top + 0.27]], [0, 0, 0], { seg: 72 });
    screenCase(k, 0.52, 0.26, [0, 0.52, 0.43], [-0.12, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.addKit(k); this.screen = new Screen(0.52, 0.26, 1100, 15); this.screen.mesh.position.set(0, 0.522, 0.448); this.screen.mesh.rotation.x = -0.12; this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const c = new THREE.SphereGeometry(0.011, 14, 10); this.lamps = new THREE.InstancedMesh(c, this.ctx.lib.glow(0xffffff, 2.2), N); this.lamps.frustumCulled = false; const m = new THREE.Matrix4(); for (let i = 0; i < N; i++) { const p = at(i / 12), s = 1.14; m.makeTranslation(p[0] * s, p[1] + 0.006, p[2] * s); this.lamps.setMatrixAt(i, m); this.lamps.setColorAt(i, new THREE.Color(0.02, 0.015, 0.01)); } this.root.add(this.lamps); this.defer(() => c.dispose());
    const b = new THREE.SphereGeometry(0.03, 24, 16); for (let i = 0; i < VOICES; i++) { const e = new THREE.Mesh(b, this.ctx.lib.glow(new THREE.Color().setHSL(0.06 + i * 0.065, 0.85, 0.55).getHex(), 3)); this.root.add(e); this.beads.push(e); } this.defer(() => { b.dispose(); this.mute(); });
    const o = new THREE.Object3D(); o.position.set(0, 1.8, 0); this.root.add(o); this.touch({ object: o, box: new THREE.Box3(new THREE.Vector3(-0.38, -0.8, -0.38), new THREE.Vector3(0.38, 0.95, 0.38)), cursor: 'press', hint: L('Сыграть ступень', 'Play a step'), reach: 3, onPress: () => { this.pos += (this.params.str('dir') === 'up' ? 1 : -1) / 12; this.pos = Math.round(this.pos * 12) / 12; this.hold = 1.2; } });
  }
  private mute(): void { const n = this.nodes; if (!n) return; this.nodes = null; const c = this.ctx.audio.context!; n.out.gain.setTargetAtTime(0, c.currentTime, 0.08); setTimeout(() => { for (const v of n.v) v.o.stop(); n.pan.disconnect(); }, 600); }
  private sound(on: boolean, list: { f: number; a: number }[]): void {
    const A = this.ctx.audio, c = A.context, bus = A.fxBus; if (!c || !bus || c.state !== 'running') return; if (!on) { this.mute(); return; }
    if (!this.nodes) { const out = c.createGain(), pan = c.createPanner(), p = this.root.getWorldPosition(new THREE.Vector3()); pan.refDistance = 1.5; pan.rolloffFactor = 2; pan.positionX.value = p.x; pan.positionY.value = p.y + 1.6; pan.positionZ.value = p.z; out.gain.value = 0; out.connect(pan).connect(bus); this.nodes = { out, pan, v: list.map((x) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = x.f; g.gain.value = 0; o.connect(g).connect(out); o.start(); return { o, g }; }) }; }
    const n = this.nodes, now = c.currentTime; n.out.gain.setTargetAtTime(this.num('volume') * 0.16 * this.near, now, 0.05); list.forEach((x, i) => { const v = n.v[i], jump = x.f < v.o.frequency.value * 0.6 || x.f > v.o.frequency.value * 1.6; if (jump) v.o.frequency.setValueAtTime(x.f, now); else v.o.frequency.setTargetAtTime(x.f, now, 0.012); v.g.gain.setTargetAtTime(x.a, now, 0.03); });
  }
  protected onAction(): void { this.quiz = 2.6; this.hold = 4; this.pos = Math.floor(Math.random() * 12) / 12; }
  protected onParam(_k: string, _v: ParamValue): void { this.hold = 0; }
  protected onReset(): void { this.pos = 0; this.quiz = 0; this.hold = 0; }
  protected tick(dt: number): void {
    if (this.quiz > 0) { const was = this.quiz; this.quiz -= dt; if (was > 1.3 && this.quiz <= 1.3) this.pos += 0.5; return; } if (this.hold > 0) { this.hold -= dt; return; }
    this.pos += ((this.params.str('dir') === 'up' ? 1 : -1) * this.num('pace') * dt) / 12; if (Math.abs(this.pos) > 1e4) this.pos %= 1;
  }
  protected frame(dt: number, i: FrameInfo): void {
    const steps = this.params.str('mode') === 'steps' && this.quiz <= 0 && this.hold <= 0, f = this.pos * 12, p = (steps ? Math.floor(f + 1e-6) : f) / 12, list = partials(p, this.num('bell')), pulse = steps ? Math.min(1, (1 - (f - Math.floor(f))) * 3.2) * Math.min(1, (f - Math.floor(f)) * 14 + 0.15) : 1, gap = this.quiz > 0 && (this.quiz < 0.15 || (this.quiz > 1.3 && this.quiz < 1.5)) ? 0 : 1;
    this.near = THREE.MathUtils.clamp(1.6 - i.distance / 3.4, 0, 1); this.sound(!this.paused && i.tier === 'active' && this.near > 0 && this.num('volume') > 0, list.map((x) => ({ f: x.f, a: x.a * pulse * gap }))); const c = new THREE.Color();
    list.forEach((x, n) => { const q = at(x.octave), b = this.beads[n]; b.position.set(q[0], q[1] + 0.008, q[2]); b.scale.setScalar(0.15 + x.a); }); for (let n = 0; n < N; n++) { const o = n / 12; let a = 0; for (const x of list) if (Math.abs(x.octave - o) < 0.06) a = Math.max(a, x.a); this.heat[n] = Math.max(a, this.heat[n] * Math.exp(-dt * 2.2)); c.setHSL(0.06 + o * 0.065, 0.85, 0.5).multiplyScalar(0.03 + this.heat[n]); this.lamps.setColorAt(n, c); } this.lamps.instanceColor!.needsUpdate = true;
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); const X = (o: number) => w * (0.06 + (0.88 * o) / VOICES), Y = (a: number) => h * (0.84 - 0.6 * a); g.strokeStyle = INK.axis; g.lineWidth = h * 0.007; g.beginPath(); for (let j = 0; j <= 90; j++) { const o = j / 10, d = (o - (VOICES - 1) / 2 - 0.1) / this.num('bell'), y = Y(Math.exp(-0.5 * d * d)); j ? g.lineTo(X(o), y) : g.moveTo(X(o), y); } g.stroke();
      list.forEach((x, n) => { g.fillStyle = `hsl(${22 + n * 23} 85% 60%)`; g.fillRect(X(x.octave) - w * 0.008, Y(x.a), w * 0.016, Y(0) - Y(x.a)); }); g.fillStyle = INK.text; g.textAlign = 'left'; g.font = `500 ${h * 0.085}px Inter, sans-serif`; g.fillText(this.quiz > 0 ? t(L('второй звук выше или ниже?', 'is the second sound higher or lower?')) : t(L('девять октав под одним колоколом', 'nine octaves under one bell')), w * 0.06, h * 0.13); g.font = `500 ${h * 0.07}px Inter, sans-serif`; g.fillStyle = INK.teal; g.fillText('27 Hz', X(0), h * 0.95); g.textAlign = 'right'; g.fillText('14 kHz', X(VOICES), h * 0.95);
    }, i.distance < 5);
  }
}
