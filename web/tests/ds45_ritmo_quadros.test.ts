import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { CameraRig } from '../src/controls';
import { LimiteDeQuadros } from '../src/limite_quadros';
import { MedidorStreaming } from '../src/metrica_streaming';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { novoQuadroDaSubida } from '../src/subida_adiantada';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { FrenteDaCorrida } from '../src/sim/camera3d';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Perdidos, engasgosDaCorrida } from '../src/sim/mapa_testes';
import { corDaMeta, potencialDe } from '../src/sim/potencial';
import { ORCAMENTO, RITMOS, RitmoDeQuadros, vezesDoOrcamento } from '../src/sim/ritmo_quadros';
import { Rng } from '../src/sim/rng';
import { CenarioVivo } from '../src/sim/cenario_vivo';
import { Microfauna } from '../src/sim/microfauna';
import { EscutaDoRio } from '../src/sim/som_ambiente';
import { Vento } from '../src/sim/vento';
import acoesJson from '../../dados/acoes.json';
import audioJson from '../../dados/audio.json';
import terrenosJson from '../../dados/terrenos.json';

/** Os carimbos de uma tela de `hz`, com o tremor do compositor (± ms), a partir de `de`. */
function tela(hz: number, segundos: number, tremor = 0, de = 0, semente = 1): number[] {
  const rng = new Rng(semente);
  return Array.from({ length: Math.round(hz * segundos) }, (_, k) => de + (k * 1000) / hz + (rng.next() * 2 - 1) * tremor);
}
/** Os instantes em que o jogo rodou. */
const rodados = (r: RitmoDeQuadros, carimbos: readonly number[], limite: 60 | 30 | null = 30): number[] => carimbos.filter((t) => r.libera(t, limite));
const vaos = (v: readonly number[]): number[] => v.slice(1).map((t, i) => t - v[i]);

