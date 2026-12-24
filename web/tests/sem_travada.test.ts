/**
 * DO1: nada caro no quadro. Os bichos e as plantas do cenário vivo leem o chão
 * em volta dela, e a primeira leitura num lugar sem bacias traça os rios dali
 * (~90 ms no Node, ~200 ms no celular): eles esperam as do Worker
 * (`MundoMicro.entorno`), e nenhuma bacia é descrita na thread principal.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CenarioVivo, DEFS_CENA } from '../src/sim/cenario_vivo';
import { ESPERA_BACIAS_S, EsperaBacias } from '../src/sim/espera_bacias';
import { MARGEM_BACIAS, relvaDaJanela, relvaEm } from '../src/sim/mapa/estatico_janela';
import { climaEm, mataEm } from '../src/sim/mapa/beira_plantas';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { baciasProntas, instalarBacias, trocarMemoriaHidro, type Bacia, type MemoriaHidro } from '../src/sim/mapa/hidrografia';
import { biomaNaJanela, biomaNoPonto } from '../src/sim/flora_f2';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural, baciasDoRelevo } from '../src/sim/mapa/relevo';
import { Microfauna, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';

const L = 80;
/** Janelas longe umas das outras, por semente: a regra, não uma coordenada. */
const LUGARES: Array<[number, number, number]> = [[42, -16, 144], [7, 1040, -608], [1691292606, -2064, 336]];

/** As bacias que o Worker manda com a janela, descritas noutra memória. */
function doWorker(semente: number, ox: number, oz: number): Bacia[] {
  const antes = trocarMemoriaHidro();
  const lista = structuredClone(baciasDoRelevo(ox - MARGEM_BACIAS, oz - MARGEM_BACIAS, ox + L + MARGEM_BACIAS, oz + L + MARGEM_BACIAS, semente));
  trocarMemoriaHidro(antes);
  return lista;
}

function descritas(): number {
  const m = trocarMemoriaHidro();
  trocarMemoriaHidro(m);
  let n = 0;
  for (const c of m.caches.values()) n += c.size;
  return n;
}

let fora: MemoriaHidro;
beforeEach(() => { fora = trocarMemoriaHidro(); });
afterEach(() => { trocarMemoriaHidro(fora); });

describe('o cenário vivo lê aos poucos', () => {
  const jog: JogadorMicro = { x: 40, z: 40, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false };

  it('onde ler uma célula custa caro, as manchas se leem por `ms_por_quadro` em cada quadro, e até a última ficam as plantas de antes; onde é barato, num quadro só', () => {
    const cena = new CenarioVivo(42), M = DEFS_CENA.manchas, porQuadro = Math.ceil(M.ms_por_quadro);
    // Cada leitura do bioma leva `custa` ms.
    let biomas = 0, custa = 0, agora = 0;
    const mundo = { prof: () => 0, bioma: () => { biomas++; agora += custa; return 'planicie'; }, junco: () => null, tronco: () => null, altura: () => 0, relogio: () => agora };
    const passo = (x: number): void => cena.passo(1 / 60, { ...jog, x }, { posicao: 0.3, noite: false }, mundo);
    passo(40);
    const antes = cena.plantas;
    expect(antes.length).toBeGreaterThan(0);
    for (let i = 0; i < 90; i++) passo(40);
    custa = 1;
    // Longe: o anel inteiro é novo.
    let quadros = 0;
    for (; cena.plantas === antes && quadros < 200; quadros++) {
      biomas = 0;
      passo(540);
      if (cena.plantas === antes) expect(biomas).toBeLessThanOrEqual(3 * porQuadro);
    }
    expect(quadros).toBeGreaterThan(20);
    expect(quadros).toBeLessThan(120);
    expect(cena.plantas.every((p) => Math.abs(p.x - 540) < 45)).toBe(true);
  });

  it.each([42, 7])('semente %i: o bioma da janela é o que se leria a frio, na montanha e fora dela', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), c = (v: number): number => Math.floor(v / 16) * 16;
    for (const [ox, oz] of [[c(m.x + 60), c(m.z)], [c(m.x + 700), c(m.z)]]) {
      const mapa = gerarJanela(ox, oz, s);
      for (let k = -6; k < L + 6; k += 9) for (let i = -6; i < L + 6; i += 9) expect(biomaNaJanela(mapa, ox + i + 0.4, oz + k + 0.7), `${i},${k}`).toBe(biomaNoPonto(ox + i, oz + k, s));
    }
  });

  it.each([42, 7])('semente %i: a relva que o Worker manda é a grama da montanha, também na faixa nova da janela seguinte', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), z = Math.floor(m.z), alturas = { largura: 24, altura: 24, semente: s };
    const vistas = new Set<number>();
    for (const x of [Math.floor(m.x) + 60, Math.floor(m.x) + 76]) {
      const janela = { ...alturas, origem: [x, z] as [number, number] }, relva = relvaDaJanela(janela)!;
      for (let k = 0.25; k < 24; k += 1.5) for (let i = 0.25; i < 24; i += 1.5) {
        const g = coberturaDaMontanha(x + i, z + k, s, (a, b) => alturaProcedural(a, b, s)).grama;
        expect(relvaEm(relva, janela, x + i, z + k), `${i},${k}`).toBeCloseTo(g, 2);
        vistas.add(Math.round(g));
      }
      expect(relvaEm(relva, janela, x - 1, z)).toBeNull();
    }
    expect([...vistas].sort()).toEqual([0, 1]);
    // O atalho de `mataEm` pela secura do alto não muda a conta.
    const matas = Array.from({ length: 300 }, (_, i) => [m.x + (i * 37) % 560, m.z + (i * 91) % 400] as const).map(([x, y]) => [mataEm(x, y, s), climaEm(x, y, s).mata]);
    for (const [a, b] of matas) expect(a).toBe(b);
    expect(matas.some(([a]) => a === 0) && matas.some(([a]) => a > 0)).toBe(true);
    // Longe da montanha não há o que mandar.
    expect(relvaDaJanela({ ...alturas, origem: [Math.floor(m.x) + 5000, z] })).toBeUndefined();
  });
});

