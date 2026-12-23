import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import * as THREE from 'three';
import {
  ALTURA_CAMERA_MAX,
  ALTURA_CAMERA_MIN,
  ALTURA_CAMERA_PADRAO,
  CameraRig,
  DESLOCA_TELA_INTIMO,
  PITCH_LONGE_GRAUS,
  PITCH_PERTO_GRAUS,
} from '../src/controls';
import { CAMERA_FRENTE } from '../src/sim/camera3d';
import { CAMERA_PROXIMA } from '../src/sim/camera_proxima';

const DEG = Math.PI / 180;

describe('câmera ortográfica do port', () => {
  afterEach(() => { CAMERA_FRENTE.ligada = true; });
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

  it('CÂMERA NA FRENTE vale na hora: desligada o quadro sobe, ligada ele volta ao centro', () => {
    const rig = new CameraRig();
    rig.setHeight(ALTURA_CAMERA_MIN);
    const y = (): number => {
      rig.updatePosition();
      rig.camera.updateMatrixWorld();
      return rig.focus.clone().project(rig.camera).y;
    };
    expect(y()).toBeCloseTo(0, 6);
    CAMERA_FRENTE.ligada = false;
    try { expect(y()).toBeCloseTo(-DESLOCA_TELA_INTIMO, 6); } finally { CAMERA_FRENTE.ligada = true; }
    expect(y()).toBeCloseTo(0, 6);
  });

  it('sem a CÂMERA NA FRENTE, na vista íntima o foco fica no terço de baixo da tela; na de partida, no centro', () => {
    // A conta exata é a da ortográfica; a de perto está em `cp1_camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
    CAMERA_FRENTE.ligada = false;
    const rig = new CameraRig();
    rig.setViewport(411, 839);
    for (const yaw of [0, 1.1, -2.5]) {
      rig.yaw = yaw;
      rig.focusOn(5, 3, -7);
      rig.setHeight(ALTURA_CAMERA_MIN);
      rig.camera.updateMatrixWorld();
      const ndc = rig.focus.clone().project(rig.camera);
      expect(ndc.x).toBeCloseTo(0, 6);
      expect(ndc.y).toBeCloseTo(-DESLOCA_TELA_INTIMO, 6);
      expect(ndc.y).toBeLessThan(-1 / 3); // terço de baixo
      // O centro da tela cai no plano do foco, à frente do animal.
      const c = rig.centroTela.clone();
      expect(c.y).toBeCloseTo(3, 6);
      const cn = c.clone().project(rig.camera);
      expect(cn.x).toBeCloseTo(0, 6);
      expect(cn.y).toBeCloseTo(0, 6);
      const frente = new THREE.Vector3();
      rig.camera.getWorldDirection(frente);
      frente.y = 0;
      expect(c.clone().sub(rig.focus).dot(frente)).toBeGreaterThan(2);
      // A câmera continua no raio do foco (cone de oclusão, tilt-shift).
      const dirAoFoco = rig.focus.clone().sub(rig.camera.position).normalize();
      expect(dirAoFoco.dot(rig.camera.getWorldDirection(new THREE.Vector3()))).toBeCloseTo(1, 9);
      // A pinça pela tela acha o mesmo chão (o raio respeita o quadro deslocado).
      const rect = { left: 0, top: 0, width: 411, height: 839 } as DOMRect;
      const sy = ((1 - ndc.y) / 2) * 839;
      const chao = rig.screenToGround(205.5, sy, rect, 3);
      expect(chao).not.toBeNull();
      expect(chao!.distanceTo(rig.focus)).toBeLessThan(1e-4);

      rig.setHeight(ALTURA_CAMERA_MAX);
      rig.camera.updateMatrixWorld();
      expect(rig.focus.clone().project(rig.camera).y).toBeCloseTo(0, 6);
      expect(rig.centroTela.distanceTo(rig.focus)).toBeLessThan(1e-9);
      // Gradual desde o início da pinça: o foco desce na tela em reta com a altura.
      let antes = 0;
      for (let h = ALTURA_CAMERA_MAX - 0.5; h >= ALTURA_CAMERA_MIN; h -= 0.5) {
        rig.setHeight(h);
        rig.camera.updateMatrixWorld();
        const y = rig.focus.clone().project(rig.camera).y;
        const t = (ALTURA_CAMERA_MAX - h) / (ALTURA_CAMERA_MAX - ALTURA_CAMERA_MIN);
        expect(y).toBeCloseTo(-DESLOCA_TELA_INTIMO * t, 6);
        expect(y).toBeLessThan(antes);
        antes = y;
      }
    }
  });
});
