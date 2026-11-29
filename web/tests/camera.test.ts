import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/controls';

describe('câmera ortográfica do port', () => {
  it('começa na vista alta e projeta uma câmera ortográfica', () => {
    const rig = new CameraRig();
    rig.setViewport(720, 1280);
    rig.focusOn(0, 0, 0);
    expect(rig.camera).toBeInstanceOf(THREE.OrthographicCamera);
    expect(rig.height).toBe(25);
    expect(rig.camera.position.length()).toBeGreaterThan(0);
    expect(rig.camera.top).toBeCloseTo(12.5, 5);
    expect(rig.camera.right).toBeGreaterThan(0);
  });

  it('a pinça vai da vista alta à íntima e para no meio', () => {
    const rig = new CameraRig();
    rig.setHeight(8);
    expect(rig.height).toBe(8);
    expect(rig.pitch).toBeCloseTo((-35 * Math.PI) / 180, 5);
    rig.setHeight(16.5);
    expect(rig.height).toBeCloseTo(16.5, 5);
    expect(rig.pitch).toBeGreaterThan((-60 * Math.PI) / 180);
    expect(rig.pitch).toBeLessThan((-35 * Math.PI) / 180);
  });
});
