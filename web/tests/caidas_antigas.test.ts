import { describe, expect, it } from 'vitest';
import { ANTIGAS, ancoraNaAntiga, antigaInteira, cadeiaDoFuste, nomeDaAntigaInteira, pecasDoTronco } from '../src/sim/arvore_antiga';
import { deitarTronco, formaDaCaida, medirDeitada, troncoDaCaida, troncoDaRecente } from '../src/sim/arvore_deitada';
import { RAIO_CAIDO } from '../src/sim/caidas';
import { COMPRIMENTO_CAIDO, Oficina, musgo, pontaQuebrada, type MalhaCaido } from '../src/sim/caidos_malha';
import { COGUMELOS_F2 } from '../src/sim/flora_f2';
import { ESCALA_CAIDO, resumoDaFlora } from '../src/sim/flora_plano';
import { PASSO_FRUTO, indiceDaEspecie } from '../src/sim/frutos';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { TAU } from '../src/sim/vec';
import { floraDoJogo } from './apoio/flora';

/** RT5b — as caídas antigas com o tronco da espécie; a do corte de serra fica como é. */
const ASSET = floraDoJogo();
const RESUMO = resumoDaFlora(ASSET);
const TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(n));
const FORMAS = Object.keys(ANTIGAS);
const feitas = new Map<string, MalhaCaido>();
const antiga = (f: string, t: string): MalhaCaido => {
  const k = `${f}@${t}`;
  if (!feitas.has(k)) feitas.set(k, antigaInteira(f, ASSET.meshes[t]));
  return feitas.get(k)!;
};
/** A distância de um ponto à casca, em amostras de cada face (as compridas passam de 1 u). */
function longeDaCasca(m: MalhaCaido, p: readonly number[]): number {
  let d = Infinity;
  for (let i = 0; i < m.v.length; i += 9) {
    const xs = [m.v[i], m.v[i + 3], m.v[i + 6]];
    if (Math.min(...xs) > p[0] + 0.1 || Math.max(...xs) < p[0] - 0.1) continue;
    for (let a = 0; a <= 24; a++) for (let b = 0; a + b <= 24; b++) {
      const e = (q: number): number => (m.v[i + q] * a + m.v[i + 3 + q] * b + m.v[i + 6 + q] * (24 - a - b)) / 24;
      d = Math.min(d, Math.hypot(e(0) - p[0], e(1) - p[1], e(2) - p[2]));
    }
  }
  return d;
}

