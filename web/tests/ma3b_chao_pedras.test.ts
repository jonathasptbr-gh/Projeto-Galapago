import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { alturaJogoEm, campoDoJogo, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { buffersDoLote, gramaDoChunk, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { CARTAO_PEDRA, CHAO_PEDRAS, VARIANTES_CARTAO_PEDRA, pedraSoltaEm, pedrasDoChunk, type LotePedras } from '../src/sim/mapa/chao_pedras';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { lugaresDaMontanha } from '../src/sim/mapa/lugares_montanha';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { strideNiveis } from '../src/sim/niveis';
import { CELULA_CARTAO, TOM_MINIMO, atlasDasPedras, malhaDoChao } from '../src/sim/pedra_cartao';

const SEMENTES = [42, 7, 203];
/** Alguns chunks em volta do cume de cada semente. */
const chunksDe = (s: number): Array<[number, number]> => {
  const m = primeiraMontanha(s);
  return [[60, 0], [0, 90], [-120, 30], [40, -150]].map(([a, b]) => [Math.floor((m.x + a) / TAMANHO_CHUNK), Math.floor((m.z + b) / TAMANHO_CHUNK)]);
};
const posicoes = (m: Float32Array): Array<[number, number, number]> =>
  Array.from({ length: m.length / 16 }, (_, i) => [m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]);

describe('MA3b: chão de pedras', () => {
  const lotes = new Map<number, Array<{ cx: number; cz: number; p: LotePedras | undefined }>>();
  beforeAll(() => {
    MONTANHA.ligada = true;
    for (const s of SEMENTES) lotes.set(s, chunksDe(s).map(([cx, cz]) => ({ cx, cz, p: gramaDoChunk(cx, cz, s).pedras })));
  });
  afterAll(() => { MONTANHA.ligada = false; });

  it('cobre a montanha em toda semente, e a mesma célula dá as mesmas pedras em qualquer pedido', () => {
    for (const s of SEMENTES) {
      const total = lotes.get(s)!.reduce((t, l) => t + (l.p ? l.p.tonsCartoes.length / 3 : 0), 0);
      expect(total, `semente ${s}`).toBeGreaterThan(4 * 1200);
      const [{ cx, cz, p }] = lotes.get(s)!;
      const juntos = gramaDosChunks([[cx, cz], [cx + 1, cz]], s).find((g) => g.cx === cx)!.lote.pedras;
      // Na divisa o chão é lido da grade ou da regra, conforme o pedido: igual até o último bit do Float32.
      for (const k of ['matrizesCartoes', 'tonsCartoes', 'cortesCartoes', 'matrizesPedras', 'tonsPedras', 'alturas'] as const) {
        expect(juntos![k].length, k).toBe(p![k].length);
        expect(Math.max(...Array.from(p![k], (v, i) => Math.abs(v - juntos![k][i]))), k).toBeLessThan(1e-4);
      }
    }
  });

  it('nasce só onde não há gramado (com a borda desmanchada), fora da água e rente ao chão', () => {
    for (const s of SEMENTES) for (const { cx, cz, p } of lotes.get(s)!) {
      if (!p) continue;
      const m = 4, r = gerarRegiao(cx * TAMANHO_CHUNK - m, cz * TAMANHO_CHUNK - m, TAMANHO_CHUNK + 2 * m, TAMANHO_CHUNK + 2 * m, s);
      posicoes(p.matrizesCartoes).forEach(([x, y, z], n) => {
        expect(Math.abs(y - alturaJogoEm(x, z, s))).toBeLessThan(0.02);
        // O seixo da margem tem regra própria.
        if (Math.floor(p.tonsCartoes[n * 3] / VARIANTES_CARTAO_PEDRA) === CARTAO_PEDRA.seixo) return;
        const i = Math.floor(x) - r.origem[0], j = Math.floor(z) - r.origem[1];
        let perto = false;
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (r.celulas[j + b]?.[i + a] === '^') perto = true;
        expect(perto, `${s}: ${x},${z}`).toBe(true);
        const agua = aguaFixaEm(x, z, s);
        expect(!agua || agua.nivel < y + 0.35, `${s}: água em ${x},${z}`).toBe(true);
      });
    }
  });

  it('todo número do lote é finito, também na divisa do chunk', () => {
    for (const s of SEMENTES) for (const { p } of lotes.get(s)!) if (p) for (const v of [p.matrizesCartoes, p.tonsCartoes, p.matrizesPedras, p.tonsPedras]) expect(v.every(Number.isFinite), `semente ${s}`).toBe(true);
  });

  it('por zona: miúdo no patamar, lasca na encosta, e ao pé do paredão mais pedras de malha, e maiores', () => {
    const tipos = Object.keys(CARTAO_PEDRA).length, plano = Array<number>(tipos).fill(0), encosta = Array<number>(tipos).fill(0);
    for (const s of SEMENTES) for (const { p } of lotes.get(s)!) {
      if (p) posicoes(p.matrizesCartoes).forEach(([x, , z], i) => {
        const g = inclinacaoJogoEm(x, z, s), t = Math.floor(p.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA);
        if (g < 12) plano[t]++;
        else if (g > 30 && g < 45) encosta[t]++;
      });
    }
    const soma = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    expect(soma(plano)).toBeGreaterThan(300);
    expect(plano[CARTAO_PEDRA.miudo] / soma(plano)).toBeGreaterThan(0.5);
    // Na encosta a lasca é o tipo mais comum, e no patamar quase não há.
    expect(encosta[CARTAO_PEDRA.lasca]).toBe(Math.max(...encosta));
    expect(encosta[CARTAO_PEDRA.lasca] / soma(encosta)).toBeGreaterThan(5 * (plano[CARTAO_PEDRA.lasca] / soma(plano)));
    // O pé, num chão de laboratório: plano, com uma parede de 8 u no meio do chunk.
    const [cx, cz] = chunksDe(42)[0], x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
    const campo = campoDoJogo(x0 - 8, z0 - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, 42);
    const lado = strideNiveis(campo);
    for (let i = 0; i < campo.base.length; i++) campo.base[i] = 60 + (i % lado > lado / 2 ? 8 : 0);
    const p = pedrasDoChunk(cx, cz, 42, campo, () => true)!, perto: number[] = [], longe: number[] = [];
    posicoes(p.matrizesPedras).forEach(([x], i) => {
      const m = p.matrizesPedras.subarray(i * 16, i * 16 + 12), d = x0 + 8 - x;
      if (d > 0) (d < 3 ? perto : d > 4 ? longe : []).push(Math.max(...[0, 4, 8].map((k) => Math.hypot(m[k], m[k + 1], m[k + 2]))));
    });
    expect(perto.length / 3).toBeGreaterThan(1.5 * (longe.length / 4));
    expect(soma(perto) / perto.length).toBeGreaterThan(soma(longe) / longe.length);
  });

  it('nenhuma pedra de malha atravessa outra, e nenhum cartão brota do meio de uma', () => {
    const p = lotes.get(42)!.find((l) => l.p && l.p.tonsPedras.length > 60)!.p!, ps = posicoes(p.matrizesPedras);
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
    for (const s of SEMENTES) for (const { cx, cz, p } of lotes.get(s)!) {
      if (!p) continue;
      const zona = (x: number, z: number): 'manso' | 'parede' | null => { const g = inclinacaoJogoEm(x, z, s); return g < 30 ? 'manso' : g > 60 ? 'parede' : null; };
      for (let z = 0; z < TAMANHO_CHUNK; z += 0.5) for (let x = 0; x < TAMANHO_CHUNK; x += 0.5) {
        const q = zona(cx * TAMANHO_CHUNK + x + 0.25, cz * TAMANHO_CHUNK + z + 0.25);
        if (q) celulas[q] += 0.25;
      }
      for (const [x, , z] of posicoes(p.matrizesCartoes)) { const q = zona(x, z); if (q) pedras[q]++; }
    }
    expect(celulas.parede).toBeGreaterThan(20);
    expect(pedras.manso / celulas.manso).toBeGreaterThan(5);
    expect(pedras.parede / celulas.parede).toBeLessThan(0.4 * (pedras.manso / celulas.manso));
  });

  it('varia o desenho e a posição das pedras maiores, sem virar nenhuma do avesso', () => {
    const p = lotes.get(42)!.find((l) => l.p && l.p.tonsPedras.length > 60)!.p!;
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
    expect(pedrasDoChunk(cx, cz, 42, campo, () => false)).toBeNull();
    const cratera = { x: x + 8, z: z + 8, raio: 4, altura: -2 };
    const noFundo = (p: LotePedras): number => posicoes(p.matrizesCartoes).filter(([a, , b]) => Math.hypot(a - cratera.x, b - cratera.z) < 1).length;
    expect(noFundo(pedrasDoChunk(cx, cz, 42, campo, () => true)!)).toBeGreaterThan(5);
    expect(noFundo(pedrasDoChunk(cx, cz, 42, campo, () => true, [cratera])!)).toBe(0);
  });

  it('a margem é uma zona de seixo, molhada junto da água e por baixo dela, e a mansa quase só tem nas entradas', () => {
    for (const s of SEMENTES) {
      const lago = lugaresDaMontanha(s).at(-1)!, cx = Math.floor(lago.x / TAMANHO_CHUNK), cz = Math.floor(lago.z / TAMANHO_CHUNK);
      // O nível do lago mais perto do lugar.
      let nivel = NaN;
      for (let d = 0; d < 16 && Number.isNaN(nivel); d += 0.5) for (let a = 0; a < 6.28; a += 0.2) {
        const l = aguaComBordaEm(lago.x + Math.cos(a) * d, lago.z + Math.sin(a) * d, s);
        if (l.borda > 0.5 && l.agua?.tipo === 'lago') { nivel = l.agua.nivel; break; }
      }
      const seixos = (pedra: boolean, plano: boolean): Array<[number, number]> => {
        const out: Array<[number, number]> = [];
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const x0 = (cx + a) * TAMANHO_CHUNK, z0 = (cz + b) * TAMANHO_CHUNK, campo = campoDoJogo(x0 - 8, z0 - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s);
          if (plano) campo.base.fill(nivel - 0.1);
          const p = pedrasDoChunk(cx + a, cz + b, s, campo, () => pedra);
          if (p) posicoes(p.matrizesCartoes).forEach(([x, , z], i) => {
            if (Math.floor(p.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA) === CARTAO_PEDRA.seixo) out.push([-aguaComBordaEm(x, z, s).borda, p.tonsCartoes[i * 3 + 2]]);
          });
        }
        return out;
      };
      const cheia = seixos(true, true), mansa = seixos(false, true), longe = cheia.map(([d]) => d);
      const quantos = (de: number, ate: number): number => longe.filter((d) => d >= de && d < ate).length;
      expect(Math.min(...longe), `semente ${s}`).toBeGreaterThan(-1.8);
      expect(Math.max(...longe)).toBeLessThan(6);
      // Uma zona: há seixo dentro da água, na beira e a mais de 2 u dela.
      for (const [de, ate] of [[-1.3, 0], [0, 1], [1, 2], [2, 4]]) expect(quantos(de, ate), `semente ${s}, de ${de} a ${ate} u`).toBeGreaterThan(40);
      expect(cheia.filter(([d]) => d < -0.1).every(([, tom]) => tom < 0)).toBe(true);
      expect(cheia.filter(([d]) => d > 1).every(([, tom]) => tom >= 0)).toBe(true);
      expect(mansa.length).toBeGreaterThan(50);
      expect(mansa.length).toBeLessThan(0.6 * cheia.length);
    }
  });

  it('no gramado só nasce seixo, nunca cascalho; e o seixo não desce ao fundo, não gruda em parede nem entra na queda', () => {
    for (const s of SEMENTES) {
      let vistos = 0;
      for (const lugar of lugaresDaMontanha(s)) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const cx = Math.floor(lugar.x / TAMANHO_CHUNK) + a, cz = Math.floor(lugar.z / TAMANHO_CHUNK) + b;
        const campo = campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, TAMANHO_CHUNK + 16, TAMANHO_CHUNK + 16, s);
        const p = pedrasDoChunk(cx, cz, s, campo, () => false);
        if (!p) continue;
        expect(p.matrizesPedras.length).toBe(0);
        posicoes(p.matrizesCartoes).forEach(([x, y, z], i) => {
          vistos++;
          expect(Math.floor(p.tonsCartoes[i * 3] / VARIANTES_CARTAO_PEDRA), `semente ${s} em ${x},${z}`).toBe(CARTAO_PEDRA.seixo);
          const { agua, borda } = aguaComBordaEm(x, z, s);
          if (agua && borda > 0) { expect(agua.nivel - y).toBeLessThan(0.5); expect(agua.declive).toBeLessThan(0.65); }
          expect(Math.hypot(alturaJogoEm(x + 0.25, z, s) - alturaJogoEm(x - 0.25, z, s), alturaJogoEm(x, z + 0.25, s) - alturaJogoEm(x, z - 0.25, s)) * 2).toBeLessThan(1.7);
        });
      }
      expect(vistos, `semente ${s}`).toBeGreaterThan(100);
    }
  });

  it('empurra-se pedra no chão sem gramado e no seixo; no gramado, com o botão ou a MONTANHA desligada, não', () => {
    const m = primeiraMontanha(42), lago = lugaresDaMontanha(42).at(-1)!;
    expect(pedraSoltaEm(m.x, m.z, 42, true, 0)).toBe(1);
    let seixo = 0;
    for (let a = 0; a < 6.28; a += 0.05) for (let d = 0; d < 14; d += 0.5) seixo = Math.max(seixo, pedraSoltaEm(lago.x + Math.cos(a) * d, lago.z + Math.sin(a) * d, 42, false, 0));
    expect(seixo).toBeGreaterThan(0.5);
    expect(pedraSoltaEm(m.x + 4000, m.z, 42, false, 0)).toBe(0);
    CHAO_PEDRAS.ligado = false;
    expect(pedraSoltaEm(m.x, m.z, 42, true, 0)).toBe(0);
    CHAO_PEDRAS.ligado = true;
  });

  it('com a MONTANHA desligada não há pedra nenhuma', () => {
    MONTANHA.ligada = false;
    try {
      for (const [cx, cz] of chunksDe(42)) {
        expect(gramaDoChunk(cx, cz, 42).pedras).toBeUndefined();
        expect(pedrasDoChunk(cx, cz, 42, null, () => true)).toBeNull();
      }
    } finally {
      MONTANHA.ligada = true;
    }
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
      expect(cheios / (cw * ch), `cartão ${l},${c}`).toBeGreaterThan(0.1);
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
