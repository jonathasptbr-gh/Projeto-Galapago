// Casos juntos (CB3 x RT1), no mapa real com a flora do jogo: quem some, surge ou salta à vista dela.
// Ela anda entre duas janelas; a troca no meio; estação ou noite vira; fogo, cratera; peixe pelo desenho (alfa da view).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { floraDoJogo } from './apoio/flora';
import { janelaDeTeste } from './apoio/cena_node';
import { campoAguaDaJanela } from '../src/mundo_chunks';
import { CenarioVivo, troncoDoEsquilo, type MundoCena, type Ser } from '../src/sim/cenario_vivo';
import { SEM_CLIMA } from '../src/sim/clima_fauna';
import { raioDoTroncoEmPe } from '../src/sim/contato';
import { cascaDaArvore, galhoDaArvore } from '../src/sim/flora_plano';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { biomaNoPonto } from '../src/sim/flora_f2';
import { DEFS_MICRO, Microfauna, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';

const DT = 1 / 15, VISTA = DEFS_MICRO.populacao.vista_m, asset = floraDoJogo();
type V = { esp: string; x: number; z: number; alfa: number; oculto: boolean; estado: string };
const foto = (mf: Microfauna, cv: CenarioVivo): Map<string, V> => {
  const o = new Map<string, V>();
  for (const b of mf.bichos.values()) if (b.esp !== 'peixe') o.set('m' + b.id, { esp: b.esp, x: b.x, z: b.z, alfa: b.alfa, oculto: b.estado === 'escondido', estado: b.estado });
  for (const s of cv.seres.values()) o.set('c' + s.id, { esp: s.esp, x: s.x, z: s.z, alfa: s.alfa, oculto: s.esp === 'esquilo' && s.toca >= 1 && s.buraco <= 0.05, estado: `${s.estado} toca ${s.toca.toFixed(1)}` });
  return o;
};
const CASOS = ['andar', 'estacao', 'noite', 'fogo', 'cratera', 'chuva'] as const;
describe.each([[42, 112, -128], [7, 48, 48], [1234, -64, 32], [5, 0, 0]])('semente %i', (semente, ox, oz) => {
  const A = janelaDeTeste(ox, oz, semente), B = janelaDeTeste(ox + 16, oz, semente);
  const aguas = [campoAguaDaJanela(A.mapa, aguaJson), campoAguaDaJanela(B.mapa, aguaJson)];
  it.each(CASOS)('%s', (caso) => {
    const mf = new Microfauna(semente), cv = new CenarioVivo(semente);
    let j = A, ag = aguas[0], copas = [...A.vegetacao.arvores], fogoEm: { x: number; z: number; r: number } | null = null;
    const prof = (x: number, z: number): number => { const c = { x: Math.floor(x - j.mapa.origem[0]), y: Math.floor(z - j.mapa.origem[1]) }; return ag.dentro(c) ? ag.agua[ag.indice(c)] : 0; };
    const altura = (x: number, z: number): number => alturaVisivel(j.mapa, x, z);
    const m: MundoCena & MundoMicro = {
      prof, borda: (x, z) => aguaComBordaEm(x, z, semente).borda, junco: (x, z, r) => juncoMaisPerto(x, z, r, semente), lama: () => 0, altura,
      bioma: (x, z) => biomaNoPonto(x, z, semente), queimando: (x, z) => !!fogoEm && Math.hypot(x - fogoEm.x, z - fogoEm.z) < fogoEm.r,
      copa: (x, z, r) => { let b = null, d0 = r; for (const c of copas) { const d = Math.hypot(c.x - x, c.z - z); if (d <= d0) { d0 = d; b = { x: c.x, z: c.z, raio: 1.4, topo: 2.5 }; } } return b; },
      tronco: (x, z, r) => troncoDoEsquilo(copas, x, z, r, (a) => ({ x: a.x, z: a.z, raio: raioDoTroncoEmPe(a.porte), galho: galhoDaArvore(asset, a) ?? undefined, casca: cascaDaArvore(asset, a, semente, altura) })),
    } as MundoCena & MundoMicro;
    let x = ox + 34; const z = oz + 40;
    const erros: string[] = []; const por: Record<string, number> = {}; let antes: Map<string, V> | null = null, trocou = false; const vistos = new Set<string>();
    for (let t = 0; t < 75; t += DT) {
      const anda = t > 6 && t % 14 < 8; if (anda) x += 2.6 * DT;
      const jog: JogadorMicro = { x, z, movendo: anda, correndo: false, noAr: false, nadando: false, escondida: !anda };
      const pos = caso === 'estacao' ? 1 + Math.min(1.2, Math.max(0, (t - 12) / 40)) * 1 : 1;
      const est = caso === 'estacao' && t > 30 ? 3 : 1, noite = caso === 'noite' && t > 20 && t < 50;
      const clima = { ...SEM_CLIMA, ...(caso === 'chuva' && t % 40 > 18 ? { chuva: 1, vento: 0.6 } : {}) };
      const abalos = [];
      if (caso === 'fogo' && t % 15 < DT) { fogoEm = { x: x + 4, z: z + 2, r: 2.2 }; abalos.push({ tipo: 'fogo' as const, x: x + 4, z: z + 2 }); }
      if (caso === 'cratera' && t % 15 < DT) {
        const cx = x + 4, cz = z + 1; abalos.push({ tipo: 'cratera' as const, x: cx, z: cz });
        copas = copas.filter((c) => Math.hypot(c.x - cx, c.z - cz) > 2.4); cv.troncosMudaram(); mf.copasMudaram(m);
      }
      if (!trocou && x > ox + 48) { trocou = true; j = B; ag = aguas[1]; copas = B.vegetacao.arvores.filter((b) => caso !== 'cratera' || copas.some((c) => c.x === b.x && c.z === b.z) || b.x > ox + 80); cv.troncosMudaram(); mf.copasMudaram(m); }
      const ctx: ContextoMicro = { estacao: est, noite, dias: t / 386, come: () => false, comFome: false, clima };
      const queimM = mf.queimados, queimC = cv.queimados;
      mf.passo(DT, jog, ctx, m, null, { abalos });
      const fug = [...mf.bichos.values()].filter((b) => b.estado === 'fugindo' && !b.saindo);
      cv.passo(DT, jog, { posicao: pos, noite, clima }, m, fug, { abalos });
      const queimou = mf.queimados > queimM || cv.queimados > queimC;
      const agora = foto(mf, cv);
      for (const v of agora.values()) if (Math.hypot(v.x - x, v.z - z) < VISTA) vistos.add(v.esp);
      if (antes && t > 5) {
        const perto = (v: V): boolean => !v.oculto && v.alfa > 0.15 && Math.hypot(v.x - x, v.z - z) < VISTA - 1.5;
        const diz = (id: string, v: V, o: string): void => { por[`${v.esp} ${o}`] = (por[`${v.esp} ${o}`] ?? 0) + 1; if (erros.length < 12) erros.push(`t ${t.toFixed(1)} ${id} ${v.esp} ${v.estado} ${o} a ${Math.hypot(v.x - x, v.z - z).toFixed(1)} m`); };
        for (const [id, v] of antes) if (!agora.has(id) && perto(v) && !queimou) diz(id, v, 'sumiu');
        for (const [id, v] of agora) { const a = antes.get(id); if (!a) { if (perto(v)) diz(id, v, 'surgiu'); } else if (perto(v) && perto(a) && Math.hypot(a.x - v.x, a.z - v.z) > 0.75) diz(id, v, `saltou ${Math.hypot(a.x - v.x, a.z - v.z).toFixed(1)}`); }
      }
      antes = agora;
    }
    console.log(semente, caso, trocou ? '' : 'NÃO TROCOU', [...vistos].join(','), JSON.stringify(por), '\n' + erros.join('\n'));
    expect(erros).toEqual([]);
  });
});
