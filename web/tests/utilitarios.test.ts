import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { encadearRemendo, remendar } from '../src/remendo';
import {
  fracao, mesclar, numero, numerosDe, positivo, registro, secao, taxa, texto, triplo, triploAparado,
} from '../src/sim/cfg';
import { hexParaRgb, hexParaRgb01, misturarHex, rgbParaHex } from '../src/sim/cor';
import { percentilOrdenado } from '../src/sim/estatistica';
import { RegistroPorLugar } from '../src/sim/registro_lugar';
import { clamp01Seguro, sorteio } from '../src/sim/rng';

describe('leitores de cfg', () => {
  it('lixo cai na reserva; cada leitor trata a faixa do seu jeito', () => {
    for (const lixo of [undefined, null, '1', NaN, Infinity, [], {}]) {
      for (const ler of [numero, positivo, taxa, fracao]) expect(ler(lixo, 0.25)).toBe(0.25);
    }
    expect([positivo(0, 2), taxa(0, 2), numero(-3, 2), positivo(-3, 2), taxa(-3, 2)]).toEqual([2, 0, -3, 2, 2]);
    expect([fracao(5, 0.2), fracao(-5, 0.2)]).toEqual([1, 0]);
    expect(triplo([3, 'x', -1], [0, 0.5, 0])).toEqual([3, 0.5, -1]);
    expect(triploAparado([3, 'x', -1], [0, 0.5, 0])).toEqual([1, 0.5, 0]);
    expect(triplo([1, 2], [7, 8, 9])).toEqual([7, 8, 9]);
    expect(registro([1])).toBeNull();
    expect(secao({ a: [1] }, 'a')).toEqual({});
    expect([texto('a', 'b'), texto('', 'b'), texto(3, 'b')]).toEqual(['a', 'b', 'b']);
  });

  it('numerosDe tem a forma do padrão, e o que não é número vale o dele', () => {
    const padrao = { a: { x: 1, y: 2 }, b: { z: 3 } };
    expect(numerosDe({ a: { x: 0, y: '5', w: 9 }, b: 4, c: {} }, padrao)).toEqual({ a: { x: 0, y: 2 }, b: { z: 3 } });
    expect(numerosDe(undefined, padrao)).toEqual(padrao);
    expect(numerosDe(undefined, padrao).a).not.toBe(padrao.a);
  });

  it('mesclar é por seção, sobrescreve o que não é dicionário e não toca nos dois lados', () => {
    const base = { a: { x: 1, y: [1, 2] }, b: 2 };
    const sobre = { a: { x: 9 }, b: { z: 1 }, c: 3 };
    const antes = JSON.stringify([base, sobre]);
    const m = mesclar(base, sobre);
    expect(m).toEqual({ a: { x: 9, y: [1, 2] }, b: { z: 1 }, c: 3 });
    ((m.a as { y: number[] }).y)[0] = 50;
    expect(JSON.stringify([base, sobre])).toBe(antes);
    expect(mesclar(base, 'lixo')).toEqual(base);
  });
});

describe('contas comuns', () => {
  it('cor: ida e volta, mistura aparada', () => {
    expect(rgbParaHex(hexParaRgb('#0a80ff'))).toBe('#0a80ff');
    expect(hexParaRgb01('#ff0033')).toEqual([1, 0, 0.2]);
    expect([misturarHex('#000000', '#ff8040', 0.5), misturarHex('#000000', '#ff8040', 9)]).toEqual(['#804020', '#ff8040']);
  });

  it('percentil por posto; vazio devolve o que se pede', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect([0, 50, 95, 99, 100, 300].map((p) => percentilOrdenado(v, p))).toEqual([1, 50, 95, 99, 100, 100]);
    expect(percentilOrdenado([], 50)).toBe(0);
    expect(percentilOrdenado([], 50, NaN)).toBeNaN();
  });

  it('sorteio: a sequência gravada (texturas, grama e malhas nascem dela)', () => {
    const r = sorteio(42);
    expect([r(), r(), r()].map((x) => Math.round(x * 4294967296))).toEqual([1083814273, 378494188, 2479403867]);
    expect([clamp01Seguro(NaN), clamp01Seguro(-1), clamp01Seguro(2), clamp01Seguro(0.3)]).toEqual([0, 0, 1, 0.3]);
  });

  it('registro por lugar: mesma semente em outro lugar é outro; no teto recomeça vazio', () => {
    class R extends RegistroPorLugar<number> {
      marcar(s: number, x: number, z: number, v: number): void { this.guardar(s, x, z, v); }
      ler(s: number, x: number, z: number): number | undefined { return this.buscar(s, x, z); }
    }
    const r = new R(3);
    r.marcar(1, 0, 0, 5);
    r.marcar(1, 4, 0, 6);
    r.marcar(1, 0.01, 0, 7);
    expect([r.tamanho, r.ler(1, 0, 0), r.ler(1, 4, 0), r.ler(1, 2, 0), r.ler(2, 0, 0)]).toEqual([2, 7, 6, undefined, undefined]);
    const v = r.versao;
    r.esquecer(1, 4, 0);
    r.esquecer(1, 4, 0);
    expect([r.tamanho, r.versao]).toEqual([1, v + 1]);
    r.marcar(2, 0, 0, 1);
    r.marcar(3, 0, 0, 1);
    r.marcar(4, 0, 0, 1);
    expect([r.tamanho, r.ler(1, 0, 0), r.ler(4, 0, 0)]).toEqual([1, undefined, 1]);
  });
});

describe('remendo de shader encadeado', () => {
  const compilar = (mat: THREE.Material) => {
    const shader = { uniforms: {}, vertexShader: 'V #a', fragmentShader: 'F #b' };
    mat.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    return shader;
  };

  it('o de antes roda primeiro, as peças entram por cima e a chave acumula', () => {
    const u = { uX: { value: 1 } };
    const mat = new THREE.MeshLambertMaterial();
    const nua = mat.customProgramCacheKey();
    encadearRemendo(mat, 'um', (s) => remendar(s, { verticeDecl: 'D1 ', vertice: [['#a', '#a +1']] }));
    encadearRemendo(mat, 'dois', (s) => remendar(s, { uniforms: u, vertice: [['#a', '#a +2']], fragmentoDecl: 'E ', fragmento: [['#b', 'b2']] }));
    const s = compilar(mat);
    expect(s).toEqual({ uniforms: u, vertexShader: 'D1 V #a +2 +1', fragmentShader: 'E F b2' });
    expect((s.uniforms as typeof u).uX).toBe(u.uX);
    expect(mat.customProgramCacheKey()).toBe(`${nua}|um|dois`);
  });

  it('dois materiais com remendo cru diferente por baixo não dividem a chave', () => {
    const a = new THREE.MeshLambertMaterial(), b = new THREE.MeshLambertMaterial();
    a.onBeforeCompile = (s) => { s.vertexShader += 'a'; };
    b.onBeforeCompile = (s) => { s.vertexShader += 'b'; };
    for (const m of [a, b]) encadearRemendo(m, 'x', () => {});
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
  });
});