describe('DS45: o ritmo de 30', () => {
  it('sem limite, todo quadro da tela roda', () => {
    for (const hz of [60, 90, 120]) {
      const t = tela(hz, 2, 1);
      expect(rodados(new RitmoDeQuadros(), t, null)).toEqual(t);
    }
  });

  /** O laço ocupado: o rAF só volta no quadro da tela depois do trabalho (ms) que `custa` diz para o instante. */
  const ocupado = (r: RitmoDeQuadros, hz: number, segundos: number, custa: (t: number) => number, limite: 60 | 30, tremor = 0, semente = 1, de = 0): number[] => {
    const t = tela(hz, segundos, tremor, de, semente), foram: number[] = [];
    for (let k = 0; k < t.length;) {
      const rodou = r.libera(t[k], limite);
      if (rodou) foram.push(t[k]);
      k += rodou ? Math.max(1, Math.ceil((custa(t[k]) * hz) / 1000)) : 1;
    }
    return foram;
  };

  it('em 60, a tela rápida roda um quadro a cada N, o maior que não cai abaixo de 60, sem oscilar', () => {
    for (const [hz, n, tremor] of [[119.88, 2, 1.2], [120, 2, 1.2], [120.3, 2, 1.2], [144, 2, 1.2], [160, 2, 1], [165, 2, 1], [174.96, 2, 1], [180, 3, 1], [240, 4, 0.6]]) for (let semente = 1; semente <= 5; semente++) {
      const t = tela(hz, 60, tremor, 1000, semente), r = new RitmoDeQuadros(), foram = rodados(r, t, 60);
      expect(new Set(vaos(foram.filter((x) => x > 1300).map((x) => t.indexOf(x)))), `${hz} Hz, semente ${semente}`).toEqual(new Set([n]));
      expect(r.telaHz, `${hz} Hz`).toBe(Math.round(hz));
    }
  });

  it('em 60 a 120 Hz, com trabalho de 0 a 28 ms sem regra, a tela medida não muda nem sai quadro a 8 ms; pesado de vez, também não', () => {
    const r = new RitmoDeQuadros();
    const foram = ocupado(r, 120, 40, (t) => (t < 1000 ? 3 : t < 30_000 ? (t * 7.13) % 28 : 12), 60);
    for (const ms of vaos(foram.filter((t) => t > 300))) expect(ms).toBeGreaterThan(12.5);
    expect(r.telaHz).toBe(120);
  });

  it('em 60, com ±1,5 ms de tremor, a tela de 60 a 100 Hz não pula quadro', () => {
    for (const hz of [59.94, 60, 60.05, 75, 90, 90.2, 100]) for (let semente = 1; semente <= 5; semente++) {
      const t = tela(hz, 60, 1.5, 1000, semente);
      expect(rodados(new RitmoDeQuadros(), t, 60).length, `${hz} Hz`).toBe(t.length);
    }
  });

  it('em 60, a tela que muda de taxa: o ritmo e a régua são os da nova', () => {
    for (const [antes, depois] of [[120, 60], [60, 120], [120, 90], [90, 120], [60, 90], [90, 60], [144, 60], [60, 144], [165, 60], [144, 90], [180, 90], [180, 60], [240, 60], [240, 120]]) for (const tremor of [0, 0.5, 1, 1.2]) for (let semente = 1; semente <= 6; semente++) {
      const r = new RitmoDeQuadros(), nome = `${antes} → ${depois}, ±${tremor}, semente ${semente}`;
      rodados(r, tela(antes, 2, tremor, 0, semente), 60);
      const v = vaos(rodados(r, tela(depois, 10, tremor, 2010, semente + 50), 60).filter((t) => t > 3300)), certo = depois >= 120 ? 2000 / depois : 1000 / depois;
      for (const ms of v) expect(Math.abs(ms - certo), nome).toBeLessThan(2 * tremor + 0.01);
      // O quadro certo não conta como perdido, e o que levou um da tela a mais conta.
      expect(r.ritmo60.perdidoMs, nome).toBeGreaterThan(certo + 1.6);
      expect(r.ritmo60.perdidoMs, nome).toBeLessThan(certo + 1000 / depois);
    }
  });

  it('com qualquer trabalho, a tela que já se mediu não muda, e nenhum quadro sai antes do certo, em 60 nem em 30', () => {
    const rng = new Rng(3), entre = (de: number, ate: number) => (): number => de + (ate - de) * rng.next();
    // Leve e pesado a cada 2 s, e sem regra nenhuma: os intervalos misturam 1, 2, 3 quadros da tela.
    for (const [hz, n60, n30] of [[60, 1, 2], [90, 1, 3], [100, 1, 4], [120, 2, 4], [144, 2, 5], [165, 2, 6], [240, 4, 8]]) for (const [pesado, sempre] of [[entre(12, 12), false], [entre(14, 18), false], [entre(10, 16), false], [entre(0, 28), true]] as const) {
      for (const tremor of hz > 200 ? [0, 0.6] : [0, 1]) for (const limite of [60, 30] as const) {
        const r = new RitmoDeQuadros(), nome = `${hz} Hz, ±${tremor}, limite ${limite}`, n = limite === 60 ? n60 : n30;
        const v = vaos(ocupado(r, hz, 20, (t) => (t > 1000 && (sempre || Math.floor(t / 2000) % 2) ? pesado() : 1), limite, tremor).filter((t) => t > 500));
        expect(r.telaHz, nome).toBe(hz);
        // A 240 Hz, ao aliviar, um quadro da tela antes ainda passa por um instante: 12,5 ms.
        expect(Math.min(...v), nome).toBeGreaterThan(((n - (hz > 200 ? 1.5 : 0.5)) * 1000) / hz - 0.01);
        if (limite === 30) expect(Math.max(...v), nome).toBeLessThan(((n + 0.7) * 1000) / hz);
      }
    }
  });

  it('a tela de taxa fora do comum não pula quadro em 60, e a régua não chama de perdido o quadro dela', () => {
    for (const antes of [null, 60, 120]) for (const hz of [48, 50, 53, 66, 72, 78, 80, 85, 96, 105, 110, 113]) for (const tremor of [0, 0.3, 1]) {
      const r = new RitmoDeQuadros(), nome = `${antes} → ${hz} Hz, ±${tremor}`;
      if (antes) rodados(r, tela(antes, 2, tremor), 60);
      const v = vaos(rodados(r, tela(hz, 20, tremor, 2010), 60).filter((t) => t > 4000));
      expect(Math.max(...v), nome).toBeLessThan(1000 / hz + 2 * tremor + 0.01);
      expect(r.ritmo60.perdidoMs, nome).toBeGreaterThan(1000 / hz + 2 * tremor);
    }
  });

  it('com o relógio da tela desviado em até 1,5%, as de 60, 90 e 120 Hz são reconhecidas, abrindo leve ou pesado', () => {
    for (const [hz, n60, n30] of [[60, 1, 2], [90, 1, 3], [120, 2, 4]]) for (const desvio of [-1.5, -1, 1, 1.5]) for (const tremor of [0, 1, 1.5]) for (const abre of [3, 14, 22]) for (const limite of [60, 30] as const) for (let semente = 1; semente <= 4; semente++) {
      const real = hz * (1 + desvio / 100), nome = `${hz} Hz ${desvio}%, ±${tremor}, abre com ${abre} ms, limite ${limite}, semente ${semente}`, r = new RitmoDeQuadros();
      const v = vaos(ocupado(r, real, 12, (t) => (t < 4000 ? abre : 3), limite, tremor, semente).filter((t) => t > 6000));
      expect(r.telaHz, nome).toBe(hz);
      expect(r.ritmo60.perdidoMs, nome).toBeCloseTo(hz === 60 ? 25 : ((n60 + 0.5) * 1000) / hz, 3);
      // Com ±1,5 ms e o desvio, um quadro solto ainda escapa em 30: a garantia do ritmo é até ±1.
      if (tremor <= 1) for (const ms of v) expect(Math.round((ms * real) / 1000), nome).toBe(limite === 60 ? n60 : n30);
    }
  });

  it('entre 60 e 120 Hz no meio do jogo, com desvio e tremor, nenhum quadro fica fora do ritmo depois de 1,5 s', () => {
    for (const [antes, depois, n60, n30] of [[120, 60, 1, 2], [60, 120, 2, 4]]) for (const desvio of [-1.5, -1, 0, 1, 1.5]) for (const tremor of [0, 1]) for (const trabalho of [3, 7]) for (const limite of [60, 30] as const) for (let semente = 1; semente <= 4; semente++) {
      const fator = 1 + desvio / 100, nome = `${antes} → ${depois} Hz ${desvio}%, ±${tremor}, ${trabalho} ms, limite ${limite}, semente ${semente}`, r = new RitmoDeQuadros();
      ocupado(r, antes * fator, 3, () => trabalho, limite, tremor, semente);
      const v = vaos(ocupado(r, depois * fator, 8, () => trabalho, limite, tremor, semente + 50, 3010).filter((t) => t > 4510));
      for (const ms of v) expect(Math.round((ms * depois * fator) / 1000), nome).toBe(limite === 60 ? n60 : n30);
    }
  });

  it('em 30, as taxas menos comuns não passam de 30, e a queda de 240 para 60 Hz com tremor não pula um quadro a mais', () => {
    for (const [antes, hz, n] of [[60, 72, 3], [60, 80, 3], [60, 96, 4], [60, 110, 4], [120, 110, 4], [240, 60, 2]]) for (let semente = 1; semente <= 12; semente++) {
      const r = new RitmoDeQuadros();
      rodados(r, tela(antes, 2, 0.6, 0, semente), 30);
      for (const ms of vaos(rodados(r, tela(hz, 30, 1, 2010, semente + 50), 30).filter((t) => t > 4000))) expect(Math.round((ms * hz) / 1000), `${antes} → ${hz} Hz, semente ${semente}`).toBe(n);
    }
  });

  it('em 30, a tela que muda com o jogo pesado volta ao ritmo certo', () => {
    for (const [antes, depois, n] of [[60, 144, 5], [60, 100, 4], [60, 165, 6], [120, 100, 4], [60, 120, 4], [120, 60, 2], [90, 60, 2], [240, 60, 2]]) for (const trabalho of [12, 16, 18]) {
      const r = new RitmoDeQuadros();
      ocupado(r, antes, 2, () => 3, 30);
      const v = vaos(ocupado(r, depois, 8, () => trabalho, 30, 1, 1, 2010).filter((t) => t > 5000));
      for (const ms of v) expect(Math.abs(ms - (n * 1000) / depois), `${antes} → ${depois}, ${trabalho} ms`).toBeLessThan(2.01);
    }
  });

  it('em 30, sempre o mesmo número de quadros da tela, sem oscilar, com o tremor dos carimbos', () => {
    for (const [hz, n] of [[59.94, 2], [60, 2], [60.05, 2], [75, 3], [90, 3], [90.2, 3], [100, 4], [119.88, 4], [120, 4], [120.3, 4], [144, 5]]) {
      for (let semente = 1; semente <= 5; semente++) {
        const t = tela(hz, 60, 1.2, 1000, semente), r = new RitmoDeQuadros(), foram = rodados(r, t);
        // Antes de conhecer a tela, no primeiro décimo de segundo, vale a conta de 60 Hz.
        const passos = vaos(foram.filter((x) => x > 1300).map((x) => t.indexOf(x)));
        expect(passos.length, `${hz} Hz`).toBeGreaterThan(1300);
        expect(new Set(passos), `${hz} Hz, semente ${semente}`).toEqual(new Set([n]));
        expect(Math.abs(r.telaHz! - hz)).toBeLessThan(hz * 0.06);
      }
    }
  });

  it('nenhum quadro sai a 16 ms, nem no começo, em 60 Hz', () => {
    expect(Math.min(...vaos(rodados(new RitmoDeQuadros(), tela(60, 30, 1.5))))).toBeGreaterThan(28);
  });

  it('um quadro atrasado não cobra dívida: o seguinte volta ao ritmo, sem rajada', () => {
    for (const hz of [60, 90, 120]) {
      const passo = 1000 / hz, r = new RitmoDeQuadros();
      rodados(r, tela(hz, 1));
      // O jogo travou 70 ms: a tela só volta a chamar no quadro dela seguinte.
      const volta = 1000 + Math.ceil(70 / passo) * passo, foram = rodados(r, tela(hz, 1, 0, volta));
      expect(foram[0]).toBeCloseTo(volta, 6);
      for (const v of vaos(foram)) expect(v).toBeCloseTo(Math.ceil(1000 / 30 / passo - 0.01) * passo, 3);
    }
  });

  it('a volta do segundo plano roda na hora e segue no ritmo', () => {
    const r = new RitmoDeQuadros();
    rodados(r, tela(120, 2));
    const foram = rodados(r, tela(120, 2, 0.5, 60_000));
    expect(foram[0]).toBeLessThan(60_001);
    for (const v of vaos(foram)) expect(Math.abs(v - 1000 / 30)).toBeLessThan(1.5);
  });

  it('a tela que muda de taxa no meio: em meio segundo volta aos 33 ms, e nunca passa de 30 por segundo', () => {
    for (const [antes, depois] of [[120, 60], [60, 120], [90, 60], [60, 90]]) {
      const r = new RitmoDeQuadros();
      rodados(r, tela(antes, 2));
      const foram = rodados(r, tela(depois, 3, 0.5, 2000 + 1000 / depois));
      expect(foram.length).toBeLessThanOrEqual(3 * 30 + 2);
      for (const v of vaos(foram.filter((t) => t > 2700))) expect(Math.abs(v - 1000 / 30), `${antes} → ${depois}`).toBeLessThan(1.5);
    }
  });

  it('com o jogo pesado, que perde quadros, não solta quadros curtos quando alivia', () => {
    const r = new RitmoDeQuadros();
    rodados(r, tela(20, 3));
    expect(Math.min(...vaos(rodados(r, tela(60, 2, 0.5, 3050))))).toBeGreaterThan(30);
  });

  it('suspenso e de volta (o salto, os testes): o primeiro quadro limitado espera o ritmo', () => {
    const r = new RitmoDeQuadros();
    rodados(r, tela(60, 1), null);
    const foram = rodados(r, tela(60, 1, 0, 1000));
    expect(foram[0]).toBeCloseTo(1000 + 1000 / 60, 3);
  });
});

