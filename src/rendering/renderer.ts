import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { ClusteredLighting } from 'three/addons/lighting/ClusteredLighting.js';

export type BackendName = 'webgpu' | 'webgl2';

/**
 * The size of the light grid follows the size of the picture, and doorways and the main view share their
 * buffers. As a uniform of the pass, not of each object, it is right for both without touching the objects.
 */
class GridLighting extends ClusteredLighting {
  createNode(lights: any[] = []): any { const n = super.createNode(lights) as any; n._gridDimensions.setGroup((TSL as any).renderGroup).setName('clusteredGrid'); return n; }
}

/** Creates the WebGPU renderer, or the WebGL2 fallback of the same class. */
export async function createRenderer(canvas: HTMLCanvasElement, prefer: 'auto' | BackendName): Promise<{ renderer: THREE.WebGPURenderer; backend: BackendName }> {
  let forceWebGL = prefer === 'webgl2';
  if (!forceWebGL && !(navigator as any).gpu) forceWebGL = true;
  const requiredLimits: Record<string, number> = {};
  if (!forceWebGL) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) forceWebGL = true;
      else {
        // The path tracer needs large storage buffers; ask only for what the adapter offers.
        requiredLimits.maxStorageBufferBindingSize = Math.min(adapter.limits.maxStorageBufferBindingSize, 1 << 30);
        requiredLimits.maxBufferSize = Math.min(adapter.limits.maxBufferSize, 1 << 30);
      }
    } catch { forceWebGL = true; }
  }
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL, requiredLimits } as any);
  (renderer as any).lighting = new GridLighting(256, 32, 24, 32);
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1;
  (renderer as any).info.autoReset = false;
  const backend: BackendName = (renderer.backend as any).isWebGPUBackend ? 'webgpu' : 'webgl2';
  return { renderer, backend };
}
