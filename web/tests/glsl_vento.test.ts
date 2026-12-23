import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { FORMAS_FLORA, criarUniformesPassagem, makePlantaMaterial, type NomeForma } from '../src/flora_vento';
import { GLSL_ALTA, criarSistemaGrama } from '../src/grama_view';
import { GLSL_DOBRA_ARVORE, rigidezDaArvore } from '../src/sim/dobra_arvore';
import { GLSL_FLOR_VENTO } from '../src/sim/flor_vento';
import { GLSL_PASSAGEM, Passagem } from '../src/sim/passagem';
import { GLSL_PENDULO_FUNCOES } from '../src/sim/pendulo';
import { respostaBrisaEm } from '../src/sim/resposta_altura';
import { alturaDoSopro, dadosDoSopro, forcaDoSoproNaAltura, glslAlturaDoSopro, glslForcaDoSoproNaAltura, soproEm } from '../src/sim/sopro';
import { SOPROS_BAIXOS, curvaBaixa, soproBaixoEm, soproBaixoNaPonta } from '../src/sim/sopro_baixo';
import { DOBRA_TRILHA, GLSL_TRILHA_BAIXA, aberturaDaPegada, anguloDaPonta, descidaDaPonta, empurraoBaixo } from '../src/sim/trilha_baixa';
import { CAMPO_LADO, CAMPO_LINHAS, CampoVentoArvores, GLSL_CAMPO_ARVORES, TEXELS } from '../src/sim/vento_arvores';
import { FasesDoForte, fasesNoTempo, ondasDoForte, ondasDoForteEm, ondasNaAltura } from '../src/sim/vento_forte';
import { BRISAS_MAX, GLSL_VENTO_PORTE, GLSL_VENTO_TOPO, PORTES, RAJADAS_MAX, balancoDaPonta, rajadaEm, totalDoVento, type Porte } from '../src/sim/vento_porte';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';
import { ondasParadas } from './apoio/vento';
import { Glsl, conferir, grade, trecho, type Textura } from './apoio/glsl';

/** LR2 — as contas do vento, do sopro e da passagem repetidas em TypeScript contra o texto que o jogo manda à GPU. */

type P2 = [number, number];
const PONTOS: P2[] = [[0, 0], [1.3, -0.4], [-6.2, 7.5], [22, -31]];
const ALTURAS = [0, 0.05, 0.3, 0.9, 1.65, 2, 4, 9];
/** Uma lista de uniforme com os primeiros valores dados e o resto vago (0). */
const vagas = (n: number, ...v: number[][]): number[] => [...v.flat(), ...Array(n * 4 - v.flat().length).fill(0)];
const par = (v: { x: number; z: number }): number[] => [v.x, v.z];

/** Duas bandas de rajada e três brisas vivas, em idades diferentes: antes do tranco, no meio e na volta. */
const RAJADAS = vagas(RAJADAS_MAX, [0.2, 0.9, 0.11, 0.04], [-1.5, 0.8, 0.05, -0.12]);
const BRISAS = vagas(BRISAS_MAX, [0, 0, 1.2, 0.35], [2, -1, 0.7, 1.4], [-5, 6, 1, 3.1]);
const DIR = [Math.fround(0.8), Math.fround(-0.6)];
const vento = (): Glsl => new Glsl(GLSL_VENTO_TOPO + GLSL_VENTO_PORTE).por({ uVentoDir: DIR, uRajadas: RAJADAS, uBrisas: BRISAS, uForteRef: [0, 0] });
/** O instante para o shader: o relógio e as fases das ondas do vento forte nele. */
const noTempo = (t: number): { uVentoTime: number; uForteFases: number[] } => ({ uVentoTime: t, uForteFases: fasesNoTempo(t) });

