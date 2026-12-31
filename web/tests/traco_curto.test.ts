import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { PX_POR_MM } from '../src/sim/gestos';
import { Rng } from '../src/sim/rng';
import { comprimento } from '../src/sim/trajetoria';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

/** O traço curto (docs/guias/criatura.md#gestos-e-traço): perto do toque, o dedo é um joystick; além do raio, vale o traço inteiro. */

const LIM = gestosJson.limiares, PASSO = acoesJson.mover.velocidade_caminhada, TROTE = acoesJson.mover.velocidade;
const LIMITE = LIM.joystick_limite_mm * PX_POR_MM, ZONA = LIM.toque_max_px;
/** O quadro em dia e o de um aparelho quatro vezes mais lento. */
const RITMOS = [1, 4];
const SEMENTES = Array.from({ length: 12 }, (_, i) => i + 1);

const mesa = (passosPorQuadro = 1): Mesa => Object.assign(new Mesa(), { passosPorQuadro });
/** Leva o dedo a `ate` px do toque em `ms`, com o ritmo de eventos do aparelho (120 por segundo), haja quadro ou não. */
function levar(m: Mesa, ate: Vec2, ms: number, cada: () => void = () => {}): void {
  const de = m.dedo, comeco = m.ms, quadro = m.dt * 1000 * m.passosPorQuadro;
  const eventos = Math.max(1, Math.round((ms * 120) / 1000));
  let k = 1;
  while (k <= eventos) {
    // o quadro atrasado recebe de uma vez os eventos que esperavam, cada um com a hora dele
    for (const fim = m.ms - comeco + quadro; k <= eventos && (k * ms) / eventos <= fim + 1e-6; k++) {
      m.dedo = v2(de.x + ((ate.x - de.x) * k) / eventos, de.y + ((ate.y - de.y) * k) / eventos);
      m.caminho.mover(1, m.dedo, comeco + (k * ms) / eventos);
    }
    m.quadro();
    cada();
  }
}
/** A velocidade (px/s) dela em `s` segundos. */
function velocidade(m: Mesa, s = 0.5): number {
  const de = { ...m.corpo.pos }, ms = m.ms;
  m.rodar(s / m.passosPorQuadro);
  return (distance(de, m.corpo.pos) / (m.ms - ms)) * 1000;
}
/** O dedo desce e vai devagar até `px` do toque, para a direita. */
function apontar(m: Mesa, px: number, rumo: Vec2 = v2(1, 0)): void {
  m.descer();
  levar(m, v2(200 + rumo.x * px, 400 + rumo.y * px), 500);
}

describe.each(RITMOS)('o joystick, com %i passo(s) por quadro', (ritmo) => {
  it('vai de bem lento ao trote pela distância do dedo, sem degrau, e no meio do raio já é o passo normal', () => {
    const ate = (px: number): number => {
      const m = mesa(ritmo);
      apontar(m, px);
      m.rodar(1 / ritmo);
      return velocidade(m);
    };
    const v = Array.from({ length: 12 }, (_, k) => ate(ZONA + 1 + ((LIMITE - ZONA - 2) * k) / 11));
    expect(v[0]).toBeLessThan(PASSO * 0.45);
    expect(v[0]).toBeGreaterThan(PASSO * 0.3);
    // Cada tanto de dedo multiplica por igual.
    for (let k = 1; k < v.length; k++) expect(v[k] / v[k - 1]).toBeCloseTo((v[11] / v[0]) ** (1 / 11), 1);
    expect(ate(LIMITE / 2) / PASSO).toBeGreaterThan(1);
    expect(ate(LIMITE / 2) / PASSO).toBeLessThan(1.15);
    expect(v[11]).toBeGreaterThan(TROTE * 0.95);
    expect(v[11]).toBeLessThanOrEqual(TROTE * 1.001);
  });

  it('o clipe é o do passo até ela ir depressa para ele, e na divisa não fica trocando', () => {
    const m = mesa(ritmo);
    let antes = false, trocas = 0;
    const contar = (): void => {
      if (m.corpo.trotando() !== antes) trocas++;
      antes = m.corpo.trotando();
    };
    apontar(m, LIMITE / 2);
    m.rodar(0.5);
    expect(m.corpo.trotando()).toBe(false);
    // O dedo treme em volta da divisa.
    for (let k = 0; k < 12; k++) levar(m, v2(200 + LIMITE * (k % 2 ? 0.66 : 0.63), 400), 200, contar);
    expect(trocas).toBeLessThanOrEqual(1);
    levar(m, v2(200 + LIMITE - 2, 400), 300, contar);
    m.rodar(0.5);
    expect(m.corpo.trotando()).toBe(true);
    m.soltar();
    expect(m.corpo.trotando()).toBe(false);
  });

  it('com o dedo parado, a velocidade fica, por mais que ele demore, e não vira segurar', () => {
    const m = mesa(ritmo);
    apontar(m, 45);
    m.rodar(1 / ritmo);
    const antes = velocidade(m);
    m.rodar(6 / ritmo);
    expect(velocidade(m)).toBeCloseTo(antes, 3);
    expect(new Set(m.pedidos)).toEqual(new Set(['dirigir']));
  });

  it('soltar para na hora, sem deslizar', () => {
    const m = mesa(ritmo);
    apontar(m, LIMITE - 2);
    m.rodar(1);
    expect(velocidade(m)).toBeGreaterThan(TROTE * 0.9);
    m.soltar();
    const em = { ...m.corpo.pos };
    m.rodar(3);
    expect(m.corpo.pos).toEqual(em);
    expect(m.corpo.emDeslocamento()).toBe(false);
  });

  it('de volta ao ponto em que tocou, ela para, e sai de novo quando o dedo sai', () => {
    const m = mesa(ritmo);
    apontar(m, 50);
    m.rodar(0.5);
    levar(m, v2(200, 400), 200);
    expect(velocidade(m)).toBe(0);
    levar(m, v2(150, 400), 200);
    const { x } = m.corpo.pos;
    m.rodar(1);
    expect(m.corpo.pos.x).toBeLessThan(x);
  });

  it('segue o rumo do dedo', () => {
    for (const r of [v2(1, 0), v2(-1, 0), v2(0, 1), v2(0, -1), v2(Math.SQRT1_2, Math.SQRT1_2)]) {
      const m = mesa(ritmo);
      apontar(m, 50, r);
      m.rodar(1);
      const de = { ...m.corpo.pos };
      m.rodar(1 / ritmo);
      const d = distance(de, m.corpo.pos);
      expect(((m.corpo.pos.x - de.x) * r.x + (m.corpo.pos.y - de.y) * r.y) / d).toBeGreaterThan(0.999);
    }
  });

  it('o mundo não fica devagar: a câmera lenta é do desenho', () => {
    const m = mesa(ritmo);
    m.descer();
    levar(m, v2(200 + LIMITE - 1, 400), 900, () => expect(m.caminho.planejando()).toBe(false));
  });
});

