import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { Interaction, rayPlane, type Interactable } from '../../src/interaction/interaction';

function setup() {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 100); cam.updateMatrixWorld(); const wall = { at: null as number | null };
  const it = new Interaction(cam, { raycast: () => wall.at } as never, {} as never), object = new THREE.Object3D(); object.position.set(0, 0, -1.5); object.updateMatrixWorld();
  return { cam, it, object, wall };
}
describe('interaction', () => {
  it('finds what is in the middle of the view and within reach', () => {
    const { it: I, object } = setup(), press = vi.fn(); I.add({ object, radius: 0.1, cursor: 'press', onPress: press }); I.update(0, null); expect(I.hovered?.object).toBe(object); expect(I.press()).toBe(true); I.release(); expect(press).toHaveBeenCalledOnce();
    object.position.z = -9; object.updateMatrixWorld(); I.update(0, null); expect(I.hovered).toBeNull(); expect(I.press()).toBe(false);
  });
  it('does not reach through walls', () => { const { it: I, object, wall } = setup(); I.add({ object, radius: 0.1, cursor: 'press' }); wall.at = 0.3; I.update(0, null); expect(I.hovered).toBeNull(); });
  it('with a locked pointer dragging moves the hand, not the view', () => {
    const { it: I, object } = setup(), xs: number[] = []; const item: Interactable = { object, radius: 0.1, cursor: 'grab', onDrag: (i) => xs.push(rayPlane(i.ray, object.position, new THREE.Vector3(0, 0, 1))!.x) };
    I.add(item); I.update(0, null); I.press(); expect(I.move(80, 0, false)).toBe(true); I.update(0, null); I.move(80, 0, false); expect(xs[0]).toBeGreaterThan(0.05); expect(xs[1]).toBeCloseTo(xs[0] * 2, 5); I.release(); I.update(0, null); expect(I.aim.x).toBe(0); expect(I.ray.direction.x).toBeCloseTo(0);
  });
  it('things that let the view turn leave the hand in the middle', () => { const { it: I, object } = setup(); I.add({ object, radius: 0.1, cursor: 'drag', onDrag: () => {} }); I.update(0, null); I.press(); expect(I.move(80, 0, false)).toBe(false); expect(I.aim.x).toBe(0); });
});
