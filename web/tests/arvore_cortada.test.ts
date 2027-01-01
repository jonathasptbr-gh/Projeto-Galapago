import { describe, expect, it } from 'vitest';
import { GIROS, deitando, giroCortado, malhaDoToco, malhaDoTroncoCortado, copaCortada, vestirEmPe } from '../src/sim/arvore_cortada';
import { COPA_DEITADA, type MalhaCopaDeitavel } from '../src/sim/copa_deitada';
import { fusteEm, tetoEm } from '../src/sim/entalhe';
import { medidaCortada } from '../src/sim/flora_plano';
import { floraDoJogo, lerT3 } from './apoio/flora';

// VF1e (docs/guias/arvores.md#corte-e-queda): as malhas da árvore cortada, de todas as espécies.

const ASSET = floraDoJogo(), COPAS = lerT3().meshes;
const TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_[A-Z]\w*_\d$/.test(n) && medidaCortada(ASSET, n));
type Ponto = [number, number, number];
/** A normal (×2 a área) do triângulo `t`, com a volta do jogo, que troca o 2º e o 3º vértice. */
const normal = (v: ArrayLike<number>, t: number): Ponto => {
  const p = (i: number): Ponto => [v[t * 9 + i * 3], v[t * 9 + i * 3 + 1], v[t * 9 + i * 3 + 2]], [a, c, b] = [p(0), p(1), p(2)];
  const u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
};
const area = (n: Ponto): number => Math.hypot(...n) / 2;

/** Até onde, em 24 rumos a partir do meio do fuste, a malha vai na altura `y`: 0 onde não há casca. */
function naAltura(v: ArrayLike<number>, y: number, d: { x: number; z: number }, todos: readonly { x: number; z: number }[] = [d]): number[] {
  const out = new Array<number>(24).fill(0);
  for (let t = 0; t + 8 < v.length; t += 9) {
    const ps: [number, number][] = [];
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3, b = t + ((e + 1) % 3) * 3, ya = v[a + 1] - y, yb = v[b + 1] - y;
      // (no corte, a casca acaba exatamente nele)
      if (Math.abs(ya) < 1e-9 && Math.abs(yb) < 1e-9) ps.push([v[a], v[a + 2]], [v[b], v[b + 2]]);
      else if (ya * yb < 0) ps.push([v[a] + ((v[b] - v[a]) * ya) / (ya - yb), v[a + 2] + ((v[b + 2] - v[a + 2]) * ya) / (ya - yb)]);
    }
    // Só a casca: a tampa, inteira na altura, não conta.
    if (ps.length !== 2) continue;
    // (o outro fuste não é deste)
    const [mx, mz] = [(ps[0][0] + ps[1][0]) / 2, (ps[0][1] + ps[1][1]) / 2];
    if (todos.some((o) => Math.hypot(mx - o.x, mz - o.z) < Math.hypot(mx - d.x, mz - d.z) - 1e-9)) continue;
    const [[x0, z0], [x1, z1]] = ps.map(([x, z]) => [x - d.x, z - d.z]);
    for (let k = 0; k < 24; k++) {
      const c = Math.cos((k * Math.PI) / 12 + 0.1), s = Math.sin((k * Math.PI) / 12 + 0.1), l0 = z0 * c - x0 * s, l1 = z1 * c - x1 * s;
      if (l0 * l1 > 0 || l0 === l1) continue;
      const f = l0 / (l0 - l1), r = (x0 + (x1 - x0) * f) * c + (z0 + (z1 - z0) * f) * s;
      out[k] = Math.max(out[k], r);
    }
  }
  return out;
}
/** O tronco acima do corte, de volta ao espaço da árvore em pé. */
function acimaEmPe(tronco: { v: number[]; c: string[] }, m: NonNullable<ReturnType<typeof medidaCortada>>): { v: number[] } {
  const { emPe } = malhaDoTroncoCortado(tronco, m, 0), v: number[] = [];
  for (let i = 0; i < emPe.length; i += 3) v.push((m.pe - emPe[i + 1]) / m.k, Math.abs(emPe[i]) < 1e-6 ? m.corte : emPe[i] / m.k + m.corte, emPe[i + 2] / m.k);
  return { v };
}

