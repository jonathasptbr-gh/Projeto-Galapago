import { describe, expect, it } from 'vitest';
import { aguaComBordaEm, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { margemDaGramaNaArea } from '../src/sim/mapa/margem_grama';

/**
 * CB3 — bebedouro (operador, 2026-12-14): a mancha de lama da beira SEM causa
 * hídrica (longe de curva, água lenta, cascalho, várzea, banhado) é onde os
 * animais descem para beber e ganha um trilho de grama baixa e gasta até o
 * campo; a lama com causa não ganha. Tudo é procedural: o teste procura os
 * bebedouros pela regra em várias sementes e janelas, sem coordenada fixa.
 */
const SEMENTES = [42, 7, 1234];
const BLOCO = 48;
/** Janelas de 48 u num quadrado de 384 u em volta da origem. */
const JANELAS: Array<[number, number]> = [];
for (let z = 0; z < 384; z += BLOCO) for (let x = 0; x < 384; x += BLOCO) JANELAS.push([x, z]);

interface Medida {
  bebedouros: number;
  manchas: number;
  /** Pontos do trilho cuja lama do pé tem causa hídrica. */
  trilhoNaCausa: number;
  /** Pontos a 1–3 u da água, em frente a lama só com causa, que têm trilho. */
  causaComTrilho: number;
  /** Pontos do miolo do trilho com a grama alta da margem. */
  trilhoAlto: number;
}

/** Agrupa pontos (x, z) por vizinhança de até `liga` u e conta os grupos. */
function grupos(pts: Array<[number, number]>, liga: number): number {
  const visto = new Uint8Array(pts.length);
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    if (visto[i]) continue;
    n++;
    const fila = [i];
    visto[i] = 1;
    while (fila.length) {
      const a = pts[fila.pop()!];
      for (let j = 0; j < pts.length; j++) {
        if (!visto[j] && Math.hypot(pts[j][0] - a[0], pts[j][1] - a[1]) <= liga) { visto[j] = 1; fila.push(j); }
      }
    }
  }
  return n;
}

function medir(semente: number): Medida {
  const m: Medida = { bebedouros: 0, manchas: 0, trilhoNaCausa: 0, causaComTrilho: 0, trilhoAlto: 0 };
  const bocas: Array<[number, number]> = [];
  const lamas: Array<[number, number]> = [];
  // A lama da beira (passo de 0,5 u, a 0,2–0,6 u da água) em baldes de 4 u.
  const baldes = new Map<number, Array<{ x: number; z: number; causa: number }>>();
  const chave = (bx: number, bz: number): number => bx * 4096 + bz;
  const areas: Array<[number, number, NonNullable<ReturnType<typeof margemDaGramaNaArea>>, Float32Array]> = [];
  for (const [x0, z0] of JANELAS) {
    const g = margemDaGramaNaArea(x0, z0, BLOCO, BLOCO, semente);
    if (!g) continue;
    // A distância à água numa grade de 1 u; a de 0,5 u só perto da beira.
    const grosso = new Float32Array((BLOCO + 1) * (BLOCO + 1));
    for (let j = 0; j <= BLOCO; j++) for (let i = 0; i <= BLOCO; i++) {
      grosso[j * (BLOCO + 1) + i] = -aguaComBordaEm(x0 + i, z0 + j, semente).borda;
    }
    areas.push([x0, z0, g, grosso]);
    for (let z = z0; z < z0 + BLOCO; z += 0.5) for (let x = x0; x < x0 + BLOCO; x += 0.5) {
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      const g0 = grosso[j * (BLOCO + 1) + i];
      if (g0 < -1.5 || g0 > 2) continue;
      const d = (x - x0) % 1 === 0 && (z - z0) % 1 === 0 ? g0 : -aguaComBordaEm(x, z, semente).borda;
      if (!(d > 0.2 && d < 0.6)) continue;
      const v = margemVivaDoRelevo(x, z, semente);
      if (v.lama < 0.45) continue;
      const k = chave(Math.floor(x / 4), Math.floor(z / 4));
      if (!baldes.has(k)) baldes.set(k, []);
      baldes.get(k)!.push({ x, z, causa: v.causaHidrica });
      lamas.push([x, z]);
    }
  }
  /** Menor causa hídrica da lama da beira a até `r` u de (x, z); Infinity sem lama. */
  const menorCausa = (x: number, z: number, r: number): number => {
    let menor = Infinity;
    for (let bz = Math.floor((z - r) / 4); bz <= Math.floor((z + r) / 4); bz++) {
      for (let bx = Math.floor((x - r) / 4); bx <= Math.floor((x + r) / 4); bx++) {
        for (const b of baldes.get(chave(bx, bz)) ?? []) {
          if (Math.hypot(b.x - x, b.z - z) <= r) menor = Math.min(menor, b.causa);
        }
      }
    }
    return menor;
  };
  for (const [x0, z0, g, grosso] of areas) {
    for (let j = 0; j < BLOCO; j++) for (let i = 0; i < BLOCO; i++) {
      const x = x0 + i, z = z0 + j;
      const d = grosso[j * (BLOCO + 1) + i];
      if (!(d > 1 && d < 3)) continue;
      const t = g.trilho(x, z);
      if (t <= 0) continue;
      // O trilho nasce de lama, e a lama do pé dele não tem causa.
      if (t > 0.5 && menorCausa(x, z, d + 1.5) >= 0.5) m.trilhoNaCausa++;
      // Lama só com causa em volta (6 u além do pé): nem sombra de trilho.
      if (menorCausa(x, z, d + 6) >= 0.5) m.causaComTrilho++;
      if (t > 0.9 && g.crescer(x, z) > 0.6) m.trilhoAlto++;
      if (t > 0.5 && Math.abs(d - 2) < 0.5) bocas.push([x, z]);
    }
  }
  m.bebedouros = grupos(bocas, 2.5);
  m.manchas = grupos(lamas, 2);
  return m;
}

describe('CB3 — bebedouro: lama sem causa hídrica ganha trilho de grama gasta', () => {
  const medidas = SEMENTES.map((s) => [s, medir(s)] as const);
  it('cada semente tem bebedouros, menos que as manchas de lama', () => {
    for (const [s, m] of medidas) {
      console.log(`semente ${s}: ${m.bebedouros} bebedouros em ${m.manchas} manchas de lama da beira`);
      expect(m.bebedouros, `semente ${s}`).toBeGreaterThan(0);
      expect(m.bebedouros, `semente ${s}`).toBeLessThan(m.manchas / 2);
    }
  });
  it('nenhum trilho sai de lama com causa hídrica, e a lama com causa não tem trilho', () => {
    for (const [s, m] of medidas) {
      // Até 2 células (de 1 u) na semente 42: a grade de 1 u e a beira que anda com o chão não batem ali.
      expect(m.trilhoNaCausa, `semente ${s}`).toBeLessThanOrEqual(2);
      expect(m.causaComTrilho, `semente ${s}`).toBe(0);
    }
  });
  it('no miolo do trilho a grama é baixa (não a alta da margem)', () => {
    for (const [s, m] of medidas) expect(m.trilhoAlto, `semente ${s}`).toBe(0);
  });
});
