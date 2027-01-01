/** O traço branco da água: onde ele cai, o que o apaga, o que o alvo em 1/3 leva, e a etapa que o tira. */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { comAguaMenor, FRAGMENTO_COMPOR, GRAVA_AGUA_MENOR, prepararAguaMenor, tirarTraco } from '../src/agua_menor';
import { GLSL_AGUA_HASH } from '../src/beira_viva_view';
import { GLSL_DOBRA } from '../src/agua_dobra';
import { comAguaPlana, definirAguaPlana, FRAGMENTO_COMPOR_PLANA } from '../src/agua_plana';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { CHAVE_DO_TRACO, DECLARA_TRACO, GLSL_TRACO, MARGEM_MAX_NO_ALVO, OBJETO_MAX_NO_ALVO } from '../src/agua_traco';
import { Glsl, trecho } from './apoio/glsl';
import { obstaculoNaAgua } from './apoio/obstaculo_agua';
import { compilar, FONTE_MINIMO_AGUA } from './apoio/shader';

afterEach(() => {
  definirAguaPlana(false);
  prepararAguaMenor(720, 1280, false);
});

const glsl = new Glsl(GLSL_TRACO), traco = glsl.funcao<number>('aguaTraco'), onde = glsl.funcao<number>('aguaTracoOnde');
/** 720p na vista de sempre: 1 px ≈ 0,02 u. */
const PX = 0.02, LONGE = 1;
/** Pontos e instantes espalhados, para a quebra passar por todas as fases. */
const PONTOS = Array.from({ length: 400 }, (_, i) => [((i * 7.31) % 60) - 30, ((i * 3.77) % 50) - 25, (i % 7) * 1.9] as const);
/** O maior e o médio do traço a estas distâncias, nos pontos todos. */
const em = (margem: number, objeto: number): { max: number; media: number } => {
  const v = PONTOS.map(([x, z, t]) => traco(margem, objeto, [PX, PX], [x, z], t));
  return { max: Math.max(...v), media: v.reduce((a, b) => a + b) / v.length };
};

