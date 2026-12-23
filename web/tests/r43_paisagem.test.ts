import { afterEach, describe, expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import {
  ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, alturaMaximaDaTela, limitesDaVista, margemDaVista, vistaAMais,
} from '../src/controls';
import { FrenteDaCorrida } from '../src/sim/camera3d';
import { Cacadores, type ConsultasCacador, type DefsCacadores, type JogadorCacador } from '../src/sim/cacadores';
import { BarraGiro, DedosNoGiro, DoisDedos } from '../src/sim/dois_dedos';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { CenarioVivo, DEFS_CENA } from '../src/sim/cenario_vivo';
import { DEFS_MICRO } from '../src/sim/microfauna';
import { A_MAIS_MAX, VISTA_LARGA, tetoNaVista } from '../src/sim/vista_larga';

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
    const VISTA_EM_PE = DEFS_MICRO.populacao.vista_m;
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

describe('R43: pinça e giro da tela', () => {
  it('um dedo na tela, ela gira, desce o segundo e os dois se afastam: aproxima pela distância de verdade', () => {
    const giro = new DedosNoGiro(), dedos = new DoisDedos();
    const mover = (id: number, p: { x: number; y: number }) => dedos.mover(id, giro.ponto(id, p));
    giro.baixar(1, { x: 100, y: 500 });
    dedos.baixar(1, { x: 100, y: 500 }, false, 10);
    giro.girou();
    mover(1, { x: 300, y: 200 });
    for (const [id, p] of giro.naTela()) dedos.mover(id, p);
    giro.baixar(2, { x: 400, y: 200 });
    expect(dedos.baixar(2, { x: 400, y: 200 }, false, 10)).toBe('dois_dedos');
    let altura = 10;
    for (let x = 410; x <= 500; x += 10) altura = mover(2, { x, y: 200 }).altura ?? altura;
    expect(altura).toBeLessThan(8);
    expect(altura).toBeGreaterThan(5);
  });
  it('dois dedos na pinça quando a tela gira: ela acaba ali, sem mexer no zoom', () => {
    const dedos = new DoisDedos();
    dedos.baixar(1, { x: 100, y: 500 }, false, 10);
    dedos.baixar(2, { x: 200, y: 500 }, false, 10);
    expect(dedos.soltarPar()).toBe(true);
    expect(dedos.mover(2, { x: 700, y: 100 })).toEqual({ girarPx: 0, altura: null, doGesto: false });
    dedos.soltar(1);
    expect(dedos.soltarPar()).toBe(false);
  });
});

describe('R43: quem nasce e some por distância segue a tela larga', () => {
  afterEach(() => { VISTA_LARGA.aMais = 0; });
  const Q: ConsultasCacador = { livre: () => true, queimando: () => false, mata: () => 1, agua: () => true };
  const DC = perigoJson.cacadores as unknown as DefsCacadores;
  it.each([0, 8, 12.5, A_MAIS_MAX])('com %f a mais, o caçador nasce em toda semente, e sempre fora da vista', (aMais) => {
    VISTA_LARGA.aMais = aMais;
    for (let s = 1; s <= 20; s++) {
      const cs = new Cacadores(DC, perigoJson.predador, s);
      const j: JogadorCacador = { x: 0, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, corridaMax: 5.8 };
      for (let t = 0; t < 600 && !cs.bichos.carnivoro; t += 0.5) cs.passo(0.5, 1, j, Q);
      const c = cs.bichos.carnivoro;
      expect(c, `semente ${s}`).toBeTruthy();
      expect(Math.hypot(c!.lugar.x, c!.lugar.z)).toBeGreaterThan(DEFS_MICRO.populacao.vista_m + aMais);
    }
  });
  it.each([8, 12.5, A_MAIS_MAX])('com %f a mais, os vagalumes da margem comprida vão até a borda da tela', (aMais) => {
    VISTA_LARGA.aMais = aMais;
    const margem = { prof: (_x: number, z: number) => (Math.abs(z) < 4 ? 0.2 : 0), bioma: () => 'planicie', junco: () => null, tronco: () => null };
    for (let s = 1; s <= 10; s++) {
      const c = new CenarioVivo(s);
      c.refazer(0, 0, margem, { posicao: 1, noite: true });
      const longe = [...c.seres.values()].map((v) => Math.hypot(v.x, v.z));
      expect(Math.max(...longe), `semente ${s}`).toBeGreaterThan(DEFS_MICRO.populacao.vista_m + aMais);
      expect(longe.length).toBeLessThanOrEqual(tetoNaVista(DEFS_CENA.populacao.max, DEFS_CENA.populacao.raio_m));
    }
  });
  it('o teto de bichos guarda o tanto por área', () => {
    expect(tetoNaVista(64, 28, 0)).toBe(64);
    expect(tetoNaVista(64, 28, 28)).toBe(256);
  });
});

it('R43: dedo na barra, a tela gira e outro desce no jogo: a vista não dá tranco', () => {
  const giro = new DedosNoGiro(), barra = new BarraGiro();
  giro.baixar(1, { x: 100, y: 20 });
  barra.baixar(1, 100);
  giro.girou();
  expect(barra.mover(1, giro.ponto(1, { x: 400, y: 20 }).x)).toBe(0);
  for (const [id, p] of giro.naTela()) barra.mover(id, p.x);
  expect(barra.mover(1, giro.ponto(1, { x: 401, y: 20 }).x)).toBe(1);
});
