import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { desfolhaGradual } from '../src/sim/folhagem';
import { PERFIS } from '../src/qualidade';
import { atributoT3, maiorBillboard, validarFloraT3 } from '../src/copa_t3_view';
import { makeGeometry } from '../src/world';

const t3 = JSON.parse(readFileSync('public/data/flora_t3.json', 'utf8'));
// As copas em cartões têm arquivo próprio (fim das copas de reserva).
const estilo = JSON.parse(readFileSync('public/data/flora_estilo_copas.json', 'utf8'));

describe('T3 — folhagem E', () => {
  it('desfolha gradual: brota no começo da primavera, cheia no verão, cai aos poucos no outono, nua no inverno', () => {
    // Operador (2026-12-14): a brotação volta a 0–0,08; o jogo novo nasce depois dela.
    expect(desfolhaGradual(0)).toBe(1);
    expect(desfolhaGradual(0.04)).toBeGreaterThan(0.3);
    expect(desfolhaGradual(0.04)).toBeLessThan(0.7);
    expect(desfolhaGradual(0.08)).toBe(0);
    expect(desfolhaGradual(0.1)).toBe(0);
    expect(desfolhaGradual(0.9)).toBe(1);
    expect(desfolhaGradual(0.99)).toBe(1);
    expect(desfolhaGradual(0.4)).toBe(0);
    let antes = 0;
    for (let f = 0.5; f < 0.75; f += 0.01) {
      const q = desfolhaGradual(f);
      expect(q).toBeGreaterThanOrEqual(antes);
      antes = q;
    }
    // Aos poucos: no meio do outono a copa está pela metade, não de uma vez.
    expect(desfolhaGradual(0.63)).toBeGreaterThan(0.3);
    expect(desfolhaGradual(0.63)).toBeLessThan(0.7);
    expect(desfolhaGradual(0.8)).toBe(1);
    expect(desfolhaGradual(Number.NaN)).toBe(0);
  });

  it('só alta e média usam a copa T3; a baixa fica com as copas do estilo', () => {
    expect(PERFIS.alta.folhagemT3).toBe(true);
    expect(PERFIS.media.folhagemT3).toBe(true);
    expect(PERFIS.baixa.folhagemT3).toBe(false);
  });

  it('o asset vale e cobre todas as copas do estilo, dentro do orçamento de triângulos (T3b)', () => {
    const copas = validarFloraT3(t3);
    const doEstilo = Object.keys(estilo.meshes).filter((n) => n.startsWith('Folhas_')).sort();
    expect(Object.keys(copas).sort()).toEqual(doEstilo);
    let antes = 0;
    let depois = 0;
    for (const n of doEstilo) {
      antes += estilo.meshes[n].tri;
      depois += copas[n].tri;
      expect(maiorBillboard(copas[n])).toBeGreaterThan(0.5);
    }
    // T3b: 3 cartões menores por folha de fora e ~2× billboards — até 2,5× as copas do estilo.
    expect(depois).toBeLessThan(antes * 2.5);
    expect(() => validarFloraT3({ meshes: { Folhas_X_0: { v: [0, 0, 0], c: ['#000000'], n: [], uv: [], b: [] } } })).toThrow();
  });

  it('os atributos T3 seguem a troca de winding do makeGeometry', () => {
    const m = t3.meshes.Folhas_Tilia_0;
    const geo = makeGeometry({ v: m.v.slice(), n: m.n.slice(), c: m.c.slice(), i: [], tri: m.tri });
    const pos = geo.getAttribute('position');
    const b = atributoT3(m.b, 4);
    // O vértice 1 do primeiro triângulo é o 2 do asset, nos dois atributos.
    expect(pos.getX(1)).toBeCloseTo(m.v[6]);
    expect(b.getW(1)).toBeCloseTo(m.b[11]);
    expect(atributoT3(m.uv, 2).getX(2)).toBeCloseTo(m.uv[2]);
  });

  it('os patches acham as âncoras nos shaders do three', () => {
    expect(THREE.ShaderLib.lambert.vertexShader).toContain('#include <project_vertex>');
    expect(THREE.ShaderLib.lambert.fragmentShader).toContain('#include <alphamap_fragment>');
    expect(THREE.ShaderLib.lambert.fragmentShader).toContain('#include <normal_fragment_maps>');
    // O recorte vem depois da cor (paleta e neve) para o desenho não sumir no outono.
    const f = THREE.ShaderLib.lambert.fragmentShader;
    expect(f.indexOf('#include <color_fragment>')).toBeLessThan(f.indexOf('#include <alphamap_fragment>'));
    expect(THREE.ShaderLib.depth.vertexShader).toContain('#include <project_vertex>');
    expect(THREE.ShaderLib.depth.fragmentShader).toContain('void main() {');
  });
});
