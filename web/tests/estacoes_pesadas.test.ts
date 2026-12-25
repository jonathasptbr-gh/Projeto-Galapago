import { describe, expect, it } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { QUADROS_DA_VISTA, custoNaVista, gradeDaJanela, pesoDe, serveDeEstacao, type Custo } from '../bench/custo_do_lugar';
import { ligarOpcoesDoMundo } from '../bench/opcoes_do_mundo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { lugarDoRelevo } from '../src/sim/mapa/lugares_relevo';
import type { ConfigMapaTestes } from '../src/sim/mapa_testes';

const cfg = cfgJson as unknown as ConfigMapaTestes, s = cfg.semente;

/**
 * Metade dos lugares do mundo pesa menos que `MEDIANA`; um em dez, mais que `PESADO`; um em
 * cem, mais que `PIOR` (varredura de quatro sementes: 6,7–7,0, 9,6–9,8 e 12,1–13,4). O campo aberto sem árvore pesa de 3,8 a 5; o leve é dos menores (`LEVE`).
 */
const MEDIANA = 7, PESADO = 9.6, PIOR = 12, LEVE = 4.5;
/** O que cada estação tem de ter à vista para valer pelo motivo dela, e o peso mínimo. */
const MOTIVO: Record<string, [number, (c: Custo) => boolean]> = {
  // O que pesa aqui são as chamadas (árvores e folhas de muitos tipos), que o peso não conta.
  outono: [MEDIANA, (c) => c.folhas > 1000 && c.arvores >= 12],
  mata: [PESADO, (c) => c.arvores >= 6 && c.agua === 0],
  margem: [PIOR, (c) => c.agua >= 25 && c.junco > 1500 && c.salgueiros >= 1 && c.boia >= 1],
  encosta: [PESADO, (c) => c.queda > 1.5 && c.rocha_tri > 3500],
  pedras: [PIOR, (c) => c.pedrisco > 2000 && c.salgueiros >= 1],
  alto: [PIOR, (c) => c.agua >= 10 && c.pedrisco > 2000 && c.salgueiros >= 1],
  lago: [PIOR, (c) => c.boia >= 15 && c.agua >= 25],
  // O peso não conta quanto a folha pinta: a urze vale pela quantidade.
  urze: [MEDIANA, (c) => c.urze >= 120 && c.agua === 0],
  incendio: [PESADO, (c) => c.arvores >= 6 && c.agua === 0],
  vagalumes: [PIOR, (c) => c.agua >= 10],
  neve: [PESADO, (c) => c.arvores >= 6],
  ravina: [MEDIANA, () => perto('ravina')],
};
const estacao = (id: string) => cfg.estacoes.find((e) => e.id === id)!;
const perto = (forma: 'ravina'): boolean => {
  const e = estacao(forma), l = lugarDoRelevo(forma, s, e);
  return !!l && Math.hypot(l.x - e.x, l.z - e.z) < 1;
};

/**
 * Reprovou? O mundo mudou e a estação já não é das piores: `bench/piores_lugares.mjs`
 * (varrer, ordenar, medir) acha a que entra no lugar dela em `dados/mapa_testes.json`.
 */
describe('as estações do MAPA DE TESTES continuam sendo os piores lugares', () => {
  const comMundo = <T>(f: () => T): T => {
    const desfazer = ligarOpcoesDoMundo(cfg.opcoes);
    try { return f(); } finally { desfazer(); }
  };

  it('todas têm prova, e uma só é a leve', () => {
    expect(cfg.estacoes.filter((e) => !e.leve).map((e) => e.id).sort()).toEqual(Object.keys(MOTIVO).sort());
    expect(cfg.estacoes.filter((e) => e.leve)).toHaveLength(1);
  });

  for (const e of cfg.estacoes) it(`${e.id}: ${e.por_que}`, () => comMundo(() => {
    const [ox, oz] = [e.x, e.z].map((v) => (Math.floor(v / TAMANHO_CHUNK) - 2) * TAMANHO_CHUNK), chunks: [number, number][] = [];
    for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) chunks.push([Math.floor(e.x / TAMANHO_CHUNK) + x, Math.floor(e.z / TAMANHO_CHUNK) + z]);
    const g = gradeDaJanela(ox, oz, s, chunks), v = custoNaVista(() => g, e.x, e.z, e.yaw, QUADROS_DA_VISTA.em_pe), peso = pesoDe(v.custo, v.celulas);
    const dito = `${e.id}: peso ${peso.toFixed(2)} ${JSON.stringify(v.custo)}`;
    if (e.leve) expect(peso, dito).toBeLessThan(LEVE);
    else {
      expect(peso, dito).toBeGreaterThan(MOTIVO[e.id][0]);
      expect(MOTIVO[e.id][1](v.custo), dito).toBe(true);
    }
    // Ela cabe ali e a câmera fica livre (a ravina tem parede de propósito).
    if (e.id !== 'ravina') expect(serveDeEstacao(g, e.x, e.z, e.yaw, s), dito).toBe(true);
  }), 30_000);
});
