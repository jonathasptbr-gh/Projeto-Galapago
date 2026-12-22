import { describe, expect, it } from 'vitest';
import { LARGURA_BANCO, aguaEm, descreverBacia, margemVivaEm } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, baseJogo, decorDaMargemDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, margemDoCampo, relevoDoChunkNaJanela, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import fs from 'node:fs';
import { VARIANTES_RAIZ, malhaRaiz, malhasDeRaiz } from '../src/sim/raiz_malha';
import { ancoraDaRaiz, entradaFloraDoChunk, planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';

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
    let total = 0, banco = 0, foraDaCurva = 0, comBarranco = 0, dentroForte = 0;
    for (const l of lados()) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      total++;
      if (m.curva >= 0.4) dentroForte++;
      if (m.cascalho < 0.5) continue;
      banco++;
      if (m.curva < 0.4) foraDaCurva++;
      if (m.barranco > 0.05 || m.gramado > 0.05) comBarranco++;
    }
    // Medido na semente 42: ~4% dos lados com o banco pleno até a N6; com o
    // meandro pela largura (N6, onda de 10–14 larguras) a curva de dentro
    // forte passou a ~34% dos lados e o banco a ~18%. Limite mudado: o teto
    // fixo de 12% dos lados virou fração das curvas de dentro fortes (nem
    // toda curva forte tem banco; medido ~52%).
    expect(banco / total).toBeGreaterThan(0.02);
    expect(banco / dentroForte).toBeLessThan(0.7);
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
      // N6: na planície aterrada e no brejo de passagem toda a beira fica
      // rente ao nível (3 cm), com ou sem banco: ali a comparação não mede o banco.
      if (m.banhado > 0.05) continue;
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
    // Medido na semente 42 (N2, a energia do rio escolhe a parede): 110
    // lados, P25 ~0,26, P75 ~0,49, P90 ~0,86; ~4,5% são degrau baixo (nada
    // sobe mais que 45°). Na R2 (ruído): P25 ~0,35, P75 ~0,75, 14% baixos.
    // Sem a R2 (parede inteira): P25 ~0,65.
    expect(fracoes.length).toBeGreaterThan(60);
    const q = (p: number): number => fracoes[Math.floor(fracoes.length * p)];
    expect(q(0.25)).toBeLessThan(0.45);
    expect(q(0.9)).toBeGreaterThan(0.7);
    expect(fracoes.filter((f) => f < 0.15).length / fracoes.length).toBeGreaterThan(0.025);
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
      const c = gerarChunkRelevo(Math.floor((l.x + l.nx * 2) / TAMANHO_CHUNK), Math.floor((l.z + l.nz * 2) / TAMANHO_CHUNK), S);
      return vivaDoCampo(c, margemDoCampo(c))!;
    };
    const maior = (v: Float32Array, k: number): number => {
      let m = 0;
      for (let i = k; i < v.length; i += CANAIS_VIVA) m = Math.max(m, v[i]);
      return m;
    };
    expect(maior(canais(banco!), 3)).toBeGreaterThan(0.5);
    // O corte do barranco: do topo (0) ao pé (a altura da margem).
    expect(maior(canais(barranco!), 4)).toBeGreaterThan(0.6);
  });
});

