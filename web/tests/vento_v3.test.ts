/**
 * V3 (operador, 2026-12-14), partes 1 e 2:
 * - a brisa um pouco mais forte nas plantas pequenas, sem mudar a forma do
 *   V2c (rápida e curta na grama, pendular lenta no alto);
 * - a grama baixa abre na passagem como a alta (V1), na proporção dela, e o
 *   caminho fica aberto pelo MESMO tempo de antes (medido com a superfície de
 *   verdade: carimbo da pata, meia-vida da pegada e relógio do jogo).
 */
import { describe, expect, it } from 'vitest';
import superficieJson from '../src/data/superficie.json';
import calendarioJson from '../src/data/calendario.json';
import { Superficie, type SuperficieConfig } from '../src/sim/superficie';
import type { EstadoClima } from '../src/sim/clima';
import { Passagem, PASSAGEM_VIDA } from '../src/sim/passagem';
import {
  BRISA_AMORTECE,
  BRISA_GANHO,
  BRISA_GANHO_EXPOENTE,
  BRISA_PERIODO_REF,
  leiDaAltura,
  picoDaResposta,
} from '../src/sim/resposta_altura';
import {
  ABRE_TRILHA,
  DESLOCA_TRILHA,
  GLSL_TRILHA_BAIXA,
  aberturaBaixa,
  aberturaDaPegada,
  descidaDaPonta,
  empurraoBaixo,
  pontaDaTrilha,
} from '../src/sim/trilha_baixa';
import { ABRE_PASSAGEM } from '../src/grama_view';

describe('V3 — a brisa um pouco mais forte nas plantas pequenas', () => {
  /** A amplitude do V2c (0,8·√h, entre 0,3 e 2). */
  const antes = (h: number) => 0.8 * Math.min(2, Math.max(0.3, Math.sqrt(h)));

  it('a grama e as flores ganham ~1,3–1,7×; de ~2 u para cima fica como estava', () => {
    for (const h of [0.15, 0.2, 0.3, 0.4]) {
      const g = leiDaAltura(h).amplitude / antes(h);
      expect(g, `h ${h}`).toBeGreaterThan(1.3);
      expect(g, `h ${h}`).toBeLessThan(1.7);
    }
    // Ligeiramente: o ganho cai com a altura e não volta ao exagero do V2.
    let anterior = Infinity;
    for (const h of [0.2, 0.4, 0.7, 1.2, 1.65, 2.0]) {
      const g = leiDaAltura(h).amplitude / antes(h);
      expect(g).toBeLessThan(anterior);
      anterior = g;
    }
    for (const h of [2.0, 2.6, 3.0]) {
      expect(Math.abs(leiDaAltura(h).amplitude / antes(h) - 1), `h ${h}`).toBeLessThan(0.08);
    }
    expect(BRISA_GANHO).toBeGreaterThan(0.8);
    expect(BRISA_GANHO_EXPOENTE).toBeLessThan(0.5);
  });

  it('a forma do V2c fica: período e amortecimento iguais, a grama ainda curta', () => {
    for (const h of [0.2, 0.4, 1.2, 3]) {
      const l = leiDaAltura(h);
      expect(l.periodo).toBeCloseTo(Math.min(3.5, Math.max(0.3, BRISA_PERIODO_REF * Math.sqrt(h))), 9);
      expect(l.tau).toBeCloseTo(Math.min(3, Math.max(0.15, BRISA_AMORTECE * h)), 9);
    }
    expect(BRISA_PERIODO_REF).toBe(0.9);
    expect(BRISA_AMORTECE).toBe(1.2);
    // A ponta da alta ainda anda bem mais que a da baixa no mesmo sopro.
    expect(picoDaResposta(1.6) * 1.6).toBeGreaterThan(3 * picoDaResposta(0.4) * 0.4);
  });
});

// --- parte 2 ---------------------------------------------------------------

const CFG = superficieJson as unknown as SuperficieConfig;
const ORIGEM = (superficieJson as unknown as { origem: { x0: number; z0: number } }).origem;
const CALOR = { nuvens: 0, precipitacao: 0, vento: 0, neblina: 0, temperatura: 18, chuva: 0, neve: 0 } as EstadoClima;
/** Segundos de jogo por segundo real (1 h de jogo = `segundos_reais_por_dia`/24 s). */
const JOGO_POR_REAL = 86400 / (calendarioJson as { escala: { segundos_reais_por_dia: number } }).escala.segundos_reais_por_dia;
/** O passo entre dois carimbos da pata (`main.ts`, CARIMBO_PISADA). */
const CARIMBO = 0.3;
const PASSO_FORA = 0.35;

interface Curvas {
  antes: number[];
  depois: number[];
  dt: number;
}

