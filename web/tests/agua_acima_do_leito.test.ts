/** O que há atrás da água, pela conta de quem a compõe: o leito leva a fundura a mais; o que está acima dele, não. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { ALFA_CHAO, ALFA_DA_PECA, ALFA_LEITO, GLSL_ACIMA_DO_LEITO, GLSL_CORES_DA_AGUA } from '../src/agua_fundura';
import { FRAGMENTO_COMPOR } from '../src/agua_menor';
import { luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { ESTILO_PADRAO } from '../src/estilo';
import { criarMaterialRelevo } from '../src/relevo_view';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { Glsl, trecho, type Textura } from './apoio/glsl';
import { compilar } from './apoio/shader';

const A = ESTILO_PADRAO.agua, PROF = 0.33, LADO = 90;
const cores = { uAguaRasa: luzAgua.uAguaRasa.value.toArray(), uAguaFunda: luzAgua.uAguaFunda.value.toArray(), uAguaAbsorcao: luzAgua.uAguaAbsorcao.value.toArray(), uAguaLodo: luzAgua.uAguaLodo.value.elements, uAguaFolhas: luzAgua.uAguaFolhas.value.elements };
const agua = new Glsl(GLSL_CORES_DA_AGUA).por(cores), aMais = agua.funcao<number>('aguaAMais');
/** O ponto do mundo em que a fundura a mais é das maiores. */
const FUNDO = Array.from({ length: 900 }, (_, i) => [(i % 30) * 0.9, Math.floor(i / 30) * 0.9]).reduce((a, b) => (aMais(PROF, b) > aMais(PROF, a) ? b : a));
const TANTO = aMais(PROF, FUNDO), corpo = agua.funcao<number[]>('aguaCorpoAceso')(agua.funcao<number[][]>('aguaCores')([0, 0]), PROF + TANTO, [0, 0, 0], 0, [1, 1, 1]);
const passa = (y: number): number[] => A.absorcao.map((n) => Math.exp(-n * y));
const toda = passa(PROF + TANTO), real = passa(PROF);
/** A cor `c` vista sob água que deixa passar `p`. */
const sob = (c: readonly number[], p: number[]): number[] => c.map((n, e) => n * p[e] + corpo[e] * (1 - p[e]));
const LEITO = [0.25, 0.2, 0.1], COISA = [0.02, 0.015, 0.01];
const oito = (n: number): number => Math.round(n * 255) / 255;

/** A cena: o leito à esquerda da coluna `LADO / 2` e uma coisa de alfa `alfa` à direita, lida por texel e com filtro. */
function cena(cor: readonly number[], alfa: number): Textura {
  const ler = (x: number): number[] => (x < LADO / 2 ? [...LEITO, oito(ALFA_LEITO)] : [...cor, oito(alfa)]);
  return { ler, em: (u) => { const x = u * LADO - 0.5, i = Math.floor(x), f = x - i, [a, b] = [ler(i), ler(i + 1)]; return a.map((n, e) => n + (b[e] - n) * f); } };
}
const igual = (t: number[]): Textura => ({ em: () => t, ler: () => t });
interface Ponto { a?: number[]; k?: number[]; x: number; desvio?: number; turvo?: number; poca?: number; defines?: string[] }

