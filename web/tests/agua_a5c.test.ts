import { describe, expect, it } from 'vitest';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, aguaFixaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { distanciaMargem } from '../src/sim/agua_margem';

/**
 * Água A5c — bordas dos rios sem ponta nem polígono. O contorno medido é o do
 * desenho: a distância à margem na treliça de 0,5 u (como `margemDoChunk`),
 * cortada em zero nos triângulos NW–SE, como a lâmina a interpola.
 */
const P = 0.5, L = 32, HALO = 6;

/** Viradas (graus) do contorno D = 0 numa janela 16×16 u: com e sem o contorno analítico. */
function viradasDaMargem(semente: number, ox: number, oz: number): [number[], number[]] {
  const lado = L + 1 + 2 * HALO;
  const nivel = new Float32Array(lado * lado).fill(Number.NaN), chao = new Float32Array(lado * lado);
  const borda = new Float32Array(lado * lado);
  for (let z = 0; z < lado; z++) for (let x = 0; x < lado; x++) {
    const wx = ox + (x - HALO) * P, wz = oz + (z - HALO) * P, k = z * lado + x;
    chao[k] = alturaProcedural(wx, wz, semente, 'jogo');
    const e = aguaComBordaEm(wx, wz, semente);
    borda[k] = e.borda;
    if (e.agua) nivel[k] = e.agua.nivel;
  }
  return [viradas(distanciaMargem(nivel, chao, lado, lado, P, 2, borda), lado),
    viradas(distanciaMargem(nivel, chao, lado, lado, P, 2), lado)];
}

function viradas(D: Float32Array, lado: number): number[] {
  const pontos = new Map<string, [number, number]>(), viz = new Map<string, string[]>();
  const cruza = (i: number, j: number): string | null => {
    if ((D[i] > 0) === (D[j] > 0)) return null;
    const t = D[i] / (D[i] - D[j]), chave = i < j ? `${i}-${j}` : `${j}-${i}`;
    pontos.set(chave, [i % lado + (j % lado - i % lado) * t, Math.floor(i / lado) + (Math.floor(j / lado) - Math.floor(i / lado)) * t]);
    return chave;
  };
  const liga = (a: string, b: string): void => {
    if (!viz.has(a)) viz.set(a, []);
    if (!viz.has(b)) viz.set(b, []);
    viz.get(a)!.push(b);
    viz.get(b)!.push(a);
  };
  for (let z = HALO; z < HALO + L; z++) for (let x = HALO; x < HALO + L; x++) {
    const a = z * lado + x, b = a + 1, s = a + lado, d = s + 1;
    for (const [p, q, r] of [[a, d, b], [a, s, d]]) {
      const ks = [cruza(p, q), cruza(q, r), cruza(r, p)].filter((k): k is string => k !== null);
      if (ks.length === 2) liga(ks[0], ks[1]);
    }
  }
  const out: number[] = [];
  for (const [k, vs] of viz) {
    if (vs.length !== 2) continue;
    const p = pontos.get(k)!, a = pontos.get(vs[0])!, c = pontos.get(vs[1])!;
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = c[0] - p[0], vz = c[1] - p[1];
    if (Math.hypot(ux, uz) < 1e-4 || Math.hypot(vx, vz) < 1e-4) continue;
    out.push(Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) * 180 / Math.PI);
  }
  return out;
}

/** Janelas ao longo dos rios (trechos, curvas, foz e confluências) de uma semente. */
function janelas(semente: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let gz = -1; gz <= 0; gz++) for (let gx = -1; gx <= 0; gx++) {
    for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
      const n = r.pontos.length / 2;
      for (const i of [Math.floor(n * 0.5), n - 3, n - 1]) {
        out.push([Math.floor(r.pontos[i * 2]) - 8, Math.floor(r.pontos[i * 2 + 1]) - 8]);
      }
    }
  }
  return out;
}

