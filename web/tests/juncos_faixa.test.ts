import { describe, expect, it } from 'vitest';
import {
  BEIRA_LADO, CIPERACEA_HASTE_LONGE, JUNCO_LONGE, hastesDeLonge, mipsDaBeira, reduzirMetade, texturaBeira,
} from '../src/grama_textura';
import { SOMBRA_JUNCO, geometriaFaixaJunco, materialFaixaJunco } from '../src/grama_view';
import { origemDoSelo } from '../src/mundo_chunks';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { smoothstep } from '../src/sim/rng';
import {
  FAIXA_JUNCO, FLOATS_FAIXA, aguaDoJogo, faixaDoJunco, faixaDoJuncoNoChunk, juncoMaisPerto, ladrilhosDeJuncoLidos, verticesSemCheia,
  pesDeJunco, pesDeJuncoNaArea,
  type AguaNoPonto, type PeJunco,
} from '../src/sim/mapa/abrigo_junco';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { CARTAO_JUNCO, type CartaoBeira } from '../src/sim/mapa/beira_plantas';
import { CHEIA_MAX } from '../src/sim/chuva_agua';
import { aguaComBordaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { instanciarGrama, prepararCamposGrama, repartir } from './apoio/de_uma_vez';
import superficieJson from '../../dados/superficie.json';
import { OTIM } from '../src/otim';

/** Faixas opacas (alfa ≥ 128) da linha `y` da coluna do junco num nível. */
function faixas(n: { dados: Uint8Array; width: number }, lado: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  let ini = -1;
  for (let x = 0; x <= lado; x++) {
    const a = x < lado ? n.dados[(y * n.width + x) * 4 + 3] : 0;
    if (a >= 128 && ini < 0) ini = x;
    if (a < 128 && ini >= 0) {
      out.push([ini, x]);
      ini = -1;
    }
  }
  return out;
}

const cobertura = (n: { dados: Uint8Array; width: number }, lado: number): number => {
  let s = 0;
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) s += n.dados[(y * n.width + x) * 4 + 3];
  return s / (255 * lado * lado);
};

