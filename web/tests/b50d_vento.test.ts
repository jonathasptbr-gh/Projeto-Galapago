/**
 * B50d (TG2, operador 2026-12-18): o vento do B50c sem a parada, com a altura
 * do vento (o sopro do pulo/bote nasce perto do chão).
 */
import { describe, expect, it } from 'vitest';
import {
  CampoVentoArvores, CAMPO_SOPRO, GLSL_CAMPO_ARVORES, TEXELS,
} from '../src/sim/vento_arvores';
import { GLSL_DOBRA_ARVORE } from '../src/sim/dobra_arvore';
import {
  EMPURRAO_ARVORE, EMPURRAO_FOLHAS, SOPRO_ALTURA, SOPRO_COPA, SOPRO_FOLHAS,
  alturaDoSopro, curvaDasFolhas, curvaDoEmpurrao, dadosDoSopro, forcaDoSoproNaAltura,
  subidaAdiantada,
} from '../src/sim/sopro';
import { ondasParadas } from './apoio/vento';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { GLSL_SOPRO_BAIXO, soproBaixoNaPonta } from '../src/sim/sopro_baixo';
import { BRISAS_MAX } from '../src/sim/brisas';

const QUADRO = 1 / 60;
const dir = { x: 1, z: 0 };

/**
 * "Sem parada": do começo ao pico a série nunca recua, e a velocidade sobe e
 * desce UMA vez — depois da máxima, nunca volta a subir mais que 15 % da
 * máxima acima do menor valor que já teve (a parada era a velocidade ir a
 * quase zero e voltar).
 */
function semParada(v: number[]): { recua: number; reacelera: boolean } {
  const pico = Math.max(...v);
  const iPico = v.indexOf(pico);
  let recua = 0;
  const vel: number[] = [];
  for (let i = 1; i <= iPico; i++) {
    recua = Math.max(recua, v[i - 1] - v[i]);
    vel.push(v[i] - v[i - 1]);
  }
  const vmax = Math.max(...vel);
  const iMax = vel.indexOf(vmax);
  let menor = vmax;
  let reacelera = false;
  for (let i = iMax; i < vel.length; i++) {
    menor = Math.min(menor, vel[i]);
    if (vel[i] > menor + 0.15 * vmax) reacelera = true;
  }
  return { recua, reacelera };
}

/** As pontas da copa (o empurrão do sopro nas pontas) com uma curva de folhas dada. */
function pontas(folhas: (t: number) => number): number[] {
  const v: number[] = [];
  for (let t = 0; t < 2.5; t += QUADRO) v.push(SOPRO_COPA * curvaDoEmpurrao(t, EMPURRAO_ARVORE, 0) + SOPRO_FOLHAS * folhas(t));
  return v;
}

describe('B50d — sem a parada: o empurrão contínuo do começo ao fim', () => {
  it('onde estava: as folhas subiam em ~0,36 s e voltavam enquanto o tronco ainda subia', () => {
    const antes = semParada(pontas((t) => curvaDoEmpurrao(t, EMPURRAO_FOLHAS, 0)));
    expect(antes.reacelera).toBe(true);
  });

  it('agora a soma das pontas sobe sem recuar e sem reacelerar até o pico', () => {
    const v = pontas((t) => curvaDasFolhas(t, EMPURRAO_ARVORE, EMPURRAO_FOLHAS));
    const r = semParada(v);
    expect(r.recua).toBeLessThan(1e-9);
    expect(r.reacelera).toBe(false);
    // O pico das pontas é o do tronco (chegam juntos), e as folhas ainda saem na frente.
    const iPico = v.indexOf(Math.max(...v));
    expect(Math.abs(iPico * QUADRO - (EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta))).toBeLessThan(0.05);
    const tp = EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta;
    expect(curvaDasFolhas(0.3 * tp, EMPURRAO_ARVORE, EMPURRAO_FOLHAS)).toBeGreaterThan(curvaDoEmpurrao(0.3 * tp, EMPURRAO_ARVORE, 0) + 0.1);
  });

  it('a subida das folhas sai e chega parada (sem tranco) e é contínua no pico', () => {
    expect(subidaAdiantada(0)).toBe(0);
    expect(subidaAdiantada(1)).toBe(1);
    expect(subidaAdiantada(0.01)).toBeLessThan(0.001);
    expect(1 - subidaAdiantada(0.99)).toBeLessThan(0.001);
    const tp = EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta;
    expect(curvaDasFolhas(tp - 1e-4, EMPURRAO_ARVORE, EMPURRAO_FOLHAS)).toBeCloseTo(1, 3);
    expect(curvaDasFolhas(tp + 1e-4, EMPURRAO_ARVORE, EMPURRAO_FOLHAS)).toBeCloseTo(1, 3);
    // A volta das folhas assenta (com o balanço pequeno do outro lado).
    expect(Math.abs(curvaDasFolhas(tp + 2.5, EMPURRAO_ARVORE, EMPURRAO_FOLHAS))).toBeLessThan(0.02);
  });
});

