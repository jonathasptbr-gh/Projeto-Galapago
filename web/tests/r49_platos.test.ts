import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CenarioVivo, DEFS_CENA, tipoDeMancha } from '../src/sim/cenario_vivo';
import { especieF2DaCelula } from '../src/sim/flora_f2';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { biomaDaMoita } from '../src/sim/mapa/flora_montanha';
import { MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm } from '../src/sim/mapa/montanha_pedra';
import { ANDARES, jardimEm, jardinsDaMontanha, moitasNoPlato, type Andar } from '../src/sim/mapa/platos_montanha';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, ESPECIES_MICRO, Microfauna, habitatEm, sorteioDaCelula, type EspecieMicro } from '../src/sim/microfauna';
import { urzeDaCelula } from '../src/sim/urze';
import { floraDoJogo } from './apoio/flora';

/** R49: os platôs da trama têm plantas e bichos diferentes conforme a altura. */
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = false; });

/** Cada célula em volta de um jardim, até `r` u do meio. */
const emVolta = (j: { x: number; z: number }, r: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.hypot(a, b) <= r) out.push([Math.floor(j.x) + a, Math.floor(j.z) + b]);
  return out;
};

describe.each([42, 7, 5, 103])('semente %i', (s) => {
  it('os platôs se espalham pela subida, e quem sobe passa por jardins de mais de um andar', () => {
    const jardins = jardinsDaMontanha(s);
    expect(jardins.length).toBeGreaterThanOrEqual(8);
    expect(new Set(jardins.map((j) => j.andar)).size).toBeGreaterThanOrEqual(2);
    // Do mais baixo ao mais alto, o andar só sobe.
    const ordem = [...jardins].sort((a, b) => somaDaMontanha(a.x, a.z, s) - somaDaMontanha(b.x, b.z, s)).map((j) => ANDARES.indexOf(j.andar));
    expect(ordem).toEqual([...ordem].sort());
    for (const j of jardins) expect(jardimEm(j.x, j.z, s)?.andar).toBe(j.andar);
    const m = primeiraMontanha(s);
    expect(jardimEm(m.x + 2000, m.z, s)).toBeNull();
  });

  it('o urzal é um tapete de urze, a moita fica em volta, e no meio da trilha não nasce nenhuma', () => {
    const urzes = (andar: Andar): number => {
      const js = jardinsDaMontanha(s).filter((j) => j.andar === andar), c = js.flatMap((j) => emVolta(j, 7));
      return c.length ? c.filter(([x, z]) => urzeDaCelula(x, z, 'montanha', s)).length / c.length : 0;
    };
    // Sem o platô, a faixa do meio da montanha já dá até um terço.
    expect(urzes('urzal')).toBeGreaterThan(0.42);
    expect(urzes('campina')).toBeLessThan(0.25);
    let com = 0, sem = 0;
    for (const j of jardinsDaMontanha(s).filter((o) => o.andar !== 'almofada')) for (const [x, z] of emVolta(j, 12)) {
      const vezes = moitasNoPlato(x, z, s), bioma = biomaDaMoita('planicie', x, z, s);
      if (caminhoEm(x, z, s, LONGE_DO_RELEVO).meio < 2 && jardimEm(x, z, s)) expect(vezes).toBe(0);
      com += Number(!!especieF2DaCelula(x, z, bioma, s, vezes));
      sem += Number(!!especieF2DaCelula(x, z, bioma, s));
    }
    expect(com).toBeGreaterThan(1.5 * sem);
  });
});

