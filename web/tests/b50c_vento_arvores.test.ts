/**
 * B50c (TG1, operador 2026-12-17, sobre a 0.1.159): "tronco grosso rígido, o
 * movimento nas folhas; o vento acumula energia — empurrão bem mais lento e
 * sem tranco, volta elástica mais rápida; sem o 'arco e flecha' das árvores
 * altas; força geral menor; salgueiro mais longo, mais leve, volta lenta".
 * E o AC14 nº 1: o vento de cada árvore calculado uma vez por célula, na CPU.
 */
import { describe, expect, it } from 'vitest';
import { UNIFORME_CAMPO_ARVORES } from '../src/vento_arvores_view';
import {
  ACUMULO_CORTINA, CAMPO_CELULA, CAMPO_LADO, CAMPO_TETO_TRONCO, CAMPO_TRONCO, CampoVentoArvores,
  GLSL_CAMPO_ARVORES, type EntradasCampo,
} from '../src/sim/vento_arvores';
import {
  DOBRA_FORCA_TETO, DOBRA_RIGIDEZ, GLSL_DOBRA_ARVORE, forteDaArvore, rigidezDaArvore,
} from '../src/sim/dobra_arvore';
import { ondasParadas } from './apoio/vento';
import { ondaDaCopa } from '../src/sim/vento_copa';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { BRISAS_MAX } from '../src/sim/brisas';
import { GLSL_PENDULO_CORPO, PENDULO_EXPOENTE } from '../src/sim/pendulo';

const QUADRO = 1 / 60;
const dir = { x: 1, z: 0 };

/** Entradas com uma rajada de força `r` igual em todo o campo (banda sem rumo: exp(0) = 1). */
function entradas(r: number, tempo = 0): EntradasCampo {
  const rajadas = new Float32Array(RAJADAS_MAX * 4);
  if (r > 0) rajadas.set([0, r, 0, 0], 0);
  return {
    fundo: 0.3, dir, tempo, ondas: ondasParadas(tempo), rajadas, brisas: new Float32Array(BRISAS_MAX * 4),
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

  it('o acúmulo sobe com `carga` e desce com `solta`', () => {
    // A cortina é o acúmulo puro (sem mola nem teto): alvo 1 (a rajada, sem vento forte no fundo).
    const c = serie(0, 5, 8, 1).cortina;
    const em = (s: number): number => c[Math.round(s / QUADRO) - 1];
    expect(em(1)).toBeCloseTo(1 - Math.exp(-1 / ACUMULO_CORTINA.carga), 5);
    expect(em(7.5)).toBeCloseTo(em(5.5) * Math.exp(-2 / ACUMULO_CORTINA.solta), 5);
  });

  it('a mola assenta no empurrão da rajada, com o teto macio', () => {
    for (const r of [0.9, 1.2]) {
      const v = serie(0, 99, 30, r).tronco;
      // O centro da célula da base (10, 10) é (11, 11); vento em +x, tempo 0.
      const alvo = CAMPO_TRONCO * forteDaArvore(0.3 + r) * ondaDaCopa(11, 11, 11, 11, 0, 0, [0, 0, 0, 0]);
      expect(alvo).toBeGreaterThan(0);
      expect(v[v.length - 1]).toBeCloseTo(CAMPO_TETO_TRONCO * Math.tanh(alvo / CAMPO_TETO_TRONCO), 4);
    }
  });
});

describe('B50c — tronco rígido, folhas soltas', () => {
  it('o tronco grosso quase não dobra', () => {
    const grosso = rigidezDaArvore(1.3, 0.9);
    const esguio = rigidezDaArvore(0.8, 1.2);
    expect(grosso).toBeLessThan(0.35);
    expect(esguio).toBe(DOBRA_RIGIDEZ[1]);
    expect(rigidezDaArvore(10, 1)).toBe(DOBRA_RIGIDEZ[0]);
    // Antes (B50, o quadrado na faixa 0,55–1,6) a grossa dobrava 0,55 da de esbeltez 1; agora ~0,33.
    expect(grosso).toBeLessThan(0.55 * 0.7);
  });

  it('o salgueiro: o balanço chega à ponta fina da mecha (t^1,4)', () => {
    expect(PENDULO_EXPOENTE).toBeLessThan(2);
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
    expect(GLSL_CAMPO_ARVORES.match(/texelFetch/g)?.length).toBe(5);
    // B70: a linha das batidas só na célula marcada, e só na árvore de mesma base.
    expect(GLSL_CAMPO_ARVORES).toContain(`cD = texelFetch(uCampoArvores, ivec2(2 * i, ${CAMPO_LADO}), 0)`);
    expect(GLSL_CAMPO_ARVORES).toContain(`cA += texelFetch(uCampoArvores, ivec2(2 * i + 1, ${CAMPO_LADO}), 0)`);
    const t = UNIFORME_CAMPO_ARVORES.value.image;
    expect(t.height).toBe(CAMPO_LADO + 1);
    expect(t.width * t.height * 4).toBe(t.data!.length);
    expect(GLSL_CAMPO_ARVORES).toMatch(/if \(cB\.w > 0\.5\) \{\s+for/);
    expect(GLSL_CAMPO_ARVORES).toContain('distance(cD.xy, cP) >= 0.1500) continue;');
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