/** O passe que compõe, inteiro, no pixel `x`: a gêmea gravou a água sem refletir nada. */
function compoe(t: Textura, { a = corpo.map((n, e) => n * (1 - toda[e])), k = toda, x, desvio = 0, turvo = 0, poca = 0, defines = ['BEIRA_VIVA'] }: Ponto): number[] {
  const g = new Glsl(FRAGMENTO_COMPOR.replace(/^#include.*$/gm, '').replace('void main() {', 'uniform vec4 gl_FragCoord; uniform vec4 vColor; vec4 gl_FragColor;\nvoid main() {'), defines).por({
    ...cores, opacity: 1, tAguaFundo: t, uAguaTela: [LADO, LADO], uAguaRefracaoForca: 1, tAguaA: igual([...a, 1]), tAguaK: igual([...k.map((n) => n / 1.7), 1]),
    tAguaD: igual([desvio / LADO / 1.6 + 0.5, 0.5, 1, 1]), uAguaLuz: [1, 1, 1], uAguaTurva: [0, 0, 0], uAguaAbsorcaoTurva: A.absorcaoTurva, uAguaCamPos: [0, 9, 0], uAguaCamDir: [0, -1, 0], uAguaOlho: 0, ...(defines.includes('BEIRA_POCA') && { uAguaPoca: luzAgua.uAguaPoca.value.elements }),
    vAguaMundo: [FUNDO[0], 0, FUNDO[1]], vAguaXZ: FUNDO, vProfAgua: PROF, vTurvoAgua: turvo, vTintaAgua: [0, 0, poca], gl_FragCoord: [x + 0.5, 20.5, 0, 1], vColor: [1, 1, 1, 1],
  });
  g.funcao('main')();
  return (g.ler('gl_FragColor') as number[]).slice(0, 3);
}
/** A água cheia, pelo pedaço dela que lê o fundo. */
function cheia(t: Textura, { x, desvio = 0 }: Ponto): number[] {
  const texto = compilar(materialAguaRasa()).fragmentShader, conta = trecho(texto, 'vec4 atras = aguaAtras(', 'fundo *= 1.0 + caustica');
  const g = new Glsl(`${GLSL_ACIMA_DO_LEITO}uniform sampler2D tAguaFundo; uniform vec2 uAguaTela; uniform vec2 uvFundo; uniform vec2 desvio; uniform float fundaAMais; uniform vec3 absorve; uniform vec3 corpoAgua;\nvec3 roda() { ${conta} return fundo; }`)
    .por({ tAguaFundo: t, uAguaTela: [LADO, LADO], uvFundo: [(x + 0.5) / LADO, 0.5], desvio: [desvio / LADO, 0], fundaAMais: TANTO, absorve: A.absorcao, corpoAgua: corpo });
  return sob(g.funcao<number[]>('roda')(), toda);
}
const confere = (v: number[], quer: number[], casas = 3): void => v.forEach((n, e) => expect(n).toBeCloseTo(quer[e], casas));

describe.each([['em menos pixels', compoe], ['na água cheia', cheia]] as const)('%s', (_, conta) => {
  it('o leito, e o chão que a cheia cobre, se veem à fundura a mais', () => {
    expect(TANTO).toBeGreaterThan(0.7);
    confere(conta(cena(COISA, 1), { x: 10 }), sob(LEITO, toda));
    confere(conta(cena(LEITO, ALFA_CHAO), { x: 60 }), sob(LEITO, toda), 2.5);
  });

  it('o que não é chão, só à de verdade, e o que é escuro continua escuro', () => {
    for (const c of [COISA, [0, 0, 0], [0.5, 0.45, 0.35]]) confere(conta(cena(c, 1), { x: 60 }), sob(c, real));
  });

  it('a peça do fundo perde a parte da altura dela', () => {
    for (const altura of [0.3, 0.9]) confere(conta(cena(LEITO, ALFA_LEITO + ALFA_DA_PECA * altura), { x: 60 }), sob(LEITO, passa(PROF + TANTO * (1 - altura))), 2);
  });

  it('a onda que leva o leito até a beira do objeto ou do chão não acende um fio claro', () => {
    for (const [c, alfa] of [[COISA, 1], [LEITO, ALFA_CHAO]] as const) for (let d = -2; d <= 3; d += 0.1) {
      const v = conta(cena(c, alfa), { x: 43, desvio: d }), claro = sob(LEITO, toda);
      v.forEach((n, e) => expect(n, `desvio ${d.toFixed(1)}`).toBeLessThan(claro[e] + 0.004));
    }
  });
});

it('a água turva e a poça não descontam nada: a fundura delas é a de verdade', () => {
  for (const p of [{ turvo: 1 }, { poca: 1, defines: ['BEIRA_POCA'] }]) confere(compoe(cena(COISA, 1), { x: 60, ...p }), sob(COISA, toda));
});

