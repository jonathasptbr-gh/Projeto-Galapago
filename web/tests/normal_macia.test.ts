import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { amaciarNormais, type PecaFacetada } from '../src/sim/normal_macia';
import { amaciarCorpo } from '../src/criatura_estilo';
import { carregarLobo } from '../src/world_gen';

/** Um tubo de `lados` faces, sem tampa, em triângulos soltos de normal plana; `avesso` troca o sentido dos triângulos. */
function tubo(lados: number, avesso = false): { posicao: Float32Array; normal: Float32Array } {
  const p: number[] = [], n: number[] = [];
  for (let i = 0; i < lados; i++) {
    const [a, b, m] = [i, i + 1, i + 0.5].map((k) => (k / lados) * Math.PI * 2);
    const q = (t: number, y: number) => [Math.cos(t), y, Math.sin(t)];
    const tris = [[q(a, 0), q(b, 0), q(a, 1)], [q(b, 0), q(b, 1), q(a, 1)]];
    for (const t of tris) for (const v of avesso ? [t[0], t[2], t[1]] : t) { p.push(...v); n.push(Math.cos(m), 0, Math.sin(m)); }
  }
  return { posicao: new Float32Array(p), normal: new Float32Array(n) };
}
/** O maior desvio entre a normal e o raio do tubo. */
const desvioDoRaio = ({ posicao: p, normal: n }: { posicao: ArrayLike<number>; normal: Float32Array }): number => {
  let pior = 0;
  for (let i = 0; i < n.length; i += 3) pior = Math.max(pior, Math.hypot(n[i] - p[i], n[i + 1], n[i + 2] - p[i + 2]));
  return pior;
};

describe('normal macia', () => {
  it('a dobra aberta vira superfície redonda; a mais fechada que o ângulo fica como era', () => {
    const redondo = tubo(8), quina = tubo(8), plana = quina.normal.slice(), forma = redondo.posicao.slice();
    expect(desvioDoRaio(redondo)).toBeGreaterThan(0.3);
    amaciarNormais([redondo], 50);
    // Num canto entram dois triângulos de um lado e um do outro: a média pende um pouco, nunca até a face.
    expect(desvioDoRaio(redondo)).toBeLessThan(0.14);
    expect(redondo.posicao).toEqual(forma);
    for (let i = 0; i < redondo.normal.length; i += 3) expect(Math.hypot(...redondo.normal.subarray(i, i + 3))).toBeCloseTo(1, 5);
    amaciarNormais([quina], 40);
    quina.normal.forEach((x, i) => expect(x).toBeCloseTo(plana[i], 6));
  });

  it('o sentido do triângulo não vira a luz', () => {
    const t = tubo(8, true);
    amaciarNormais([t], 50);
    expect(desvioDoRaio(t)).toBeLessThan(0.14);
  });

  it('a face grande puxa a normal mais que a pequena', () => {
    // Duas faces em dobra de 40° na mesma aresta: a de z tem 9 vezes a área da outra.
    const c = Math.cos((40 * Math.PI) / 180), s = Math.sin((40 * Math.PI) / 180);
    const posicao = new Float32Array([0, 0, 0, 1, 0, 0, 0, 9, 0, 0, 0, 0, 1, 0, 0, 0, -c, -s]);
    const normal = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -s, c, 0, -s, c, 0, -s, c]);
    amaciarNormais([{ posicao, normal }], 50);
    const t = Math.hypot(s, 9 + c);
    expect(normal[1]).toBeCloseTo(-s / t, 5);
    expect(normal[2]).toBeCloseTo((9 + c) / t, 5);
  });

  it('duas peças que se encostam valem como uma, com índice ou sem', () => {
    const inteiro = tubo(8), cortado = tubo(8), meio = cortado.normal.length / 2;
    const metades: PecaFacetada[] = [0, 1].map((k) => ({
      posicao: cortado.posicao.slice(k * meio, (k + 1) * meio), normal: cortado.normal.slice(k * meio, (k + 1) * meio),
      ...(k ? { indice: Uint16Array.from({ length: meio / 3 }, (_, i) => i) } : {}),
    }));
    amaciarNormais([inteiro], 50);
    amaciarNormais(metades, 50);
    expect(new Float32Array([...metades[0].normal, ...metades[1].normal])).toEqual(inteiro.normal);
  });
});

describe('o corpo do lobo', () => {
  const bytes = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  const ler = (): Promise<GLTF> => new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const malhas = (r: THREE.Object3D): THREE.Mesh[] => {
    const l: THREE.Mesh[] = [];
    r.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); });
    return l;
  };
  /** Das arestas que duas faces dividem, em que fração a luz salta de uma à outra; `emenda`: só entre duas malhas. */
  function placas(ms: THREE.Mesh[], emenda = false): number {
    const vistas = new Map<string, number[][]>();
    for (const [q, { geometry: g }] of ms.entries()) {
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.index!;
      const c = (v: number, a = p) => [a.getX(v), a.getY(v), a.getZ(v)];
      for (let t = 0; t < ix.count; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [i, j] = [ix.getX(t + a), ix.getX(t + b)].sort((x, y) => (c(x).join() < c(y).join() ? -1 : 1));
        const k = `${c(i).join()}|${c(j).join()}`;
        vistas.set(k, [...(vistas.get(k) ?? []), [q, ...c(i, n), ...c(j, n)]]);
      }
    }
    const pares = [...vistas.values()].filter((v) => v.length === 2 && (!emenda || v[0][0] !== v[1][0]));
    return pares.filter(([a, b]) => a.some((x, i) => i > 0 && Math.abs(x - b[i]) > 0.02)).length / pares.length;
  }

  it('perde a maior parte das placas, guarda a quina das dobras fechadas e não muda forma nem triângulo', async () => {
    const { scene } = await ler(), ms = malhas(scene);
    const antes = ms.map((m) => ({ g: m.geometry, p: m.geometry.getAttribute('position').array.slice(), i: m.geometry.index!.array.slice() }));
    const facetado = placas(ms);
    expect(facetado).toBeGreaterThan(0.6);
    amaciarCorpo(scene);
    const depois = placas(ms);
    expect(depois).toBeLessThan(0.3);
    expect(depois).toBeGreaterThan(0.2);
    expect(placas(ms, true)).toBeLessThan(0.6);
    ms.forEach((m, k) => {
      expect(m.geometry).toBe(antes[k].g);
      expect(m.geometry.getAttribute('position').array).toEqual(antes[k].p);
      expect(m.geometry.index!.array).toEqual(antes[k].i);
    });
  });

  it('o lobo do jogo chega à cena já macio, uma vez só', async () => {
    const lido = await ler(), uma = await ler();
    amaciarCorpo(uma.scene);
    const carga = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(lido);
    try {
      const { wolf } = await carregarLobo(new THREE.Scene(), 0, 0, 0);
      const normais = (r: THREE.Object3D) => malhas(r).map((m) => m.geometry.getAttribute('normal').array);
      expect(normais(wolf.root)).toEqual(normais(uma.scene));
    } finally { carga.mockRestore(); }
  });
});
