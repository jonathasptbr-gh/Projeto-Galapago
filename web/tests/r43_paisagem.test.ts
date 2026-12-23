import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, alturaMaximaDaTela, limitesDaVista, margemDaVista, vistaAMais,
} from '../src/controls';
import { FrenteDaCorrida } from '../src/sim/camera3d';
import { DedosNoGiro } from '../src/sim/dois_dedos';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';

const DEITADAS: Array<[number, number]> = [[640, 320], [780, 360], [844, 340], [915, 412]];

describe('R43: o zoom com a tela deitada', () => {
  it('em pé e no computador, a vista mais afastada é a de sempre; no celular deitado, ela não fica miúda', () => {
    for (const [w, h] of [[360, 640], [390, 844], [240, 420], [1280, 720], [1920, 1080]]) {
      expect(alturaMaximaDaTela(w, h)).toBe(ALTURA_CAMERA_MAX);
    }
    for (const [w, h] of DEITADAS) {
      const max = alturaMaximaDaTela(w, h);
      expect(h / max).toBeGreaterThanOrEqual(27.9);
      expect(max).toBeGreaterThan(ALTURA_CAMERA_MIN + 2); // sobra pinça
    }
    expect(alturaMaximaDaTela(600, 200)).toBeGreaterThan(ALTURA_CAMERA_MIN);
  });
  it('girar guarda o ponto da pinça, e desgirar devolve o zoom de antes', () => {
    for (const altura of [ALTURA_CAMERA_MIN, 9, 14, ALTURA_CAMERA_MAX]) {
      const rig = new CameraRig();
      rig.setViewport(360, 780);
      rig.setHeight(altura);
      const pitch = rig.pitch;
      rig.setViewport(780, 360);
      expect(rig.height).toBeLessThanOrEqual(rig.alturaMax);
      if (altura === ALTURA_CAMERA_MAX) expect(rig.height).toBeCloseTo(rig.alturaMax, 9);
      if (altura === ALTURA_CAMERA_MIN) expect(rig.height).toBeCloseTo(ALTURA_CAMERA_MIN, 9);
      rig.setViewport(360, 780);
      expect(rig.height).toBeCloseTo(altura, 9);
      expect(rig.pitch).toBeCloseTo(pitch, 9);
    }
  });
});

describe('R43: a tela deitada mostra mais dos lados', () => {
  it('ela fica na tela com a vista adiantada, em todo zoom, rumo e giro', () => {
    for (const [w, h] of DEITADAS) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      for (let altura = ALTURA_CAMERA_MIN; altura <= rig.alturaMax; altura += 1) {
        rig.setHeight(altura);
        for (let g = 0; g < 360; g += 45) {
          const f = new FrenteDaCorrida();
          const a = (g * Math.PI) / 180;
          for (let i = 0; i < 60; i++) f.rumo({ dx: 9 * Math.cos(a), dz: 9 * Math.sin(a), arco: 9, total: 9 }, altura, 0.05);
          rig.yaw = 0.7;
          const foco = f.foco({ altura, aspect: rig.aspect, yaw: rig.yaw, pitch: rig.pitch });
          rig.focusOn(foco.x, 0, foco.z);
          rig.manterNaVista(0, 0, 0);
          rig.camera.updateMatrixWorld();
          const p = rig.focus.clone().set(0, 0, 0).project(rig.camera);
          const lim = limitesDaVista(altura, rig.aspect);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(lim.x + 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(-lim.baixo - 1e-6);
          expect(p.y).toBeLessThanOrEqual(lim.cima + 1e-6);
        }
      }
    }
  });
  it('a distância a mais é 0 em pé e cobre o canto da tela deitada a partir dela, em todo zoom', () => {
    expect(vistaAMais(390 / 844, ALTURA_CAMERA_MAX)).toBe(0);
    expect(vistaAMais(1, ALTURA_CAMERA_MAX)).toBe(0);
    const VISTA_EM_PE = JSON.parse(readFileSync('../dados/microfauna.json', 'utf8')).populacao.vista_m as number;
    for (const [w, h] of DEITADAS) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      const alcance = VISTA_EM_PE + vistaAMais(rig.aspect, rig.alturaMax);
      for (let altura = ALTURA_CAMERA_MIN; altura <= rig.alturaMax; altura += 0.5) {
        rig.setHeight(altura);
        const f = new FrenteDaCorrida();
        for (let i = 0; i < 60; i++) f.rumo({ dx: 9, dz: 0, arco: 9, total: 9 }, altura, 0.05);
        const foco = f.foco({ altura, aspect: rig.aspect, yaw: 0, pitch: rig.pitch });
        rig.focusOn(foco.x, 0, foco.z);
        rig.camera.updateMatrixWorld();
        for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
          const p = rig.screenToGround(x, y, { left: 0, top: 0, width: w, height: h } as DOMRect)!;
          expect(Math.hypot(p.x, p.z), `${w}x${h} altura ${altura}`).toBeLessThan(alcance);
        }
      }
    }
  });
  it('a janela do mapa troca mais cedo que em pé, sem ir ao teto da margem à toa', () => {
    for (const [w, h] of DEITADAS) {
      const m = margemDaVista(w / h, alturaMaximaDaTela(w, h));
      expect(m).toBeGreaterThanOrEqual(MARGEM_JANELA);
      expect(m).toBeLessThanOrEqual(margemDaVista(w / h));
    }
  });
});

describe('R43: a tela gira com o dedo nela', () => {
  it('o traço segue sem salto: o 1º evento depois do giro não anda, e os seguintes andam o do dedo', () => {
    const d = new DedosNoGiro();
    d.baixar(1, { x: 100, y: 500 });
    expect(d.ponto(1, { x: 120, y: 480 })).toEqual({ x: 120, y: 480 });
    d.girou();
    expect(d.ponto(1, { x: 480, y: 240 })).toEqual({ x: 120, y: 480 });
    expect(d.ponto(1, { x: 490, y: 235 })).toEqual({ x: 130, y: 475 });
    d.girou();
    expect(d.ponto(1, { x: 30, y: 30 })).toEqual({ x: 130, y: 475 });
    d.soltar(1);
    d.baixar(1, { x: 7, y: 8 });
    expect(d.ponto(1, { x: 9, y: 8 })).toEqual({ x: 9, y: 8 });
  });
  it('dois dedos: a distância entre eles não muda no giro (nem zoom nem salto)', () => {
    const d = new DedosNoGiro();
    d.baixar(1, { x: 100, y: 500 });
    d.baixar(2, { x: 200, y: 500 });
    d.girou();
    const a = d.ponto(1, { x: 500, y: 300 }), b = d.ponto(2, { x: 500, y: 200 });
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBe(100);
  });
});