describe('R2 — raízes do barranco (ajuste do operador)', () => {
  it('pequenas, só na borda de cima de paredes com altura, viradas para a água', () => {
    const raizes = decorDaMargemDoRelevo(-160, -160, 320, 320, S).filter((d) => d.tipo === 'raiz');
    expect(raizes.length).toBeGreaterThan(20);
    let naBorda = 0;
    for (const d of raizes) {
      // Em terra, perto da água (a parede fica a ~0,5–3 u da linha d'água).
      const b = aguaComBordaEm(d.x, d.z, S).borda;
      expect(b, `${d.x},${d.z}`).toBeLessThan(0);
      expect(b, `${d.x},${d.z}`).toBeGreaterThan(-4.5);
      expect(d.escala).toBeLessThan(1.3);
      // Na borda: o chão logo para o lado da água (onde a malha aponta) é bem
      // mais baixo que o do pé da raiz — ela pende sobre a parede.
      const fx = Math.sin(d.giro), fz = Math.cos(d.giro);
      const aqui = aguaEm(d.x, d.z, S, baseJogo).chao;
      const frente = aguaEm(d.x + fx * 0.6, d.z + fz * 0.6, S, baseJogo).chao;
      if (aqui - frente > 0.2) naBorda++;
    }
    expect(naBorda / raizes.length).toBeGreaterThan(0.8);
  });

  it('a malha da raiz é do tamanho da grama (0,34 u) e determinística', () => {
    for (let i = 0; i < VARIANTES_RAIZ; i++) {
      const m = malhaRaiz(i);
      expect(m.v.length).toBe(m.c.length * 3);
      expect(m.tri).toBeGreaterThan(20);
      let minY = 0, maxY = -Infinity, maxH = 0;
      for (let k = 0; k < m.v.length; k += 3) {
        minY = Math.min(minY, m.v[k + 1]);
        maxY = Math.max(maxY, m.v[k + 1]);
        maxH = Math.max(maxH, Math.abs(m.v[k]), Math.abs(m.v[k + 2]));
      }
      expect(maxY).toBeLessThan(0.05);
      expect(-minY).toBeGreaterThan(0.08);
      expect(-minY).toBeLessThan(0.34);
      expect(maxH).toBeLessThan(0.3);
      expect(malhaRaiz(i)).toEqual(m);
    }
  });
});

describe('R2 — raízes no chão desenhado', () => {
  it('descem a parede do chão desenhado, a maior parte fora da terra', () => {
    const flora = JSON.parse(fs.readFileSync('public/data/flora.json', 'utf8'));
    const raizes = malhasDeRaiz();
    const resumo = resumoDaFlora({ meshes: { ...flora.meshes, ...raizes } });
    let n = 0;
    // Procedural: os chunks de raízes achadas pela regra (decor da margem) —
    // os trechos fixos ([168, 137] e [131, 304] na R2, [72, 184] e [136, 312]
    // na N2) mudavam a cada etapa da água. N6: o vale é manso e a raiz só
    // pendura onde o chão desenhado é parede (ancoraDaRaiz descarta a
    // maioria). R5: a parede mais alta da serra virou laje (rocha, sem raiz)
    // e os chunks de mais raízes da semente 42 já não juntavam amostra; os
    // chunks de 3 sementes entram juntos, pelos de mais raízes que a regra de
    // âncora (ancoraDaRaiz) aceita no chão analítico tomado nos vértices da
    // malha de 0,5 u (o desenhado), barato de medir.
    const chunks: { s: number; cx: number; cz: number; n: number }[] = [];
    for (const s of [42, 11, 3]) {
      const porChunk = new Map<string, { s: number; cx: number; cz: number; n: number }>();
      // O chão desenhado é o analítico nos vértices da malha de 0,5 u.
      const vertices = new Map<number, number>();
      const v = (i: number, j: number): number => {
        const k = i * 100003 + j;
        let h = vertices.get(k);
        if (h === undefined) vertices.set(k, h = aguaEm(i * 0.5, j * 0.5, s, baseJogo).chao);
        return h;
      };
      const malha = (x: number, z: number): number => {
        const i = Math.floor(x * 2), j = Math.floor(z * 2), u = x * 2 - i, w = z * 2 - j;
        return (v(i, j) * (1 - u) + v(i + 1, j) * u) * (1 - w) + (v(i, j + 1) * (1 - u) + v(i + 1, j + 1) * u) * w;
      };
      for (const d of decorDaMargemDoRelevo(-400, -400, 400, 400, s)) {
        if (d.tipo !== 'raiz') continue;
        if (!ancoraDaRaiz(malha, d.x, d.z, d.giro, d.escala)) continue;
        const cx = Math.floor(d.x / TAMANHO_CHUNK), cz = Math.floor(d.z / TAMANHO_CHUNK);
        const k = `${cx},${cz}`;
        const c = porChunk.get(k) ?? porChunk.set(k, { s, cx, cz, n: 0 }).get(k)!;
        c.n++;
      }
      chunks.push(...porChunk.values());
    }
    chunks.sort((a, b) => b.n - a.n);
    for (const { s: S, cx, cz } of chunks.slice(0, 8)) {
      if (n > 3) break;
      const d = prepararJanela(cx * TAMANHO_CHUNK - 32, cz * TAMANHO_CHUNK - 32, S, [[cx, cz]], [], resumo, { semGrama: true });
      const { regiao, relevo } = relevoDoChunkNaJanela(cx, cz, d.mapa, new Map(), []);
      const h = (x: number, z: number): number => alturaChao(relevo.campo, x, z, S);
      const plano = planejarFlora(regiao, entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, d.vegetacao).vegetacao, resumo, { alturaChao: h });
      for (const it of plano.itens.filter((i) => i.tipo === 'raiz')) {
        n++;
        const m = raizes[it.malha];
        const s = Math.sin(it.giro), c = Math.cos(it.giro);
        let abaixo = 0;
        for (let k = 0; k < m.v.length; k += 3) {
          const lx = m.v[k] * it.escala[0], ly = m.v[k + 1] * it.escala[1], lz = m.v[k + 2] * it.escala[2];
          if (it.y + ly < h(it.x + c * lx + s * lz, it.z - s * lx + c * lz) - 0.01) abaixo++;
        }
        // Medido: ~7–37% (o anel da base, encostado na terra, e a ponta de
        // algumas, que entra no chão onde a parede desenhada amacia no pé).
        expect(abaixo / (m.v.length / 3), `${it.x},${it.z}`).toBeLessThan(0.4);
      }
    }
    expect(n).toBeGreaterThan(3);
  });
});

