/** Composition root: creates every subsystem, streams the exhibits in and runs the frame loop. */
import { viewsSettled } from '../rendering/views';
import { DetailCuller, UNREFLECTED } from '../rendering/detail';
import { Dust } from '../environment/dust';
import { PathTracer } from '../tracer/pathTracer';
import * as THREE from 'three/webgpu';
import { createRenderer, type BackendName } from '../rendering/renderer';
import { GiVolume, RoomEnvironment, installRoomEnvironment } from '../rendering/lightField';
import { ProbeSet } from '../rendering/probes';
import { LightRig } from '../rendering/lights';
import { KeySpots } from '../rendering/keySpots';
import { FastPath, own } from '../rendering/fastpath';
import { GLOW } from '../rendering/adapt';
import { Pipeline } from '../rendering/pipeline';
import { PortalSystem, type Portal } from '../rendering/portals';
import { MaterialLibrary } from '../materials/library';
import { FONTS, LabelAtlas } from '../geometry/labels';
import { Architecture } from '../environment/architecture';
import { Furnishing } from '../environment/furnishing';
import { AtriumFloor } from '../environment/atriumFloor';
import { Landscape } from '../environment/landscape';
import { dayState, giFill, giWeights, type DayState } from '../environment/daylight';
import { HALLS, PLAN, astray, hallAt, type HallSpec } from '../environment/plan';
import { TUNE, type TuneKey } from '../settings/advanced';
import { SCREENS } from '../visual/screen';
import { showContacts } from '../visual/contact';
import { settings, type LampMode, type QualityProfile } from '../settings/settings';
import { Physics } from '../physics/physics';
import { Player } from '../physics/player';
import { Interaction } from '../interaction/interaction';
import { ConsoleSystem } from '../interaction/consoles';
import { ACTIVITY, Scheduler } from '../scheduler/scheduler';
import { ZoneView, cellOf } from '../environment/zones';
import { AudioEngine } from '../audio/audio';
import { Hud } from '../ui/hud';
import { Menu } from '../ui/menu';
import { Reader } from '../ui/reader';
import { DevPanel } from '../ui/dev';
import { PhotoMode } from '../photo/photo';
import { L, setLang, t } from './i18n';
import { Governor } from './adaptive';
import { Profiler } from '../debug/profiler';
import { clearState, loadState, saveState, type SaveFile } from './persistence';
import { loadPlacements } from '../exhibits/registry';
import type { Experiment, ExperimentContext } from '../experiments/experiment';
import type { ExperimentDef } from './types';
import { Group } from '../group/session';
import { GroupUI } from '../group/ui';
import { serverUrl } from '../group/net';
import { Visits } from '../group/visits';

export interface AppEntry { def: ExperimentDef; exp: Experiment; at: [number, number, number]; rot: number; state: 'wait' | 'building' | 'ready' | 'failed'; error?: string }
const tick = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
const SUBS: Partial<Record<HallSpec['id'], ReturnType<typeof L>>> = {
  atrium: L('Тень четырёхмерного тела', 'The shadow of a four-dimensional body'), topology: L('Поверхности с одной стороной и узлы', 'One-sided surfaces and knots'), fourd: L('Многогранники и вращения в 4D', 'Polytopes and rotations in 4D'), optics: L('Линзы, лазеры, интерференция', 'Lenses, lasers, interference'), quantum: L('Вероятности по одной частице', 'Probability, one particle at a time'), illusions: L('Обойдите каждый предмет кругом', 'Walk round every object'), noneuclid: L('Здесь прямые ведут себя иначе', 'Straight lines behave differently here'), chaos: L('Одинаковое начало, разный конец', 'Same beginning, different ending'), fractals: L('Бесконечная детализация', 'Endless detail'), cosmos: L('Гравитация и свет', 'Gravity and light'), waves: L('Вода, звук, магниты', 'Water, sound, magnets'), mathart: L('Красота, которую можно вычислить', 'Beauty that can be computed'),
};

