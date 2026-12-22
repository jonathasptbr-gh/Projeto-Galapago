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
import { CenarioVivo, type MundoCena } from '../../src/sim/cenario_vivo';

const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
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
// Cético: outras sementes, UMA cratera, à frente dela, em 3 lugares secos por semente; controles: cratera sem chuva, chuva com releitura sem cratera.
it('uma cratera em terra seca + chuva comum', () => {
  const CHUVA_S = 100, tot: Record<string, number> = {}; let lugares = 0, comSumico = 0;
  for (const semente of [11, 77]) for (const lugar of [0, 1, 2]) {
    lugares++;
    for (const caso of ['cratera+chuva', 'cratera, sem chuva', 'chuva, sem cratera']) {
      const c = cena(semente); const [ox, oz] = c.mapa.origem;
      const secos: { x: number; z: number }[] = [];
      for (let z = 30; z < c.mapa.altura - 30; z += 7) for (let x = 30; x < c.mapa.largura - 30; x += 7) { let ok = true; for (let b = -13; ok && b <= 13; b++) for (let a = -13; a <= 13; a++) if (c.m.prof(ox + x + a + .5, oz + z + b + .5) > 0.02) { ok = false; break; } if (ok) secos.push({ x: ox + x, z: oz + z }); }
      const L = secos[Math.floor(((lugar + 0.5) / 3) * secos.length)]; if (!L) continue;
      const m = { ...c.m, tronco: () => null } as unknown as MundoCena & MundoMicroView;
      const mf = new Microfauna(semente), cv = new CenarioVivo(semente);
      const j: JogadorMicro = { x: L.x, z: L.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
      let antes = new Map<string, { d: number; a: number; x: number; z: number; e: string }>(); const sai: string[] = [];
      for (let q = 0; q < (CHUVA_S + 5) / DT; q++) {
        const t = q * DT;
        if (q === 150 && caso !== 'chuva, sem cratera') { const s: EdicaoRelevo = { x: L.x + 3, z: L.z, ...SELO_RELEVO.cratera }; c.selos.push(s); aplicarEdicoes(c.mapa.relevo!, c.selos); aguaSobreSelo(c.agua, c.mapa, s); }
        chover(c.agua, t > 5 && caso !== 'cratera, sem chuva' ? 0.55 : 0, DT, q); c.agua.passo(DT); mf.passo(DT, j, ctx, m, null); cv.passo(DT, j, { posicao: 0, noite: false } as never, m);
        const ag: typeof antes = new Map(); for (const b of [...mf.bichos.values(), ...cv.seres.values()]) if (b.esp !== 'peixe' && b.esp !== 'sapo') ag.set(b.id, { d: Math.hypot(b.x - j.x, b.z - j.z), a: b.alfa, x: b.x, z: b.z, e: b.estado });
        for (const [id, v] of antes) if (!ag.has(id) && v.d < 14 && v.a > 0.5) sai.push(`${t.toFixed(0)}s ${id} (${v.e}) a ${v.d.toFixed(1)} m, a ${Math.hypot(v.x - L.x - 3, v.z - L.z).toFixed(1)} m da cratera, água sob ele ${c.m.prof(v.x, v.z).toFixed(3)}`);
        antes = ag;
      }
      tot[caso] = (tot[caso] ?? 0) + sai.length; if (caso === 'cratera+chuva' && sai.length) comSumico++;
      console.log(`s${semente} (${L.x},${L.z}) ${caso}: ${sai.length}\n   ${sai.join('\n   ')}`);
    }
  }
  console.log('ESPERADO 0 nos três casos. OBTIDO', tot, `lugares com sumiço: ${comSumico}/${lugares}`);
  expect(tot['cratera+chuva']).toBe(0);
}, 160_000);