describe('a conta do traço', () => {
  it('a beira e o objeto têm traço, quebrado: nem em todo lugar, nem em nenhum', () => {
    for (const [nome, m, o] of [['beira', 0.15, LONGE], ['objeto', LONGE, 0.06]] as const) {
      const r = em(m, o);
      expect(r.max, nome).toBeGreaterThan(0.9);
      expect(r.media, nome).toBeGreaterThan(0.1);
      expect(r.media, nome).toBeLessThan(0.85);
    }
  });

  it('é fino: some no meio da água, e a saída antecipada não corta traço nenhum', () => {
    expect(em(LONGE, LONGE).max).toBe(0);
    // Com o maior pixel que a conta aceita (0,05 u), que é onde o fio fica mais largo.
    const largo = (m: number): number => Math.max(...PONTOS.map(([x, z, t]) => traco(m, 0.16, [0.05 / 0.7, 0.05 / 0.7], [x, z], t)));
    for (const m of [0.0401, 0.5299]) expect(largo(m), `margem ${m}`).toBe(0);
    expect(largo(0.1)).toBeGreaterThan(0.5);
    for (const o of [0.14, 0.155]) expect(em(LONGE, o).max, `objeto ${o}`).toBe(0);
    // A cada ponto, a soma das larguras do traço da margem para dentro: menos de 0,15 u.
    for (const [x, z, t] of PONTOS.slice(0, 40)) {
      let largura = 0;
      for (let m = 0; m < 0.6; m += 0.005) largura += 0.005 * traco(m, LONGE, [PX, PX], [x, z], t);
      expect(largura).toBeLessThan(0.15);
    }
  });

  it('o que afunda aos poucos leva o anel para dentro, sempre fino, até sumir: nunca enche de branco', () => {
    const contato = new Glsl(DECLARA_TRACO, [CHAVE_DO_TRACO]).funcao<number>('aguaTracoContato');
    // A largura do branco do meio do objeto para fora, no ponto em que a quebra deixa o traço inteiro.
    const cheio = PONTOS.reduce((a, b) => (traco(LONGE, 0.06, [PX, PX], [b[0], b[1]], b[2]) > traco(LONGE, 0.06, [PX, PX], [a[0], a[1]], a[2]) ? b : a));
    const largura = (raio: number, distancia: (d: number) => number): number => {
      let s = 0;
      for (let d = -raio; d < 0.3; d += 0.01) s += 0.01 * traco(LONGE, distancia(d), [PX, PX], [cheio[0], cheio[1]], cheio[2]);
      return s;
    };
    const inteiro = largura(0.5, (d) => contato(d, 0.5, 1));
    expect(inteiro).toBeGreaterThan(0.03);
    for (const raio of [0.22, 0.5, 1]) {
      for (let marca = 0.02; marca <= 1; marca += 0.04) expect(largura(raio, (d) => contato(d, raio, marca)), `raio ${raio}, marca ${marca}`).toBeLessThan(inteiro * 1.3);
      expect(largura(raio, (d) => contato(d, raio, 0))).toBe(0);
    }
    // E é esta a conta do laço das pedras, com a força de quem está quase afundado.
    const { fragmentShader } = compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA);
    for (const forca of [0.4, 0.5, 0.54, 0.56, 0.58, 1]) {
      const f = obstaculoNaAgua(fragmentShader, [0, 0, 0, 0, 0.5], forca, 0);
      expect(largura(0.5, (d) => { f(0.5 + d, 0); return f.traco(); }), `força ${forca}`).toBeLessThan(inteiro * 1.3);
    }
    // E a do animal que entra na água, de lado e da cabeça à cauda.
    const animal = new Glsl(`${trecho(fragmentShader, '#include <common>', '#include <color_fragment>')}
      float alvo() {
        tracoCorpo = tracoContorno = 1.0;
        ${trecho(fragmentShader, 'vec2 rel = vAguaXZ - uAguaCriatura.xy;', 'float contato = max(curto')}
        return tracoContorno;
      }`, ['BEIRA_VIVA', CHAVE_DO_TRACO]).por({ uAguaCriaturaDir: [1, 0], uAguaPatas: [9, 9, 9, 9, 9, 9, 9, 9], uAguaTempo: 0 });
    for (const [eixo, meio] of [[[0, 1], 0.22], [[1, 0], 0.5]] as const) {
      const branco = (z: number, nada = 0): number => { animal.por({ uAguaCriatura: [0, 0, z, 1], uAguaNado: [1, 0, nada] }); return largura(meio, (d) => animal.por({ vAguaXZ: eixo.map((e) => e * (meio + d)) }).funcao<number>('alvo')()); };
      const fora = branco(1);
      expect(fora).toBeGreaterThan(0.02);
      for (const z of [0.95, 0.9, 0.86, 0.8, 0.5, 0.2]) expect(branco(z), `animal, z ${z}`).toBeLessThan(fora * 1.3);
      // E quando ela para de nadar, ele volta do meio para fora.
      expect(branco(1, 1)).toBe(0);
      for (let nada = 0.1; nada < 1; nada += 0.1) expect(branco(1, nada), `nada ${nada}`).toBeLessThan(fora * 1.3);
    }
  });

  it('some na água branca, na corredeira e na poça de chuva, e fica fraco na água turva', () => {
    expect(onde(0, 0, 0, 0)).toBe(1);
    expect([onde(0.3, 0, 0, 0), onde(0, 0.5, 0, 0), onde(0, 0, 0, 1)]).toEqual([0, 0, 0]);
    expect(onde(0, 0, 1, 0)).toBeCloseTo(0.4);
  });

  it('as distâncias voltam do alvo como entraram, e a que satura ainda está fora da conta', () => {
    const pega = (texto: string, r: RegExp): number[] => r.exec(texto)!.slice(1).map(Number);
    const [somaM, escalaM] = pega(GRAVA_AGUA_MENOR, /\(margemMenor \+ ([\d.]+)\) \/ ([\d.]+), gl_FragColor\.a/), [voltaM, tiraM] = pega(FRAGMENTO_COMPOR, /float margem = d\.b \* inv \* ([\d.]+) - ([\d.]+)/);
    expect([voltaM, tiraM]).toEqual([escalaM, somaM]);
    expect(escalaM - somaM).toBeCloseTo(MARGEM_MAX_NO_ALVO);
    expect(pega(FRAGMENTO_COMPOR, /min\(riscos\.r, 0\.5\) \* ([\d.]+);/)).toEqual(pega(GRAVA_AGUA_MENOR, /\? tracoObjeto \/ ([\d.]+) :/));
    expect(em(MARGEM_MAX_NO_ALVO, OBJETO_MAX_NO_ALVO).max).toBe(0);
  });
});

