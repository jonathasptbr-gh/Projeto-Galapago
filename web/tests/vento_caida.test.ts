import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MalhaT3 } from '../src/copa_t3_view';
import { carregarFloraT3, reiniciarFolhagemT3ParaTeste } from '../src/flora_detalhada';
import { nomeDaAntigaInteira } from '../src/sim/arvore_antiga';
import { doTopoParaABase } from '../src/malha_t3';
import { eixoDeitadoEm, nomeDaRecenteInteira, recenteInteira } from '../src/sim/arvore_deitada';
import { copaCortada, malhaDoTroncoCortado, nomeDaCopaCortada, nomeDoToco, nomeDoTroncoCortado } from '../src/sim/arvore_cortada';
import { RECENTE } from '../src/sim/caidos_malha';
import { deitarCopa, nomeDaCopaCaida, verticesDoCartao, type MalhaCopaDeitavel } from '../src/sim/copa_deitada';
import { GLSL_DOBRA_ARVORE } from '../src/sim/dobra_arvore';
import { medidaCortada, medidaDaCaida } from '../src/sim/flora_plano';
import { sorteio } from '../src/sim/rng';
import { GLSL_CAMPO_ARVORES } from '../src/sim/vento_arvores';
import { GLSL_VENTO_CAIDA, solturaDe } from '../src/sim/vento_caida';
import { ARQUIVO_T3, criarFloraDeTeste, floraDoJogo, lerT3 } from './apoio/flora';
import { Glsl } from './apoio/glsl';
import { compilar } from './apoio/shader';

// O vento na árvore deitada (docs/guias/clima.md#árvores-no-vento): a conta do shader do jogo, em todas as espécies.

type V = number[];
const ASSET = floraDoJogo(), COPAS = lerT3().meshes, comp = (v: V): number => Math.hypot(...v);
const ESPECIES = Object.keys(ASSET.meshes).filter((n) => /^Troncos_[A-Z]\w*_\d$/.test(n) && medidaCortada(ASSET, n) && COPAS[n.replace('Troncos_', 'Folhas_')]);

/** O shader com um campo de vento igual em todo lugar: tronco, folhas e sopro (x e z do mundo). */
function vento(tronco: V, folhas: V, pontas = 0, sopro: V = [0, 0, 0, 0]): (solto: V, rot: V[]) => V {
  const g = new Glsl(`uniform vec2 uVentoDir; uniform float uVentoTime;${GLSL_CAMPO_ARVORES}${GLSL_DOBRA_ARVORE}${GLSL_VENTO_CAIDA}`).por({
    uVentoDir: tronco, uVentoTime: 1.3, uCampoArvores: { ler: (x: number) => [[...tronco, ...folhas], [0, pontas, comp(sopro) > 0 ? 1 : 0, 0], sopro][x % 3] },
  });
  const f = g.funcao<V>('ventoNaCaida');
  return (solto, rot) => f(solto, rot, [3, 0, 5]);
}
/** A matriz da instância: giro, inclinação do chão e escala igual nos três eixos, por colunas. */
function instancia(giro: number, inclina: number, tomba: number, s: number): V[] {
  const [c, e] = [Math.cos(giro), Math.sin(giro)], [ci, si] = [Math.cos(inclina), Math.sin(inclina)], [ct, st] = [Math.cos(tomba), Math.sin(tomba)];
  const roda = ([x, y, z]: V): V => { const a = [x, y * ct - z * st, y * st + z * ct], b = [a[0] * ci - a[1] * si, a[0] * si + a[1] * ci, a[2]]; return [b[0] * c + b[2] * e, b[1], b[2] * c - b[0] * e].map((q) => q * s); };
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(roda);
}
const noMundo = (rot: V[], v: V): V => [0, 1, 2].map((i) => rot[0][i] * v[0] + rot[1][i] * v[1] + rot[2][i] * v[2]);
/** Quanto cada aresta da malha muda de comprimento no vento `sopra`: da menor para a maior, 1 é nada. */
function arestas(v: ArrayLike<number>, k: number, sopra: (solto: V, rot: V[]) => V, folhas = false): number[] {
  const s = solturaDe(v, 0, k, folhas), rot = instancia(0, 0, 0, k), out: number[] = [], fica = (i: number): V => [0, 1, 2].map((q) => v[i * 3 + q] * k);
  for (let t = 0; t < v.length / 3; t += 3) {
    const p = [t, t + 1, t + 2].map(fica), foi = p.map((q, i) => { const a = sopra([...s.subarray((t + i) * 4, (t + i) * 4 + 4)], rot); return q.map((c, e) => c + a[e] * k); });
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const antes = comp(p[a].map((q, e) => q - p[b][e])), depois = comp(foi[a].map((q, e) => q - foi[b][e]));
      if (antes > 0.03) out.push(Math.max(depois / antes, antes / depois));
    }
  }
  return out.sort((a, b) => a - b);
}
/** Os pontos da malha, um a cada `salto`, com o que há de solto neles. */
function pontos(v: ArrayLike<number>, x0: number, k: number, salto: number, folhas = false): { p: V; solto: V }[] {
  const s = solturaDe(v, x0, k, folhas), out: { p: V; solto: V }[] = [];
  for (let i = 0; i < v.length / 3; i += salto) out.push({ p: [v[i * 3] * k + x0, v[i * 3 + 1] * k, v[i * 3 + 2] * k], solto: [...s.subarray(i * 4, i * 4 + 4)] });
  return out;
}

