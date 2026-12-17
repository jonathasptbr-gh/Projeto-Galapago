import { describe, expect, it } from 'vitest';
import {
  GLSL_SOPRO, SOPRO_COPA_TETO, SOPRO_VELOCIDADE, SOPRO_VIDA, SOPRO_VIDA_ARVORE,
  dadosDoSopro, respostaDaMola, soproEm, soproNaCopa, soproNasFolhas,
  SOPRO_ARVORE_PERIODO, SOPRO_ARVORE_AMORTECE, SOPRO_ARVORE_ENTRADA,
} from '../src/sim/sopro';

const FORCA = 2.2;
const A = { x: 10, y: 10 };
const B = { x: 13, y: 10 };

function sopro(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, A, B, idade, FORCA);
  return d;
}

/** A série (passo 1/60 s) do deslocamento ao longo de `campo` num ponto a `r` m da linha. */
function serie(f: typeof soproNaCopa, r: number): number[] {
  const v: number[] = [];
  for (let t = 0; t < SOPRO_VIDA_ARVORE + 0.2; t += 1 / 60) v.push(f(sopro(t), 11.5, 10 + r).z);
  return v;
}

describe('B41 — a árvore elástica no sopro do bote', () => {
  it('a mola sobe sem salto, tem pico e volta devagar', () => {
    const mola = (t: number): number => respostaDaMola(t, SOPRO_ARVORE_PERIODO, SOPRO_ARVORE_AMORTECE, SOPRO_ARVORE_ENTRADA);
    expect(mola(0)).toBe(0);
    expect(mola(-1)).toBe(0);
    const v: number[] = [];
    for (let t = 0; t < 4; t += 1 / 60) v.push(mola(t));
    const pico = Math.max(...v);
    const tPico = v.indexOf(pico) / 60;
    expect(pico).toBeGreaterThan(0.99);
    expect(pico).toBeLessThanOrEqual(1.0001);
    expect(tPico).toBeGreaterThan(0.4);
    // Começa parada: o 1.º quadro quase não anda.
    expect(v[1]).toBeLessThan(0.01);
    // A volta: um balanço pequeno do outro lado, e assenta.
    const volta = Math.min(...v);
    expect(volta).toBeLessThan(0);
    expect(volta).toBeGreaterThan(-0.35);
    expect(Math.abs(mola(3.5))).toBeLessThan(0.06);
  });

  it('a copa não salta: o passo por quadro é pequeno, o pico vem depois da crista e ela volta', () => {
    for (const r of [1, 2.5, 4]) {
      const v = serie(soproNaCopa, r);
      const pico = Math.max(...v.map(Math.abs));
      expect(pico, `r ${r}`).toBeGreaterThan(0.05);
      expect(pico).toBeLessThanOrEqual(SOPRO_COPA_TETO + 1e-9);
      // O "salto" do B38 era um pulso curto (a crista subia de 10 % ao pico em
      // ~0,25 s e passava em ~0,5 s). Agora a subida leva ≥ 0,35 s e a árvore
      // fica ≥ 0,6 s acima de meio pico; nenhum quadro anda mais que antes (~7 %).
      const i10 = v.findIndex((x) => Math.abs(x) >= 0.1 * pico);
      const iP = v.findIndex((x) => Math.abs(x) === pico);
      expect((iP - i10) / 60, `r ${r}`).toBeGreaterThan(0.25);
      // Começa do zero: no 1.º quadro do sopro a copa está parada.
      expect(Math.abs(v[0]) + Math.abs(v[1])).toBeLessThan(1e-3 * pico + 1e-9);
      expect(v.filter((x) => Math.abs(x) >= 0.5 * pico).length / 60, `r ${r}`).toBeGreaterThan(0.6);
      const antigo: number[] = [];
      for (let t = 0; t < SOPRO_VIDA; t += 1 / 60) antigo.push(soproEm(sopro(t), 11.5, 10 + r).z);
      const pa = Math.max(...antigo.map(Math.abs));
      expect(antigo.filter((x) => Math.abs(x) >= 0.5 * pa).length / 60).toBeLessThan(0.45);
      // O salto de antes: perto da linha a crista nascia já empurrando (> 20 % no quadro 0).
      if (r <= 1) expect(Math.abs(antigo[0])).toBeGreaterThan(0.2 * pa);
      let passo = 0;
      for (let i = 1; i < v.length; i++) passo = Math.max(passo, Math.abs(v[i] - v[i - 1]));
      expect(passo / pico, `r ${r}`).toBeLessThan(0.08);
      // O pico da copa vem ≥ 0,4 s depois de a crista chegar.
      const iPico = v.findIndex((x) => Math.abs(x) === pico);
      expect(iPico / 60 - r / SOPRO_VELOCIDADE).toBeGreaterThan(0.4);
      // E volta: termina parada, sem cortar no fim da vida.
      expect(Math.abs(v[v.length - 1])).toBeLessThan(1e-6);
      expect(Math.abs(v[Math.floor((SOPRO_VIDA_ARVORE - 0.05) * 60)])).toBeLessThan(0.02 * pico + 1e-6);
    }
  });

  it('a parte das folhas reage antes; a copa começa por ela e pesa na mola lenta', () => {
    const r = 2;
    const copa = serie(soproNaCopa, r);
    const folhas = serie(soproNasFolhas, r);
    const pc = Math.max(...copa.map(Math.abs));
    const pf = Math.max(...folhas.map(Math.abs));
    const tc = copa.findIndex((x) => Math.abs(x) === pc);
    const tf = folhas.findIndex((x) => Math.abs(x) === pf);
    expect(tf).toBeLessThan(tc);
    expect(pf).toBeGreaterThan(0.1 * pc);
    // No começo (antes do pico das folhas) quem anda é a parte rápida.
    const chegada = Math.round((r / SOPRO_VELOCIDADE) * 60);
    expect(Math.abs(folhas[chegada + 10])).toBeGreaterThan(0.5 * Math.abs(copa[chegada + 10]));
    let passo = 0;
    for (let i = 1; i < folhas.length; i++) passo = Math.max(passo, Math.abs(folhas[i] - folhas[i - 1]));
    expect(passo / pf).toBeLessThan(0.15);
  });

  it('a grama não muda: a onda some em SOPRO_VIDA mesmo com o uniforme vivo até a árvore voltar', () => {
    expect(SOPRO_VIDA_ARVORE).toBeGreaterThan(SOPRO_VIDA);
    expect(sopro(SOPRO_VIDA + 0.5)[5]).toBeCloseTo(FORCA, 5);
    expect(soproEm(sopro(SOPRO_VIDA + 0.1), 11.5, 11)).toEqual({ x: 0, z: 0 });
    expect(sopro(SOPRO_VIDA_ARVORE)[5]).toBe(0);
    expect(GLSL_SOPRO).toContain('vec2 soproFolhas(vec2 p)');
    expect(GLSL_SOPRO).toContain(SOPRO_VIDA_ARVORE.toFixed(4));
  });
});