describe.each(LUGARES)('DO1 — sem bacia no quadro (semente %i, janela %i, %i)', (semente, ox, oz) => {
  const jog: JogadorMicro = { x: ox + 40, z: oz + 40, movendo: true, correndo: true, noAr: false, nadando: false, escondida: false };
  const espera = new EsperaBacias();
  let leituras = 0;
  const mundo: MundoMicro = {
    prof: (x, z) => { leituras++; return Math.max(0, aguaComBordaEm(x, z, semente).borda); },
    bioma: () => 'planicie',
    junco: () => null,
    entorno: (x, z, raio) => espera.pronto(x, z, raio, semente),
  };

  it('bichos e plantas esperam, sem ler nada; com as bacias do Worker nascem, sem descrever nenhuma', () => {
    const micro = new Microfauna(semente);
    const cena = new CenarioVivo(semente);
    const passo = (): void => {
      espera.quadro(1 / 60);
      micro.passo(1 / 60, jog, { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false }, mundo, null);
      cena.passo(1 / 60, jog, { posicao: 0.3, noite: false }, { ...mundo, tronco: () => null, altura: () => 0 });
    };
    for (let i = 0; i < 90; i++) passo();
    expect(leituras).toBe(0);
    expect(descritas()).toBe(0);
    expect(cena.plantas.length).toBe(0);

    instalarBacias(semente, doWorker(semente, ox, oz));
    const n = descritas();
    // Em todo o miolo da janela (perto da borda ela já foi trocada), a espera acaba.
    for (const [dx, dz] of [[24, 24], [56, 24], [24, 56], [56, 56]]) expect(espera.pronto(ox + dx, oz + dz, 40, semente)).toBe(true);
    for (let i = 0; i < 90; i++) passo();
    expect(leituras).toBeGreaterThan(0);
    expect(cena.plantas.length).toBeGreaterThan(0);
    expect(descritas()).toBe(n);
  });

  it('baciasProntas só olha, e responde pelo retângulo inteiro com o anel em volta', () => {
    expect(baciasProntas(ox, oz, ox + L, oz + L, semente)).toBe(false);
    expect(descritas()).toBe(0);
    const lista = doWorker(semente, ox, oz);
    instalarBacias(semente, lista.slice(1));
    const n = descritas();
    expect(baciasProntas(ox - MARGEM_BACIAS, oz - MARGEM_BACIAS, ox + L + MARGEM_BACIAS, oz + L + MARGEM_BACIAS, semente)).toBe(false);
    instalarBacias(semente, lista);
    expect(baciasProntas(ox - MARGEM_BACIAS, oz - MARGEM_BACIAS, ox + L + MARGEM_BACIAS, oz + L + MARGEM_BACIAS, semente)).toBe(true);
    expect(descritas()).toBe(n + 1);
    expect(baciasProntas(ox + 5000, oz, ox + 5010, oz + 10, semente)).toBe(false);
  });
});

it('DO1: sem as bacias a espera acaba em ESPERA_BACIAS_S, uma vez só até elas chegarem', () => {
  const e = new EsperaBacias();
  const quadros = (s: number): boolean => {
    let ok = false;
    for (let t = 0; t < s; t += 0.1) { e.quadro(0.1); ok = e.pronto(0, 0, 10, 99); }
    return ok;
  };
  expect(quadros(ESPERA_BACIAS_S - 0.5)).toBe(false);
  expect(quadros(1)).toBe(true);
  // Esgotada, o anel de cada segundo sai na hora: a espera não recomeça.
  for (let i = 0; i < 20; i++) e.quadro(0.1);
  expect(e.pronto(0, 0, 10, 99)).toBe(true);
  // As bacias chegaram: a próxima falta conta do zero.
  instalarBacias(99, doWorker(99, 0, 0));
  e.quadro(0.1);
  expect(e.pronto(40, 40, 10, 99)).toBe(true);
  e.quadro(0.1);
  expect(e.pronto(9000, 0, 10, 99)).toBe(false);
});