const _safe = new THREE.Vector3(), _pick = new THREE.Vector3(), _at = new THREE.Vector3();
export class App {
  renderer!: THREE.WebGPURenderer;
  backend!: BackendName;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.05, 6000);
  lib!: MaterialLibrary; atlas!: LabelAtlas; gi!: GiVolume; env!: RoomEnvironment; arch!: Architecture; furniture!: Furnishing; floor!: AtriumFloor; land!: Landscape; rig!: LightRig; keys!: KeySpots;
  probes!: ProbeSet; pipe!: Pipeline; portals!: PortalSystem; physics!: Physics; player!: Player; interaction!: Interaction; consoles!: ConsoleSystem; scheduler!: Scheduler;
  readonly audio = new AudioEngine();
  hud!: Hud; menu!: Menu; dev!: DevPanel; reader!: Reader; photo!: PhotoMode;
  /** Progressive path tracing for stills; WebGPU only. */
  tracer: PathTracer | null = null;
  readonly detail = new DetailCuller();
  /** Every installation of the museum, also those left out by `solo=`. */
  readonly catalogue: ExperimentDef[] = [];
  /** Draw submission: what did not change is drawn with the buffers it already has. */
  fast!: FastPath;
  private readonly floorSight = new ZoneView(); private readonly mirrored = new WeakSet<THREE.Camera>(); private readonly eye = new THREE.Vector3(); private retake = 0; private held: AppEntry['exp'] | null = null; private heldFor = 0;
  private dust: Dust | null = null; private dustTime = 0;
  readonly governor = new Governor();
  readonly entries: AppEntry[] = [];
  hall: HallSpec | null = null;
  /** Group sessions; null when no group server is configured, then the museum never touches the network. */
  group: Group | null = null; groupUI: GroupUI | null = null; visits: Visits | null = null;
  day!: DayState;
  readonly profiler = new Profiler(this);
  readonly frameStats = { calls: 0, tris: 0, compute: 0, cpu: 0 };
  /** Per-frame hooks of the environment (dust, clocks and the like). */
  readonly updaters: ((dt: number, time: number) => void)[] = [];
  private ctx!: ExperimentContext;
  private save!: SaveFile;
  private keysDown = new Set<string>();
  private mouse = new THREE.Vector2();
  private locked = false; private rmb = false; private fine = false;
  private last = 0; private frameNo = 0; private time = 0;
  private dayDirty = 0; private saveTimer = 0;
  private exposure = 1.5;
  private inside: Experiment | null = null;
  private started = false;
  private streaming = false;
  private streamWait: (() => void)[] = [];
  private q = new URLSearchParams(location.search);
  readonly solo = this.q.get('solo');
  /** True once everything planned for this page load is built. */
  allReady = false;

  async init(canvas: HTMLCanvasElement, progress: (k: number, s: string) => void): Promise<void> {
    const q = this.q;
    if (q.get('lang')) settings.data.lang = q.get('lang') as any;
    if (q.get('q')) { settings.data.quality = q.get('q') as any; settings.data.adaptive = false; }
    if (q.get('t')) settings.data.timeOfDay = +q.get('t')!;
    if (q.get('lamps')) settings.data.lamps = q.get('lamps') as LampMode;
    setLang(settings.get('lang'));
    const P = settings.profile;
    progress(0.04, t(L('Настраиваю видеокарту', 'Waking the graphics card')));
    const [{ renderer, backend }] = await Promise.all([createRenderer(canvas, (q.get('backend') as any) ?? settings.get('backend')), this.fonts()]);
    this.renderer = renderer; this.backend = backend; this.fast = new FastPath(renderer, this.scene); this.fast.name(this.camera, 'main');
    (renderer as any).onDeviceLost = (info: any) => this.onLost(info);
    this.scene.name = 'museum'; this.camera.layers.enable(1); this.camera.layers.enable(UNREFLECTED);
    progress(0.1, t(L('Полирую мрамор и орех', 'Polishing marble and walnut'))); await tick();
    this.lib = new MaterialLibrary(renderer); this.atlas = new LabelAtlas(); this.atlas.onUpload = () => this.fast.bump();
    this.gi = new GiVolume(); await this.gi.load('./gi.bin');
    this.env = new RoomEnvironment(this.gi, new THREE.CubeRenderTarget(16, { type: THREE.HalfFloatType }).texture); installRoomEnvironment(this.env);
    progress(0.2, t(L('Возвожу стены и купол', 'Raising the walls and the dome'))); await tick();
    this.physics = await Physics.create();
    this.arch = new Architecture(this.lib, this.atlas); this.scene.add(this.arch.group); own(this.arch.group, { drawStamp: 0 });
    this.physics.addStatic(this.arch.colliders);
    this.newFloor();
    this.land = new Landscape(); this.scene.add(this.land.group);
    this.rig = new LightRig(this.arch.lamps, P.shadowSize, backend === 'webgpu' ? P.shadowSpots : 0); this.scene.add(this.rig.group, this.gi.grid);
    this.keys = new KeySpots(this.rig.keySpots);
    this.applyDay();
    if (q.has('bake')) {
      const { bakeGi } = await import('../debug/bakeGi');
      (window as any).__giData = await bakeGi({ renderer, statics: this.arch.group, lib: this.lib, rig: this.rig, land: this.land, env: this.env, floorMesh: this.floor.mesh, log: (s) => console.log('[bake] ' + s) });
      return;
    }
    this.player = new Player(this.physics);
    this.interaction = new Interaction(this.camera, this.physics, this.player);
    this.consoles = new ConsoleSystem(this.lib, this.interaction, P.level <= 1 ? 4 : 7, P.level <= 1 ? 1000 : 1350);
    this.scene.add(this.consoles.group);
    this.portals = new PortalSystem(renderer, this.scene); this.portals.onCamera = (c) => this.fast.name(c, 'portals');
    this.scheduler = new Scheduler(this.physics); this.fast.look(this.camera, this.scheduler.view);
    this.probes = new ProbeSet(renderer, this.scene, this.env, this.gi); this.probes.onChange = () => this.fast.bump();
    this.pipe = new Pipeline(renderer, this.scene, this.camera, this.rig.sun, backend === 'webgpu');
    this.hud = new Hud(); this.menu = new Menu(this, this.hud.root); this.photo = new PhotoMode(this); this.dev = new DevPanel(this); this.reader = new Reader(this.hud.root);
    const base = serverUrl(); if (base) { this.group = new Group(this, base); this.groupUI = new GroupUI(this, this.group); this.interaction.gate = (i) => this.group!.gate(i); this.visits = new Visits(base, this.group); }
    if (backend === 'webgpu') { this.tracer = new PathTracer(this); this.dust = new Dust(this.scene, this.rig.sun); this.dust.apply(this.day); }
    this.ctx = { renderer, backend, scene: this.scene, camera: this.camera, lib: this.lib, atlas: this.atlas, physics: this.physics, interaction: this.interaction, consoles: this.consoles, player: this.player, audio: this.audio, portals: this.portals, quality: P, museum: { exhibits: this.entries, go: (id) => void this.teleport(id), goHall: (id) => this.teleportHall(id) } };
    this.portals.cullables = () => this.bulk(); this.portals.shadowsPending = () => this.rig.sun.shadow.needsUpdate || this.rig.keySpots.some((l) => l.shadow.needsUpdate); this.portals.setQuality(P); this.resize(); this.applyQuality();

    for (const p of await loadPlacements(this.q.get('wing')?.split(',') ?? null)) {
      const exp = p.make();
      this.catalogue.push(exp.def);
      if (this.solo && !this.solo.split(',').includes(exp.id)) continue;
      exp.root.position.set(...p.at); exp.root.rotation.y = p.rot;
      this.entries.push({ def: exp.def, exp, at: p.at, rot: p.rot, state: 'wait' });
    }
    this.furniture = new Furnishing(this.lib, this.atlas, this.entries); this.physics.addStatic(this.furniture.colliders); this.scene.add(this.furniture.group); own(this.furniture.group, { drawStamp: 0 });
    this.save = q.has('fresh') || this.solo ? { v: 1, exps: {} } : loadState();
    this.spawn();
    this.consoles.onFeedback = (k, at) => this.audio.ui(k, at);
    this.consoles.onRead = (x) => this.reader.show(x.def);
    this.interaction.events.on('hover', (i) => this.hud.setHover(i));
    this.player.events.on('step', ({ speed }) => this.audio.footstep(this.player.position, speed));
    this.player.events.on('land', () => this.audio.footstep(this.player.position, 5));
    this.bindInput(canvas);
    settings.events.on('change', (k) => this.onSetting(k)); settings.events.on('tune', (k) => this.onTune(k));

    progress(0.34, t(L('Развешиваю свет', 'Hanging the lights'))); await tick();
    this.camera.updateMatrixWorld();
    await this.pipe.precompile();
    // The first exhibits are ready before the doors open; the rest arrive while the visitor looks around.
    const order = this.byDistance(), first = this.solo ? order.length : Math.min(order.length, 3);
    for (let i = 0; i < first; i++) { progress(0.45 + (0.45 * i) / first, t(order[i].def.title)); await tick(); await this.buildEntry(order[i]); }
    progress(0.95, t(L('Протираю стёкла', 'Wiping the glass'))); await tick();
    this.scene.updateMatrixWorld(true); this.scene.matrixWorldAutoUpdate = false;
    this.probes.captureAll();
    this.fast.async = true; this.fast.buildBudget = 4;
    this.renderer.setAnimationLoop((now) => this.frame(now));
    progress(1, '');
    void this.stream();
  }

  private async fonts(): Promise<void> {
    const ru = 'Ядбёж', want = [`600 30px ${FONTS.serif}`, `700 30px ${FONTS.serif}`, `500 30px ${FONTS.serif}`, `400 20px ${FONTS.sans}`, `700 20px ${FONTS.sans}`, `500 20px ${FONTS.mono}`, `600 20px ${FONTS.mono}`];
    await Promise.race([Promise.all(want.flatMap((f) => [document.fonts.load(f, ru), document.fonts.load(f, 'Aag')])), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  }
  private spawn(): void {
    this.physics.world.step(); // the floor must be known to the physics before the visitor stands on it
    const cam = this.q.get('cam');
    if (cam) { const c = cam.split(',').map(Number); this.player.fly = this.player.noclip = true; this.player.teleport(new THREE.Vector3(c[0], c[1] - 1.66, c[2])); this.player.lookAt(new THREE.Vector3(c[3], c[4], c[5])); }
    else if (this.solo && this.entries[0]) this.viewOf(this.entries[0]); else if (this.solo) console.warn(`No installation called "${this.solo}"`);
    else if (this.save.player) { const s = this.save.player; this.player.fly = !!s.fly; this.player.teleport(new THREE.Vector3(...s.p), s.yaw, s.pitch); }
    else { this.player.teleport(new THREE.Vector3(0, 0.02, 13.4)); this.player.lookAt(new THREE.Vector3(0, 5.1, 0)); }
    this.player.applyTo(this.camera);
  }

  // ------------------------------------------------------------ exhibits
  private byDistance(): AppEntry[] { const p = this.player.position, d = (e: AppEntry) => Math.hypot(e.at[0] - p.x, (e.at[1] - p.y) * 3, e.at[2] - p.z); return this.entries.filter((e) => e.state === 'wait').sort((a, b) => d(a) - d(b)); }
  private async buildEntry(e: AppEntry): Promise<void> {
    if (e.state !== 'wait') return;
    e.state = 'building';
    try {
      this.scene.add(e.exp.root); e.exp.root.updateMatrixWorld(true); e.exp.root.visible = false;
      await e.exp.init(this.ctx);
      e.exp.deserialize(this.save.exps[e.def.id]);
      e.exp.update(1 / 60, { tier: 'active', distance: 1, realDt: 1 / 60, frame: 0 });
      e.exp.root.updateMatrixWorld(true); await viewsSettled(); await this.pipe.precompileObject(e.exp.root, this.streaming ? () => new Promise((r) => requestAnimationFrame(() => r())) : undefined);
      this.scheduler.add(e.exp); this.roots.set(e.exp.root, e.exp); this.rig.sunDirty = true;
      e.state = 'ready';
    } catch (err) {
      e.state = 'failed'; e.error = String((err as Error)?.stack ?? err); console.error(`Exhibit ${e.def.id} could not be built`, err);
      e.exp.root.removeFromParent();
    }
  }
  private async stream(): Promise<void> {
    this.streaming = true;
    for (let n = this.byDistance(); n.length; n = this.byDistance()) { await this.buildEntry(n[0]); for (const f of this.streamWait.splice(0)) f(); await new Promise((r) => setTimeout(r, 30)); }
    this.streaming = false; this.allReady = true; for (const f of this.streamWait.splice(0)) f();
  }
  private async ensure(e: AppEntry): Promise<void> { while (e.state === 'wait' || e.state === 'building') { if (!this.streaming) { await this.buildEntry(e); break; } await new Promise<void>((r) => this.streamWait.push(r)); } }
  entry(id: string): AppEntry | undefined { return this.entries.find((e) => e.def.id === id); }
  /** Puts the visitor at the best viewing point of an exhibit. */
  private viewOf(e: AppEntry): void {
    const { w, d, h } = e.def.size, v = e.def.view ?? { x: -Math.min(0.5, w * 0.12), z: d / 2 + Math.max(1.5, Math.min(3, Math.max(w, h) * 0.62)) };
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...e.at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.rot), new THREE.Vector3(1, 1, 1));
    if (!this.q.has('cam')) this.player.fly = this.player.noclip = false;
    this.player.setUp(new THREE.Vector3(0, 1, 0), true);
    this.player.teleport(new THREE.Vector3(v.x, (v.y ?? 0) + 0.03, v.z).applyMatrix4(m));
    this.player.lookAt(new THREE.Vector3(0, v.look ?? Math.min(1.45, h * 0.6), 0).applyMatrix4(m));
  }
  async teleport(id: string): Promise<void> {
    const e = this.entry(id); if (!e) return;
    this.leaveInside(); this.pipe.fade.value = 0; this.viewOf(e); this.group?.jumped();
    if (e.state !== 'ready') { this.hud.toast(L('Экспонат ещё собирают', 'The exhibit is still being assembled')); await this.ensure(e); }
  }
  teleportHall(id: string): void {
    const hl = HALLS.find((x) => x.id === id); if (!hl) return; this.group?.jumped();
    this.leaveInside(); this.pipe.fade.value = 0; this.player.fly = this.player.noclip = false; this.player.setUp(new THREE.Vector3(0, 1, 0), true);
    const cx = (hl.min[0] + hl.max[0]) / 2, cz = (hl.min[2] + hl.max[2]) / 2, side = Math.sign(cx);
    if (!side) this.player.teleport(new THREE.Vector3(0, 0.05, Math.min(hl.max[2] - 2, 21)), 0, 0.05);
    else this.player.teleport(new THREE.Vector3(side * 15.6, hl.min[1] + 0.05, cz), (side * -Math.PI) / 2, -0.02);
  }
  /** Puts the visitor on a floor spot through the usual fade (group sessions). */
  goto(p: THREE.Vector3, yaw: number): void { this.leaveInside(); this.interaction.drop(); this.pipe.fade.value = 0; this.player.fly = this.player.noclip = false; this.player.setUp(new THREE.Vector3(0, 1, 0), true); this.player.teleport(p, yaw, 0); }
  /** First surface along a ray: walls and floors from the colliders, exhibits from their meshes. For the pointer, once per click. */
  pick(ray: THREE.Ray, max: number): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    let best = this.physics.raycast(ray.origin, ray.direction, max) ?? max, normal: THREE.Vector3 | null = null; const rc = new THREE.Raycaster(ray.origin, ray.direction, 0.05, best); rc.layers.enableAll(); const hits: THREE.Intersection[] = [];
    for (const e of this.entries) {
      if (e.state !== 'ready' || !e.exp.root.visible) continue; const c = _pick.set(...e.at); if (ray.distanceSqToPoint(c) > (Math.hypot(e.def.size.w, e.def.size.d, e.def.size.h) / 2 + 0.5) ** 2 || c.distanceTo(ray.origin) > best + 5) continue;
      e.exp.root.traverseVisible((o: any) => { if (!o.isMesh || o.isInstancedMesh || o.geometry?.isInstancedBufferGeometry || !o.geometry?.attributes?.position || o.material?.transparent) return; try { o.raycast(rc, hits); } catch { /* exotic geometry */ } });
    }
    for (const x of hits) if (x.distance < best) { best = x.distance; normal = x.face ? x.face.normal.clone().transformDirection(x.object.matrixWorld) : null; }
    if (best >= max) return null; if (!normal) normal = ray.direction.clone().negate();
    return { point: ray.origin.clone().addScaledVector(ray.direction, best), normal };
  }
  resetAll(): void { for (const e of this.entries) if (e.state === 'ready') e.exp.reset(); this.save.exps = {}; for (const p of this.physics.props) this.physics.resetProp(p); clearState(); }
  nearestReady(max = 5): Experiment | null { return this.scheduler.nearest(max)?.exp ?? null; }

  /** Turns every knob of an exhibit and runs it; returns an error text or null. */
  async selfTest(id: string): Promise<string | null> {
    const e = this.entry(id)!; await this.ensure(e);
    if (e.state !== 'ready') return e.error ?? 'not built';
    const x = e.exp, keep = x.serialize(), info = { tier: 'active' as const, distance: 1, realDt: 1 / 60, frame: 0 };
    try {
      const run = (n: number) => { for (let i = 0; i < n; i++) { x.update(1 / 60, info); if (!x.ready) throw new Error('stopped'); } };
      run(5);
      for (const [k, d] of Object.entries(x.def.params)) {
        if (d.type === 'number') for (const v of [d.min, d.max, d.default]) { x.params.set(k, v); run(2); }
        else if (d.type === 'bool') { x.params.set(k, !d.default); run(2); x.params.set(k, d.default); } else if (d.type === 'enum') for (const o of d.options) { x.params.set(k, o.value); run(2); } else { x.params.trigger(k); run(2); }
      }
      x.reset(); run(3); const s = JSON.stringify(x.serialize() ?? {}); x.deserialize(JSON.parse(s)); run(1);
      x.reset(); x.deserialize(keep ?? undefined);
      return null;
    } catch (err) { return String((err as Error)?.stack ?? err).slice(0, 400); }
  }

  // ------------------------------------------------------------ settings
  private applyDay(): void {
    const d = (this.day = dayState(settings.get('timeOfDay'), settings.get('lamps')));
    this.land.apply(d); this.rig.apply(d); this.gi.mix(giWeights(d), giFill(d)); this.lib.lampWarm.value = d.lampW; this.lib.lampCool.value = d.lampC; this.keys.apply(d); this.dust?.apply(d);
    if (this.pipe) this.pipe.godrayStrength.value = 0.05 * d.sunI;
    this.probes?.invalidate(); this.fast.bump();
  }
  private onSetting(k: string): void {
    if (k === 'timeOfDay' || k === 'lamps') this.dayDirty = Math.max(this.dayDirty, 1);
    else if (k === 'lang') { setLang(settings.get('lang')); this.photo.redraw(); document.documentElement.lang = settings.get('lang'); }
    else if (k === 'dev') { if (this.dev.open !== settings.get('dev')) this.dev.toggle(); }
    else if (k === 'adaptive') { this.governor.reset(); this.adapt(); }
    else if (k === 'quality') { this.governor.reset(); this.applyQuality(true); }
  }
  /** Everything that can be set without building a shader: the profile, eased by what the governor decided. */
  private adapt(): void {
    const g = this.governor, p = settings.profile, A = this.scheduler.tune, r = g.relief, gl = this.backend !== 'webgpu';
    this.pipe.setScale(g.scale); this.pipe.grade(p);
    this.detail.bias = 1 / p.detail + 0.3 * r; this.keys.every = p.shadowEvery + 4 * r; this.keys.on = p.shadows;
    Object.assign(A, { activeRadius: p.activeRadius, nearRadius: Math.max(p.nearRadius, p.activeRadius), stillRadius: Math.max(p.stillRadius, p.nearRadius), pauseHidden: p.pauseHidden, prime: p.prime, culling: p.culling, full: p.fullSim });
    A.budget = p.budget * [1, 0.75, 0.5, 0.375][r]; A.farHz = p.farHz * [1, 0.8, 0.55, 0.35][r]; A.nearHz = Math.min(ACTIVITY.nearHz, [60, 60, 30, 30][r]);
    this.scheduler.maxDistance = p.viewDistance; SCREENS.rate = p.screenRate; showContacts(p.contact);
    const s = this.rig.sun.shadow; if (s.mapSize.x !== p.shadowSize) { s.mapSize.set(p.shadowSize, p.shadowSize); this.rig.sunDirty = true; }
    s.radius = p.shadowSoft; s.intensity = p.shadows ? 1 : 0; for (const l of this.rig.keySpots) { l.shadow.radius = p.shadowSoft * 1.2; l.shadow.intensity = p.shadows ? 1 : 0; }
    if (p.shadows && !this.rig.shadows) this.rig.sunDirty = true; this.rig.shadows = p.shadows;
    this.portals.depthLimit = r >= 2 ? 1 : 9; if (!gl) this.dust?.setAmount((p.dust / 1.5) * (r >= 3 ? 0.5 : 1));
    this.fast.bump();
  }
  /** One setting was moved by hand. What needs new shaders or buffers waits until the hand has come to rest. */
  private onTune(k: TuneKey): void {
    const p = settings.profile, d = TUNE.get(k)!; this.ctx.quality = p; this.adapt(); if (k === 'target' || k === 'minScale' || k === 'maxScale') this.governor.reset();
    if (d.renew === 'live' && k !== 'portalScale' && k !== 'portalDepth') return; if (d.renew === 'load') return;
    this.renew.add(k); clearTimeout(this.renewTimer); this.renewTimer = window.setTimeout(() => {
      const ks = [...this.renew], of = (r: string) => ks.some((x) => TUNE.get(x)!.renew === r), q = settings.profile; this.renew.clear(); this.fast.bump();
      if (of('image')) this.pipe.build(q); if (of('size')) this.resize(); if (ks.includes('portalScale') || ks.includes('portalDepth') || ks.includes('msaa')) this.portals.setQuality(q);
      if (of('floor') || ks.includes('msaa')) this.refloor(); if (ks.includes('shadowSpots')) this.rekey(q);
      if (ks.includes('raySteps') || ks.includes('simScale')) for (const e of this.entries) if (e.state === 'ready') e.exp.setQuality(q);
      this.adapt();
    }, 350);
  }
  private due = 0;
  private renew = new Set<TuneKey>(); private renewTimer = 0;
  private refloor(): void { this.scene.remove(this.floor.mesh); this.floor.mesh.geometry.dispose(); (this.floor.mesh.material as THREE.Material).dispose(); this.newFloor(); }
  private rekey(p: QualityProfile): void { this.rig.setKeyCount(this.backend === 'webgpu' ? p.shadowSpots : 0); this.keys = new KeySpots(this.rig.keySpots); this.keys.apply(this.day); }
  applyQuality(full = false): void {
    const p = settings.profile; this.fast.bump(); if (this.ctx) this.ctx.quality = p;
    this.pipe.build(p); this.resize(); this.portals.setQuality(p);
    if (full) { this.rekey(p); this.refloor(); for (const e of this.entries) if (e.state === 'ready') e.exp.setQuality(p); }
    this.adapt();
  }
  private newFloor(): void {
    this.floor = new AtriumFloor(this.lib); this.floor.skip = () => (this.furniture ? this.unreflected() : []); this.scene.add(this.floor.mesh);
    this.floor.onCamera = (m, of) => { if (this.mirrored.has(m)) return; this.mirrored.add(m); this.fast.name(m, 'floor reflection'); if (of === this.camera) this.fast.look(m, this.floorSight); };
  }
  switchBackend(): void { settings.set('backend', this.backend === 'webgpu' ? 'webgl2' : 'webgpu'); this.persist(); location.reload(); }
  resize(): void {
    this.fast.bump();
    this.renderer.setPixelRatio(Math.min(settings.profile.maxDpr, devicePixelRatio) * settings.profile.pixelRatio); this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    if (this.tracer?.active) this.tracer.resize();
  }
  private onLost(info: any): void { if (info?.reason === 'destroyed') return; this.persist(); document.dispatchEvent(new CustomEvent('paradox-lost')); }

  // --------------------------------------------------------------- input
  lock(): void { if (!this.photo?.active && this.started) (this.renderer.domElement.requestPointerLock() as any)?.catch?.(() => {}); }
  start(): void {
    this.started = true; this.audio.start(); this.lock(); this.onSetting('dev');
    const hl = hallAt(this.player.position.x, this.player.position.y, this.player.position.z); this.hall = hl; if (hl) this.hud.showPlace(hl.name, SUBS[hl.id]);
    if (settings.get('showHints')) this.hud.showKeys(this.save.seen ? 8 : 26); this.save.seen = true;
  }
  onMenu(open: boolean): void { if (open) document.exitPointerLock(); this.interaction.enabled = !open; this.keysDown.clear(); }
  private bindInput(cv: HTMLCanvasElement): void {
    const down = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight']);
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' && e.code !== 'Escape') return;
      this.fine = e.ctrlKey;
      if (e.code === 'Tab' || e.code === 'F3') e.preventDefault();
      if (down.has(e.code)) { this.keysDown.add(e.code); if (e.code === 'Space') e.preventDefault(); return; }
      if (!e.repeat && !e.ctrlKey && !e.metaKey) this.key(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keysDown.delete(e.code); this.fine = e.ctrlKey; if (e.code === 'KeyE') this.interaction.release(); });
    window.addEventListener('blur', () => { this.keysDown.clear(); this.interaction.release(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === cv; if (this.locked) this.hud.moveReticle(null); else this.interaction.release(); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      this.setMouse(e);
      if (e.button === 2) { this.rmb = true; this.interaction.rotating = !!this.interaction.held; return; }
      if (e.button !== 0) return;
      this.interaction.update(0, this.locked ? null : this.mouse);
      if (this.reader.open) { this.reader.close(); return; }
      if (this.group?.pointer && !this.menu.open && this.group.place(this.interaction.ray)) return;
      const used = this.interaction.press(e.ctrlKey);
      if (!used && !this.locked && !this.menu.open && !this.photo.active) this.lock(); else if (used && !this.locked) cv.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointerup', (e) => { if (e.button === 2) { this.rmb = false; this.interaction.rotating = false; } else if (e.button === 0) this.interaction.release(); });
    window.addEventListener('pointermove', (e) => {
      if (!this.locked) { this.setMouse(e); this.hud.moveReticle(e.clientX, e.clientY); }
      if (this.menu.open) return;
      const used = this.interaction.move(e.movementX, e.movementY, e.ctrlKey);
      if (!used && (this.locked || this.rmb)) this.player.look(e.movementX, e.movementY);
    });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.interaction.wheel(-Math.sign(e.deltaY), e.ctrlKey); }, { passive: false });
    window.addEventListener('resize', () => this.resize());
    const bye = () => this.persist(); window.addEventListener('pagehide', bye); document.addEventListener('visibilitychange', () => { if (document.hidden) bye(); if (this.audio.context) this.audio.suspend(document.hidden); });
  }
  private setMouse(e: PointerEvent): void { this.mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }
  private key(c: string): void {
    const near = () => this.nearestReady(6);
    if (this.reader.open && (c === 'KeyE' || c === 'Escape' || c === 'Tab')) { this.reader.close(); return; }
    if (c === 'Tab') this.menu.toggle(); else if (c === 'KeyM') this.menu.toggle('map');
    else if (c === 'Escape') { if (this.menu.open) this.menu.close(); else if (this.photo.active) this.photo.exit(); else this.leaveInside(); } else if (this.menu.open) return;
    else if (this.group?.room && c === 'KeyG') { if (this.group.canPoint) { this.group.setPointer(!this.group.pointer); this.hud.toast(this.group.pointer ? L('Указка включена: щелчок ставит метку', 'Pointer on: click to place a mark') : L('Указка выключена', 'Pointer off')); } else this.hud.toast(L('Указка у ведущего. Попросить её можно в Tab → Группа', 'The leader has the pointer. Ask for it in Tab → Group')); }
    else if (this.group?.room && (c === 'Delete' || c === 'Backspace')) this.group.unmark('me');
    else if (this.group?.room && (c === 'Enter' || c === 'NumpadEnter')) this.groupUI?.focusChat();
    else if (this.group?.locked && (c === 'KeyX' || c === 'KeyR' || c === 'BracketLeft' || c === 'BracketRight')) this.hud.toast(L('Идёт демонстрация: экспонатом управляет ведущий', 'A demonstration is on: the leader runs the exhibit'), 2);
    else if (c === 'KeyE') { if (!this.locked) this.interaction.update(0, this.mouse); this.interaction.press(this.fine); }
    else if (c === 'KeyF' && !this.photo.active) { const P = this.player; P.fly = !P.fly; if (!P.fly) P.noclip = false; this.hud.toast(P.fly ? L('Свободный полёт: Space вверх, C вниз', 'Free flight: Space up, C down') : L('Снова на ногах', 'Back on your feet')); }
    else if (c === 'KeyN' && this.player.fly) this.player.noclip = !this.player.noclip;
    else if (c === 'KeyP') this.photo.toggle(); else if (c === 'KeyH') { if (this.photo.active) this.photo.hidePanel(); else this.toggleHud(); }
    else if (c === 'KeyQ') { if (this.locked) document.exitPointerLock(); else this.lock(); }
    else if (c === 'KeyV') this.toggleInside();
    else if (c === 'KeyX') { const x = near(); if (x) { x.paused = !x.paused; this.consoles.markDirty(x); this.hud.toast(x.paused ? L('Пауза', 'Paused') : L('Идёт', 'Running')); } }
    else if (c === 'KeyR') { const x = near(); if (x) { x.reset(); this.hud.toast(L(`${x.def.title.ru}: сначала`, `${x.def.title.en}: from the start`)); } }
    else if (c === 'BracketLeft' || c === 'BracketRight') { const x = near(); if (x) { x.speed = Math.min(4, Math.max(0.1, x.speed * (c === 'BracketLeft' ? 0.8 : 1.25))); this.consoles.markDirty(x); this.hud.toast(`×${x.speed.toFixed(2)}`); } }
    else if (c === 'KeyL') { const m: LampMode[] = ['auto', 'gallery', 'warm', 'dim', 'off'], n = m[(m.indexOf(settings.get('lamps')) + 1) % m.length]; settings.set('lamps', n); this.hud.toast({ auto: L('Свет по времени суток', 'Light follows the hour'), gallery: L('Полный свет', 'Full light'), warm: L('Только тёплые лампы', 'Warm lamps only'), dim: L('Полумрак', 'Dimmed'), off: L('Лампы выключены', 'Lamps off') }[n]); }
    else if (c === 'KeyT') { const v = (Math.floor(settings.get('timeOfDay') / 2) * 2 + 2) % 24; settings.set('timeOfDay', v); this.hud.toast(`${String(v).padStart(2, '0')}:00`); }
    else if (c === 'Backquote' || c === 'F3') { this.dev.toggle(); settings.set('dev', this.dev.open); }
  }
  private hudOn = true;
  toggleHud(on = !this.hudOn): void { this.hudOn = on; this.hud.setVisible(on); }
  private toggleInside(): void {
    if (this.inside) { this.leaveInside(); return; }
    // at arm's length from the exhibit itself and in the same hall: not through a wall, not through a ceiling
    const eye = this.player.eye(_safe), here = hallAt(eye.x, eye.y - 1.2, eye.z), near: { x: AppEntry['exp']; d: number }[] = [];
    for (const { exp } of this.scheduler.entries) {
      if (!exp.insideView || !exp.ready) continue; const at = _at.setFromMatrixPosition(exp.root.matrixWorld), there = hallAt(at.x, at.y + 0.1, at.z);
      if (!here || !there || cellOf(here.id) !== cellOf(there.id)) continue;
      const { w, d, h } = exp.def.size, q = exp.root.worldToLocal(_at.copy(eye)), dist = Math.hypot(Math.max(0, Math.abs(q.x) - w / 2), Math.max(0, q.y - h, -q.y), Math.max(0, Math.abs(q.z) - d / 2)); if (dist < 1.5) near.push({ x: exp, d: dist });
    }
    const x = near.sort((a, b) => a.d - b.d)[0]?.x;
    if (!x) { this.hud.toast(L('Рядом нет установки с внутренней камерой. Подойдите к ней вплотную', 'No installation with an inner camera here. Step right up to one')); return; }
    this.inside = x; this.player.enabled = false; this.pipe.fade.value = 0; this.hud.toast(L(`${x.insideView!.label.ru}. V: вернуться`, `${x.insideView!.label.en}. V: back`), 5);
  }
  leaveInside(): void { if (!this.inside) return; this.inside = null; this.player.enabled = true; this.pipe.fade.value = 0; this.camera.up.set(0, 1, 0); }

  // ---------------------------------------------------------------- frame
  private safe = new THREE.Vector3(0, 0.02, 13.4); private rescued = -60;
  /** Brings a visitor who fell out of the museum, or flew too far from it, back to where they last stood on a floor. */
  private keepInside(): void {
    const P = this.player, p = P.position; if (this.photo.active || this.inside) return;
    if (P.grounded && P.up.y > 0.99 && !astray(p.x, p.y, p.z, false) && hallAt(p.x, p.y, p.z)) { if (this.time - this.rescued > 3) this.safe.copy(p); return; }
    if (!astray(p.x, p.y, p.z, P.fly)) return;
    for (const e of this.scheduler.entries) for (const b of e.exp.annex) if (b.distanceToPoint(p) < 2) return; // the hidden rooms behind the portals lie far below
    if (this.time - this.rescued < 10) this.safe.set(0, 0.02, 13.4); // the same place again: it has a hole, so take the atrium
    this.rescued = this.time; this.interaction.drop(); P.fly = P.noclip = false; P.setUp(new THREE.Vector3(0, 1, 0), true); P.teleport(_safe.copy(this.safe).setY(this.safe.y + 0.05), P.yaw, 0);
    this.hud.toast(L('За стенами музея пусто, возвращаем вас в зал', 'There is nothing beyond the museum, back to the hall'));
  }
  private frame(now: number): void {
    const cap = settings.profile.fpsCap; if (cap && !this.photo.active) { const step = 1000 / cap; if (now < this.due - 1.5) return; this.due = Math.max(this.due + step, now); }
    const raw = this.last ? now - this.last : 16; this.last = now;
    const dt = Math.min(0.1, raw / 1000), t0 = performance.now(), K = this.keysDown, P = this.player;
    this.time += dt; this.frameNo++;
    this.pipe.release(); this.fast.begin(); const X = this.profiler; X.begin();
    const on = (a: string, b: string) => (K.has(a) || K.has(b) ? 1 : 0);
    P.input.z = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'); P.input.x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'); P.input.y = on('Space', 'Space') - on('KeyC', 'KeyC'); P.input.run = !!on('ShiftLeft', 'ShiftRight');
    if (!this.menu.open) P.update(dt);
    this.keepInside();
    if (this.portals.cross(P)) this.interaction.drop();
    this.physics.step(dt); X.mark('physics');
    const fov = this.photo.active ? this.photo.fov : this.inside?.insideView?.fov ?? settings.get('fov');
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    if (this.inside) { this.inside.insideView!.update(this.camera, dt); this.camera.updateMatrixWorld(); }
    else P.applyTo(this.camera);
    this.group?.update(dt);
    if (this.photo.active && this.photo.roll) { this.camera.rotateZ((-this.photo.roll * Math.PI) / 180); this.camera.updateMatrixWorld(); }
    const eye = this.eye.setFromMatrixPosition(this.camera.matrixWorld);
    this.interaction.update(dt, this.locked ? null : this.mouse);
    if (this.locked) { const a = this.interaction.aim; if (a.x || a.y) this.hud.moveReticle((a.x + 1) * innerWidth / 2, (1 - a.y) * innerHeight / 2); else this.hud.moveReticle(null); }
    this.scheduler.viewpoints.length = 0; this.scheduler.viewpoints.push(...this.portals.viewpoints);
    this.inUse(dt); for (const e of this.scheduler.entries) { e.forced = e.exp === this.inside; e.touched = e.exp === this.held; }
    this.scheduler.showAll = this.rig.sunDirty && this.rig.sun.intensity > 0; this.scheduler.update(this.camera, dt); this.floorSight.mirror(eye, this.scheduler.frustum, ['atrium', 'cosmos']);
    if (this.photo.active) this.detail.restore(); else this.detail.update(this.scheduler, this.camera.fov, innerHeight * this.renderer.getPixelRatio());
    X.mark('culling'); this.consoles.update(eye, dt); X.mark('consoles');
    this.keys.update(this.scheduler, dt);
    this.furniture.update(this.time, settings.get('timeOfDay'), eye);
    this.dust?.update(this.photo.active && this.scheduler.freeze ? this.dustTime : (this.dustTime += dt), eye);
    for (const f of this.updaters) f(dt, this.time);
    this.environment(dt, eye);
    this.audio.update(this.camera, dt);
    if (this.scheduler.showAll) this.rig.update(); this.matrices(); this.amend(dt);
    this.probes.update(eye, dt, this.frameNo % 3 === 0);
    (this.renderer.info as any).reset();
    if (this.tracer?.active) this.tracer.render();
    else { this.portals.render(this.camera, (p) => this.portalHidden(p, eye)); this.pipe.render(); }
    const i = this.renderer.info as any; this.frameStats.calls = i.render.drawCalls; this.frameStats.tris = i.render.triangles; this.frameStats.compute = i.compute?.frameCalls ?? 0; this.frameStats.cpu = performance.now() - t0;
    X.end(raw); this.hud.update(dt); this.dev.frame(raw); if (this.reader.open && P.velocity.length() > 1.2) this.reader.close();
    if (settings.get('adaptive') && this.started && !this.photo.active && !this.streaming && !document.hidden && this.governor.update(raw, this.frameStats.cpu, dt, { target: settings.profile.fpsCap ? Math.min(settings.profile.fpsCap, settings.profile.target) : settings.profile.target, min: Math.min(settings.profile.minScale, settings.profile.maxScale), max: settings.profile.maxScale })) this.adapt();
    this.remember(dt);
  }
  /** The exhibit whose handle, knob or loose part the visitor holds, and for three seconds after letting go. */
  private inUse(dt: number): void {
    const I = this.interaction, o = I.active?.object ?? null; let x: AppEntry['exp'] | null = null;
    if (o || I.held) {
      for (let p: THREE.Object3D | null = o; p && !x; p = p.parent) x = this.roots.get(p) ?? null;
      if (!x && I.held) x = this.entries.find((e) => e.state === 'ready' && e.exp.owns(I.held!))?.exp ?? null;
      if (!x && o) x = this.nearestReady(4);
    }
    if (x) { this.held = x; this.heldFor = 3; } else if (this.held && (this.heldFor -= dt) < 0) this.held = null;
  }
  private roots = new Map<THREE.Object3D, AppEntry['exp']>();
  /** Shadows and reflections that stay for long are made again once the shaders they missed have arrived. */
  private sunTry = 0;
  private amend(dt: number): void {
    const m = this.fast.missed; this.retake -= dt; this.sunTry -= dt; if (!m.size) return;
    // until every wall is in the map of the sun, daylight falls through it: so this one is not kept waiting
    if (m.has('sun shadow') && this.sunTry <= 0) { this.sunTry = 0.08; this.rig.sunDirty = true; m.delete('sun shadow'); }
    if (this.retake > 0) return; this.retake = 0.7; if (m.has('probe')) this.probes.retake(); const sun = m.has('sun shadow'); m.clear(); if (sun) m.add('sun shadow');
  }
  /** World matrices once per frame and only where something can have moved; the renderer would walk the whole museum for every single pass. */
  private matrices(): void {
    const n = this.frameNo;
    for (const e of this.scheduler.entries) if (e.exp.root.visible && (e.level === 0 || e.exp.drawStamp !== e.placed)) { e.placed = e.exp.drawStamp; e.exp.root.updateMatrixWorld(); }
    for (const o of this.scene.children) if (o !== this.arch.group && o !== this.furniture.group && !this.roots.has(o)) o.updateMatrixWorld();
    if (n % 2 === 0) for (const h of this.furniture.hands) { h.h.updateMatrixWorld(); h.m.updateMatrixWorld(); h.p.updateMatrixWorld(); }
  }
  /** The floor of the atrium reflects the atrium and whatever stands close to the visitor. */
  private *unreflected(): Iterable<THREE.Object3D> {
    yield* this.furniture.sideRooms();
    for (const e of this.scheduler.entries) if (e.distance > 13 && Math.abs(e.center.x) > PLAN.innerX && !e.exp.annex.length) { yield e.exp.root; if (e.exp.console) yield e.exp.console.root; }
  }
  private fixed: { o: THREE.Object3D; s: THREE.Sphere }[] | null = null;
  /** Everything big enough to be worth leaving out of a portal view. */
  private *bulk(): Iterable<{ o: THREE.Object3D; s: THREE.Sphere }> {
    if (!this.fixed) { const list = (this.fixed = [] as { o: THREE.Object3D; s: THREE.Sphere }[]); for (const g of [this.arch.group, this.furniture.group]) g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); list.push({ o, s: m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld) }); }); }
    yield* this.fixed;
    for (const e of this.scheduler.entries) if (!e.exp.annex.length && e.exp.def.size.w < 12) yield { o: e.exp.root, s: new THREE.Sphere(e.center, e.radius + 0.6) };
  }
  private portalHidden(p: Portal, eye: THREE.Vector3): boolean {
    if (p.o.behindGlass) return false;
    const d = new THREE.Vector3(), v = new THREE.Vector3(), { width: w, height: h } = p.o;
    for (const [x, y] of [[0, h / 2], [-w * 0.42, h * 0.15], [w * 0.42, h * 0.15], [-w * 0.42, h * 0.75], [w * 0.42, h * 0.75]]) { v.set(x, y, 0.02).applyMatrix4(p.frame.matrixWorld); d.copy(v).sub(eye); const l = d.length(), hit = this.physics.raycast(eye, d.divideScalar(l), l); if (hit === null || hit > l - 0.12) return false; }
    return true;
  }
  private environment(dt: number, eye: THREE.Vector3): void {
    if (settings.get('autoTime')) { settings.set('timeOfDay', (settings.get('timeOfDay') + dt / 75) % 24, false); }
    if (this.dayDirty && (this.dayDirty -= dt * 8) <= 0) { this.dayDirty = 0; this.applyDay(); }
    // Eye adaptation: a dark hall opens the pupil, but only part of the way.
    const a = this.gi.sampleL0(eye), f = P3.copy(eye).addScaledVector(this.player.forward(V3), 4), b = this.gi.sampleL0(f, C3), lum = 0.5 * (a.r * 0.21 + a.g * 0.72 + a.b * 0.07) + 0.5 * (b.r * 0.21 + b.g * 0.72 + b.b * 0.07);
    this.lum = lum;
    this.pipe.godrayStrength.value = eye.y < -20 ? 0 : 0.05 * this.day.sunI * settings.profile.haze; // no sunbeams in the hidden rooms
    const goal = +(this.q.get('ex') ?? 0) || THREE.MathUtils.clamp(1.42 * Math.pow(Math.max(lum, 0.01), -0.42), 0.8, 4);
    this.exposure += (goal - this.exposure) * (this.frameNo < 5 ? 1 : 1 - Math.exp(-1.6 * dt));
    this.pipe.exposure.value = this.exposure * 2 ** (settings.profile.ev + (this.photo.active ? this.photo.exposure : 0));
    GLOW.value = Math.pow(1.2 / this.exposure, 0.85);
    if (this.pipe.fade.value < 1) this.pipe.fade.value = Math.min(1, this.pipe.fade.value + dt * 2.6);
    if (this.photo.active) { this.pipe.focus.value = this.photo.focus; this.pipe.focalRange.value = 0.35 + this.photo.focus * 0.45; this.pipe.bokeh.value = this.photo.aperture; }
    const hl = hallAt(eye.x, eye.y - 1.2, eye.z);
    if (hl && hl !== this.hall) { this.hall = hl; if (this.started && !this.photo.active) this.hud.showPlace(hl.name, SUBS[hl.id]); }
  }
  lum = 0;
  /** Renders one large frame and returns it as PNG. */
  async still(scale: number): Promise<Blob> {
    const pr = this.renderer.getPixelRatio(), cv = this.renderer.domElement;
    this.renderer.setAnimationLoop(null);
    try {
      if (scale > 1 && !this.tracer?.active) { this.renderer.setPixelRatio(Math.min(scale, 7680 / innerWidth)); this.renderer.setSize(innerWidth, innerHeight); }
      for (let i = 0; i < 2; i++) { if (this.tracer?.active) this.tracer.render(); else { this.portals.render(this.camera, () => false); this.pipe.render(); } }
      return await new Promise<Blob>((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error('no image'))), 'image/png'));
    } finally { this.renderer.setPixelRatio(pr); this.renderer.setSize(innerWidth, innerHeight); this.last = 0; this.renderer.setAnimationLoop((n) => this.frame(n)); }
  }
  /** Autosave without a pause: one changed exhibit a frame is noted down, and the notes are written every few seconds. */
  private remember(dt: number): void {
    if (this.solo || this.q.has('fresh')) return; this.saveTimer += dt;
    const E = this.scheduler.entries, e = E.length ? E[this.frameNo % E.length] : null;
    if (e && e.saved !== e.exp.drawStamp && e.exp.ready) { e.saved = e.exp.drawStamp; const s = e.exp.serialize(); if (s) this.save.exps[e.exp.id] = s; else delete this.save.exps[e.exp.id]; }
    if (this.saveTimer > 10) { this.saveTimer = 0; this.notePlayer(); saveState(this.save); }
  }
  private notePlayer(): void {
    const P = this.player.position, b = this.photo.active ? null : P;
    if (b && this.player.up.y > 0.99 && hallAt(P.x, P.y, P.z)) this.save.player = { p: [+P.x.toFixed(3), +P.y.toFixed(3), +P.z.toFixed(3)], yaw: +this.player.yaw.toFixed(4), pitch: +this.player.pitch.toFixed(4), fly: this.player.fly || undefined };
  }
  persist(): void {
    // a participant's exhibits show the leader's demonstration: their own saved museum stays as it was
    if (this.solo || this.q.has('fresh') || this.group?.guest) return;
    this.notePlayer();
    for (const e of this.entries) if (e.state === 'ready') { const s = e.exp.serialize(); if (s) this.save.exps[e.def.id] = s; else delete this.save.exps[e.def.id]; }
    saveState(this.save); settings.save();
  }
}
const P3 = new THREE.Vector3(), V3 = new THREE.Vector3(), C3 = new THREE.Color();
