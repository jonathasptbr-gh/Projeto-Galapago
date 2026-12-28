/** B120: nenhuma árvore da montanha sai de dentro de um matacão, e cogumelo não nasce em pé na parede nem sobre laje. */
import { describe, expect, it } from 'vitest';
import type { ColisorMundo } from '../src/sim/contato';
import { entradaFloraDoChunk, planejarFlora, resumoDaFlora, type ItemFlora } from '../src/sim/flora_plano';
import { ESPECIES_FRUTO, FORMAS_COGUMELO, PASSO_FRUTO, fenologiaDe, pontosDoCogumelo } from '../src/sim/frutos';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { naLajeDaMontanha } from '../src/sim/mapa/lajes_montanha';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { candidatoDoBioma } from '../src/sim/mapa/lugares_bioma';
import { encostaSemPlanta, primeiraMontanha } from '../src/sim/mapa/montanha';
import { relevoDoChunkNaJanela } from '../src/sim/mapa/margem_chunk';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { alturaEm } from '../src/sim/niveis';
import { floraDoJogo } from './apoio/flora';

const LADO = 80, CHUNK = 16;
const resumo = resumoDaFlora(floraDoJogo());

/** Quanto (u) o ponto está para dentro do contorno que barra. */
function dentroDe(c: ColisorMundo, x: number, z: number): number {
  const dx = c.bx - c.ax, dz = c.bz - c.az, l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l)) : 0;
  return c.raio - Math.hypot(x - c.ax - dx * t, z - c.az - dz * t);
}

function janela(x: number, z: number, s: number, chunks?: [number, number][]) {
  const ox = Math.round((x - LADO / 2) / CHUNK) * CHUNK, oz = Math.round((z - LADO / 2) / CHUNK) * CHUNK;
  const d = prepararJanela(ox, oz, s, chunks, [], resumo, { semGrama: true });
  const pedras = d.floras!.flatMap((f) => f.colisores ?? []).filter((c) => c.tipo === 'pedra');
  const cogumelos: { x: number; y: number; z: number }[] = [];
  for (const { flora: { frutos } } of d.floras!) for (let i = 0; i < frutos.length; i += PASSO_FRUTO) {
    const e = ESPECIES_FRUTO[frutos[i + 10]], fen = fenologiaDe(e);
    // (a ostra nasce no tronco caído, não no chão)
    if (fen && FORMAS_COGUMELO.has(fen.forma) && e !== 'ostra') cogumelos.push({ x: frutos[i], y: frutos[i + 1], z: frutos[i + 2] });
  }
  return { d, ox, oz, pedras, cogumelos, chao: (a: number, b: number) => alturaEm(d.mapa.relevo!, a, b) };
}

/** Janelas espalhadas pelo maciço da semente. */
const naMontanha = (s: number): [number, number][] => {
  const M = primeiraMontanha(s);
  return [0, 1, 2].map((a) => [M.x + Math.cos(a * 2.1 + s + 0.7) * (60 + a * 85), M.z + Math.sin(a * 2.1 + s + 0.7) * (60 + a * 85)]);
};
/** Acima desta escala a pedra é um matacão da montanha, não a do sub-bosque (até 0,69). */
const MIUDA = 0.7;
const conta = { arvores: 0, cogumelos: 0, naDivisa: 0, grandes: 0 };
/** Três janelas no maciço e uma na serra, por semente (`onde` 3). */
const JANELAS = [7, 99, 1234, 42].flatMap((s) => [0, 1, 2, 3].map((onde): [number, number] => [s, onde]));
function lugar(s: number, onde: number): [number, number] {
  if (onde < 3) return naMontanha(s)[onde];
  const I = inicioDoMundo(s), l = candidatoDoBioma('serra', s, { x: I[0], z: I[1] }, [], 0)!;
  return [l.x, l.z];
}