/**
 * Uma passada reta do animal (velocidade `v` u/s, rumo `ang`) pela grama, com
 * a superfície e a passagem de verdade; mede no ponto a `lado` u do eixo, no
 * meio do caminho, o deslocamento da ponta de uma grama de `h` u: antes (a
 * dobra pela pegada) e depois (V3: passagem + pegada segurando).
 */
function passada(v: number, ang: number, lado: number, h: number, total = 70): Curvas {
  const n = 16;
  const mapa = { largura: n, altura: n, celulas: Array.from({ length: n }, () => ','.repeat(n)) };
  const sup = new Superficie(CFG, mapa);
  const x0 = ORIGEM.x0 + n / 2;
  const z0 = ORIGEM.z0 + n / 2;
  const ux = Math.cos(ang);
  const uz = Math.sin(ang);
  const comp = 6;
  const px = x0 - uz * lado;
  const pz = z0 + ux * lado;
  const pas = new Passagem();
  const dt = 1 / 60;
  let andado = 0;
  let ultimo = -Infinity;
  let acc = 0;
  const antes: number[] = [];
  const depois: number[] = [];
  for (let t = 0; t < total; t += dt) {
    const s = Math.min(comp, v * t) - comp / 2;
    const anda = v * t < comp;
    const ax = x0 + ux * s;
    const az = z0 + uz * s;
    if (anda) {
      andado = v * t;
      if (andado - ultimo >= CARIMBO) {
        sup.pisar(ax, az);
        ultimo = andado;
      }
    }
    // Fim do caminho: o animal sai (pula para fora), a memória envelhece.
    pas.atualizar(t, ax, az, anda);
    acc += dt;
    if (acc >= 1 / 30) {
      sup.passo(acc * JOGO_POR_REAL, CALOR, 0);
      acc = 0;
    }
    const a = pegadaEm(sup, px, pz);
    const ax2 = pegadaEm(sup, px - PASSO_FORA, pz) - a;
    const az2 = pegadaEm(sup, px, pz - PASSO_FORA) - a;
    const l = Math.hypot(ax2, az2);
    const fora: [number, number] = l > 1e-6 ? [ax2 / l, az2 / l] : [1, 0];
    antes.push(pontaDaTrilha(a, h));
    const e = empurraoBaixo(pas.empurraoEm(px, pz), fora, a, h);
    depois.push(Math.hypot(e[0], e[1]));
  }
  return { antes, depois, dt };
}

/** A pegada no ponto como a GPU a lê (bilinear entre os centros dos texels). */
function pegadaEm(sup: Superficie, x: number, z: number): number {
  const res = CFG.resolucao ?? 2;
  const fx = (x - ORIGEM.x0) * res - 0.5;
  const fz = (z - ORIGEM.z0) * res - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const em = (a: number, b: number) => sup.amostrar(ORIGEM.x0 + (a + 0.5) / res, ORIGEM.z0 + (b + 0.5) / res).pegada;
  const a0 = em(i, j) * (1 - tx) + em(i + 1, j) * tx;
  const a1 = em(i, j + 1) * (1 - tx) + em(i + 1, j + 1) * tx;
  return a0 * (1 - tz) + a1 * tz;
}

/** O último instante (s) em que a curva passa de `frac` do máximo de referência. */
function abertoAte(c: number[], ref: number, frac: number, dt: number): number {
  let ultimo = 0;
  c.forEach((v, i) => {
    if (v > frac * ref) ultimo = i * dt;
  });
  return ultimo;
}

