import { describe, expect, it } from 'vitest';
import {
  ALCANCE_DESENHO,
  CARTAO_AGRIAO,
  CARTAO_CIPERACEA,
  CARTAO_FOLHAS,
  cartaoPlano,
  cartoesDaBeira,
  quadrosDoJunco,
  type CartaoBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/relevo';
import { BEIRA_LADO, BOIA_RAIO_PX, BOIA_VAO, SEMENTE_BEIRA, texturaBeira } from '../src/grama_textura';

/**
 * Resto do lote L3: B7 (o desenho do que boia: folhas soltas, com vão). O
 * junco do B8 foi revisto no lote L7 (`margem_l7.test.ts`). A regra vale para qualquer semente — o atlas é conferido
 * em várias sementes e o mapa em várias sementes e janelas.
 */
const SEMENTES = [42, 7, 1234];
const JANELAS: [number, number][] = [[131, 190], [184, 122], [160, 146]];
const RAIO = 30;
const cache = new Map<string, PlantaBeira[]>();
function plantas(s: number, [cx, cz]: [number, number]): PlantaBeira[] {
  const k = `${s}:${cx},${cz}`;
  if (!cache.has(k)) cache.set(k, plantasDaBeiraDoRelevo(cx - RAIO, cz - RAIO, cx + RAIO, cz + RAIO, s));
  return cache.get(k)!;
}

/** Componentes 8-conexas do alfa de uma coluna do atlas (listas de pixels). */
function pecas(t: ReturnType<typeof texturaBeira>, col: number): [number, number][][] {
  const L = BEIRA_LADO;
  const marca = new Int32Array(L * L).fill(-1);
  const out: [number, number][][] = [];
  const opaco = (x: number, y: number): boolean => t.dados[(y * t.largura + col * L + x) * 4 + 3] > 0;
  for (let y = 0; y < L; y++) {
    for (let x = 0; x < L; x++) {
      if (!opaco(x, y) || marca[y * L + x] >= 0) continue;
      const id = out.length, px: [number, number][] = [];
      const pilha = [[x, y]];
      marca[y * L + x] = id;
      while (pilha.length) {
        const [a, b] = pilha.pop()!;
        px.push([a, b]);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const u = a + dx, v = b + dy;
            if (u < 0 || v < 0 || u >= L || v >= L || marca[v * L + u] >= 0 || !opaco(u, v)) continue;
            marca[v * L + u] = id;
            pilha.push([u, v]);
          }
        }
      }
      out.push(px);
    }
  }
  return out;
}