describe.each(TRONCOS)('%s cortado', (nome) => {
  const m = medidaCortada(ASSET, nome)!, tronco = ASSET.meshes[nome] as { v: number[]; c: string[] };
  const discos = (k: number): number => m.discos.reduce((s, d) => s + Math.PI * (d.r * k) ** 2, 0);

  it('o toco tem em cima uma tampa redonda e inteira, virada para o céu, e nada acima do corte', () => {
    const { v, tri } = malhaDoToco(tronco, m);
    let tampa = 0;
    for (let t = 0; t < tri; t++) {
      const ys = [1, 4, 7].map((i) => v[t * 9 + i]);
      expect(Math.max(...ys)).toBeLessThanOrEqual(m.corte + 1e-9);
      if (Math.min(...ys) < m.corte - 1e-9) continue;
      const n = normal(v, t);
      if (area(n) < 1e-9) continue;
      expect(n[1], `triângulo ${t}`).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) expect(Math.min(...m.discos.map((d) => Math.hypot(v[t * 9 + i * 3] - d.x, v[t * 9 + i * 3 + 2] - d.z) / d.r))).toBeLessThanOrEqual(1.001);
      tampa += area(n);
    }
    // O disco, a menos do que os 24 lados perdem.
    expect(tampa / discos(1)).toBeGreaterThan(0.94);
  });

  it('nada do que o corte pega por dentro do tronco encosta na tampa: riscaria a madeira', () => {
    const { v, tri } = malhaDoToco(tronco, m);
    for (let t = 0; t < tri; t++) {
      const noCorte = [0, 1, 2].filter((i) => Math.abs(v[t * 9 + i * 3 + 1] - m.corte) < 1e-9);
      // (a tampa tem os três; a casca, um ou dois)
      if (noCorte.length === 3) continue;
      for (const i of noCorte) expect(Math.min(...m.discos.map((d) => Math.hypot(v[t * 9 + i * 3] - d.x, v[t * 9 + i * 3 + 2] - d.z) / d.r)), `triângulo ${t}`).toBeGreaterThan(0.79);
    }
  });

  it('o arredondado do corte é só da casca: a peça de dentro do tronco fica onde estava', () => {
    const fica = new Set<string>(), { v } = malhaDoToco(tronco, m), chave = (a: ArrayLike<number>, i: number): string => [0, 1, 2].map((q) => a[i + q].toFixed(6)).join();
    for (let i = 0; i < v.length; i += 3) fica.add(chave(v, i));
    const andou: string[] = [];
    for (let i = 0; i < tronco.v.length; i += 3) {
      const r = Math.min(...m.discos.map((d) => Math.hypot(tronco.v[i] - d.x, tronco.v[i + 2] - d.z) / d.r));
      if (tronco.v[i + 1] < m.corte && r < 0.55 && !fica.has(chave(tronco.v, i))) andou.push(`vértice ${i / 3}, a ${r.toFixed(2)} do raio`);
    }
    expect(andou).toEqual([]);
  });

  it('a tampa casa com a casca em toda a volta, no toco e no tronco: nem no ar, nem pequena, nem em estrela', () => {
    for (const d of m.discos) {
      // No meio do fuste que havia ali, e da grossura dele: a maior parte da volta tem a casca da árvore perto da beira.
      const havia = naAltura(tronco.v, m.corte, d, m.discos);
      expect(havia.filter((r) => r > 0.75 * d.r && r < 1.3 * d.r).length, havia.map((r) => (r / d.r).toFixed(2)).join()).toBeGreaterThanOrEqual(13);
    }
    for (const { v } of [malhaDoToco(tronco, m), acimaEmPe(tronco, m)]) for (const d of m.discos) {
      const casca = naAltura(v, m.corte, d, m.discos);
      for (const r of casca) expect(r / d.r).toBeLessThan(1.02);
      expect(Math.min(...casca) / d.r).toBeGreaterThan(0.88);
    }
  });

  it('acima do corte o tronco segue inteiro', () => {
    const { v } = acimaEmPe(tronco, m), r = Math.max(...m.discos.map((d) => d.r));
    for (const alto of [0.1, 0.5, 1, 2, 3, 4, 5]) {
      const antes = m.discos.map((d) => naAltura(tronco.v, m.corte + alto * r, d, m.discos)), depois = m.discos.map((d) => naAltura(v, m.corte + alto * r, d, m.discos));
      for (const [i, a] of antes.entries()) {
        // Onde havia casca em volta do fuste, há casca.
        if (Math.min(...a) > 0) expect(Math.min(...depois[i])).toBeGreaterThan(0);
        if (alto < 0.2) for (const x of depois[i]) expect(x / m.discos[i].r).toBeLessThan(1.35);
      }
    }
  });

  it('em qualquer giro, a tampa do tronco fica no meio da casca dele', () => {
    for (const k of [1, 3, 6]) {
      const { emPe } = malhaDoTroncoCortado(tronco, m, k), casca: number[] = [], tampa: number[] = [];
      // No plano do corte, a tampa (triângulos inteiros nele) e a casca (só uma aresta) cobrem o mesmo.
      for (let t = 0; t < emPe.length; t += 9) {
        const no = [0, 3, 6].filter((i) => Math.abs(emPe[t + i]) < 1e-6);
        if (no.length > 1) for (const i of no) (no.length === 3 ? tampa : casca).push(emPe[t + i + 1], emPe[t + i + 2]);
      }
      for (const e of [0, 1]) for (const fim of [Math.min, Math.max]) {
        const de = (l: number[]): number => l.filter((_, i) => i % 2 === e).reduce((p, q) => fim(p, q));
        expect(Math.abs(de(tampa) - de(casca)), `giro ${k}`).toBeLessThan(0.1 * m.discos[0].r * m.k);
      }
    }
  });

  it('deitado, a casca do corte anda com a tampa: o resto do pé aberto não descola dela', () => {
    for (let k = 0; k < GIROS; k++) {
      const { v, emPe } = malhaDoTroncoCortado(tronco, m, k), vao = (p: ArrayLike<number>, i: number, j: number): number => Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]);
      const tampa: number[] = [], casca: number[] = [];
      for (let t = 0; t < v.length; t += 9) {
        const no = [0, 3, 6].filter((i) => Math.abs(emPe[t + i]) < 1e-6);
        for (const i of no) (no.length === 3 ? tampa : casca).push(t + i);
      }
      let pior = 0;
      for (const i of casca) {
        const j = tampa.reduce((a, b) => (Math.hypot(emPe[b + 1] - emPe[i + 1], emPe[b + 2] - emPe[i + 2]) < Math.hypot(emPe[a + 1] - emPe[i + 1], emPe[a + 2] - emPe[i + 2]) ? b : a));
        pior = Math.max(pior, vao(v, i, j) - vao(emPe, i, j));
      }
      expect(pior, `giro ${k}`).toBeLessThan(0.02);
    }
  });

  it('cada ponto da casca sabe onde estava na malha de pé, em qualquer giro', () => {
    const de = (v: ArrayLike<number>, i: number): string => [v[i], v[i + 1], v[i + 2]].map((p) => Math.round(p * 1e3) + 0).join(), malha = new Set<string>();
    for (let i = 0; i < tronco.v.length; i += 3) malha.add(de(tronco.v, i));
    // (perto do corte a casca se arredonda)
    const alto = m.corte + 2 * Math.max(...m.discos.map((d) => d.r));
    for (const k of [0, 3, 7]) {
      const { casca, v } = malhaDoTroncoCortado(tronco, m, k);
      expect(casca).toHaveLength(v.length);
      let n = 0, dela = 0;
      for (let i = 0; i < casca.length; i += 3) if (casca[i + 1] > alto) { n++; dela += Number(malha.has(de(casca, i))); }
      expect(dela / n, `giro ${k}`).toBeGreaterThan(0.98);
    }
  });

  it('o tronco deitado fecha do lado do toco, guarda o tamanho e pousa na altura dele, em qualquer giro', () => {
    for (let k = 0; k < GIROS; k += 3) {
      const { v, tri, emPe } = malhaDoTroncoCortado(tronco, m, k);
      expect(emPe).toHaveLength(v.length);
      let tampa = 0;
      for (let t = 0; t < tri; t++) {
        // A tampa: os três vértices de pé estão no corte.
        if ([0, 3, 6].some((i) => Math.abs(emPe[t * 9 + i]) > 1e-6)) continue;
        const n = normal(v, t);
        if (area(n) < 1e-9) continue;
        expect(n[0]).toBeLessThan(0);
        tampa += area(n);
      }
      // A face sobe inclinada, e o tronco afina com a altura: cabe nela o que há de tronco em cada tira.
      const c = Math.cos((k * Math.PI) / 4), s = Math.sin((k * Math.PI) / 4), face = tetoEm(m.discos.map((d) => ({ ...d, x: d.x * c + d.z * s, z: d.z * c - d.x * s })), -1, 0, 1);
      let cabe = 0;
      for (let n = 0; n < 400; n++) for (const d of m.discos) {
        const alto = ((n + 0.5) / 400) * face.boca, f = fusteEm(d, alto), x = -face.d - alto / face.sobe - (f.x * c + f.z * s);
        if (Math.abs(x) < f.r) cabe += (2 * Math.sqrt(f.r ** 2 - x ** 2) * face.boca) / face.sobe / 400;
      }
      expect(tampa / (cabe * m.k ** 2)).toBeGreaterThan(0.94);
      // O comprimento é o que ela tinha acima do corte.
      let fim = 0, pe = 0;
      for (let i = 0; i < v.length; i += 3) { fim = Math.max(fim, v[i]); pe = Math.max(pe, emPe[i]); }
      expect(Math.abs(fim - pe)).toBeLessThan(0.35);
    }
  });

  it('a copa deitada guarda todas as folhas e quase todo o lado de cima, e só cede no de baixo, sem furar o chão', () => {
    const copa = COPAS[nome.replace('Troncos_', 'Folhas_')] as unknown as MalhaCopaDeitavel;
    const { v: daCopa, emPe } = copaCortada(copa, m, 2), v = daCopa.map((p) => p * m.k);
    expect(v).toHaveLength(copa.v.length);
    let alto = -Infinity, altoEmPe = -Infinity, fundo = Infinity;
    for (let i = 1; i < v.length; i += 3) { alto = Math.max(alto, v[i]); altoEmPe = Math.max(altoEmPe, emPe[i]); fundo = Math.min(fundo, v[i]); }
    expect(alto / altoEmPe).toBeGreaterThan(0.8);
    expect(fundo).toBeGreaterThan(COPA_DEITADA.base - 0.35);
  });
});