describe('água A5c — margem dos rios contínua', () => {
  it('a linha fina contém os pontos do rio e não vira mais que 30° por vértice', () => {
    let maior = 0, rios = 0;
    for (const semente of [42, 7, 1234]) for (let gz = -2; gz <= 1; gz++) for (let gx = -2; gx <= 1; gx++) {
      for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
        rios++;
        const n = r.pontos.length / 2 - 1, f = r.fino;
        expect(f.length / 2 - 1).toBe(n * 4);
        for (let i = 0; i <= n; i++) {
          expect(f[i * 8]).toBe(r.pontos[i * 2]);
          expect(f[i * 8 + 1]).toBe(r.pontos[i * 2 + 1]);
        }
        for (let j = 1; j < n * 4; j++) {
          const ax = f[j * 2] - f[j * 2 - 2], az = f[j * 2 + 1] - f[j * 2 - 1];
          const bx = f[j * 2 + 2] - f[j * 2], bz = f[j * 2 + 3] - f[j * 2 + 1];
          maior = Math.max(maior, Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 180 / Math.PI);
        }
      }
    }
    expect(rios).toBeGreaterThan(80);
    // Na linha de 2 u a curva mais fechada virava 74° num vértice (P99: 38°);
    // na fina, no máximo ~27°.
    expect(maior).toBeLessThan(30);
  });

  // L16: o caso passava de 10 s sozinho; cada semente mede num caso próprio
  // (em memória) e a regra, que soma as duas, fica no caso final.
  const SEMENTES_CONTORNO = [42, 7];
  const viradasPorSemente = new Map<number, [number[], number[]]>();
  function viradasDaSemente(semente: number): [number[], number[]] {
    let r = viradasPorSemente.get(semente);
    if (!r) {
      r = [[], []];
      for (const [ox, oz] of janelas(semente)) {
        const [v, antes] = viradasDaMargem(semente, ox, oz);
        r[0].push(...v);
        r[1].push(...antes);
      }
      viradasPorSemente.set(semente, r);
    }
    return r;
  }

  it.each(SEMENTES_CONTORNO)('contorno da margem medido nas janelas dos rios (semente %i)', (semente) => {
    const [v, antes] = viradasDaSemente(semente);
    expect(v.length).toBeGreaterThan(0);
    expect(antes.length).toBeGreaterThan(0);
  });

  it('a linha d\'água não anda em escada: sem dentes nem quinas no contorno desenhado', () => {
    let vertices = 0, quinas = 0, quinasSem = 0, verticesSem = 0;
    const todas: number[] = [];
    for (const semente of SEMENTES_CONTORNO) {
      const [v, antes] = viradasDaSemente(semente);
      vertices += v.length;
      quinas += v.filter((a) => a > 60).length;
      todas.push(...v);
      verticesSem += antes.length;
      quinasSem += antes.filter((a) => a > 60).length;
    }
    todas.sort((a, b) => a - b);
    expect(vertices).toBeGreaterThan(2000);
    // Sem o contorno analítico (a regra antiga), a margem caía no vértice seco
    // e seguia a treliça: dezenas de quinas de 90° por janela. (A8c: o chão
    // agora cruza o nível rente à beira da lâmina, então até a regra antiga
    // erra menos — 2,5% de quinas, antes mais de 10%; o contorno segue
    // necessário.)
    expect(quinasSem / verticesSem).toBeGreaterThan(0.01);
    // Com ele (medido: 5 quinas em 14.108 vértices, P50 0,4°, P99 23° — as
    // janelas pegam foz e confluência de propósito): curva, não serrote.
    expect(todas[Math.floor(todas.length * 0.5)]).toBeLessThan(1);
    // N4: as janelas da foz pegam agora o delta — as pontas de terra entre o
    // canal e a frente do lóbulo e a barra de foz são cúspides de propósito, e
    // na treliça de 0,5 u viram vértices de 30–45°: P99 medido 32,8° (sem
    // delta, < 30°). As quinas de verdade (> 60°) seguem ~0,1%.
    expect(todas[Math.floor(todas.length * 0.99)]).toBeLessThan(35);
    // N4: a beira do lago pelo relevo encosta em algumas poças do banhado em
    // gargalos estreitos (medido 0,11%, com ou sem delta; era 5 em 14.108).
    expect(quinas / vertices).toBeLessThan(0.0015);
  });

  it('confluência: a junção arredonda a ponta de terra e a lâmina desce sem degrau', () => {
    let juncoes = 0;
    for (const semente of [42, 7]) for (let gz = -2; gz <= 1; gz++) for (let gx = -2; gx <= 1; gx++) {
      for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
        if (!r.afluente) continue;
        juncoes++;
        const n = r.pontos.length / 2 - 1, jx = r.pontos[n * 2], jz = r.pontos[n * 2 + 1];
        for (let dz = -4; dz <= 4; dz += 0.5) for (let dx = -4; dx <= 4; dx += 0.5) {
          const a = aguaFixaEm(jx + dx, jz + dz, semente), b = aguaFixaEm(jx + dx + 0.5, jz + dz, semente);
          // Duas lâminas vizinhas: a de cima desce em rampa até a de baixo
          // (≤ 0,5 por unidade além do contorno, mais o declive do rio).
          if (a && b) expect(Math.abs(a.nivel - b.nivel), `${semente} ${gx},${gz} +${dx},${dz}`).toBeLessThan(0.3);
        }
      }
    }
    expect(juncoes).toBeGreaterThan(10);
  });
});