describe.each(RITMOS)('do joystick ao caminho, com %i passo(s) por quadro', (ritmo) => {
  it('passando do limite, o caminho sai dela com o traço inteiro, desde o toque', () => {
    const m = mesa(ritmo);
    let nasceu: { traco: Vec2[]; pos: Vec2; andou: number } | null = null;
    m.descer();
    levar(m, v2(200 + LIMITE + 40, 400), 900, () => {
      if (m.corpo.emRota()) nasceu ??= { traco: m.corpo.traco.map((p) => ({ ...p })), pos: { ...m.corpo.pos }, andou: m.corpo.pos.x - 200 };
      // Dentro do raio, nada na tela.
      else expect([m.caminho.desenhando(), m.caminho.fim()]).toEqual([false, null]);
    });
    expect(nasceu!.andou).toBeGreaterThan(5);
    expect(distance(nasceu!.traco[0], nasceu!.pos)).toBeLessThan(1);
    // Em dobro para o lado, com o que o dedo andou dentro do raio.
    expect(m.corpo.traco.at(-1)!.x - m.corpo.traco[0].x).toBeCloseTo(2 * (LIMITE + 40), 6);
    expect(Math.abs(m.corpo.pos.y - 640)).toBeLessThan(6);
  });

  it('com o mesmo dedo não volta a ser joystick, nem perto do ponto em que tocou', () => {
    const m = mesa(ritmo);
    m.descer();
    levar(m, v2(200 + LIMITE + 60, 400), 900);
    levar(m, v2(230, 400), 400);
    m.pedidos.length = 0;
    m.rodar(2);
    expect(m.caminho.desenhando()).toBe(true);
    expect(m.pedidos).not.toContain('dirigir');
  });

  it('nem quando o traço sai para outro lado: ela vira sem parar nem saltar', () => {
    const m = mesa(ritmo), v: number[] = [];
    m.descer();
    levar(m, v2(200 + LIMITE * 0.6, 400), 500);
    let de = { ...m.corpo.pos };
    levar(m, v2(200 + LIMITE * 0.6, 400 - LIMITE * 1.6), 700, () => {
      v.push(distance(de, m.corpo.pos) / (DT * ritmo));
      de = { ...m.corpo.pos };
    });
    for (let k = 1; k < v.length; k++) expect(Math.abs(v[k] - v[k - 1]), `quadro ${k}`).toBeLessThan(TROTE * 0.12 * ritmo);
    expect(Math.min(...v)).toBeGreaterThan(PASSO * 0.5);
  });

  it('a passagem não dá tranco: a velocidade só cresce, até o trote', () => {
    const m = mesa(ritmo), v: number[] = [];
    let de = { ...m.corpo.pos };
    m.descer();
    levar(m, v2(420, 400), 1200, () => {
      v.push(distance(de, m.corpo.pos) / (DT * ritmo));
      de = { ...m.corpo.pos };
    });
    const quando = v.findIndex((x) => x > PASSO * 1.05);
    expect(quando).toBeGreaterThan(0);
    for (let k = 1; k < v.length; k++) {
      expect(v[k], `quadro ${k}`).toBeGreaterThan(v[k - 1] - PASSO * 0.1);
      // o salto de um quadro é o da rampa, nunca o trote de uma vez
      expect(v[k] - v[k - 1], `quadro ${k}`).toBeLessThan(TROTE * 0.12 * ritmo);
    }
    expect(v.at(-1)).toBeGreaterThan(TROTE * 0.95);
  });
});

