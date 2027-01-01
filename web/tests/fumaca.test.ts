import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { AMBIENTE_NEUTRO, Fogo } from '../src/sim/fogo';
import { Fumaca, LADO_FUMACA, PADRAO_FUMACA } from '../src/sim/fumaca';
import { PADRAO_FERE, Queimadura } from '../src/sim/queimadura';

const L = 48, DT = 1 / 30, PARADO = (): { x: number; y: number } => ({ x: 0, y: 0 });

/** Um campo com um foco aceso no meio, e a fumaça dele. */
function comFogo(origem: [number, number] = [0, 0], semente = 1): { fogo: Fogo; fumaca: Fumaca; correr: (s: number, vento?: typeof PARADO) => void } {
  const fogo = new Fogo(L, L, origem, semente, fogoJson);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) fogo.definirCelula({ x, y }, { capim: 1, arbusto: 0.15, arvore: 0, umidade: 0.15 });
  fogo.acender({ x: 24, y: 24 });
  const fumaca = new Fumaca(L, L, origem, fogoJson);
  return { fogo, fumaca, correr: (s, vento = PARADO) => { for (let t = 0; t < s; t += DT) { fogo.passo(DT, AMBIENTE_NEUTRO); fumaca.passo(DT, fogo, vento); } } };
}
const total = (f: Fumaca): number => f.densidade.reduce((s, d) => s + d, 0);
const centro = (f: Fumaca): { x: number; z: number } => {
  let x = 0, z = 0;
  f.densidade.forEach((d, i) => { x += d * (i % f.colunas); z += d * Math.floor(i / f.colunas); });
  return { x: (x / total(f) + f.origem[0] + 0.5) * LADO_FUMACA, z: (z / total(f) + f.origem[1] + 0.5) * LADO_FUMACA };
};