it('na passagem da cheia à poça, o que não é chão se vê pela água misturada das duas', () => {
  const clara = agua.funcao<number[][]>('aguaCores')([0, 0]).flat(), poca = luzAgua.uAguaPoca.value.elements, meio = clara.map((n, i) => 0.5 * (n + poca[i]));
  const fundura = PROF + 0.5 * TANTO, cor = agua.funcao<number[]>('aguaCorpoAceso')([0, 3, 6].map((i) => meio.slice(i, i + 3)), fundura, [0, 0, 0], 0, [1, 1, 1]);
  const deixa = (y: number): number[] => meio.slice(6).map((n) => Math.exp(-n * y)), k = deixa(fundura), vista = deixa(PROF);
  confere(compoe(cena(COISA, 1), { x: 60, poca: 0.5, defines: ['BEIRA_POCA'], a: cor.map((n, e) => n * (1 - k[e])), k }), COISA.map((n, e) => n * vista[e] + cor[e] * (1 - vista[e])));
});

it('a onda, a marola e a cáustica da turva e da poça são as curtas, e as do resto, as largas', () => {
  const texto = compilar(materialAguaRasa()).fragmentShader;
  const conta = (sempre: number, prof: number, x: number): { onda: number[]; caustica: number; marola: number } => {
    const g = new Glsl(`uniform vec2 vAguaXZ; uniform float uAguaTempo; uniform float aguaDeSempre; uniform float profAgua; uniform float uAguaCausticas; uniform float luzSuperficie; uniform float aguaRastroPresenca; uniform float turvo; uniform float marolaLago; vec3 refletido;
      vec2 onda() { ${trecho(texto, 'vec3 normalAgua = vec3(', '// A4: terceira')} return normalAgua.xz; }
      float caus() { ${trecho(texto, 'float caustica = ', 'if (NO_QUADRADO(caustica)')} return caustica; }
      float maro() { refletido = vec3(1.0); ${trecho(texto, 'refletido *= 1.0 + mix(', '}')} return refletido.x; }`)
      .por({ vAguaXZ: [x, 2.1], uAguaTempo: 3, aguaDeSempre: sempre, profAgua: prof, uAguaCausticas: 1, luzSuperficie: 1, aguaRastroPresenca: 0, turvo: 0, marolaLago: 1 });
    return { onda: g.funcao<number[]>('onda')(), caustica: g.funcao<number>('caus')(), marola: g.funcao<number>('maro')() };
  };
  // Quantas vezes a inclinação troca de sinal em 40 u: a curta, mais.
  const vezes = (sempre: number): number => { let n = 0, antes = 0; for (let x = 0; x < 40; x += 0.1) { const s = Math.sign(conta(sempre, 0.3, x).onda[0]); if (antes && s !== antes) n++; antes = s; } return n; };
  expect(vezes(1)).toBeGreaterThan(1.5 * vezes(0));
  // A 0,3 u ela não chega ao fundo do lago, e chega ao da poça.
  expect([conta(0, 0.3, 1).caustica, conta(1, 0.3, 1).caustica > 0.5]).toEqual([0, true]);
  expect([conta(0, 0.3, 1).marola, conta(1, 0.3, 1).marola].map((n) => n.toFixed(2))).toEqual(['1.22', '1.12']);
});

it('o chão grava o leito só dentro da água; a terra, e a casca de lama e neve sobre ela, como chão', () => {
  const mat = new THREE.MeshLambertMaterial();
  comBiomasRelevo(mat);
  const texto = compilar(mat).fragmentShader, g = new Glsl(`uniform float dentroAgua;\nfloat roda() { ${trecho(texto, `float leitoMarca = ${ALFA_CHAO};`, '\n')} ${trecho(texto, 'leitoMarca = mix(', ';')}; return leitoMarca; }`);
  expect([0, 1].map((n) => g.por({ dentroAgua: n }).funcao<number>('roda')())).toEqual([Math.fround(ALFA_CHAO), ALFA_LEITO]);
  const casca = compilar(criarMaterialRelevo({} as never, superficieJson)).fragmentShader;
  expect(casca.indexOf(`gl_FragColor.a = ${ALFA_CHAO};`)).toBeGreaterThan(casca.indexOf('#include <opaque_fragment>'));
});
