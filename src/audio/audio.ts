/** All sound is synthesised: no samples are shipped. */
import * as THREE from 'three/webgpu';
import { settings } from '../settings/settings';
import { HALLS, hallAt } from '../environment/plan';

export type MachineKind = 'hum' | 'tick' | 'water' | 'spark' | 'motor' | 'crystal' | 'air' | 'deep';
export interface Voice { setLevel(v: number): void; setPitch(v: number): void; stop(): void }
interface Live { kind: MachineKind; gain: number; pitch: number; obj: THREE.Object3D; level: number; nodes: { out: GainNode; pan: PannerNode; stop: () => void; tune: (p: number) => void } | null }

const NULL_VOICE: Voice = { setLevel() {}, setPitch() {}, stop() {} };

export class AudioEngine {
  private ac: AudioContext | null = null;
  private master!: GainNode; private fx!: GainNode; private music!: GainNode; private room!: ConvolverNode; private roomSend!: GainNode;
  private noise!: AudioBuffer;
  private live = new Set<Live>();
  private musicTimer = 0;
  private chord = 0;
  private static VOICES = 9;

  /** Must be called from a user gesture. */
  start(): void {
    if (this.ac) { void this.ac.resume(); return; }
    let ac: AudioContext;
    try { ac = this.ac = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    this.master = ac.createGain();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(ac.destination);
    this.fx = ac.createGain(); this.music = ac.createGain(); this.roomSend = ac.createGain(); this.roomSend.gain.value = 0.35;
    this.room = ac.createConvolver(); this.room.buffer = this.impulse(2.6, 2.4);
    this.fx.connect(this.master); this.music.connect(this.master);
    this.fx.connect(this.roomSend); this.music.connect(this.roomSend); this.roomSend.connect(this.room).connect(this.master);
    this.noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ventilation(); this.applyVolumes();
    settings.events.on('change', (k) => { if (k.startsWith('vol')) this.applyVolumes(); });
  }
  get running(): boolean { return this.ac?.state === 'running'; }
  get context(): AudioContext | null { return this.ac; }
  get fxBus(): GainNode | null { return this.ac ? this.fx : null; }
  suspend(on: boolean): void { if (this.ac) void (on ? this.ac.suspend() : this.ac.resume()); }
  private applyVolumes(): void {
    if (!this.ac) return; const t = this.ac.currentTime;
    this.master.gain.setTargetAtTime(settings.get('volMaster'), t, 0.1); this.music.gain.setTargetAtTime(settings.get('volMusic') * 0.5, t, 0.4); this.fx.gain.setTargetAtTime(settings.get('volFx'), t, 0.1);
  }
  /** Exponentially decaying noise with early reflections: a stone hall. */
  private impulse(seconds: number, decay: number): AudioBuffer {
    const ac = this.ac!, n = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n, w = (Math.random() * 2 - 1) * Math.pow(1 - t, decay * 1.6); lp += (w - lp) * (0.65 - 0.5 * t); d[i] = lp * 0.6; }
      for (let k = 0; k < 9; k++) { const at = Math.floor(ac.sampleRate * (0.011 + 0.013 * k + Math.random() * 0.008)); if (at < n) d[at] += (Math.random() > 0.5 ? 1 : -1) * 0.5 * Math.pow(0.8, k); }
    }
    return b;
  }
  private ventilation(): void {
    const ac = this.ac!, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 210; f.Q.value = 0.4; g.gain.value = 0.035;
    lfo.frequency.value = 0.07; lg.gain.value = 60; lfo.connect(lg).connect(f.frequency); lfo.start();
    s.connect(f).connect(g).connect(this.fx); s.start();
  }
  private panner(p: THREE.Vector3, ref = 1.2, roll = 1.4): PannerNode {
    const n = this.ac!.createPanner(); n.panningModel = 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = ref; n.rolloffFactor = roll; n.maxDistance = 40;
    n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; return n;
  }

  /** Short pitched blip or noise burst at a world position. */
  blip(p: THREE.Vector3, o: { freq?: number; dur?: number; gain?: number; type?: OscillatorType; noise?: boolean; q?: number; slide?: number } = {}): void {
    const ac = this.ac; if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime, g = ac.createGain(), dur = o.dur ?? 0.05, pan = this.panner(p);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain ?? 0.2, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (o.noise) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4; f.type = 'bandpass'; f.frequency.value = o.freq ?? 1800; f.Q.value = o.q ?? 1.2; s.connect(f).connect(g); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05); }
    else { const s = ac.createOscillator(); s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(o.freq ?? 600, t); if (o.slide) s.frequency.exponentialRampToValueAtTime((o.freq ?? 600) * o.slide, t + dur); s.connect(g); s.start(t); s.stop(t + dur + 0.05); }
    g.connect(pan).connect(this.fx); setTimeout(() => pan.disconnect(), (dur + 0.3) * 1000);
  }
  ui(kind: 'click' | 'tick' | 'switch', p: THREE.Vector3): void {
    if (kind === 'tick') this.blip(p, { freq: 3400, dur: 0.012, gain: 0.05, noise: true, q: 4 });
    else if (kind === 'click') { this.blip(p, { freq: 1500, dur: 0.03, gain: 0.35, noise: true, q: 2 }); this.blip(p, { freq: 190, dur: 0.05, gain: 0.12 }); }
    else { this.blip(p, { freq: 2300, dur: 0.02, gain: 0.4, noise: true, q: 3 }); this.blip(p, { freq: 320, dur: 0.04, gain: 0.12, type: 'triangle' }); }
  }
  footstep(p: THREE.Vector3, speed: number): void {
    const floor = hallAt(p.x, p.y, p.z)?.floor ?? 'stone', g = 0.1 + Math.min(0.12, speed * 0.02), v = 0.9 + Math.random() * 0.2;
    if (floor === 'stone') { this.blip(p, { freq: 2100 * v, dur: 0.05, gain: g, noise: true, q: 1 }); this.blip(p, { freq: 130 * v, dur: 0.07, gain: g * 0.9 }); }
    else if (floor === 'wood') { this.blip(p, { freq: 620 * v, dur: 0.07, gain: g * 1.2, noise: true, q: 1.5 }); this.blip(p, { freq: 92 * v, dur: 0.1, gain: g * 1.5 }); }
    else if (floor === 'metal') { this.blip(p, { freq: 1200 * v, dur: 0.16, gain: g * 0.7, type: 'triangle' }); this.blip(p, { freq: 2900 * v, dur: 0.05, gain: g, noise: true, q: 3 }); }
    else this.blip(p, { freq: 380 * v, dur: 0.07, gain: g * 0.6, noise: true, q: 0.7 });
  }

  /** Continuous sound of an installation; only the closest few are really synthesised. */
  machine(s: { kind: MachineKind; gain?: number; pitch?: number }, obj: THREE.Object3D): Voice {
    const l: Live = { kind: s.kind, gain: s.gain ?? 1, pitch: s.pitch ?? 1, obj, level: 1, nodes: null };
    this.live.add(l);
    return { setLevel: (v) => { l.level = v; }, setPitch: (v) => { l.pitch = v; l.nodes?.tune(v); }, stop: () => { l.nodes?.stop(); this.live.delete(l); } };
  }
  private synth(l: Live): NonNullable<Live['nodes']> {
    const ac = this.ac!, out = ac.createGain(), pan = this.panner(l.obj.getWorldPosition(new THREE.Vector3())), stops: AudioScheduledSourceNode[] = [], tunes: ((p: number) => void)[] = [];
    out.gain.value = 0; out.connect(pan).connect(this.fx);
    const osc = (type: OscillatorType, f: number, g: number, dest: AudioNode = out) => { const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = f * l.pitch; a.gain.value = g; o.connect(a).connect(dest); o.start(); stops.push(o); tunes.push((p) => o.frequency.setTargetAtTime(f * p, ac.currentTime, 0.05)); return { o, a }; };
    const nz = (type: BiquadFilterType, f: number, q: number, g: number) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.value = g; s.connect(b).connect(a).connect(out); s.start(0, Math.random() * 2); stops.push(s); return { b, a }; };
    const lfo = (f: number, depth: number, target: AudioParam, type: OscillatorType = 'sine') => { const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = f; a.gain.value = depth; o.connect(a).connect(target); o.start(); stops.push(o); };
    switch (l.kind) {
      case 'hum': osc('sine', 100, 0.1); osc('triangle', 200, 0.035); { const h = osc('sine', 50, 0.12); lfo(0.3, 0.02, h.a.gain); } break;
      case 'deep': osc('sine', 41, 0.28); osc('sine', 61.7, 0.12); { const h = nz('lowpass', 130, 0.8, 0.25); lfo(0.09, 70, h.b.frequency); } break;
      case 'motor': { const a = osc('sawtooth', 62, 0.02); lfo(11, 0.006, a.a.gain); nz('bandpass', 900, 2, 0.025); osc('sine', 124, 0.05); } break;
      case 'water': { const a = nz('bandpass', 700, 0.8, 0.09); lfo(0.43, 260, a.b.frequency); const b = nz('bandpass', 1900, 3, 0.035); lfo(0.71, 700, b.b.frequency); } break;
      case 'spark': { const a = nz('highpass', 3800, 0.7, 0.012); lfo(37, 0.012, a.a.gain, 'square'); osc('sawtooth', 100, 0.012); } break;
      case 'crystal': for (const [f, g] of [[528, 0.03], [792, 0.018], [1188.6, 0.01], [264, 0.03]]) { const h = osc('sine', f, g); lfo(0.07 + f / 9000, g * 0.8, h.a.gain); } break;
      case 'air': { const a = nz('bandpass', 420, 0.6, 0.12); lfo(0.13, 160, a.b.frequency); } break;
      case 'tick': { const t = () => { if (!l.nodes) return; this.blip(l.obj.getWorldPosition(new THREE.Vector3()), { freq: 2600, dur: 0.014, gain: 0.12 * l.level * l.gain, noise: true, q: 5 }); }; const id = setInterval(t, 500); return { out, pan, stop: () => { clearInterval(id); pan.disconnect(); }, tune: () => {} }; }
    }
    return { out, pan, tune: (p) => tunes.forEach((f) => f(p)), stop: () => { out.gain.setTargetAtTime(0, ac.currentTime, 0.15); setTimeout(() => { stops.forEach((s) => s.stop()); pan.disconnect(); }, 700); } };
  }

  update(camera: THREE.PerspectiveCamera, dt: number): void {
    const ac = this.ac; if (!ac || ac.state !== 'running') return;
    const L = ac.listener, e = camera.matrixWorld.elements, t = ac.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(e[12], t, 0.02); L.positionY.setTargetAtTime(e[13], t, 0.02); L.positionZ.setTargetAtTime(e[14], t, 0.02);
      L.forwardX.setTargetAtTime(-e[8], t, 0.02); L.forwardY.setTargetAtTime(-e[9], t, 0.02); L.forwardZ.setTargetAtTime(-e[10], t, 0.02);
      L.upX.setTargetAtTime(e[4], t, 0.02); L.upY.setTargetAtTime(e[5], t, 0.02); L.upZ.setTargetAtTime(e[6], t, 0.02);
    }
    const eye = new THREE.Vector3(e[12], e[13], e[14]), p = new THREE.Vector3();
    const order = [...this.live].map((l) => ({ l, d: p.setFromMatrixPosition(l.obj.matrixWorld).distanceTo(eye) })).sort((a, b) => a.d - b.d);
    order.forEach(({ l, d }, i) => {
      const on = i < AudioEngine.VOICES && d < 16 && l.obj.visible;
      if (on && !l.nodes) l.nodes = this.synth(l);
      else if (!on && l.nodes) { l.nodes.stop(); l.nodes = null; }
      if (l.nodes) l.nodes.out.gain.setTargetAtTime(l.level * l.gain * 0.8, t, 0.2);
    });
    // The hall size sets the amount of reverberation.
    const h = hallAt(eye.x, eye.y, eye.z) ?? HALLS[0], vol = (h.max[0] - h.min[0]) * (h.max[1] - h.min[1]) * (h.max[2] - h.min[2]);
    this.roomSend.gain.setTargetAtTime(0.12 + Math.min(0.5, vol / 22000), t, 0.6);
    this.musicTimer -= dt; if (this.musicTimer <= 0 && settings.get('volMusic') > 0.01) this.musicTimer = this.phrase();
  }

  /** Slow generative pads over a just-intoned lydian mode. */
  private phrase(): number {
    const ac = this.ac!, t = ac.currentTime, base = 110, scale = [1, 9 / 8, 5 / 4, 45 / 32, 3 / 2, 5 / 3, 15 / 8];
    const chords = [[0, 4, 8, 9], [3, 5, 7, 11], [5, 7, 9, 12], [1, 4, 8, 10], [4, 6, 8, 11]];
    this.chord = (this.chord + 1 + Math.floor(Math.random() * 3)) % chords.length;
    const f = (n: number) => base * scale[((n % 7) + 7) % 7] * 2 ** Math.floor(n / 7), dur = 11 + Math.random() * 6;
    const voice = (freq: number, at: number, len: number, g: number, type: OscillatorType, pan: number) => {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), a = ac.createGain(), lp = ac.createBiquadFilter(), sp = ac.createStereoPanner();
      o.type = type; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 1.003; lp.type = 'lowpass'; lp.frequency.value = Math.min(2400, freq * 3); sp.pan.value = pan;
      a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + len * 0.4); a.gain.linearRampToValueAtTime(0, at + len);
      o.connect(lp); o2.connect(lp); lp.connect(a).connect(sp).connect(this.music); o.start(at); o2.start(at); o.stop(at + len + 0.1); o2.stop(at + len + 0.1);
    };
    chords[this.chord].forEach((n, i) => voice(f(n), t + i * 0.7 + Math.random(), dur + 3, 0.05, i ? 'triangle' : 'sine', (i - 1.5) * 0.35));
    voice(f(chords[this.chord][0]) / 2, t, dur + 4, 0.09, 'sine', 0);
    const bells = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < bells; i++) {
      const at = t + 1.5 + Math.random() * (dur - 2), n = chords[this.chord][Math.floor(Math.random() * 4)] + 14, o = ac.createOscillator(), a = ac.createGain(), sp = ac.createStereoPanner();
      o.frequency.value = f(n); sp.pan.value = Math.random() * 1.6 - 0.8; a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(0.035, at + 0.02); a.gain.exponentialRampToValueAtTime(0.0001, at + 4.5);
      o.connect(a).connect(sp).connect(this.music); o.start(at); o.stop(at + 4.6);
    }
    return dur;
  }
}
export { NULL_VOICE };
