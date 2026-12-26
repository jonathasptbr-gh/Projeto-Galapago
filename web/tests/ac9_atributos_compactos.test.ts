import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { makeGeometry } from '../src/world';
import { atributoPendulo } from '../src/pendulo_view';
import { atributoFronde } from '../src/flora_vento';
import { atributoT3 } from '../src/copa_t3_view';
import { malhasDeCaidos } from '../src/sim/caidos_malha';
import { geometriaBeira, geometriaCartao, geometriaCerdas, geometriaFlor } from '../src/grama_view';
import { bytesPorVertice, compactarGeometria as compactar, compactarSolto as compactarUm } from '../src/atributos_compactos';
import { compactarVertices, gemeaDeSombra } from '../src/sombra_indexada';
import { lerT3 } from './apoio/flora';

/*
 * AC9: bytes por vértice antes (tudo Float32) × depois (compactos), por tipo
 * de malha, e o erro da quantização. Os números entram no relatório.
 */

interface Malha {
  v: number[];
  n?: number[];
  c: string[];
  p?: number[];
  uv?: number[];
  b?: number[];
  fr?: number[];
  frondes?: number[][];
  pivo?: number[];
}
const ler = (arq: string): Record<string, Malha> => {
  const j = JSON.parse(readFileSync(join(__dirname, '../public/data', arq), 'utf8')) as { meshes?: Record<string, Malha> };
  return (j.meshes ?? j) as Record<string, Malha>;
};

/** O jogo sempre compacta; `ligado` falso deixa o Float32, para comparar. */
const compactarGeometria = (g: THREE.BufferGeometry, ligado: boolean): THREE.BufferGeometry => (ligado ? compactar(g) : g);
const compactarSolto = (n: string, a: THREE.BufferAttribute, ligado: boolean): THREE.BufferAttribute => (ligado ? compactarUm(n, a) : a);

/** A geometria como a flora monta (`flora_detalhada`), com ou sem a compactação. */
function geoFlora(m: Malha, ligado: boolean, opc: { fronde?: boolean; t3?: boolean } = {}): THREE.BufferGeometry {
  const geo = makeGeometry({ v: m.v.slice(), n: m.n?.slice() ?? [], c: m.c.slice(), i: [], tri: m.c.length / 3 });
  if (m.p) geo.setAttribute('aPendulo', atributoPendulo(m.p));
  if (opc.fronde) geo.setAttribute('aFronde', atributoFronde(m as never));
  compactarGeometria(geo, ligado);
  if (opc.t3 && m.uv && m.b) {
    geo.setAttribute('aUvT3', compactarSolto('aUvT3', atributoT3(m.uv, 2), ligado));
    geo.setAttribute('aT3', compactarSolto('aT3', atributoT3(m.b, 4), ligado));
  }
  return geo;
}

const flora = ler('flora.json');
const estilo = ler('flora_estilo.json');
const t3 = lerT3().meshes;
const caidos = malhasDeCaidos() as unknown as Record<string, Malha>;

const TIPOS: Array<[string, (ligado: boolean) => THREE.BufferGeometry]> = [
  ['tronco', (l) => geoFlora(flora.Troncos_Betula_0, l)],
  ['samambaia', (l) => geoFlora(estilo.Samambaias_0, l, { fronde: true })],
  ['arbusto F2', (l) => geoFlora(estilo.F2_Amora_0, l, { fronde: true })],
  ['copa T3', (l) => geoFlora(t3.Folhas_Betula_0, l, { t3: true })],
  ['copa T3 salgueiro', (l) => geoFlora(t3.Folhas_Salgueiro_0, l, { t3: true })],
  ['caída R6', (l) => geoFlora(Object.values(caidos)[0], l)],
  ['grama cartão', (l) => compactarGeometria(geometriaCartao(), l)],
  ['grama cerdas', (l) => compactarGeometria(geometriaCerdas(0.02), l)],
  ['grama flor', (l) => compactarGeometria(geometriaFlor(), l)],
  ['grama beira', (l) => compactarGeometria(geometriaBeira(), l)],
];