describe.each(ESPECIES)('%s deitada, no vento', (nome) => {
  const m = medidaCortada(ASSET, nome)!, copa = COPAS[nome.replace('Troncos_', 'Folhas_')] as unknown as MalhaCopaDeitavel;
  const madeira = malhaDoTroncoCortado(ASSET.meshes[nome] as { v: number[]; c: string[] }, m, 1).v, doChao = recenteInteira(ASSET.meshes[nome] as { v: number[]; c: string[] }, medidaDaCaida(ASSET, nome)!).v;
  // (na ordem do jogo, do topo para a base: cartões de galhos diferentes ficam lado a lado)
  const emOrdem = (c: MalhaCopaDeitavel): MalhaT3 => doTopoParaABase(c as unknown as MalhaT3), cortada = copaCortada(emOrdem(copa) as unknown as MalhaCopaDeitavel, m, 1), mapa = emOrdem(deitarCopa(copa, undefined, medidaDaCaida(ASSET, nome)));
  const tronco = pontos(madeira, 0, 1, 5), folhas = pontos(cortada.v, 0, m.k, 23, true), doMapa = pontos(mapa.v, RECENTE.centroCopa, 1, 23, true);

  it('o tronco, a touceira e o que está no chão ficam parados; o galho alto e longe do tronco anda', () => {
    for (const { p, solto } of tronco) if (p[0] < 1.2 || p[1] < 0.12 || (p[0] < RECENTE.comprimento && Math.hypot(p[1] - eixoDeitadoEm(p[0]), p[2]) < RECENTE.raio)) expect(comp(solto.slice(0, 3)), p.join()).toBeLessThan(0.12);
    for (const malha of [folhas, doMapa]) expect(Math.max(...malha.map((q) => comp(q.solto.slice(0, 3))))).toBeGreaterThan(0.5 / m.k ** Number(malha === folhas));
  });

  it('a copa e o tronco leem o vento no mesmo lugar: o pé', () => {
    for (const [malha, x0, k] of [[tronco, 0, 1], [folhas, 0, m.k], [doMapa, RECENTE.centroCopa, 1]] as const) for (const { solto } of malha) expect(solto[3] * k + x0).toBeCloseTo(0, 4);
  });

  it('na rajada cheia nada estica: a folha anda inteira e a madeira quase não muda de comprimento', () => {
    for (const d of [[0, 1], [1, 0]]) {
      const sopra = vento(d.map((q) => q * 0.24), d.map((q) => q * 0.13), 0.1);
      for (const galhos of [arestas(madeira, 1, sopra), arestas(doChao, 1, sopra)]) {
        expect(galhos[Math.floor(galhos.length * 0.99)]).toBeLessThan(1.15);
        expect(galhos.at(-1)).toBeLessThan(1.35);
      }
      expect(arestas(cortada.v, m.k, sopra, true).at(-1)).toBeLessThan(1.001);
      expect(arestas(mapa.v, 1, sopra, true).at(-1)).toBeLessThan(1.001);
    }
  });

  it('cada cartão de folha tem a soltura só dele, a do meio, e quase nenhum larga o galho em que encosta', () => {
    const sopra = vento([0, 0.24], [0, 0.13], 0.1), rot = instancia(0, 0, 0, 1), casa = (p: V, e = 0, d = 0): number => Math.floor(p[e] / 0.06) + d;
    for (const [v, x0, k, lenha] of [[cortada.v, 0, m.k, madeira], [mapa.v, RECENTE.centroCopa, 1, doChao]] as const) {
      // A superfície dos galhos, a cada 4 cm das arestas: o lugar e o que há de solto nele.
      const grade = new Map<string, { p: V; solto: V }[]>(), lugares = pontos(lenha, 0, 1, 1), larga: number[] = [], s = solturaDe(v, x0, k, true);
      for (let t = 0; t < lugares.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [de, ate] = [lugares[t + a], lugares[t + b]], partes = Math.ceil(comp(de.p.map((q, e) => q - ate.p[e])) / 0.04);
        for (let i = 0; i < partes; i++) {
          const no = (x: V, y: V): V => x.map((q, e) => q + ((y[e] - q) * i) / partes), p = no(de.p, ate.p), chave = [0, 1, 2].map((e) => casa(p, e)).join();
          (grade.get(chave) ?? grade.set(chave, []).get(chave)!).push({ p, solto: no(de.solto, ate.solto) });
        }
      }
      for (let t = 0, n = 0; t < v.length / 3; t += n) {
        n = verticesDoCartao(v, t);
        const meio = [0, 1, 2].map((e) => Array.from({ length: n }, (_, i) => v[(t + i) * 3 + e]).reduce((a, b) => a + b, 0) / n), so = [...solturaDe(meio, x0, k)];
        for (let i = t; i < t + n; i++) expect(Math.hypot(...so.map((q, e) => q - s[i * 4 + e]))).toBeLessThan(1e-3);
        // O canto do cartão mais perto de um galho, a até 6 cm dele: é ali que ele está preso.
        let perto = 0.06, g: V | null = null;
        for (let i = t; i < t + n; i++) {
          const p = [v[i * 3] * k + x0, v[i * 3 + 1] * k, v[i * 3 + 2] * k];
          for (let q = 0; q < 27; q++) for (const o of grade.get([casa(p, 0, (q % 3) - 1), casa(p, 1, (((q / 3) | 0) % 3) - 1), casa(p, 2, ((q / 9) | 0) - 1)].join()) ?? []) {
            const d = comp(o.p.map((c, e) => c - p[e]));
            if (d < perto) [perto, g] = [d, o.solto];
          }
        }
        if (!g) continue;
        const folha = sopra(so.map((q, e) => (e < 3 ? q * k : q)), rot);
        larga.push(comp(sopra(g, rot).map((q, e) => q - folha[e])));
      }
      larga.sort((a, b) => a - b);
      // (a arvoreta tem poucos)
      expect(larga.length).toBeGreaterThan(10);
      expect(larga[Math.floor(larga.length * 0.9)]).toBeLessThan(0.06);
      expect(larga.at(-1)).toBeLessThan(0.12);
    }
  });

  it('na rajada cheia boa parte das folhas anda à vista, na cortada e na do mapa', () => {
    const sopra = vento([0, 0.24], [0, 0.13], 0.1);
    for (const [malha, k] of [[folhas, m.k], [doMapa, 1]] as const) {
      const rot = instancia(0, 0, 0, k), vista = malha.filter(({ solto }) => comp(noMundo(rot, sopra(solto, rot))) > 0.03).length / malha.length;
      // (a conífera tem os galhos curtos, rentes ao tronco)
      expect(vista).toBeGreaterThan(nome.includes('Conifera') ? 0.06 : 0.2);
    }
  });

  it('em qualquer giro e inclinação, vai para onde o vento do mundo sopra, e nenhum galho estica', () => {
    const r = sorteio(nome.length * 31 + 7);
    for (let n = 0; n < 12; n++) {
      const rumo = r() * 2 * Math.PI, d = [Math.cos(rumo), Math.sin(rumo)], rot = instancia(r() * 6.3, (r() - 0.5) * 1.2, (r() - 0.5) * 0.5, 0.7 + r() * 0.9), sopra = vento(d.map((q) => q * 0.3), d.map((q) => q * 0.18), 0.1);
      let aFavor = 0, andou = 0;
      for (const { solto } of [...tronco, ...folhas]) {
        const g = noMundo(rot, solto.slice(0, 3)), a = noMundo(rot, sopra(solto, rot)), l = comp(g);
        if (l < 0.01) { expect(comp(a)).toBe(0); continue; }
        expect(Math.abs(comp(g.map((q, i) => q + a[i])) / l - 1)).toBeLessThan(0.06);
        aFavor += a[0] * d[0] + a[2] * d[1]; andou += comp(a);
      }
      expect(andou).toBeGreaterThan(0);
      expect(aFavor / andou).toBeGreaterThan(0.5);
    }
  });
});

