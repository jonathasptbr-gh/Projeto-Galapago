import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo } from '../src/sim/mapa/relevo';
import { pertoDaAguaNaArea } from '../src/sim/mapa/grama_chunk';
import { ALTURA_SECA, CANAIS_VIVA, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { indiceNivel } from '../src/sim/niveis';
import { MARGEM_MAX } from '../src/sim/agua_margem';

/**
 * N1 — beira pela altura e vegetação como padrão (revisão de naturalidade,
 * 2026-12-13). A terra molhada, a lama e a grama da beira seguem a altura do
 * chão acima da água (não a distância horizontal); a beira comum é vegetada
 * até a água e a lama à vista só aparece com causa.
 */
const S = 42;

interface Lado { x: number; z: number; nx: number; nz: number }

/** Lados de rio (ponto no eixo e normal) das bacias em volta da origem. */
function lados(): Lado[] {
  const out: Lado[] = [];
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

/** Distância (u, ao longo da normal) do eixo até a beira seca, e o nível ali. */
function beira(l: Lado): { d: number; nivel: number } | null {
  let nivel = NaN;
  for (let d = 0; d < 9; d += 0.05) {
    const a = aguaEm(l.x + l.nx * d, l.z + l.nz * d, S, baseJogo);
    if (a.agua) { nivel = a.agua.nivel; continue; }
    return Number.isFinite(nivel) ? { d, nivel } : null;
  }
  return null;
}

/** O desenho mostra lama (o meio da borda do `smoothstep` do shader) acima disto. */
const LAMA_VISTA = 0.45;

describe('N1 — beira pela altura e vegetação como padrão', () => {
  it('a lama à vista é exceção: manchas na beira dos rios e dos lagos, não faixa', () => {
    let total = 0, comLama = 0;
    for (const l of lados()) {
      const b = beira(l);
      if (!b) continue;
      const m = margemVivaEm(l.x + l.nx * (b.d + 0.3), l.z + l.nz * (b.d + 0.3), S, baseJogo);
      total++;
      if (m.lama > LAMA_VISTA) comLama++;
      // O banco de cascalho não tem lama (a causa cai com ele).
      if (m.cascalho > 0.9) expect(m.lama).toBeLessThan(0.1);
    }
    expect(total).toBeGreaterThan(300);
    // Antes (A8b–R3): a lama era o padrão de todo lado sem gramado/cascalho.
    expect(comLama / total).toBeGreaterThan(0.05);
    expect(comLama / total).toBeLessThan(0.35);

    // Lagos: a volta inteira era lama; agora manchas (e as bordas do banhado).
    let volta = 0, lamaLago = 0;
    for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
      const bc = descreverBacia(gx, gz, S, baseJogo);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        for (let r = bc.raioLago * 0.6; r < bc.raioLago * 1.6; r += 0.1) {
          const x = bc.lagoX + Math.cos(a) * r, z = bc.lagoZ + Math.sin(a) * r;
          if (aguaComBordaEm(x, z, S).borda > -0.3) continue;
          volta++;
          if (margemVivaEm(x, z, S, baseJogo).lama > LAMA_VISTA) lamaLago++;
          break;
        }
      }
    }
    expect(volta).toBeGreaterThan(200);
    expect(lamaLago / volta).toBeLessThan(0.45);
  });

  it('a faixa da cheia é estreita na margem comum e larga no gramado (altura, não distância)', () => {
    const larg = (cond: (m: ReturnType<typeof margemVivaEm>) => boolean): number[] => {
      const out: number[] = [];
      for (const l of lados()) {
        const b = beira(l);
        if (!b) continue;
        const m = margemVivaEm(l.x + l.nx * (b.d + 1), l.z + l.nz * (b.d + 1), S, baseJogo);
        if (!cond(m)) continue;
        // Da beira para fora: onde o chão passa de 0,15 u acima da água.
        let d = b.d;
        while (d < b.d + 4 && aguaEm(l.x + l.nx * d, l.z + l.nz * d, S, baseJogo).chao - b.nivel < 0.15) d += 0.05;
        out.push(d - b.d);
      }
      return out.sort((a, b) => a - b);
    };
    const mediana = (v: number[]): number => v[Math.floor(v.length / 2)];
    // Semente 42: a margem comum passa dos 0,15 u em ~0,65 u; o gramado,
    // encosta mansa, em ~1,75 u. (O barranco tem o pé raso de ~1 u da A8c,
    // por causa da treliça, e depois a parede.)
    // N6: fora também da planície aluvial (`banhado` do brejo de passagem):
    // ali o chão fica rente ao nível por até 12 u de propósito — a faixa da
    // cheia é a planície inteira, como na várzea.
    const comum = larg((m) => m.barranco < 0.05 && m.gramado < 0.05 && m.cascalho < 0.05 && m.varzea < 0.05 && m.banhado < 0.05);
    const manso = larg((m) => m.gramado > 0.6);
    expect(comum.length).toBeGreaterThan(100);
    expect(manso.length).toBeGreaterThan(20);
    // LIMITE MUDADO (N6, 2026-12-13): era < 1 (medido ~0,65). O rio no vale
    // não corta mais canal de encosta 1:1,6 no plano — corre no fundo do
    // vale e a margem comum é a encosta natural dele: medido 1,15 (P25 ~1,05).
    // A propriedade (o gramado manso bem mais largo que a margem comum, pela
    // altura) continua: gramado ~4 u.
    expect(mediana(comum)).toBeLessThan(1.4);
    expect(mediana(manso)).toBeGreaterThan(mediana(comum) * 2);
  });

  it('os vértices do chunk levam a altura acima da água e a lama com causa', () => {
    let vistos = 0;
    const feitos = new Set<string>();
    for (const l of lados()) {
      if (vistos >= 2) break;
      const cx = Math.floor(l.x / TAMANHO_CHUNK), cz = Math.floor(l.z / TAMANHO_CHUNK);
      if (feitos.has(`${cx},${cz}`)) continue;
      feitos.add(`${cx},${cz}`);
      const c = gerarChunkRelevo(cx, cz, S, 'jogo');
      const margem = margemDoCampo(c);
      if (!margem) continue;
      const v = vivaDoCampo(c, margem)!;
      expect(v).not.toBeNull();
      vistos++;
      const r = c.campo.resolucao, nx = c.campo.largura * r, nz = c.campo.altura * r;
      let perto = 0, secos = 0, acima = 0;
      for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
        const i = z * (nx + 1) + x, k = i * CANAIS_VIVA;
        if (margem[i] <= -MARGEM_MAX + 1e-3) {
          expect(v[k + 6]).toBe(ALTURA_SECA);
          continue;
        }
        const m = margemVivaEm(c.campo.origem[0] + x / r, c.campo.origem[1] + z / r, S, baseJogo);
        const chao = c.campo.base[indiceNivel(c.campo, x, z)];
        expect(v[k + 6]).toBeCloseTo(Math.max(-1, Math.min(ALTURA_SECA, chao - m.nivel)), 4);
        expect(v[k + 7]).toBeCloseTo(m.lama, 5);
        if (margem[i] < -0.3) { secos++; if (v[k + 6] > -0.07) acima++; }
        perto++;
      }
      expect(perto).toBeGreaterThan(20);
      // Na beira seca o chão fica no máximo uns centímetros abaixo da água
      // mais perto: a faixa rasa da A8c (3–6 cm sob o nível) fica além do
      // contorno da lâmina. A exceção é a junção e a foz (outro nível).
      expect(acima / secos).toBeGreaterThan(0.95);
    }
    expect(vistos).toBe(2);
  });

  it('a grama vai até a água na beira comum e só recua na lama com causa', () => {
    // Pela regra: janelas de 32×24 u em volta de pontos de vários rios (era
    // uma janela fixa em 80,160, que o rio no vale da N6 deixou com pouca beira).
    const ls = lados();
    const comum: number[] = [], naLama: number[] = [];
    for (let j = 0; j < 8; j++) {
      const l = ls[Math.floor(((j + 0.5) / 8) * ls.length)];
      const area = [Math.floor(l.x - 16), Math.floor(l.z - 12), 32, 24] as const;
      const perto = pertoDaAguaNaArea(...area, S)!;
      expect(perto).toBeDefined();
      for (let z = area[1]; z < area[1] + area[3]; z += 0.37) {
        for (let x = area[0]; x < area[0] + area[2]; x += 0.37) {
          const b = aguaComBordaEm(x, z, S).borda;
          if (!(b < -0.3 && b > -1.2)) continue;
          const m = margemVivaEm(x, z, S, baseJogo);
          // L11 (B26): a margem de laje é rocha, sem grama (só nas fendas).
          if (m.cascalho > 0.05 || m.barranco > 0.3 || m.laje > 0.15) continue;
          const k = perto(x, z);
          if (m.lama < 0.15) comum.push(k);
          else if (m.lama > 0.7) naLama.push(k);
        }
      }
    }
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(comum.length).toBeGreaterThan(40);
    // Antes: a grama recuava de 0,3 a 1,8 u da água em toda beira comum
    // (fator ~0,3 a 1 u); agora fica de pé, só mais curta rente à água.
    comum.sort((a, b) => a - b);
    // (Os poucos abaixo ficam na ponta de um banco de cascalho vizinho.)
    expect(comum[Math.floor(comum.length * 0.03)]).toBeGreaterThan(0.5);
    // LIMITE MUDADO (N6, 2026-12-13): era > 0,8. A grama rente à água é
    // mais curta até o chão passar de `GRAMA_ALTA` (0,14 u) acima dela; sem o
    // canal cortado, a margem comum leva ~1,15 u para subir isso (era ~0,65,
    // ver o teste da faixa da cheia), então a 0,3–1,2 u da água a grama é
    // mais baixa: medido 0,77. Ela continua de pé até a água (o P3 acima).
    expect(media(comum)).toBeGreaterThan(0.7);
    if (naLama.length > 5) expect(media(naLama)).toBeLessThan(media(comum));
  });
});