/** O jogo num ritmo: `hz` passos de tempo variável por segundo. */
const andar = (hz: number, segundos: number, passo: (dt: number, t: number) => void): void => {
  for (let k = 0; k < hz * segundos; k++) passo(1 / hz, k / hz);
};

describe('DS45: a velocidade do jogo é a mesma em 30 e em 60', () => {
  it('o animal: a mesma rota acaba no mesmo lugar', () => {
    const fim = [60, 30].map((hz) => {
      const m = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 12 }, () => ','.repeat(60)) }, terrenosJson as unknown as Terrenos), c = new Corpo(acoesJson as unknown as Defs);
      c.rng = new Rng(5);
      c.pos = { x: 48, y: 48 };
      c.comandar({ acao: 'mover', pontos: [{ x: 900, y: 200 }] } as never, m, []);
      let acc = 0;
      // Como no laço: o tempo do quadro em passos fixos de 1/60.
      andar(hz, 1.5, (dt) => {
        for (acc += dt + 1e-9; acc >= 1 / 60; acc -= 1 / 60) c.passo(1 / 60, m, []);
      });
      return c.pos;
    });
    expect(fim[0].x).toBeGreaterThan(100);
    expect(fim[1]).toEqual(fim[0]);
  });

  it('a vista e o adianto dela, seguindo quem corre, arranca e para', () => {
    const lugar = (hz: number): number[] => {
      const rig = new CameraRig(), f = new FrenteDaCorrida(), lugares: number[] = [];
      let x = 0;
      andar(hz, 4, (dt, t) => {
        const v = t < 2 ? 6 : 0;
        x += v * dt;
        f.medir(v * dt, 0, dt);
        f.junto(dt, { altura: 18, aspect: 0.46, yaw: 0.4, pitch: -0.8 });
        rig.elasticFollow(x, 0, 0, dt);
        if (Math.abs((t + dt) % 0.5) < 1e-6 || Math.abs(((t + dt) % 0.5) - 0.5) < 1e-6) lugares.push(rig.focus.x, f.falta.x);
      });
      return lugares;
    };
    const a = lugar(60), b = lugar(30);
    expect(a).toHaveLength(16);
    a.forEach((v, i) => expect(Math.abs(v - b[i]), String(i)).toBeLessThan(0.12));
  });

  it('o vento e a altura do corpo num degrau', () => {
    const [a, b] = [60, 30].map((hz) => {
      const v = new Vento(), h = new AlturaDoCorpo();
      h.quadro(1 / hz, 'chao', 0, 0, 0);
      let y = 0;
      andar(hz, 0.2, (dt) => { y = h.quadro(dt, 'ponte', 0.4, 0, 0); });
      andar(hz, 40, (dt) => v.avancar(dt));
      return [y, v.vetor({ x: 3, y: 2 }).x, v.vetor({ x: 3, y: 2 }).y];
    });
    a.forEach((v, i) => expect(Math.abs(v - b[i]), String(i)).toBeLessThan(0.03));
  });
});

