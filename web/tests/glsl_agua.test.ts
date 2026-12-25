import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarPocas, materialAguaRasa } from '../src/agua_relevo_view';
import { BEIRA_VIVA_GLSL } from '../src/beira_viva_view';
import { MAX_EPICENTROS_AGUA, RASTRO_ARRASTO, RASTRO_ONDA_MAX, RASTRO_VIDA_CORRENTE, VIDA_EPICENTRO } from '../src/sim/agua_fluidez';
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

  it('os quatro cantos de uma vez são os quatro hashes', () => {
    const cantos = g.funcao<number[]>('aguaCantos');
    for (const [x, z] of grade([-1048576, -40, -1, 0, 7, 1e5], [-33, 0, 2, 1e6]) as [number, number][])
      expect(cantos([x, z])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => Math.fround(beiraHash(x + a!, z + b!))));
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

  it('onde a lâmina larga a conta da margem, ela já é inteira e sem espuma da beira', () => {
    for (const fixa of [true, false]) {
      const frag = compilar(materialAguaRasa(undefined, { fixa }), FONTE_MINIMO_AGUA).fragmentShader;
      const limite = Number(/if \(vMargemAgua < ([\d.]+)\) \{/.exec(frag)![1]);
      const muitos = (n: number, passo: number): number[] => Array.from({ length: n }, (_, k) => k * passo - 9.4);
      // O pior caso do recuo: chão quase plano, micro-relevo alto e o teto do fio aberto.
      const g = new Glsl(`${trecho(frag, '#include <common>', '#include <color_fragment>')}
        vec2 alvo() { float recorte = 1.0; aguaEspumaLinha = 0.0; ${trecho(frag, `if (vMargemAgua < ${limite.toFixed(2)}) {`, '// A2: a cor do vértice')} return vec2(recorte, aguaEspumaLinha); }`,
      [fixa ? 'BEIRA_VIVA' : 'BEIRA_POCA']).por({
        uBeiraOnda: 1, uAguaEspumaForca: 1, vFluxoAgua: [1, 0, 2, 1],
        ...(fixa && { vBeiraViva: [0.008, 1, 0.045, 1], vBeiraOnda: [0.6, -0.8, 1], vBeiraRecuo: 1, vBeiraAnel: 0 }),
      });
      const em = (margem: number): number[][] => grade(muitos(14, 3.1), muitos(14, 2.7), muitos(6, 1.3))
        .map(([x, z, t]) => g.por({ vMargemAgua: margem, vAguaXZ: [x, z], uBeiraTempo: t, uAguaTempo: t }).funcao<number[]>('alvo')());
      for (const [recorte, espuma] of em(limite - 1e-4)) { expect(recorte).toBe(1); expect(espuma).toBeLessThan(1 / 512); }
      expect(Math.max(...em(0.3).map(([, espuma]) => espuma!))).toBeGreaterThan(0.1);
    }
  });
});

describe('DS30: o que a lâmina deixa de calcular', () => {
  it('a sombra do sol, que nenhuma lâmina recebe', () => {
    const cena = new THREE.Scene();
    criarPocas(cena);
    expect((cena.getObjectByName('pocas_relevo') as THREE.Mesh).receiveShadow).toBe(false);
    const { vertexShader, fragmentShader } = compilar(materialAguaRasa());
    for (const texto of [vertexShader, fragmentShader]) expect(texto.startsWith('#undef USE_SHADOWMAP\n')).toBe(true);
  });

  it('o pixel recortado para, e na lâmina o vizinho dele ainda tem derivadas', () => {
    const corte = trecho(daAgua(), 'diffuseColor.a = aguaCobertura;', 'vec2 dirF = vFluxoAgua.xy;');
    const [raio, lamina] = corte.split('#else');
    expect(raio).toContain('#ifdef AGUA_SO_RAIO\n    if (aguaCobertura <= 0.0) discard;');
    expect(lamina).toContain('if (NO_QUADRADO(aguaCobertura) <= 0.0) discard;');
  });
});

describe('o anel da ação na água (mergulho, pouso, peixe)', () => {
  const frag = daAgua();
  const g = agua(frag, `float alvo(vec2 dirF, float vel) {
    float espumaFluxo = 0.0; vec2 aguaRastroInclinacao = vec2(0.0); float aguaRastroPresenca = 0.0; aguaQuebraGuardada = -1.0;
    ${trecho(frag, '{\n        // x: a distância à linha do braço', 'if (uAguaCriatura.z > 0.0)')}
    return aguaRastroPresenca;
  }`).por({ uAguaTempo: 3, uAguaEpicentrosN: 1, uAguaBracosCaixa: [0, 0, -1] });
  const zeros = (n: number): number[] => Array(n).fill(0);
  const onda = (x: number, idade: number, vel = 0): number => g.por({
    vAguaXZ: [x + 2, -1], uAguaEpicentros: [2, -1, 2, -1, ...zeros((MAX_EPICENTROS_AGUA - 1) * 4)],
    uAguaEpicentrosDir: [-1, idade, ...zeros((MAX_EPICENTROS_AGUA - 1) * 2)],
  }).funcao<number>('alvo')([1, 0], vel);

  it('abre a RASTRO_ONDA_MAX, vai com a corrente e morre com a idade', () => {
    for (const idade of [0.2, 0.8, 1.5]) for (const vel of [0, 0.5]) {
      const raio = 0.18 + RASTRO_ONDA_MAX * idade, centro = vel * RASTRO_ARRASTO * idade;
      const vida = 1 - (idade * (1 + RASTRO_VIDA_CORRENTE * vel)) / VIDA_EPICENTRO;
      for (const lado of [1, -1]) {
        expect(onda(centro + lado * raio, idade, vel)).toBeCloseTo(vida * vida / (1 + raio * 0.6), 5);
        expect(onda(centro + lado * (raio + 0.5), idade, vel)).toBe(0);
      }
    }
    expect(onda(0.18 + RASTRO_ONDA_MAX * VIDA_EPICENTRO, VIDA_EPICENTRO)).toBe(0);
  });
});
