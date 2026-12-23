import { afterEach, describe, expect, it } from 'vitest';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { BEIRA_VIVA_GLSL } from '../src/beira_viva_view';
import { OTIM } from '../src/otim';
import { contornoAntigoEm, type Capsula } from '../src/sim/agua_esteira';
import { MAX_EPICENTROS_AGUA, RASTRO_ARRASTO, pesoTangenciaRastro, velocidadeOndaRastro, vidaRastro } from '../src/sim/agua_fluidez';
import { beiraAnda, beiraHash, beiraRuido, deslocamentoDaBeira, formaMicro, ondulacaoEm } from '../src/sim/beira_viva';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';
import { Glsl, conferir, grade, trecho } from './apoio/glsl';

/** LR2 — as contas da água repetidas em TypeScript contra o texto que o jogo manda à GPU. */

const PONTOS = [-37.3, -3, -0.4, 0, 0.75, 12.6, 40];
const daAgua = (): string => compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA).fragmentShader;
/** As declarações e as funções do fragmento da água, com `funcao` no fim. */
const agua = (frag: string, funcao: string): Glsl =>
  new Glsl(`${trecho(frag, '#include <common>', '#include <color_fragment>')}\n${funcao}`, ['BEIRA_VIVA']);

describe('beira viva: a margem que anda', () => {
  const g = new Glsl(BEIRA_VIVA_GLSL).por({ uBeiraOnda: 1 });

  it('o hash e o ruído da água', () => {
    conferir(grade([-1048576, -40, -1, -0.5, 0, 0.9, 7, 1e5], [-33, 0, 2.5, 1e6]), (x, z) => g.funcao('aguaHash')([x, z]), (x, z) => beiraHash(Math.floor(x), Math.floor(z)), 0);
    conferir(grade(PONTOS, PONTOS), (x, z) => g.funcao('aguaRuido')([x, z]), beiraRuido, 1e-5);
  });

  it('a forma do micro-relevo, do grão largo ao fino', () => {
    conferir(grade(PONTOS, PONTOS, [-1, 0, 0.3, 1, 2]), (x, z, grao) => g.funcao('beiraForma')([x, z], grao), formaMicro, 6e-5);
  });

  it('a ondulação: a água parada, a corredeira, o par encolhido e o fator zero', () => {
    const ondas = [[1, 0], [-0.6, 0.8], [0.3, -0.3], [0.1, 0.1], [0, 0]].flatMap((o) => [-1, 0, 0.4, 1, 3].map((r) => [...o, r]));
    conferir(grade([-37.3, 0.75, 12.6], [-3, 40], [0, 1.7, 33], [-1, 0, 0.35, 1], ondas),
      (x, z, t, fator, o) => g.funcao('beiraOndulacao')([x, z], o, t, fator),
      (x, z, t, fator, [c, s, ritmo]) => ondulacaoEm(x, z, t, fator, { c, s, ritmo }), 1e-6);
  });

  it('o tanto que a linha anda, com os dois tetos e o piso da inclinação', () => {
    conferir(grade([-1, -0.03, -0.016, 0, 0.01, 0.032, 0.05, 1], [-1, 0, 0.08, 0.1, 0.5]), g.funcao('beiraAnda'), beiraAnda, 1e-6);
  });

  it('o deslocamento da linha que a lâmina desenha', () => {
    const frag = daAgua();
    const desenho = agua(frag, `float alvo() {${trecho(frag, 'float bvMicro =', '// Água adentro')} return bvAnda; }`).por({ uBeiraOnda: 1 });
    conferir(grade([-37.3, 0.75, 12.6], [-3, 40], [0, 1.7, 33], [0.05, 0.1, 0.6], [0, 0.4, 1], [0.008, 0.045], [0, 0.7, 1]),
      (x, z, t, incl, fator, amp, grao) => desenho.por({ vAguaXZ: [x, z], uBeiraTempo: t, vBeiraViva: [incl, fator, amp, grao], vBeiraOnda: [0.6, -0.8, grao] }).funcao('alvo')(),
      (x, z, t, incl, fator, amp, grao) => deslocamentoDaBeira(x, z, { incl, fator, amp, grao }, t, { c: 0.6, s: -0.8, ritmo: grao }), 3e-5);
  });
});