describe('o mip pintado do junco', () => {
  const t = texturaBeira();
  const mips = mipsDaBeira(t);

  it('escolhe hastes espalhadas, nas posições de perto', () => {
    expect(hastesDeLonge(8, 4)).toEqual([1, 3, 5, 7]);
    expect(hastesDeLonge(8, 6)).toHaveLength(6);
    expect(hastesDeLonge(8, 3)).toHaveLength(3);
    expect(hastesDeLonge(8, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('a cadeia vai até 1 × 1, o nível 0 é o atlas e as outras colunas são o mip comum (na ciperácea, até ser repintada, a cor; o alfa dela sobe)', () => {
    expect(mips[0].dados).toBe(t.dados);
    expect(mips.at(-1)).toMatchObject({ width: 1, height: 1 });
    expect(mips).toHaveLength(Math.log2(t.largura) + 1);
    let comum = { dados: t.dados, width: t.largura, height: t.altura };
    for (let k = 1; k <= 3; k++) {
      comum = reduzirMetade(comum.dados, comum.width, comum.height);
      const lado = BEIRA_LADO >> k;
      for (let y = 0; y < comum.height; y++) {
        const ini = (y * comum.width + lado * (k < CIPERACEA_HASTE_LONGE[0].nivel ? 1 : 2)) * 4, fim = (y + 1) * comum.width * 4;
        const meu = mips[k].dados.slice(ini, fim), dele = comum.dados.slice(ini, fim);
        if (k < CIPERACEA_HASTE_LONGE[0].nivel) for (let x = 0; x < lado; x++) {
          expect(meu[x * 4 + 3]).toBeGreaterThanOrEqual(dele[x * 4 + 3]);
          if (dele[x * 4] > dele[x * 4 + 1]) expect(meu[x * 4 + 3], 'a flor não engorda').toBe(dele[x * 4 + 3]);
          meu[x * 4 + 3] = dele[x * 4 + 3];
        }
        expect(Buffer.from(meu).equals(Buffer.from(dele))).toBe(true);
      }
    }
  });

  it('de longe a coluna do junco tem as hastes da regra, cada uma com ≥ 1,5 texel na base', () => {
    for (const regra of JUNCO_LONGE) {
      const n = mips[regra.nivel];
      const lado = BEIRA_LADO >> regra.nivel;
      const base = faixas(n, lado, Math.max(0, Math.floor(lado * 0.1)));
      expect(base.length).toBeGreaterThanOrEqual(regra.hastes - 1);
      expect(base.length).toBeLessThanOrEqual(regra.hastes);
      for (const [a, b] of base) expect(b - a).toBeGreaterThanOrEqual(1);
      const media = base.reduce((s, [a, b]) => s + b - a, 0) / base.length;
      expect(media).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('a cobertura do cartão de longe fica perto da de perto (± 35%)', () => {
    const perto = cobertura(mips[0], BEIRA_LADO);
    for (const regra of JUNCO_LONGE) {
      const c = cobertura(mips[regra.nivel], BEIRA_LADO >> regra.nivel);
      expect(c / perto).toBeGreaterThan(0.65);
      expect(c / perto).toBeLessThan(1.35);
    }
  });

});

describe('a faixa do junco na água', () => {
  /**
   * Um lago de nível 0,5 em x < 5 (chão 0,3) e terra em x ≥ 5 (chão 0,8),
   * juncos rente à beira; um junco no seco sem água (agua NaN) não conta.
   */
  const agua: AguaNoPonto = (x) => ({ chao: x < 5 ? 0.3 : 0.8, nivel: 0.5 });
  const pes: PeJunco[] = [4.6, 5.2].flatMap((x) => [6, 7, 8, 9, 10].map((z) => ({ x, z, agua: 0.5 })));
  const vertices = (f: Float32Array): { x: number; y: number; z: number; d: number; m: number }[] => {
    const out = [];
    for (let o = 0; o < f.length; o += FLOATS_FAIXA) out.push({ x: f[o], y: f[o + 1], z: f[o + 2], d: f[o + 3], m: f[o + 4] });
    return out;
  };
  const faixa = faixaDoJunco(pes, 0, 0, 16, agua)!;

  it('fica na superfície da água (nível + folga pequena)', () => {
    expect(faixa).toBeDefined();
    expect(faixa.length % (FLOATS_FAIXA * 3)).toBe(0);
    for (const v of vertices(faixa)) {
      expect(Number.isFinite(v.y)).toBe(true);
      expect(v.y).toBeCloseTo(0.5 + FAIXA_JUNCO.sobreAgua);
    }
    expect(FAIXA_JUNCO.sobreAgua).toBeLessThan(0.05);
  });

  it('só onde há água: no seco a água é 0 e nenhum triângulo é todo seco', () => {
    const vs = vertices(faixa);
    for (const v of vs) {
      if (v.x >= 5) expect(v.m).toBe(0);
      else expect(v.m).toBe(1);
    }
    for (let t = 0; t < vs.length; t += 3) {
      expect(Math.max(vs[t].m, vs[t + 1].m, vs[t + 2].m)).toBeGreaterThan(0);
    }
  });

  it('cobre a touceira: cada pé na água está dentro da faixa, escura no pé, e ela vai à largura', () => {
    const vs = vertices(faixa);
    for (const p of pes.filter((q) => q.x < 5)) {
      const perto = vs.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) < FAIXA_JUNCO.passo);
      expect(perto.length).toBeGreaterThan(0);
      expect(Math.min(...perto.map((v) => v.d))).toBeLessThan(FAIXA_JUNCO.passo);
    }
    // Contínua ao longo da beira: de z 6 a 10 a faixa tem vértice com água a cada passo.
    for (let z = 6; z <= 10; z += FAIXA_JUNCO.passo) {
      expect(vs.some((v) => v.z === z && v.m > 0 && v.d < 0.75), `z ${z}`).toBe(true);
    }
    // Sai da touceira para a água até a largura, e some suave.
    const xMin = Math.min(...vs.filter((v) => v.m > 0).map((v) => v.x));
    expect(4.6 - xMin).toBeGreaterThanOrEqual(FAIXA_JUNCO.largura);
  });

  it('no mundo, a malha tem todo triângulo que a cor alcança, na água e na terra que a cheia alaga, e nenhum outro', () => {
    expect(FAIXA_JUNCO.alcance).toBeGreaterThan(FAIXA_JUNCO.largura + FAIXA_JUNCO.passo * Math.SQRT2);
    const P = FAIXA_JUNCO.passo, N = 16 / P;
    for (const s of [42, 7, 2026]) {
      const [ox, oz] = origemDoSelo(s), ag = aguaDoJogo(s);
      let chunks = 0, soDaCheia = 0;
      for (let cz = oz / 16; cz < oz / 16 + 5; cz++) for (let cx = ox / 16; cx < ox / 16 + 5 && chunks < 4; cx++) {
        const f = faixaDoJuncoNoChunk(cx, cz, s);
        if (!f) continue;
        chunks++;
        // Os pés bem além do alcance, e a conta de cada ponto da grade sem atalho.
        const longe = pesDeJuncoNaArea(cx * 16, cz * 16, cx * 16 + 16, cz * 16 + 16, s, 3);
        const d = (i: number, k: number): number => Math.min(...longe.map((p) => Math.hypot(p.x - cx * 16 - i * P, p.z - cz * 16 - k * P)));
        const m = (i: number, k: number): boolean => { const a = ag(cx * 16 + i * P, cz * 16 + k * P); return !!a && a.nivel > a.chao; };
        // Alaga: a água da cheia, na altura da do pé mais perto (ou na do lugar), passa do chão.
        const alaga = (i: number, k: number): boolean => {
          const x = cx * 16 + i * P, z = cz * 16 + k * P, a = ag(x, z);
          const pe = longe.reduce((p, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? q : p));
          return (a ? a.nivel - a.chao : pe.agua - alturaProcedural(x, z, s)) + CHEIA_MAX > 0;
        };
        const certos = [new Set<string>(), new Set<string>()];
        for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (const t of [[[i, k], [i, k + 1], [i + 1, k]], [[i + 1, k], [i, k + 1], [i + 1, k + 1]]]) {
          if (!t.some(([a, b]) => d(a, b) < FAIXA_JUNCO.largura)) continue;
          if (t.some(([a, b]) => m(a, b))) certos[0].add(t.join('|'));
          else if (t.some(([a, b]) => alaga(a, b))) certos[1].add(t.join('|'));
        }
        soDaCheia += certos[1].size;
        const vs = vertices(f), semCheia = verticesSemCheia(f), tem = [new Set<string>(), new Set<string>()];
        for (let o = 0; o < vs.length; o += 3) {
          const t = vs.slice(o, o + 3).map((v) => [(v.x - cx * 16) / P, (v.z - cz * 16) / P]);
          t.forEach(([i, k], n) => expect(vs[o + n].d).toBeCloseTo(d(i, k), 4));
          tem[o < semCheia ? 0 : 1].add(t.join('|'));
          expect(vs.slice(o, o + 3).every((v) => Number.isFinite(v.y))).toBe(true);
        }
        expect(tem).toEqual(certos);
      }
      expect(chunks, `${s}`).toBeGreaterThan(1);
      expect(soDaCheia, `${s}`).toBeGreaterThan(100);
    }
  });

  it('sem junco com água não há faixa nem malha', () => {
    expect(faixaDoJunco([], 0, 0, 16, agua)).toBeUndefined();
    expect(faixaDoJunco(pes, 0, 0, 16, () => null)).toBeUndefined();
    expect(pesDeJunco([
      { x: 1, z: 1, giro: 0, largura: 0.5, altura: 1, tipo: CARTAO_JUNCO, tom: 0, nivel: Number.NaN },
      { x: 2, z: 2, giro: 0, largura: 0.5, altura: 1, tipo: CARTAO_JUNCO, tom: 0, nivel: Number.NaN, agua: Number.NaN },
      { x: 3, z: 3, giro: 0, largura: 0.5, altura: 1, tipo: 1, tom: 0, nivel: Number.NaN, agua: 0.4 },
      { x: 4, z: 4, giro: 0, largura: 0.5, altura: 1, tipo: CARTAO_JUNCO, tom: 0, nivel: Number.NaN, agua: 0.4 },
    ])).toEqual([{ x: 4, z: 4, agua: 0.4 }]);
    expect(geometriaFaixaJunco(undefined)).toBeNull();
  });

  it('a vista: uma malha com posição e (distância, água) intercalados', () => {
    const g = geometriaFaixaJunco(faixa)!;
    expect(g.getAttribute('position').count).toBe(faixa.length / FLOATS_FAIXA);
    expect(g.getAttribute('aFaixa').getX(0)).toBe(faixa[3]);
    expect(g.boundingSphere!.radius).toBeGreaterThan(1);
  });

  it('nasce ligada, sem botão, com a força de sempre e a largura de 0,5 u', () => {
    expect(OTIM.sombraJunco).toBe(true);
    expect(FAIXA_JUNCO).toMatchObject({ forca: 0.6, largura: 0.5 });
    // A malha cobre a largura.
    expect(FAIXA_JUNCO.largura).toBeLessThanOrEqual(FAIXA_JUNCO.alcance);
  });

  it('o pé do junco segue escuro, e a água aberta escurecida cai a menos da metade, em várias sementes', () => {
    const material = materialFaixaJunco({ value: 0 });
    const escuro = (d: number, m: number, largura: number): number => material.uniforms.uFaixaForca.value * (1 - smoothstep(0, largura, d)) * m;
    const agora: number = material.uniforms.uFaixaLargura.value;
    for (const s of [42, 7, 123, 2026]) {
      const [ox, oz] = origemDoSelo(s);
      /** Vértices com água além das hastes (0,4 u do pé) que a faixa escurece à vista: com 0,9 u e agora. */
      const n = [0, 0];
      /** A escuridão desenhada em cada pé com água: a malha tem passo de 0,5 u e interpola a distância. */
      const noPe: number[] = [];
      for (let cz = oz / 16; cz < oz / 16 + 5; cz++) for (let cx = ox / 16; cx < ox / 16 + 5; cx++) {
        const f = faixaDoJuncoNoChunk(cx, cz, s);
        if (!f) continue;
        for (const p of pesDeJuncoNaArea(cx * 16, cz * 16, cx * 16 + 16, cz * 16 + 16, s, 0)) {
          for (let o = 0; o < f.length; o += 3 * FLOATS_FAIXA) {
            const c = [0, 1, 2].map((k) => o + k * FLOATS_FAIXA), [x0, x1, x2] = c.map((i) => f[i] - p.x), [z0, z1, z2] = c.map((i) => f[i + 2] - p.z);
            const area = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0), w = [(x1 * z2 - x2 * z1) / area, (x2 * z0 - x0 * z2) / area, (x0 * z1 - x1 * z0) / area];
            if (Math.min(...w) < 0) continue;
            const [d, m] = [3, 4].map((q) => c.reduce((t, i, k) => t + w[k] * f[i + q], 0));
            if (m > 0.99) noPe.push(escuro(d, m, agora));
            break;
          }
        }
        for (const v of vertices(f)) if (v.d > 0.4) [0.9, agora].forEach((l, i) => { if (escuro(v.d, v.m, l) > 0.05) n[i]++; });
      }
      noPe.sort((a, b) => a - b);
      expect(noPe.length, `${s}`).toBeGreaterThan(100);
      expect(noPe[0], `${s}`).toBeGreaterThan(0.1);
      expect(noPe[noPe.length >> 1], `${s}`).toBeGreaterThan(0.45);
      expect(n[0], `${s}`).toBeGreaterThan(100);
      expect(n[1], `${s}`).toBeLessThan(n[0] * 0.5);
    }
  });

  it('a memória dos ladrilhos separa o mundo com e sem MONTANHA, na mesma semente', () => {
    // (basta um ponto que difira: a leitura do mundo é cara, e a memória é apagada a cada troca)
    let difere = false;
    try {
      for (const s of [42, 12]) {
        MONTANHA.ligada = false;
        const m = primeiraMontanha(s);
        for (let x = m.x - 200; x < m.x + 200 && !difere; x += 9) for (let z = m.z - 200; z < m.z + 200 && !difere; z += 9) {
          const [sem, com] = [false, true].map((ligada) => {
            MONTANHA.ligada = ligada;
            return JSON.stringify(juncoMaisPerto(x, z, 3, s));
          });
          difere = sem !== com;
        }
      }
    } finally {
      MONTANHA.ligada = false;
    }
    expect(difere).toBe(true);
  });

  it('desenhada depois da água (fora da cópia da refração e do reflexo)', () => {
    // A lâmina de lago/rio é renderOrder 3 e copia o fundo no 1º desenho dela.
    expect(SOMBRA_JUNCO.ordem).toBeGreaterThan(3);
  });

  it('no mundo: o chunk com juncal na água tem faixa, e ela não vai ao seco', () => {
    // O juncal de semente 42 em volta de (168, 218) (o da captura do B40).
    const [g] = gramaDosChunks([[10, 13]], 42);
    const f = g.lote.faixaJunco!;
    expect(f).toBeDefined();
    const ag = aguaDoJogo(42);
    let comAgua = 0;
    for (const v of vertices(f)) {
      if (v.m <= 0) continue;
      comAgua++;
      const a = ag(v.x, v.z)!;
      expect(a.nivel).toBeGreaterThan(a.chao);
      expect(v.y).toBeCloseTo(a.nivel + FAIXA_JUNCO.sobreAgua, 3);
    }
    expect(comAgua).toBeGreaterThan(50);
  });
  it('o junco mais perto por ladrilhos é o da consulta por área, e o mundo é lido uma vez só', () => {
    let achou = 0, longe = 0;
    for (const s of [42, 7]) {
      const beira: [number, number][] = [];
      for (let x = -160; x < 160 && beira.length < 12; x += 7.3) for (let z = -160; z < 160 && beira.length < 12; z += 7.3) {
        if (Math.abs(aguaComBordaEm(x, z, s).borda) < 2) beira.push([x, z]);
      }
      const consulta = (x: number, z: number, raio: number) => {
        let melhor: { x: number; z: number } | null = null, d = raio;
        for (const p of pesDeJuncoNaArea(x, z, x, z, s, raio)) {
          const e = Math.hypot(p.x - x, p.z - z);
          if (e <= d) { d = e; melhor = { x: p.x, z: p.z }; }
        }
        return melhor;
      };
      for (const [x, z] of beira) for (const raio of [4, 1.2, 0.45]) {
        const a = juncoMaisPerto(x, z, raio, s);
        expect(a).toEqual(consulta(x, z, raio));
        if (a) achou++; else longe++;
      }
      // O sapo pergunta em volta do mesmo junco dezenas de vezes: nenhuma leitura nova do mundo.
      const lidos = ladrilhosDeJuncoLidos();
      for (let k = 0; k < 160; k++) juncoMaisPerto(beira[0][0] + Math.cos(k) * 2.5, beira[0][1] + Math.sin(k) * 2.5, 0.45, s);
      expect(ladrilhosDeJuncoLidos() - lidos).toBeLessThan(30);
    }
    expect(achou).toBeGreaterThan(5);
    expect(longe).toBeGreaterThan(5);
  });
  it('o nível da água do junco atravessa o lote e a repartição por chunk', () => {
    const cartoes: CartaoBeira[] = [
      { x: 2, z: 2, giro: 0, largura: 0.3, altura: 1, tipo: CARTAO_JUNCO, tom: 0.5, nivel: Number.NaN, pende: [0, 0], agua: 0.42 },
      { x: 3, z: 3, giro: 0, largura: 0.3, altura: 0.6, tipo: 1, tom: 0.2, nivel: Number.NaN },
    ];
    const linhas = Array.from({ length: 16 }, () => '#'.repeat(16));
    const campos = prepararCamposGrama(linhas, { origem: [0, 0] });
    const lote = instanciarGrama(campos, superficieJson, { beira: cartoes });
    expect(lote.beira).toBe(2);
    const iJunco = lote.tonsBeira[0] === CARTAO_JUNCO ? 0 : 1;
    expect(lote.aguaBeira![iJunco]).toBeCloseTo(0.42);
    expect(Number.isNaN(lote.aguaBeira![1 - iJunco])).toBe(true);
    const [peca] = repartir(lote, [[0, 0]]);
    const a = peca.lote.aguaBeira!;
    const t = peca.lote.tonsBeira;
    expect(t.length).toBe(peca.lote.beira * 3);
    const j = t[0] === CARTAO_JUNCO ? 0 : 1;
    expect(a[j]).toBeCloseTo(0.42);
  });
});
