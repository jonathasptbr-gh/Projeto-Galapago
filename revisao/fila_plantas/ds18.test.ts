import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { velocidadeCorrenteza } from '../src/sim/agua_fluidez';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { bordaDaGrade, consultasComSelos } from '../src/sim/agua_editada';
import { Microfauna, beiraDoSapo, habitatEm, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, trechoSolto, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { crescerDaGramaNaArea } from '../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { CenarioVivo, REVER_MANCHAS_S, type MundoCena } from '../src/sim/cenario_vivo';
import type { MundoMicroView } from '../src/microfauna_view';

const ctx: ContextoMicro = { estacao: 0, noite: true, dias: 0, come: () => false, comFome: false };
const PASSO = 1 / 15;

/** A janela em volta do selo da semente, com as consultas que o jogo dá aos bichos. */
function cena(semente: number) {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox, oz, semente);
  const agua = campoAguaDaJanela(mapa, aguaJson);
  const selos: EdicaoRelevo[] = [];
  const prof = (x: number, z: number): number => {
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0;
  };
  const lamina = (x: number, z: number): number | null => {
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    const i = agua.dentro(c) ? agua.indice(c) : -1;
    return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null;
  };
  const areas = new Map<string, ReturnType<typeof crescerDaGramaNaArea>>();
  const grama = (x: number, z: number): number => {
    const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32, chave = `${x0}:${z0}`;
    if (!areas.has(chave)) areas.set(chave, crescerDaGramaNaArea(x0, z0, 32, 32, semente));
    return areas.get(chave)!.crescer(x, z);
  };
  const m: MundoMicroView = {
    ...consultasComSelos({
      prof,
      borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
      junco: (x, z, raio) => juncoMaisPerto(x, z, raio, semente),
      lama: (x, z) => (grama(x, z) < 0.44 ? 0.5 : 0),
      altura: (x, z) => alturaVisivel(mapa, x, z),
      leito: (x, z) => alturaDoLeito(mapa, x, z),
      lamina,
    }, () => selos, () => crateras(selos)),
    bioma: () => 'planicie',
    corrente: (x: number, z: number) => {
      const a = aguaComBordaEm(x, z, semente).agua;
      if (!a || a.tipo !== 'rio') return null;
      const l = Math.hypot(a.direcao.x, a.direcao.y);
      return l < 1e-6 ? null : { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) };
    },
  };
  return { mapa, agua, prof, m, selos, lamina };
}


// DS18 com a água DE VERDADE da grade: cratera/aterro na margem, ela parada; plantas da mancha dentro d'água, com e sem o aviso (relevoMudou).
describe('DS18 na água real', () => {
  it.each([42, 7, 1234, 5, 9001])('semente %i', (semente) => {
    const conta: Record<string, number[]> = {};
    const base = cena(semente), [ox, oz] = base.mapa.origem, L: [number, number][] = [];
    for (let x = ox + 20; x < ox + 60; x += 4) for (let z = oz + 20; z < oz + 60; z += 4) { const b = aguaComBordaEm(x, z, semente).borda; if (b > -2.2 && b < -0.6) L.push([x, z]); }
    for (const [x, z] of L.filter((_, n) => n % Math.ceil(L.length / 6) === 0)) for (const tipo of ['cratera', 'aterro'] as const) for (const avisa of [false, true]) {
      const c = cena(semente), cv = new CenarioVivo(semente), m = { ...c.m, tronco: () => null } as unknown as MundoCena;
      const j: JogadorMicro = { x: x + 3, z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, q = { posicao: 1.5, noite: false } as never;
      const anda = (s: number): void => { for (let t = 0; t < s; t += PASSO) { c.agua.passo(PASSO); cv.passo(PASSO, j, q, c.m as unknown as MundoCena, null as never); } };
      void m; anda(3);
      for (let n = 0; n < 2; n++) { const selo: EdicaoRelevo = { x: x + n * 1.5, z, ...SELO_RELEVO[tipo] }; c.selos.push(selo); aplicarEdicoes(c.mapa.relevo!, c.selos); aguaSobreSelo(c.agua, c.mapa, selo); }
      if (avisa) cv.relevoMudou();
      anda(50);
      const n = cv.plantas.filter((p) => trechoSolto(c.selos, p.x, p.z) && c.prof(p.x, p.z) > 0.03).length, tot = cv.plantas.filter((p) => trechoSolto(c.selos, p.x, p.z)).length;
      (conta[`${tipo} ${avisa ? 'lote' : 'antes'}`] ??= []).push(n, tot);
    }
    console.log(semente, 'lugares', L.length, JSON.stringify(Object.fromEntries(Object.entries(conta).map(([k, v]) => [k, 'molhadas ' + v.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) + ' de ' + v.filter((_, i) => i % 2).reduce((a, b) => a + b, 0)]))));
    expect(1).toBe(1);
  });
});