describe('o rastro do lobo na água', () => {
  // O laço dos epicentros, até a crista: a vida, a velocidade da onda e o peso da tangência.
  const frag = daAgua();
  const g = agua(frag, `vec3 alvo(vec2 dirF, float vel) {
    vec3 saida = vec3(-1.0);
    for (int k = 0; k < 1; k++) {
      ${trecho(frag, 'vec4 e = uAguaEpicentros[k];', 'if (idade < 0.0')}
      saida.x = vidaMax;
      ${trecho(frag, 'if (idade < 0.0', 'float g1 =')}
      saida = vec3(vidaMax, c, angular);
    }
    return saida;
  }`).por({ uAguaTempo: 0 });
  const zeros = (n: number): number[] => Array(n).fill(0);
  const alvo = (o: { em: [number, number]; idade: number; v: number; vel?: number }): number[] =>
    g.por({
      vAguaXZ: [o.em[0] + 2, o.em[1] - 1], uAguaEpicentros: [2, -1, -o.idade, 1, ...zeros((MAX_EPICENTROS_AGUA - 1) * 4)],
      uAguaEpicentrosDir: [0, o.v, ...zeros((MAX_EPICENTROS_AGUA - 1) * 2)],
    }).funcao<number[]>('alvo')([1, 0], o.vel ?? 0);

  it('a vida encurta com a correnteza', () => {
    conferir([0, 0.3, 1, 2.5, 6].map((v) => [v] as [number]), (vel) => alvo({ em: [0, 0], idade: 0.1, v: 1, vel })[0], vidaRastro, 1e-6);
  });

  it('a onda corre com o animal, até o teto, e só a tangente à passada fica forte; parada, é um anel', () => {
    // Na crista (raio 0,22 + c·idade), em vários ângulos com a passada (+z), com a deriva da água.
    const cosseno = [-1, -0.4, 0, 0.2, 0.38, 0.6, 1];
    const casos = grade(cosseno, [0, 0.1, 0.15, 0.4, 1, 1.7, 1.8, 4], [0, 0.05, 0.22, 0.9], [0, 0.8]);
    const naCrista = (cos: number, v: number, idade: number, vel: number): number[] => {
      const raio = 0.22 + velocidadeOndaRastro(v) * idade;
      return alvo({ em: [raio * Math.sqrt(1 - cos * cos) + vel * RASTRO_ARRASTO * idade, raio * cos], idade, v, vel });
    };
    conferir(casos, (...a) => naCrista(...a).slice(1), (cos, v, idade) => [velocidadeOndaRastro(v), pesoTangenciaRastro(cos, v, idade)], 1e-5);
  });
});

describe('contorno do objeto na linha d’água (o laço do CONTORNO NA LINHA D’ÁGUA)', () => {
  afterEach(() => { OTIM.aguaContornoLinha = false; });

  it('a distância à casca, a linha de contato e o teto do anel, na cápsula e no círculo', () => {
    OTIM.aguaContornoLinha = true;
    const frag = daAgua();
    const g = agua(frag, `vec3 alvo(vec2 dirF, float rio, float vel) {
      for (int k = 0; k < 1; k++) {
        ${trecho(frag, 'vec4 sgO = uAguaObstSeg[k];', '// Almofada rio acima')}
        return vec3(d0, contato, aneis);
      }
      return vec3(-1.0);
    }`);
    const zeros = Array(44).fill(0) as number[];
    // O raio e a marca da ponta a, e os da b: o círculo, a cápsula reta e a que afina e some na ponta.
    const capsulas = [[0.1, 0.2, 0.1, 0.2, 0.3, 0.3, 1, 1], [-1, 0.5, 1.2, -0.7, 0.18, 0.18, 1, 1], [-1, 0.5, 1.2, -0.7, 0.18, 0.05, 1, 0.2]];
    const cap = ([ax, az, bx, bz, r, rb, ma, mb]: number[]): Capsula => ({ ax, az, bx, bz, r, rb, ma, mb });
    const resto = Array(33).fill(0) as number[];
    // Água parada, no instante em que a crista do anel passa por ali: aí o anel é o teto.
    conferir(grade([-1.3, -0.4, 0, 0.31, 0.9, 1.1], [-0.8, 0, 0.25, 0.7], capsulas, [0, 0.4, 1, 2]).filter(([x, z, c]) => contornoAntigoEm(x, z, cap(c)).d0 < 0.89),
      (x, z, c, forca) => {
        const { d0 } = contornoAntigoEm(x, z, cap(c));
        return g.por({ vAguaXZ: [x, z], uAguaTempo: Math.max(0, d0) * 10 / 1.6, uAguaObstSeg: [...c.slice(0, 4), ...zeros], uAguaObstFlu: [0, forca, 0, c[4], ...zeros], uAguaObstPonta: [...c.slice(5), ...resto] })
          .funcao<number[]>('alvo')([0, 1], 0, 0);
      },
      (x, z, c, forca) => { const o = contornoAntigoEm(x, z, cap(c), forca); return [o.d0, o.contato, o.aneis]; }, 1e-5);
    // Além de 0,9 da casca o laço pula o objeto (sai o -1), e a conta não dá anel nem contato.
    for (const x of [1.31, 1.4, 1.6]) {
      const o = contornoAntigoEm(x, 0.2, { ax: 0.1, az: 0.2, bx: 0.1, bz: 0.2, r: 0.3 });
      expect(o.contato + o.aneis).toBeLessThan(1e-9);
      expect(g.por({ vAguaXZ: [x, 0.2], uAguaTempo: o.d0 * 10 / 1.6, uAguaObstSeg: [0.1, 0.2, 0.1, 0.2, ...zeros], uAguaObstFlu: [0, 1, 0, 0.3, ...zeros], uAguaObstPonta: [0.3, 1, 1, ...resto] })
        .funcao<number[]>('alvo')([0, 1], 0, 0)).toEqual([-1, -1, -1]);
    }
  });
});
