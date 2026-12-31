import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { PX_POR_MM } from '../src/sim/gestos';
import { Rng } from '../src/sim/rng';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

/** O traço curto (docs/guias/criatura.md#gestos-e-traço): o começo é um joystick; do limite em diante, o caminho. */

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
  it('vai de bem lento ao passo normal pela distância do dedo, e nunca passa dele', () => {
    const v = [0.05, 0.25, 0.5, 0.75, 0.99].map((u) => {
      const m = mesa(ritmo);
      apontar(m, ZONA + (LIMITE - ZONA) * u);
      m.rodar(1 / ritmo);
      return velocidade(m) / PASSO;
    });
    expect(v[0]).toBeLessThan(0.35);
    for (let k = 1; k < v.length; k++) expect(v[k]).toBeGreaterThan(v[k - 1] + 0.1);
    expect(v.at(-1)).toBeGreaterThan(0.95);
    expect(v.at(-1)).toBeLessThanOrEqual(1.001);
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
    expect(velocidade(m)).toBeGreaterThan(PASSO * 0.9);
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
  it('passando do limite, o caminho começa nela e só leva o que o dedo andou dali em diante', () => {
    const m = mesa(ritmo);
    m.descer();
    levar(m, v2(200 + LIMITE + 40, 400), 900);
    expect(m.caminho.desenhando()).toBe(true);
    // 40 px além do limite, em dobro para o lado; ela já andou um pouco dele.
    const falta = m.caminho.fim()!.x - m.corpo.pos.x;
    expect(falta).toBeLessThanOrEqual(80);
    expect(falta).toBeGreaterThan(80 - TROTE * 0.35);
    // Reto, a menos do balanço da estrada.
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

  it('a passagem não dá tranco: a velocidade só cresce, do passo ao trote', () => {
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
  it.each([15, 20, 30, 40, 60])('a %i px/s, ela o acompanha no mesmo ritmo, sem parar nem arrancar, e chega a ele', (px) => {
    for (const ritmo of RITMOS) {
      const m = mesa(ritmo), v: number[] = [];
      let de = { ...m.corpo.pos };
      m.descer();
      levar(m, v2(200 + LIMITE + 150, 400), ((LIMITE + 150) / px) * 1000, () => {
        v.push(distance(de, m.corpo.pos) / (DT * ritmo));
        de = { ...m.corpo.pos };
      });
      // Já no caminho, passados os dois primeiros segundos dele: o dobro do dedo, até o trote.
      const pega = v.slice(Math.ceil(((LIMITE / px + Math.min(2, 60 / px)) * 60) / ritmo)), segue = Math.min(2 * px, TROTE);
      expect(pega.length).toBeGreaterThan(10);
      expect(Math.min(...pega), `${px} px/s, ritmo ${ritmo}`).toBeGreaterThan(segue * 0.6);
      expect(Math.max(...pega), `${px} px/s, ritmo ${ritmo}`).toBeLessThan(Math.min(segue * 1.5, TROTE * 1.001));
      m.rodar(3 / ritmo);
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
    expect(distance(m.corpo.pos, fim)).toBeLessThan(acoesJson.rota.freio_extra_px);
  });

  it('o traço curto demais para ser caminho a para, com o dedo ainda na tela', () => {
    const m = mesa();
    apontar(m, LIMITE - 2);
    m.rodar(0.5);
    levar(m, v2(200 + LIMITE + 1.5, 400), 100);
    m.rodar(0.5);
    const em = { ...m.corpo.pos };
    m.rodar(3);
    expect(distance(em, m.corpo.pos)).toBeLessThan(1);
    // O dedo segue, e o caminho nasce.
    levar(m, v2(200 + LIMITE + 80, 400), 300);
    expect(m.corpo.emRota()).toBe(true);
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
      if (px > 0.6) expect(m.pedidos, `quadro ${quadro}, fase ${fase}`).not.toContain('dirigir');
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
    const m = new Mesa({ le: { chao: (p) => (p.y < 350 ? null : { ...p }) } });
    m.descer();
    levar(m, v2(200, 340), 500);
    expect(m.corpo.dirigindo()).toBe(true);
    levar(m, v2(200, 300), 300);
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

  it('o dedo que só toca não para as teclas', () => {
    const m = mesa();
    m.teclado.pressionar('KeyD');
    m.rodar(0.6);
    m.tocar(v2(300, 300));
    m.rodar(0.4);
    expect(velocidade(m)).toBeCloseTo(TROTE, 0);
  });
});
