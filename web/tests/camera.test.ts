import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, ALTURA_CAMERA_PADRAO, CameraRig } from '../src/controls';

const DEG = Math.PI / 180;

describe('câmera ortográfica do port', () => {
  it('começa na distância máxima (18,75) e projeta uma câmera ortográfica', () => {
    const rig = new CameraRig();
    rig.setViewport(720, 1280);
    rig.focusOn(0, 0, 0);
    expect(rig.camera).toBeInstanceOf(THREE.OrthographicCamera);
    expect(ALTURA_CAMERA_PADRAO).toBe(ALTURA_CAMERA_MAX);
    expect(ALTURA_CAMERA_MAX).toBe(18.75);
    expect(ALTURA_CAMERA_MIN).toBe(6);
    expect(rig.height).toBeCloseTo(18.75, 5);
    // O mesmo pitch de partida de antes (a reta 25 → −60°, 8 → −35°).
    expect(rig.pitch).toBeCloseTo((-60 + 25 * (6.25 / 17)) * DEG, 5);
    expect(rig.camera.position.length()).toBeGreaterThan(0);
    expect(rig.camera.top).toBeCloseTo(9.375, 5);
    expect(rig.camera.right).toBeGreaterThan(0);
    // A pinça não passa da máxima.
    rig.setHeight(100);
    expect(rig.height).toBe(18.75);
  });

  it('a pinça vai da vista alta à íntima, que fica mais deitada', () => {
    const rig = new CameraRig();
    rig.setHeight(0);
    expect(rig.height).toBe(6);
    expect(rig.pitch).toBeCloseTo((-60 + 25 * (19 / 17)) * DEG, 5); // ≈ −32,1°
    // Nos 8 de antes, o pitch continua o mesmo de antes.
    rig.setHeight(8);
    expect(rig.pitch).toBeCloseTo(-35 * DEG, 5);
    rig.setHeight(12);
    expect(rig.height).toBeCloseTo(12, 5);
    const p12 = rig.pitch;
    rig.setHeight(7);
    expect(rig.pitch).toBeGreaterThan(p12); // aproximando, deita
  });
});