describe('AC9 — atributos de vértice compactos', () => {
  it('bytes por vértice caem ≥ 45 % em todo tipo (flora ≥ 50 %)', () => {
    const linhas: string[] = [];
    for (const [nome, fazer] of TIPOS) {
      const antes = bytesPorVertice(fazer(false));
      const depois = bytesPorVertice(fazer(true));
      linhas.push(`${nome}: ${antes} → ${depois} B (−${Math.round((1 - depois / antes) * 100)} %)`);
      expect(depois / antes, nome).toBeLessThanOrEqual(nome.startsWith('grama') ? 0.55 : 0.5);
    }
    console.log(`[AC9] bytes por vértice\n${linhas.join('\n')}`);
  });

  it('números fixos (teto): tronco 36 → 12, copa T3 60 → 24, salgueiro 72 → 30, grama cerdas 44 → 19', () => {
    const b = (k: string, l: boolean): number => bytesPorVertice(TIPOS.find(([n]) => n === k)![1](l));
    expect([b('tronco', false), b('tronco', true)]).toEqual([36, 12]);
    expect([b('copa T3', false), b('copa T3', true)]).toEqual([60, 24]);
    expect([b('copa T3 salgueiro', false), b('copa T3 salgueiro', true)]).toEqual([72, 30]);
    expect([b('grama cerdas', false), b('grama cerdas', true)]).toEqual([44, 19]);
  });

  it('erro: posição ≤ 0,004 u (meio degrau do f16 até 16 u), normal ≤ 1/127, cor ≤ 1/510, uv ≤ 1/131070', () => {
    for (const [nome, fazer] of TIPOS) {
      const f = fazer(false), q = fazer(true);
      for (const [attr, tol] of [['position', 0.0040], ['normal', 0.5 / 127 + 1e-6], ['color', 0.5 / 255 + 1e-6], ['uv', 0.5 / 65535 + 1e-7], ['aUvT3', 0.5 / 65535 + 1e-7]] as const) {
        const a = f.getAttribute(attr), b = q.getAttribute(attr);
        if (!a || !b) continue;
        let pior = 0;
        // getX..getW (o f16 só converte nesses; o getComponent devolve o Uint16 cru).
        const comp = (x: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, c: number): number =>
          [x.getX(i), x.getY(i), x.getZ(i), x.getW(i)][c];
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) pior = Math.max(pior, Math.abs(comp(a, i, c) - comp(b, i, c)));
        // A normal sai do int8 sem renormalizar; o Lambert normaliza no shader.
        expect(pior, `${nome}.${attr}`).toBeLessThanOrEqual(attr === 'normal' ? 0.5 / 127 * 1.0001 : tol);
      }
    }
  });

  it('o zero do billboard (aT3.z = 0, vértice de tufo sem lado) continua zero, e a esfera vem do Float32', () => {
    const q = geoFlora(t3.Folhas_Betula_0, true, { t3: true });
    const f = geoFlora(t3.Folhas_Betula_0, false, { t3: true });
    const aq = q.getAttribute('aT3'), af = f.getAttribute('aT3');
    for (let i = 0; i < af.count; i++) if (af.getZ(i) === 0) expect(aq.getZ(i)).toBe(0);
    expect(q.boundingSphere!.radius).toBeCloseTo(f.boundingSphere!.radius, 6);
  });

  it('com a chave desligada nada muda (tudo Float32)', () => {
    const g = geoFlora(t3.Folhas_Betula_0, false, { t3: true });
    for (const nome of Object.keys(g.attributes)) expect(g.attributes[nome].array, nome).toBeInstanceOf(Float32Array);
  });

  it('a gêmea indexada da sombra aceita os compactos e guarda o tipo', () => {
    const g = geoFlora(flora.Troncos_Betula_0, true);
    const gemea = gemeaDeSombra(g, ['position']);
    expect(gemea).not.toBeNull();
    const pos = gemea!.getAttribute('position') as THREE.BufferAttribute;
    expect((pos as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute).toBe(true);
    // Cada vértice de antes lê o mesmo número pela gêmea.
    const idx = gemea!.index!;
    const orig = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < orig.count; i++) for (let c = 0; c < 3; c++) {
      expect((pos.array as Uint16Array)[idx.getX(i) * 3 + c]).toBe((orig.array as Uint16Array)[i * 3 + c]);
    }
    const c = compactarVertices([new Int8Array([1, 2, 1, 2, -3, 4])], [2], 3);
    expect(c.unicos).toBe(2);
    expect(c.atributos[0]).toBeInstanceOf(Int8Array);
  });
});