/** Os dois segmentos se cruzam? Devolve os parâmetros (0..1) do cruzamento, ou null. */
function cruza(p: [number, number][], q: [number, number][]): [number, number] | null {
  const [a, b] = p, [c, d] = q;
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

describe('L3 — B7: o que boia sem folha colada', () => {
  it('atlas: cada folha (ou raminho) separada das outras pelo vão, em qualquer semente', () => {
    for (const semente of [SEMENTE_BEIRA, 1, 99, 20270101, 555]) {
      const t = texturaBeira(semente);
      for (const col of [2, 3, 4, 5]) {
        const ps = pecas(t, col);
        // Nenúfar 3–4 folhas, agrião ≥ 4 raminhos, folhas caídas ≥ 5.
        expect(ps.length).toBeGreaterThanOrEqual(col === 5 ? 5 : col === 4 ? 4 : 3);
        // O desenho fica no círculo do alcance (com margem): o vizinho no mapa não encosta.
        for (const px of ps) {
          for (const [x, y] of px) expect(Math.hypot(x + 0.5 - 64, y + 0.5 - 64)).toBeLessThanOrEqual(BOIA_RAIO_PX + 1);
        }
        // Vão entre peças: a menor distância entre pixels de peças diferentes.
        let menor = Infinity;
        for (let a = 0; a < ps.length; a++) {
          for (let b = a + 1; b < ps.length; b++) {
            for (const [x0, y0] of ps[a]) for (const [x1, y1] of ps[b]) menor = Math.min(menor, Math.hypot(x0 - x1, y0 - y1));
          }
        }
        // −2: o arredondamento do disco na grade de pixels.
        expect(menor).toBeGreaterThanOrEqual(BOIA_VAO - 2);
      }
      // Cada folha descrita: nenúfar e folhas com o vão inteiro; as folhinhas do raminho de agrião sem se tocar.
      for (const col of [2, 3, 4, 5]) {
        const fs = t.folhas.filter((f) => f.col === col);
        for (let a = 0; a < fs.length; a++) {
          for (let b = a + 1; b < fs.length; b++) {
            const d = Math.hypot(fs[a].cx - fs[b].cx, fs[a].cy - fs[b].cy);
            expect(d).toBeGreaterThanOrEqual(fs[a].r + fs[b].r + (col === 4 ? 1 : BOIA_VAO) - 1e-9);
          }
        }
      }
      expect(t.folhas.filter((f) => f.col === 4).length).toBeGreaterThanOrEqual(12);
    }
    // O alcance do mapa (L2) cobre o desenho com folga: a margem vira vão entre cartões vizinhos.
    expect(BOIA_RAIO_PX / BEIRA_LADO).toBeLessThan(Math.min(ALCANCE_DESENHO.nenufar, ALCANCE_DESENHO.agriao, ALCANCE_DESENHO.folhas));
  });

  it('mapa: um cartão por planta que boia, e o desenho de dois cartões nunca se toca (sementes e janelas)', () => {
    let n = 0, pares = 0;
    for (const s of SEMENTES) {
      for (const j of JANELAS) {
        const boia = cartoesDaBeira(plantas(s, j).filter((p) => p.tipo === 'nenufar' || p.tipo === 'agriao' || p.tipo === 'folhas'));
        const planos = boia.filter((c) => cartaoPlano(c.tipo) && !c.tampa);
        const pontos = plantas(s, j).filter((p) => p.tipo === 'nenufar' || p.tipo === 'agriao' || p.tipo === 'folhas');
        expect(planos.length).toBe(pontos.length);
        n += planos.length;
        const alc = (c: CartaoBeira): number => (BOIA_RAIO_PX / BEIRA_LADO) * c.largura;
        for (let a = 0; a < planos.length; a++) {
          for (let b = a + 1; b < planos.length; b++) {
            const d = Math.hypot(planos[a].x - planos[b].x, planos[a].z - planos[b].z);
            if (d > 2) continue;
            pares++;
            // O vão no mundo: pelo menos 2% da soma dos lados.
            expect(d - alc(planos[a]) - alc(planos[b])).toBeGreaterThan(0.02 * (planos[a].largura + planos[b].largura));
          }
        }
      }
    }
    process.stdout.write(`L3 B7: ${n} cartões que boiam, ${pares} pares vizinhos conferidos\n`);
    expect(n).toBeGreaterThan(60);
    expect(pares).toBeGreaterThan(20);
  }, 180000);

  it('o agrião é um tapete só por planta (o segundo colava os raminhos)', () => {
    // Procura o agrião pela regra (todas as sementes e janelas), não num recorte fixo.
    const p = SEMENTES.flatMap((s) => JANELAS.flatMap((j) => plantas(s, j))).filter((q) => q.tipo === 'agriao');
    expect(p.length).toBeGreaterThan(3);
    expect(cartoesDaBeira(p).filter((c) => c.tipo === CARTAO_AGRIAO).length).toBe(p.length);
    expect(CARTAO_FOLHAS).toBe(5);
  });
});

describe('L3 — a ciperácea continua em X', () => {
  // O junco do B8 foi revisto no lote L7 (B15: molhos de 3–4 planos, sobreposição permitida).
  it('os dois quadrados do cartão da ciperácea se cruzam', () => {
    const ciper: CartaoBeira[] = [];
    for (const s of SEMENTES) for (const c of cartoesDaBeira(plantas(s, JANELAS[0]))) if (c.tipo === CARTAO_CIPERACEA) ciper.push(c);
    expect(ciper.length).toBeGreaterThan(50);
    for (const c of ciper.slice(0, 50)) {
      const [a, b] = quadrosDoJunco(c);
      expect(cruza(a, b)).not.toBeNull();
    }
  });
});
