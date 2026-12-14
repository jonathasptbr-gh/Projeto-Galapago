import { describe, expect, it } from 'vitest';
import { SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela, novaMemoriaJanela, TETO_CHUNKS_MEMORIA } from '../src/sim/mapa/janela';
import { chunksDaJanela, prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { origemDoSelo } from '../src/mundo_chunks';

/**
 * M-L4 (RV-M, 2026-12-14): o Worker guarda, entre pedidos, os chunks do mapa
 * e o campo de relevo sem edições da última janela. Numa caminhada (leste,
 * diagonal, volta e um selo no meio), cada preparo com a memória é igual,
 * campo a campo, ao preparo do zero; a memória não passa do teto e o que sai
 * dela é cópia (transferir não estraga a memória).
 */

class Hash {
  h = 0x811c9dc5 >>> 0;
  private readonly f = new Float64Array(1);
  private readonly b = new Uint8Array(this.f.buffer);
  num(v: number): void {
    this.f[0] = v;
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.b[i], 0x01000193) >>> 0;
  }
  val(v: unknown): void {
    if (v === null || v === undefined) return this.num(v === null ? -7 : -8);
    if (typeof v === 'number') return this.num(v);
    if (typeof v === 'boolean') return this.num(v ? -1 : -2);
    if (typeof v === 'string') { this.num(v.length); for (let i = 0; i < v.length; i++) this.num(v.charCodeAt(i)); return; }
    if (typeof v === 'function') return;
    if (ArrayBuffer.isView(v)) { const a = v as unknown as ArrayLike<number>; this.num(a.length); for (let i = 0; i < a.length; i++) this.num(a[i]); return; }
    if (Array.isArray(v)) { this.num(v.length); for (const x of v) this.val(x); return; }
    for (const k of Object.keys(v as object).sort()) { if (k === 'ms') continue; this.val(k); this.val((v as Record<string, unknown>)[k]); }
  }
}

/** O preparo inteiro, com os chunks do mapa em ordem de chave (a ordem da memória muda). */
function hashDoPreparo(d: DadosJanelaPreparados): string {
  const h = new Hash();
  h.val({ ...d, chunksMapa: undefined });
  const chunks = [...(d.chunksMapa ?? [])].sort((a, b) => a.cx - b.cx || a.cz - b.cz);
  h.val(chunks);
  return h.h.toString(16);
}

/** Caminhada: leste, leste, diagonal, volta para oeste e um selo no meio. */
const PASSOS: Array<[number, number]> = [[0, 0], [16, 0], [32, 16], [16, 16]];

describe('M-L4 — memória do Worker entre pedidos', () => {
  it.each([42, 7, 1234])('semente %i: cada preparo da caminhada é igual ao feito do zero', (semente) => {
    const [ox, oz] = origemDoSelo(semente);
    const memoria = novaMemoriaJanela(semente);
    let anteriores = new Set<string>();
    const selo: EdicaoRelevo = { x: ox + 56.5, z: oz + 40.5, ...SELO_RELEVO.cratera };
    PASSOS.forEach(([dx, dz], k) => {
      const x = ox + dx, z = oz + dz;
      const todos = chunksDaJanela(x, z);
      // Como o jogo: o Worker prepara só os chunks que a cena ainda não tem.
      const novos = k === 0 ? todos : todos.filter((c) => !anteriores.has(c.join()));
      anteriores = new Set(todos.map((c) => c.join()));
      const edicoes = k >= 2 ? [selo] : [];
      const comMemoria = prepararJanela(x, z, semente, novos, edicoes, undefined, undefined, { estatico: true, memoria });
      const doZero = prepararJanela(x, z, semente, novos, edicoes, undefined, undefined, { estatico: true });
      expect(hashDoPreparo(comMemoria), `passo ${k} (${x}, ${z})`).toBe(hashDoPreparo(doZero));
      // O que sai é cópia: zerar (como a transferência faz) não toca a memória.
      for (const c of comMemoria.chunksMapa ?? []) c.h.fill(0);
    });
    expect(memoria.chunks.size).toBeLessThanOrEqual(TETO_CHUNKS_MEMORIA);
    // O campo guardado é o da última janela, sem a cratera.
    const ultimo = PASSOS[PASSOS.length - 1];
    expect(Array.from(memoria.campo!.base)).toEqual(Array.from(gerarJanela(ox + ultimo[0], oz + ultimo[1], semente).relevo!.base));
  });

  it('o teto: a memória guarda no máximo TETO_CHUNKS_MEMORIA chunks e solta os mais antigos', () => {
    const memoria = novaMemoriaJanela(42);
    // 5 janelas sem sobreposição: 125 chunks pedidos.
    for (let k = 0; k < 5; k++) gerarJanela(k * 400, 0, 42, memoria);
    expect(memoria.chunks.size).toBe(TETO_CHUNKS_MEMORIA);
    // A última janela inteira continua guardada.
    for (const [cx, cz] of chunksDaJanela(1600, 0)) expect(memoria.chunks.has(`${cx},${cz}`)).toBe(true);
    // Outra semente não usa a memória (nem a muda).
    const antes = memoria.chunks.size;
    expect(gerarJanela(0, 0, 7, memoria).relevo!.base).toEqual(gerarJanela(0, 0, 7).relevo!.base);
    expect(memoria.chunks.size).toBe(antes);
  });
});
