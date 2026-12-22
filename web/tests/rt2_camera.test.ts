import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import {
  ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, TREMOR, limitesDaVista, margemDaVista,
} from '../src/controls';
import { CameraAuto, FRENTE_MAX, FrenteDaCorrida, GIRO_NA_MAO_PX, type QuadroCameraAuto } from '../src/sim/camera3d';
import { Corpo, type Defs } from '../src/sim/corpo';
import { deslizarJanela, MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { v2, wrapPi } from '../src/sim/vec';

const DT = 1 / 60;

describe('CAM-1: ela não sai da tela', () => {
  it('com o foco longe dela, a vista anda só o que falta, em qualquer zoom, giro e tela', () => {
    const r = new Rng(3);
    for (let k = 0; k < 600; k++) {
      const rig = new CameraRig();
      rig.setViewport(...([[360, 780], [780, 360], [600, 600]][k % 3] as [number, number]));
      rig.yaw = r.range(-3.14, 3.14);
      rig.setHeight(r.range(ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX));
      rig.ajustePitch = k % 4 ? 0 : r.range(-0.4, 0);
      rig.focusOn(10, 2, -5);
      const p = rig.focus.clone();
      p.x += r.range(-14, 14); p.y += r.range(-1, 1); p.z += r.range(-14, 14);
      const na = (): [number, number] => {
        rig.camera.updateMatrixWorld();
        const n = p.clone().project(rig.camera);
        return [n.x, n.y];
      };
      const [x0, y0] = na();
      const antes = rig.focus.clone();
      rig.manterNaVista(p.x, p.y, p.z);
      const [x, y] = na();
      const preso = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
      const lim = limitesDaVista(rig.height, rig.aspect);
      expect(x).toBeCloseTo(preso(x0, -lim.x, lim.x), 5);
      expect(y).toBeCloseTo(preso(y0, -lim.baixo, lim.cima), 5);
      // o corpo inteiro: patas e garupa, meio metro para cada lado do ponto, no chão dela
      for (let g = 0; g < 360; g += 45) {
        const q = p.clone();
        q.x += 0.5 * Math.cos(g); q.y -= 0.55; q.z += 0.5 * Math.sin(g);
        q.project(rig.camera);
        expect(Math.max(Math.abs(q.x), -q.y), `altura ${rig.height}`).toBeLessThan(1);
      }
      expect(rig.focus.y).toBe(antes.y);
      if (x === x0 && y === y0) expect(rig.focus.equals(antes)).toBe(true);
    }
  });
  it('ponto inválido não move a vista', () => {
    const rig = new CameraRig();
    rig.focusOn(1, 2, 3);
    rig.manterNaVista(Number.NaN, 0, 0);
    expect(rig.focus.toArray()).toEqual([1, 2, 3]);
  });
});

describe('CAM-2: o canto da vista fica dentro da janela', () => {
  it('andando para qualquer lado, em qualquer tela, com o foco adiantado e a troca 1 célula atrasada', () => {
    for (const [w, h] of [[360, 780], [780, 360], [915, 412], [1280, 720]]) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      const m = margemDaVista(rig.aspect);
      for (let g = 0; g < 360; g += 5) {
        // o corpo no limite da troca, no canto da janela, com a vista adiantada para fora
        rig.yaw = (g * Math.PI) / 180;
        const corpo = m - 1;
        rig.focusOn(corpo - 4.2 * Math.SQRT1_2, 0, corpo - 4.2 * Math.SQRT1_2);
        rig.camera.updateMatrixWorld();
        for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) {
          const p = rig.screenToGround(cx, cy, { left: 0, top: 0, width: w, height: h } as DOMRect)!;
          expect(Math.min(p.x, p.z), `${w}x${h} giro ${g}`).toBeGreaterThan(0);
        }
      }
    }
  });
  it('na tela muito larga, o foco recua só o que falta para o canto não passar da janela', () => {
    for (const [w, h] of [[915, 340], [915, 320], [2560, 1080]]) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      const m = margemDaVista(rig.aspect);
      const canto = (): number => {
        rig.camera.updateMatrixWorld();
        const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([a, b]) => rig.screenToGround(a, b, { left: 0, top: 0, width: w, height: h } as DOMRect)!);
        return Math.min(...pts.flatMap((p) => [p.x - o.x, p.z - o.y, o.x + 80 - p.x, o.y + 80 - p.z]));
      };
      const o = { x: 112, y: -128 }; // a cena é o mundo: a janela raramente começa em 0
      let vazios = 0;
      for (let g = 0; g < 360; g += 5) {
        rig.yaw = (g * Math.PI) / 180;
        for (const s of [1, -1]) {
          rig.focusOn(o.x + (s > 0 ? m - 5 : 85 - m), 0, o.y + (s > 0 ? m - 5 : 85 - m));
          if (canto() < 0) vazios++;
          rig.manterNaJanela(o, 80);
          expect(canto(), `${w}x${h} giro ${g}`).toBeGreaterThan(0);
          expect(Math.abs(rig.focus.x - o.x - 40)).toBeGreaterThan(5); // só o que falta
        }
      }
      expect(vazios).toBeGreaterThan(0);
      rig.focusOn(o.x + 40, 0, o.y + 40);
      rig.manterNaJanela(o, 80);
      expect(rig.focus.toArray()).toEqual([o.x + 40, 0, o.y + 40]);
    }
  });
  it('no retrato a margem é a de sempre, e nenhuma faz a janela ir e voltar', () => {
    expect(margemDaVista(360 / 780)).toBe(MARGEM_JANELA);
    expect(margemDaVista(915 / 412)).toBeGreaterThan(MARGEM_JANELA);
    for (const aspecto of [0.4, 1, 1.8, 2.3, 4]) {
      const m = margemDaVista(aspecto);
      const d = deslizarJanela(0, 0, m - 0.01, 40, m);
      expect(d.dx).toBe(-16);
      // logo depois da troca, voltar 3 células não a desfaz
      expect(deslizarJanela(d.origemX, 0, m - 0.01 + 16 + 3, 40, m).mudou).toBe(false);
    }
  });
});

