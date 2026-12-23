import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import {
  ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, escalaDaTela, limitesDaVista, margemDaVista, vistaAMais,
} from '../src/controls';
import { ALTURA_ABAIXO, ALTURA_ACIMA, FAIXAS_SOMBRA, caixaDaSombra } from '../src/caixa_sombra';
import { CAMERA_PROXIMA, MARGEM_PROXIMA } from '../src/sim/camera_proxima';
import { FrenteDaCorrida } from '../src/sim/camera3d';
import { Cacadores, type ConsultasCacador, type DefsCacadores, type JogadorCacador } from '../src/sim/cacadores';
import { BarraGiro, DedosNoGiro, DoisDedos } from '../src/sim/dois_dedos';
import { CenarioVivo, DEFS_CENA } from '../src/sim/cenario_vivo';
import { DEFS_MICRO } from '../src/sim/microfauna';
import { A_MAIS_MAX, VISTA_LARGA, tetoNaVista } from '../src/sim/vista_larga';

const DEITADAS: Array<[number, number]> = [[640, 320], [780, 360], [844, 340], [915, 412]];

/** Os 5 pontos da faixa da pinça, da mínima à de partida. */
const PINCA = [0, 0.25, 0.5, 0.75, 1].map((t) => ALTURA_CAMERA_MIN + t * (ALTURA_CAMERA_MAX - ALTURA_CAMERA_MIN));

/** Um metro do lobo na tela: px de lado, em pé (y) e no chão para a frente, e onde os pés dele ficam abaixo do meio (fração da meia tela). */
function loboNaTela(rig: CameraRig, w: number, h: number): { lado: number; alto: number; fundo: number; pes: number } {
  rig.focusOn(3, 1, -2);
  rig.camera.updateMatrixWorld();
  const px = (dx: number, dy: number, dz: number): [number, number] => {
    const p = rig.focus.clone();
    p.x += dx; p.y += dy; p.z += dz;
    p.project(rig.camera);
    return [(p.x * w) / 2, (p.y * h) / 2];
  };
  const o = px(0, 0, 0);
  return { lado: px(1, 0, 0)[0] - o[0], alto: px(0, 1, 0)[1] - o[1], fundo: px(0, 0, -1)[1] - o[1], pes: o[1] / (h / 2) };
}

describe('R43: o zoom com a tela deitada', () => {
  it('o lobo tem o mesmo tamanho e a mesma inclinação em pé e deitado, em toda a pinça', () => {
    for (const [w, h] of DEITADAS) for (const altura of PINCA) {
      const emPe = new CameraRig(), deitado = new CameraRig();
      emPe.setViewport(h, w);
      deitado.setViewport(w, h);
      for (const rig of [emPe, deitado]) rig.setHeight(altura);
      expect(deitado.pitch).toBe(emPe.pitch);
      const a = loboNaTela(emPe, h, w), b = loboNaTela(deitado, w, h);
      for (const k of ['lado', 'alto', 'fundo', 'pes'] as const) expect(b[k], `${w}x${h} altura ${altura} ${k}`).toBeCloseTo(a[k], 6);
      expect(a.lado).toBeCloseTo(w / altura, 6);
    }
  });
  it('sem tocar na pinça, as duas telas partem do mesmo zoom', () => {
    const emPe = new CameraRig(), deitado = new CameraRig();
    emPe.setViewport(360, 780);
    deitado.setViewport(780, 360);
    expect(deitado.height).toBe(emPe.height);
    expect(loboNaTela(deitado, 780, 360).lado).toBeCloseTo(loboNaTela(emPe, 360, 780).lado, 6);
  });
  it('girar no meio do jogo não mexe no tamanho nem na inclinação, mesmo se as barras do navegador mudam a tela', () => {
    for (const altura of PINCA) {
      const rig = new CameraRig();
      rig.setViewport(360, 660);
      rig.setHeight(altura);
      const pitch = rig.pitch, antes = loboNaTela(rig, 360, 660);
      rig.setViewport(780, 300);
      expect(loboNaTela(rig, 780, 300).lado).toBeCloseTo(antes.lado, 6);
      expect(rig.pitch).toBe(pitch);
      rig.setViewport(360, 660);
      expect(loboNaTela(rig, 360, 660)).toEqual(antes);
      expect(rig.height).toBe(altura);
    }
  });
  it('em pé e no computador a tela mostra a altura da pinça; deitado, menos', () => {
    for (const [w, h] of [[360, 640], [390, 844], [240, 420], [600, 600], [1280, 720], [1920, 1080], [2560, 1080]]) expect(escalaDaTela(w, h)).toBe(1);
    for (const [w, h] of DEITADAS) expect(escalaDaTela(w, h)).toBeCloseTo(h / w, 9);
    // A janela baixa do computador não é um celular deitado.
    const pc = new CameraRig();
    pc.setViewport(1366, 400, false);
    expect(pc.alturaNaTela).toBe(ALTURA_CAMERA_MAX);
  });
});