it('cada andar tem as suas flores e a sua parte de bichos, e nenhum bicho some', () => {
  const flores = ANDARES.map((a) => tipoDeMancha(a, 1, DEFS_CENA)!.flores[0]);
  expect(new Set(flores).size).toBe(ANDARES.length);
  for (const f of ANDARES.flatMap((a) => [0, 1, 2, 3].flatMap((e) => tipoDeMancha(a, e, DEFS_CENA)!.flores))) expect(DEFS_CENA.flores[f]).toBeDefined();
  const parte = (andar: Andar): Record<EspecieMicro, number> => {
    const n = Object.fromEntries(ESPECIES_MICRO.map((e) => [e, 0])) as Record<EspecieMicro, number>;
    for (let i = 0; i < 4000; i++) { const e = sorteioDaCelula((i + 0.5) / 4000, 'campo', 1, false, DEFS_MICRO, andar); if (e) n[e]++; }
    return n;
  };
  const [campina, urzal, almofada] = ANDARES.map(parte);
  expect(campina.cigarra).toBeGreaterThan(2 * urzal.cigarra);
  expect(urzal.rato).toBeGreaterThan(2 * campina.rato);
  expect(almofada.passaro).toBeGreaterThan(2 * campina.passaro);
  for (const p of [campina, urzal, almofada]) for (const e of ['insetos', 'cigarra', 'rato', 'passaro'] as const) expect(p[e]).toBeGreaterThan(0);
});

it('a flor do platô chama borboleta, e a enterrada na neve não', () => {
  const borboletas = (andar: Andar, neve: number): number => {
    const c = new CenarioVivo(3);
    c.refazer(0, 0, { prof: () => 0, bioma: () => 'montanha', junco: () => null, tronco: () => null, coberta: () => true, andar: () => andar, neve: () => neve }, { posicao: 0, noite: false });
    return [...c.seres.values()].filter((s) => s.esp === 'borboleta').length;
  };
  for (const a of ANDARES) expect(borboletas(a, 0)).toBeGreaterThan(0);
  expect(borboletas('almofada', 0.85)).toBe(0);
});

it('quem planta e quem povoa perguntam ao platô: nenhuma moita no eixo, flor e bicho do andar', () => {
  const s = 42, resumo = resumoDaFlora(floraDoJogo());
  let moitas = 0;
  for (const j of jardinsDaMontanha(s).filter((o) => o.andar !== 'almofada').slice(0, 4)) {
    const mapa = gerarJanela(Math.round(j.x / 16) * 16 - 32, Math.round(j.z / 16) * 16 - 32, s);
    const plano = planejarFlora(mapa, gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO }), resumo, { alturaChao: (x, z) => alturaChao(mapa.relevo!, x, z, s) });
    // A `trocada` vem da vegetação, não daqui.
    const nele = plano.itens.filter((i) => i.tipo === 'arbusto' && !i.trocada && Math.hypot(i.x - j.x, i.z - j.z) < j.raio);
    moitas += nele.length;
    expect(nele.filter((i) => caminhoEm(i.x, i.z, s, LONGE_DO_RELEVO).meio < 1.2)).toEqual([]);
  }
  expect(moitas).toBeGreaterThan(20);
  const mundo = (andar: Andar) => ({ prof: () => 0, bioma: () => 'montanha', junco: () => null, tronco: () => null, coberta: () => true, andar: () => andar });
  const bichos = (andar: Andar, esp: EspecieMicro): number => {
    let n = 0;
    for (let k = 0; k < 6; k++) { const m = new Microfauna(k); m.refazer(0, 0, mundo(andar), { estacao: 1, noite: false, dias: 0, come: () => false, comFome: false }); n += [...m.bichos.values()].filter((b) => b.esp === esp).length; }
    return n;
  };
  expect(bichos('almofada', 'passaro')).toBeGreaterThan(1.5 * bichos('campina', 'passaro'));
  expect(bichos('urzal', 'rato')).toBeGreaterThan(1.5 * bichos('almofada', 'rato'));
  const cores = (andar: Andar): Set<number> => { const c = new CenarioVivo(3); c.refazer(0, 0, mundo(andar), { posicao: 0, noite: false }); return new Set(c.plantas.filter((p) => p.flor).map((p) => p.cor)); };
  expect(cores('campina').has(DEFS_CENA.flores.papoula)).toBe(true);
  expect(cores('almofada').has(DEFS_CENA.flores.papoula)).toBe(false);
}, 60_000);

it('no alto da montanha, onde só havia pedra, o platô é lugar de bicho', () => {
  const mundo = { prof: () => 0, bioma: () => 'montanha', junco: () => null };
  expect(habitatEm(mundo, 0, 0)).toBe('pedra');
  expect(habitatEm({ ...mundo, coberta: () => true }, 0, 0)).toBe('campo');
});