describe('o vento por porte', () => {
  it('a resposta à brisa pela altura', () => {
    const g = vento();
    const idades = [0, 0.1, 0.35, 0.8, 1.7, 3.1, 6];
    conferir(grade(PONTOS, ALTURAS, idades), (p, h, s) => g.por({ uBrisas: vagas(BRISAS_MAX, [0, 0, 1.2, s], [2, -1, 0.7, 1.4]) }).funcao('brisaResposta')(p, h),
      ([x, z], h, s) => respostaBrisaEm(vagas(BRISAS_MAX, [0, 0, 1.2, s], [2, -1, 0.7, 1.4]), x, z, h), 1e-4);
  });

  it('a rajada no ponto, com o teto', () => {
    const g = vento();
    conferir(grade([...PONTOS, [2, 0], [-10, 5]] as P2[], [0, 0.9, 3]), (p, forca) => g.por({ uRajadas: vagas(RAJADAS_MAX, [0.2, 0.9, 0.11, 0.04], [-1.5, forca, 0.05, -0.12]) }).funcao('rajadaEm')(p),
      ([x, z], forca) => rajadaEm(vagas(RAJADAS_MAX, [0.2, 0.9, 0.11, 0.04], [-1.5, forca, 0.05, -0.12]), x, z), 1e-6);
  });

  /** A posição no rumo do vento e de través, como o shader as tira do ponto. */
  const noRumo = ([x, z]: P2): P2 => [x * DIR[0] + z * DIR[1], -x * DIR[1] + z * DIR[0]];

  it('as ondas do vento forte', () => {
    const g = vento();
    conferir(grade(PONTOS, [0, 3.7, 21], ALTURAS), (p, t, h) => g.por(noTempo(t)).funcao('ondasDoForte')(p, h),
      (p, t, h) => ondasDoForte(...noRumo(p), t, h), 2e-3);
    const f = new FasesDoForte();
    f.passo(2.5, { x: DIR[0], y: DIR[1] }, 4100, -2900);
    conferir(grade(PONTOS, ALTURAS), ([x, z], h) => g.por({ uForteRef: par({ x: f.ref.x, z: f.ref.y }), uForteFases: [...f.fases] }).funcao('ondasDoForte')([4100 + x, z - 2900], h),
      (p, h) => ondasDoForteEm(ondasNaAltura(h), ...noRumo(p), f.fases), 2e-3);
  });

  const FORCAS = [0, 0.1, 0.2, 0.8, 1.3, 2.4];

  it('o total do vento, do ar parado à tempestade', () => {
    const g = vento();
    conferir(grade(PONTOS, FORCAS, [0, 3.7, 21], [0.3, 1.65], [0, 2.1]), (p, forca, t, h, fase) => g.por({ uVentoBase: forca, ...noTempo(t) }).funcao('ventoPorte')(p, fase, 1.3, h),
      (p, forca, t, h, fase) => {
        const [ao, atravessa] = noRumo(p);
        return totalDoVento(forca, t, ao, fase, 1.3, rajadaEm(RAJADAS, ...p), respostaBrisaEm(BRISAS, ...p, h), atravessa, h);
      }, 2e-4);
  });

  /** O balanço da ponta como o material o escreve (`alvo(base, altura)`), contra `balancoDaPonta`. */
  const conferirPorte = (g: Glsl, porte: Porte, faseDe: P2, alturas: number[]): void => {
    conferir(grade(PONTOS, FORCAS, [0, 3.7, 21], alturas), ([x, z], forca, t, h) => g.por({ uVentoBase: forca, ...noTempo(t) }).funcao('alvo')([x, 0, z], h),
      (p, forca, t, h) => {
        const [ao, atravessa] = noRumo(p), alt = Math.max(0.05, h);
        return balancoDaPonta(porte, h, forca, t, ao, p[0] * faseDe[0] + p[1] * faseDe[1], rajadaEm(RAJADAS, ...p), respostaBrisaEm(BRISAS, ...p, alt), atravessa);
      }, 5e-5);
  };
  const doMaterial = (texto: string, funcao: string): Glsl =>
    new Glsl(texto + funcao).por({ uVentoDir: DIR, uRajadas: RAJADAS, uBrisas: BRISAS, uForteRef: [0, 0] });
  const declaracoes = (vs: string): string => vs.slice(0, vs.indexOf('#include <batching_pars_vertex>'));

  it.each(Object.keys(FORMAS_FLORA) as NomeForma[])('a ponta da flora: %s', (nome) => {
    const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2() }, force: { value: 0 } };
    const vs = compilar(makePlantaMaterial(wind as never, criarUniformesPassagem(), nome)).vertexShader;
    const g = doMaterial(declaracoes(vs), `float alvo(vec3 plantaBase, float plantaAltura) {
      vec3 plantaBaseMundo = plantaBase;
      ${trecho(vs, 'float plantaFase =', '// B38')} return plantaVento; }`);
    conferirPorte(g, PORTES[nome], [0.5, 0.37], [0.05, 0.7, 1.65, 4]);
  });

  it('a ponta da grama: a cerda, o cartão e a flor', () => {
    const { tufos, cartoes, uniforms } = grama();
    const corpo = (vs: string, n: string): string => `float alvo(vec3 ${n}Base, float ${n}H) {
      vec3 ${n}Mundo = ${n}Base;
      ${trecho(vs, `float ${n}Vento =`, ';')}; return ${n}Vento; }`;
    const cerda = doMaterial(declaracoes(tufos), corpo(tufos, 'grama')).por({ uVentoAmp: uniforms.uVentoAmp.value });
    conferirPorte(cerda, PORTES.capim, [0.45, 0.33], [0.05, 0.3, 0.9]);
    const cartao = doMaterial(declaracoes(cartoes), corpo(cartoes, 'cartao')).por({ uCartaoVento: uniforms.uCartaoVento.value });
    conferirPorte(cartao, { ...PORTES.capim, flexivel: 0.75 * PORTES.capim.flexivel }, [0.45, 0.33], [0.05, 0.3, 0.9]);
    const flor = doMaterial(GLSL_VENTO_TOPO + GLSL_VENTO_PORTE + GLSL_FLOR_VENTO, 'float alvo(vec3 p, float h) { return ventoFlor(p.xz, h); }');
    conferirPorte(flor, PORTES.capim, [0.45, 0.33], [0, 0.05, 0.3, 0.9]);
  });

  it.each([['junco', 0], ['ciperacea', 1], ['arbusto', 6]] as const)('a ponta da beira: %s', (nome, coluna) => {
    const { beira } = grama();
    const g = doMaterial(declaracoes(beira), `float alvo(vec3 beiraBase, float beiraAltura) {
      vec3 beiraBaseMundo = beiraBase;
      float beiraCol = ${coluna}.0;
      ${trecho(beira, 'float beiraFase =', 'float beiraAbre =')}
      ${trecho(beira, 'float beiraVento =', '// B38')} return beiraVento; }`);
    conferirPorte(g, PORTES[nome], [0.5, 0.37], [0.05, 0.7, 1.65]);
  });
});

