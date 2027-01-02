/** OS CASCOS no jogo (`sistemas/cascos`): cada pata que pousa deixa o buraco do jeito que ele vinha, e só a que avisa que desliza risca. */
import { describe, expect, it } from 'vitest';
import { medidasDe, type Animal } from '../src/sim/animal';
import { Rng } from '../src/sim/rng';
import { criarCascos } from '../src/sistemas/cascos';
import type { Jogo, Quadro, VistaDela } from '../src/sistemas/tipos';

const SEMENTES = [1, 7, 42, 314], DT = 1 / 60;
const v = (...n: number[]): { toArray(): number[] } => ({ toArray: () => n });
/** A terra até `divisaX` (m) e a laje dali em diante. */
function jogoCom(semente: number, divisaX = Infinity) {
  let animal: Animal = 'bisao', corre = false, empurra = false;
  const pisados: number[] = [];
  const uniforms = Object.fromEntries(Object.entries({
    uGramaA: v(0.55, 0.64, 0.2), uGramaB: v(0.64, 0.71, 0.24), uGramaVariacao: 0.05, uGramaMatiz: 1, uGramaBaseTom: 0.56, uGramaBaseCor: v(0.43, 1.22, 0.45), uGramaPontaTom: 0.83,
    uGramaMolhado: 0.25, uChaoFrio: v(0.48, 1.17, 0.91), uChaoQuente: v(1.45, 0.94, 0.28), uChaoMancha: 0.7,
  }).map(([k, value]) => [k, { value }]));
  const jogo = {
    chao: {
      materia: () => ({ terra: 1, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, agua: false, y: 0, copa: 0 }), lajes: { topo: (x: number) => (x > divisaX ? 1 : -1) }, comLaje: () => 0, apoioAlto: () => null, leito: () => 0,
      dentro: () => true, fundura: () => 0, px: (x: number, z: number) => ({ x, y: z }), cena: (p: { x: number; y: number }, em = { x: 0, z: 0 }) => Object.assign(em, { x: p.x, z: p.y }),
    },
    janela: { mapa: { semente, celulas: [], origem: [0, 0], pesos: [] }, superficie: { amostrar: () => ({ umidade: 0, serapilheira: 0 }) }, mundo: { celulaDe: (p: unknown) => p, dentro: () => true, caminhoLivre: () => true } },
    cena: { grama: { coberto: () => false, quenteEm: () => 0.5, uniforms, pisar: (p: readonly unknown[]) => { pisados.push(p.length); } } },
    criatura: { medidas: () => medidasDe(animal) }, clima: { chuva: 0 }, corte: { rocado: () => false }, fogo: { miuda: () => 1 }, tempo: { estado: () => ({ posicaoEstacao: 1 }) },
  };
  const s = criarCascos(jogo as unknown as Jogo);
  const passo = (...pousos: { x: number; z: number }[]): void => s.passo({ dt: DT, calendario: 0 } as Quadro, {
    corpo: { correndo: () => corre, forca: { postura: () => (empurra ? { qual: 'empurra', quanto: 1 } : null) }, peso: { freia: 0 } }, pousos: pousos.map((p) => ({ ...p, rumo: 0 })),
  } as unknown as VistaDela);
  return { s, passo, pisados, marcas: () => s.testes.vivas(), ser: (a: Animal) => { animal = a; }, vir: (jeito: 'anda' | 'corre' | 'empurra') => { corre = jeito === 'corre'; empurra = jeito === 'empurra'; } };
}

describe('os cascos no jogo', () => {
  it.each(SEMENTES)('um buraco por pata, do tamanho do casco, mais fundo correndo e mais ainda empurrando; semente %i', (semente) => {
    const r = new Rng(semente), j = jogoCom(semente), { casco } = medidasDe('bisao');
    for (const jeito of ['anda', 'corre', 'empurra'] as const) { j.vir(jeito); j.passo({ x: r.range(-40, 40), z: r.range(-40, 40) }); }
    const [anda, corre, empurra] = j.marcas();
    expect(j.marcas()).toHaveLength(3);
    for (const m of j.marcas()) expect([m.longo, m.sulco]).toEqual([casco!.longo_m, undefined]);
    expect(anda.fundo).toBeLessThan(corre.fundo);
    expect(corre.fundo).toBeLessThan(empurra.fundo);
    expect(j.pisados.at(-1)).toBe(3);
  });
  it.each(SEMENTES)('na pedra, nenhum, nem deslizando; quem não tem casco não marca; semente %i', (semente) => {
    const x = new Rng(semente).range(-40, 40), j = jogoCom(semente, x);
    j.passo({ x: x + 1, z: 0 });
    for (let k = 0; k < 60; k++) { j.s.apoiar({ pata: 0, x: x - 1 + k * 0.05, z: 0, rumo: 0, forca: 1, travada: true }); j.passo(); }
    expect(j.marcas().length).toBeGreaterThan(0);
    for (const m of j.marcas()) expect(m.x + m.longo / 2).toBeLessThanOrEqual(x);
    const n = j.marcas().length;
    j.ser('lobo');
    j.passo({ x: x - 5, z: 0 });
    expect(j.marcas()).toHaveLength(n);
  });
  it('freando: as quatro patas que avisam riscam até onde param, os pousos da marcha calam, e sem aviso elas se fecham', () => {
    const j = jogoCom(7), patas = [[0.6, 0.2], [0.6, -0.2], [-0.6, 0.2], [-0.6, -0.2]];
    j.vir('corre');
    for (let k = 0; k <= 30; k++) {
      patas.forEach(([x, z], pata) => j.s.apoiar({ pata, x: x + k * 0.03, z, rumo: 0, forca: 1, travada: true }));
      j.passo({ x: k, z: 3 });
      // Um quadro sem aviso não parte o sulco.
      if (k === 12) j.passo();
    }
    expect(j.marcas()).toHaveLength(4);
    for (const m of j.marcas()) { expect(m.longo).toBeGreaterThan(0.8); expect(m.sulco!.fim).toBeLessThan(1); }
    for (let k = 0; k < 10; k++) j.passo();
    j.passo({ x: 9, z: 0 });
    expect(j.marcas()).toHaveLength(5);
    expect(j.marcas().at(-1)!.sulco).toBeUndefined();
  });
  it('a pata que avisa sem deslizar deixa um buraco, pela carga dela', () => {
    const j = jogoCom(7);
    for (const [pata, forca] of [[0, 1], [1, 0.5]]) j.s.apoiar({ pata, x: pata, z: 0, rumo: 1, forca, travada: false });
    j.passo();
    const [toda, meia] = j.marcas();
    expect([toda.sulco, toda.rumo]).toEqual([undefined, 1]);
    expect(meia.fundo).toBeCloseTo(toda.fundo / 2, 6);
  });
  it('derrapando no lugar, as patas não empilham marcas', () => {
    const j = jogoCom(7);
    j.vir('empurra');
    for (let k = 0; k < 1200; k++) {
      const pata = Math.floor(k / 20) % 4, vai = (k % 20) / 20;
      j.s.apoiar({ pata, x: (pata < 2 ? 0.6 : -0.6) - 0.4 * vai, z: pata % 2 ? 0.2 : -0.2, rumo: 0, forca: 1, travada: true });
      j.passo();
    }
    expect(j.marcas()).toHaveLength(4);
  });
});