describe('os traços da correnteza', () => {
  const g = new Glsl(GLSL_AGUA_HASH + GLSL_TRACO), fios = g.funcao<number>('aguaFios');
  const RUMOS = Array.from({ length: 12 }, (_, i) => [Math.cos(i * 0.55), Math.sin(i * 0.55)] as const);
  /** Uma grade de pontos do rio, a 0,11 u uns dos outros. */
  const GRADE = Array.from({ length: 3600 }, (_, i) => [(i % 60) * 0.11 - 3, Math.floor(i / 60) * 0.11 + 40] as const);

  it('são poucos, só onde a água corre, longe da margem e onde o traço cabe', () => {
    let pintado = 0;
    for (const [dx, dz] of RUMOS.slice(0, 4)) for (const p of GRADE) if (fios(1, 1, p, [dx, dz, 0.6], 3.1, PX) > 0.05) pintado++;
    const parte = pintado / (4 * GRADE.length);
    expect(parte).toBeGreaterThan(0.002);
    expect(parte).toBeLessThan(0.04);
    for (const [margem, cabe, vel] of [[0.3, 1, 0.6], [1, 0, 0.6], [1, 1, 0.1]]) for (const p of GRADE) expect(fios(margem, cabe, p, [0.8, 0.6, vel], 3.1, PX)).toBe(0);
  });

  it('a corrente que vira gira o traço sem o esticar: de ponta a ponta, menos da metade da célula, em qualquer rumo', () => {
    const umDaCelula = g.funcao<number>('aguaFioDaCelula'), LADO = 2.4;
    let vistos = 0;
    for (const [dx, dz] of RUMOS) for (let c = 0; c < 6; c++) {
      // Longe da origem do mundo, onde girar o mundo esticaria.
      const ao: number[] = [], lado: number[] = [];
      for (let i = 0; i < 48; i++) for (let j = 0; j < 48; j++) {
        const q = [(i + 0.5) / 48 * LADO, (j + 0.5) / 48 * LADO];
        if (umDaCelula([(300 + c) * LADO + q[0], -250 * LADO + q[1]], [dx, dz], 0.8, 1.3 + c, LADO, 0, 0.03) < 0.05) continue;
        ao.push(q[0] * dx + q[1] * dz);
        lado.push(q[1] * dx - q[0] * dz);
      }
      if (!ao.length) continue;
      vistos++;
      expect(Math.max(...ao) - Math.min(...ao)).toBeLessThan(0.5 * LADO);
      expect(Math.max(...lado) - Math.min(...lado)).toBeLessThan(0.2);
    }
    expect(vistos).toBeGreaterThan(10);
  });

  it('a borda da célula não corta traço, e a saída antecipada não come nenhum', () => {
    const umDaCelula = g.funcao<number>('aguaFioDaCelula'), inteiro = GLSL_TRACO.split('\n').filter((l) => !l.includes('abs(dot(p - (c + 0.5) * lado, perp))')).join('\n');
    expect(inteiro.length).toBeLessThan(GLSL_TRACO.length);
    const semSaida = new Glsl(GLSL_AGUA_HASH + inteiro).funcao<number>('aguaFioDaCelula'), LADO = 1.9;
    let pintados = 0;
    for (const [n, [dx, dz]] of RUMOS.entries()) for (let k = 0; k < 700; k++) {
      const c = [k % 20, Math.floor(k / 20)], a = ((k * 0.618) % 1) * LADO, b = ((k * 0.377 + n * 0.13) % 1) * LADO, t = 0.37 * k + n, conta = (q: number[]): Parameters<typeof umDaCelula> => [q, [dx, dz], 1.4, t, LADO, 53, 0.02];
      const p = [c[0] * LADO + a, c[1] * LADO + b], v = umDaCelula(...conta(p));
      expect(v).toBe(semSaida(...conta(p)));
      if (v > 0) pintados++;
      for (const q of [[c[0] * LADO + 0.002, p[1]], [p[0], c[1] * LADO + 0.002], [(c[0] + 1) * LADO - 0.002, p[1]], [p[0], (c[1] + 1) * LADO - 0.002]]) expect(umDaCelula(...conta(q))).toBeLessThan(0.1);
    }
    expect(pintados).toBeGreaterThan(20);
  });

  it('o Artístico não os tem', () => {
    const conta = (): boolean => FRAGMENTO_COMPOR.includes('aguaFios(margem, onde') && compilar(materialAguaRasa(undefined, { fixa: true })).fragmentShader.includes('aguaFios(tracoMargem, onde');
    expect(conta()).toBe(true);
    definirAguaPlana(true);
    const m = materialAguaRasa(undefined, { fixa: true });
    expect([CHAVE_DO_TRACO in m.defines!, FRAGMENTO_COMPOR_PLANA.includes('aguaFios')]).toEqual([false, false]);
  });
});