/** Os textos de vértice da grama que o jogo compila, e os uniformes dela. */
function grama(): { tufos: string; cartoes: string; beira: string; uniforms: Record<string, THREE.IUniform> } {
  const sistema = criarSistemaGrama({}, superficieJson);
  const m = materiaisDaGrama(sistema);
  const texto = (mat: THREE.Material): string => compilar(mat).vertexShader;
  return { tufos: texto(m.tufos), cartoes: texto(m.cartoes), beira: texto(m.beira), uniforms: sistema.uniforms };
}

/** O sopro do pulo no uniforme: a linha do bote, a idade e a força. */
const sopro = (idade: number, forca = 2.2, a: P2 = [-1, 0], b: P2 = [1.5, 0.8]): number[] => {
  const d = new Float32Array(8);
  dadosDoSopro(d, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }, idade, forca);
  return [...d];
};
const PERTO: P2[] = [[0, 0.4], [0.2, -1.1], [-3, 0.5], [3.2, 2.6], [-1, 0], [5.5, 1.5], [5.4, -3], [40, 0]];

describe('o sopro do pulo', () => {
  it('a altura efetiva e a força na altura', () => {
    const g = new Glsl(`float altura(float h) { return ${glslAlturaDoSopro('h')}; } float forca(float h) { return ${glslForcaDoSoproNaAltura('h')}; }`);
    const alturas = [-1, 0, 0.4, 1.9, 2, 2.1, 3, 5, 12].map((h) => [h] as [number]);
    conferir(alturas, g.funcao('altura'), alturaDoSopro, 2e-6);
    conferir(alturas, g.funcao('forca'), forcaDoSoproNaAltura, 2e-6);
  });

  it('a crista que as cortinas do salgueiro leem', () => {
    const g = new Glsl(GLSL_VENTO_TOPO + GLSL_VENTO_PORTE + GLSL_PENDULO_FUNCOES);
    conferir(grade(PERTO, [0, 0.1, 0.4, 0.7, 1.2, 1.65, 1.8, 2.5], [0, 2.2], [0, 0.05, 0.35]),
      (p, idade, forca, atraso) => { const d = sopro(idade, forca); return g.funcao<number[]>('pendSoproDe')(d.slice(0, 4), d.slice(4), p, atraso); },
      (p, idade, forca, atraso) => par(soproEm(sopro(idade - atraso, forca), ...p)), 5e-6);
  });

  it('a curva da planta baixa: a subida, o pico, a mola e o apagar', () => {
    conferir([-0.1, 0, 0.05, 0.11, 0.2199, 0.2201, 0.3, 0.5, 0.77, 1.1, 1.4, 1.6, 1.899, 1.9, 2.4].map((t) => [t] as [number]), vento().funcao('curvaBaixa'), curvaBaixa, 1e-3);
  });

  it('os sopros somados e a ponta da planta, com o teto macio', () => {
    const g = vento();
    // O forte passa do teto da ponta; o de 1,5 s chega à faixa em que o alcance apaga.
    const conjuntos = [[sopro(0.3)], [sopro(0.35, 6)], [sopro(1.5)], [sopro(0.1, 6), sopro(0.45, 2.2, [0, -2], [0, 2])], [sopro(0.9), sopro(1.6), sopro(2.2, 1)], [sopro(0)]]
      .map((c) => vagas(2 * SOPROS_BAIXOS, ...c));
    conferir(grade(PERTO, conjuntos), (p, d) => g.por({ uSoproBaixo: d }).funcao<number[]>('soproBaixo')(p), (p, d) => par(soproBaixoEm(d, ...p)), 5e-3);
    conferir(grade(PERTO, conjuntos, ALTURAS), (p, d, h) => g.por({ uSoproBaixo: d }).funcao<number[]>('soproPonta')(p, h), (p, d, h) => par(soproBaixoNaPonta(d, ...p, h)), 2e-3);
  });
});

