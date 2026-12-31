import { describe, expect, it } from 'vitest';
import { fluxoVisual } from '../src/sim/agua_fluidez';
import {
  aguaEm, decorDaMargem, descreverBacia, margemVivaEm, saidaEm, type Rio,
} from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { naMontanha } from './apoio/na_montanha';

/**
 * R5 — laje de pedra. Onde o rio tem energia na serra (declive forte) e em
 * toda garganta da N6, a margem e o leito são rocha; na laje o rio desce em
 * quedinhas d'água (poço de nível único e queda na borda da laje seguinte); e
 * a garganta tem saídas — rampas de laje alternando os lados — para o lobo
 * não ficar preso no leito. Tudo por regra, em várias sementes e bacias.
 */
const BACIAS = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const SEMENTES = [42, 7, 3, 11, 99, 5];

const cache = new Map<number, Rio[]>();
function rios(s: number): Rio[] {
  let r = cache.get(s);
  if (!r) {
    // O rio que toca a montanha segue outra regra (`montanha_rios`, `montanha_margem`).
    r = BACIAS.flatMap(([gx, gz]) => descreverBacia(gx, gz, s, baseJogo).rios).filter((q) => !naMontanha(q.pontos, s));
    cache.set(s, r);
  }
  return r;
}

/** Ponto e direção do eixo à fração `t` (0..1) do segmento `i → i + 1` de `pontos`. */
function noSegmento(r: Rio, i: number, t: number): [number, number, number, number] {
  const ax = r.pontos[i * 2], az = r.pontos[i * 2 + 1], bx = r.pontos[i * 2 + 2], bz = r.pontos[i * 2 + 3];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  return [ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / l, (bz - az) / l];
}

