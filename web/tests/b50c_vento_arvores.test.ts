/**
 * B50c (TG1, operador 2026-12-17, sobre a 0.1.159): "tronco grosso rígido, o
 * movimento nas folhas; o vento acumula energia — empurrão bem mais lento e
 * sem tranco, volta elástica mais rápida; sem o 'arco e flecha' das árvores
 * altas; força geral menor; salgueiro mais longo, mais leve, volta lenta".
 * E o AC14 nº 1: o vento de cada árvore calculado uma vez por célula, na CPU.
 */
import { describe, expect, it } from 'vitest';
import {
  ACUMULO, CAMPO_CELULA, CAMPO_LADO, CAMPO_TETO_FOLHAS, CAMPO_TETO_TRONCO, CampoVentoArvores, GLSL_CAMPO_ARVORES,
  acumular, passoDaMola, tetoMacio, MOLA_TRONCO, type EntradasCampo,
} from '../src/sim/vento_arvores';
import {
  DOBRA_ALTURA, DOBRA_FORCA_TETO, DOBRA_RIGIDEZ, DOBRA_TETO, GLSL_DOBRA_ARVORE, dobraDaArvore, dobraNoPonto,
  pesoDaDobra, rigidezDaArvore,
} from '../src/sim/dobra_arvore';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { BRISAS_MAX } from '../src/sim/brisas';
import { GLSL_PENDULO_CORPO, PENDULO_EXPOENTE, pesoNaCortina } from '../src/sim/pendulo';

const QUADRO = 1 / 60;
const dir = { x: 1, z: 0 };

/** Entradas com uma rajada de força `r` igual em todo o campo (banda sem rumo: exp(0) = 1). */
function entradas(r: number, tempo = 0): EntradasCampo {
  const rajadas = new Float32Array(RAJADAS_MAX * 4);
  if (r > 0) rajadas.set([0, r, 0, 0], 0);
  return {
    fundo: 0.3, dir, tempo, rajadas, brisas: new Float32Array(BRISAS_MAX * 4),
    sopro: new Float32Array(8), batida: null, centro: { x: 10, z: 10 },
  };
}

/** A série (por quadro) do tronco, das folhas e da cortina numa célula com a rajada ligada de `liga` a `desliga` s. */
function serie(liga: number, desliga: number, fim: number, r = 1.2): { tronco: number[]; folhas: number[]; cortina: number[] } {
  const c = new CampoVentoArvores();
  const out = { tronco: [] as number[], folhas: [] as number[], cortina: [] as number[] };
  // Fase fixa da onda (onda = 0,75 + 0,25·sin(t + ...)): o tempo do vento parado isola o acúmulo.
  for (let t = 0; t < fim; t += QUADRO) {
    c.passo(QUADRO, entradas(t >= liga && t < desliga ? r : 0, 0));
    const a = c.amostra(10, 10);
    out.tronco.push(a.tronco.x);
    out.folhas.push(a.folhas.x);
    out.cortina.push(a.cortina);
  }
  return out;
}

/** Quadros até `v` cruzar `frac` do pico, a partir de `i0`. */
function ate(v: number[], i0: number, alvo: number, sobe: boolean): number {
  for (let i = i0; i < v.length; i++) if (sobe ? v[i] >= alvo : v[i] <= alvo) return (i - i0) * QUADRO;
  return Infinity;
}