describe('CF2: o giro da mão vale até o próximo traço', () => {
  const q = (yaw: number, mais: Partial<QuadroCameraAuto> = {}): QuadroCameraAuto =>
    ({ dx: 300, dz: 0, ndcX: 0, desenhando: false, altura: 12, yaw, ...mais });
  const rodar = (c: CameraAuto, yaw: number, s: number, mais?: Partial<QuadroCameraAuto>): number => {
    for (let t = 0; t < s; t += DT) yaw = wrapPi(yaw + c.giro(DT, q(yaw, mais)));
    return yaw;
  };
  it('sem mão, vira para o fim do caminho; com a mão, fica; o traço novo a religa', () => {
    const c = new CameraAuto(true);
    c.tracoNovo();
    expect(rodar(c, 0, 0.6)).toBe(0); // a espera do começo
    expect(rodar(c, 0, 8)).toBeCloseTo(-Math.PI / 2, 1);
    c.girouNaMao(1); // encostar na barra não é girar
    expect(rodar(c, 1, 8)).toBeCloseTo(-Math.PI / 2, 1);
    c.girouNaMao(-GIRO_NA_MAO_PX - 1);
    expect(rodar(c, 1, 8)).toBe(1);
    c.esperar(); // um toque não é traço
    expect(rodar(c, 1, 8)).toBe(1);
    c.tracoNovo();
    expect(rodar(c, 1, 8)).toBeCloseTo(-Math.PI / 2, 1);
  });
  it('vira devagar: 45°/s no máximo no meio da tela, e freia ao chegar', () => {
    const c = new CameraAuto(true);
    c.tracoNovo();
    rodar(c, 0, 0.8);
    const grau = Math.PI / 180;
    // de costas para o fim do caminho: o teto
    expect(Math.abs(c.giro(0.1, q(Math.PI / 2))) / grau).toBeCloseTo(4.5, 6);
    // a 10° do fim: a fração 1 − e^(−dt/1,2)
    expect(Math.abs(c.giro(0.1, q(-Math.PI / 2 + 10 * grau))) / grau).toBeCloseTo(10 * (1 - Math.exp(-0.1 / 1.2)), 6);
    // na borda, desenhando: 0,35 s
    expect(Math.abs(c.giro(0.1, q(-Math.PI / 2 + 10 * grau, { ndcX: 1, desenhando: true }))) / grau).toBeCloseTo(10 * (1 - Math.exp(-0.1 / 0.35)), 6);
  });
  it('perto da borda a espera é curta e o giro, rápido; desligada ou de caminho curto, não vira', () => {
    const vira = (mais: Partial<QuadroCameraAuto>): number => {
      const c = new CameraAuto(true);
      c.tracoNovo();
      return Math.abs(rodar(c, 0, 1, mais));
    };
    expect(vira({ ndcX: -0.95, desenhando: true })).toBeGreaterThan(vira({ ndcX: 0.95 }));
    expect(vira({ ndcX: 0.95 })).toBeGreaterThan(2 * vira({}));
    expect(vira({ dx: 15 })).toBe(0);
    expect(vira({ dx: 15, altura: 6 })).toBeGreaterThan(0);
    expect(new CameraAuto(false).giro(DT, q(0))).toBe(0);
  });
});