describe('o dedo devagar além do limite', () => {
  const SOBRA = 420, ALCANCA_S = 6;
  it.each([15, 20, 30, 40, 60])('a %i px/s, ela trota até perto dele, segue no mesmo ritmo, sem parar nem arrancar, e chega a ele', (px) => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo), v: number[] = [];
      let de = { ...m.corpo.pos };
      m.descer();
      levar(m, v2(200 + LIMITE + SOBRA, 400), ((LIMITE + SOBRA) / px) * 1000, () => {
        v.push(distance(de, m.corpo.pos) / (DT * ritmo));
        de = { ...m.corpo.pos };
      });
      for (let k = 1; k < v.length; k++) expect(v[k] - v[k - 1], `${px} px/s, quadro ${k}`).toBeLessThan(TROTE * 0.12 * ritmo);
      // Andado o que ele já tinha desenhado (e mais dois segundos), o dobro do dedo, até o trote.
      const pega = v.slice(Math.ceil(((LIMITE / px + ALCANCA_S) * 60) / ritmo)), segue = Math.min(2 * px, TROTE);
      expect(pega.length).toBeGreaterThan(10);
      expect(Math.min(...pega), `${px} px/s, ritmo ${ritmo}`).toBeGreaterThan(segue * 0.6);
      expect(Math.max(...pega), `${px} px/s, ritmo ${ritmo}`).toBeLessThan(Math.min(segue * 1.5, TROTE * 1.001));
      m.rodar(5 / ritmo);
      expect(distance(m.corpo.pos, m.caminho.fim()!)).toBeLessThan(16);
      m.soltar();
      const em = { ...m.corpo.pos };
      m.rodar(1);
      expect(distance(m.corpo.pos, em)).toBeLessThan(16);
    }
  });
});

describe('o dedo que cruza o limite devagar', () => {
  /** O rumo na tela, a sensibilidade do jogador e a velocidade do dedo (px/s). */
  const CASOS = [[0, -1, 1, 20], [0, -1, 1, 30], [0, -1, 1, 40], [1, 0, 1, 15], [1, 0, 1, 20], [0, -1, 0.5, 30], [0, -1, 0.5, 60]];
  it.each(CASOS)('rumo (%i, %i), sensibilidade %f, a %i px/s: ela não para no meio', (rx, ry, sens, px) => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo), v: number[] = [];
      m.le.sensibilidade = () => sens;
      m.descer();
      levar(m, v2(200 + rx * (LIMITE + 70), 400 + ry * (LIMITE + 70)), ((LIMITE + 70) / px) * 1000, () => m.caminho.desenhando() && v.push(m.corpo._vel));
      expect(Math.min(...v), `ritmo ${ritmo}`).toBeGreaterThan(5);
    }
  });

  it('cancelado ainda curto, correndo, ela acaba a rota de antes como sempre', () => {
    const [a, b] = [mesa(), mesa()];
    for (const m of [a, b]) {
      m.tracoComum(500);
      m.segurar();
      m.rodar(0.3);
    }
    levar(b, v2(b.dedo.x + 18, b.dedo.y), 60);
    expect(b.caminho.desenhando()).toBe(true);
    b.caminho.perder(1);
    expect(b.corpo.dedoNoTraco).toBe(false);
  });
});

describe('solto o dedo devagar', () => {
  it.each([15, 25, 40])('a %i px/s, ela acelera pela rampa, sem salto, e não passa do fim mais do que no trote', (px) => {
    const m = mesa();
    m.descer();
    levar(m, v2(200 + LIMITE + 100, 400), ((LIMITE + 100) / px) * 1000);
    const fim = m.caminho.fim()!;
    m.soltar();
    for (let antes = m.corpo._vel; m.corpo.emRota(); antes = m.corpo._vel) {
      m.quadro();
      expect(m.corpo._vel - antes).toBeLessThan(TROTE * 0.12);
    }
    m.rodar(2);
    expect(distance(m.corpo.pos, fim)).toBeLessThan(acoesJson.rota.freio_extra_px + 1);
  });

  it('mal passou do limite, já vale o traço inteiro, e o dedo que segue o continua', () => {
    const m = mesa();
    apontar(m, LIMITE - 2);
    m.rodar(0.5);
    levar(m, v2(200 + LIMITE + 1.5, 400), 100);
    m.rodar(0.1);
    const comprido = (): number => m.corpo.traco.at(-1)!.x - m.corpo.traco[0].x;
    expect(comprido()).toBeCloseTo(2 * (LIMITE + 1.5), 6);
    levar(m, v2(200 + LIMITE + 80, 400), 300);
    expect(comprido()).toBeCloseTo(2 * (LIMITE + 80), 6);
  });

  it('correndo, o dedo que desenha logo à frente não a freia', () => {
    const m = mesa();
    m.tracoComum(700);
    m.segurar();
    m.rodar(0.5);
    // Quase na velocidade dela: o fim do traço vai logo à frente.
    let perto = Infinity;
    levar(m, v2(224, 400), 30);
    levar(m, v2(306, 400), 900, () => {
      perto = Math.min(perto, distance(m.corpo.pos, m.caminho.fim()!));
      expect(m.corpo._vel).toBeGreaterThan(TROTE * 1.5);
    });
    expect(perto).toBeLessThan(44);
  });
});

