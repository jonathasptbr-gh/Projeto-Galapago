/**
 * B52: as bacias da janela vêm descritas do Worker (`estaticoDaJanela` →
 * `bacias`) e a thread principal as instala (`instalarBacias`). Com elas
 * instaladas, nenhuma consulta da janela (a margem da grama de um quadrado de
 * 32, a borda da água, a hidrografia do ponto) descreve bacia nova — era o
 * traçado dos rios no quadro, ~45 ms na fase `agua` do headless — e os números
 * são os mesmos de uma memória fria.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MARGEM_BACIAS } from '../src/sim/mapa/estatico_janela';
import { instalarBacias, trocarMemoriaHidro, type Bacia, type MemoriaHidro } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baciasDoRelevo, hidroDoRelevo } from '../src/sim/mapa/relevo';
import { margemDaGramaNaArea } from '../src/sim/mapa/grama_chunk';
import { LARGURA_JANELA } from '../src/sim/mapa/campo';

const SEMENTE = 42;
const ORIGEM: [number, number] = [-16, 144];
const L = LARGURA_JANELA;

let principal: MemoriaHidro;
let doWorker: Bacia[];

/** As bacias da janela descritas numa memória própria (o "Worker") e copiadas como no `postMessage`. */
beforeAll(() => {
  principal = trocarMemoriaHidro();
  const lista = baciasDoRelevo(ORIGEM[0] - MARGEM_BACIAS, ORIGEM[1] - MARGEM_BACIAS, ORIGEM[0] + L + MARGEM_BACIAS, ORIGEM[1] + L + MARGEM_BACIAS, SEMENTE);
  doWorker = structuredClone(lista);
  trocarMemoriaHidro();
});
afterAll(() => {
  trocarMemoriaHidro(principal);
});

/** Pontos da janela, de borda a borda, e alguns além dela (a folga). */
function pontos(): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let x = ORIGEM[0] - 8; x <= ORIGEM[0] + L + 8; x += 13.7) {
    for (let z = ORIGEM[1] - 8; z <= ORIGEM[1] + L + 8; z += 11.3) out.push([x, z]);
  }
  return out;
}

describe('bacias do Worker (B52)', () => {
  it('instaladas, as consultas da janela não descrevem bacia nova e devolvem os objetos copiados', () => {
    const fria = trocarMemoriaHidro();
    expect(instalarBacias(SEMENTE, doWorker)).toBe(doWorker.length);
    // De novo: nada entra (idempotente).
    expect(instalarBacias(SEMENTE, doWorker)).toBe(0);
    const memo = trocarMemoriaHidro(fria);
    trocarMemoriaHidro(memo);
    const n = memo.caches.get(SEMENTE)!.size;
    for (const [x, z] of pontos()) {
      aguaComBordaEm(x, z, SEMENTE);
      hidroDoRelevo(x, z, SEMENTE);
    }
    const x0 = Math.floor(ORIGEM[0] / 32) * 32, z0 = Math.floor(ORIGEM[1] / 32) * 32;
    for (let x = x0; x < ORIGEM[0] + L; x += 32) for (let z = z0; z < ORIGEM[1] + L; z += 32) margemDaGramaNaArea(x, z, 32, 32, SEMENTE);
    expect(memo.caches.get(SEMENTE)!.size).toBe(n);
    const de = baciasDoRelevo(ORIGEM[0], ORIGEM[1], ORIGEM[0] + L, ORIGEM[1] + L, SEMENTE);
    for (const b of de) expect(doWorker).toContain(b);
    trocarMemoriaHidro(fria);
  });

  it('os números saem iguais aos de uma memória fria (borda, hidrografia e a grama da beira)', () => {
    const ler = (): number[] => {
      const v: number[] = [];
      for (const [x, z] of pontos()) {
        v.push(aguaComBordaEm(x, z, SEMENTE).borda, hidroDoRelevo(x, z, SEMENTE).distAgua);
      }
      for (let x = 0; x < 64; x += 32) {
        const m = margemDaGramaNaArea(ORIGEM[0] + 16 + x, ORIGEM[1] + 16, 32, 32, SEMENTE);
        for (let k = 0; k < 32; k += 3.1) v.push(m ? m.crescer(ORIGEM[0] + 16 + x + k, ORIGEM[1] + 16 + k) : -1);
      }
      return v;
    };
    const antes = trocarMemoriaHidro();
    const frio = ler();
    trocarMemoriaHidro();
    instalarBacias(SEMENTE, doWorker);
    const instalado = ler();
    trocarMemoriaHidro(antes);
    expect(instalado).toEqual(frio);
  });
});
