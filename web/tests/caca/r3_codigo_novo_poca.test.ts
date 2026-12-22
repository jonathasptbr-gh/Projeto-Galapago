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
it('cratera em terra seca: a poça da chuva não faz sumir da tela quem não é bicho da água', () => {
  const linhas: string[] = []; const tot = { com: 0, sem: 0 };
  for (const semente of [42, 7, 1234, 5]) for (const com of [true, false]) {
    const c = cena(semente); const [ox, oz] = c.mapa.origem;
    // o chão seco com mais água longe: a célula do meio mais distante de '~'
    let melhor = { d: -1, x: 0, z: 0 };
    for (let z = 28; z < c.mapa.altura - 28; z += 4) for (let x = 28; x < c.mapa.largura - 28; x += 4) { let d = 99; for (let b = -24; b <= 24; b += 2) for (let a = -24; a <= 24; a += 2) if (c.m.prof(ox + x + a + .5, oz + z + b + .5) > 0.02) d = Math.min(d, Math.hypot(a, b)); if (d > melhor.d) melhor = { d, x: ox + x, z: oz + z }; }
    const m = { ...c.m, tronco: () => null, ...(com ? {} : { aguaMudou: undefined }) } as unknown as MundoCena & MundoMicroView;
    const mf = new Microfauna(semente), cv = new CenarioVivo(semente);
    const j: JogadorMicro = { x: melhor.x, z: melhor.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
    const passo = (t0: number, s: number, chuva: number): number => { let n = 0; let antes = new Map<string, { d: number; a: number }>(); for (let t = 0; t < s; t += DT) { chover(c.agua, chuva, DT, Math.round((t0 + t) / DT)); c.agua.passo(DT); mf.passo(DT, j, ctx, m, null); cv.passo(DT, j, { posicao: 0, noite: false } as never, m);
        const agora = new Map<string, { d: number; a: number }>(); for (const b of [...mf.bichos.values(), ...cv.seres.values()]) if (b.esp !== 'peixe' && b.esp !== 'sapo') agora.set(b.id, { d: Math.hypot(b.x - j.x, b.z - j.z), a: b.alfa });
        for (const [id, v] of antes) if (!agora.has(id) && v.d < 14 && v.a > 0.5) { n++; linhas.push(`   ${com ? 'com' : 'sem'} s${semente} t=${(t0 + t).toFixed(0)}: ${id} sumiu a ${v.d.toFixed(1)} m`); } antes = agora; } return n; };
    passo(0, 5, 0);
    for (const [dx, dz] of [[4, 0], [-4, 3], [0, -5]]) { const selo: EdicaoRelevo = { x: melhor.x + dx, z: melhor.z + dz, ...SELO_RELEVO.cratera }; c.selos.push(selo); aplicarEdicoes(c.mapa.relevo!, c.selos); aguaSobreSelo(c.agua, c.mapa, selo); }
    const a = passo(5, 90, 0.55), b = passo(95, 60, 0);
    tot[com ? 'com' : 'sem'] += a + b; linhas.push(`semente ${semente} ${com ? 'hoje' : '48c9d2cc (sem releitura)'}: água a ${melhor.d.toFixed(0)} m; sumiram a menos de 14 m: ${a} na chuva, ${b} depois`);
  }
  console.log(linhas.join('\n')); expect(tot.com).toBeLessThanOrEqual(tot.sem);
}, 160_000);
