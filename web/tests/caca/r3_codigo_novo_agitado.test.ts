import { expect, it } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { alturaVisivel } from '../../src/sim/mapa/estatico_janela';
import { velocidadeCorrenteza } from '../../src/sim/agua_fluidez';
import { chover } from '../../src/sim/chuva_agua';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../../src/mundo_chunks';
import { consultasComSelos } from '../../src/sim/agua_editada';
import { Microfauna, type Bicho, type ContextoMicro, type JogadorMicro } from '../../src/sim/microfauna';
import { juncoMaisPerto } from '../../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, type EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { crescerDaGramaNaArea } from '../../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import type { MundoMicroView } from '../../src/microfauna_view';

/** Ela parada longe (escondida), cratera na margem: o sapo e o peixe dali têm de sossegar depois que a água assenta. */
const ctx: ContextoMicro = { estacao: 0, noite: true, dias: 0, come: () => false, comFome: false };
const DT = 1 / 30;
function cena(semente: number) {
  const [ox, oz] = origemDoSelo(semente), mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson), selos: EdicaoRelevo[] = [];
  const idx = (x: number, z: number): number => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.indice(c) : -1; };
  const areas = new Map<string, ReturnType<typeof crescerDaGramaNaArea>>();
  const grama = (x: number, z: number): number => { const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32, k = `${x0}:${z0}`; if (!areas.has(k)) areas.set(k, crescerDaGramaNaArea(x0, z0, 32, 32, semente)); return areas.get(k)!.crescer(x, z); };
  const m: MundoMicroView = {
    ...consultasComSelos({
      prof: (x, z) => { const i = idx(x, z); return i < 0 ? 0 : agua.agua[i]; }, borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
      junco: (x, z, r) => juncoMaisPerto(x, z, r, semente), lama: (x, z) => (grama(x, z) < 0.44 ? 0.5 : 0),
      altura: (x, z) => alturaVisivel(mapa, x, z), leito: (x, z) => alturaDoLeito(mapa, x, z),
      lamina: (x, z) => { const i = idx(x, z); return i >= 0 && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null; },
    }, () => selos, () => crateras(selos)),
    bioma: () => 'planicie',
    corrente: (x, z) => { const a = aguaComBordaEm(x, z, semente).agua; if (!a || a.tipo !== 'rio') return null; const l = Math.hypot(a.direcao.x, a.direcao.y); return l < 1e-6 ? null : { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) }; },
  };
  return { mapa, agua, m, selos };
}
it('depois de assentar, o bicho da água perto da cratera não fica mudando de lugar', () => {
  const linhas: string[] = []; let pior = 0;
  for (const semente of [42, 7, 1234, 5]) {
    const c0 = cena(semente), mf0 = new Microfauna(semente), alvos: Bicho[] = [], [ox, oz] = c0.mapa.origem;
    for (let i = Math.ceil((ox + 16) / 5); i < (ox + c0.mapa.largura - 16) / 5; i++) for (let k = Math.ceil((oz + 16) / 5); k < (oz + c0.mapa.altura - 16) / 5; k++) alvos.push(...mf0.daCelula(i, k, c0.m, ctx).filter((b) => b.esp === 'sapo' && b.id.endsWith(':0')));
    for (const b of alvos.filter((_, n) => n % Math.ceil(alvos.length / 3) === 0)) for (const chuva of [0, 0.55]) {
      const c = cena(semente), mf = new Microfauna(semente);
      const j: JogadorMicro = { x: b.casaX + 9, z: b.casaZ, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
      const selo: EdicaoRelevo = { x: b.casaX, z: b.casaZ, ...SELO_RELEVO.cratera };
      c.selos.push(selo); aplicarEdicoes(c.mapa.relevo!, c.selos); aguaSobreSelo(c.agua, c.mapa, selo);
      let n = 0; const antes = new Map<string, [number, number]>(), mud = new Map<string, number>();
      for (let t = 0; t < 120; t += DT) {
        if (chuva) chover(c.agua, chuva, DT, n);
        c.agua.passo(DT); mf.passo(DT, j, ctx, c.m, null); n++;
        for (const q of mf.bichos.values()) {
          if ((q.esp !== 'sapo' && q.esp !== 'peixe') || Math.hypot(q.casaX - selo.x, q.casaZ - selo.z) > 12) continue;
          const a = antes.get(q.id);
          if (a && t > 60 && Math.hypot(a[0] - q.casaX, a[1] - q.casaZ) > 0.05) mud.set(q.id, (mud.get(q.id) ?? 0) + 1);
          antes.set(q.id, [q.casaX, q.casaZ]);
        }
      }
      const max = Math.max(0, ...mud.values()); pior = Math.max(pior, max);
      linhas.push(`semente ${semente} ${b.id} chuva ${chuva}: mudanças de casa em 60 s, dos 60 aos 120 s: ${JSON.stringify([...mud])}`);
    }
  }
  console.log(linhas.join('\n'));
  expect(pior).toBeLessThan(4);
}, 160_000);
