import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_PADRAO, CameraRig } from '../src/controls';

describe('câmera ortográfica do port', () => {
  it('começa a 75% da distância máxima e projeta uma câmera ortográfica', () => {
    const rig = new CameraRig();
    rig.setViewport(720, 1280);
    rig.focusOn(0, 0, 0);
    expect(rig.camera).toBeInstanceOf(THREE.OrthographicCamera);
    expect(ALTURA_CAMERA_PADRAO).toBe(0.75 * ALTURA_CAMERA_MAX);
    expect(rig.height).toBeCloseTo(18.75, 5);
    // Pitch na mesma regra da pinça: 25 → −60°, 8 → −35°.
    expect(rig.pitch).toBeCloseTo(((-60 + 25 * (6.25 / 17)) * Math.PI) / 180, 5);
    expect(rig.camera.position.length()).toBeGreaterThan(0);
    expect(rig.camera.top).toBeCloseTo(9.375, 5);
    expect(rig.camera.right).toBeGreaterThan(0);
    // A pinça ainda chega à vista mais afastada.
    rig.setHeight(100);
    expect(rig.height).toBe(25);
    expect(rig.pitch).toBeCloseTo((-60 * Math.PI) / 180, 5);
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