describe('B50c — o vento acumula energia na árvore', () => {
  const s = serie(1, 9, 16);
  const pico = Math.max(...s.tronco);
  const iLiga = Math.round(1 / QUADRO);
  const iDesl = Math.round(9 / QUADRO);

  it('o empurrão é lento e sem tranco: leva mais de 2 s até 90 % e parte parado', () => {
    expect(pico).toBeGreaterThan(0);
    const sobe = ate(s.tronco, iLiga, 0.9 * pico, true);
    expect(sobe).toBeGreaterThan(2);
    // Sem tranco: nos primeiros quadros a árvore quase não sai (a velocidade cresce do zero).
    expect(s.tronco[iLiga + 3]).toBeLessThan(0.01 * pico);
    let maiorPasso = 0;
    for (let i = iLiga; i < iDesl; i++) maiorPasso = Math.max(maiorPasso, Math.abs(s.tronco[i + 1] - s.tronco[i]));
    expect(maiorPasso).toBeLessThan(0.02 * pico);
  });

  it('a volta é elástica e mais rápida que o empurrão: passa um pouco do repouso e assenta', () => {
    const v = s.tronco[iDesl];
    const sobe = ate(s.tronco, iLiga, 0.5 * pico, true);
    const volta = ate(s.tronco, iDesl, 0.5 * v, false);
    expect(volta).toBeLessThan(0.75 * sobe);
    const menor = Math.min(...s.tronco.slice(iDesl));
    expect(menor).toBeLessThan(-0.02 * v); // passa do repouso (elástica)
    expect(menor).toBeGreaterThan(-0.25 * v); // sem chicote
    expect(Math.abs(s.tronco[s.tronco.length - 1])).toBeLessThan(0.03 * v); // assenta
  });

  it('as folhas saem antes do tronco e chegam antes ao meio do pico', () => {
    const pf = Math.max(...s.folhas);
    expect(pf).toBeGreaterThan(0);
    expect(ate(s.folhas, iLiga, 0.5 * pf, true)).toBeLessThan(ate(s.tronco, iLiga, 0.5 * pico, true) - 0.5);
  });

  it('a cortina do salgueiro sobe com a rajada e volta devagar (o ar segura a mecha)', () => {
    const pc = Math.max(...s.cortina);
    const sobe = ate(s.cortina, iLiga, 0.5 * pc, true);
    const volta = ate(s.cortina, iDesl, s.cortina[iDesl] - 0.5 * (s.cortina[iDesl] - s.cortina[s.cortina.length - 1]), false);
    expect(volta).toBeGreaterThan(2 * sobe);
    // A cortina é mais lenta que o tronco na volta.
    expect(volta).toBeGreaterThan(ate(s.tronco, iDesl, 0.5 * s.tronco[iDesl], false));
  });

  it('força geral menor: o tronco no vento forte cheio fica bem abaixo do B50 (0,5 × 0,85 à altura de 5 u)', () => {
    const forte = serie(0, 99, 12, 3);
    const max = Math.max(...forte.tronco);
    expect(max).toBeLessThanOrEqual(CAMPO_TETO_TRONCO + 1e-6);
    expect(max).toBeLessThan(0.65 * 0.5 * DOBRA_FORCA_TETO);
  });

  it('as contas soltas: acúmulo assimétrico, mola e teto macio', () => {
    expect(acumular(0, 1, 1, ACUMULO)).toBeCloseTo(1 - Math.exp(-1 / ACUMULO.carga), 9);
    expect(acumular(1, 0, 1, ACUMULO)).toBeCloseTo(Math.exp(-1 / ACUMULO.solta), 9);
    let x = 0, v = 0;
    for (let i = 0; i < 600; i++) [x, v] = passoDaMola(x, v, 1, QUADRO, MOLA_TRONCO);
    expect(x).toBeCloseTo(1, 3);
    const [a, b] = tetoMacio(0.01, 0, 0.3);
    expect(a).toBeCloseTo(0.01, 5);
    expect(b).toBe(0);
    expect(Math.hypot(...tetoMacio(30, 40, 0.3))).toBeLessThanOrEqual(0.3);
  });
});

describe('B50c — tronco rígido, folhas soltas, árvore alta coerente', () => {
  // O campo no máximo (os dois tetos macios).
  const amostra = { tronco: { x: CAMPO_TETO_TRONCO, z: 0 }, folhas: { x: CAMPO_TETO_FOLHAS, z: 0 }, cortina: 1, pontas: 0.1 };

  it('o tronco grosso quase não dobra; as folhas dele ainda mexem', () => {
    const grosso = rigidezDaArvore(1.3, 0.9);
    const esguio = rigidezDaArvore(0.8, 1.2);
    expect(grosso).toBeLessThan(0.35);
    expect(esguio).toBe(DOBRA_RIGIDEZ[1]);
    expect(rigidezDaArvore(10, 1)).toBe(DOBRA_RIGIDEZ[0]);
    const g = dobraDaArvore(amostra, grosso, 0, 0, 0);
    const e = dobraDaArvore(amostra, esguio, 0, 0, 0);
    expect(g.dx / e.dx).toBeLessThan(0.3);
    // Antes (B50, o quadrado na faixa 0,55–1,6) a grossa dobrava 0,55 da de esbeltez 1; agora ~0,33.
    expect(grosso).toBeLessThan(0.55 * 0.7);
    // As folhas sentem só a raiz da rigidez: a grossa ainda mexe mais que a metade das da esguia.
    expect(g.ax! / e.ax!).toBeGreaterThan(0.45);
  });

  it('sem "arco e flecha": na árvore alta (até 10 u) e esguia o deslocamento cresce até o topo, sem bater no teto', () => {
    const a = dobraDaArvore(amostra, DOBRA_RIGIDEZ[1], 0, 0, 0);
    a.s = 0; a.c = 0;
    let antes = 0;
    for (let h = 0.5; h <= 10; h += 0.5) {
      const d = Math.hypot(dobraNoPonto(a, h, 0, dir).x, dobraNoPonto(a, h, 0, dir).z);
      expect(d, `h ${h}`).toBeGreaterThan(antes);
      expect(d, `h ${h}`).toBeLessThan(DOBRA_TETO);
      antes = d;
    }
    // Acima da altura da dobra o peso é a reta tangente: o alto segue inclinado com o corpo.
    expect(pesoDaDobra(DOBRA_ALTURA)).toBe(1);
    expect(pesoDaDobra(2 * DOBRA_ALTURA)).toBeCloseTo(3, 12);
    const e = 1e-6;
    expect((pesoDaDobra(DOBRA_ALTURA + e) - pesoDaDobra(DOBRA_ALTURA - e)) / (2 * e)).toBeCloseTo(2 / DOBRA_ALTURA, 4);
  });

  it('copa e corpo juntos: a razão topo ÷ meio do tronco não muda com a força', () => {
    const razao = (k: number): number => {
      const a = dobraDaArvore({ ...amostra, tronco: { x: CAMPO_TETO_TRONCO * k, z: 0 }, folhas: { x: 0, z: 0 } }, DOBRA_RIGIDEZ[1], 0, 0, 0);
      a.s = 0; a.c = 0;
      return dobraNoPonto(a, 10, 0, dir).x / dobraNoPonto(a, 5, 0, dir).x;
    };
    expect(razao(0.2)).toBeCloseTo(razao(1), 9);
  });

  it('o salgueiro: o balanço chega à ponta fina da mecha (t^1,4, o meio a ~0,38)', () => {
    expect(PENDULO_EXPOENTE).toBeLessThan(2);
    expect(pesoNaCortina(1, 2)).toBeCloseTo(0.5 ** PENDULO_EXPOENTE, 12);
    expect(GLSL_PENDULO_CORPO).toContain(`pow(max(pendT, 0.0), ${PENDULO_EXPOENTE.toFixed(4)})`);
  });
});

