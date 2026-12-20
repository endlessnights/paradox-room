/**
 * Offline GI bake, run in a real browser by `npm run bake`.
 * Renders the static building once per light group and returns the SH volumes
 * as half floats, in the order of GI_BASIS.
 */
import * as THREE from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { DynamicLighting } from 'three/addons/lighting/DynamicLighting.js';
import { ATLAS_DEPTH, GI_BASIS, GI_FLOATS, GI_RES, SUN_HOURS, type RoomEnvironment } from '../rendering/lightField';
import type { MaterialLibrary } from '../materials/library';
import type { LightRig } from '../rendering/lights';
import type { Landscape } from '../environment/landscape';
import { sunDirection, type DayState } from '../environment/daylight';

function merge(root: THREE.Object3D): { geo: THREE.BufferGeometry; mat: THREE.Material }[] {
  const by = new Map<THREE.Material, { pos: number[][]; nor: number[][]; uv: number[][]; idx: number[][]; n: number }>();
  root.updateMatrixWorld(true);
  root.traverse((o: any) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible) return;
    const m = o.material as THREE.Material;
    if (m.transparent && m.name !== 'glassFrosted') return;
    if (m.name === 'labels') return;
    const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    let b = by.get(m);
    if (!b) by.set(m, (b = { pos: [], nor: [], uv: [], idx: [], n: 0 }));
    b.pos.push(Array.from(g.attributes.position.array)); b.nor.push(Array.from(g.attributes.normal.array)); b.uv.push(Array.from(g.attributes.uv.array));
    const base = b.n, ix = g.index ? Array.from(g.index.array) : [...Array(g.attributes.position.count).keys()];
    b.idx.push(ix.map((i) => i + base)); b.n += g.attributes.position.count;
  });
  return [...by].map(([mat, b]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos.flat(), 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor.flat(), 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv.flat(), 2));
    geo.setIndex(new THREE.Uint32BufferAttribute(b.idx.flat(), 1));
    return { geo, mat };
  });
}

export async function bakeGi(o: { renderer: THREE.WebGPURenderer; statics: THREE.Object3D; lib: MaterialLibrary; rig: LightRig; land: Landscape; env: RoomEnvironment; floorMesh: THREE.Mesh; log: (s: string) => void }): Promise<string> {
  const { renderer, rig, land, lib } = o;
  (renderer as any).lighting = new DynamicLighting({ maxSpotLights: 224, maxPointLights: 8, maxDirectionalLights: 2 });
  o.env.intensity.value = 0; o.env.useGi = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  for (const { geo, mat } of merge(o.statics)) { const m = new THREE.Mesh(geo, mat); m.castShadow = !mat.transparent; m.receiveShadow = true; scene.add(m); }
  const fl = new THREE.Mesh(o.floorMesh.geometry, lib.get('terrazzo')); fl.position.copy(o.floorMesh.position); scene.add(fl);
  scene.add(land.group, rig.group);
  scene.updateMatrixWorld(true);
  o.log(`bake scene: ${scene.children.length} meshes`);
  const out = new Uint16Array(GI_FLOATS * GI_BASIS.length);
  const base = { zenith: new THREE.Color(1, 1, 1), horizon: new THREE.Color(1, 1, 1), sunColor: new THREE.Color(1, 1, 1), skyI: 0, night: 0, hour: 12, elevation: 30 };
  for (let b = 0; b < GI_BASIS.length; b++) {
    const name = GI_BASIS[b], t0 = performance.now();
    const sunI = name.startsWith('sun') ? 1 : 0;
    const d: DayState = { ...base, sunDir: sunDirection(sunI ? SUN_HOURS[+name[3]] : 12), sunI, lampW: name === 'lampsWarm' ? 1 : 0, lampC: name === 'lampsCool' ? 1 : 0 };
    land.apply(d); land.neutral.value = name === 'sky' ? 1 : 0; land.group.visible = name === 'sky';
    rig.apply(d); lib.lampWarm.value = d.lampW; lib.lampCool.value = d.lampC;
    const grid = new LightProbeGrid(72, 18, 48, GI_RES.x, GI_RES.y, GI_RES.z);
    grid.position.set(0, 9, 0);
    const total = GI_RES.x * GI_RES.y * GI_RES.z, chunk = 8 * 24;
    for (let pass = 0; pass < 4; pass++) {
      for (let s = 0; s < total; s += chunk) {
        grid.bake(renderer, scene, { cubemapSize: 12, near: 0.05, far: name === 'sky' ? 5000 : 200, pass, start: s, count: Math.min(chunk, total - s) });
        await new Promise((r) => setTimeout(r));
      }
      await (renderer.backend as any).device?.queue.onSubmittedWorkDone();
    }
    const rt = (grid as any)._renderTarget;
    const layer = GI_RES.x * GI_RES.y * 4;
    for (let z = 0; z < ATLAS_DEPTH; z++) {
      const px = (await (renderer as any).readRenderTargetPixelsAsync(rt, 0, 0, GI_RES.x, GI_RES.y, 0, z)) as Uint16Array;
      const stride = px.length / GI_RES.y;
      for (let y = 0; y < GI_RES.y; y++) out.set(px.subarray(y * stride, y * stride + GI_RES.x * 4), b * GI_FLOATS + z * layer + y * GI_RES.x * 4);
    }
    grid.dispose();
    o.log(`${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
  const bytes = new Uint8Array(out.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin);
}
