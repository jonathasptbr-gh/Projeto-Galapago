import { describe, expect, it } from 'vitest';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo } from '../src/sim/mapa/relevo';

/** Água A8 — hierarquia (nascente fina, engrossa nas confluências) e margem irregular. */
const SEMENTES = [42, 7];
const BACIAS = [-2, -1, 0, 1];

/** Meia largura da lâmina medida pelo contorno: anda na normal da linha até a borda zerar. */
function meiaLargura(semente: number, x: number, z: number, nx: number, nz: number): number {
  let d = 0;
  while (d < 8 && aguaComBordaEm(x + nx * d, z + nz * d, semente).borda > 0) d += 0.05;
  return d;
}

describe('água A8 — rios orgânicos', () => {
  it('a nascente é um fio d\'água e o afluente chega mais fino que o principal', () => {
    let afluentes = 0;
    for (const semente of SEMENTES) for (const gz of BACIAS) for (const gx of BACIAS) {
      const b = descreverBacia(gx, gz, semente, baseJogo);
      for (const r of b.rios) {
        // Lâmina na nascente: ≤ 0,8 u (antes 1,54); no meio, ainda bem mais fina que na foz.
        expect(r.raios[0] * 0.7 * 2).toBeLessThanOrEqual(0.8 + 1e-9);
        if (!r.afluente) continue;
        afluentes++;
        const p = b.rios[0], n = r.raios.length - 1;
        const fx = r.pontos[n * 2], fz = r.pontos[n * 2 + 1];
        const j = Array.from({ length: p.raios.length }, (_, i) => i)
          .find((i) => p.pontos[i * 2] === fx && p.pontos[i * 2 + 1] === fz)!;
        expect(r.raio1, `${semente} ${gx},${gz}`).toBeLessThanOrEqual(0.75 * p.raios[j] + 1e-9);
      }
    }
    expect(afluentes).toBeGreaterThan(15);
  });

  it('o principal engrossa depois de cada confluência, não só com a distância', () => {
    let juncoes = 0;
    for (const semente of SEMENTES) for (const gz of BACIAS) for (const gx of BACIAS) {
      const b = descreverBacia(gx, gz, semente, baseJogo);
      const p = b.rios[0], np = p.raios.length - 1;
      const juntas = b.rios.filter((r) => r.afluente).map((r) => {
        const n = r.raios.length - 1;
        return Array.from({ length: np + 1 }, (_, i) => i)
          .find((i) => p.pontos[i * 2] === r.pontos[n * 2] && p.pontos[i * 2 + 1] === r.pontos[n * 2 + 1])!;
      });
      for (const j of juntas) {
        // Sem outra junção nos 18 pontos antes (10 + a rampa de 8 dela).
        if (j + 10 > np || j < 10 || juntas.some((k) => k < j && k >= j - 18)) continue;
        juncoes++;
        // Nos 10 pontos depois da junção o raio cresce mais que nos 10 antes.
        expect(p.raios[j + 10] - p.raios[j], `${semente} ${gx},${gz} junção ${j}`)
          .toBeGreaterThan(p.raios[j] - p.raios[j - 10] + 0.12 * p.raios[j]);
      }
    }
    expect(juncoes).toBeGreaterThan(10);
  });

  it('as margens não são paralelas: a largura varia ao longo do rio e de um lado ao outro', () => {
    const relativas: number[] = [];
    let assimetricos = 0, amostras = 0;
    for (const semente of SEMENTES) {
      const r = descreverBacia(0, 0, semente, baseJogo).rios[0];
      const n = r.raios.length - 1;
      for (let i = Math.floor(n * 0.4); i < Math.floor(n * 0.8); i++) {
        const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
        const tx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], tz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1];
        const l = Math.hypot(tx, tz), nx = -tz / l, nz = tx / l;
        const a = meiaLargura(semente, x, z, nx, nz), c = meiaLargura(semente, x, z, -nx, -nz);
        const nominal = r.raios[i] * 0.7;
        if (a < 0.05 || c < 0.05) continue;
        amostras++;
        relativas.push((a + c) / 2 / nominal);
        if (Math.abs(a - c) > 0.15 * nominal) assimetricos++;
      }
    }
    relativas.sort((p, q) => p - q);
    const q10 = relativas[Math.floor(relativas.length * 0.1)], q90 = relativas[Math.floor(relativas.length * 0.9)];
    expect(amostras).toBeGreaterThan(40);
    // A largura em relação à nominal varia ≥ 15% entre trechos (antes: igual).
    expect(q90 - q10).toBeGreaterThan(0.15);
    expect(assimetricos / amostras).toBeGreaterThan(0.2);
  });
});