describe('R43: a tela deitada mostra mais dos lados', () => {
  it('ela fica na tela com a vista adiantada, em todo zoom, rumo e giro', () => {
    for (const [w, h] of DEITADAS) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      for (let altura = ALTURA_CAMERA_MIN; altura <= ALTURA_CAMERA_MAX; altura += 1) {
        rig.setHeight(altura);
        for (let g = 0; g < 360; g += 45) {
          const f = new FrenteDaCorrida();
          const a = (g * Math.PI) / 180;
          for (let i = 0; i < 60; i++) f.rumo({ dx: 9 * Math.cos(a), dz: 9 * Math.sin(a), arco: 9, total: 9 }, altura, 0.05);
          rig.yaw = 0.7;
          const foco = f.foco(rig.vistaDaFrente());
          rig.focusOn(foco.x, 0, foco.z);
          // O adianto já para antes do limite: quem segura a vista na borda é o tranco, não o caminho (na tela de 340, as patas pedem uns cm).
          const antes = rig.focus.clone();
          rig.manterNaVista(0, 0, 0);
          expect(rig.focus.distanceTo(antes), `${w}x${h} altura ${altura} rumo ${g}`).toBeLessThan(h < 350 ? 0.1 : 1e-6);
          rig.camera.updateMatrixWorld();
          const p = rig.focus.clone().set(0, 0, 0).project(rig.camera);
          const lim = limitesDaVista(rig.alturaNaTela, rig.aspect);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(lim.x + 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(-lim.baixo - 1e-6);
          expect(p.y).toBeLessThanOrEqual(lim.cima + 1e-6);
        }
      }
    }
  });
  it('a distância a mais é 0 em pé e cobre o canto da tela deitada a partir dela, em todo zoom', () => {
    expect(vistaAMais(390 / 844, 1)).toBe(0);
    expect(vistaAMais(1, 1)).toBe(0);
    const VISTA_EM_PE = DEFS_MICRO.populacao.vista_m;
    for (const [w, h] of [...DEITADAS, [1280, 720]]) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      const alcance = VISTA_EM_PE + vistaAMais(rig.aspect, rig.escala);
      for (let altura = ALTURA_CAMERA_MIN; altura <= ALTURA_CAMERA_MAX; altura += 0.5) {
        rig.setHeight(altura);
        const f = new FrenteDaCorrida();
        for (let i = 0; i < 60; i++) f.rumo({ dx: 9, dz: 0, arco: 9, total: 9 }, altura, 0.05);
        const foco = f.foco(rig.vistaDaFrente());
        rig.focusOn(foco.x, 0, foco.z);
        rig.camera.updateMatrixWorld();
        for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
          const p = rig.screenToGround(x, y, { left: 0, top: 0, width: w, height: h } as DOMRect)!;
          expect(Math.hypot(p.x, p.z), `${w}x${h} altura ${altura}`).toBeLessThan(alcance);
        }
      }
    }
  });
  it('no celular deitado nada muda de distância; no computador, sim', () => {
    for (const [w, h] of DEITADAS) {
      expect(vistaAMais(w / h, escalaDaTela(w, h))).toBe(0);
      expect(margemDaVista(w / h, escalaDaTela(w, h))).toBe(MARGEM_PROXIMA);
    }
    expect(vistaAMais(1280 / 720, 1)).toBeGreaterThan(5);
    // A da câmera próxima já cobre 16:9; a tela mais larga pede mais.
    expect(margemDaVista(1280 / 720)).toBe(MARGEM_PROXIMA);
    expect(margemDaVista(2.3)).toBeGreaterThan(MARGEM_PROXIMA);
  });
  it('a caixa da sombra cobre o que a tela deitada mostra e não pede mapa maior que em pé', () => {
    // A conta exata é a da ortográfica; a de perto está em `cp1_camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
    for (const [w, h] of DEITADAS) for (const f of ['perto', 'longe'] as const) {
      const d = caixaDaSombra(w / h, 4096, 16384, FAIXAS_SOMBRA[f], escalaDaTela(w, h)), p = caixaDaSombra(h / w, 4096, 16384, FAIXAS_SOMBRA[f]);
      expect(d.mapaX * d.mapaY).toBeLessThanOrEqual(p.mapaX * p.mapaY);
      const rig = new CameraRig();
      rig.setViewport(w, h);
      for (const altura of FAIXAS_SOMBRA[f]) {
        rig.setHeight(altura);
        rig.focusOn(0, 0, 0);
        rig.camera.updateMatrixWorld();
        for (const y of [ALTURA_ACIMA, -ALTURA_ABAIXO]) for (const [x, z] of [[0, 0], [w, 0], [0, h], [w, h]]) {
          const q = rig.screenToGround(x, z, { left: 0, top: 0, width: w, height: h } as DOMRect, y)!;
          expect(Math.hypot(q.x - rig.centroTela.x, q.z - rig.centroTela.z)).toBeLessThanOrEqual(d.meiaX);
        }
      }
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
