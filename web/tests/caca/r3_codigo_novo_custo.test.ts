import { it } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { alturaVisivel } from '../../src/sim/mapa/estatico_janela';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../../src/mundo_chunks';
import { consultasComSelos } from '../../src/sim/agua_editada';
import { juncoMaisPerto } from '../../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, type EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { CenarioVivo, type MundoCena } from '../../src/sim/cenario_vivo';

it('custo do refazer do cenário (1x por segundo num quadro) com N crateras em volta', () => {
  for (const N of [0, 6, 12, 40]) {
    const semente = 42, [ox, oz] = origemDoSelo(semente);
    const mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson), selos: EdicaoRelevo[] = [];
    const idx = (x: number, z: number): number => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.indice(c) : -1; };
    const m = {
      ...consultasComSelos({
        prof: (x, z) => { const i = idx(x, z); return i < 0 ? 0 : agua.agua[i]; },
        borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
        junco: (x, z, r) => juncoMaisPerto(x, z, r, semente), lama: () => 0,
        altura: (x, z) => alturaVisivel(mapa, x, z), leito: (x, z) => alturaDoLeito(mapa, x, z),
        lamina: (x, z) => { const i = idx(x, z); return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null; },
      }, () => selos, () => crateras(selos)),
      bioma: () => 'planicie', tronco: () => null,
    } as unknown as MundoCena;
    const px = ox + 40, pz = oz + 40;
    for (let k = 0; k < N; k++) {
      const a = k * 2.4, r = 3 + 24 * Math.sqrt(k / N);
      const s = { x: px + Math.cos(a) * r, z: pz + Math.sin(a) * r, ...SELO_RELEVO.cratera };
      selos.push(s); aplicarEdicoes(mapa.relevo!, selos); aguaSobreSelo(agua, mapa, s);
    }
    const ctx = { posicao: 1.5, noite: false } as never;
    for (const [nome, mm] of [['com aguaMudou', m], ['sem (48c9d2cc)', { ...m, aguaMudou: undefined }]] as const) {
      const cv = new CenarioVivo(semente);
      cv.refazer(px, pz, mm, ctx); cv.refazer(px, pz, mm, ctx);
      const t: number[] = [], u: number[] = [];
      for (let q = 0; q < 30; q++) { const a = performance.now(); cv.refazer(px, pz, mm, ctx); t.push(performance.now() - a); }
      for (let q = 0; q < 30; q++) { const a = performance.now(); cv.refazer(px + (q % 2) * 5, pz, mm, ctx); u.push(performance.now() - a); }
      const med = (v: number[]): string => v.sort((a, b) => a - b)[15].toFixed(2);
      console.log(`${N} crateras, ${nome}: parada ${med(t)} ms/s; ao trocar de célula (5 m) ${med(u)} ms num quadro`);
    }
  }
});
