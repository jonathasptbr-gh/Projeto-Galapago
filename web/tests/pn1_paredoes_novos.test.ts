/** PN1: os paredões novos (`sim/mapa/paredoes_novos`), a regra em várias sementes. */
import { afterEach, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { ANDA, paredeDoChunk } from '../src/sim/mapa/paredoes_novos';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { gigantesDoRelevo } from '../src/sim/mapa/relevo';

const SEMENTES = [42, 7, 2024];
const chaoDe = (s: number) => {
  const lidos = new Map<string, number>();
  return (x: number, z: number): number => { const k = `${x},${z}`; let v = lidos.get(k); if (v === undefined) lidos.set(k, v = alturaJogoEm(x, z, s)); return v; };
};
/** Os chunks em volta do primeiro gigante. */
const chunks = (s: number): Array<[number, number]> => { const g = gigantesDoRelevo(s)[0], cx = Math.floor(g.x / TAMANHO_CHUNK), cz = Math.floor(g.z / TAMANHO_CHUNK); return [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i): [number, number] => [cx + i, cz + j])); };

afterEach(() => { PAREDOES_NOVOS.ligada = false; });

describe('os paredões novos', () => {
  it.each(SEMENTES)('semente %i: volumes só na parede: no chão em que ela anda, nada passa da altura de um bloco caído', (s) => {
    PAREDOES_NOVOS.ligada = true;
    const chao = chaoDe(s);
    let blocos = 0, noChao = 0, pior = 0, saliente = 0;
    for (const [cx, cz] of chunks(s)) {
      const m = paredeDoChunk(cx, cz, s, chao);
      if (!m) continue;
      expect(m.pos.every(Number.isFinite)).toBe(true);
      const triangulos = (m.ind.length + m.grandes.length) / 3;
      expect(triangulos).toBeLessThan(9000);
      blocos += triangulos;
      for (let i = 0; i < m.pos.length; i += 3) {
        const x = cx * TAMANHO_CHUNK + m.pos[i], z = cz * TAMANHO_CHUNK + m.pos[i + 2], sobe = m.pos[i + 1] - alturaJogoEm(x, z, s);
        // As lâminas do capim, que não são rocha, ficam de fora.
        if (m.cor[(i / 3) * 4 + 3] < 110) continue;
        if (sobe > 1) saliente++;
        // Manso na largura do corpo dela: num rasgo mais estreito ela não cabe.
        const g = Math.max(...[0.4, 0.7].map((q) => Math.hypot(alturaJogoEm(x + q, z, s) - alturaJogoEm(x - q, z, s), alturaJogoEm(x, z + q, s) - alturaJogoEm(x, z - q, s)) / (2 * q)));
        if (g < 0.8 * ANDA) { noChao++; pior = Math.max(pior, sobe); }
      }
    }
    process.stdout.write(`PAREDÕES ${s}: ${JSON.stringify({ blocos, noChao, pior: +pior.toFixed(2), saliente })}\n`);
    expect(blocos).toBeGreaterThan(5000);
    expect(saliente).toBeGreaterThan(500);
    expect(pior).toBeLessThan(0.8);
  });

  it('o mesmo chunk dá sempre a mesma malha, e desligados não há nenhuma', () => {
    const [c] = chunks(42).slice(4), chao = chaoDe(42);
    expect(paredeDoChunk(...c, 42, chao)).toBeNull();
    PAREDOES_NOVOS.ligada = true;
    const a = paredeDoChunk(...c, 42, chao);
    paredeDoChunk(c[0] + 1, c[1], 42, chao);
    expect(paredeDoChunk(...c, 42, chaoDe(42))).toEqual(a);
    expect(a).not.toBeNull();
  });
});
