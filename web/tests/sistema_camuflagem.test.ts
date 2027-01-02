/** A CAMUFLAGEM no jogo (`sistemas/camuflagem`): o toque lê o chão de verdade, andar para outro chão a perde, e o que a desfaz. */
import { describe, expect, it } from 'vitest';
import type { Animal } from '../src/sim/animal';
import { medidasDe } from '../src/sim/animal';
import { Rng } from '../src/sim/rng';
import type { PeloTingido } from '../src/sim/camuflagem';
import { criarCamuflagem } from '../src/sistemas/camuflagem';
import type { FatosDoCorpo, Jogo, Quadro } from '../src/sistemas/tipos';

const SEMENTES = [1, 7, 23, 42, 99, 314], DT = 1 / 60, q = { dt: DT } as Quadro;
const v = (...n: number[]): { toArray(): number[] } => ({ toArray: () => n });
/** O capim até `divisaX` (m) e a pedra dali em diante; chove `umidade`. */
function jogoCom(semente: number, divisaX: number, umidade = { agora: 0 }) {
  let animal: Animal = 'bola', corre = false, barrada = false, noAr = false, lidos = 0, pelo: Readonly<PeloTingido> | null = null;
  const pos = { x: 0, y: 0 };
  const uniforms = Object.fromEntries(Object.entries({
    uGramaA: v(0.55, 0.64, 0.2), uGramaB: v(0.64, 0.71, 0.24), uGramaVariacao: 0.05, uGramaMatiz: 1, uGramaBaseTom: 0.56, uGramaBaseCor: v(0.43, 1.22, 0.45), uGramaPontaTom: 0.83,
    uGramaMolhado: 0.25, uChaoFrio: v(0.48, 1.17, 0.91), uChaoQuente: v(1.45, 0.94, 0.28), uChaoMancha: 0.7,
  }).map(([k, value]) => [k, { value }]));
  const jogo = {
    chao: {
      materia: () => { lidos++; return { terra: 0, rocha: 0, mata: 0, campo: 1, umidade: umidade.agora, neve: 0, agua: false, y: 0, copa: 0 }; },
      lajes: { topo: (x: number) => (x > divisaX ? 1 : -1) }, cena: (p: { x: number; y: number }, em = { x: 0, z: 0 }) => Object.assign(em, { x: p.x, z: p.y }),
      dentro: () => true, fundura: () => 0, px: (x: number, z: number) => ({ x, y: z }),
    },
    janela: { mapa: { semente, celulas: [], origem: [0, 0], pesos: [] }, superficie: { amostrar: () => ({ umidade: umidade.agora, serapilheira: 0 }) }, mundo: { celulaDe: (p: unknown) => p, dentro: () => true, caminhoLivre: () => true } },
    cena: { grama: { coberto: () => true, quenteEm: () => 0.5, uniforms } },
    criatura: { corpo: { pos }, medidas: () => medidasDe(animal), ator: () => ({ tingir: (p: Readonly<PeloTingido>) => { pelo = p; } }) },
    corte: { rocado: () => false }, fogo: { miuda: () => 1 }, tempo: { estado: () => ({ posicaoEstacao: 1 }) },
  };
  const s = criarCamuflagem(jogo as unknown as Jogo);
  const passar = (segundos: number, eventos: string[] = []): void => {
    for (let t = 0; t < segundos; t += DT) {
      s.passo(q, { corpo: { animal, pos, correndo: () => corre, emDeslocamento: () => !barrada, foraDoChao: () => noAr }, eventos } as unknown as FatosDoCorpo);
      eventos = [];
    }
  };
  return { s, pos, passar, copiar: () => passar(3, ['golpe:camufla']), pelo: () => pelo!, lidos: () => lidos, ser: (a: Animal) => { animal = a; }, correr: (c: boolean) => { corre = c; }, barrar: (c: boolean) => { barrada = c; }, pular: (c: boolean) => { noAr = c; } };
}
const D = medidasDe('bola').camuflagem!, SUA = medidasDe('bola').notoriedade;

describe('a camuflagem no jogo', () => {
  it.each(SEMENTES)('o toque copia o chão, andar até a pedra a perde aos poucos, e voltar a tempo a devolve; semente %i', (semente) => {
    const r = new Rng(semente), x0 = r.range(-40, 40), j = jogoCom(semente, x0 + 6);
    Object.assign(j.pos, { x: x0, y: r.range(-40, 40) });
    j.passar(0.5);
    expect(j.s.notoriedade()).toBe(SUA);
    j.copiar();
    expect(j.s.notoriedade()).toBeCloseTo(D.notoriedade, 1);
    let antes = j.s.notoriedade(), salto = 0;
    while (j.pos.x < x0 + 9) {
      j.pos.x += 1.5 * DT;
      j.passar(DT / 2);
      salto = Math.max(salto, Math.abs(j.s.notoriedade() - antes));
      antes = j.s.notoriedade();
    }
    j.passar(0.8);
    expect(j.s.notoriedade()).toBeGreaterThan(SUA - 0.05);
    expect(salto).toBeLessThan(0.04);
    expect(j.pelo().quanto).toBeGreaterThan(0.3);
    j.pos.x = x0;
    j.passar(1.5);
    expect(j.s.notoriedade()).toBeLessThan(SUA - 0.15);
  });

  it('correr, sair do chão e trocar de animal a desfazem, e correndo o toque não copia', () => {
    for (const faz of ['correr', 'pular'] as const) {
      const j = jogoCom(42, 50);
      j.copiar();
      expect(j.s.testes.forca()).toBeGreaterThan(0.9);
      j[faz](true);
      j.passar(DT / 2);
      j[faz](false);
      j.passar(D.desfaz_s + 2.5);
      expect([j.pelo().quanto, j.s.notoriedade()], faz).toEqual([0, SUA]);
      j[faz](true);
      j.copiar();
      expect(j.s.notoriedade(), faz).toBe(SUA);
    }
    // Correndo contra um obstáculo ela não sai do lugar: aí copia.
    const parada = jogoCom(42, 50);
    parada.correr(true);
    parada.barrar(true);
    parada.copiar();
    expect(parada.s.testes.forca()).toBeGreaterThan(0.9);
    const j = jogoCom(42, 50);
    j.copiar();
    j.ser('lobo');
    j.passar(DT / 2);
    expect([j.pelo().quanto, j.s.notoriedade()]).toEqual([0, 1]);
    const lidos = j.lidos();
    j.copiar();
    // Quem não se camufla não lê o chão.
    expect([j.lidos(), j.s.notoriedade()]).toEqual([lidos, 1]);
  });

  it('o teste acha a divisa dos dois chãos, e onde só há um responde logo que não há', () => {
    const perto = jogoCom(7, 8), achou = perto.s.testes.divisa({ x: 0, z: 0 }, 1)!;
    expect(achou.x < 8).toBe(achou.x + achou.olha.x * 4 > 8);
    const pedra = jogoCom(7, -500);
    expect(pedra.s.testes.divisa({ x: 0, z: 0 }, 1)).toBeNull();
    // Um ponto por lugar, e não a volta inteira de cada um.
    expect(pedra.lidos()).toBeLessThan(5000);
  });
});
