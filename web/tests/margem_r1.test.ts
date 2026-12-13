import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo } from '../src/sim/mapa/relevo';
import { gramaDoChunk } from '../src/sim/mapa/grama_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R1 — receita de margem e gramado até a água. Cada lado do rio ganha uma
 * receita contínua (`ReceitaMargem`); o primeiro tipo novo é o gramado: a
 * encosta mansa e larga com a grama até a beira e uns fios deitados na água.
 */
const S = 42;

/** Lados de rio (ponto a 2 u do eixo, normal) das bacias em volta da origem. */
function lados(): { x: number; z: number; nx: number; nz: number }[] {
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
    for (const r of descreverBacia(gx, gz, S, baseJogo).rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf * 0.9; i += 4) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        for (const lado of [-1, 1]) out.push({ x: px, z: pz, nx: (-sz / l) * lado, nz: (sx / l) * lado });
      }
    }
  }
  return out;
}

describe('R1 — receita de margem e gramado até a água', () => {
  it('o gramado é um tipo entre outros: nasce no trecho reto, fora do barranco', () => {
    let total = 0, gramado = 0, comBarranco = 0, naCurva = 0;
    for (const l of lados()) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      total++;
      if (m.gramado < 0.7) continue;
      gramado++;
      if (m.barranco > 0.3) comBarranco++;
      if (Math.abs(m.curva) > 0.7) naCurva++;
    }
    // Medido na semente 42: ~14% dos lados com gramado pleno.
    expect(gramado / total).toBeGreaterThan(0.06);
    expect(gramado / total).toBeLessThan(0.3);
    expect(comBarranco).toBe(0);
    expect(naCurva).toBe(0);
  });

  it('a margem do gramado é encosta mansa e o chão segue rente à água', () => {
    const folgas: number[] = [];
    const subida = (gramado: boolean): number[] => {
      const out: number[] = [];
      for (const l of lados()) {
        const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
        if (gramado ? m.gramado < 0.7 : m.gramado > 0.05 || m.barranco > 0.05) continue;
        // Da linha d'água para fora: a maior subida em 0,25 u nos 2 u seguintes.
        let beira = NaN, maior = 0, nivel = NaN;
        for (let d = 0; d < 7; d += 0.05) {
          const a = aguaEm(l.x + l.nx * d, l.z + l.nz * d, S, baseJogo);
          if (a.agua) { nivel = a.agua.nivel; continue; }
          if (!Number.isFinite(beira)) {
            beira = d;
            if (Number.isFinite(nivel)) folgas.push(nivel - a.chao);
          }
          if (d > beira + 2) break;
          const h1 = aguaEm(l.x + l.nx * (d + 0.25), l.z + l.nz * (d + 0.25), S, baseJogo).chao;
          maior = Math.max(maior, h1 - a.chao);
        }
        if (Number.isFinite(beira)) out.push(maior);
      }
      return out.sort((a, b) => a - b);
    };
    const g = subida(true), o = subida(false);
    expect(g.length).toBeGreaterThan(50);
    const mediana = (v: number[]): number => v[Math.floor(v.length / 2)];
    // O gramado sobe bem mais devagar que a margem comum de chão baixo
    // (medido: mediana da maior subida em 0,25 u, 0,05 contra 0,21).
    expect(mediana(g)).toBeLessThan(0.06);
    expect(mediana(g)).toBeLessThan(mediana(o) * 0.7);
    // Rente à água como na A8c (P90 < 0,1): a água não fica suspensa.
    folgas.sort((a, b) => a - b);
    expect(folgas[Math.floor(folgas.length * 0.9)]).toBeLessThan(0.1);
  });

  it('a grama vai até a beira, com os fios rentes deitados para a água, e não entra nela', () => {
    // Um trecho de gramado medido na semente 42 (rio da bacia 0,0). Chão da
    // beira (2026-12-13): os fios deitados DENTRO d'água saíram (cobriam ~3/4
    // do fio d'água); os rentes à linha, em terra, continuam deitando.
    const cx = Math.floor(145 / TAMANHO_CHUNK), cz = Math.floor(206 / TAMANHO_CHUNK);
    let naAgua = 0, deitados = 0, beira = 0;
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const lote = gramaDoChunk(cx + dx, cz + dz, S);
      const m = lote.matrizesTufos;
      for (let i = 0; i < lote.tufos; i++) {
        const x = m[i * 16 + 12], z = m[i * 16 + 14];
        const b = aguaComBordaEm(x, z, S).borda;
        if (b > 0) naAgua++;
        if (!(b > -0.3 && b <= 0)) continue;
        beira++;
        if (Math.abs(m[i * 16 + 9]) > 0.02) deitados++;
      }
    }
    // Medido: 882 fios a menos de 0,3 u da linha d'água (toda a beira dos
    // cinco chunks), 119 deitados (só os do gramado deitam).
    expect(beira).toBeGreaterThan(400);
    expect(naAgua).toBe(0);
    expect(deitados).toBeGreaterThan(60);
  });
});