describe('a malha da antiga', () => {
  it('a forma guarda o raio do contato, e a do corte de serra não muda', () => {
    for (const f of FORMAS) expect(ANTIGAS[f].raio).toBe(RAIO_CAIDO[f]);
    expect(nomeDaAntigaInteira('Troncos_caidos_1', 'Folhas_Mata_0')).toBe('Troncos_caidos_1');
    const nome = nomeDaAntigaInteira('Troncos_caidos_2', 'Folhas_Mata_0');
    expect([formaDaCaida(nome), troncoDaCaida(nome), troncoDaRecente(nome)]).toEqual(['Troncos_caidos_2', 'Troncos_Mata_0', null]);
  });

  it.each(TRONCOS)('%s: o fuste é o tronco, do pé para cima, não uma raiz nem um galho', (t) => {
    const c = cadeiaDoFuste(pecasDoTronco(ASSET.meshes[t]));
    expect(c[0].baixo[1]).toBeLessThan(0.7);
    for (let i = 1; i < c.length; i++) expect(c[i].grosso).toBeLessThan(c[i - 1].grosso * 1.05);
    expect(c[c.length - 1].alto[1] - c[0].baixo[1]).toBeGreaterThan(1.5);
  });

  it.each(FORMAS)('%s: o pé aberto da árvore em pé não fica no tronco, como um anel de galhos partidos', (f) => {
    // A conífera não abre o pé e tem galho de verdade ali.
    const sobra = TRONCOS.filter((t) => !t.includes('Conifera')).flatMap((t) => {
      const { v } = antiga(f, t), R = RAIO_CAIDO[f];
      let fora = 0;
      for (let i = 0; i < v.length; i += 3) if (v[i] > 0.3 && v[i] < 0.13 * COMPRIMENTO_CAIDO[f]) fora = Math.max(fora, Math.hypot(v[i + 1] - R, v[i + 2]));
      return fora > 1.6 * R ? [`${t}: ${(fora / R).toFixed(2)}`] : [];
    });
    expect(sobra).toEqual([]);
  });

  it.each(FORMAS)('%s: a luz dá a volta na casca, sem face chapada de prisma', (f) => {
    for (const t of TRONCOS) {
      const { v, n } = antiga(f, t);
      let chapadas = 0;
      for (let i = 0; i < v.length; i += 9) chapadas += Number([3, 6].every((q) => Math.hypot(n[i] - n[i + q], n[i + 1] - n[i + q + 1], n[i + 2] - n[i + q + 2]) < 1e-3));
      expect(chapadas / (v.length / 9), t).toBeLessThan(0.1);
    }
  });

  it('nenhuma normal fica contra a face, na antiga e na recente', () => {
    const contra = (v: ArrayLike<number>, n: ArrayLike<number>): number => {
      let pior = 1;
      for (let i = 0; i < v.length; i += 9) {
        const u = [0, 1, 2].map((q) => v[i + 6 + q] - v[i + q]), w = [0, 1, 2].map((q) => v[i + 3 + q] - v[i + q]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...f);
        // (o miolo da ponta de um galhinho, que nem se vê, fica de fora)
        if (l / 2 < 1e-3) continue;
        for (const e of [0, 3, 6]) pior = Math.min(pior, (f[0] * n[i + e] + f[1] * n[i + e + 1] + f[2] * n[i + e + 2]) / l);
      }
      return pior;
    };
    for (const t of TRONCOS) {
      const tronco = ASSET.meshes[t], copa = ASSET.meshes[t.replace('Troncos_', 'Folhas_')] as unknown as { y0?: number; y1?: number };
      const { v, n } = deitarTronco(tronco, medirDeitada(tronco, copa));
      expect(contra(v, n), `recente ${t}`).toBeGreaterThan(-0.2);
      for (const f of FORMAS) expect(contra(antiga(f, t).v, antiga(f, t).n), `${f} ${t}`).toBeGreaterThan(-0.2);
    }
  });

  it('o limo fica no alto do fuste, e não embaixo', () => {
    const { v, n, c } = antiga('Troncos_caidos', TRONCOS[0]), verde = (i: number): number => parseInt(c[i].slice(3, 5), 16) - parseInt(c[i].slice(1, 3), 16);
    // A borda da almofada de musgo tem uma cor só, a mais comum entre as esverdeadas: fora da conta.
    const vezes = new Map<string, number>();
    c.forEach((h, i) => { if (verde(i) > 0) vezes.set(h, (vezes.get(h) ?? 0) + 1); });
    const almofada = new Set([...vezes].filter(([, q]) => q >= 24).map(([h]) => h));
    const do_ = (lado: number): number => Math.max(...c.map((h, i) => (v[i * 3] > 0.3 && n[i * 3 + 1] * lado > 0.5 && !almofada.has(h) ? verde(i) : -99)));
    expect(do_(1)).toBeGreaterThan(do_(-1) + 5);
  });

  it('a ponta quebrada é uma crista que ondula, sem dente nem bico', () => {
    for (const alcance of [0.05, 0.2]) for (let s = 0; s < 20; s++) {
      const o = new Oficina(), k = 8, anel = Array.from({ length: k }, (_, i): [number, number, number] => [0, 0.2 * Math.cos((i / k) * TAU), 0.2 * Math.sin((i / k) * TAU)]);
      let q = s / 20;
      pontaQuebrada(o, anel, [0, 0, 0], [1, 0, 0], () => (q = (q * 7.13 + 0.37) % 1), alcance);
      const { v } = o.malha(), pontos = Array.from({ length: v.length / 3 }, (_, i) => v.slice(i * 3, i * 3 + 3)), alto = Math.max(...pontos.map((p) => p[0]));
      // O mais alto fica na borda, e não no meio: nada termina em bico.
      expect(alto).toBeLessThan(1.15 * alcance);
      for (const p of pontos) if (p[0] > 0.95 * alto) expect(Math.hypot(p[1], p[2])).toBeGreaterThan(0.1);
      // De um ponto da crista ao vizinho, menos que meio alcance.
      const crista = new Array<number>(k).fill(0);
      for (const p of pontos) if (Math.hypot(p[1], p[2]) > 0.01) { const i = (Math.round((Math.atan2(p[2], p[1]) / TAU) * k) + k) % k; crista[i] = Math.max(crista[i], p[0]); }
      crista.forEach((c, i) => expect(Math.abs(c - crista[(i + 1) % k])).toBeLessThan(0.5 * alcance));
    }
  });

  it('a luz da ponta quebrada segue a face, na casca e na madeira de dentro, até no galhinho', () => {
    for (const [raio, alcance] of [[0.02, 0.05], [0.05, 0.1], [0.2, 0.2]]) for (let s = 0; s < 20; s++) {
      const o = new Oficina(), k = 6, anel = Array.from({ length: k }, (_, i): [number, number, number] => [0, raio * Math.cos((i / k) * TAU), raio * Math.sin((i / k) * TAU)]);
      let q = s / 20;
      pontaQuebrada(o, anel, [0, 0, 0], [1, 0, 0], () => (q = (q * 7.13 + 0.37) % 1), alcance);
      const { v, n } = o.malha();
      for (let i = 0; i < v.length; i += 9) {
        const [a, b, c] = [0, 3, 6].map((e) => v.slice(i + e, i + e + 3)), u = b.map((x, e) => x - a[e]), w = c.map((x, e) => x - a[e]);
        const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], lado = Math.hypot(...face);
        for (const e of [0, 3, 6]) expect(Math.abs(face[0] * n[i + e] + face[1] * n[i + e + 1] + face[2] * n[i + e + 2]) / lado, `raio ${raio}, sorteio ${s}`).toBeGreaterThan(0.02);
        const sinal = [0, 3, 6].map((e) => Math.sign(face[0] * n[i + e] + face[1] * n[i + e + 1] + face[2] * n[i + e + 2]));
        expect(new Set(sinal).size).toBe(1);
      }
    }
  });

  it('o musgo é almofada: baixa, a borda some dentro da casca e da cor dela, e não passa da ponta do tronco', () => {
    const o = new Oficina(), raio = 0.3;
    let q = 0.31;
    musgo(o, [[0, 0, 0], [1, 0, 0], [2, 0, 0]], [raio, raio, raio], () => (q = (q * 7.13 + 0.37) % 1), 12, '#806040');
    const { v, c } = o.malha(), sobe = Array.from({ length: v.length / 3 }, (_, i) => Math.hypot(v[i * 3 + 1], v[i * 3 + 2]) - raio);
    expect(Math.max(...sobe)).toBeLessThan(0.06);
    const borda = sobe.map((s, i) => ({ s, cor: c[i] })).filter((p) => p.s < 0);
    expect(borda.length).toBeGreaterThan(0);
    // A borda é mais casca que musgo: o vermelho dela não fica abaixo do verde por muito.
    for (const { cor } of borda) expect(parseInt(cor.slice(3, 5), 16) - parseInt(cor.slice(1, 3), 16)).toBeLessThan(20);
    const verde = (h: string): boolean => parseInt(h.slice(3, 5), 16) - parseInt(h.slice(1, 3), 16) > 45;
    for (const f of FORMAS) for (const t of TRONCOS) {
      const m = antiga(f, t);
      m.c.forEach((cor, i) => { if (verde(cor)) { expect(m.v[i * 3], t).toBeGreaterThan(ANTIGAS[f].x0); expect(m.v[i * 3], t).toBeLessThan(COMPRIMENTO_CAIDO[f]); } });
    }
  });

  it.each(FORMAS)('%s: em toda espécie, no comprimento e no raio do contato, no chão e sem peça solta', (f) => {
    const L = COMPRIMENTO_CAIDO[f], R = RAIO_CAIDO[f];
    for (const t of TRONCOS) {
      const m = antiga(f, t);
      expect(m.v.every(Number.isFinite) && m.n.every(Number.isFinite), t).toBe(true);
      expect([m.c.length * 3, m.n.length], t).toEqual([m.v.length, m.v.length]);
      expect(m.tri, t).toBeLessThan(1300);
      let x1 = 0, y0 = Infinity, y1 = 0, z = 0;
      for (let i = 0; i < m.v.length; i += 3) {
        x1 = Math.max(x1, m.v[i]);
        if (m.v[i] > 0.3) y0 = Math.min(y0, m.v[i + 1]);
        y1 = Math.max(y1, m.v[i + 1]);
        z = Math.max(z, Math.abs(m.v[i + 2]));
      }
      expect(x1, t).toBeGreaterThan(L * 0.97);
      expect(x1, t).toBeLessThan(L * 1.09);
      expect(y0, t).toBeGreaterThan(-0.08);
      expect(y1, t).toBeLessThan(1.25);
      expect(z, t).toBeLessThan(1.6);
      // O tronco (o que passa pelo eixo) tem a grossura do contato no meio do primeiro terço.
      let alto = 0;
      for (let i = 0; i < m.v.length; i += 9) for (let e = 0; e < 3; e++) {
        const a = i + e * 3, b = i + ((e + 1) % 3) * 3, q = L * 0.3;
        if ((m.v[a] - q) * (m.v[b] - q) >= 0) continue;
        const k = (q - m.v[a]) / (m.v[b] - m.v[a]), zc = m.v[a + 2] + (m.v[b + 2] - m.v[a + 2]) * k;
        if (Math.abs(zc) < R * 0.4) alto = Math.max(alto, m.v[a + 1] + (m.v[b + 1] - m.v[a + 1]) * k);
      }
      expect(alto, t).toBeGreaterThan(R * 1.5);
    }
  });

  it('as normais do tronco apontam para fora', () => {
    for (const f of FORMAS) for (const t of TRONCOS) {
      const m = antiga(f, t), R = RAIO_CAIDO[f];
      let fora = 0, dentro = 0;
      for (let i = 0; i < m.v.length; i += 9) {
        const c = [0, 1, 2].map((q) => (m.v[i + q] + m.v[i + 3 + q] + m.v[i + 6 + q]) / 3);
        if (c[0] < 0.4 || c[0] > COMPRIMENTO_CAIDO[f] * 0.5 || Math.abs(Math.hypot(c[1] - R, c[2]) - R) > R * 0.25) continue;
        if ((c[1] - R) * m.n[i + 1] + c[2] * m.n[i + 2] > 0) fora++; else dentro++;
      }
      expect(fora, `${f} ${t}`).toBeGreaterThan(2 * dentro);
    }
  });

  it('o cogumelo-ostra segue na casca', () => {
    // No mundo (u): a da oficina tem a escala dela.
    let pior = 0;
    for (const f of FORMAS) for (const t of TRONCOS) for (const a of ASSET.ancoras?.[f] ?? []) pior = Math.max(pior, longeDaCasca(antiga(f, t), ancoraNaAntiga(f, a)) * (ESCALA_CAIDO[f] ?? 1));
    expect(pior).toBeGreaterThan(0);
    expect(pior, `${pior}`).toBeLessThan(0.06);
  });
});

