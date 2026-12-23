/** RT1 × B63 × cratera: o peixe se esconde em junco que a cratera arrancou? Consulta dos bichos × cartões que a cena desenha. */
import { expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { consultasComSelos } from '../src/sim/agua_editada';
import { juncoMaisPerto, pesDeJunco } from '../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, fundoDeCratera, recusaEdicao, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gramaDoChunk } from '../src/sim/mapa/grama_chunk';
import { cartoesDaBeira } from '../src/sim/mapa/beira_plantas';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm, juncosDaBeiraDoRelevo } from '../src/sim/mapa/relevo';
import { escolherFuga, mapaDeFuga, mapearFuga } from '../src/sim/fuga_peixe';
import { DEFS_MICRO, Microfauna, defsPeixeRio, type MundoMicro } from '../src/sim/microfauna';
const ctx: any = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
const total = { fugas: 0, semJunco: 0, peAlagado: 0, pesNoFundo: 0 };
it.each([42, 7, 1234, 5, 9001])('semente %i', (s) => {
  const [ox, oz] = origemDoSelo(s);
  const pes = pesDeJunco(cartoesDaBeira(juncosDaBeiraDoRelevo(ox + 20, oz + 20, ox + 60, oz + 60, s)));
  const escolhidos = pes.filter((_, i) => i % Math.max(1, Math.floor(pes.length / 6)) === 0);
  for (const pe of escolhidos) {
    const mapa = gerarJanela(ox, oz, s), agua = campoAguaDaJanela(mapa, aguaJson), selos: EdicaoRelevo[] = [];
    const c = (x: number, z: number) => { const q = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(q) ? agua.indice(q) : -1; };
    const prof = (x: number, z: number) => { const i = c(x, z); return i < 0 ? 0 : agua.agua[i]; };
    const m: MundoMicro = { ...consultasComSelos({
      prof, borda: (x, z) => aguaComBordaEm(x, z, s).borda, junco: (x, z, r) => juncoMaisPerto(x, z, r, s), lama: () => 0,
      altura: (x, z) => alturaVisivel(mapa, x, z), leito: (x, z) => alturaDoLeito(mapa, x, z),
      lamina: (x, z) => { const i = c(x, z); return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null; },
    }, () => selos, () => crateras(selos)), bioma: () => 'planicie' };
    const selo = { x: Math.round(pe.x * 100) / 100, z: Math.round(pe.z * 100) / 100, ...SELO_RELEVO.cratera };
    if (recusaEdicao([], selo, () => false)) continue;
    selos.push(selo); aplicarEdicoes(mapa.relevo!, selos); aguaSobreSelo(agua, mapa, selo);
    for (let t = 0; t < 45; t += 1 / 30) agua.passo(1 / 30);
    const crs = crateras(selos), fundo = pes.filter((p) => fundoDeCratera(crs, p.x, p.z));
    total.pesNoFundo += fundo.length;
    total.peAlagado += fundo.filter((p) => prof(p.x, p.z) > 0.05).length;
    // o que a cena desenha: nenhum cartão da beira no fundo
    const lote = gramaDoChunk(Math.floor(pe.x / 16), Math.floor(pe.z / 16), s, undefined, mapa.relevo);
    let des = 0; for (let i = 0; i < lote.beira; i++) if (fundoDeCratera(crs, lote.matrizesBeira[i * 16 + 12], lote.matrizesBeira[i * 16 + 14])) des++;
    expect(des).toBe(0);
    const mf = new Microfauna(s), cel = DEFS_MICRO.populacao.celula_m, D = defsPeixeRio();
    for (let i = Math.floor((pe.x - 10) / cel); i * cel < pe.x + 10; i++) for (let k = Math.floor((pe.z - 10) / cel); k * cel < pe.z + 10; k++) {
      const p = mf.daCelula(i, k, m, ctx).find((b) => b.esp === 'peixe');
      if (!p) continue;
      const mp = mapaDeFuga(p.casaX, p.casaZ, D); for (const _ of mapearFuga(mp, m, D)) { /* lê tudo */ }
      for (const a of [0, 1.57, 3.14, 4.71]) {
        const f = escolherFuga(mp, m, p, { x: p.casaX + 2.8 * Math.cos(a), z: p.casaZ + 2.8 * Math.sin(a) }, p.fase, D);
        const u = f.rota[f.rota.length - 1];
        total.fugas++;
        if (f.junco && fundoDeCratera(crs, u.x, u.z)) total.semJunco++;
      }
    }
  }
  console.log(s, JSON.stringify(total));
}, 300000);
