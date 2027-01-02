import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import {
  COVA, PRATO, assentar, DEITADA, MALHA_COVA, covaDaCaida, deitarTronco, gramaDasRecentes, medirDeitada, nomeDaRecenteInteira, pesDaTouceira,
  cartoesDaTouceira, recenteInteira, troncoDaRecente, tufosDaTouceira, vetorNoMundo,
  centrosDosVertices,
} from '../src/sim/arvore_deitada';
import { abrigoDeCaidas } from '../src/sim/caidas';
import { RECENTE, TOPO_DO_CAPIM } from '../src/sim/caidos_malha';
import { deitarCopa } from '../src/sim/copa_deitada';
import { criarSistemaGrama } from '../src/grama_view';
import { troncosNoChao } from '../src/sim/corte';
import { copaCaidaDoTronco, faixaYDaMalha, planejarFlora, recentesDaRegiao, resumoDaFlora, vegetacaoEmVolta } from '../src/sim/flora_plano';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { estilizarLote, instanciarGrama, prepararCamposGrama } from './apoio/de_uma_vez';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { floraDoJogo, lerT3 } from './apoio/flora';

/** RT5 (R36, R37, B53) — a árvore caída inteira: touceira com grama, cova, tronco com galhos e copa da espécie. */
const ASSET = floraDoJogo();
const RESUMO = resumoDaFlora(ASSET);
const T3 = lerT3().meshes;
const TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(n) && ASSET.meshes[n.replace('Troncos_', 'Folhas_')]);
const medida = (n: string) => {
  const f = faixaYDaMalha(ASSET.meshes[n.replace('Troncos_', 'Folhas_')])!;
  return medirDeitada(ASSET.meshes[n], { y0: f[0], y1: f[1] });
};
const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 176, -96], [7, 0, 0], [1234, 160, -160]];
const PLANTA = /^(Samambaias|Sub_bosque|F2_|Frio_)/;
const memo = new Map<string, DadosJanelaPreparados>();
function janela([s, x, z]: readonly [number, number, number]): DadosJanelaPreparados {
  const k = `${s}:${x}:${z}`;
  if (!memo.has(k)) memo.set(k, prepararJanela(x, z, s, chunksDaJanela(x, z), [], RESUMO));
  return memo.get(k)!;
}
const recentes = (j: readonly [number, number, number]) => {
  const { mapa, vegetacao } = janela(j);
  const chao = (x: number, z: number): number => alturaChao(mapa.relevo!, x, z, j[0]);
  return { chao, lista: recentesDaRegiao(mapa, vegetacao, 0.5, chao, []) };
};

describe('o centro de cada vértice', () => {
  /** Um galho de três anéis que dobra, com a tampa na ponta. */
  const galho = (pes: readonly (readonly [number, number, number])[], lados: number): number[] => {
    const v: number[] = [], em = (k: number, i: number): number[] => {
      const a = (2 * Math.PI * (i % lados)) / lados;
      return [pes[k][0] + 0.1 * Math.cos(a), pes[k][1], pes[k][2] + 0.1 * Math.sin(a)];
    };
    for (let k = 0; k + 1 < pes.length; k++) for (let i = 0; i < lados; i++) v.push(...em(k, i), ...em(k + 1, i), ...em(k + 1, i + 1), ...em(k, i), ...em(k + 1, i + 1), ...em(k, i + 1));
    for (let i = 0; i < lados; i++) v.push(...pes[pes.length - 1], ...em(pes.length - 1, i + 1), ...em(pes.length - 1, i));
    return v;
  };
  const A = [[0, 2, 0], [1, 3, 0], [1.2, 5, 1]] as const, B = [[0, 2, 0], [-1, 3, 0], [-2, 3.4, 0]] as const;

  it('o galho que dobra tem o centro no meio de cada anel, não na reta entre as pontas', () => {
    const v = galho(A, 5), { centros, peca } = centrosDosVertices(v);
    expect(new Set(peca).size).toBe(1);
    for (let i = 0; i < v.length; i += 3) {
      const anel = A.find((p) => Math.abs(p[1] - v[i + 1]) < 1e-6)!;
      expect(Math.hypot(centros[i] - anel[0], centros[i + 1] - anel[1], centros[i + 2] - anel[2])).toBeLessThan(1e-5);
    }
  });

  it('dois galhos que só dividem um canto são duas peças', () => {
    const a = galho(A, 5), { peca } = centrosDosVertices([...a, ...galho(B, 4)]);
    expect(new Set(peca).size).toBe(2);
    expect(peca[0]).not.toBe(peca[a.length / 3]);
  });
});