describe('laje de pedra, quedinhas d\'água e garganta transitável', () => {
  it.each(SEMENTES)('semente %i: laje só na serra com força e em toda garganta; nada no rio do campo', (s) => {
    let laje = 0, garganta = 0;
    for (const r of rios(s)) {
      for (let i = 0; i < r.laje.length; i++) {
        if (r.laje[i] > 0.5) {
          laje++;
          expect(r.serra[i], 'laje fora da serra').toBeGreaterThan(0.2);
        }
        // Fora da serra, nada (a garganta, que já vem pesada pela serra, no máximo).
        expect(r.laje[i]).toBeLessThanOrEqual(Math.max(r.serra[i], r.serra[i] < 0.2 ? 0 : 1) + 1e-6);
        if (r.garganta[i] > 0.5) {
          garganta++;
          expect(r.laje[i]).toBeGreaterThanOrEqual(r.garganta[i] - 1e-6);
        }
      }
    }
    // Medido (9 bacias): 47–89 pontos de 2 u com laje por semente.
    expect(laje).toBeGreaterThan(20);
    if (s === 7) expect(garganta).toBeGreaterThan(10);
  });

  it.each(SEMENTES)('semente %i: quedinhas na laje — o nível cai de uma vez e o leito segue andável', (s) => {
    let quedas = 0;
    for (const r of rios(s)) {
      for (let i = 1; i < r.niveis.length; i++) expect(r.niveis[i]).toBeLessThanOrEqual(r.niveis[i - 1] + 1e-9);
      for (let i = 0; i < r.queda.length; i++) {
        const h = r.queda[i];
        if (h <= 0) continue;
        quedas++;
        expect(r.laje[i] > 0.5 || r.laje[i + 1] > 0.5, 'queda fora da laje').toBe(true);
        expect(h).toBeGreaterThanOrEqual(0.14);
        expect(h).toBeLessThanOrEqual(0.6 + 1e-9);
        // Pelo eixo: o nível da água no poço de cima e no de baixo, e o
        // leito sem degrau mais íngreme que 45° (a falésia da regra).
        const [x0, z0] = noSegmento(r, i, 0.05), [x1, z1] = noSegmento(r, i, 0.95);
        const a0 = aguaEm(x0, z0, s, baseJogo).agua, a1 = aguaEm(x1, z1, s, baseJogo).agua;
        if (!a0 || !a1) continue;
        expect(a0.nivel - a1.nivel, `queda em ${x0.toFixed(0)},${z0.toFixed(0)}`).toBeGreaterThan(0.8 * h);
        let antes = aguaEm(x0, z0, s, baseJogo).chao;
        let maior = 0, espuma = 0;
        for (let t = 0.1; t <= 0.951; t += 0.05) {
          const [x, z, dx, dz] = noSegmento(r, i, t);
          const ag = aguaEm(x, z, s, baseJogo);
          const passo = 0.05 * Math.hypot(r.pontos[i * 2 + 2] - r.pontos[i * 2], r.pontos[i * 2 + 3] - r.pontos[i * 2 + 1]);
          maior = Math.max(maior, Math.abs(ag.chao - antes) / passo);
          antes = ag.chao;
          // Água branca na queda, do jeito que o desenho lê (`fluxoVisual`).
          if (ag.agua) espuma = Math.max(espuma, fluxoVisual(ag.agua, x, z, [])[3]);
          void dx; void dz;
        }
        expect(maior, `degrau do leito em ${x0.toFixed(0)},${z0.toFixed(0)}`).toBeLessThan(1);
        expect(espuma).toBeGreaterThan(0.5);
      }
    }
    // Medido (9 bacias): 16–38 quedas por semente, altura mediana ~0,28 u.
    expect(quedas).toBeGreaterThan(8);
  });

  it('fora das quedas a água não ganha espuma de queda', () => {
    let rio = 0;
    for (const r of rios(42)) {
      for (let i = 2; i < r.queda.length - 2; i += 3) {
        if (r.queda[i] > 0 || r.queda[i - 1] > 0 || r.queda[i + 1] > 0) continue;
        const [x, z] = noSegmento(r, i, 0.5);
        const a = aguaEm(x, z, 42, baseJogo).agua;
        if (a?.tipo !== 'rio') continue;
        rio++;
        expect(a.queda ?? 0).toBe(0);
      }
    }
    expect(rio).toBeGreaterThan(200);
  });

  it.each([7, 3, 99])('semente %i: a saída da garganta é rampa que o lobo sobe (sem passo acima de 45°)', (s) => {
    let saidas = 0;
    for (const r of rios(s)) {
      for (let k = 0; k < r.saidas.length; k += 4) {
        const cx = r.saidas[k], cz = r.saidas[k + 1], nx = r.saidas[k + 2], nz = r.saidas[k + 3];
        let i = 0;
        while (r.pontos[i * 2] !== cx || r.pontos[i * 2 + 1] !== cz) i++;
        if (r.garganta[i] < 0.5) continue;
        saidas++;
        // No eixo da saída e a 1 u dele para cada lado ao longo do rio.
        for (const t of [-1, 0, 1]) {
          const px = cx + nz * t, pz = cz - nx * t;
          expect(saidaEm(r, px + nx * 3, pz + nz * 3)).toBeGreaterThan(0.99);
          // Da linha d'água para fora (a concha do leito é a de todo rio).
          let d0 = 0;
          while (d0 < 3 && aguaEm(px + nx * d0, pz + nz * d0, s, baseJogo).agua) d0 += 0.1;
          let h1 = aguaEm(px + nx * d0, pz + nz * d0, s, baseJogo).chao;
          const h0 = h1;
          for (let d = d0 + 0.25; d <= d0 + 5; d += 0.25) {
            const h = aguaEm(px + nx * d, pz + nz * d, s, baseJogo).chao;
            expect(h - h1, `saída em ${px.toFixed(0)},${pz.toFixed(0)}`).toBeLessThan(0.25);
            h1 = h;
          }
          // A rampa sobe de fato a parede da garganta (o corte da garganta
          // começa em 0,35 u além do normal; medido 0,7–3 u).
          expect(h1 - h0).toBeGreaterThan(0.5);
        }
      }
    }
    // Medido (9 bacias): 7, 5 e 4 saídas nas sementes 7, 3 e 99.
    expect(saidas).toBeGreaterThan(1);
  });

  it('a margem de laje é rocha: na margem viva, sem lama e sem raiz', () => {
    let pedra = 0, campo = 0;
    for (const s of [7, 3]) {
      for (const r of rios(s)) {
        const n = r.niveis.length - 1;
        for (let i = 2; i < n - 2; i += 2) {
          const [px, pz, dx, dz] = noSegmento(r, i, 0);
          const v = margemVivaEm(px - dz * 2, pz + dx * 2, s, baseJogo);
          if (r.laje[i] > 0.9 && r.laje[i - 1] > 0.9 && r.laje[i + 1] > 0.9) {
            pedra++;
            expect(v.laje).toBeGreaterThan(0.5);
            expect(v.lama).toBeLessThan(0.1);
            for (const d of decorDaMargem(px - 4, pz - 4, px + 4, pz + 4, s, baseJogo)) {
              if (d.tipo !== 'raiz') continue;
              expect(margemVivaEm(d.x, d.z, s, baseJogo).laje, `raiz na laje em ${d.x.toFixed(0)},${d.z.toFixed(0)}`).toBeLessThan(0.9);
            }
          } else if (r.serra[i] < 0.1 && i % 10 === 0) {
            campo++;
            expect(v.laje).toBe(0);
          }
        }
      }
    }
    expect(pedra).toBeGreaterThan(20);
    expect(campo).toBeGreaterThan(50);
  });
});
