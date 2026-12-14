import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, fendaDaLaje, margemVivaEm, rochaDaLaje } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo } from '../src/sim/mapa/relevo';
import { margemDaGramaNaArea, meioDaPraia } from '../src/sim/mapa/grama_chunk';
import { JUNCO_TERRA, plantasDaBeira } from '../src/sim/mapa/beira_plantas';

/**
 * Lote L11 — chão mineral da beira.
 *
 * - B22: no banco de cascalho (R2) a grama começa onde a praia pintada acaba
 *   (sem a faixa de chão verde liso entre as duas), e a entrada do banco para
 *   o campo tem a grama baixa do trilho do bebedouro (CB3).
 * - B26: na laje de pedra (R5) a margem é rocha: nada da vegetação da beira
 *   nasce nela, e a grama só nas fendas, rala e baixa.
 *
 * Por regra, em várias sementes e lados de rio (6 bacias em volta da origem).
 */
const SEMENTES = [42, 7, 1234];
/** O limiar da grama (`grama_lote.GRAMA_SOME`) e o recorte da borda (±`RECORTE` / 2). */
const GRAMA_SOME = 0.45;
const RECORTE = 0.125;

interface Lado { x: number; z: number; nx: number; nz: number; beira: number }

const cacheLados = new Map<number, Lado[]>();
/** Lados de rio (ponto do eixo, normal e a distância pela normal até a terra). */
function lados(s: number): Lado[] {
  let out = cacheLados.get(s);
  if (out) return out;
  out = [];
  for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
    for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf * 0.9; i += 4) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        for (const lado of [-1, 1]) {
          const nx = (-sz / l) * lado, nz = (sx / l) * lado;
          for (let d = 0; d < 8; d += 0.05) {
            if (aguaEm(px + nx * d, pz + nz * d, s, baseJogo).agua) continue;
            out.push({ x: px, z: pz, nx, nz, beira: d });
            break;
          }
        }
      }
    }
  }
  cacheLados.set(s, out);
  return out;
}

const grama = (l: Lado, s: number) => margemDaGramaNaArea(Math.floor(l.x) - 8, Math.floor(l.z) - 8, 16, 16, s)!;

/**
 * O menor cascalho nos 4 cantos da célula de 1 u da grade da grama em volta
 * do ponto: o campo `cascalho` da R2 salta de 1 a 0 onde o rio (ou o lado)
 * mais perto troca, e a grade de 1 u mistura os dois — ali o banco já acabou.
 */
function bancoInteiro(x: number, z: number, s: number): number {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  let m = 1;
  for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m = Math.min(m, margemVivaEm(x0 + dx, z0 + dz, s, baseJogo).cascalho);
  return m;
}

describe('L11 (B22) — grama na praia de cascalho', () => {
  it.each(SEMENTES)('semente %i: do meio da borda da praia para fora já há grama, e a entrada é baixa', (s) => {
    let bancos = 0, pontos = 0, falhas = 0, entradas = 0;
    for (const l of lados(s)) {
      const fora = (d: number): [number, number] => [l.x + l.nx * (l.beira + d), l.z + l.nz * (l.beira + d)];
      const cb = margemVivaEm(...fora(1), s, baseJogo).cascalho;
      if (cb < 0.7) continue;
      bancos++;
      const g = grama(l, s);
      const meio = meioDaPraia(cb);
      let entrada = false;
      for (let d = 0.5; d <= 5; d += 0.1) {
        const [x, z] = fora(d);
        // A distância REAL à água, a mesma que o chão e a grama leem.
        const real = -aguaComBordaEm(x, z, s).borda;
        if (real < meio || real > meio + 1.2) continue;
        pontos++;
        // A partir do meio da borda da praia a grama passa do limiar; 0,3 u
        // depois, mesmo com o recorte.
        if (g.perto(x, z) < (real < meio + 0.3 ? GRAMA_SOME : GRAMA_SOME + RECORTE)) falhas++;
        // B22: rente ao fim do banco a grama é a baixa do trilho, não a alta
        // da margem (×2,2), e um pouco gasta.
        if (!entrada && real >= meio + 0.2) {
          entrada = true;
          if (bancoInteiro(x, z, s) >= 0.75 && margemVivaEm(x, z, s, baseJogo).lama < 0.3) {
            entradas++;
            expect(g.crescer(x, z), `entrada em ${x.toFixed(1)},${z.toFixed(1)}`).toBeLessThan(0.75);
            expect(g.gastar(x, z)).toBeGreaterThan(0.25);
          }
        }
      }
    }
    // Medido (6 bacias): 209–285 lados com o banco pleno por semente. Antes
    // do L11, 90–94% deles tinham um ponto sem grama nessa faixa.
    expect(bancos).toBeGreaterThan(100);
    expect(entradas).toBeGreaterThan(30);
    expect(falhas / pontos, `${falhas} de ${pontos} pontos sem grama`).toBeLessThan(0.02);
  });

  it('semente 42: do fim do banco para o campo a grama cresce sem salto até a do campo', () => {
    const s = 42;
    let n = 0;
    for (const l of lados(s)) {
      const cb = margemVivaEm(l.x + l.nx * (l.beira + 1), l.z + l.nz * (l.beira + 1), s, baseJogo).cascalho;
      if (cb < 0.75) continue;
      const g = grama(l, s);
      let antes = NaN;
      for (let d = meioDaPraia(cb); d <= 7; d += 0.1) {
        const x = l.x + l.nx * (l.beira + d), z = l.z + l.nz * (l.beira + d);
        // Um bebedouro cruzando, ou o banco que já acabou (outro rio ou lado).
        if (g.trilho(x, z) > 0.6 || bancoInteiro(x, z, s) < 0.75) { antes = NaN; continue; }
        const k = g.crescer(x, z);
        if (Number.isFinite(antes)) expect(Math.abs(k - antes), `salto em ${x.toFixed(1)},${z.toFixed(1)}`).toBeLessThan(0.2);
        antes = k;
      }
      n++;
    }
    expect(n).toBeGreaterThan(100);
  });
});