describe('devagar ou depressa, a mesma forma dá o mesmo caminho', () => {
  /** Pontos do traço, em raios do joystick, a partir do toque. */
  const FORMAS: Record<string, [number, number][]> = {
    reta: [[0, -2]],
    canto: [[0, -0.7], [1.6, -0.7]],
    curva: [[0.2, -0.4], [0.5, -0.7], [0.9, -0.85], [1.5, -0.9]],
    S: [[0.5, -0.2], [0.5, -0.5], [-0.3, -0.7], [-0.2, -1.6]],
    U: [[0, -0.8], [0.4, -0.8], [0.4, 0.2], [0.4, 1.4]],
    // Um laço que passa de novo pelo ponto do toque, e segue.
    laço: [...Array.from({ length: 24 }, (_, k): [number, number] => {
      const a = ((k + 1) / 24) * Math.PI * 2;
      return [Math.sin(a) * 0.45, (Math.cos(a) - 1) * 0.45];
    }), [1.4, 0]],
  };
  /** Desenha a forma a `px` px/s; `pausa`: o dedo hesita tanto (s) no primeiro canto. */
  function desenhar(forma: string, px: number, ritmo: number, pausa = 0): Mesa {
    const m = mesa(ritmo);
    m.descer();
    for (const [x, y] of FORMAS[forma]) {
      const ate = v2(200 + x * LIMITE, 400 + y * LIMITE);
      levar(m, ate, (distance(m.dedo, ate) / px) * 1000);
      if (pausa && ate.x === 200 + FORMAS[forma][0][0] * LIMITE) m.rodar(pausa / ritmo);
    }
    return m;
  }
  /** O ponto do traço a `u` (0 a 1) do comprimento dele, a partir do começo. */
  function em(traco: Vec2[], u: number): Vec2 {
    let falta = u * comprimento(traco);
    for (let k = 1; k < traco.length; k++) {
      const l = distance(traco[k - 1], traco[k]);
      if (falta <= l && l > 0) return v2(traco[k - 1].x - traco[0].x + ((traco[k].x - traco[k - 1].x) * falta) / l, traco[k - 1].y - traco[0].y + ((traco[k].y - traco[k - 1].y) * falta) / l);
      falta -= l;
    }
    return v2(traco.at(-1)!.x - traco[0].x, traco.at(-1)!.y - traco[0].y);
  }

  it.each(Object.keys(FORMAS))('%s', (forma) => {
    const rapido = desenhar(forma, 3000, 1);
    // O que fica muito tempo dentro do raio ainda a move um pouco antes de virar caminho.
    if (forma === 'reta' || forma === 'canto') expect(rapido.pedidos).not.toContain('dirigir');
    for (const ritmo of RITMOS) for (const [px, pausa] of [[600, 0], [250, 0], [120, 0], [60, 0], [250, 0.4], [200, 1.1]]) {
      // O laço não tem canto, e a 60 px/s ele fica no lugar do toque o tempo de segurar.
      if (forma === 'laço' && (pausa || px < 120)) continue;
      const m = desenhar(forma, px, ritmo, pausa), qual = `${px} px/s, ritmo ${ritmo}, pausa ${pausa}`;
      if (px <= 250) expect(m.pedidos, qual).toContain('dirigir');
      expect(m.caminho.desenhando(), qual).toBe(true);
      for (const u of [0.1, 0.25, 0.5, 0.75, 1]) expect(distance(em(m.corpo.traco, u), em(rapido.corpo.traco, u)), `${qual}, a ${u}`).toBeLessThan(6);
    }
  });
});