describe('DS45: o trabalho aos poucos', () => {
  afterEach(() => { ORCAMENTO.vezes = 1; novoQuadroDaSubida(); });

  it('dobra só enquanto o quadro anterior coube; assim 30 nunca monta menos por segundo que 60', () => {
    expect([[33.3, 5, 1], [33.3, 16, 1], [33.3, 17, 1], [33.3, 27, 2], [33.3, 32, 2], [41.7, 10, 1], [50, 10, 2]].map(([i, t, antes]) => vezesDoOrcamento(i, t, antes))).toEqual([2, 2, 1, 2, 1, 2, 1]);
    // `base`: o resto do quadro; `passo`: o que um orçamento leva.
    const porSegundo = (base: number, passo: number, limite: 60 | 30): { montou: number; perdidos: number } => {
      let t = 0, montou = 0, vezes = 1, perdidos = 0;
      while (t < 20_000) {
        const trabalho = base + passo * vezes, periodo = Math.max(1, Math.ceil(trabalho / (1000 / 60))) * (1000 / 60), intervalo = limite === 30 ? Math.max(1000 / 30, periodo) : periodo;
        montou += passo * vezes;
        t += intervalo;
        if (intervalo > RITMOS[30].perdidoMs) perdidos++;
        vezes = limite === 30 ? vezesDoOrcamento(intervalo, trabalho, vezes) : 1;
      }
      return { montou: montou / 20, perdidos };
    };
    for (let base = 1; base < 45; base += 0.5) {
      for (const passo of [4, 5, 7, 10]) {
        const a = porSegundo(base, passo, 60), b = porSegundo(base, passo, 30);
        expect(b.montou, `${base} + ${passo} ms`).toBeGreaterThanOrEqual(a.montou * 0.99);
        // Dobrar nunca é o que faz perder o quadro.
        if (base + passo <= 1000 / 30) expect(b.perdidos, `${base} + ${passo} ms`).toBe(0);
      }
    }
  });
});

