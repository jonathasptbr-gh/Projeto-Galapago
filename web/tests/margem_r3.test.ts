import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { PROF_NADO } from '../src/sim/agua';

/**
 * R3 — várzea / brejo. Campo novo da receita de margem (`varzea`): perto do
 * lago terminal, faixa larga quase no nível. N5: o dique rente ao rio e as
 * lagoas na baixada atrás dele tomaram o lugar dos dedos d'água e das poças.
 */
const S = 42;
const BACIAS = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

interface Lado { x: number; z: number; nx: number; nz: number; beira: number; nivel: number; lago: number }

/** Lados de rio (eixo, normal, beira da lâmina, nível, distância à beira do lago terminal). */
function lados(): Lado[] {
  const out: Lado[] = [];
  for (const [gx, gz] of BACIAS) {
    const b = descreverBacia(gx, gz, S, baseJogo);
    for (const r of b.rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf - 2; i += 2) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        const a = aguaEm(px, pz, S, baseJogo).agua;
        if (!a) continue;
        const raio = r.raios[Math.min(r.raios.length - 1, Math.round(i / 4))] * 0.7;
        const lago = Math.hypot(px - b.lagoX, pz - b.lagoZ) - b.raioLago;
        for (const lado of [-1, 1]) {
          out.push({ x: px, z: pz, nx: (-sz / l) * lado, nz: (sx / l) * lado, beira: raio, nivel: a.nivel, lago });
        }
      }
    }
  }
  return out;
}

const varzeaDe = (l: Lado): number =>
  margemVivaEm(l.x + l.nx * (l.beira + 0.6), l.z + l.nz * (l.beira + 0.6), S, baseJogo).varzea;

describe('margem R3 — várzea / brejo', () => {
  const todos = lados();
  const comVarzea = todos.filter((l) => varzeaDe(l) > 0.6);

  it('nasce perto do lago terminal, e só ali', () => {
    const longe = todos.filter((l) => l.lago > 40);
    expect(longe.length).toBeGreaterThan(500);
    expect(longe.filter((l) => varzeaDe(l) > 0.01).length).toBe(0);
    const perto = todos.filter((l) => l.lago < 14);
    const fracao = perto.filter((l) => varzeaDe(l) > 0.6).length / perto.length;
    // Semente 42: 26% dos lados de rio a menos de 14 u da beira do lago.
    expect(fracao).toBeGreaterThan(0.1);
    expect(fracao).toBeLessThan(0.6);
  });

  it('lagoas paradas e rasas na baixada, atrás do dique (N5: no lugar dos dedos e das poças)', () => {
    expect(comVarzea.length).toBeGreaterThan(40);
    let n = 0, molhado = 0;
    const fundos: number[] = [];
    const declives: number[] = [];
    for (const l of comVarzea) {
      for (let e = 2.6; e < 7; e += 0.2) {
        const x = l.x + l.nx * (l.beira + e), z = l.z + l.nz * (l.beira + e);
        const a = aguaEm(x, z, S, baseJogo);
        n++;
        if (!a.agua) continue;
        molhado++;
        fundos.push(a.agua.nivel - a.chao);
        declives.push(a.agua.declive);
      }
    }
    // Medido (semente 42): ~10% da baixada a 2,6–7 u da beira sob as lagoas.
    expect(molhado / n).toBeGreaterThan(0.03);
    expect(molhado / n).toBeLessThan(0.4);
    // O miolo é espelho aberto (`FUNDO_LAGOA`, 0,32 u); a criatura nunca nada.
    fundos.sort((a, b) => a - b);
    expect(fundos[fundos.length - 1]).toBeLessThan(PROF_NADO);
    // Água parada.
    declives.sort((a, b) => a - b);
    expect(declives[Math.floor(declives.length * 0.9)]).toBeLessThan(1e-4);
  });

  it('baixada quase no nível atrás do dique', () => {
    const acima: number[] = [];
    for (const l of comVarzea) {
      for (const e of [3, 3.6, 4.2]) {
        const x = l.x + l.nx * (l.beira + e), z = l.z + l.nz * (l.beira + e);
        const a = aguaEm(x, z, S, baseJogo);
        if (!a.agua) acima.push(a.chao - l.nivel);
      }
    }
    acima.sort((a, b) => a - b);
    expect(acima.length).toBeGreaterThan(50);
    // Medido: mediana ~1,5 cm acima da água (o dique, ~12 cm, fica rente ao rio: margem_n5).
    expect(acima[acima.length >> 1]).toBeLessThan(0.06);
    expect(acima[Math.floor(acima.length * 0.8)]).toBeLessThan(0.15);
  });

  it('as enseadas se alternam de lado, não ficam uma de frente para a outra', () => {
    // Pares de lados no mesmo ponto do rio (`lados` empilha -1 e +1).
    let um = 0, dois = 0, pares = 0;
    for (let i = 0; i + 1 < todos.length; i += 2) {
      const a = todos[i], b = todos[i + 1];
      if (varzeaDe(a) < 0.6 || varzeaDe(b) < 0.6) continue;
      pares++;
      // N5: as lagoas ficam atrás do dique, a 3–5 u da beira.
      const molhado = (l: Lado): boolean => [3, 4, 5].some((e) =>
        !!aguaEm(l.x + l.nx * (l.beira + e), l.z + l.nz * (l.beira + e), S, baseJogo).agua);
      const n = Number(molhado(a)) + Number(molhado(b));
      if (n === 1) um++;
      if (n === 2) dois++;
    }
    expect(pares).toBeGreaterThan(20);
    // Medido (semente 42), a 1,6 u da beira: 90 pares, 73 com água de um lado só, 5 dos dois
    // (R3). N5, a 3–5 u: as lagoas também alternam.
    expect(um).toBeGreaterThan(0);
    expect(dois).toBeLessThan(um * 0.35);
  });

  it('o canal da várzea chega aos vértices do chunk', () => {
    const l = comVarzea[0];
    const cx = Math.floor((l.x + l.nx * (l.beira + 1.5)) / TAMANHO_CHUNK);
    const cz = Math.floor((l.z + l.nz * (l.beira + 1.5)) / TAMANHO_CHUNK);
    const c = gerarChunkRelevo(cx, cz, S, 'jogo');
    const v = vivaDoCampo(c, margemDoCampo(c));
    expect(v).not.toBeNull();
    let m = 0;
    for (let i = 5; i < v!.length; i += CANAIS_VIVA) m = Math.max(m, v![i]);
    expect(m).toBeGreaterThan(0.6);
  });
});