describe('o tronco e a copa da espécie, deitados', () => {
  it.each(TRONCOS)('%s: acima do chão, no raio do contato, no comprimento de sempre', (n) => {
    const m = medida(n), t = deitarTronco(ASSET.meshes[n], m);
    expect(t.v.length).toBe(ASSET.meshes[n].v.length);
    expect(t.v.every(Number.isFinite)).toBe(true);
    let y0 = Infinity, y1 = -Infinity, x1 = 0;
    for (let i = 0; i < t.v.length; i += 3) {
      if (t.v[i] > 0.8) y0 = Math.min(y0, t.v[i + 1]);
      y1 = Math.max(y1, t.v[i + 1]);
      x1 = Math.max(x1, t.v[i]);
    }
    expect(y0).toBeGreaterThan(0);
    expect(y1).toBeLessThan(DEITADA.topo + 0.1);
    expect(x1).toBeGreaterThan(5);
    expect(x1).toBeLessThan(DEITADA.fim + 0.1);
    // O fuste em x = 1, sem as raízes: a largura do corte, perto da do contato.
    const { peca } = centrosDosVertices(ASSET.meshes[n].v);
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < t.v.length; i += 9) for (let e = 0; e < 3; e++) {
      if (peca[i / 3] !== peca[0]) continue;
      const a = i + e * 3, b = i + ((e + 1) % 3) * 3, xa = t.v[a], xb = t.v[b];
      if ((xa - 1) * (xb - 1) > 0 || xa === xb) continue;
      const z = t.v[a + 2] + ((t.v[b + 2] - t.v[a + 2]) * (1 - xa)) / (xb - xa);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    expect((z1 - z0) / 2).toBeGreaterThan(RECENTE.raio * 0.7);
    expect((z1 - z0) / 2).toBeLessThan(RECENTE.raio * 1.7);
  });

  it.each(['Carvalho_0', 'Mata_0', 'Salgueiro_0', 'Conifera_0', 'Betula_0'])('%s: a copa guarda a abertura da de pé, só a altura achata, e as folhas ficam nos galhos', (e) => {
    const m = medida(`Troncos_${e}`), em = T3[`Folhas_${e}`], d = deitarCopa(em, 1, m), t = deitarTronco(ASSET.meshes[`Troncos_${e}`], m);
    const largura = (v: ArrayLike<number>): number => {
      let r = 0;
      for (let i = 2; i < v.length; i += 3) r = Math.max(r, Math.abs(v[i]));
      return r;
    };
    if (e !== 'Salgueiro_0') expect(largura(d.v)).toBeCloseTo(largura(em.v) * m.k, 3);
    let perto = 0, n = 0, topo = 0;
    for (let i = 0; i < d.v.length; i += 45) {
      n++;
      topo = Math.max(topo, d.v[i + 1]);
      let q = Infinity;
      for (let k = 0; k < t.v.length; k += 3) q = Math.min(q, Math.hypot(d.v[i] + RECENTE.centroCopa - t.v[k], d.v[i + 1] - t.v[k + 1], d.v[i + 2] - t.v[k + 2]));
      if (q < 0.9) perto++;
    }
    expect(topo).toBeLessThan(1.7);
    // A cortina do salgueiro escorre no chão, longe do galho.
    expect(perto / n).toBeGreaterThan(e === 'Salgueiro_0' ? 0.8 : 0.9);
  });

  it('salgueiro: os cordões caem, fazem curva e pousam em volta da copa, com a folha do tamanho dela e a luz de cima', () => {
    const m = medida('Troncos_Salgueiro_0'), em = T3.Folhas_Salgueiro_0, d = deitarCopa(em, 1, m);
    const P = (v: ArrayLike<number>, i: number): number[] => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
    const longe = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const porCordao = new Map<number, number[]>();
    let miolo = 0, fora = 0, altos = 0, n = 0;
    for (let i = 0; i < em.c.length; i++) {
      const r = Math.hypot(d.v[i * 3], d.v[i * 3 + 2]);
      if (!(em.p![i * 3 + 1] > 0)) { miolo = Math.max(miolo, r); continue; }
      fora = Math.max(fora, r);
      n++;
      // Nenhuma folha com a normal para baixo (saíam quase pretas).
      expect(d.n[i * 3 + 1]).toBeGreaterThan(0);
      if (em.p![i * 3] > 0.8 * em.p![i * 3 + 1] && d.v[i * 3 + 1] > TOPO_DO_CAPIM + 0.25) altos++;
      const f = em.p![i * 3 + 2];
      if (!porCordao.has(f)) porCordao.set(f, []);
      // As folhas do raminho: a fita inteira tem dois pontos só.
      const t = i - (i % 3), fita = [0, 1, 2].some((k) => Math.abs(em.p![(t + k) * 3] - em.p![i * 3]) > 0.5 * em.p![i * 3 + 1]);
      if (fita) expect(longe(P(d.v, t), P(d.v, t + 2)) + longe(P(d.v, t), P(d.v, t + 1))).toBeLessThan(1);
      if (i % 3 === 0 && !fita) porCordao.get(f)!.push(i);
    }
    expect(fora).toBeLessThan(miolo + 1.3);
    expect(altos / n).toBeLessThan(0.03);
    let curvos = 0, folhas = 0, iguais = 0;
    for (const is of porCordao.values()) {
      is.sort((a, b) => em.p![a * 3] - em.p![b * 3]);
      const a = P(d.v, is[0]), b = P(d.v, is[is.length - 1]);
      let desvio = 0;
      for (const i of is) {
        const q = P(d.v, i), u = [0, 1, 2].map((k) => b[k] - a[k]), l = Math.hypot(...u) || 1, w = [0, 1, 2].map((k) => q[k] - a[k]);
        const t = (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / l;
        desvio = Math.max(desvio, Math.sqrt(Math.max(0, w[0] ** 2 + w[1] ** 2 + w[2] ** 2 - t * t)));
        folhas++;
        const real = longe(P(d.v, i), P(d.v, i + 2)), pe = longe(P(em.v, i), P(em.v, i + 2)) * m.k;
        if (real > 0.6 * pe && real < 1.4 * pe) iguais++;
      }
      if (desvio > 0.08) curvos++;
    }
    expect(porCordao.size).toBeGreaterThan(200);
    expect(curvos / porCordao.size).toBeGreaterThan(0.75);
    expect(iguais / folhas).toBeGreaterThan(0.9);
  });

  it('a malha inteira soma a touceira; o nome volta ao tronco', () => {
    const n = 'Troncos_Mata_0', nome = nomeDaRecenteInteira('Folhas_Mata_0');
    expect(troncoDaRecente(nome)).toBe(n);
    expect(troncoDaRecente('Troncos_caidos_1')).toBeNull();
    const g = recenteInteira(ASSET.meshes[n], medida(n));
    expect(g.v.length).toBe(g.c.length * 3);
    expect(g.n.length).toBe(g.v.length);
    expect(g.tri).toBeGreaterThan(ASSET.meshes[n].c.length / 3);
  });
});

describe('na encosta', () => {
  it('o assento põe o meio da copa na altura do chão dali', () => {
    const chao = (x: number, z: number): number => 0.25 * x - 0.1 * z;
    for (const giro of [0, 0.8, 2.5, 4]) {
      const a = assentar(3, 2, giro, 1, chao)!, p = vetorNoMundo([RECENTE.centroCopa, 0, 0], giro, 1, a);
      expect(chao(3, 2) + p[1], `${giro}`).toBeCloseTo(chao(3 + p[0], 2 + p[2]), 5);
    }
  });

  it.each(JANELAS)('semente %i, janela %i,%i: a copa anda presa ao tronco', (...j) => {
    let vistas = 0;
    for (const f of janela(j).floras!) {
      const de = (re: RegExp): number[][] => f.flora.grupos.filter((g) => re.test(g.malha))
        .flatMap((g) => Array.from({ length: g.quantidade }, (_, k) => [...f.flora.matrizes.subarray((g.inicio + k) * 16, (g.inicio + k + 1) * 16)]));
      const copas = de(/^Copas_caidas/);
      for (const t of de(/recente/)) {
        const no = [0, 1, 2].map((q) => t[12 + q] + t[q] * RECENTE.centroCopa);
        const c = copas.find((m) => Math.hypot(m[12] - no[0], m[13] - no[1], m[14] - no[2]) < 0.01);
        expect(c).toBeDefined();
        for (let q = 0; q < 12; q++) expect(c![q]).toBeCloseTo(t[q], 4);
        vistas++;
      }
    }
    expect(vistas).toBeGreaterThan(0);
  });
});

describe('o abrigo é do tamanho da copa que se vê', () => {
  it.each(TRONCOS)('%s: a elipse cobre as folhas sem passar delas, e o resumo do Worker traz a mesma', (n) => {
    const [centro, a, b] = copaCaidaDoTronco(ASSET, n)!, m = medida(n), em = T3[n.replace('Troncos_', 'Folhas_')];
    expect(RESUMO.meshes[n].caida).toEqual([centro, a, b]);
    if (!em) return;
    const d = deitarCopa(em, 1, m);
    let dentro = 0, z = 0;
    for (let i = 0; i < d.v.length; i += 3) {
      if (Math.hypot((d.v[i] + RECENTE.centroCopa - centro) / a, d.v[i + 2] / b) < 1.15) dentro++;
      z = Math.max(z, Math.abs(d.v[i + 2]));
    }
    // A cortina do salgueiro escorre no chão além dos galhos: ali não é debaixo da copa.
    expect(dentro / (d.v.length / 3)).toBeGreaterThan(n.includes('Salgueiro') ? 0.6 : 0.85);
    if (!n.includes('Salgueiro')) expect(b).toBeLessThan(z * 1.25);
  });

  it('nas janelas, a caída recente abriga na ponta da copa larga', () => {
    for (const j of JANELAS) {
      const caidasRecentes = janela(j).floras!.flatMap((f) => f.caidas).filter((c) => c.tipo === 'recente');
      // A elipse é a da espécie do tronco desenhado ali, na escala dele.
      for (const { flora, caidas } of janela(j).floras!) for (const g of flora.grupos) {
        const tronco = troncoDaRecente(g.malha);
        for (let k = 0; tronco && k < g.quantidade; k++) {
          const m = flora.matrizes.subarray((g.inicio + k) * 16), c = caidas.find((q) => Math.hypot(q.x0 - m[12], q.z0 - m[14]) < 1e-3)!;
          const s = Math.hypot(m[0], m[1], m[2]), [centro, a, b] = copaCaidaDoTronco(ASSET, tronco)!;
          expect([c.copa!.a, c.copa!.b, Math.hypot(c.copa!.x - c.x0, c.copa!.z - c.z0)].map((q) => q.toFixed(4)))
            .toEqual([a * s, b * s, centro * s].map((q) => q.toFixed(4)));
        }
      }
      for (const c of caidasRecentes) {
        const lado = c.copa!.b * 0.6, p = [c.copa!.x - c.copa!.dz * lado, c.copa!.z + c.copa!.dx * lado] as const;
        expect(abrigoDeCaidas([c], ...p, 0.4)).toBeGreaterThan(0.9);
      }
      expect(caidasRecentes.length).toBeGreaterThan(0);
    }
  });
});

describe('a touceira com grama do jogo e a cova', () => {
  it.each(JANELAS)('semente %i, janela %i,%i: a grama só muda na cova e na touceira', (...j) => {
    const d = janela(j), nova = d.gramaChunks, { lista } = recentes(j);
    // A grama do mesmo chão sem saber das caídas.
    const antes = gramaDosChunks(chunksDaJanela(j[1], j[2]), j[0], undefined, d.mapa.relevo);
    const { tira, tufos, cartoes } = gramaDasRecentes(lista);
    expect(lista.length).toBeGreaterThan(0);
    expect(tufos.length).toBe(lista.length * tufosDaTouceira().length);
    expect(cartoes.length).toBe(lista.length * cartoesDaTouceira().length);
    const pontos = (g: typeof nova, qual: 'Tufos' | 'Cartoes'): Set<string> => new Set(g.flatMap(({ lote }) => {
      const m = qual === 'Tufos' ? lote.matrizesTufos : lote.matrizesCartoes, out: string[] = [];
      for (let i = 0; i < m.length; i += 16) out.push(`${m[i + 12].toFixed(3)},${m[i + 14].toFixed(3)}`);
      return out;
    }));
    for (const qual of ['Tufos', 'Cartoes'] as const) {
      const a = pontos(antes, qual), n = pontos(nova, qual);
      for (const p of a) if (!n.has(p)) {
        const [x, z] = p.split(',').map(Number);
        expect(tira(x, z, 0.06), p).toBe(true);
      }
      for (const p of n) if (!a.has(p)) {
        const [x, z] = p.split(',').map(Number);
        expect((qual === 'Tufos' ? tufos : cartoes).some((t) => Math.hypot(t.x - x, t.z - z) < 0.002), p).toBe(true);
      }
    }
  });

  it.each(JANELAS)('semente %i, janela %i,%i: os tufos da touceira estão lá, na altura deles, e a cova fica sem grama', (...j) => {
    const d = janela(j), { tira, tufos } = gramaDasRecentes(recentes(j).lista);
    const cs = new Set(d.gramaChunks.map((g) => `${g.cx},${g.cz}`));
    const dentro = tufos.filter((t) => cs.has(`${Math.floor(t.x / TAMANHO_CHUNK)},${Math.floor(t.z / TAMANHO_CHUNK)}`));
    const nova = d.gramaChunks.flatMap(({ lote: { matrizesTufos: m, tufos: n } }) =>
      Array.from({ length: n }, (_, i) => [m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]));
    expect(dentro.length).toBeGreaterThan(0);
    const daTouceira = new Set<number[]>();
    for (const t of dentro) {
      const p = nova.find((q) => Math.hypot(q[0] - t.x, q[1] - t.y, q[2] - t.z) < 0.002);
      expect(p, `${t.x},${t.y},${t.z}`).toBeDefined();
      daTouceira.add(p!);
    }
    expect(nova.filter((p) => !daTouceira.has(p) && tira(p[0], p[2], -0.01))).toEqual([]);
    // No prato: acima do chão da árvore, nunca no ar.
    for (const r of recentes(j).lista) for (const t of gramaDasRecentes([r]).tufos) {
      expect((t.y - r.y) / r.escala).toBeGreaterThan(-0.2);
      expect((t.y - r.y) / r.escala).toBeLessThan(1.7);
    }
  });

  it.each(JANELAS)('semente %i, janela %i,%i: o tronco do plano acha, na grama do chunk, os pés do torrão dele, e só eles somem quando ele sai', (...j) => {
    const d = janela(j), troncos = troncosNoChao(planejarFlora(d.mapa, d.vegetacao, RESUMO, { alturaChao: recentes(j).chao, crateras: [] }).itens).filter((t) => t.copa);
    const grama = criarSistemaGrama({}, superficieJson);
    const lotes = d.gramaChunks.map(({ cx, cz, lote }) => ({ lote: { ...lote, matrizesTufos: lote.matrizesTufos.slice(), matrizesCartoes: lote.matrizesCartoes.slice() }, em: [cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK] as [number, number] }));
    const sumidos = (): number => lotes.reduce((n, { lote }) => n + [lote.matrizesTufos, lote.matrizesCartoes].reduce((s, m) => { let k = 0; for (let i = 0; i < m.length; i += 16) k += +(m[i + 5] === 0 && m[i] === 0); return s + k; }, 0), 0);
    // Metade dos chunks já está na tela quando ele sai; a outra chega depois.
    const meio = lotes.length >> 1;
    const malhas: THREE.InstancedMesh[] = [];
    for (const l of lotes.slice(0, meio)) grama.malhas(l.lote, l.em).grupo.traverse((o) => { if (o instanceof THREE.InstancedMesh) malhas.push(o); });
    const naTela = malhas.map(({ instanceMatrix: m }) => ({ m, gpu: Float32Array.from(m.array) }));
    expect(sumidos()).toBe(0);
    const pes = troncos.flatMap(pesDaTouceira), cs = new Set(lotes.map((l) => l.em.join()));
    grama.arrancar(pes);
    // No mesmo quadro um casco pisa ali: o que sobe para a GPU leva os dois.
    grama.pisar(pes.map(({ x, z }, id) => ({ id, x: x + 0.1, z, rumo: 0, longo: 0.11, largo: 0.1, forca: 1 })));
    for (const { m, gpu } of naTela) {
      for (const { start, count } of m.updateRanges) gpu.set(m.array.subarray(start, start + count), start);
      expect(gpu).toEqual(Float32Array.from(m.array));
    }
    for (const l of lotes.slice(meio)) grama.malhas(l.lote, l.em);
    const daqui = pes.filter((p) => cs.has([p.x, p.z].map((v) => Math.floor(v / TAMANHO_CHUNK) * TAMANHO_CHUNK).join())).length;
    expect(daqui).toBeGreaterThan(0);
    // (o pé rente à borda do chunk arredonda para um lado ou para o outro)
    expect(Math.abs(sumidos() - daqui)).toBeLessThan(3);
  });

  it('a face da touceira que era o chão fica coberta pelo carpete do gramado', () => {
    const cartoes = cartoesDaTouceira();
    for (let a = 0; a < 24; a++) for (const t of [0.15, 0.4, 0.65, 0.9]) {
      const y = PRATO.y + Math.sin((a / 24) * 2 * Math.PI) * PRATO.raio * PRATO.achata * t, z = Math.cos((a / 24) * 2 * Math.PI) * PRATO.raio * t;
      if (y < 0.15) continue;
      const perto = cartoes.filter((c) => Math.hypot(c.p[1] - y, c.p[2] - z) < 0.3);
      expect(perto.length, `${y.toFixed(2)},${z.toFixed(2)}`).toBeGreaterThanOrEqual(2);
    }
    // Crescem para fora da face, nunca para dentro da terra.
    for (const c of cartoes) expect(c.n[0]).toBeGreaterThan(0.2);
  });

  it('na mancha de grama alta, o carpete e os tufos da touceira crescem junto', () => {
    const solto = { x: 2.5, y: 0.4, z: 2.5, giro: 0.3, tombo: 0, tam: 0.6 };
    const recentes = { tira: () => false, tufos: [solto], cartoes: [{ ...solto, alto: 1 }] };
    const campos = prepararCamposGrama([',,,,', ',,,,', ',,,,', ',,,,'], { origem: [0, 0] });
    const alturas = (k: number): number[] => {
      const l = instanciarGrama(campos, superficieJson, { recentes, crescerNaAgua: () => k });
      return [l.matrizesCartoes, l.matrizesTufos].map((m) => {
        for (let o = 0; o < m.length; o += 16) if (m[o + 12] === 2.5 && m[o + 14] === 2.5) return m[o + 5];
        return NaN;
      });
    };
    const [c1, t1] = alturas(1), [c2, t2] = alturas(2);
    expect(c2 / c1).toBeCloseTo(2, 5);
    expect(t2 / t1).toBeCloseTo(2, 5);
  });

  it('o recorte da vegetação de um chunk traz a árvore e o POI do vizinho encostado, não o de longe', () => {
    const arv = (x: number, z: number) => ({ x, z }) as never, poi = (x: number, raio: number) => ({ x, z: 8, raio }) as never;
    const v = vegetacaoEmVolta(0, 0, 16, { arvores: [arv(8, 8), arv(-5, 8), arv(21, 21), arv(-7, 8), arv(8, 23)], pois: [poi(-10, 5), poi(-10, 3)] } as never);
    expect(v.arvores).toEqual([{ x: 8, z: 8 }, { x: -5, z: 8 }, { x: 21, z: 21 }]);
    expect(v.pois.length).toBe(1);
  });

  it('a touceira fica com a grama toda também na clareira de terra', () => {
    const d = janela(JANELAS[0]), { tufos, cartoes } = gramaDasRecentes(recentes(JANELAS[0]).lista), grama = [...tufos, ...cartoes];
    // Tudo clareira: some a grama do chão, fica a da touceira.
    const p = { manchaEscala: 0.1, terraEscala: 0.1, terraLimiar: -1 };
    let ficaram = 0, esperados = 0;
    for (const { cx, cz, lote } of d.gramaChunks) {
      // Sem a borda do gramado, que avança pela terra de propósito.
      const e = estilizarLote({ ...structuredClone(lote), peNaLama: undefined }, p);
      const n = grama.filter((t) => Math.floor(t.x / TAMANHO_CHUNK) === cx && Math.floor(t.z / TAMANHO_CHUNK) === cz).length;
      expect(!!lote.touceiras).toBe(n > 0);
      ficaram += e.tufos + e.cartoes;
      esperados += n;
    }
    expect(esperados).toBeGreaterThan(0);
    expect(ficaram).toBe(esperados);
  });

  it('o chunk semeado sozinho na thread principal tem os mesmos tufos do Worker', () => {
    const j = JANELAS[0], d = janela(j), r = recentes(j).lista[0];
    const cx = Math.floor(r.x / TAMANHO_CHUNK), cz = Math.floor(r.z / TAMANHO_CHUNK);
    const doWorker = d.gramaChunks.find((g) => g.cx === cx && g.cz === cz)!.lote;
    const flora = { vegetacao: vegetacaoEmVolta(cx, cz, TAMANHO_CHUNK, d.vegetacao), densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO };
    const so = gramaDosChunks([[cx, cz]], j[0], undefined, d.mapa.relevo, undefined, flora)[0].lote;
    const chaves = (l: typeof so): string[] => Array.from({ length: l.tufos }, (_, i) =>
      [12, 13, 14].map((k) => l.matrizesTufos[i * 16 + k].toFixed(2)).join()).sort();
    expect(so.tufos).toBe(doWorker.tufos);
    expect(chaves(so)).toEqual(chaves(doWorker));
  });

  it('nenhuma folha seca fica no ar sobre a cova, e em volta dela há', () => {
    let emVolta = 0;
    for (const j of JANELAS) {
      const { tira } = gramaDasRecentes(recentes(j).lista);
      const folhas = (folga: number): number => janela(j).gramaChunks.reduce((n, { lote: { folhas: l } }) => {
        for (let i = 0; l && i < l.matrizes.length; i += 16) if (tira(l.matrizes[i + 12], l.matrizes[i + 14], folga)) n++;
        return n;
      }, 0);
      emVolta += folhas(1.5);
      expect(folhas(0.3)).toBe(0);
    }
    expect(emVolta).toBeGreaterThan(0);
  });

  it.each([...JANELAS, [1, 176, -96] as const])('semente %i, janela %i,%i: nenhuma planta de pé na cova, nem o abrigo dela', (...j) => {
    const { tira } = gramaDasRecentes(recentes(j).lista);
    let plantas = 0;
    for (const f of janela(j).floras!) {
      expect(f.abrigos!.filter((p) => tira(p.x, p.z, 0))).toEqual([]);
      for (const g of f.flora.grupos) {
        if (!PLANTA.test(g.malha)) continue;
        plantas += g.quantidade;
        for (let i = g.inicio; i < g.inicio + g.quantidade; i++) expect(tira(f.flora.matrizes[i * 16 + 12], f.flora.matrizes[i * 16 + 14], -0.01)).toBe(false);
      }
    }
    expect(plantas).toBeGreaterThan(0);
  });

  it.each(JANELAS)('semente %i, janela %i,%i: a cova desenhada é a que abre a grama, rente ao chão e no seco', (...j) => {
    const { chao, lista } = recentes(j);
    const covas = janela(j).floras!.flatMap((f) => f.flora.grupos.filter((g) => g.malha === MALHA_COVA)
      .flatMap((g) => Array.from({ length: g.quantidade }, (_, k) => [...f.flora.matrizes.subarray((g.inicio + k) * 16 + 12, (g.inicio + k) * 16 + 15)])));
    const esperadas = lista.filter((r) => r.cova);
    // A da semente 1234 caiu num chão torto: sem cova, e com a grama inteira.
    expect(covas.length).toBe(j[0] === 1234 ? 0 : lista.length);
    for (const [x, , z] of covas) expect(esperadas.some((r) => Math.hypot(r.cova!.x - x, r.cova!.z - z) < 0.01)).toBe(true);
    for (const r of esperadas) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, p = vetorNoMundo([Math.cos(a) * COVA.a, 0, Math.sin(a) * COVA.b], r.giro, r.escala, r.cova!.assenta);
        expect(aguaComBordaEm(r.cova!.x + p[0], r.cova!.z + p[2], j[0]).borda).toBeLessThan(0);
        expect(Math.abs(chao(r.cova!.x + p[0], r.cova!.z + p[2]) - r.cova!.y - p[1])).toBeLessThan(0.12);
      }
    }
  });

  it('não abre com a borda na água nem num degrau; na encosta lisa deita com ela', () => {
    const seco = (): number => -9;
    expect(covaDaCaida(0, 0, 0, 1, () => 1, seco)).toMatchObject({ y: 1, assenta: null });
    expect(covaDaCaida(0, 0, 0, 1, () => 1, (x) => -x - 1.4)).toBeNull();
    expect(covaDaCaida(0, 0, 0, 1, (x) => (x < -0.9 ? 0 : 1), seco)).toBeNull();
    const c = covaDaCaida(0, 0, 0.7, 1, (x, z) => 0.3 * x - 0.1 * z, seco)!;
    expect(c.assenta![0]).toBeCloseTo(Math.atan(Math.hypot(0.3, 0.1)), 5);
  });
});

describe('a copa caída perde as folhas no ritmo da de pé', () => {
  it.each(['Folhas_Carvalho_0', 'Folhas_Mata_0', 'Folhas_Tilia_0'])('%s: em qualquer dia do outono e qualquer árvore, a mesma fração fica', (nome) => {
    // A regra do shader (`folhagem_view.QUEDA_T3_CODIGO`).
    const ficam = (b: ArrayLike<number>, h: number, queda: number): number => {
      let n = 0;
      for (let i = 3; i < b.length; i += 12) if (0.75 * b[i] + 0.25 * h >= queda) n++;
      return n / (b.length / 12);
    };
    const em = T3[nome], d = deitarCopa(em);
    for (const h of [0, 0.3, 0.6, 1]) for (const queda of [0.1, 0.3, 0.47, 0.6]) {
      expect(Math.abs(ficam(d.b!, h, queda) - ficam(em.b!, h, queda)), `${h} ${queda}`).toBeLessThan(0.2);
      if (ficam(em.b!, h, queda) > 0.35) expect(ficam(d.b!, h, queda)).toBeGreaterThan(0.2);
    }
  });
});
