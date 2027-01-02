import { describe, expect, it, onTestFinished } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import {
  ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, aproximacao, calmaDoGiro, limitesDaVista, margemDaVista,
} from '../src/controls';
import { CameraAuto, FRENTE_MAX, FRENTE_TRECHO, FrenteDaCorrida, GIRO_NA_MAO_PX, type QuadroCameraAuto } from '../src/sim/camera3d';
import { CAMERA_PROXIMA, MARGEM_PROXIMA } from '../src/sim/camera_proxima';
import { Corpo, type Defs } from '../src/sim/corpo';
import { deslizarJanela } from '../src/sim/mapa/gerenciador';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { pontoEm } from '../src/sim/trajetoria';
import { v2, wrapPi } from '../src/sim/vec';

const DT = 1 / 60;

describe('ela não sai da tela', () => {
  it('com o foco longe dela, a vista anda só o que falta, em qualquer zoom, giro e tela', () => {
    // A conta exata é a da ortográfica; a de perto está em `camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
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
      const lim = limitesDaVista(rig.alturaNaTela, rig.aspect);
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

describe('o canto da vista fica dentro da janela', () => {
  it('andando para qualquer lado, em qualquer tela, com o foco adiantado e a troca 1 célula atrasada', () => {
    for (const [w, h] of [[360, 780], [780, 360], [915, 412], [1280, 720]]) {
      const rig = new CameraRig();
      rig.setViewport(w, h);
      const m = margemDaVista(rig.aspect, rig.escala);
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
  it('no joystick também, com o adianto inteiro para onde ela vai, em todo giro', () => {
    for (const [w, h] of [[360, 780], [390, 844], [780, 360], [915, 412]]) {
      const rig = new CameraRig(), altura = ALTURA_CAMERA_MAX;
      rig.setViewport(w, h);
      rig.setHeight(altura);
      const corpo = margemDaVista(rig.aspect, rig.escala) - 1;
      for (let g = 0; g < 360; g += 5) for (let r = 180; r <= 270; r += 15) {
        rig.yaw = (g * Math.PI) / 180;
        const a = (r * Math.PI) / 180, f = new FrenteDaCorrida();
        f.rumo({ dx: 9 * Math.cos(a), dz: 9 * Math.sin(a), arco: 9, total: 9 }, altura, 1e3);
        const o = f.foco(rig.vistaDaFrente());
        rig.focusOn(corpo + o.x, 0, corpo + o.z);
        rig.camera.updateMatrixWorld();
        for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) {
          const p = rig.screenToGround(cx, cy, { left: 0, top: 0, width: w, height: h } as DOMRect)!;
          expect(Math.min(p.x, p.z), `${w}x${h} giro ${g} rumo ${r}`).toBeGreaterThan(0);
        }
      }
    }
  });
  it('na tela muito larga, o foco recua só o que falta para o canto não passar da janela', () => {
    for (const [w, h] of [[2560, 1080], [1920, 720], [3440, 1300]]) {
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
    expect(margemDaVista(360 / 780)).toBe(MARGEM_PROXIMA);
    expect(margemDaVista(915 / 412)).toBeGreaterThan(MARGEM_PROXIMA);
    for (const aspecto of [0.4, 1, 1.8, 2.3, 4]) {
      const m = margemDaVista(aspecto);
      const d = deslizarJanela(0, 0, m - 0.01, 40, m);
      expect(d.dx).toBe(-16);
      // logo depois da troca, voltar 3 células não a desfaz
      expect(deslizarJanela(d.origemX, 0, m - 0.01 + 16 + 3, 40, m).mudou).toBe(false);
    }
  });
});

describe('o giro da mão vale até o próximo traço', () => {
  const q = (yaw: number, mais: Partial<QuadroCameraAuto> = {}): QuadroCameraAuto =>
    ({ dx: 300, dz: 0, ndcX: 0, desenhando: false, altura: 12, yaw, perto: 0, calma: 1, ...mais });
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

describe('o segundo dedo para a câmera automática até o fim daquele caminho', () => {
  it('pausada, não vira mais; o traço novo a religa', () => {
    const c = new CameraAuto(true);
    const q: QuadroCameraAuto = { dx: 300, dz: 0, ndcX: 0, desenhando: false, altura: 12, yaw: 0, perto: 1, calma: 0.6 };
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

/** Anda o caminho `pts` (unidades) a `v` u/s, com a rampa dela (0,3 s), desenhado em `tracoS` s, com a mola de verdade; devolve a tela quadro a quadro. */
function andarCaminho(pts: [number, number][], v: number, altura: number, o: { w?: number; h?: number; yaw?: number; tracoS?: number; depois?: number } = {}): { x: number; y: number; t: number; anda: boolean; px: number; fx: number }[] {
  const { w = 390, h = 844, yaw = 0, tracoS = 0.5, depois = 0 } = o;
  const rig = new CameraRig();
  rig.setViewport(w, h);
  rig.setHeight(altura);
  rig.yaw = yaw;
  const arcos = [0];
  for (let k = 1; k < pts.length; k++) arcos.push(arcos[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const L = arcos[arcos.length - 1];
  const em = (a: number): { x: number; z: number } => {
    let k = 1;
    while (k < pts.length - 1 && arcos[k] < a) k++;
    const u = Math.max(0, Math.min(1, (a - arcos[k - 1]) / (arcos[k] - arcos[k - 1])));
    return { x: 40 + pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * u, z: 40 + pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * u };
  };
  const f = new FrenteDaCorrida();
  let p = em(0), a = 0, rampa = 0;
  rig.focusOn(p.x, 0, p.z);
  const saida: { x: number; y: number; t: number; anda: boolean; px: number; fx: number }[] = [];
  for (let t = 0, resto = depois; resto >= 0; t += DT) {
    const total = L * Math.min(1, (t + DT) / tracoS);
    const anda = a < L - 1e-9;
    if (!anda) resto -= DT;
    // com o dedo na tela o mundo anda devagar
    const ritmo = t < tracoS ? 0.35 : 1;
    rampa = Math.min(1, rampa + (DT * ritmo) / 0.3);
    a = Math.min(total, a + v * (0.15 + 0.85 * rampa * rampa * (3 - 2 * rampa)) * DT * ritmo);
    const q = em(a);
    f.medir(q.x - p.x, q.z - p.z, DT);
    p = q;
    const arco = Math.min(total - a, FRENTE_TRECHO * altura), ad = em(a + arco);
    f.rumo(anda ? { dx: ad.x - p.x, dz: ad.z - p.z, arco, total } : null, altura, DT);
    const vista = rig.vistaDaFrente();
    const alvo = f.foco(vista), junto = f.junto(DT, vista), falta = f.falta;
    rig.focus.x += junto.x; rig.focus.z += junto.z;
    rig.elasticFollow(p.x + alvo.x - falta.x, 0, p.z + alvo.z - falta.z, DT, 1);
    rig.camera.updateMatrixWorld();
    const n = rig.focus.clone().set(p.x, 0, p.z).project(rig.camera);
    saida.push({ x: n.x, y: n.y, t: t + DT, anda, px: p.x, fx: rig.focus.x });
  }
  return saida;
}

describe('perto, a vista abre o lado do caminho desde o traço', () => {
  const RUMOS: [string, number, number][] = [['esquerda', -1, 0], ['direita', 1, 0], ['baixo', 0, 1], ['cima', 0, -1]];
  /** Quanto ela foi para o lado oposto ao rumo (fração da meia tela). */
  const oposto = (rumo: string, q: { x: number; y: number }): number =>
    rumo === 'esquerda' ? q.x : rumo === 'direita' ? -q.x : rumo === 'baixo' ? q.y : -q.y;

  it('no fim do traço ela já vai para o lado oposto, e chega lá sem pressa: a passo, no trote e na corrida, em pé e deitada', () => {
    // A conta exata é a da ortográfica; a de perto está em `camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
    for (const [w, h] of [[390, 844], [844, 390]]) for (const altura of [6, 9, 12]) for (const v of [1.2, 3.4, 5.8]) for (const [rumo, x, z] of RUMOS) {
      const tela = new CameraRig();
      tela.setViewport(w, h);
      tela.setHeight(altura);
      const MAX: Record<string, number> = { esquerda: FRENTE_MAX, direita: FRENTE_MAX, baixo: tela.vistaDaFrente().baixo!, cima: tela.vistaDaFrente().cima! };
      const de = `${w}×${h}, altura ${altura}, ${v} u/s, ${rumo}`;
      const s = andarCaminho([[0, 0], [x * 6, z * 6]], v, altura, { w, h });
      const em = (t: number): number => oposto(rumo, s[Math.round(t / DT) - 1]);
      expect(em(0.5), de).toBeGreaterThan(0.1 * MAX[rumo]);
      // B85: sem correr: em 0,1 s, menos de um quinto da meia tela
      for (let k = 6; k < s.length; k++) expect(Math.abs(oposto(rumo, s[k]) - oposto(rumo, s[k - 6])), `${de}, ${s[k].t}`).toBeLessThan(0.18);
      // na arrancada quase não vai para o lado do caminho, e o adianto fica até o fim dele
      for (const q of s) expect(oposto(rumo, q), `${de}, ${q.t}`).toBeGreaterThan(-0.15);
      for (const q of s) if (q.anda && q.t > 1.7) expect(oposto(rumo, q), `${de}, ${q.t}`).toBeGreaterThan(0.7 * MAX[rumo]);
      for (const q of s) expect(oposto(rumo, q), de).toBeLessThan(MAX[rumo] + 0.12);
    }
  });
  it('a mesma regra para todo lado: na tela em pé o adianto é a mesma fração para cima, para baixo e para os lados, e a diagonal, na proporção', () => {
    // A conta exata é a da ortográfica; a de perto está em `camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
    const rig = new CameraRig();
    rig.setViewport(390, 844);
    for (const altura of [6, 9, 12]) {
      rig.setHeight(altura);
      for (let g = 0; g < 360; g += 15) {
        const a = (g * Math.PI) / 180, f = new FrenteDaCorrida();
        f.rumo({ dx: 9 * Math.cos(a), dz: 9 * Math.sin(a), arco: 9, total: 9 }, altura, 1e3);
        const o = f.foco(rig.vistaDaFrente());
        rig.focusOn(o.x, 0, o.z);
        rig.camera.updateMatrixWorld();
        const n = rig.focus.clone().set(0, 0, 0).project(rig.camera);
        expect(n.x, `altura ${altura} rumo ${g}`).toBeCloseTo(-FRENTE_MAX * Math.cos(a), 6);
        expect(n.y, `altura ${altura} rumo ${g}`).toBeCloseTo(FRENTE_MAX * Math.sin(a), 6);
      }
    }
  });
  it('num caminho curto também, antes de ela parar; parada, a vista volta ao centro devagar', () => {
    const s = andarCaminho([[0, 0], [-1.2, 0]], 1.2, 6, { tracoS: 0.3, depois: 5 });
    const fim = s.findIndex((q) => !q.anda);
    expect(s[fim].x).toBeGreaterThan(0.35);
    for (let k = fim + 1; k < s.length; k++) expect(Math.abs(s[k].x - s[k - 1].x) / DT).toBeLessThan(0.9);
    expect(Math.abs(s[s.length - 1].x)).toBeLessThan(0.03);
  });
  it('parada, volta ao centro sem passar do ponto, de todo rumo, em pé e deitada', () => {
    for (const [w, h] of [[390, 844], [844, 390]]) for (const [rumo, x, z] of RUMOS) {
      const s = andarCaminho([[0, 0], [x * 5, z * 5]], 3.4, 6, { w, h, depois: 7 });
      const fim = s.findIndex((q) => !q.anda);
      expect(oposto(rumo, s[fim]), rumo).toBeGreaterThan(0.1);
      for (const q of s.slice(fim)) expect(oposto(rumo, q), `${w}×${h} ${rumo} ${q.t}`).toBeGreaterThan(-0.03);
      expect(Math.abs(oposto(rumo, s[s.length - 1])), rumo).toBeLessThan(0.03);
    }
  });
  it('com a vista girada, o lado é o da tela', () => {
    expect(andarCaminho([[0, 0], [0, -6]], 3.4, 8, { yaw: Math.PI / 2 })[90].x).toBeLessThan(-0.3);
  });
  it('em ida e volta e em curva em S a vista não balança mais que ela, e no zigue-zague rápido balança bem menos', () => {
    const onda: [number, number][] = Array.from({ length: 61 }, (_, k) => [Math.sin(k / 60 * Math.PI * 4) * 0.8, -k / 6]);
    const ziguezague: [number, number][] = Array.from({ length: 9 }, (_, k) => [k % 2 ? -1 : 0, 0]);
    for (const altura of [6, 9]) for (const v of [1.2, 3.4, 5.8]) for (const [nome, pts] of [['S', onda], ['ziguezague', ziguezague]] as const) {
      const s = andarCaminho(pts, v, altura).filter((q) => q.anda);
      let dela = 0, daVista = 0;
      for (let k = 1; k < s.length; k++) {
        dela += Math.abs(s[k].px - s[k - 1].px);
        daVista += Math.abs(s[k].fx - s[k - 1].fx);
      }
      expect(daVista / dela, `${nome}, altura ${altura}, ${v} u/s`).toBeLessThan(nome === 'ziguezague' && v > 3 ? 0.8 : 1.1);
      for (const q of s) expect(Math.abs(q.x), `${nome}, altura ${altura}, ${v} u/s`).toBeLessThan(0.6);
    }
  });
  it('fora do traço, desviando, o adianto não passa do máximo; no fim do caminho, fica o rumo que valia', () => {
    const f = new FrenteDaCorrida();
    const v = { altura: 6, aspect: 0.46, yaw: 0, pitch: -0.4 };
    const max = FRENTE_MAX * 3 * 0.46;
    for (let k = 0; k < 120; k++) f.rumo({ dx: -2, dz: 0, arco: 0.5, total: 6 }, 6, DT);
    expect(f.foco(v).x).toBeCloseTo(-max, 3);
    for (let k = 0; k < 60; k++) f.rumo({ dx: 0.2, dz: 0.1, arco: 0.25, total: 6 }, 6, DT);
    expect(f.foco(v).x).toBeCloseTo(-max, 3);
  });
  it('sem caminho (teclado) vale a velocidade; na pausa, não se mexe; salto inválido não entra', () => {
    const f = new FrenteDaCorrida();
    const v = { altura: 8, aspect: 0.5, yaw: 0, pitch: -0.5 };
    for (let k = 0; k < 90; k++) { f.medir(5 * DT, 0, DT); f.rumo(null, 8, DT); }
    const correndo = f.foco(v);
    expect(correndo.x).toBeCloseTo(FRENTE_MAX * 2, 2);
    f.medir(0, 0, 0);
    f.medir(Number.NaN, 0, DT);
    f.rumo(null, 8, 0);
    f.rumo({ dx: Number.NaN, dz: 0, arco: 2, total: 4 }, 8, DT);
    expect(f.foco(v)).toEqual(correndo);
    for (let k = 0; k < 600; k++) { f.medir(0, 0, DT); f.rumo(null, 8, DT); }
    expect(f.foco(v).x).toBeCloseTo(0, 3);
  });
});

describe('de perto a vista é elástica', () => {
  const PX = 32;
  const chao = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 90 }, () => ','.repeat(90)) } as never, terrenosJson as unknown as Terrenos);
  /** O corpo de verdade num caminho (unidades), com a vista de perto: velocidade e aceleração da câmera (u/s, u/s²) e a tela. */
  const seguir = (pts: [number, number][], w: number, h: number, altura: number, faz: (c: Corpo, k: number) => void, girando = false): { v: number; a: number; rms: number; x: number; y: number; fora: number } => {
    const auto = new CameraAuto(girando);
    auto.tracoNovo();
    const rig = new CameraRig();
    rig.setViewport(w, h);
    rig.setHeight(altura);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(1);
    c.pos = v2(45 * PX, 45 * PX);
    const pontos = pts.map(([x, y]) => v2((45 + x) * PX, (45 + y) * PX));
    c.comandar({ acao: 'mover', alvo: pontos[pontos.length - 1], pontos }, chao, []);
    const f = new FrenteDaCorrida(), r = { v: 0, a: 0, rms: 0, x: 0, y: 0, fora: 0 };
    let p = { x: 45, z: 45 }, foco = { ...p }, vel = { x: 0, z: 0 };
    rig.focusOn(p.x, 0, p.z);
    const N = 330;
    for (let k = 0; k < N; k++) {
      faz(c, k);
      c.passo(DT, chao);
      const q = { x: c.pos.x / PX, z: c.pos.y / PX };
      f.medir(q.x - p.x, q.z - p.z, DT);
      p = q;
      let aFrente = null;
      if (c.traco.length >= 2) {
        const total = c.totalTraco(), arco = Math.min(Math.max(0, total - c.tracoT), FRENTE_TRECHO * altura * PX), ad = pontoEm(c.traco, c.tracoT + arco)!;
        aFrente = { dx: ad.x / PX - q.x, dz: ad.y / PX - q.z, arco: arco / PX, total: total / PX };
      }
      const vista = rig.vistaDaFrente();
      const junto = f.junto(DT, vista), falta = f.falta;
      f.rumo(aFrente, altura, DT);
      const alvo = f.foco(vista);
      rig.focus.x += junto.x; rig.focus.z += junto.z;
      rig.elasticFollow(p.x + alvo.x - falta.x, 0, p.z + alvo.z - falta.z, DT, 1);
      const fim = c.traco[c.traco.length - 1], calma = calmaDoGiro(altura);
      rig.yaw += fim ? auto.giro(DT, { dx: fim.x - c.pos.x, dz: fim.y - c.pos.y, ndcX: 0, desenhando: false, altura, yaw: rig.yaw, perto: 1, calma }) : auto.assentar(DT, 1, calma);
      rig.updatePosition();
      rig.manterNaVista(p.x - falta.x, 0, p.z - falta.z, 0, 0, FRENTE_MAX);
      rig.manterNaVista(p.x, 0, p.z, DT, 1);
      const nova = { x: (rig.focus.x - foco.x) / DT, z: (rig.focus.z - foco.z) / DT };
      const a = Math.hypot(nova.x - vel.x, nova.z - vel.z) / DT;
      foco = { x: rig.focus.x, z: rig.focus.z };
      vel = nova;
      r.v = Math.max(r.v, Math.hypot(vel.x, vel.z));
      r.a = Math.max(r.a, a);
      r.rms += (a * a) / N;
      rig.camera.updateMatrixWorld();
      const n = rig.focus.clone().set(p.x, 0, p.z).project(rig.camera);
      r.x = Math.max(r.x, Math.abs(n.x));
      r.y = Math.max(r.y, Math.abs(n.y));
      if (Math.abs(n.x) > limitesDaVista(rig.alturaNaTela, rig.aspect).x + 0.02) r.fora += DT;
    }
    return { ...r, rms: Math.sqrt(r.rms) };
  };
  const corre = (c: Corpo, k: number): void => { if (k > 20 && k % 6 === 0) c.comandar({ acao: 'segurar' }, chao, []); };
  const pula = (c: Corpo, k: number): void => { if (k === 80 || k === 150) c.comandar({ acao: 'pular' }, chao, []); };
  const apanha = (c: Corpo, k: number): void => { if (k === 80) c.levarGolpe(v2(0.3, 1), 40, 0.4); };
  const zigue: [number, number][] = Array.from({ length: 13 }, (_, k) => [k % 2 ? 0 : -1.5, -(k + 1) * 0.9]);
  // [caso, caminho, o que ela faz, aceleração máxima, aceleração média quadrática máxima] — com a câmera rígida de antes:
  // corrida 62 e 14, freada 75 e 11, pulo 75 e 13, golpe 302 e 30, zigue-zague 73 a 81 e 36.
  const CASOS: [string, [number, number][], (c: Corpo, k: number) => void, number, number][] = [
    // (a corrida não chega ao fim do caminho nos 5,5 s: parar correndo é a freada, curta ou depois de correr muito)
    ['corrida', [[-40, 0]], corre, 30, 11], ['freada', [[-9, 0]], corre, 45, 10], ['freada longa', [[-22, 0]], corre, 45, 11], ['pulo', [[-18, 0]], pula, 40, 11],
    ['golpe', [[-15, 0]], apanha, 125, 16], ['zigue-zague', zigue, corre, 85, 24],
  ];
  it('arrancada, freada, pulo, golpe e zigue-zague chegam macios, e ela não sai da tela', () => {
    for (const [w, h] of [[390, 844], [844, 390]]) for (const altura of [6, 9]) for (const [nome, pts, faz, pico, media] of CASOS) {
      const r = seguir(pts, w, h, altura, faz), de = `${nome}, ${w}×${h}, altura ${altura}`;
      expect(r.a, de).toBeLessThan(pico);
      expect(r.rms, de).toBeLessThan(media);
      expect(r.x, de).toBeLessThan(0.8);
      expect(r.y, de).toBeLessThan(0.8);
    }
  });
  it('a corrida reta para o alto e para baixo da tela arranca tão macia quanto a de lado', () => {
    for (const [w, h] of [[390, 844], [844, 390]]) for (const altura of [6, 9, 12]) for (const z of [-40, 40]) {
      const r = seguir([[0, z]], w, h, altura, corre), de = `${w}×${h}, altura ${altura}, z ${z}`;
      expect(r.a, de).toBeLessThan(40);
      expect(r.rms, de).toBeLessThan(11);
      expect(r.y, de).toBeLessThan(0.8);
    }
  });
  it('na virada para o lado contrário a vista não dispara (era 16 u/s, com ela a 5,8)', () => {
    for (const [w, h] of [[390, 844], [844, 390]]) {
      const r = seguir([[0, -7], [0.6, 15]], w, h, 6, corre);
      expect(r.v, `${w}×${h}`).toBeLessThan(12);
      expect(r.y, `${w}×${h}`).toBeLessThan(0.8);
    }
  });
  it('com a vista girando num caminho para baixo da tela, o corpo não fica cortado de lado', () => {
    for (const altura of [6, 7, 9]) for (const faz of [corre, () => {}]) {
      expect(seguir([[0, 22]], 390, 844, altura, faz, true).fora, `altura ${altura}`).toBeLessThan(0.17); // já foi 1,5 s; parando correndo, 9 quadros
    }
  });
  it('no golpe de lado, em pé, o centro dela fica longe da borda e o corpo volta inteiro à tela depressa', () => {
    for (const forca of [40, 64]) {
      const r = seguir([[-15, 0]], 390, 844, 6, (c, k) => { if (k === 80) c.levarGolpe(v2(1, 0), forca, 0.4); });
      expect(r.x).toBeLessThan(0.78);
      expect(r.fora).toBeLessThan(0.3);
    }
  });
  it('em marcha firme a vista fica só um pouco para trás, igual em qualquer taxa de quadros', () => {
    const fim: number[] = [];
    for (const fps of [144, 60, 45, 30]) {
      const f = new FrenteDaCorrida(), v = { altura: 6, aspect: 0.46, yaw: 0.7, pitch: -0.4 };
      let anda = 0, pior = 0;
      for (let k = 0; k < 3 * fps; k++) {
        f.medir(5.8 / fps, 0, 1 / fps);
        anda += f.junto(1 / fps, v).x;
        pior = Math.max(pior, f.falta.x);
      }
      expect(anda + f.falta.x).toBeCloseTo(3 * 5.8, 6);
      expect(Math.abs(f.falta.x), `${fps} fps`).toBeLessThan(0.3);
      fim.push(pior);
    }
    expect(Math.max(...fim) - Math.min(...fim)).toBeLessThan(0.08);
  });
  it('o caminho para o lado vira a vista durante a ida', () => {
    // 6 u a trote, na altura mínima: antes, 16° ao chegar
    const c = new CameraAuto(true);
    c.tracoNovo();
    let yaw = 0, x = 0;
    for (let t = 0; x < 5.99; t += DT) {
      const ponta = 6 * Math.min(1, t / 0.5);
      x = Math.min(ponta, x + 3.4 * DT * (t < 0.5 ? 0.35 : 1));
      yaw += c.giro(DT, { dx: -(ponta - x) * PX, dz: 0, ndcX: -0.3, desenhando: t < 0.5, altura: 6, yaw, perto: 1, calma: calmaDoGiro(6) });
    }
    expect((yaw * 180) / Math.PI).toBeGreaterThan(28);
    expect((yaw * 180) / Math.PI).toBeLessThan(45);
  });
});

describe('CÂMERA AUTO de perto: gira devagar', () => {
  const GRAU = Math.PI / 180;
  /** O giro (°/s) quadro a quadro para um caminho a 90°, com o fim dele na borda (o caso mais rápido). */
  const girar = (altura: number, perto: number, calma: number): number[] => {
    const c = new CameraAuto(true);
    let yaw = 0;
    return Array.from({ length: 480 }, () => {
      const g = c.giro(DT, { dx: -200, dz: 0, ndcX: 1, desenhando: true, altura, yaw, perto, calma });
      yaw += g;
      return g / DT / GRAU;
    });
  };
  /** A velocidade (alturas de tela por segundo) do ponto do alto da tela, com a vista (de perto, adiantada para cima) girando a `w` °/s em volta dela. */
  const naTela = (altura: number, w: number, frente = 0.4 * aproximacao(altura)): number => {
    const rig = new CameraRig();
    rig.setViewport(390, 844);
    rig.setHeight(altura);
    const f = new FrenteDaCorrida(), adiante = frente / FRENTE_MAX;
    const adiantar = (): void => {
      f.rumo({ dx: -9 * adiante * Math.sin(rig.yaw), dz: -9 * adiante * Math.cos(rig.yaw), arco: 9, total: 9 }, altura, 1e3);
      const o = f.foco(rig.vistaDaFrente());
      rig.focusOn(o.x, 0, o.z);
    };
    adiantar();
    rig.camera.updateMatrixWorld();
    const p = rig.screenToGround(0, 0, { left: -195, top: 0, width: 390, height: 844 } as DOMRect)!;
    rig.yaw += w * GRAU * 0.001;
    adiantar();
    rig.camera.updateMatrixWorld();
    p.project(rig.camera);
    return Math.abs(p.x) / 2 * rig.aspect / 0.001;
  };
  it('a imagem passa no máximo uma vez e meia mais depressa que no giro calmo de longe', () => {
    // A conta exata é a da ortográfica; a de perto está em `camera_proxima`.
    CAMERA_PROXIMA.ligada = false;
    onTestFinished(() => { CAMERA_PROXIMA.ligada = true; });
    const longe = naTela(ALTURA_CAMERA_MAX, 45);
    expect(longe).toBeLessThan(0.52);
    for (const altura of [6, 8, 10, 12]) {
      const g = Math.max(...girar(altura, 1, calmaDoGiro(altura)));
      expect(naTela(altura, g), `altura ${altura}`).toBeLessThan(longe * 1.52);
      expect(naTela(altura, g), `altura ${altura}`).toBeGreaterThan(longe * 1.3);
      // Com o adianto inteiro para o alto, ela no pé da tela, passa um pouco disso.
      expect(naTela(altura, g, FRENTE_MAX), `altura ${altura}`).toBeLessThan(longe * 1.85);
    }
    expect(calmaDoGiro(ALTURA_CAMERA_MAX)).toBe(1);
    expect(Math.max(...girar(6, 1, calmaDoGiro(6)))).toBeLessThan(25);
  });
  it('arranca e para aos poucos, e chega ao rumo; longe, segue como era', () => {
    const calma = calmaDoGiro(6), g = girar(6, 1, calma);
    for (let k = 1; k < g.length; k++) expect(Math.abs(g[k] - g[k - 1]) / DT).toBeLessThan((1.5 * 45 * calma) / 0.8 + 1e-6);
    expect(g.reduce((s, x) => s + x * DT, 0)).toBeGreaterThan(80);
    expect(Math.max(...girar(18, 0, 1))).toBeGreaterThan(200);
    // longe: na borda, desenhando, o teto é 215°/s e chega na hora, sem arranco
    expect(girar(18, 0, 1)[1]).toBeCloseTo(Math.min(215, 90 * (1 - Math.exp(-DT / 0.35)) / DT), 0);
    const d = new CameraAuto(true), a = { dx: -200, dz: 0, ndcX: 0, desenhando: false, altura: 6, yaw: 0, perto: 1, calma };
    for (let k = 0; k < 90; k++) d.giro(DT, a);
    d.ligar(false);
    d.ligar(true);
    expect(d.assentar(DT, 1, calma)).toBe(0);
    // o caminho acaba no meio do giro: perto a vista assenta; longe para na hora; a mão para na hora
    for (const [perto, primeiro] of [[1, true], [0, false]] as const) {
      const c = new CameraAuto(true);
      for (let k = 0; k < 90; k++) c.giro(DT, { dx: -200, dz: 0, ndcX: 0, desenhando: false, altura: 6, yaw: 0, perto, calma: 0.4 });
      expect(c.assentar(DT, perto, 0.4) > 0).toBe(primeiro);
      for (let k = 0; k < 60; k++) c.assentar(DT, perto, 0.4);
      expect(c.assentar(DT, perto, 0.4)).toBe(0);
    }
    const c = new CameraAuto(true);
    const q = { dx: -200, dz: 0, ndcX: 0, desenhando: false, altura: 6, yaw: 0, perto: 1, calma };
    for (let k = 0; k < 90; k++) c.giro(DT, q);
    expect(c.giro(DT, q)).toBeGreaterThan(0);
    c.girouNaMao(GIRO_NA_MAO_PX);
    expect(c.giro(DT, q)).toBe(0);
  });
});

describe('a câmera chacoalha no esbarrão', () => {
  it('o quadro treme pouco, morre em 0,35 s e não leva o foco', () => {
    const rig = new CameraRig();
    rig.focusOn(3, 1, 4);
    const parada = rig.camera.position.clone();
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
    }
    expect(maior).toBeGreaterThan(0.008);
    expect(maior).toBeLessThan(0.025);
    expect(trocas).toBeGreaterThan(3);
    rig.passoTremor(0.1);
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