describe('B50d — a altura do vento: o sopro nasce perto do chão', () => {
  it('a força é inteira até a altura em que nasce e cai acima dela (sem sumir)', () => {
    expect(forcaDoSoproNaAltura(0)).toBe(1);
    expect(forcaDoSoproNaAltura(SOPRO_ALTURA)).toBe(1);
    expect(forcaDoSoproNaAltura(SOPRO_ALTURA + 2)).toBeLessThan(0.5);
    expect(forcaDoSoproNaAltura(15)).toBeGreaterThan(0.05);
    expect(forcaDoSoproNaAltura(15)).toBeLessThan(0.15);
    // A altura efetiva: igual embaixo, contínua, crescente e cada vez mais devagar.
    expect(alturaDoSopro(1.2)).toBe(1.2);
    expect(alturaDoSopro(SOPRO_ALTURA + 1e-6)).toBeCloseTo(SOPRO_ALTURA, 5);
    let antes = 0;
    for (let h = 0.1; h < 20; h += 0.1) {
      const a = alturaDoSopro(h);
      expect(a).toBeGreaterThan(antes);
      antes = a;
    }
    expect(alturaDoSopro(15)).toBeLessThan(6);
  });


  it('a planta alta da flora também: a ponta de 6 u anda pouco mais que a de 2 u', () => {
    // B50f: o pico da ponta das plantas baixas (`sim/sopro_baixo`, o que o shader usa).
    const em = (h: number): number => {
      const d = new Float32Array(8);
      let pico = 0;
      for (let t = 0; t < 3; t += 1 / 60) {
        dadosDoSopro(d, { x: 0, y: 0 }, { x: 0, y: 0.01 }, t, 2.2);
        const s = soproBaixoNaPonta(d, 2, 0, h);
        pico = Math.max(pico, Math.hypot(s.x, s.z));
      }
      return pico;
    };
    expect(em(1)).toBeGreaterThan(0);
    // Antes a ponta crescia com a altura (6 u: 3× a de 2 u).
    expect(em(6) / em(2)).toBeLessThan(2.1);
    // B50f: a ponta das plantas baixas mora em sim/sopro_baixo (a mesma altura efetiva).
    expect(GLSL_SOPRO_BAIXO).toMatch(/float sh = max\(\(min\(max\(altura, 0\.0\)/);
  });

  it('o campo põe o sopro no 3º texel (só ele), marca B.z e a batida segue em A', () => {
    const c = new CampoVentoArvores();
    const sopro = new Float32Array(8);
    dadosDoSopro(sopro, { x: 9, y: 8 }, { x: 11, y: 8 }, 2, 2.2);
    c.passo(QUADRO, {
      fundo: 0, dir, tempo: 0, ondas: ondasParadas(), rajadas: new Float32Array(RAJADAS_MAX * 4), brisas: new Float32Array(BRISAS_MAX * 4),
      sopro, batida: null, centro: { x: 10, z: 10 },
    });
    const a = c.amostra(10, 10);
    expect(Math.hypot(a.tronco.x, a.tronco.z)).toBeLessThan(1e-9);
    expect(Math.hypot(a.sopro!.tronco.x, a.sopro!.tronco.z)).toBeGreaterThan(0.01);
    const o = CampoVentoArvores.vaga(10, 10) * TEXELS * 4;
    expect(c.dados[o + 6]).toBe(1);
    // Longe do sopro: sem marca (o vértice não lê o 3º texel).
    expect(c.dados[CampoVentoArvores.vaga(30, 30) * TEXELS * 4 + 6]).toBe(0);
    expect(CAMPO_SOPRO).toBeGreaterThan(0);
    expect(c.dados.length).toBe(32 * 33 * TEXELS * 4);
  });

  it('o shader: lê o 3º texel só com sopro e dobra o sopro pela altura efetiva', () => {
    expect(GLSL_CAMPO_ARVORES).toContain('campoSopro = cB.z > 0.5 ? texelFetch');
    expect(GLSL_DOBRA_ARVORE).toContain('dobraSopro = vec4(campoSopro.xy * dK, campoSopro.zw * dKf);');
    expect(GLSL_DOBRA_ARVORE).toContain(`float dSs = (min(max(dHh, 0.0), ${SOPRO_ALTURA.toFixed(4)})`);
    expect(GLSL_DOBRA_ARVORE).toContain('if (dobraSopro != vec4(0.0))');
  });
});
