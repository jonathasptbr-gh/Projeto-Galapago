import { describe, expect, it } from 'vitest';
import { LARGURA_BANCO, aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo, decorDaMargemDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R2 — praia de cascalho e barranco variado. Dois campos novos da receita de
 * margem: `cascalho` (banco de seixos largo e baixo na curva de dentro forte)
 * e `parede` (o barranco sobe em parede só uma fração da altura).
 */
const S = 42;

interface Lado { x: number; z: number; nx: number; nz: number }

/** Lados de rio (ponto do eixo e normal) das bacias em volta da origem. */
function lados(passo = 4): Lado[] {
  const out: Lado[] = [];
  for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
    for (const r of descreverBacia(gx, gz, S, baseJogo).rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf * 0.9; i += passo) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        for (const lado of [-1, 1]) out.push({ x: px, z: pz, nx: (-sz / l) * lado, nz: (sx / l) * lado });
      }
    }
  }
  return out;
}

/** Perfil do chão do lado `l`, da linha d'água para fora (passo 0,05 u). */
function perfil(l: Lado, ate = 6): { beira: number; nivel: number; chao: number[] } | null {
  let nivel = NaN;
  for (let d = 0; d < 8; d += 0.05) {
    const a = aguaEm(l.x + l.nx * d, l.z + l.nz * d, S, baseJogo);
    if (a.agua) { nivel = a.agua.nivel; continue; }
    if (!Number.isFinite(nivel)) return null;
    const chao: number[] = [];
    for (let e = 0; e <= ate; e += 0.05) chao.push(aguaEm(l.x + l.nx * (d + e), l.z + l.nz * (d + e), S, baseJogo).chao);
    return { beira: d, nivel, chao };
  }
  return null;
}

describe('R2 — praia de cascalho e barranco variado', () => {
  it('o banco de cascalho nasce só na curva de dentro forte', () => {
    let total = 0, banco = 0, foraDaCurva = 0, comBarranco = 0;
    for (const l of lados()) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      total++;
      if (m.cascalho < 0.5) continue;
      banco++;
      if (m.curva < 0.4) foraDaCurva++;
      if (m.barranco > 0.05 || m.gramado > 0.05) comBarranco++;
    }
    // Medido na semente 42: ~4% dos lados com o banco pleno.
    expect(banco / total).toBeGreaterThan(0.02);
    expect(banco / total).toBeLessThan(0.12);
    expect(foraDaCurva).toBe(0);
    expect(comBarranco).toBe(0);
  });

  it('o banco é largo e baixo: o chão fica rente à água por ~1,5 u', () => {
    const baixo: number[] = [], comum: number[] = [], folgas: number[] = [];
    for (const l of lados(2)) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      const comBanco = m.cascalho > 0.7;
      const semBanco = m.curva > 0.5 && m.cascalho < 0.05;
      if (!comBanco && !semBanco) continue;
      const p = perfil(l, 2);
      if (!p) continue;
      if (comBanco) folgas.push(p.nivel - p.chao[0]);
      // Quanto o chão sobe acima da água a 1,4 u da linha d'água.
      (comBanco ? baixo : comum).push(p.chao[28] - p.nivel);
    }
    baixo.sort((a, b) => a - b);
    comum.sort((a, b) => a - b);
    folgas.sort((a, b) => a - b);
    const med = (v: number[]): number => v[Math.floor(v.length / 2)];
    // Medido: a 1,4 u da água o banco está ~0,09 acima dela; a curva de
    // dentro sem banco, ~0,34. A beira segue rente (P90 da folga ~0,06).
    expect(baixo.length).toBeGreaterThan(40);
    expect(med(baixo)).toBeLessThan(0.16);
    expect(med(baixo)).toBeLessThan(med(comum) * 0.5);
    expect(folgas[Math.floor(folgas.length * 0.9)]).toBeLessThan(0.1);
  });

  it('o barranco varia: parede inteira em uns trechos, degrau baixo em outros', () => {
    const fracoes: number[] = [];
    for (const l of lados(2)) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      if (m.barranco < 0.8) continue;
      const p = perfil(l, 5);
      if (!p) continue;
      const alto = p.chao[p.chao.length - 1] - p.chao[0];
      if (alto < 0.6) continue;
      let parede = 0;
      for (let i = 0; i + 5 < p.chao.length; i += 5) {
        const sobe = p.chao[i + 5] - p.chao[i];
        if (sobe > 0.25) parede += sobe;
      }
      fracoes.push(parede / alto);
    }
    fracoes.sort((a, b) => a - b);
    // Medido na semente 42: P25 ~0,35 e P75 ~0,75; ~14% são degrau baixo
    // (nada sobe mais que 45°). Sem a R2 (parede inteira): P25 ~0,65.
    expect(fracoes.length).toBeGreaterThan(60);
    const q = (p: number): number => fracoes[Math.floor(fracoes.length * p)];
    expect(q(0.25)).toBeLessThan(0.45);
    expect(q(0.75)).toBeGreaterThan(0.7);
    expect(fracoes.filter((f) => f < 0.15).length / fracoes.length).toBeGreaterThan(0.06);
  });

  it('o banco de cascalho ganha seixos por toda a largura', () => {
    const decor = decorDaMargemDoRelevo(-160, -160, 320, 320, S).filter((d) => d.tipo === 'rocha');
    // Seixos além da faixa de antes (1,2 u da água): só no banco, e nunca
    // além do fim dele.
    let longe = 0;
    for (const d of decor) {
      const b = aguaComBordaEm(d.x, d.z, S).borda;
      if (b >= -1.2) continue;
      longe++;
      expect(b).toBeGreaterThan(-(0.4 + LARGURA_BANCO + 0.35));
    }
    expect(longe).toBeGreaterThan(40);
  });
});

describe('R2 — canais da margem viva no chão', () => {
  it('o cascalho e o corte do barranco chegam aos vértices do chunk', () => {
    // Um chunk com banco e um com barranco alto, achados pelos lados do rio.
    let banco: Lado | null = null, barranco: Lado | null = null;
    for (const l of lados()) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      if (!banco && m.cascalho > 0.8) banco = l;
      if (!barranco && m.barranco > 0.9 && (perfil(l, 3)?.chao.at(-1) ?? 0) - (perfil(l, 3)?.chao[0] ?? 0) > 0.8) barranco = l;
    }
    expect(banco && barranco).toBeTruthy();
    const canais = (l: Lado): Float32Array => {
      const c = gerarChunkRelevo(Math.floor((l.x + l.nx * 2) / TAMANHO_CHUNK), Math.floor((l.z + l.nz * 2) / TAMANHO_CHUNK), S, 'jogo');
      return vivaDoCampo(c, margemDoCampo(c))!;
    };
    const maior = (v: Float32Array, k: number): number => {
      let m = 0;
      for (let i = k; i < v.length; i += CANAIS_VIVA) m = Math.max(m, v[i]);
      return m;
    };
    expect(maior(canais(banco!), 3)).toBeGreaterThan(0.5);
    // O corte do barranco: do topo (0) ao pé (a altura da margem); e a
    // distância ao longo do rio, que as raízes seguem.
    expect(maior(canais(barranco!), 4)).toBeGreaterThan(0.6);
    expect(maior(canais(barranco!), 5)).toBeGreaterThan(1);
  });
});