describe('V3 — a grama baixa abre como a alta e fica aberta o mesmo tempo', () => {
  it('o caminho fica aberto pelo MESMO tempo de antes (velocidades, rumos, alturas)', () => {
    const casos: [number, number, number, number][] = [
      [0.875, 0.3, 0, 0.3],
      [3.4, 1.9, 0.15, 0.4],
      [5.8, 4.1, 0.3, 0.2],
      [3.4, 5.5, 0, 0.42],
    ];
    const tempos: string[] = [];
    for (const [v, ang, lado, h] of casos) {
      const c = passada(v, ang, lado, h);
      const ref = Math.max(...c.antes);
      expect(ref, `v ${v}`).toBeGreaterThan(0.01);
      // (Acima de ~90% a diferença é o balanço curto da mola na hora da
      // passada, de propósito; o que conta é quando o caminho FECHA.)
      for (const frac of [0.1, 0.25, 0.5]) {
        const t0 = abertoAte(c.antes, ref, frac, c.dt);
        const t1 = abertoAte(c.depois, ref, frac, c.dt);
        expect(Math.abs(t1 - t0), `v ${v} lado ${lado} h ${h} frac ${frac}: ${t0} → ${t1}`).toBeLessThan(0.05);
      }
      // Hoje (1×): metade aberto ~4–13 s e fechado (10%) em ~11–22 s.
      const meio = abertoAte(c.antes, ref, 0.5, c.dt) - 6 / v;
      const fecha = abertoAte(c.antes, ref, 0.1, c.dt) - 6 / v;
      expect(meio).toBeGreaterThan(3);
      expect(meio).toBeLessThan(15);
      expect(fecha).toBeGreaterThan(10);
      expect(fecha).toBeLessThan(25);
      tempos.push(`v ${v} lado ${lado} h ${h}: inteiro ${(abertoAte(c.antes, ref, 0.9, c.dt) - 6 / v).toFixed(1)} metade ${meio.toFixed(1)} 10% ${(abertoAte(c.antes, ref, 0.1, c.dt) - 6 / v).toFixed(1)} pico ${ref.toFixed(3)}`);
      // Depois que a mola da passagem solta, é exatamente a trilha de antes.
      const solta = Math.ceil((6 / v + PASSAGEM_VIDA + 0.1) / c.dt);
      for (let i = solta; i < c.antes.length; i += 30) expect(c.depois[i]).toBeCloseTo(c.antes[i], 9);
    }
    // Medido (1×, 2026-12-14): metade aberto ~4–13 s e fechado (10%) em
    // ~11–22 s depois da passada — antes e depois do V3.
    void tempos;
  });

  it('abre ANTES do carimbo da pata, pelo corpo, e sem o tranco do carimbo', () => {
    const c = passada(3.4, 0.7, 0.2, 0.35, 8);
    const ref = Math.max(...c.antes);
    // O primeiro instante aberto (> 30%): o novo abre antes do antigo.
    const primeiro = (x: number[]) => x.findIndex((v) => v > 0.3 * ref) * c.dt;
    expect(primeiro(c.depois)).toBeLessThan(primeiro(c.antes));
    // O maior salto de um quadro: o giro pela pegada pulava a cada carimbo.
    const salto = (x: number[]) => Math.max(...x.slice(1).map((v, i) => Math.abs(v - x[i])));
    expect(salto(c.depois)).toBeLessThan(0.75 * salto(c.antes));
    // A volta da mola: um balanço curto (cai abaixo do que a pegada segura e volta).
    const fim = Math.round((6 / 3.4 + PASSAGEM_VIDA + 0.2) / c.dt);
    const trecho = c.depois.slice(Math.round((6 / 3.4 - 1) / c.dt), fim);
    expect(Math.min(...trecho)).toBeLessThan(0.95 * c.antes[fim]);
  });

  it('na proporção da grama baixa: abre até o que a trilha dava, sem passar da alta', () => {
    let ant = 0;
    for (const h of [0.15, 0.2, 0.3, 0.4, 0.45]) {
      const ab = aberturaBaixa(h);
      expect(ab).toBeGreaterThan(ant);
      expect(ab).toBeLessThanOrEqual(DESLOCA_TRILHA + 1e-9);
      expect(ab).toBeLessThanOrEqual(ABRE_PASSAGEM.capim);
      expect(ab).toBeCloseTo(pontaDaTrilha(1, h), 9);
      ant = ab;
    }
    // A mola sozinha abre o mesmo que a trilha inteira; a pegada não soma por cima.
    expect(Math.hypot(...empurraoBaixo([1, 0], [0, 1], 1, 0.3))).toBeCloseTo(aberturaBaixa(0.3), 9);
    expect(Math.hypot(...empurraoBaixo([0, 0], [0, 1], 1, 0.3))).toBeCloseTo(aberturaBaixa(0.3), 9);
    // A rampa da pegada é a de antes e a lâmina mantém o comprimento.
    expect(aberturaDaPegada(ABRE_TRILHA[0])).toBe(0);
    expect(aberturaDaPegada(ABRE_TRILHA[1])).toBe(1);
    expect(descidaDaPonta(0.2, 0.4) ** 2 + 0.25).toBeCloseTo(1, 9);
  });

  it('o shader da cerda e do cartão usa a mesma conta (e não gira mais a lâmina)', () => {
    expect(GLSL_TRILHA_BAIXA).toContain('vec2 empurraBaixo(vec2 passa, vec2 fora, float k, float h, float abre)');
    expect(GLSL_TRILHA_BAIXA).toContain('(1.0 - min(1.0, length(passa)))');
    expect(GLSL_TRILHA_BAIXA).toContain(`${DESLOCA_TRILHA.toFixed(3)} / max(h, 1e-3)`);
    // (O vegetacao.test confere que a cerda e o cartão chamam `empurraBaixo`
    // e não têm mais a dobra pela base.)
  });
});
