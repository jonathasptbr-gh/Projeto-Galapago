import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { compilar } from './apoio/shader';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { serraEm } from '../src/sim/mapa/serra';
import { alturaJogoEm, campoDoJogo, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { buffersDoLote, gramaDoChunk, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { CARTAO_PEDRA, VARIANTES_CARTAO_PEDRA, pedraSoltaEm, pedrasDoChunk, type CobrePedra, type LotePedras } from '../src/sim/mapa/chao_pedras';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { lugaresDaMontanha } from './apoio/lugares_montanha';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { strideNiveis } from '../src/sim/niveis';
import { LADO_LAJE, lajeDoChao } from '../src/sim/pedra_laje';
import { CELULA_CARTAO, TOM_MINIMO, atlasDasPedras, malhaDoChao } from '../src/sim/pedra_cartao';

const SEMENTES = [42, 7, 203];
/** Alguns chunks em volta do cume de cada semente. */
const chunksDe = (s: number): Array<[number, number]> => {
  const m = primeiraMontanha(s);
  return [[60, 0], [0, 90], [-120, 30], [40, -150]].map(([a, b]) => [Math.floor((m.x + a) / TAMANHO_CHUNK), Math.floor((m.z + b) / TAMANHO_CHUNK)]);
};
/** Um chunk fora da montanha, para o chão de laboratório: nele só valem a cobertura e o campo dados. */
const longe = (s: number): [number, number] => { const m = primeiraMontanha(s); return [Math.floor((m.x + 900) / TAMANHO_CHUNK), Math.floor(m.z / TAMANHO_CHUNK)]; };
/** As pedras do chunk como se não houvesse lajes grandes por cima (`lajes_montanha.test.ts` prova o encontro dos dois). */
const semLajes = (cx: number, cz: number, s: number): LotePedras | undefined =>
  pedrasDoChunk(cx, cz, s, campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s)) ?? undefined;
/** Chão todo de pedra, sem margem. */
const TUDO = (): CobrePedra => ({ solo: 1, seixo: 0, feitas: 0 });
const posicoes = (m: Float32Array): Array<[number, number, number]> =>
  Array.from({ length: m.length / 16 }, (_, i) => [m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]);

describe('MA3b: chão de pedras', () => {
  const lotes = new Map<number, Array<{ cx: number; cz: number; p: LotePedras | undefined }>>();
  /** Os mesmos chunks, como se o chão deles fosse todo de pedra: o que a encosta decide, sem os blocos e a grama no meio. */
  const cheios = new Map<number, Array<{ cx: number; cz: number; p: LotePedras }>>();
  // Um preparo por semente: o limite de tempo é de cada um.
  for (const s of SEMENTES) beforeAll(() => {
    MONTANHA.ligada = true;
    lotes.set(s, chunksDe(s).map(([cx, cz]) => ({ cx, cz, p: semLajes(cx, cz, s) })));
    cheios.set(s, chunksDe(s).map(([cx, cz]) => ({ cx, cz, p: pedrasDoChunk(cx, cz, s, campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s), [], TUDO)! })));
  });
  afterAll(() => { MONTANHA.ligada = false; });
  /** O chunk com mais pedras destacadas. */
  const maisPedras = (): LotePedras => SEMENTES.flatMap((s) => lotes.get(s)!.flatMap(({ p }) => p ?? [])).sort((a, b) => b.tonsPedras.length - a.tonsPedras.length)[0];

  it('o cascalho miúdo cobre, e a pedra destacada é uma ou outra por tela, pequena', () => {
    for (const s of SEMENTES) {
      // Num chão todo de pedra, cerca de 250 u² de tela.
      let cartoes = 0, telas = 0;
      const raios: number[] = [];
      const [lx, lz] = longe(s);
      for (const cx of [lx, lx + 1, lx + 2, lx + 3]) {
        const p = pedrasDoChunk(cx, lz, s, campoDoJogo(cx * TAMANHO_CHUNK - 8, lz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s), [], TUDO)!;
        telas += TAMANHO_CHUNK ** 2 / 250;
        cartoes += p.tonsCartoes.length / 3;
        for (let i = 0; i < p.matrizesPedras.length; i += 16) raios.push(Math.max(...[0, 4, 8].map((k) => Math.hypot(...p.matrizesPedras.subarray(i + k, i + k + 3)))));
      }
      expect(raios.length / telas, `semente ${s}`).toBeGreaterThan(1);
      expect(raios.length / telas, `semente ${s}`).toBeLessThan(12);
      expect(Math.max(...raios)).toBeLessThan(0.26);
      expect(cartoes / raios.length, `semente ${s}`).toBeGreaterThan(200);
    }
  });

  it('há pedra solta entre os blocos em toda semente, e a mesma célula dá as mesmas pedras em qualquer pedido', () => {
    for (const s of SEMENTES) {
      const total = lotes.get(s)!.reduce((t, l) => t + (l.p ? l.p.tonsCartoes.length / 3 : 0), 0);
      expect(total, `semente ${s}`).toBeGreaterThan(400);
      const [{ cx, cz }] = lotes.get(s)!, p = gramaDoChunk(cx, cz, s).pedras;
      const juntos = gramaDosChunks([[cx, cz], [cx + 1, cz]], s).find((g) => g.cx === cx)!.lote.pedras;
      // Na divisa o chão é lido da grade ou da regra, conforme o pedido: igual até o último bit do Float32.
      for (const k of ['matrizesCartoes', 'tonsCartoes', 'cortesCartoes', 'matrizesPedras', 'tonsPedras', 'alturas'] as const) {
        expect(juntos![k].length, k).toBe(p![k].length);
        expect(Math.max(...Array.from(p![k], (v, i) => Math.abs(v - juntos![k][i]))), k).toBeLessThan(1e-4);
      }
    }
  });

  it('nasce onde falta grama, a até uma célula dali, fora da água e rente ao chão', () => {
    for (const s of SEMENTES) {
      const n = { pedra: 0, grama: 0 };
      for (const { p } of lotes.get(s)!) if (p) posicoes(p.matrizesCartoes).forEach(([x, y, z], i) => {
        expect(Math.abs(y - alturaJogoEm(x, z, s))).toBeLessThan(0.02);
        if (Math.floor(p.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA) === CARTAO_PEDRA.seixo) return;
        // A cobertura se lê nos cantos da célula de 1 u.
        const falta = [[x, z], ...[0, 1].flatMap((a) => [0, 1].map((b) => [Math.floor(x) + a, Math.floor(z) + b]))].some(([a, b]) => coberturaDaMontanha(a, b, s, (u, v) => alturaJogoEm(u, v, s)).grama <= 0.75);
        n[falta ? 'pedra' : 'grama']++;
        const agua = aguaFixaEm(x, z, s);
        expect(!agua || agua.nivel < y + 0.35, `${s}: água em ${x},${z}`).toBe(true);
      });
      expect(n.pedra, `semente ${s}`).toBeGreaterThan(300);
      expect(n.grama / n.pedra, `semente ${s}`).toBeLessThan(0.02);
    }
  });

  it('todo número do lote é finito, também na divisa do chunk', () => {
    for (const s of SEMENTES) for (const { p } of lotes.get(s)!) if (p) for (const v of [p.matrizesCartoes, p.tonsCartoes, p.matrizesPedras, p.tonsPedras]) expect(v.every(Number.isFinite), `semente ${s}`).toBe(true);
  });

  it('por zona: miúdo no patamar, lasca na encosta, e ao pé do paredão mais pedras de malha, e maiores', () => {
    // Num chão de laboratório: plano, em ladeira de 37° e com uma parede de 8 u no meio do chunk.
    const [cx0, cz] = longe(42), z0 = cz * TAMANHO_CHUNK;
    const com = (altura: (i: number, lado: number) => number, cx = cx0): LotePedras => {
      const x0 = cx * TAMANHO_CHUNK, campo = campoDoJogo(x0 - 8, z0 - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, 42), lado = strideNiveis(campo);
      for (let i = 0; i < campo.base.length; i++) campo.base[i] = 60 + altura(i % lado, lado);
      return pedrasDoChunk(cx, cz, 42, campo, [], TUDO)!;
    };
    const tipos = (p: LotePedras): number[] => {
      const n = Array<number>(Object.keys(CARTAO_PEDRA).length).fill(0);
      for (let i = 0; i < p.tonsCartoes.length; i += 3) n[Math.floor(p.tonsCartoes[i] / VARIANTES_CARTAO_PEDRA)]++;
      return n;
    };

    const plano = tipos(com(() => 0)), encosta = tipos(com((i, lado) => (i * 0.75 * (TAMANHO_CHUNK + 16)) / (lado - 1)));
    const soma = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    expect(soma(plano)).toBeGreaterThan(300);
    expect(plano[CARTAO_PEDRA.miudo] / soma(plano)).toBeGreaterThan(0.5);
    // Na encosta a lasca é o tipo mais comum, e no patamar quase não há.
    expect(encosta[CARTAO_PEDRA.lasca]).toBe(Math.max(...encosta));
    expect(encosta[CARTAO_PEDRA.lasca] / soma(encosta)).toBeGreaterThan(5 * (plano[CARTAO_PEDRA.lasca] / soma(plano)));
    const perto: number[] = [], afastadas: number[] = [];
    // Um chunk tem meia dúzia de pedras de malha: a conta é de vários.
    for (let cx = cx0; cx < cx0 + 100; cx++) {
      const p = com((i, lado) => (i > lado / 2 ? 8 : 0), cx);
      posicoes(p.matrizesPedras).forEach(([x], i) => {
        const m = p.matrizesPedras.subarray(i * 16, i * 16 + 12), d = cx * TAMANHO_CHUNK + 8 - x;
        if (d > 0) (d < 3 ? perto : d > 4 ? afastadas : []).push(Math.max(...[0, 4, 8].map((k) => Math.hypot(m[k], m[k + 1], m[k + 2]))));
      });
    }
    expect(perto.length / 3).toBeGreaterThan(1.5 * (afastadas.length / 4));
    expect(soma(perto) / perto.length).toBeGreaterThan(soma(afastadas) / afastadas.length);
  });

  it('nenhuma pedra de malha atravessa outra, e nenhum cartão brota do meio de uma', () => {
    const p = maisPedras(), ps = posicoes(p.matrizesPedras);
    // O raio de cada pedra, por baixo: a lasca é 1,3 vez mais larga que ele.
    const raio = (i: number): number => Math.max(...[0, 4, 8].map((k) => Math.hypot(...p.matrizesPedras.subarray(i * 16 + k, i * 16 + k + 3)))) / 1.3;
    ps.forEach(([x, , z], i) => {
      const r = raio(i);
      for (let j = 0; j < i; j++) expect(Math.hypot(ps[j][0] - x, ps[j][2] - z)).toBeGreaterThan(0.7 * (r + raio(j)));
      for (const [a, , b] of posicoes(p.matrizesCartoes)) expect(Math.hypot(a - x, b - z) > 0.7 * r).toBe(true);
    });
  });

  it('a parede íngreme fica com pouca pedra solta; o chão manso, coberto', () => {
    const celulas = { manso: 0, parede: 0 }, pedras = { manso: 0, parede: 0 };
    for (const s of SEMENTES) for (const { cx, cz, p } of cheios.get(s)!) {
      const zona = (x: number, z: number): 'manso' | 'parede' | null => {
        const g = inclinacaoJogoEm(x, z, s);
        return g > 60 ? 'parede' : g < 30 ? 'manso' : null;
      };
      for (let z = 0; z < TAMANHO_CHUNK; z += 0.5) for (let x = 0; x < TAMANHO_CHUNK; x += 0.5) {
        const q = zona(cx * TAMANHO_CHUNK + x + 0.25, cz * TAMANHO_CHUNK + z + 0.25);
        if (q) celulas[q] += 0.25;
      }
      for (const [x, , z] of posicoes(p.matrizesCartoes)) { const q = zona(x, z); if (q) pedras[q]++; }
    }
    expect(celulas.parede).toBeGreaterThan(20);
    expect(pedras.manso / celulas.manso).toBeGreaterThan(5);
    expect(pedras.parede / celulas.parede).toBeLessThan(0.25 * (pedras.manso / celulas.manso));
  });

  it('varia o desenho e a posição das pedras maiores, sem virar nenhuma do avesso', () => {
    const p = maisPedras();
    expect(p.tonsPedras.length / 3).toBeGreaterThan(5);
    const desenhos = new Set(Array.from({ length: p.tonsCartoes.length / 3 }, (_, i) => p.tonsCartoes[i * 3]));
    expect(desenhos.size).toBeGreaterThan(2 * VARIANTES_CARTAO_PEDRA);
    expect(Math.max(...desenhos)).toBeLessThan(Object.keys(CARTAO_PEDRA).length * VARIANTES_CARTAO_PEDRA);
    for (let i = 0; i < p.matrizesPedras.length; i += 16) {
      const [a, b, c, , d, e, f, , g, h, k] = p.matrizesPedras.subarray(i, i + 16);
      expect(a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)).toBeGreaterThan(0);
    }
  });

  it('atravessa o Worker sem cópia, e some no fundo da cratera', () => {
    const { cx, cz } = lotes.get(42)![0], lote = gramaDoChunk(cx, cz, 42);
    expect(buffersDoLote(lote)).toContain(lote.pedras!.matrizesCartoes.buffer);
    const x = cx * TAMANHO_CHUNK, z = cz * TAMANHO_CHUNK, campo = campoDoJogo(x, z, TAMANHO_CHUNK, TAMANHO_CHUNK, 42);
    expect(pedrasDoChunk(cx, cz, 42, campo, [], () => ({ solo: 0, seixo: 0, feitas: 0 }))).toBeNull();
    const cratera = { x: x + 8, z: z + 8, raio: 4, altura: -2 };
    const noFundo = (p: LotePedras): number => posicoes(p.matrizesCartoes).filter(([a, , b]) => Math.hypot(a - cratera.x, b - cratera.z) < 1).length;
    expect(noFundo(pedrasDoChunk(cx, cz, 42, campo, [], TUDO)!)).toBeGreaterThan(5);
    expect(noFundo(pedrasDoChunk(cx, cz, 42, campo, [cratera], TUDO)!)).toBe(0);
  });

  /** Por tipo de margem, nas três sementes: pontos (u²) e seixos. */
  const margens = { suave: [0, 0], pedra: [0, 0], comum: [0, 0] };
  it.each(SEMENTES)('semente %i: a margem é uma zona de seixo: pavimento na suave, ralo na de pedra, nenhum na comum; molhado e raso junto da água, fora da parede e da queda', (s) => {
    const caso = { suave: [0, 0], pedra: [0, 0], comum: [0, 0] }, dist = [0, 0, 0, 0], chao = (a: number, b: number): number => alturaJogoEm(a, b, s);
    const vistos = new Set<string>();
    let parede = 0;
    // O caso de cada ponto da faixa seca de 1,5 u, onde a zona ainda é cheia.
    const casoEm = (x: number, z: number): keyof typeof caso | null => {
      // Em volta da cachoeira a margem é rocha lavada (`ma4b_cachoeiras`).
      const { margem: m, queda } = coberturaDaMontanha(x, z, s, chao);
      return !m || queda > 0.05 || m.zona < 0.8 || m.dist < 0.2 ? null : m.suave > 0.8 ? 'suave' : m.pedra > 0.8 ? 'pedra' : m.comum > 0.8 ? 'comum' : null;
    };
    for (const lugar of lugaresDaMontanha(s).filter((l) => ['nascente', 'cachoeira', 'lago'].includes(l.nome))) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const cx = Math.floor(lugar.x / TAMANHO_CHUNK) + a, cz = Math.floor(lugar.z / TAMANHO_CHUNK) + b;
      if (vistos.has(`${cx},${cz}`)) continue;
      vistos.add(`${cx},${cz}`);
      const p = pedrasDoChunk(cx, cz, s, campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s));
      if (!p) continue;
      for (let q = 0; q < 256; q++) {
        const x = cx * TAMANHO_CHUNK + (q % 16) + 0.5, z = cz * TAMANHO_CHUNK + Math.floor(q / 16) + 0.5;
        if (inclinacaoJogoEm(x, z, s) < 30) { const k = casoEm(x, z); if (k) caso[k][0]++; }
      }
      posicoes(p.matrizesCartoes).forEach(([x, y, z], i) => {
        if (Math.floor(p.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA) !== CARTAO_PEDRA.seixo) return;
        const { agua, borda } = aguaComBordaEm(x, z, s), molhada = p.tonsCartoes[i * 3 + 2] < 0;
        dist[borda > 0 ? 0 : borda > -1 ? 1 : borda > -2 ? 2 : 3]++;
        if (borda > 0.1) expect(molhada).toBe(true);
        if (borda < -1) expect(molhada).toBe(false);
        if (agua && borda > 0) { expect(agua.nivel - y).toBeLessThan(0.5); expect(agua.declive).toBeLessThan(0.65); }
        if (inclinacaoJogoEm(x, z, s) > 55) parede++;
        const k = inclinacaoJogoEm(x, z, s) < 30 && casoEm(x, z);
        if (k) caso[k][1]++;
      });
    }
    // Uma zona, e não uma linha: dentro da água, na beira e além de 1 e de 2 u dela.
    dist.forEach((n, i) => expect(n, `semente ${s}, faixa ${i}`).toBeGreaterThan(40));
    expect(parede / dist.reduce((a, b) => a + b)).toBeLessThan(0.02);
    const por = (k: keyof typeof caso): number => caso[k][1] / Math.max(1, caso[k][0]);
    for (const k of ['suave', 'pedra', 'comum'] as const) [0, 1].forEach((i) => { margens[k][i] += caso[k][i]; });
    expect(caso.suave[0], `semente ${s}`).toBeGreaterThan(4);
    expect(por('suave'), `semente ${s}`).toBeGreaterThan(10);
    expect(por('pedra')).toBeGreaterThan(3);
  });

  it('nas três sementes juntas, a margem de pedra tem menos seixo que a suave, e a comum, quase nenhum', () => {
    const por = ([u, n]: number[]): number => n / Math.max(1, u);
    expect(margens.pedra[0]).toBeGreaterThan(50);
    expect(por(margens.pedra)).toBeLessThan(0.8 * por(margens.suave));
    // `comum` > 0,8 ainda tem até 0,2 das outras.
    expect(por(margens.comum)).toBeLessThan(0.4 * por(margens.suave));
  });

  it('cada parte da cobertura vale o que diz: gramado sem pedra, seixo só de seixo, terra esparsa, e na margem de pedra nenhuma de malha', () => {
    // Um plano seco: só a cobertura decide.
    const [cx, cz] = longe(42), campo = campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, 42);
    campo.base.fill(400);
    const com = (q: CobrePedra): LotePedras | null => pedrasDoChunk(cx, cz, 42, campo, [], () => q), n = (p: LotePedras | null): number => (p ? p.tonsCartoes.length / 3 : 0);
    const cheio = com({ solo: 1, seixo: 0, feitas: 0 }), seixo = com({ solo: 0, seixo: 1, feitas: 0 })!;
    expect(n(cheio)).toBeGreaterThan(3000);
    expect(n(com({ solo: 0.1, seixo: 0, feitas: 0 }))).toBeLessThan(0.02 * n(cheio));
    for (let i = 0; i < n(seixo); i++) expect(Math.floor(seixo.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA)).toBe(CARTAO_PEDRA.seixo);
    expect(n(seixo)).toBeGreaterThan(3000);
    expect(seixo.matrizesPedras.length).toBe(0);
    expect(cheio!.matrizesPedras.length / 16).toBeGreaterThan(2);
    expect(com({ solo: 1, seixo: 0, feitas: 1 })!.matrizesPedras.length).toBe(0);
    // Na montanha: a terra pura, contra o chão cheio de laboratório.
    const terra = { n: 0, u: 0 }, chao = (a: number, b: number): number => alturaJogoEm(a, b, 42);
    let margem = 0;
    const s = 42;
    for (const lugar of lugaresDaMontanha(s)) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const kx = Math.floor(lugar.x / TAMANHO_CHUNK) + a, kz = Math.floor(lugar.z / TAMANHO_CHUNK) + b;
      const p = pedrasDoChunk(kx, kz, s, campoDoJogo(kx * TAMANHO_CHUNK - 8, kz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s));
      const de = (x: number, z: number): typeof terra | null => {
        const c = coberturaDaMontanha(x, z, s, chao);
        if (c.margem && c.margem.suave > 0.8 && c.margem.zona > 0.9 && c.margem.dist > 0) margem = Math.max(margem, pedraSoltaEm(x, z, s, chao));
        return c.margem || c.peso < 1 ? null : c.terra > 0.7 ? terra : null;
      };
      for (let q = 0; q < 256; q++) { const k = de(kx * TAMANHO_CHUNK + (q % 16) + 0.5, kz * TAMANHO_CHUNK + Math.floor(q / 16) + 0.5); if (k) k.u++; }
      if (p) for (const [x, , z] of posicoes(p.matrizesCartoes)) { const k = de(x, z); if (k) k.n++; }
    }
    expect(terra.u).toBeGreaterThan(20);
    expect(terra.n / terra.u).toBeGreaterThan((0.05 * n(cheio)) / TAMANHO_CHUNK ** 2);
    expect(terra.n / terra.u).toBeLessThan((0.6 * n(cheio)) / TAMANHO_CHUNK ** 2);
    expect(margem).toBeGreaterThan(0.5);
  });

  it('empurra-se pedra no chão de pedra e no seixo; no gramado, fora da montanha ou com ela desligada, não', () => {
    const chao = (a: number, b: number): number => alturaJogoEm(a, b, 42), m = primeiraMontanha(42), { cx, cz } = lotes.get(42)![0];
    let pedra = 0, grama = 1;
    for (let a = 0; a < 6.28; a += 0.1) for (let d = 0; d < 200; d += 4) {
      const x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d, c = coberturaDaMontanha(x, z, 42, chao), q = pedraSoltaEm(x, z, 42, chao);
      if (c.pedra > 0.9) pedra = Math.max(pedra, q);
      if (c.peso === 1 && c.grama > 0.95) grama = Math.min(grama, q);
    }
    expect(Number.isFinite(cx + cz)).toBe(true);
    expect(pedra).toBeGreaterThan(0.9);
    expect(grama).toBeLessThan(0.05);
    expect(pedraSoltaEm(m.x + 4000, m.z, 42, chao)).toBe(0);

  });

  it('no campo, sem montanha nem serra, não há pedra nenhuma', () => {
    MONTANHA.ligada = false;
    try {
      const noCampo: [number, number][] = [];
      for (let cx = -20; cx < 20; cx++) for (let cz = -4; cz < 4; cz++) if ([0, 8, 16].every((a) => [0, 8, 16].every((b) => serraEm(cx * 16 + a, cz * 16 + b, 42) === 0))) noCampo.push([cx, cz]);
      expect(noCampo.length).toBeGreaterThan(8);
      for (const [cx, cz] of noCampo.slice(0, 8)) {
        expect(gramaDoChunk(cx, cz, 42).pedras).toBeUndefined();
        expect(pedrasDoChunk(cx, cz, 42, null)).toBeNull();
      }
    } finally {
      MONTANHA.ligada = true;
    }
  });
});