describe('o joystick usado por muito tempo', () => {
  /** O traço com que o caminho nasce, dela para a frente. */
  function sair(m: Mesa, ate: Vec2, ms = 400): Vec2[] {
    let nasceu: Vec2[] = [], pos = m.corpo.pos;
    levar(m, ate, ms, () => {
      if (!nasceu.length && m.corpo.emRota()) [nasceu, pos] = [m.corpo.traco.map((p) => ({ ...p })), { ...m.corpo.pos }];
    });
    expect(distance(nasceu[0], pos)).toBeLessThan(1);
    return nasceu;
  }
  /** Uma reta dela até onde o dedo saiu do raio (o resto do quadro ainda pode virar), com o comprimento do toque até ele. */
  function ehReta(traco: Vec2[], m: Mesa, saiu: Vec2): void {
    const [de, cruzou] = [traco[0], traco[1]], d = v2(cruzou.x - de.x, cruzou.y - de.y), l = Math.hypot(d.x, d.y);
    const r = v2(saiu.x - 200, saiu.y - 400), dedo = Math.hypot(r.x, r.y);
    expect((d.x * r.x + d.y * r.y) / (l * dedo)).toBeGreaterThan(0.95);
    expect(l).toBeGreaterThan(LIMITE * 0.99);
    // O que o dedo andou no mesmo quadro, e nada além.
    expect(comprimento(traco) - l).toBeLessThan(40 * m.passosPorQuadro);
  }

  it.each(SEMENTES)('semente %i: o dedo que segurou rumos sai com uma reta, dela para onde ele aponta', (s) => {
    const rng = new Rng(s), m = mesa(s % 2 ? 1 : 4);
    m.descer();
    for (let k = rng.int(2, 6); k > 0; k--) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(ZONA + 10, LIMITE - 5);
      levar(m, v2(200 + Math.cos(a) * r, 400 + Math.sin(a) * r), rng.range(150, 600));
      m.rodar(rng.range(2.5, 5) / m.passosPorQuadro);
    }
    expect(m.caminho.desenhando()).toBe(false);
    expect(distance(m.corpo.pos, v2(200, 640))).toBeGreaterThan(5);
    // Segue para fora no último rumo, um pouco para o lado.
    const a = Math.atan2(m.dedo.y - 400, m.dedo.x - 200) + rng.range(-0.5, 0.5);
    const fora = v2(200 + Math.cos(a) * LIMITE * 1.2, 400 + Math.sin(a) * LIMITE * 1.2);
    ehReta(sair(m, fora), m, fora);
  });

  it('ajustando o rumo aos poucos, com paradas curtas, também', () => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo);
      m.descer();
      // Da direita para cima, a 80 px do toque, em passinhos.
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * (Math.PI / 2);
        levar(m, v2(200 + Math.cos(a) * 80, 400 - Math.sin(a) * 80), 100);
        m.rodar(0.5 / ritmo);
      }
      const fora = v2(200, 400 - LIMITE * 1.2);
      ehReta(sair(m, fora), m, fora);
    }
  });

  it.each([[1.5, 1], [2, 1], [1.5, 2], [1.5, 3]])('parado %f s em cada rumo, com %i virada(s) de 90°, também', (s, viradas) => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo);
      m.descer();
      for (let k = 0; k <= viradas; k++) {
        const a = (k * Math.PI) / 2;
        levar(m, v2(200 + Math.cos(a) * 90, 400 - Math.sin(a) * 90), 200);
        m.rodar(s / ritmo);
      }
      const a = (viradas * Math.PI) / 2, fora = v2(200 + Math.cos(a) * LIMITE * 1.2, 400 - Math.sin(a) * LIMITE * 1.2);
      ehReta(sair(m, fora), m, fora);
    }
  });

  it.each([0.5, 1, 2])('dirigindo só %f s e parando no lugar do toque, o que vem depois é outro traço, e o rápido vale', (s) => {
    const voltar = (): Mesa => {
      const m = mesa();
      m.descer();
      levar(m, v2(290, 400), 200);
      m.rodar(s);
      levar(m, v2(200, 400), 150);
      m.rodar(0.3);
      return m;
    };
    const m = voltar();
    const traco = sair(m, v2(200, 400 - LIMITE * 1.3));
    expect(Math.max(...traco.map((p) => Math.abs(p.x - traco[0].x)))).toBeLessThan(1);
    const r = voltar();
    levar(r, v2(200, 300), 150);
    r.soltar();
    const de = r.corpo.pos.y;
    r.rodar(2);
    expect(de - r.corpo.pos.y).toBeGreaterThan(60);
  });

  it('o dedo que treme no lugar enquanto segura o rumo não parece desenhar', () => {
    const m = mesa();
    m.descer();
    levar(m, v2(280, 400), 300);
    for (let k = 0; k < 300; k++) levar(m, v2(280 + (k % 2 ? 1.2 : -1.2), 400), 17);
    levar(m, v2(200, 320), 300);
    const fora = v2(200, 400 - LIMITE * 1.2);
    ehReta(sair(m, fora), m, fora);
  });

  it('o que um dedo dirigiu não conta no traço do próximo', () => {
    const m = mesa();
    apontar(m, 80);
    m.rodar(5);
    m.soltar();
    m.descer();
    levar(m, v2(200, 320), 300);
    const traco = sair(m, v2(200 + LIMITE * 1.2, 320));
    expect(Math.min(...traco.map((p) => p.y)) - traco[0].y).toBeCloseTo(-80, 0);
    expect(comprimento(traco)).toBeGreaterThan(80 + LIMITE);
  });

  it('de volta ao lugar do toque, sem parar nele, o que ele dirigiu acabou: vale o traço que sai dali', () => {
    const m = mesa();
    m.descer();
    levar(m, v2(280, 400), 300);
    m.rodar(4);
    levar(m, v2(200, 400), 200);
    m.rodar(0.1);
    levar(m, v2(200, 320), 300);
    const traco = sair(m, v2(200 + LIMITE * 1.2, 320));
    expect(Math.min(...traco.map((p) => p.y)) - traco[0].y).toBeCloseTo(-80, 0);
    expect(traco.filter((p) => p.y - traco[0].y > -60).every((p) => Math.abs(p.x - traco[0].x) < 4)).toBe(true);
  });

  it('dando voltas sem parar, também', () => {
    const m = mesa();
    m.descer();
    // Uma volta e meia: pouco mais que o limite.
    for (let k = 0; k <= 19; k++) levar(m, v2(200 + Math.cos(k / 2) * 70, 400 + Math.sin(k / 2) * 70), 250);
    expect(m.caminho.desenhando()).toBe(false);
    const fora = v2(200 + (m.dedo.x - 200) * 2.2, 400 + (m.dedo.y - 400) * 2.2);
    ehReta(sair(m, fora), m, fora);
  });

  it('parado de novo no lugar do toque, o que vem depois é um traço novo, com a forma dele', () => {
    const m = mesa();
    m.descer();
    levar(m, v2(280, 400), 300);
    m.rodar(2);
    levar(m, v2(200, 400), 300);
    m.rodar(1.2);
    levar(m, v2(200, 330), 300);
    const traco = sair(m, v2(200 + LIMITE * 1.2, 330));
    // Sobe 70 px e vira: nada do rumo de antes.
    expect(Math.min(...traco.map((p) => p.y)) - traco[0].y).toBeCloseTo(-70, 0);
    expect(comprimento(traco)).toBeLessThan(70 + 2 * LIMITE * 1.2 + 2);
    expect(traco.filter((p) => p.y - traco[0].y > -60).every((p) => Math.abs(p.x - traco[0].x) < 1)).toBe(true);
  });
});