describe('o traço nos materiais', () => {
  it.each([['rio e lago', true], ['poça e cheia', false]])('%s: só o Natural o tem, na lâmina e na gêmea, e a medição o tira e devolve', (_, fixa) => {
    const m = materialAguaRasa(undefined, { fixa }), tem = (): boolean => CHAVE_DO_TRACO in m.defines!;
    const quadro = (): boolean => { prepararAguaMenor(720, 1280, true); return tem(); };
    expect(tem()).toBe(true);
    const voltar = tirarTraco(), versao = m.version;
    expect([quadro(), m.version > versao]).toEqual([false, true]);
    voltar();
    expect(quadro()).toBe(true);
    definirAguaPlana(true);
    expect(quadro()).toBe(false);
    expect(CHAVE_DO_TRACO in materialAguaRasa(undefined, { fixa }).defines!, 'o chunk que chega no Artístico').toBe(false);
    definirAguaPlana(false);
    expect(quadro()).toBe(true);
    m.dispose();
  });

  it.each([false, true])('o MODO que vai e volta deixa as chaves na mesma ordem, na lâmina e na gêmea (o three compilaria outro programa); abre no Artístico: %s', (plana) => {
    definirAguaPlana(plana);
    prepararAguaMenor(720, 1280, true);
    const m = new THREE.MeshLambertMaterial(), ordem = (): string[] => [m, gemea].map((x) => Object.keys(x.defines!).join());
    m.defines = { BEIRA_VIVA: '' };
    const gemea = comAguaMenor(m) as THREE.MeshLambertMaterial;
    comAguaPlana(gemea);
    comAguaPlana(m);
    const ir = (sim: boolean): string[] => { definirAguaPlana(sim); prepararAguaMenor(720, 1280, true); return ordem(); };
    const aqui = ordem(), la = ir(!plana);
    expect(la).not.toEqual(aqui);
    expect(ir(plana)).toEqual(aqui);
    expect(ir(!plana)).toEqual(la);
    m.dispose();
  });

  it('o passe que compõe lê o alvo dentro da chave, e a derivada vem antes de todo desvio', () => {
    const i = FRAGMENTO_COMPOR.indexOf('vec3 riscos = texture2D(tAguaT, uv)'), main = FRAGMENTO_COMPOR.slice(FRAGMENTO_COMPOR.indexOf('void main'));
    expect(FRAGMENTO_COMPOR.lastIndexOf(`#ifdef ${CHAVE_DO_TRACO}`, i)).toBeGreaterThan(FRAGMENTO_COMPOR.indexOf('void main'));
    // Nenhuma derivada dentro de chaves: nem na conta do traço e do rastro, nem num `if` do `main`.
    expect(GLSL_TRACO + GLSL_DOBRA).not.toMatch(/fwidth|dFd[xy]/);
    let fundo = 0;
    for (const m of main.matchAll(/[{}]|fwidth|dFd[xy]/g)) {
      if (m[0] === '{') fundo++;
      else if (m[0] === '}') fundo--;
      else expect(fundo, m[0]).toBe(1);
    }
  });
});