describe('DS45: as voltas do quadro numa conta só', () => {
  afterEach(() => { Object.assign(ORCAMENTO, { vezes: 1, anteriorMs: 0, restoMs: 0, voltasMs: 0 }); });
  /** Roda `n` quadros de 30 com `resto` ms e as voltas de `custos` (ms), que chegam no terceiro; devolve o trabalho de cada um e quantas voltas houve. */
  const jogo = (resto: number, custos: readonly number[], n = 12, limitado = true): { trabalhos: number[]; voltas: number } => {
    let t = 0, voltas = 0, intervalo = 1000 / 30;
    const trabalhos: number[] = [];
    for (let q = 0; q < n; q++) {
      const t0 = t, custo = (k: number): (() => void) => () => { if (q >= 2 && custos[k]) { t += custos[k]; voltas++; } }, agora = (): number => t;
      ORCAMENTO.abrir(limitado, intervalo);
      const custou = custos.map((_, k) => ORCAMENTO.volta(agora, custo(k)));
      custou.forEach((c, k) => ORCAMENTO.outra(agora, custo(k), c));
      t += resto;
      ORCAMENTO.fechar(t - t0);
      trabalhos.push(t - t0);
      intervalo = Math.max(1000 / 30, t - t0);
    }
    return { trabalhos, voltas };
  };

  it('várias que começam juntas não passam do quadro, se uma de cada cabe', () => {
    for (const [resto, ...custos] of [[8, 7, 7], [8, 9, 10], [8, 10, 10], [16, 2, 4, 5], [8, 14], [3, 13], [12, 1, 1, 14]]) {
      expect(Math.max(...jogo(resto, custos).trabalhos), `${resto} + ${custos}`).toBeLessThanOrEqual(30.5);
    }
  });

  it('onde o quadro cabe em 60, todo quadro de 30 leva o dobro, sem alternar', () => {
    for (let resto = 3; resto <= 14; resto += 0.5) for (const custo of [1, 6, 12, 13, 13.6]) {
      if (resto + custo <= 1000 / 60) expect(jogo(resto, [custo], 62).voltas, `${resto} + ${custo}`).toBe(120);
    }
  });

  it('em 60, uma volta só', () => expect(jogo(3, [2, 2], 12, false).voltas).toBe(20));

  it('o quadro que estourou volta ao orçamento de um', () => {
    ORCAMENTO.abrir(true, 33.3);
    expect(ORCAMENTO.vezes).toBe(2);
    ORCAMENTO.fechar(40);
    ORCAMENTO.abrir(true, 50);
    expect(ORCAMENTO.vezes).toBe(1);
  });

  it('o jogo: as segundas voltas vêm depois de todas as primeiras, e o quadro abre e fecha a conta', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'), laco = main.slice(main.indexOf('\nfunction loop('));
    const ordem = [
      'const limite = testeGpu.ativo || mapaTestes?.semLimite || coordenador?.salto ? null : limiteQuadros.limite;',
      '  if (!ritmoDeQuadros.libera(now, limite)) return;\n  ORCAMENTO.abrir(limite === 30, now - last);\n  quadroDoLoop(now);',
      'quadrosDaTroca > 1 ? ORCAMENTO.volta(agoraMs, voltaDescarte)', 'ORCAMENTO.volta(agoraMs, voltaRefeitos)', '  atualizarPrefetch();',
      'ORCAMENTO.outra(agoraMs, voltaRefeitos, custouRefeitos)', 'ORCAMENTO.outra(agoraMs, voltaDescarte, custouDescarte)',
      'ORCAMENTO.fechar(performance.now() - inicioTrabalho - espera)',
    ].map((t) => laco.indexOf(t));
    expect(ordem[0]).toBeGreaterThan(0);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    // As medições julgam pelo ritmo da tela em que se joga.
    for (const t of ['medidorStreaming.ritmo = desempenho.ritmoDoLimite = ritmoEmUso();', '\n    ritmo: ritmoEmUso,', '\n    telaHz: () => ritmoDeQuadros.telaHz,', 'limiteQuadros.ritmo.fps === 30 ? ritmoDeQuadros.ritmo30 : ritmoDeQuadros.ritmo60']) expect(main).toContain(t);
  });

  it('os orçamentos em ms, leituras e bytes que valem o dobro em 30', () => {
    for (const [arquivo, ...trechos] of [
      ['agua_relevo_view', 'relogio() + orcamentoMs * ORCAMENTO.vezes'],
      ['cenario_vivo_view', 'relogio() + orcamentoMs * ORCAMENTO.vezes'],
      ['subida_adiantada', 'SUBIDA_POR_QUADRO_BYTES * ORCAMENTO.vezes'],
      ['sim/microfauna', '(this.defs.populacao.leituras_por_quadro ?? Infinity) * ORCAMENTO.vezes', 'LEITURAS_DA_FUGA * ORCAMENTO.vezes'],
      ['sim/som_ambiente', 'this.d.escuta.leituras * ORCAMENTO.vezes'],
      ['sombra_altura', 'PEDACOS_POR_QUADRO * DO_RITMO.vezes'],
      ['sombra_blocos', 'juntas.terminar(() => passos++ === 0 || agora() - t0 < orcamento * ORCAMENTO.vezes)'],
    ]) for (const t of trechos) expect(readFileSync(new URL(`../src/${arquivo}.ts`, import.meta.url), 'utf8'), arquivo).toContain(t);
  });
});