describe('o traço rápido', () => {
  it.each(SEMENTES)('semente %i: vai direto ao caminho, com o traço inteiro, em qualquer ritmo de quadro', (s) => {
    const fins = RITMOS.map((ritmo) => {
      const rng = new Rng(s), m = mesa(ritmo), a = rng.range(0, Math.PI * 2), longe = rng.range(150, 300), ms = longe / rng.range(1.2, 3);
      m.descer();
      levar(m, v2(200 + Math.cos(a) * longe, 400 + Math.sin(a) * longe), ms);
      m.soltar();
      expect(m.pedidos).not.toContain('dirigir');
      expect(m.corpo.emRota()).toBe(true);
      const fim = m.corpo.rota.at(-1)!;
      expect(fim.x - 200).toBeCloseTo(Math.cos(a) * longe * ganho(a), 3);
      return fim;
    });
    expect(distance(fins[0], fins[1])).toBeLessThan(1e-6);
  });
  /** O ganho do traço reto no rumo `a` (2× para os lados e para baixo, 1× para cima). */
  const ganho = (a: number): number => 1 + Math.max(Math.abs(Math.cos(a)), Math.sin(a), 0);

  it.each([0.3, 0.42, 0.5, 0.8, 1.2, 2, 3])('a %f px/ms, com o quadro atrasado e os eventos chegando velhos, em fatias, o fim é o mesmo', (px) => {
    const fins = [[16, 0], [33, 5], [66, 0], [66, 17], [66, 50], [120, 30]].map(([quadro, fase]) => {
      const m = mesa(quadro / (DT * 1000));
      // o corpo anda num passo por quadro: aqui só conta o gesto
      Object.assign(m, { passosPorQuadro: 1, dt: quadro / 1000 });
      m.descer();
      const fim = 240 / px;
      let k = 1;
      for (let t = fase; k * 8 < fim + 8; t += quadro) {
        // este quadro só recebe o que o navegador já tinha posto na fila um quadro antes
        for (; k * 8 <= t - quadro && k * 8 < fim + 8; k++) m.caminho.mover(1, v2(200 + Math.min(k * 8 * px, 240), 400), k * 8);
        m.ms = t;
        m.caminho.decidir(t);
        m.caminho.desenhar();
      }
      m.dedo = v2(440, 400);
      m.soltar();
      if (px >= 1.2) expect(m.pedidos, `quadro ${quadro}, fase ${fase}`).not.toContain('dirigir');
      return m.corpo.traco.at(-1)!.x - m.corpo.traco[0].x;
    });
    for (const f of fins) expect(f).toBeCloseTo(fins[0], 3);
  });

  it('o traço que fica curto e se solta depressa não a deixa andando', () => {
    for (const ms of [30, 60, 90, 120, 160]) for (const ritmo of RITMOS) {
      const m = mesa(ritmo);
      m.descer();
      levar(m, v2(245, 400), ms);
      m.soltar();
      const em = { ...m.corpo.pos };
      m.rodar(2);
      expect(m.corpo.pos).toEqual(em);
    }
  });

  it('o caminho trota, e segurar com ele corre', () => {
    const m = mesa();
    m.tracoComum(800);
    m.rodar(0.6);
    expect(velocidade(m)).toBeCloseTo(TROTE, 0);
    m.segurar();
    m.rodar(0.4);
    expect(velocidade(m)).toBeGreaterThan(TROTE * 1.5);
  });
});

