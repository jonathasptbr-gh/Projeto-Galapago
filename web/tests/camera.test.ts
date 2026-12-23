import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ALTURA_CAMERA_MAX,
  ALTURA_CAMERA_MIN,
  ALTURA_CAMERA_PADRAO,
  CameraRig,
  PITCH_LONGE_GRAUS,
  PITCH_PERTO_GRAUS,
} from '../src/controls';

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
    // Vista íntima (2026-12-16): −23° (era −32,1° até a 0.1.45).
    expect(PITCH_PERTO_GRAUS).toBe(-23);
    expect(rig.pitch).toBeCloseTo(-23 * DEG, 5);
    rig.setHeight(12);
    expect(rig.height).toBeCloseTo(12, 5);
    const p12 = rig.pitch;
    rig.setHeight(7);
    expect(rig.pitch).toBeGreaterThan(p12); // aproximando, deita
    // Gradativo: o mesmo passo em toda a pinça (≈ 2,2° por unidade de altura).
    const passo = ((PITCH_PERTO_GRAUS - PITCH_LONGE_GRAUS) / (18.75 - 6)) * DEG;
    for (let h = 6; h < 18.7; h += 0.25) {
      rig.setHeight(h);
      const a = rig.pitch;
      rig.setHeight(h + 0.25);
      expect(a - rig.pitch).toBeCloseTo(passo * 0.25, 9);
    }
    expect(passo / DEG).toBeLessThan(2.3);
  });

  it('parado, o animal fica no centro da tela em todo zoom, em pé e deitado, no morro também', () => {
    for (const [w, h] of [[411, 839], [839, 411], [640, 320]]) for (let a = ALTURA_CAMERA_MIN; a <= ALTURA_CAMERA_MAX; a += 0.75) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      rig.setHeight(a);
      rig.ajustePitch = -0.3;
      rig.focusOn(5, 3, -7);
      rig.camera.updateMatrixWorld();
      const n = rig.focus.clone().project(rig.camera);
      expect(Math.hypot(n.x, n.y), `${w}x${h} altura ${a}`).toBeLessThan(1e-6);
      rig.manterNaVista(5, 3, -7, 1 / 60, 1);
      expect(rig.focus.toArray()).toEqual([5, 3, -7]);
    }
  });
});