describe('MA3b: o chão firme', () => {
  it('a laje e a pisada de cascalho entram no shader do terreno só com a MONTANHA, e a neve cobre o relevo', () => {
    const fonte = (ligada: boolean): string => {
      MONTANHA.ligada = ligada;
      const mat = new THREE.MeshLambertMaterial();
      criarChao(mat, superficieJson);
      comBiomasRelevo(mat);
      const f = compilar(mat).fragmentShader;
      MONTANHA.ligada = false;
      return f;
    };
    const sem = fonte(false), com = fonte(true);
    expect(sem).not.toContain('tLaje');
    expect(sem).toContain('cor = mix(cor, corTerra, pisadoChao');
    expect(com).toContain('texture2D(tLaje');
    expect(com).toContain('cor = mix(cor, mix(corTerra, mtCascalho');
    expect(com).not.toContain('cor = mix(cor, corTerra, pisadoChao');
    const normal = com.split('\n').find((l) => l.includes('mtRelevo.x'))!;
    expect(normal).toContain('(1.0 - neveChao)');
    expect(com.indexOf('float neveChao')).toBeLessThan(com.indexOf(normal));
  });

  it('a laje repete sem emenda, é quase toda placa, com fenda fina, e o relevo dela pende para todos os lados', () => {
    const d = lajeDoChao(), L = LADO_LAJE, em = (x: number, y: number, c: number): number => d[(y * L + x) * 4 + c];
    let emenda = 0, dentro = 0, fenda = 0, sx = 0, sz = 0, torto = 0;
    for (let i = 0; i < L; i++) {
      emenda += Math.abs(em(0, i, 2) - em(L - 1, i, 2)) + Math.abs(em(i, 0, 2) - em(i, L - 1, 2));
      dentro += Math.abs(em(200, i, 2) - em(201, i, 2)) + Math.abs(em(i, 200, 2) - em(i, 201, 2));
    }
    expect(emenda).toBeLessThan(2 * dentro);
    for (let i = 0; i < L * L; i++) {
      if (d[i * 4 + 3] < 128) fenda++;
      sx += d[i * 4] / 255 - 0.5; sz += d[i * 4 + 1] / 255 - 0.5; torto += Math.abs(d[i * 4] / 255 - 0.5);
    }
    expect(fenda / (L * L)).toBeGreaterThan(0.005);
    expect(fenda / (L * L)).toBeLessThan(0.1);
    expect(Math.abs(sx) + Math.abs(sz)).toBeLessThan(0.02 * L * L);
    expect(torto / (L * L)).toBeGreaterThan(0.02);
  });
});

