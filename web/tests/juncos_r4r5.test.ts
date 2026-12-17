import { describe, expect, it } from 'vitest';
import {
  BEIRA_LADO, JUNCO_LONGE, hastesDeLonge, mipsDaBeira, reduzirMetade, texturaBeira,
} from '../src/grama_textura';
import { SOMBRA_JUNCO, geometriaSombraJunco } from '../src/grama_view';
import { JUNCO_ENTERRA } from '../src/sim/mapa/beira_plantas';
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

describe('R5 — a sombra do facho de junco', () => {
  /** Uma instância: base (x, y, z), largura no eixo x local, tipo. */
  const lote = (inst: { x: number; y: number; z: number; l: number; tipo: number }[]) => {
    const m = new Float32Array(inst.length * 16);
    const tons = new Float32Array(inst.length * 3);
    inst.forEach((p, i) => {
      const o = i * 16;
      m[o] = p.l;
      m[o + 5] = 1.3;
      m[o + 10] = p.l;
      m[o + 15] = 1;
      m[o + 12] = p.x;
      m[o + 13] = p.y;
      m[o + 14] = p.z;
      tons[i * 3] = p.tipo;
    });
    return { m, tons, n: inst.length };
  };

  it('uma mancha por plano de junco, nenhuma para os outros tipos', () => {
    const { m, tons, n } = lote([
      { x: 1, y: 0.5, z: 2, l: 0.5, tipo: 0 },
      { x: 3, y: 0.5, z: 2, l: 0.6, tipo: 1 },
      { x: 5, y: 0.2, z: 4, l: 0.4, tipo: 0 },
      { x: 6, y: 0.2, z: 4, l: 1, tipo: 2 },
    ]);
    const g = geometriaSombraJunco(m, tons, n);
    expect(g).not.toBeNull();
    expect(g!.instanceCount).toBe(2);
    const s = g!.getAttribute('aSombra').array;
    expect(s[0]).toBeCloseTo(1);
    expect(s[1]).toBeCloseTo(0.5 + JUNCO_ENTERRA + SOMBRA_JUNCO.sobe);
    expect(s[4]).toBeCloseTo(5);
    const e = g!.getAttribute('aEixo').array;
    expect([e[0], e[1]]).toEqual([1, 0]);
    expect(e[2]).toBeCloseTo(0.5 * SOMBRA_JUNCO.raioAo);
    expect(e[3]).toBeCloseTo(0.5 * SOMBRA_JUNCO.raioAtraves);
    expect(g!.boundingSphere!.radius).toBeGreaterThan(2);
  });

  it('sem junco não há malha', () => {
    const { m, tons, n } = lote([{ x: 0, y: 0, z: 0, l: 1, tipo: 1 }]);
    expect(geometriaSombraJunco(m, tons, n)).toBeNull();
    expect(geometriaSombraJunco(new Float32Array(0), new Float32Array(0), 0)).toBeNull();
  });

  it('é leve e nasce ligada (botão SOMBRA DO JUNCO: ON)', () => {
    expect(SOMBRA_JUNCO.forca).toBeLessThanOrEqual(0.5);
    expect(OTIM.sombraJunco).toBe(true);
  });
});