describe('a ligação com o desenho', () => {
  afterEach(() => { vi.unstubAllGlobals(); reiniciarFolhagemT3ParaTeste(); });

  it('toda deitada com copa tem o que o material do vento lê, e nenhuma outra malha leva isso à toa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(ARQUIVO_T3, { status: 200 })));
    const flora = criarFloraDeTeste(ASSET), vergam = ESPECIES.flatMap((t) => { const f = t.replace('Troncos_', 'Folhas_'); return [nomeDoTroncoCortado(t, 1), nomeDaCopaCortada(t, 1), nomeDaRecenteInteira(f), nomeDaCopaCaida('folhosa', f)]; });
    const parados = [...ESPECIES.flatMap((t) => [nomeDoToco(t), nomeDaAntigaInteira('Troncos_caidos', t.replace('Troncos_', 'Folhas_'))]), 'Troncos_caidos_1'], nomes = [...vergam, ...parados];
    const grupos = nomes.map((malha, inicio) => ({ malha, tipo: /^Copas/.test(malha) ? ('copa_caida' as const) : ('tronco_caido' as const), sombra: false, inicio, quantidade: 1 })), n = nomes.length;
    const { grupo } = flora.montarPreparada({ grupos, matrizes: new Float32Array(n * 16), cores: new Float32Array(n * 3), curvas: new Float32Array(n * 4), frutos: new Float32Array(0), arvores: 0, subBosque: 0, contagens: {} as never, malhas: nomes, triangulos: 0 });
    await carregarFloraT3();
    await new Promise((r) => setTimeout(r, 20));
    const malhas = new Map(grupo.children.filter((o) => o instanceof THREE.InstancedMesh).map((o) => [o.userData.malha as string, o as THREE.InstancedMesh]));
    expect(nomes.filter((v) => !malhas.has(v))).toEqual([]);
    const textos = new Map<THREE.Material, string>();
    for (const [nome, { geometry, material }] of malhas) {
      const mat = material as THREE.Material, texto = textos.get(mat) ?? compilar(mat).vertexShader, le = texto.includes('attribute vec4 aSolto;'), solto = geometry.getAttribute('aSolto') as THREE.BufferAttribute | undefined;
      textos.set(mat, texto);
      expect(le && !solto, nome).toBe(false);
      if (!vergam.includes(nome)) { for (let i = 0; i < (solto?.count ?? 0); i++) expect(Math.hypot(solto!.getX(i), solto!.getY(i), solto!.getZ(i))).toBe(0); continue; }
      expect(le, nome).toBe(true);
      expect(texto.split('ventoNaCaida(aSolto,')).toHaveLength(2);
      expect(texto).not.toMatch(/= dobraNoVertice\(position/);
      let maior = 0;
      for (let i = 0; i < solto!.count; i++) maior = Math.max(maior, Math.hypot(solto!.getX(i), solto!.getY(i), solto!.getZ(i)));
      expect(maior, nome).toBeGreaterThan(0.1);
      // A folha anda inteira: os três pontos de cada triângulo dela têm a mesma soltura.
      if (nome.startsWith('Copas')) for (let i = 0; i < solto!.count; i++) expect([solto!.getX(i), solto!.getY(i), solto!.getZ(i)], `${nome} ${i}`).toEqual([solto!.getX(i - (i % 3)), solto!.getY(i - (i % 3)), solto!.getZ(i - (i % 3))]);
    }
    flora.descartar();
  });
});