describe('L11 (B26) — a laje de pedra barra a beira e a grama', () => {
  it.each(SEMENTES)('semente %i: nada da beira na rocha; o junco só na água ou no solo (B5)', (s) => {
    let lajes = 0, naTerra = 0;
    for (const l of lados(s)) {
      const bx = l.x + l.nx * l.beira, bz = l.z + l.nz * l.beira;
      if (margemVivaEm(bx + l.nx, bz + l.nz, s, baseJogo).laje < 0.6) continue;
      lajes++;
      for (const p of plantasDaBeira(bx - 2, bz - 2, bx + 2, bz + 2, s, baseJogo)) {
        const mv = margemVivaEm(p.x, p.z, s, baseJogo);
        if (p.naAgua) {
          // O leito de laje é rocha: sem junco nem taboa na água.
          if (mv.laje >= 0.6) expect(p.tipo === 'junco' || p.tipo === 'taboa', `${p.tipo} em ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(false);
          continue;
        }
        naTerra++;
        const longe = -aguaEm(p.x, p.z, s, baseJogo).borda;
        expect(rochaDaLaje(mv.laje, longe, p.x, p.z, s), `${p.tipo} na rocha em ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeLessThanOrEqual(0.5);
        if (p.tipo === 'junco') expect(longe).toBeLessThanOrEqual(JUNCO_TERRA + 1e-9);
      }
    }
    // Medido: 100–152 lados de laje por semente; as poucas plantas de terra
    // perto deles ficam no solo atrás da rocha.
    expect(lajes).toBeGreaterThan(50);
    expect(naTerra / lajes).toBeLessThan(0.1);
  });

  it.each(SEMENTES)('semente %i: na rocha a grama só nas fendas, rala e baixa', (s) => {
    let rocha = 0, comGrama = 0;
    for (const l of lados(s)) {
      const bx = l.x + l.nx * l.beira, bz = l.z + l.nz * l.beira;
      const laje = margemVivaEm(bx + l.nx, bz + l.nz, s, baseJogo).laje;
      if (laje < 0.6) continue;
      const g = grama(l, s);
      for (let d = 0.1; d <= 0.9; d += 0.2) {
        const x = bx + l.nx * d, z = bz + l.nz * d;
        const longe = -aguaComBordaEm(x, z, s).borda;
        if (rochaDaLaje(margemVivaEm(x, z, s, baseJogo).laje, longe, x, z, s) < 0.95) continue;
        rocha++;
        const k = g.perto(x, z);
        expect(k).toBeLessThanOrEqual(0.62 + 0.05);
        if (k + RECORTE / 2 < GRAMA_SOME) continue;
        comGrama++;
        expect(fendaDaLaje(x, z, s), `grama fora da fenda em ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(0.5);
        expect(g.crescer(x, z)).toBeLessThan(0.7);
      }
    }
    // Antes do L11, 86–93% dos pontos da rocha tinham grama; agora ~1/6 (as fendas).
    expect(rocha).toBeGreaterThan(150);
    expect(comGrama / rocha).toBeLessThan(0.25);
  });

  it('semente 42: o riacho de laje perto de (214, 86) fica quase sem plantas da beira', () => {
    // Antes do L11: 44 ciperáceas e 9 juncos nesta caixa.
    const ps = plantasDaBeira(206, 78, 222, 94, 42, baseJogo).filter((p) => !p.naAgua);
    expect(ps.length).toBeLessThanOrEqual(3);
  });
});
