import { beforeAll, describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';

/**
 * Água A8c — a lâmina rente ao chão e os barrancos íngremes. O perfil do
 * leito segue o nível: na beira da lâmina o chão fica só `LABIO` sob a água
 * (antes, 0,1–0,4 u: a água parecia uma placa suspensa sobre o chão em volta).
 */
const S = 42;

describe('água A8c — nível rente e barrancos', () => {
  it('o chão logo fora da lâmina do rio fica rente ao nível (sem placa suspensa)', () => {
    const b = descreverBacia(0, 0, S, baseJogo);
    const passo = 0.5;
    const gaps: number[] = [];
    for (const r of b.rios) {
      const nf = r.fino.length / 2 - 1;
      // Da nascente até antes da foz (o lago tem margem própria).
      for (let i = 4; i < nf * 0.85; i += 3) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        for (const lado of [-1, 1]) {
          const nx = (-sz / l) * lado, nz = (sx / l) * lado;
          let nivel = NaN;
          for (let d = 0; d < 6; d += passo / 5) {
            const a = aguaEm(px + nx * d, pz + nz * d, S, baseJogo);
            if (a.agua) { nivel = a.agua.nivel; continue; }
            if (Number.isFinite(nivel) && a.borda > -Infinity) gaps.push(nivel - a.chao);
            break;
          }
        }
      }
    }
    gaps.sort((a, c) => a - c);
    expect(gaps.length).toBeGreaterThan(300);
    // Medido: P50 ~0,03, P90 ~0,06 (antes da A8c: P50 0,13, P90 0,19).
    expect(gaps[Math.floor(gaps.length * 0.5)]).toBeLessThan(0.07);
    expect(gaps[Math.floor(gaps.length * 0.9)]).toBeLessThan(0.1);
  });

  describe('barrancos', () => {
    // Pela regra, em várias sementes (N6: sem canal cortado no plano, a
    // semente 42 sozinha ficou com ~0,5% de paredes; o corte fundo é a
    // garganta da serra, mais na 7). R5: a garganta conta também — ela tem
    // saídas em rampa de laje, alternando os lados (antes ficava de fora: até
    // 146 u presos na semente 7).
    let lados = 0, paredes = 0, maiorPreso = 0;
    // Uma semente por preparo: as quatro juntas passavam do limite de tempo.
    for (const S of [42, 7, 3, 11]) beforeAll(() => { for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0]]) {
      for (const r of descreverBacia(gx, gz, S, baseJogo).rios) {
        const nf = r.fino.length / 2 - 1;
        let preso = 0;
        for (let i = 2; i < nf - 2; i += 2) {
          const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
          const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
          const l = Math.hypot(sx, sz);
          let n = 0;
          for (const lado of [-1, 1]) {
            const nx = (-sz / l) * lado, nz = (sx / l) * lado;
            let sobe = 0;
            // B9: a altura em d + 0,25 é a h0 do passo seguinte; antes cada
            // ponto era amostrado duas vezes (mesmos pontos, mesma conta).
            let h1 = aguaEm(px, pz, S, baseJogo).chao;
            for (let d = 0; d < 5; d += 0.25) {
              const h0 = h1;
              h1 = aguaEm(px + nx * (d + 0.25), pz + nz * (d + 0.25), S, baseJogo).chao;
              // Mais íngreme que andar (45°) conta como parede.
              if (h1 - h0 > 0.25) sobe += h1 - h0;
            }
            lados++;
            // Acima do pulo (0,8 u) a parede não se transpõe.
            if (sobe > 0.8) { paredes++; n++; }
          }
          preso = n === 2 ? preso + 2 : 0;
          maiorPreso = Math.max(maiorPreso, preso);
        }
      }
    } });
    it('acima do pulo são ocasionais e não prendem o lobo num trecho longo', () => {
    // Medido na semente 42 antes da N6: ~4,5% dos lados, nenhum canal fechado
    // além de ~10 u. Depois (6 bacias): 0,5% (42), 2,8% (7), 1,3% (3), 0,2%
    // (11); fora da garganta, nenhum canal fechado. R5, com a garganta: o
    // maior trecho fechado mede 10 (semente 7; antes 146).
    expect(paredes / lados).toBeGreaterThan(0.01);
    expect(paredes / lados).toBeLessThan(0.1);
    expect(maiorPreso).toBeLessThan(16);
    });
  });

  it('o barranco vai para a curva de fora e entra na margem viva', () => {
    let fora = 0, dentro = 0;
    for (let x = -100; x < 300; x += 1.3) for (let z = 100; z < 300; z += 1.3) {
      const m = margemVivaEm(x, z, S, baseJogo);
      if (m.barranco < 0.5) continue;
      if (m.curva < -0.25) fora++;
      if (m.curva > 0.25) dentro++;
    }
    expect(fora).toBeGreaterThan(20);
    expect(dentro).toBeLessThan(fora * 0.1);
  });
});