describe('a fumaça do fogo', () => {
  it('o JSON e a reserva são os mesmos números', () => {
    expect(fogoJson.fumaca).toEqual(PADRAO_FUMACA.fumaca);
    expect(fogoJson.fere).toEqual(PADRAO_FERE.fere);
  });

  it.each([1, 7, 42])('nasce das chamas, e o fogo pequeno já esconde quem está em cima dele (semente %i)', (s) => {
    const { fumaca, correr } = comFogo([-64, 16], s);
    expect(fumaca.em(-64 + 24.5, 16 + 24.5)).toBe(0);
    expect(fumaca.tem).toBe(false);
    correr(45);
    expect(fumaca.tem).toBe(true);
    expect(fumaca.em(-64 + 24.5, 16 + 24.5)).toBeGreaterThan(0.5);
    expect(fumaca.em(-64 + 4, 16 + 4)).toBe(0);
  });

  it('sem fogo não há fumaça, e a que ficou se desfaz sozinha', () => {
    const { fogo, fumaca, correr } = comFogo();
    correr(45);
    const antes = total(fumaca);
    for (const i of [...fogo.quentes()]) fogo.removerCombustivel({ x: i % L, y: Math.floor(i / L) });
    correr(9);
    expect(total(fumaca) / antes).toBeCloseTo(Math.exp(-1), 1);
    correr(90);
    expect([total(fumaca), fumaca.em(24.5, 24.5), fumaca.tem]).toEqual([0, 0, false]);
  });

  it('o vento a leva para o lado dele, sem criar nem perder no caminho', () => {
    const a = comFogo(), b = comFogo();
    a.correr(20);
    b.correr(20);
    for (const { fogo } of [a, b]) for (const i of [...fogo.quentes()]) fogo.removerCombustivel({ x: i % L, y: Math.floor(i / L) });
    const de = centro(a.fumaca);
    a.correr(2, () => ({ x: 0.6, y: -0.3 }));
    b.correr(2);
    const ate = centro(a.fumaca);
    expect(ate.x - de.x).toBeCloseTo(0.6 * fogoJson.fumaca.leva_ms * 2, 0);
    expect(ate.z - de.z).toBeCloseTo(-0.3 * fogoJson.fumaca.leva_ms * 2, 0);
    expect(total(a.fumaca)).toBeCloseTo(total(b.fumaca), 1);
  });

  it('no vento mais forte que há ela continua positiva e finita, e sai pela borda', () => {
    const { fumaca, correr } = comFogo();
    correr(20);
    correr(20, () => ({ x: 9, y: 9 }));
    expect(fumaca.densidade.every((d) => d >= 0 && Number.isFinite(d))).toBe(true);
    correr(300, () => ({ x: 9, y: 9 }));
    expect(total(fumaca)).toBe(0);
  });

  it('na troca de janela fica no mesmo lugar do mundo', () => {
    const { fumaca, correr } = comFogo();
    correr(45);
    const pontos = [[24.5, 24.5], [22, 25], [27.3, 21.1]] as const, antes = pontos.map(([x, z]) => fumaca.em(x, z));
    fumaca.mudarPara([16, -8]);
    expect(pontos.map(([x, z]) => fumaca.em(x, z))).toEqual(antes);
    fumaca.mudarPara([400, 0]);
    expect(total(fumaca)).toBe(0);
  });

  it('espanta de todo lugar enfumaçado, uma vez a cada rodízio, com o ponto do lado mais denso', () => {
    const { fumaca, correr } = comFogo();
    const sustos: { x: number; z: number }[] = [], ouvir = (s: number): number => { sustos.length = 0; for (let t = 0; t < s; t += DT) fumaca.sustos(DT, (x, z) => sustos.push({ x, z })); return sustos.length; };
    expect(ouvir(3)).toBe(0);
    correr(45);
    const n = ouvir(3);
    expect(n).toBeGreaterThan(0);
    expect(new Set(sustos.map((p) => `${p.x},${p.z}`)).size).toBeGreaterThanOrEqual(n - 1);
    for (const p of sustos) expect(Math.hypot(p.x - 24.5, p.z - 24.5)).toBeLessThan(8);
    // Fugir do ponto é ir para o ar mais limpo.
    const beira = sustos.find((p) => Math.hypot(p.x - 24.5, p.z - 24.5) > 1)!;
    expect(fumaca.em(beira.x, beira.z)).toBeGreaterThanOrEqual(fogoJson.fumaca.espanta);
  });

  it('depois de um quadro muito longo ela não corre atrás, nem espanta tudo de uma vez', () => {
    const longo = comFogo(), curto = comFogo();
    for (const { correr } of [longo, curto]) correr(45);
    longo.fumaca.passo(60, longo.fogo, PARADO);
    curto.fumaca.passo(1, curto.fogo, PARADO);
    expect(longo.fumaca.densidade).toEqual(curto.fumaca.densidade);
    const conta = (dt: number, vezes: number): number => { let n = 0; for (let k = 0; k < vezes; k++) longo.fumaca.sustos(dt, () => n++); return n; };
    // O rodízio inteiro em quadros curtos fala de todos os pedaços; um quadro de 3 s, só da parte dele.
    const todos = conta(0.05, 60);
    expect(todos).toBeGreaterThan(3);
    for (let k = 0; k < 60; k++) expect(conta(3, 1)).toBeLessThan(todos);
    expect(conta(3, 60)).toBeLessThanOrEqual(todos + 1);
  });

  it('repete igual', () => {
    const [a, b] = [comFogo(), comFogo()];
    for (const { correr } of [a, b]) correr(30, () => ({ x: 0.2, y: 0.1 }));
    expect(a.fumaca.densidade).toEqual(b.fumaca.densidade);
  });
});

describe('este corpo está sendo queimado?', () => {
  const emChama = (x: number): boolean => x >= 10, q = (): Queimadura => new Queimadura(fogoJson);

  it('a chama fere quem está nela, menos quem está no alto ou carrega o elemento fogo', () => {
    expect(q().fere({ x: 12, z: 0 }, emChama)).toBe(true);
    expect(q().fere({ x: 5, z: 0 }, emChama)).toBe(false);
    expect(q().fere({ x: 12, z: 0, alto: 1.5 }, emChama)).toBe(false);
    expect(q().fere({ x: 12, z: 0, elemento: 'fogo' }, emChama)).toBe(false);
    expect(q().fere({ x: 12, z: 0, elemento: 'água' }, emChama)).toBe(true);
  });

  it('o impacto do tiro queima em volta por um tempo, e depois esfria', () => {
    const Q = q(), { impacto_m, impacto_s } = fogoJson.fere;
    Q.impacto(0, 0);
    expect([Q.fere({ x: impacto_m - 0.1, z: 0 }, emChama), Q.fere({ x: impacto_m + 0.1, z: 0 }, emChama)]).toEqual([true, false]);
    expect(Q.fere({ x: 0, z: 0, elemento: 'fogo' }, emChama)).toBe(false);
    Q.passo(impacto_s - 0.1);
    expect(Q.fere({ x: 0, z: 0 }, emChama)).toBe(true);
    Q.passo(0.2);
    expect(Q.fere({ x: 0, z: 0 }, emChama)).toBe(false);
  });
});