describe('no mapa', () => {
  // As duas últimas têm o tronco da oficina deitado no rio.
  const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 176, -96], [7, 0, 0], [7, 160, 64], [5, 64, -128]];
  const preparar = (j: readonly [number, number, number]) => {
    const dados = prepararJanela(j[1], j[2], j[0], chunksDaJanela(j[1], j[2]), [], RESUMO), floras = dados.floras!;
    const itens = floras.flatMap(({ flora }) => flora.grupos
      .filter((g) => g.tipo === 'tronco_caido' && !g.malha.includes('recente'))
      .flatMap((g) => Array.from({ length: g.quantidade }, (_, k) => ({ malha: g.malha, m: flora.matrizes.slice((g.inicio + k) * 16, (g.inicio + k + 1) * 16) }))));
    return { floras, itens, arvores: dados.vegetacao.arvores };
  };
  it('a antiga toma o tronco da árvore mais perto, também no rio, e os cogumelos seguem no flanco', () => {
    let novas = 0, noRio = 0, ostras = 0;
    const especies = new Set<string>();
    for (const j of JANELAS) {
      const n = preparar(j);
      const ostra = COGUMELOS_F2.filter((c) => c.em === 'tronco_caido').map((c) => indiceDaEspecie(c.chave));
      for (const { malha, m } of n.itens) {
        const forma = formaDaCaida(malha), tronco = troncoDaCaida(malha);
        expect(!!tronco, malha).toBe(forma !== 'Troncos_caidos_1');
        if (!tronco) continue;
        novas++;
        especies.add(tronco);
        expect(ASSET.meshes[tronco]).toBeDefined();
        if (Math.abs(m[1]) > 1e-3) noRio++;
        // Os cogumelos dela, no flanco do tronco novo.
        const s = Math.hypot(m[0], m[1], m[2]), lados = (ASSET.ancoras?.[forma] ?? []).map((p) => ancoraNaAntiga(forma, p));
        for (const { flora: { frutos } } of n.floras) for (let o = 0; o < frutos.length; o += PASSO_FRUTO) {
          if (!ostra.includes(frutos[o + 10])) continue;
          const d = [0, 1, 2].map((q) => frutos[o + q] - m[12 + q]), local = [0, 4, 8].map((q) => (d[0] * m[q] + d[1] * m[q + 1] + d[2] * m[q + 2]) / (s * s));
          if (local[0] < -0.5 || local[0] > 5.5 || Math.hypot(local[1], local[2]) > 1) continue;
          ostras++;
          expect(Math.min(...lados.map((p) => Math.hypot(p[0] - local[0], p[1] - local[1], p[2] - local[2]))), malha).toBeLessThan(0.12);
        }
      }
    }
    expect(novas).toBeGreaterThan(5);
    expect(noRio).toBeGreaterThan(0);
    expect(especies.size).toBeGreaterThan(2);
    expect(ostras).toBeGreaterThan(0);
  }, 90000);
});