describe('DS45: quem lê o mundo aos poucos lê o dobro por quadro em 30', () => {
  const jog = { x: 40, z: 40, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false };
  afterEach(() => { ORCAMENTO.vezes = 1; });
  /** Em 30 (o dobro), metade dos quadros, e a mesma hora. */
  const metade = (quadros: () => number): void => {
    const um = quadros();
    ORCAMENTO.vezes = 2;
    const dois = quadros();
    expect(um).toBeGreaterThan(5);
    expect(dois).toBeLessThanOrEqual(Math.ceil(um / 2) + 1);
  };

  it('a escuta do rio', () => metade(() => {
    const e = new EscutaDoRio(audioJson.area as never, { cheia: 4, some: 30 } as never), antes = e.ouvida;
    let n = 0;
    for (; e.ouvida === antes && n < 500; n++) e.passo(0, 0, () => null);
    return n;
  }));

  it('as manchas do cenário', () => metade(() => {
    const cena = new CenarioVivo(42);
    let custa = 0, agora = 0, n = 0;
    const mundo = { prof: () => 0, bioma: () => { agora += custa; return 'planicie'; }, junco: () => null, tronco: () => null, altura: () => 0, relogio: () => agora };
    for (let i = 0; i < 90; i++) cena.passo(1 / 60, jog, { posicao: 0.3, noite: false }, mundo);
    const antes = cena.plantas;
    custa = 1;
    // Só os quadros que leram: até a primeira leitura há uma espera em segundos.
    for (let q = 0; cena.plantas === antes && q < 200; q++) {
      const t = agora;
      ORCAMENTO.voltasMs = 0;
      cena.passo(1 / 60, { ...jog, x: 540 }, { posicao: 0.3, noite: false }, mundo);
      if (agora > t) n++;
    }
    return n;
  }));

  it('os bichos pequenos', () => {
    const lidas = (vezes: number): number => {
      let n = 0;
      ORCAMENTO.vezes = vezes;
      new Microfauna(42).passo(1 / 60, { ...jog, x: 0, z: 0 } as never, { posicao: 0.3, noite: false, come: () => false } as never, { prof: () => 0, bioma: () => (n++, 'planicie'), junco: () => null, altura: () => 0 } as never, null);
      return n;
    };
    const uma = lidas(1);
    expect(uma).toBeGreaterThan(0);
    expect(lidas(2)).toBeGreaterThan(1.5 * uma);
  });
});

