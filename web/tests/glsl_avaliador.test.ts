import { describe, expect, it } from 'vitest';
import { Glsl, type Valor, conferir, trecho } from './apoio/glsl';

/** O avaliador de GLSL (`apoio/glsl.ts`) contra resultados sabidos: sem isto, um erro dele aprovaria o jogo. */

const conta = (expr: string, tipo = 'float'): Valor => new Glsl(`${tipo} alvo() { return ${expr}; }`).funcao<Valor>('alvo')();

describe('o avaliador de GLSL', () => {
  it.each<[string, string, Valor]>([
    ['1.0 - 2.0 - 3.0', 'float', -4],
    ['1.0 + 2.0 * 3.0', 'float', 7],
    ['7 / 2', 'int', 3],
    ['-7 / 2', 'int', -3],
    ['3u - 5u', 'uint', 4294967294],
    ['mod(-0.25, 1.0)', 'float', 0.75],
    ['smoothstep(0.0, 2.0, 0.5)', 'float', 0.15625],
    ['smoothstep(2.0, 0.0, 0.5)', 'float', 0.84375],
    ['step(0.5, 0.5)', 'float', 1],
    ['mix(vec2(0.0, 4.0), vec2(2.0), 0.5)', 'vec2', [1, 3]],
    ['vec4(1.0, 2.0, 3.0, 4.0).wzyx.xy', 'vec2', [4, 3]],
    ['cross(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0))', 'vec3', [0, 0, 1]],
    // Matriz por colunas: a segunda coluna é (3, 4).
    ['mat2(1.0, 2.0, 3.0, 4.0) * vec2(0.0, 1.0)', 'vec2', [3, 4]],
    ['vec2(0.0, 1.0) * mat2(1.0, 2.0, 3.0, 4.0)', 'vec2', [2, 4]],
    ['length(vec2(3.0, 4.0))', 'float', 5],
  ])('%s', (expr, tipo, vale) => {
    expect(conta(expr, tipo)).toEqual(vale);
  });

  it('laço, alvo por componente, sombra de nome e parâmetro de saída', () => {
    const g = new Glsl(`
      void soma(inout vec2 v, out float t) { v.y += 1.0; t = v.x + v.y; }
      vec3 alvo(float a) {
        vec2 v = vec2(a, 0.0);
        float t;
        for (int i = 0; i < 3; i++) { if (i == 1) continue; float a = a * 2.0; v.x += a; }
        soma(v, t);
        return vec3(v, t);
      }`);
    expect(g.funcao<number[]>('alvo')(1)).toEqual([5, 1, 6]);
  });

  it('`x++` vale o número de antes; variável sem valor vira NaN; `#define` do texto liga o `#ifdef`', () => {
    expect(new Glsl('vec2 alvo() { float x = 1.0; float y = x++; return vec2(x, y); }').funcao<number[]>('alvo')()).toEqual([2, 1]);
    expect(new Glsl('float alvo() { float x; return x; }').funcao('alvo')()).toBeNaN();
    expect(new Glsl('#define A\n#ifdef A\nfloat alvo() { return 1.0; }\n#endif').funcao('alvo')()).toBe(1);
  });

  it('as contas saem em float32, não em float64', () => {
    expect(conta('16777216.0 + 1.0')).toBe(16777216);
  });

  it.each([
    ['float alvo() { return 1; }', 'int onde pede float'],
    ['float alvo() { return 1.0 + 1; }', 'float + int'],
    ['float alvo() { return naoExiste; }', 'nome desconhecido'],
    ['float alvo() { return naoExiste(1.0); }', 'não há'],
    ['float alvo() { return vec2(1.0).z; }', '.z'],
    ['uniform float u; float alvo() { return u; }', 'sem valor'],
    ['uint alvo() { return -1u; }', 'em uint'],
    ['#ifdef A\n#elif B\n#endif\nfloat alvo() { return 1.0; }', 'não é avaliado'],
    ['#if QUALQUER > 1\n#endif\nfloat alvo() { return 1.0; }', 'não é avaliado'],
  ])('recusa em vez de dar número errado: %s', (fonte, erro) => {
    expect(() => new Glsl(fonte).funcao('alvo')()).toThrow(erro);
  });

  it('matriz com número e soma de matrizes vão coluna a coluna', () => {
    const g = new Glsl('mat2 mistura(mat2 a, mat2 b, float t) { return a * (1.0 - t) + b * t; }');
    expect(g.funcao<number[][]>('mistura')([[1, 2], [3, 4]], [[5, 6], [7, 8]], 0.5)).toEqual([[3, 4], [5, 6]]);
  });

  it('`#ifdef` segue os nomes dados', () => {
    const fonte = '#ifdef A\nfloat alvo() { return 1.0; }\n#else\nfloat alvo() { return 2.0; }\n#endif';
    expect([new Glsl(fonte, ['A']).funcao('alvo')(), new Glsl(fonte).funcao('alvo')()]).toEqual([1, 2]);
  });

  it('a âncora do trecho aparece uma vez só', () => {
    expect(trecho('a b c', 'b', 'c')).toBe('b ');
    expect(() => trecho('b b c', 'b', 'c')).toThrow('uma vez');
    expect(() => trecho('a b', 'b', 'c')).toThrow('não achei');
  });

  it('`conferir` reprova o desvio maior que a folga, o NaN e a conta que não varia', () => {
    const xs: [number][] = [[0], [1], [2], [3]];
    conferir(xs, (x) => x, (x) => x + 1e-4, 1e-3);
    expect(() => conferir(xs, (x) => x, (x) => x + 1e-2, 1e-3)).toThrow('GLSL');
    expect(() => conferir(xs, (x) => (x === 2 ? NaN : x), (x) => x, 1e-3)).toThrow();
    expect(() => conferir(xs, (_x) => 0, (_x) => 0, 1e-3)).toThrow('não varia');
  });
});