describe('a passagem do animal', () => {
  it('abre a vegetação alta e a baixa como a passada guardada', () => {
    const passada = new Passagem();
    for (let q = 0; q <= 90; q++) passada.atualizar(q / 30, 0.03 * q, 0.4 * Math.sin(q / 9), q < 80 || q > 84);
    const g = new Glsl(GLSL_PASSAGEM).por({ uPassagem: passada.dados, uPassagemCaixa: passada.caixa, uPassagemGrupos: passada.grupos });
    const pontos = grade([0.2, 1, 1.45, 1.9, 2.3, 2.6, 2.7, 2.95, 9], [-0.8, -0.45, -0.2, 0, 0.13, 0.4, 0.7]);
    conferir(pontos, (x, z) => g.funcao<number[]>('passagemEm', 1)([x, z]), (x, z) => passada.empurraoEm(x, z), 5e-6);
    conferir(pontos, (x, z) => g.funcao<number[][]>('passagemEm', 2)([x, z]).flat(), (x, z) => [...passada.empurraoEm(x, z), ...passada.empurraoBaixoEm(x, z)], 5e-6);
  });
});

describe('B87: a grama alta', () => {
  it('baixa em volta dela até a altura do campo, e a grama comum não muda', () => {
    const g = new Glsl(GLSL_ALTA).por({ uDela: [3, 5] });
    const alt = (d: number, h: number): number => h * g.funcao<number>('abreParaEla')([3 + d, 5], h);
    for (const h of [0.2, 0.4, 0.59]) expect(alt(0, h)).toBeCloseTo(h, 6);
    for (const h of [0.9, 1.4, 2]) {
      expect(alt(0.5, h)).toBeLessThan(0.4);
      expect(alt(1.5, h)).toBeGreaterThan(alt(0.5, h));
      expect(alt(2.2, h)).toBeCloseTo(h, 6);
      expect(g.funcao<number>('tomDaAlta')(h)).toBeGreaterThanOrEqual(0);
    }
    // As duas camadas da grama usam a conta, com o ponto que o jogo enche.
    const { tufos, cartoes } = grama();
    expect(tufos).toContain('transformed.y *= abreParaEla(gramaMundo.xz, gramaH);');
    expect(cartoes).toContain('transformed.y *= abreParaEla(cartaoMundo.xz, cartaoH);');
    expect(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')).toMatch(/uDela\.value as THREE\.Vector2\)\.set\(c\.x, c\.z\)/);
    // A ponta só clareia acima da altura comum do capim da beira.
    expect(g.funcao<number>('tomDaAlta')(0.9)).toBe(0);
    expect(g.funcao<number>('tomDaAlta')(1.4)).toBe(1);
  });
});

describe('a trilha na grama baixa', () => {
  const PEGADAS = [0, 0.02, 0.05, 0.12, 0.2, 0.22, 0.6, 1];
  const rampa = (vs: string, n: string, nome: string): string => `float rampa(vec4 ${n}Sp) { ${trecho(vs, `float ${nome} =`, ';')}; return ${nome}; }`;

  it('a rampa da pegada, na cerda e no cartão', () => {
    const { tufos, cartoes } = grama();
    for (const texto of [rampa(tufos, 'grama', 'gramaA'), rampa(cartoes, 'cartao', 'cartaoPegada')]) {
      conferir(PEGADAS.map((a) => [a] as [number]), (a) => new Glsl(texto).funcao('rampa')([0.3, 0.7, 0.5, a]), aberturaDaPegada, 1e-6);
    }
  });

  it('o ângulo da ponta e o empurrão', () => {
    const g = new Glsl(GLSL_TRILHA_BAIXA);
    const alturas = [0.05, 0.2, 0.3, 0.45, 0.9, 2];
    conferir(grade([0, 0.3, 1], alturas, [0, 0.5, 1]), (k, h, abre) => g.funcao('pontaLimitada')(abre * DOBRA_TRILHA * k, h), anguloDaPonta, 1e-6);
    conferir(grade([[0, 0], [0.3, -0.2], [0, 1], [0.9, 0.9]] as P2[], [[1, 0], [-0.6, 0.8]] as P2[], PEGADAS, alturas, [0.5, 1]),
      (passa, fora, a, h, abre) => g.funcao<number[]>('empurraBaixo')(passa, fora, aberturaDaPegada(a), h, abre), empurraoBaixo, 1e-6);
  });

  it('a descida da ponta, na cerda e no cartão', () => {
    const { tufos, cartoes } = grama();
    const alvo = (vs: string, n: string, alta: string): Glsl => new Glsl(`float alvo(vec2 ${n}Baixo, float ${n}H) {
      vec3 transformed = vec3(1.0); vec2 uv = vec2(1.0); vec2 ${n}Passa = vec2(0.0); float ${alta} = 0.0; float ${n}Ponta = 0.0;
      ${trecho(vs, `float ${n}DB =`, '}')} return transformed.y; }`);
    // O shader para em d/h = 0,95; a grama não chega lá: a ponta anda no máximo h·sen(DOBRA_TRILHA).
    expect(Math.sin(DOBRA_TRILHA)).toBeLessThan(0.6);
    for (const g of [alvo(tufos, 'grama', 'gramaAltaK'), alvo(cartoes, 'cartao', 'cartaoAlta')]) {
      conferir(grade([0, 0.1, 0.3, 0.6, 0.9], [0.05, 0.3, 0.9]), (q, h) => g.funcao('alvo')([q * h * 0.6, q * h * 0.8], h), (q, h) => descidaDaPonta(q * h, h), 1e-6);
    }
  });
});

describe('o vento das árvores', () => {
  const textura = (dados: ArrayLike<number>): Textura => ({
    ler: (x, y) => {
      if (!(x >= 0 && x < CAMPO_LADO * TEXELS && y >= 0 && y < CAMPO_LINHAS)) throw new Error(`texel ${x}, ${y} fora do campo`);
      const o = (y * CAMPO_LADO * TEXELS + x) * 4;
      return [0, 1, 2, 3].map((k) => dados[o + k]);
    },
  });
  const arvore = (): Glsl => new Glsl(GLSL_VENTO_TOPO + GLSL_CAMPO_ARVORES + GLSL_DOBRA_ARVORE).por({ uVentoDir: DIR, uVentoTime: 0 });

  it('o campo que a árvore lê: a célula, o sopro e a batida só na árvore batida', () => {
    const campo = new CampoVentoArvores();
    const batida = new Float32Array(16);
    batida.set([3, -5, 0.6, 0.8, 0.4, 1.3, 0, 0, 14, 9.99, -1, 0, 0.2, 0.9]);
    for (let q = 0; q < 12; q++) {
      batida[4] += 0.05;
      batida[12] += 0.05;
      // A batida nova toma a vaga: a de antes segue, herdada, numa terceira linha do campo.
      if (q === 6) batida.set([2, 2, 0, -1, 0, 1.1], 8);
      campo.passo(0.05, { fundo: 1.4, dir: { x: DIR[0], z: DIR[1] }, tempo: q * 0.05, ondas: ondasParadas(q * 0.05), rajadas: RAJADAS, brisas: BRISAS, sopro: sopro(0.3 + q * 0.05), batida, centro: { x: 0, z: 0 } });
    }
    const g = arvore().por({ uCampoArvores: textura(campo.dados) });
    const bases: P2[] = [[3, -5], [3.1, -5], [3.4, -5], [0.3, 0.9], [-0.01, -0.01], [-31.9, 30], [14, 9.99], [2, 2], [-7, 4.2]];
    const lido = bases.map((p) => campo.amostra(...p));
    // As amostras passam pelos três caminhos: com sopro, sem sopro e com batida.
    expect(lido.some((a) => a.sopro!.tronco.x !== 0) && lido.some((a) => a.sopro!.tronco.x === 0)).toBe(true);
    expect(lido[0].tronco.x).not.toBe(lido[2].tronco.x);
    conferir(bases.map((p) => [p] as [P2]), (p) => {
      const [, a, b] = g.funcao<number[][]>('campoArvores')(p);
      return [...a, b[0], b[1], ...(g.ler('campoSopro') as number[])];
    }, (p) => {
      const a = campo.amostra(...p);
      return [a.tronco, a.folhas].flatMap(par).concat(a.cortina, a.pontas, [a.sopro!.tronco, a.sopro!.folhas].flatMap(par));
    }, 1e-6);
  });

  it('a rigidez pela esbeltez da árvore', () => {
    // Campo com 1 no tronco: o que a dobra devolve é a rigidez.
    const g = arvore().por({ uCampoArvores: { ler: (x: number) => [x % TEXELS === 0 ? 1 : 0, 0, 0, 0] } });
    conferir(grade([0.3, 1, 1.7], [0.2, 0.9, 1, 1.05, 1.8, 4]), (sx, sy) => g.funcao<number[]>('dobraDaArvore')([0, 0, 0], [sx, 0, 0, 0, sy, 0, 0, 0, sx])[0], rigidezDaArvore, 1e-6);
  });
});