describe('DS45: as medições no ritmo escolhido', () => {
  const q = (ms: number) => ({ ms, trabalho_ms: 8, maior: 'vida', maior_ms: 5 });
  const nada = () => ({ fases: {}, faltam_chunks: 0, preparo: null });

  it('quadro perdido: em 30, o de 50 ms; o do próprio ritmo, em qualquer tela, não', () => {
    const conta = (ritmo: 60 | 30, ms: number[]): number => {
      const p = new Perdidos(RITMOS[ritmo]);
      for (const v of ms) p.quadro(q(v), nada);
      return p.resultado().perdidos;
    };
    expect(conta(60, [16.7, 33.3, 50])).toBe(2);
    expect(conta(30, [33.3, 34.5, 40, 41.7, 50])).toBe(1);
  });

  it('engasgo da corrida: o quadro de 50 ms conta em 30, e os de 33 não', () => {
    const qs = Array.from({ length: 60 }, (_, i) => q(i === 30 ? 50 : 33.4));
    expect(engasgosDaCorrida(qs, [], undefined, RITMOS[30])).toMatchObject({ engasgos: 1, limiar_ms: 45.1 });
    // Pela régua de 60, o quadro perdido sumia atrás de 1,6 vez a mediana.
    expect(engasgosDaCorrida(qs, []).engasgos).toBe(0);
  });

  it('segurou e caiu: contra 30, e a folga é a do quadro de 33 ms', () => {
    const firme = { media_ms: 33.4, p95_ms: 34.2 };
    expect(potencialDe([10], [8], firme, RITMOS[30])).toMatchObject({ fps: 100, folga_pct: 70, contradiz: null });
    // A medida diz 25, e a tela segurou 30: incerta.
    const incerta = potencialDe([10], [40], firme, RITMOS[30])!;
    expect(incerta).toMatchObject({ fps: 30, contradiz: 'segurou' });
    expect(corDaMeta(incerta, 75)).toBe('incerto');
    expect(potencialDe([10], [8], { media_ms: 42, p95_ms: 50 }, RITMOS[30])).toMatchObject({ fps: 30, contradiz: 'caiu' });
  });

  it('o quadro firme em qualquer tela é tela segura, com o tremor dos carimbos, e um quadro da tela a mais não é', () => {
    for (const hz of [60, 75, 90, 100, 120, 144]) {
      const r = new RitmoDeQuadros(), v = vaos(rodados(r, tela(hz, 30, 1))).slice(20).sort((a, b) => a - b);
      const na = { media_ms: v.reduce((a, b) => a + b) / v.length, p95_ms: v[Math.floor(v.length * 0.95)] };
      expect(potencialDe([10], [8], na, r.ritmo30)!.contradiz, `${hz} Hz`).toBeNull();
      const cai = na.media_ms + 1000 / hz;
      expect(potencialDe([20], [8], { media_ms: cai, p95_ms: cai }, r.ritmo30), `${hz} Hz`).toMatchObject({ fps: 30, contradiz: 'caiu' });
      expect(potencialDe([36], [8], { media_ms: cai, p95_ms: cai }, r.ritmo30)!.fps, `${hz} Hz`).toBeLessThan(30);
    }
  });

  it('em 60, um quadro a mais da tela é perdido e engasgo nas telas rápidas; na de 60 Hz a régua é a de sempre', () => {
    for (const [hz, n] of [[90, 1], [120, 2], [144, 2]]) {
      const r = new RitmoDeQuadros(), firme = (n * 1000) / hz, longo = ((n + 1) * 1000) / hz, p = new Perdidos(r.ritmo60);
      rodados(r, tela(hz, 5, 1), 60);
      for (const ms of [firme - 1, firme, firme + 1, longo - 1, longo]) p.quadro(q(ms), nada);
      expect(p.resultado().perdidos, `${hz} Hz`).toBe(2);
      expect(engasgosDaCorrida(Array.from({ length: 60 }, (_, i) => q(i === 30 ? longo : firme)), [], undefined, r.ritmo60).engasgos, `${hz} Hz`).toBe(1);
      expect(potencialDe([5], [5], { media_ms: firme, p95_ms: firme }, r.ritmo60)!.contradiz).toBeNull();
    }
    const r = new RitmoDeQuadros();
    rodados(r, tela(60, 5, 1), 60);
    expect(r.ritmo60).toEqual(RITMOS[60]);
  });

  it('o jogo que já começa pesado não passa por tela segura', () => {
    // O laço ocupado: o rAF só volta no quadro da tela depois do trabalho.
    for (const [hz, trabalho] of [[60, 36], [60, 45], [60, 60], [90, 38], [100, 45], [120, 40], [144, 36]]) {
      const r = new RitmoDeQuadros(), foram: number[] = [];
      for (let k = 0; k < hz * 20;) {
        const t = (k * 1000) / hz, rodou = r.libera(t, 30);
        if (rodou) foram.push(t);
        k += rodou ? Math.ceil((trabalho * hz) / 1000) : 1;
      }
      const ms = vaos(foram).at(-1)!, p = potencialDe([trabalho], [8], { media_ms: ms, p95_ms: ms }, r.ritmo30)!;
      expect(p.fps, `${hz} Hz, ${trabalho} ms`).toBeCloseTo(1000 / trabalho, 0);
      expect(p.contradiz).toBeNull();
    }
  });

  it('a troca de janela conta engasgo no ritmo em uso', () => {
    const m = new MedidorStreaming(), reg: Record<string, unknown> = {};
    m.ritmo = RITMOS[30];
    m.troca(reg);
    for (const ms of [33.4, 41.7, 50]) m.quadro(ms, false);
    expect(reg.pos).toMatchObject({ quadros: 3, engasgos: 1 });
  });

  it('a tela do resultado diz o ritmo medido', () => {
    const linhas = (limite: number | undefined, contradiz: 'segurou' | 'caiu'): string => linhasDoResultado({
      configuracao: limite && { limite_quadros: limite }, mais_caras: [], calor: null, energia: null, corrida: null, medidas: [],
      do_pior_ao_melhor: [{ estacao: 'x', rotulo: 'X', potencial: { ...potencialDe([10], [8])!, contradiz }, cor: 'verde', fps: 30, fps_1pc: 30, aviso: null }],
    } as never)[0].linhas[0];
    // A taxa da tela não é o ritmo em que se jogou.
    expect(readFileSync(new URL('../src/resultado_mapa_testes.ts', import.meta.url), 'utf8')).toContain('`melhor ritmo da tela: ${energia.tela_hz} Hz ·');
    expect(linhas(30, 'segurou')).toContain('X: 30 ou mais · MEDIDA INCERTA\n   a tela segurou 30,');
    expect(linhas(30, 'caiu')).toContain('caiu de 30');
    for (const l of [60, undefined]) expect(linhas(l, 'caiu')).toContain('caiu de 60');
  });
});