describe('MA3b: o atlas e a malha', () => {
  it('todo cartão tem pedra inteira (nenhuma chega à borda da célula), a normal é de face virada para a câmera, e o pé tem sombra', () => {
    const a = atlasDasPedras(), [cw, ch] = CELULA_CARTAO;
    expect(a.dados.length).toBe(a.largura * a.altura * 4);
    for (let l = 0; l < a.altura / ch; l++) for (let c = 0; c < a.largura / cw; c++) {
      let cheios = 0, pe = 0;
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const k = ((l * ch + y) * a.largura + c * cw + x) * 4;
        if (!a.dados[k + 3]) continue;
        cheios++;
        if (a.dados[k + 2] < TOM_MINIMO * 255 - 1) pe++;
        // O desenho para no pixel 1: chegar lá é ter sido cortada.
        expect(x > 1 && y > 1 && x < cw - 2 && y < ch - 2, `cartão ${l},${c}: pedra cortada em ${x},${y}`).toBe(true);
        expect(Math.hypot(a.dados[k] / 127.5 - 1, a.dados[k + 1] / 127.5 - 1)).toBeLessThan(1.02);
      }
      // A segunda metade dos desenhos é a rala.
      expect(cheios / (cw * ch), `cartão ${l},${c}`).toBeGreaterThan(c < VARIANTES_CARTAO_PEDRA / 2 ? 0.15 : 0.05);
      expect(pe).toBeGreaterThan(20);
      expect(pe).toBeLessThan(cheios / 2);
    }
  });

  it('a malha é fechada e virada para fora', () => {
    const m = malhaDoChao();
    expect(m.v.length / 9).toBeLessThan(32);
    let volume = 0;
    for (let i = 0; i < m.v.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = m.v.slice(i, i + 9);
      volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }
    expect(volume / 6).toBeGreaterThan(1);
  });
});