describe('R2 — sem grama na parede do barranco', () => {
  it('perto da água a grama some onde o chão desenhado passa de ~58°', () => {
    // Procedural: o chunk de um lado de barranco alto achado pela regra
    // (barranco pleno e ≥ 0,8 u de altura), não o trecho fixo (168, 137).
    let alvo: Lado | null = null;
    for (const l of lados()) {
      const m = margemVivaEm(l.x + l.nx * 2, l.z + l.nz * 2, S, baseJogo);
      if (m.barranco < 0.9) continue;
      const p = perfil(l, 3);
      if (p && p.chao[p.chao.length - 1] - p.chao[0] > 0.8) { alvo = l; break; }
    }
    expect(alvo).toBeTruthy();
    const cx = Math.floor((alvo!.x + alvo!.nx * 2) / TAMANHO_CHUNK), cz = Math.floor((alvo!.z + alvo!.nz * 2) / TAMANHO_CHUNK);
    const d = prepararJanela(cx * TAMANHO_CHUNK - 32, cz * TAMANHO_CHUNK - 32, S, [[cx, cz]], []);
    const { relevo } = relevoDoChunkNaJanela(cx, cz, d.mapa, new Map(), []);
    const h = (x: number, z: number): number => alturaChao(relevo.campo, x, z, S);
    const lote = d.gramaChunks.find((g) => g.cx === cx && g.cz === cz)!.lote;
    const m = lote.matrizesTufos;
    let naParede = 0, perto = 0;
    for (let i = 0; i < lote.tufos; i++) {
      const x = m[i * 16 + 12], z = m[i * 16 + 14];
      if (aguaComBordaEm(x, z, S).borda < -3) continue;
      perto++;
      const gx = (h(x + 0.15, z) - h(x - 0.15, z)) / 0.3, gz = (h(x, z + 0.15) - h(x, z - 0.15)) / 0.3;
      if (Math.hypot(gx, gz) > 1.6) naParede++;
    }
    expect(perto).toBeGreaterThan(50);
    expect(naParede).toBe(0);
  });
});