describe('DS45: a opção em ⚙', () => {
  function montar(guardado: string | null) {
    let clicar = (): void => {};
    const botao = { textContent: '', addEventListener: (_: string, f: () => void) => { clicar = f; } }, gravado: string[] = [], trocas: number[] = [];
    const opcao: LimiteDeQuadros = new LimiteDeQuadros(botao as never, guardado, (v) => gravado.push(v), () => trocas.push(opcao.ritmo.fps));
    return { botao, gravado, trocas, opcao, clicar: () => clicar() };
  }

  it('60 por padrão; só o 30 guardado volta em 30; cada toque troca, grava e avisa', () => {
    for (const g of [null, '60', '45', '']) expect(montar(g).opcao.ritmo).toBe(RITMOS[60]);
    const t = montar('30');
    expect([t.botao.textContent, t.opcao.ritmo.fps, t.gravado]).toEqual(['LIMITE DE QUADROS: 30', 30, []]);
    t.clicar();
    expect(t.botao.textContent).toBe('LIMITE DE QUADROS: 60');
    t.clicar();
    expect([t.gravado, t.trocas]).toEqual([['60', '30'], [60, 30]]);
  });

  it('o FPS REAL SEM LIMITE roda em 60 sem apagar a escolha', () => {
    const t = montar('30');
    expect([t.opcao.limite, montar(null).opcao.limite]).toEqual([30, 60]);
    t.opcao.ignorar();
    expect(t.opcao.limite).toBeNull();
    expect([t.opcao.ritmo.fps, t.botao.textContent, t.gravado]).toEqual([60, 'LIMITE DE QUADROS: 60', []]);
  });

  it('o AUTO das partículas recebe o limite em uso', () => {
    expect(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')).toContain('ajustarAuto(fpsReal, duracaoJanelaMs / 1000, limiteQuadros.ritmo.fps)');
  });

  it('o botão nasce em IMAGEM E DESEMPENHO, com o padrão', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html.slice(html.indexOf('id="grupoImagem"'), html.indexOf('id="grupoSom"'))).toContain('<button id="limiteQuadros">LIMITE DE QUADROS: 60</button>');
  });
});