it('há árvore de cada espécie para cortar', () => expect(TRONCOS.length).toBeGreaterThan(8));

it('sem largura, giro nem curva a mais, os vértices de pé são os da malha; a forma deitada só chega perto do chão', () => {
  const m = medidaCortada(ASSET, TRONCOS[0])!, { emPe } = malhaDoTroncoCortado(ASSET.meshes[TRONCOS[0]] as { v: number[]; c: string[] }, m, 1);
  const igual = vestirEmPe(emPe, m, { largura: 1, altura: 1, sobra: 0, curva: null, giro: 1 });
  for (let i = 0; i < emPe.length; i += 1) expect(igual[i]).toBeCloseTo(emPe[i], 4);
  expect([0, 0.45, 1].map(deitando)).toEqual([0, 0, 1]);
});

it('o giro da malha e o que sobra dele dão o giro da árvore', () => {
  for (const [emPe, deitada] of [[0, 0], [5.1, -2.9], [0.3, 3.1], [6.2, 0.1], [1, 1.3]]) {
    const { k, sobra } = giroCortado(emPe, deitada), d = emPe - deitada - k * ((2 * Math.PI) / GIROS) - sobra;
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThan(GIROS);
    expect(Math.abs(sobra)).toBeLessThanOrEqual(Math.PI / GIROS + 1e-9);
    expect(Math.abs(Math.sin(d / 2))).toBeLessThan(1e-9);
  }
});