describe('B120 — plantio na montanha e na serra', () => {
  it.each(JANELAS)('semente %i, janela %i: tronco fora de pedra, cogumelo fora de parede e de laje', (s, onde) => {
    const j = janela(...lugar(s, onde), s), errados: string[] = [];
    // (o relevo da janela acaba na beira dela)
    const dentro = (p: { x: number; z: number }): boolean => Math.min(p.x - j.ox, p.z - j.oz, j.ox + LADO - p.x, j.oz + LADO - p.z) > 0.5;
    for (const a of j.d.vegetacao.arvores.filter(dentro)) {
      conta.arvores++;
      if (j.pedras.some((c) => dentroDe(c, a.x, a.z) > 0.05)) errados.push(`árvore na pedra (${a.x}, ${a.z})`);
    }
    for (const c of j.cogumelos.filter(dentro)) {
      conta.cogumelos++;
      if (encostaSemPlanta(c.x, c.z, s, j.chao)) errados.push(`cogumelo na parede (${c.x}, ${c.z})`);
      if (naLajeDaMontanha(c.x, c.z, s)) errados.push(`cogumelo na laje (${c.x}, ${c.z})`);
    }
    expect(errados).toEqual([]);
  });

  it.each([7, 99])('semente %i: duas janelas vizinhas põem as mesmas pedras nos chunks em comum', (s) => {
    const [x, z] = naMontanha(s)[1], a = janela(x, z, s), b = janela(x + CHUNK, z, s);
    expect(b.ox).toBe(a.ox + CHUNK);
    const lista = (l: ColisorMundo[]): string[] => l.map((c) => `${c.ax.toFixed(3)},${c.az.toFixed(3)},${c.raio.toFixed(3)}`).sort();
    const comum = (p: ReturnType<typeof janela>): string[] => lista(p.d.floras!.filter((f) => f.cx * CHUNK >= b.ox && f.cx * CHUNK < a.ox + LADO).flatMap((f) => f.colisores ?? []).filter((c) => c.tipo === 'pedra'));
    expect(comum(a).length).toBeGreaterThan(20);
    expect(comum(b)).toEqual(comum(a));
  });

  it.each([7, 99, 1234])('semente %i: a pedra da beira do chunk também foge do tronco do chunk vizinho', (s) => {
    const { d } = janela(...lugar(s, 1), s, []), ficaram: string[] = [];
    for (const [cx, cz] of chunksDaJanela(...d.mapa.origem)) {
      const { regiao, relevo } = relevoDoChunkNaJanela(cx, cz, d.mapa, new Map(), []);
      const opcoes = { alturaChao: (a: number, b: number) => alturaChao(relevo.campo, a, b, s) };
      const matacoes = (arvores: ArvoreMapa[]): ItemFlora[] =>
        planejarFlora(regiao, entradaFloraDoChunk(cx, cz, CHUNK, { arvores, pois: [] }).vegetacao, resumo, opcoes).itens
          .filter((i) => i.tipo === 'rocha' && !i.solta && !i.pes && i.escala[0] > MIUDA);
      const x0 = cx * CHUNK, z0 = cz * CHUNK, sem = matacoes([]);
      for (const p of sem) {
        // Um tronco quase na beira da pedra (até 2 u do centro), do outro lado da divisa; o da pedra maior, de qualquer lado.
        const r = Math.min(p.escala[0], 2) - 0.02, grande = r > 1.85;
        const lado = [[p.x - r, p.z], [p.x + r, p.z], [p.x, p.z - r], [p.x, p.z + r]]
          .find(([a, b]) => grande || a < x0 || a >= x0 + CHUNK || b < z0 || b >= z0 + CHUNK);
        if (!lado) continue;
        const com = matacoes([{ ...d.vegetacao.arvores[0], x: lado[0], z: lado[1] }]);
        // (ela sai; as outras ficam, salvo uma colada nela)
        if (com.some((i) => i.x === p.x && i.z === p.z) || com.length < sem.length - 2) ficaram.push(`(${p.x}, ${p.z})`);
        conta.naDivisa++;
        if (grande) conta.grandes++;
      }
    }
    expect(ficaram).toEqual([]);
  });

  it('do tufo na quina da parede falta só o pé que cairia nela', () => {
    const todos: number[] = [], meio: number[] = [], chao = (): number => 0;
    const n = pontosDoCogumelo('boleto', 10, 10, 6, 0.35, chao, todos), m = pontosDoCogumelo('boleto', 10, 10, 6, 0.35, chao, meio, (x) => x < 10);
    const xs = (l: number[]): number[] => l.filter((_, i) => i % PASSO_FRUTO === 0);
    expect(n).toBe(6);
    expect(xs(meio)).toEqual(xs(todos).filter((x) => x < 10));
    expect(m).toBe(xs(meio).length);
    expect(m).toBeGreaterThan(0);
    expect(m).toBeLessThan(6);
  });

  it('os lugares olhados têm árvores, cogumelos e pedras na divisa de sobra', () => {
    expect(conta.arvores).toBeGreaterThan(250);
    expect(conta.cogumelos).toBeGreaterThan(150);
    expect(conta.naDivisa - conta.grandes).toBeGreaterThan(2);
    // Os lugares são fixos, e a trama de trilhas passa por um deles: ali há menos pedra grande.
    expect(conta.grandes).toBeGreaterThan(1);
  });
});
