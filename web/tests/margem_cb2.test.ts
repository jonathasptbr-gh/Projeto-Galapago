import { describe, expect, it } from 'vitest';
import { aguaComBordaEm, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { gramaDosChunks, margemDaGramaNaArea } from '../src/sim/mapa/grama_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * CB2 — beira exuberante (operador, 2026-12-13, depois de um print no
 * aparelho): a grama fica gradualmente MAIOR conforme se aproxima do rio (o
 * tapete baixo da CB leu como grama rasa); a mancha de lama ganha uma
 * descida do lado do campo com a grama baixa; nada nasce na água.
 */
const S = 42;
const TRECHOS: Array<[number, number]> = [[131, 190], [141, 203]];

function chunksEm(x: number, z: number): Array<[number, number]> {
  const cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK);
  const out: Array<[number, number]> = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push([cx + dx, cz + dz]);
  return out;
}

describe('CB2 — beira exuberante: grama alta e descidas de lama', () => {
  for (const [px, pz] of TRECHOS) {
    it(`em ${px},${pz}: a grama rente à água é bem mais alta que no campo, e nada na água`, () => {
      // Altura média (coluna y da matriz) dos fios e cartões por faixa de distância.
      const soma = { perto: 0, meio: 0, longe: 0 }, n = { perto: 0, meio: 0, longe: 0 };
      let naAgua = 0, maisAlta = 0;
      for (const { lote } of gramaDosChunks(chunksEm(px, pz), S)) {
        for (const [m, total] of [[lote.matrizesTufos, lote.tufos], [lote.matrizesCartoes, lote.cartoes]] as const) {
          for (let i = 0; i < total; i++) {
            const o = i * 16;
            const d = -aguaComBordaEm(m[o + 12], m[o + 14], S).borda;
            if (d < 0) naAgua++;
            const h = Math.hypot(m[o + 4], m[o + 5], m[o + 6]);
            maisAlta = Math.max(maisAlta, h);
            const faixa = d < 1 ? 'perto' : d < 2 ? 'meio' : d > 3.5 ? 'longe' : null;
            if (!faixa) continue;
            soma[faixa] += h;
            n[faixa]++;
          }
        }
      }
      const perto = soma.perto / n.perto, meio = soma.meio / n.meio, longe = soma.longe / n.longe;
      expect(naAgua).toBe(0);
      // Medido (2026-12-13): rente à água ~0,64–0,67 u, a 1–2 u ~0,53–0,6,
      // longe ~0,35. Antes da CB2 a orla deixava a beira a ~0,15 (~0,4 do campo).
      expect(perto).toBeGreaterThan(1.6 * longe);
      expect(meio).toBeGreaterThan(1.25 * longe);
      expect(perto).toBeGreaterThan(meio);
      // A esfera do balde de desenho cobre a instância mais alta (`ALTURA_MAX_INSTANCIA` 1,6).
      expect(maisAlta).toBeLessThan(1.6);
    });
  }

  it('na descida da mancha de lama a grama é baixa; ao lado, alta', () => {
    const [px, pz] = TRECHOS[0];
    const m = margemDaGramaNaArea(px - 20, pz - 14, 40, 28, S)!;
    let descida = 0, comLama = 0, alta = 0;
    for (let z = pz - 13; z < pz + 13; z += 0.5) {
      for (let x = px - 19; x < px + 19; x += 0.5) {
        const d = -aguaComBordaEm(x, z, S).borda;
        if (d < 0.6 || d > 2.5) continue;
        const k = m.crescer(x, z);
        if (k > 1.6) alta++;
        if (k >= 0.95) continue;
        descida++;
        // A descida só nasce onde há lama com causa na beira, logo abaixo.
        let lama = 0;
        for (let s = 0; s <= d + 0.5; s += 0.25) {
          for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
            const qx = x + ox * s, qz = z + oz * s;
            if (aguaComBordaEm(qx, qz, S).borda > -0.6) lama = Math.max(lama, margemVivaDoRelevo(qx, qz, S).lama);
          }
        }
        if (lama > 0.4) comLama++;
      }
    }
    // Medido (2026-12-13): ~60 pontos de descida (0,5 u) na lama do lado de
    // lá do rio, contra ~1000 de grama alta na mesma faixa de distância.
    expect(descida).toBeGreaterThan(15);
    expect(descida).toBeLessThan(alta / 5);
    expect(comLama).toBe(descida);
  });

  it('longe da água a grama não muda (fator 1)', () => {
    const m = margemDaGramaNaArea(111, 176, 40, 28, S)!;
    let fora = 0;
    for (let z = 176; z < 204; z += 1) {
      for (let x = 111; x < 151; x += 1) {
        if (-aguaComBordaEm(x, z, S).borda > 4.5 && m.crescer(x, z) !== 1) fora++;
      }
    }
    expect(fora).toBe(0);
  });
});