describe('o traço curto que se solta depressa', () => {
  it.each([[80, 130], [80, 200], [100, 160], [100, 250], [120, 200], [120, 300]])('%i px em %i ms, dentro do raio, ainda é caminho, com o traço inteiro', (px, ms) => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo);
      m.descer();
      levar(m, v2(200, 400 - px), ms);
      m.soltar();
      expect(m.corpo.emRota()).toBe(true);
      expect(m.corpo.traco[0].y - m.corpo.traco.at(-1)!.y).toBeCloseTo(px, 3);
      expect(distance(m.corpo.traco[0], m.corpo.pos)).toBeLessThan(4);
    }
  });
  it('o empurrão rápido que fica é joystick, e nada aparece', () => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo);
      m.descer();
      levar(m, v2(200, 290), 90);
      m.rodar(1 / ritmo);
      expect(m.caminho.desenhando()).toBe(false);
      expect(velocidade(m)).toBeGreaterThan(PASSO * 2);
    }
  });
  it('o joystick de sempre, solto ali, só a para', () => {
    const m = mesa();
    m.descer();
    levar(m, v2(200, 300), 500);
    m.soltar();
    expect(m.corpo.emRota()).toBe(false);
    expect(m.corpo.emDeslocamento()).toBe(false);
  });
  it('solto além do raio sem evento antes, é caminho', () => {
    const m = mesa();
    apontar(m, LIMITE - 6);
    m.dedo = v2(200 + LIMITE + 20, 400);
    m.soltar();
    expect(m.corpo.emRota()).toBe(true);
  });
});

describe('ela nunca anda sozinha', () => {
  it.each(SEMENTES)('semente %i: parada, depois de um caminho ou do joystick, fica onde está por minutos', (s) => {
    const m = mesa(2), rng = new Rng(s);
    m.corpo.rng = new Rng(s);
    const parada = (): void => {
      const em = { ...m.corpo.pos };
      for (let k = 0; k < 3; k++) {
        m.rodar(20);
        expect(m.corpo.pos).toEqual(em);
      }
    };
    parada();
    m.tracoComum(rng.range(80, 200), rng.range(-60, 60));
    for (let k = 0; k < 900 && m.corpo.emDeslocamento(); k++) m.quadro();
    parada();
    apontar(m, rng.range(20, LIMITE - 1));
    m.rodar(0.5);
    m.soltar();
    parada();
  });
});