it('a ponta livre anda mais que o meio do galho, e o vento forte mais que o fraco', () => {
  const rot = instancia(0.7, 0.2, 0, 1), anda = (f: number, l: number): number => comp(vento([0, 0.3 * f], [0, 0.18 * f])([0.3 * l, 0.8 * l, 0.2 * l, 0], rot));
  for (const f of [0.3, 1]) expect(anda(f, 1) / anda(f, 2)).toBeLessThan(0.6);
  expect(anda(0.3, 2)).toBeLessThan(0.45 * anda(1, 2));
  expect(anda(1, 2)).toBeGreaterThan(0.2);
});

it('o sopro do jogador também a move, e sem vento nenhum ela fica como foi posta', () => {
  const rot = instancia(2, 0, 0, 1);
  expect(comp(vento([0, 0], [0, 0], 0, [0.2, 0, 0.2, 0])([0, 1.5, 0, 0], rot))).toBeGreaterThan(0.05);
  expect(comp(vento([0, 0], [0, 0])([0, 1.5, 0, 0], rot))).toBe(0);
});

it('a copa da cortada e a do mapa, da mesma árvore, andam igual no mesmo ponto', () => {
  const v = [4, 1.2, 0.8], k = 1.7, a = solturaDe(v), b = solturaDe([(4 - 4.55) / k, 1.2 / k, 0.8 / k], 4.55, k);
  for (let i = 0; i < 3; i++) expect(b[i] * k).toBeCloseTo(a[i], 5);
});