describe('CAM1b: o segundo toque para a câmera automática até o fim daquele caminho', () => {
  it('pausada, não vira mais; o traço novo a religa', () => {
    const c = new CameraAuto(true);
    const q: QuadroCameraAuto = { dx: 300, dz: 0, ndcX: 0, desenhando: false, altura: 12, yaw: 0 };
    c.tracoNovo();
    for (let k = 0; k < 60; k++) c.giro(DT, q);
    expect(c.giro(DT, q)).not.toBe(0);
    c.pausar();
    c.esperar();
    for (let k = 0; k < 300; k++) expect(c.giro(DT, q)).toBe(0);
    c.tracoNovo();
    for (let k = 0; k < 60; k++) c.giro(DT, q);
    expect(c.giro(DT, q)).not.toBe(0);
  });
});

describe('R24: perto, a vista vai para o lado e para baixo da corrida', () => {
  /** Corre `s` segundos no rumo (x, z) a `v` u/s, com a mola de verdade; devolve onde ela fica na tela. */
  const correr = (x: number, z: number, v: number, altura: number, s = 3, w = 360, h = 780, yaw = 0): { x: number; y: number; repouso: number } => {
    const rig = new CameraRig();
    rig.setViewport(w, h);
    rig.setHeight(altura);
    rig.yaw = yaw;
    const p = { x: 40, z: 40 };
    rig.focusOn(p.x, 0, p.z);
    const na = (): { x: number; y: number } => {
      rig.camera.updateMatrixWorld();
      const n = rig.focus.clone().set(p.x, 0, p.z).project(rig.camera);
      return { x: n.x, y: n.y };
    };
    const repouso = na().y;
    const f = new FrenteDaCorrida();
    for (let k = 0; k < s * 60; k++) {
      p.x += x * v * DT; p.z += z * v * DT;
      f.medir(x * v * DT, z * v * DT, DT);
      const o = f.foco({ adianteX: x * 6, adianteZ: z * 6, altura, aspect: rig.aspect, yaw: rig.yaw, pitch: rig.pitch });
      const junto = f.junto(DT);
      rig.focus.x += junto.x; rig.focus.z += junto.z;
      rig.elasticFollow(p.x + o.x, 0, p.z + o.z, DT);
    }
    return { ...na(), repouso };
  };
  it('na arrancada ela nem encosta no lado para onde corre', () => {
    for (const s of [0.05, 0.1, 0.2, 0.3, 0.5]) expect(correr(-1, 0, 5.8, 7, s).x, `${s} s`).toBeGreaterThan(-0.12);
    expect(correr(-1, 0, 5.8, 7, 0.5).x).toBeGreaterThan(0.1);
  });
  it('correndo para a esquerda ela fica à direita da tela; para baixo, em cima; em qualquer velocidade e zoom perto', () => {
    for (const altura of [6, 9, 12]) for (const v of [3.4, 5.8]) {
      const esq = correr(-1, 0, v, altura), dir = correr(1, 0, v, altura), baixo = correr(0, 1, v, altura), cima = correr(0, -1, v, altura);
      const de = `altura ${altura}, ${v} u/s`;
      expect(esq.x, de).toBeGreaterThan(0.35);
      expect(esq.x, de).toBeLessThan(FRENTE_MAX.lado + 0.03);
      expect(dir.x, de).toBeCloseTo(-esq.x, 6);
      expect(baixo.y - baixo.repouso, de).toBeGreaterThan(0.4);
      expect(baixo.y - baixo.repouso, de).toBeLessThan(FRENTE_MAX.baixo + 0.03);
      expect(cima.y - cima.repouso, de).toBeLessThan(-0.2);
      expect(cima.y - cima.repouso, de).toBeGreaterThan(-FRENTE_MAX.cima - 0.03);
    }
    // com a vista girada, o lado é o da tela
    expect(correr(0, -1, 5.8, 8, 3, 360, 780, Math.PI / 2).x).toBeLessThan(-0.35);
  });
  it('parada, volta ao centro; na pausa, não se mexe; salto inválido não entra', () => {
    const f = new FrenteDaCorrida();
    const v = { adianteX: 0, adianteZ: 0, altura: 8, aspect: 0.5, yaw: 0, pitch: -0.5 };
    for (let k = 0; k < 60; k++) f.medir(5 * DT, 0, DT);
    const correndo = f.foco(v);
    expect(correndo.x).toBeGreaterThan(0.9);
    f.medir(0, 0, 0);
    f.medir(Number.NaN, 0, DT);
    expect(f.foco(v)).toEqual(correndo);
    for (let k = 0; k < 180; k++) f.medir(0, 0, DT);
    expect(f.foco(v).x).toBeCloseTo(0, 3);
  });
});