describe('o joystick e o resto', () => {
  it('num caminho em curso, o dedo que sai devagar o troca pelo joystick; o que só toca não', () => {
    const m = mesa();
    m.tracoComum(600);
    m.tocar(v2(300, 300));
    m.rodar(0.5);
    expect(m.corpo.emRota()).toBe(true);
    apontar(m, 40);
    expect(m.corpo.emRota()).toBe(false);
    m.rodar(1);
    expect(velocidade(m)).toBeLessThan(PASSO);
  });

  it('o tiro que carregava para o caminho velho se desfaz: ela já segue o dedo', () => {
    const m = new Mesa({ comFogo: true });
    m.tracoComum(600);
    m.rodar(0.4);
    m.tocar(v2(300, 300));
    while (!m.corpo.carregando()) m.quadro();
    apontar(m, 50, v2(0, 1));
    m.rodar(1);
    expect(m.eventos.some((e) => e.startsWith('tiro'))).toBe(false);
    expect(m.corpo.carregando()).toBe(false);
    expect(velocidade(m)).toBeGreaterThan(5);
  });

  it('o toque nela seguido de um escorregão curto não atira', () => {
    const m: Mesa = new Mesa({ comFogo: true, le: { animal: () => ({ pos: { ...m.corpo.pos }, raio: 12 }) } });
    m.tracoComum(600);
    m.rodar(0.3);
    m.tocar({ ...m.corpo.pos });
    // Perto do primeiro, dentro da janela do duplo.
    const { x, y } = m.dedo;
    m.descer(v2(x + 30, y + 20));
    m.dedo = v2(x + 55, y + 20);
    m.caminho.mover(1, m.dedo, m.ms);
    m.quadro();
    m.soltar();
    m.rodar(1);
    expect(m.pedidos).not.toContain('atirar');
  });

  it('o dedo que passa do limite onde a tela não é chão a para, em vez de deixá-la andando', () => {
    const m = new Mesa({ le: { chao: (p) => (p.y < 395 ? null : { ...p }) } });
    m.descer();
    levar(m, v2(200, 400 - LIMITE + 5), 500);
    expect(m.corpo.dirigindo()).toBe(true);
    levar(m, v2(200, 400 - LIMITE - 40), 300);
    const em = { ...m.corpo.pos };
    m.rodar(2);
    expect(m.corpo.dirigindo()).toBe(false);
    expect(distance(em, m.corpo.pos)).toBeLessThan(1);
  });

  it('segurar parada e então arrastar é joystick; sair e voltar ao lugar antes de ele pegar ainda é toque parado', () => {
    const m = mesa();
    m.segurar();
    levar(m, v2(240, 400), 200);
    m.rodar(0.3);
    expect(m.corpo.dirigindo()).toBe(true);
    const n = mesa();
    n.descer();
    n.dedo = v2(220, 400);
    n.caminho.mover(1, n.dedo, n.ms + 5);
    n.dedo = v2(205, 400);
    n.caminho.mover(1, n.dedo, n.ms + 15);
    n.rodar(1);
    expect(n.pedidos).not.toContain('dirigir');
  });

  it('com as teclas correndo, o joystick não vira caminho', () => {
    const m = mesa();
    apontar(m, 45);
    m.teclado.pressionar('KeyD');
    m.teclado.pressionar('ShiftLeft');
    m.rodar(0.5);
    expect(m.corpo.correndo()).toBe(true);
    levar(m, v2(250, 400), 200);
    expect(m.caminho.desenhando()).toBe(false);
  });

  it('o toque de antes já não atira para o caminho que o joystick desfez', () => {
    const m = Object.assign(new Mesa({ comFogo: true }));
    m.tracoComum(600);
    m.tocar(v2(300, 300));
    m.descer(v2(60, 60));
    m.dedo = v2(90, 60);
    m.caminho.mover(1, m.dedo, m.ms);
    m.rodar(0.6);
    expect(m.pedidos).not.toContain('atirar');
    expect(m.corpo.emRota()).toBe(false);
  });

  it('na corrida travada não há joystick: o traço devagar já é caminho, e ela segue correndo', () => {
    const m = mesa();
    m.tracoComum(700);
    m.segurar();
    m.arrastar(400);
    m.soltar();
    expect(m.corpo.correndo()).toBe(true);
    m.pedidos.length = 0;
    apontar(m, 60);
    expect(m.caminho.desenhando()).toBe(true);
    expect(m.corpo.correndo()).toBe(true);
    expect(m.pedidos).not.toContain('dirigir');
    // O traço inteiro, desde o toque: 60 px de dedo, em dobro para o lado (menos de 1 px de dedo ainda não é ponto).
    expect(m.corpo.traco.at(-1)!.x - m.corpo.traco[0].x).toBeGreaterThan(117);
  });

  it('no embalo da corrida, o joystick a freia sem salto, e ela para na hora ao soltar', () => {
    const m = mesa();
    m.tracoComum(700);
    m.segurar();
    m.rodar(1);
    m.soltar();
    let de = { ...m.corpo.pos }, antes = TROTE * 1.7;
    m.descer();
    levar(m, v2(230, 400), 500, () => {
      const v = distance(de, m.corpo.pos) / DT;
      expect(antes - v).toBeLessThan(TROTE * 0.8);
      [de, antes] = [{ ...m.corpo.pos }, v];
    });
    m.rodar(0.3);
    expect(velocidade(m)).toBeLessThan(PASSO);
    m.soltar();
    const em = { ...m.corpo.pos };
    m.rodar(1);
    expect(m.corpo.pos).toEqual(em);
  });

  it('interrompido pelo sistema, ela para', () => {
    for (const fim of [(m: Mesa) => m.caminho.cancelar(), (m: Mesa) => m.caminho.perder(1)]) {
      const m = mesa();
      apontar(m, 50);
      m.rodar(0.5);
      fim(m);
      const em = { ...m.corpo.pos };
      m.rodar(1);
      expect(m.corpo.pos).toEqual(em);
    }
  });

  it('a tecla que entra no lugar do caminho segue quando o dedo que o desenhou sai', () => {
    const m = mesa();
    m.descer();
    levar(m, v2(200 + LIMITE + 30, 400), 700);
    expect([m.pedidos.includes('dirigir'), m.caminho.desenhando()]).toEqual([true, true]);
    m.teclado.pressionar('KeyD');
    m.rodar(0.6);
    m.soltar();
    expect(m.corpo.dirigindo()).toBe(true);
    m.quadro();
    expect(m.corpo._vel).toBeGreaterThan(TROTE * 0.9);
  });

  it('o dedo que só toca não para as teclas', () => {
    const m = mesa();
    m.teclado.pressionar('KeyD');
    m.rodar(0.6);
    m.tocar(v2(300, 300));
    m.rodar(0.4);
    expect(velocidade(m)).toBeCloseTo(TROTE, 0);
  });
});