describe('B50c — o campo (AC14 nº 1): uma conta por célula, o vértice só lê', () => {
  it('a célula é presa ao mundo e dobra como toro: a mesma árvore lê sempre a mesma vaga', () => {
    expect(CAMPO_LADO & (CAMPO_LADO - 1)).toBe(0);
    const v = CampoVentoArvores.vaga(13.2, -7.9);
    expect(CampoVentoArvores.vaga(13.2 + CAMPO_LADO * CAMPO_CELULA, -7.9)).toBe(v);
    expect(CampoVentoArvores.vaga(13.9, -7.1)).toBe(v);
    expect(CampoVentoArvores.vaga(-1e5 + 0.3, 1e5 + 0.7)).toBeGreaterThanOrEqual(0);
    expect(CampoVentoArvores.vaga(-1e5 + 0.3, 1e5 + 0.7)).toBeLessThan(CAMPO_LADO * CAMPO_LADO);
  });

  it('a janela anda com o animal sem pulo na árvore: o estado fica na vaga', () => {
    const c = new CampoVentoArvores();
    const e = entradas(1.2);
    for (let i = 0; i < 120; i++) c.passo(QUADRO, e);
    const antes = c.amostra(10, 10).tronco.x;
    c.passo(QUADRO, { ...e, centro: { x: 25, z: 18 } });
    expect(c.amostra(10, 10).tronco.x).toBeCloseTo(antes, 2);
  });

  it('o GLSL: o termo por árvore lê dois texels; o módulo é o mesmo do TS', () => {
    expect(GLSL_CAMPO_ARVORES).toContain('uniform sampler2D uCampoArvores;');
    expect(GLSL_CAMPO_ARVORES).toContain(`floor(cP / ${CAMPO_CELULA.toFixed(1)})`);
    // B50d: o 3º texel (o sopro) só onde B.z marca sopro.
    expect(GLSL_CAMPO_ARVORES.match(/texelFetch/g)?.length).toBe(3);
    expect(GLSL_CAMPO_ARVORES).toContain('cB.z > 0.5 ? texelFetch');
    const termo = GLSL_DOBRA_ARVORE.slice(GLSL_DOBRA_ARVORE.indexOf('vec4 dobraDaArvoreK('), GLSL_DOBRA_ARVORE.indexOf('vec3 dobraNoMundo('));
    expect(termo).not.toMatch(/for \(/);
    // O módulo do shader (com meio passo de folga) bate com o TS em células negativas e longe.
    for (const [x, z] of [[-3.1, 5.2], [1e5 + 0.5, -77.7], [-64.01, 63.99]]) {
      const q = (p: number): number => {
        const k = Math.floor(p / CAMPO_CELULA);
        return k - CAMPO_LADO * Math.floor((k + 0.5) / CAMPO_LADO);
      };
      expect(q(z) * CAMPO_LADO + q(x)).toBe(CampoVentoArvores.vaga(x, z));
    }
  });
});