describe('R31: a câmera chacoalha no esbarrão', () => {
  it('o quadro treme pouco, morre em 0,35 s e não leva o foco nem o centro da tela', () => {
    const rig = new CameraRig();
    rig.focusOn(3, 1, 4);
    const parada = rig.camera.position.clone(), centro = rig.centroTela.clone();
    rig.chacoalhar();
    let maior = 0, trocas = 0, antes = 0;
    for (let k = 0; k < 20; k++) {
      rig.passoTremor(DT);
      rig.updatePosition();
      const d = rig.camera.position.clone().sub(parada);
      maior = Math.max(maior, d.length() / rig.height);
      if (d.x * antes < 0) trocas++;
      antes = d.x;
      expect(rig.focus.toArray()).toEqual([3, 1, 4]);
      expect(rig.centroTela.equals(centro)).toBe(true);
    }
    expect(maior).toBeGreaterThan(0.008);
    expect(maior).toBeLessThan(0.025);
    expect(trocas).toBeGreaterThan(3);
    rig.passoTremor(0.1);
    rig.updatePosition();
    expect(rig.camera.position.equals(parada)).toBe(true);
  });
  it('desligado, não treme', () => {
    const rig = new CameraRig();
    const parada = rig.camera.position.clone();
    TREMOR.ligado = false;
    try { rig.chacoalhar(); } finally { TREMOR.ligado = true; }
    rig.passoTremor(DT);
    rig.updatePosition();
    expect(rig.camera.position.equals(parada)).toBe(true);
  });
});

describe('QUADRO-1: ela anda liso em qualquer taxa de quadros', () => {
  const mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 60 }, () => ','.repeat(60)) } as never, terrenosJson as unknown as Terrenos);
  const parada = (x: number, y: number): Corpo => {
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(1);
    c.pos = v2(x, y);
    return c;
  };
  const andando = (): Corpo => {
    const c = parada(200, 900);
    c.comandar({ acao: 'mover', alvo: v2(1500, 900), pontos: [v2(200, 900), v2(800, 900), v2(1500, 900)] }, mundo, []);
    for (let k = 0; k < 90; k++) c.passo(DT, mundo);
    return c;
  };
  it('o passo desenhado é o do tempo do quadro, a 144, 90, 50 e 45 por segundo', () => {
    for (const fps of [144, 90, 50, 45]) {
      const c = andando();
      let acc = 0, antes: number | null = null;
      const passos: number[] = [];
      for (let k = 0; k < fps; k++) {
        for (acc += 1 / fps; acc >= DT; acc -= DT) c.passo(DT, mundo);
        const { x } = c.vista(acc / DT);
        if (antes !== null) passos.push((x - antes) * fps);
        antes = x;
      }
      const media = passos.reduce((a, b) => a + b, 0) / passos.length;
      expect(media).toBeGreaterThan(80);
      for (const v of passos) expect(Math.abs(v / media - 1), `${fps} fps`).toBeLessThan(0.06);
    }
  });
  it('vai do passo anterior ao último, também na altura do pulo', () => {
    const c = andando();
    c.comandar({ acao: 'pular' } as never, mundo, []);
    for (let k = 0; k < 5; k++) c.passo(DT, mundo);
    const de = { x: c.pos.x, y: c.pos.y, z: c.z };
    c.passo(DT, mundo);
    expect(c.z).not.toBe(de.z);
    expect(c.vista(0)).toEqual(de);
    expect(c.vista(1)).toEqual({ x: c.pos.x, y: c.pos.y, z: c.z });
    expect(c.vista(0.5).z).toBeCloseTo((de.z + c.z) / 2, 9);
  });
  it('a troca de janela a leva junto, e o teleporte aparece direto', () => {
    const c = andando();
    const v = c.vista(0.5);
    c.rebasear(16 * 32, 0);
    expect(c.vista(0.5).x).toBeCloseTo(v.x - 512, 6);
    c.pos = v2(1000, 1000);
    expect(c.vista(0.5)).toEqual({ x: 1000, y: 1000, z: c.z });
    expect(parada(5, 6).vista(0.3)).toEqual({ x: 5, y: 6, z: 0 });
  });
});
