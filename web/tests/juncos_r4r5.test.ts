import { describe, expect, it } from 'vitest';
import {
  BEIRA_LADO, JUNCO_LONGE, hastesDeLonge, mipsDaBeira, reduzirMetade, texturaBeira,
} from '../src/grama_textura';
import { SOMBRA_JUNCO, geometriaFaixaJunco } from '../src/grama_view';
import {
  FAIXA_JUNCO, FLOATS_FAIXA, abrigoJuncoEm, aguaDoJogo, escuroDaDistancia, faixaDoJunco, pesDeJunco,
  type AguaNoPonto, type PeJunco,
} from '../src/sim/mapa/abrigo_junco';
import { ESTILO_FAIXA_JUNCO, FAIXAS_JUNCO } from '../src/testes_versao';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { CARTAO_JUNCO, type CartaoBeira } from '../src/sim/mapa/beira_plantas';
import { instanciarGrama, prepararCamposGrama } from '../src/sim/grama_lote';
import { repartir } from '../src/sim/mapa/grama_chunk';
import superficieJson from '../src/data/superficie.json';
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

describe('R4 — o mip pintado do junco', () => {
  const t = texturaBeira();
  const mips = mipsDaBeira(t);

  it('escolhe hastes espalhadas, nas posições de perto', () => {
    expect(hastesDeLonge(8, 4)).toEqual([1, 3, 5, 7]);
    expect(hastesDeLonge(8, 6)).toHaveLength(6);
    expect(hastesDeLonge(8, 3)).toHaveLength(3);
    expect(hastesDeLonge(8, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('a cadeia vai até 1 × 1, o nível 0 é o atlas e as outras colunas são o mip comum', () => {
    expect(mips[0].dados).toBe(t.dados);
    expect(mips.at(-1)).toMatchObject({ width: 1, height: 1 });
    expect(mips).toHaveLength(Math.log2(t.largura) + 1);
    let comum = { dados: t.dados, width: t.largura, height: t.altura };
    for (let k = 1; k <= 3; k++) {
      comum = reduzirMetade(comum.dados, comum.width, comum.height);
      const lado = BEIRA_LADO >> k;
      for (let y = 0; y < comum.height; y++) {
        const ini = (y * comum.width + lado) * 4, fim = (y + 1) * comum.width * 4;
        expect(Buffer.from(mips[k].dados.subarray(ini, fim)).equals(Buffer.from(comum.dados.subarray(ini, fim)))).toBe(true);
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

  it('nasce ligado (botão JUNCO DE LONGE: NOVO)', () => {
    expect(OTIM.juncoLonge).toBe(true);
  });
});

describe('B40 — a faixa do junco na água', () => {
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
      else if (v.d < FAIXA_JUNCO.alcance) expect(v.m).toBe(1);
    }
    for (let t = 0; t < vs.length; t += 3) {
      expect(Math.max(vs[t].m, vs[t + 1].m, vs[t + 2].m)).toBeGreaterThan(0);
    }
    expect(abrigoJuncoEm(6, 8, 0, { pes, agua })).toBe(0);
  });

  it('cobre a touceira: cada pé na água está dentro da faixa, escura no pé, e ela vai à largura', () => {
    const vs = vertices(faixa);
    for (const p of pes.filter((q) => q.x < 5)) {
      const perto = vs.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) < FAIXA_JUNCO.passo);
      expect(perto.length).toBeGreaterThan(0);
      expect(Math.min(...perto.map((v) => v.d))).toBeLessThan(FAIXA_JUNCO.passo);
      expect(abrigoJuncoEm(p.x, p.z, 0, { pes, agua })).toBeGreaterThan(0.95);
    }
    // Contínua ao longo da beira: de z 6 a 10 a faixa tem vértice com água a cada passo.
    for (let z = 6; z <= 10; z += FAIXA_JUNCO.passo) {
      expect(vs.some((v) => v.z === z && v.m > 0 && v.d < 0.75), `z ${z}`).toBe(true);
    }
    // Sai da touceira para a água até o alcance, e some suave.
    const xMin = Math.min(...vs.filter((v) => v.m > 0).map((v) => v.x));
    expect(4.6 - xMin).toBeGreaterThanOrEqual(FAIXA_JUNCO.largura);
    const meio = abrigoJuncoEm(4.6 - FAIXA_JUNCO.largura / 2, 8, 0, { pes, agua });
    expect(meio).toBeGreaterThan(0.3);
    expect(meio).toBeLessThan(0.7);
    expect(abrigoJuncoEm(4.6 - FAIXA_JUNCO.largura - 0.1, 8, 0, { pes, agua })).toBe(0);
    expect(escuroDaDistancia(0, 1)).toBe(1);
    expect(escuroDaDistancia(1, 1)).toBe(0);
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

  it('nasce ligada, na força A; o botão compara A, B e C', () => {
    expect(OTIM.sombraJunco).toBe(true);
    expect(FAIXAS_JUNCO.map((f) => f.nome)).toEqual(['A', 'B', 'C']);
    expect(FAIXAS_JUNCO[0].largura).toBe(FAIXA_JUNCO.largura);
    // B43: a padrão é força 0,6 e largura 0,9 u.
    expect(FAIXAS_JUNCO[0]).toMatchObject({ forca: 0.6, largura: 0.9 });
    expect(ESTILO_FAIXA_JUNCO.largura).toBe(0.9);
    // A malha cobre a maior largura que o botão compara.
    for (const f of FAIXAS_JUNCO) expect(f.largura).toBeLessThanOrEqual(FAIXA_JUNCO.alcance);
    expect(ESTILO_FAIXA_JUNCO.forca).toBe(FAIXAS_JUNCO[0].forca);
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
  it('R5b: o nível da água do junco atravessa o lote e a repartição por chunk', () => {
    const cartoes: CartaoBeira[] = [
      { x: 2, z: 2, giro: 0, largura: 0.3, altura: 1, tipo: CARTAO_JUNCO, tom: 0.5, nivel: Number.NaN, pende: [0, 0], agua: 0.42 },
      { x: 3, z: 3, giro: 0, largura: 0.3, altura: 0.6, tipo: 1, tom: 0.2, nivel: Number.NaN },
    ];
    const linhas = Array.from({ length: 16 }, () => '#'.repeat(16));
    const campos = prepararCamposGrama(linhas, { origem: [0, 0] });
    const lote = instanciarGrama(campos, superficieJson, { semTeto: true, beira: cartoes });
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
