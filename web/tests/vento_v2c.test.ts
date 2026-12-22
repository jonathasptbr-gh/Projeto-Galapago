/**
 * V2c (operador, 2026-12-14): a resposta à brisa pela ALTURA. A grama dá um
 * tremido rápido e curto e assenta antes do fim do sopro; a planta alta
 * inclina mais e balança devagar, como pêndulo. Uma lei contínua pela altura
 * (`sim/resposta_altura`), lida pelos shaders via `sim/vento_porte`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRISA_CAUDA, BRISA_DURACAO, BRISA_FOLGA, BRISA_TRANCO, BRISAS_MAX, brisasPerto, soproDaCelula } from '../src/sim/brisas';
import { BRISA_GANHO_EXPOENTE, leiDaAltura, respostaBrisaEm, GLSL_RESPOSTA_ALTURA } from '../src/sim/resposta_altura';
import { respostaDaBrisa } from './resposta_brisa';
import { GLSL_VENTO_PORTE, PORTES, balancoDaPonta } from '../src/sim/vento_porte';
import { Vento } from '../src/sim/vento';
import ventoJson from '../../dados/vento.json';

const PIXEL = 25 / 800;
const RUMO = { x: Math.cos(0.6), y: Math.sin(0.6) };
const DT = 0.01;
const VIDA = BRISA_DURACAO + BRISA_CAUDA;

/** A resposta ao longo da vida de um sopro de força 1. */
function curva(h: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < VIDA + 0.5; s += DT) out.push(respostaDaBrisa(s, h));
  return out;
}

function pico(c: number[]): number {
  return Math.max(...c.map(Math.abs));
}

/** Último instante (s) em que a resposta passa de `frac` do pico. */
function assenta(c: number[], frac = 0.1): number {
  const p = pico(c);
  let ultimo = 0;
  c.forEach((v, i) => {
    if (Math.abs(v) > frac * p) ultimo = i * DT;
  });
  return ultimo;
}

/** Período medido: o dobro da distância média entre trocas de sinal do balanço. */
function periodoMedido(h: number): number {
  const lei = leiDaAltura(h);
  const zeros: number[] = [];
  let antes = 0;
  // Só o balanço (sem a parte deitada): a parte que oscila.
  for (let s = BRISA_TRANCO + 0.001; s < BRISA_TRANCO + 4 * lei.tau; s += 0.001) {
    const u = s - BRISA_TRANCO;
    const v = Math.exp(-u / lei.tau) * Math.sin((2 * Math.PI * u) / lei.periodo);
    if (antes !== 0 && Math.sign(v) !== Math.sign(antes)) zeros.push(s);
    antes = v;
  }
  return (2 * (zeros[zeros.length - 1] - zeros[0])) / (zeros.length - 1);
}

describe('V2c — a lei pela altura', () => {
  const alturas = [0.15, 0.3, 0.45, 0.7, 1.0, 1.4, 2.0, 3.0];

  it('período, amortecimento e amplitude crescem com a altura (contínuo, sem tabela)', () => {
    for (let i = 1; i < alturas.length; i++) {
      const a = leiDaAltura(alturas[i - 1]);
      const b = leiDaAltura(alturas[i]);
      expect(b.periodo).toBeGreaterThan(a.periodo);
      expect(b.tau).toBeGreaterThanOrEqual(a.tau);
      expect(b.amplitude).toBeGreaterThan(a.amplitude);
      expect(b.deita).toBeGreaterThan(a.deita);
      expect(pico(curva(alturas[i]))).toBeGreaterThan(pico(curva(alturas[i - 1])));
    }
    // Contínua: um passo pequeno na altura muda pouco a resposta.
    for (const h of [0.4, 1.0, 2.5]) {
      expect(Math.abs(pico(curva(h + 0.01)) - pico(curva(h)))).toBeLessThan(0.02);
    }
  });

  it('o período segue o pêndulo (∝ √altura) e é o que a planta faz de fato', () => {
    const a = leiDaAltura(0.4).periodo;
    const b = leiDaAltura(1.6).periodo;
    expect(b / a).toBeCloseTo(2, 5);
    for (const h of [0.4, 1.2]) expect(periodoMedido(h)).toBeCloseTo(leiDaAltura(h).periodo, 1);
  });

  it('a grama treme rápido e curto e assenta muito antes do fim do sopro', () => {
    for (const h of [0.2, 0.3, 0.4, 0.5]) {
      const c = curva(h);
      expect(assenta(c), `h ${h}`).toBeLessThan(0.6 * BRISA_DURACAO);
      expect(leiDaAltura(h).periodo).toBeLessThan(0.7);
      // Deitada quase nada: no meio do sopro, já assentada.
      expect(Math.abs(respostaDaBrisa(BRISA_DURACAO / 2 + 0.5, h))).toBeLessThan(0.1 * pico(c));
    }
    // Mesmo a grama mais alta (0,7 u) assenta antes do fim do sopro.
    expect(assenta(curva(0.7))).toBeLessThan(BRISA_DURACAO);
    // Na tela: o capim de 0,4 u anda ~1–3 px no tranco, e < 0,3 px depois.
    const p = pico(curva(0.4));
    const px = balancoDaPonta(PORTES.capim, 0.4, 0.2, 0, 0, 0, 0, p) / PIXEL;
    expect(px).toBeGreaterThan(1);
    expect(px).toBeLessThan(3);
    const depois = balancoDaPonta(PORTES.capim, 0.4, 0.2, 0, 0, 0, 0, respostaDaBrisa(3.5, 0.4)) / PIXEL;
    expect(Math.abs(depois)).toBeLessThan(0.6);
  });

  it('a planta alta inclina mais e oscila devagar algumas vezes', () => {
    for (const h of [1.2, 2.0, 3.0]) {
      const c = curva(h);
      expect(assenta(c)).toBeGreaterThan(assenta(curva(0.4)) + 2);
      // Algumas idas e voltas: os extremos da curva (viradas do balanço).
      let viradas = 0;
      for (let i = 1; i < c.length - 1; i++) {
        if ((c[i] - c[i - 1]) * (c[i + 1] - c[i]) < 0) viradas++;
      }
      expect(viradas, `h ${h}`).toBeGreaterThanOrEqual(4);
      expect(leiDaAltura(h).periodo).toBeGreaterThan(0.9);
    }
  });

  it('o mesmo sopro dá resposta proporcional em portes diferentes', () => {
    // Período/√h e amortecimento/h constantes fora dos limites da lei.
    for (const h of [0.3, 0.6, 1.2, 2.0]) {
      const l = leiDaAltura(h);
      expect(l.periodo / Math.sqrt(h)).toBeCloseTo(leiDaAltura(0.5).periodo / Math.sqrt(0.5), 6);
      expect(l.tau / h).toBeCloseTo(leiDaAltura(0.5).tau / 0.5, 6);
      const e = BRISA_GANHO_EXPOENTE;
      expect(l.amplitude / h ** e).toBeCloseTo(leiDaAltura(0.5).amplitude / 0.5 ** e, 6);
    }
    // Força proporcional: o dobro do sopro, o dobro da resposta, em qualquer altura.
    const b1 = new Float32Array(BRISAS_MAX * 4);
    b1.set([10, 10, 0.5, 2.0]);
    const b2 = new Float32Array(BRISAS_MAX * 4);
    b2.set([10, 10, 1.0, 2.0]);
    for (const h of [0.3, 1.2, 2.5]) {
      expect(respostaBrisaEm(b2, 11, 9, h)).toBeCloseTo(2 * respostaBrisaEm(b1, 11, 9, h), 6);
    }
    // A planta alta, no mesmo ponto e no mesmo sopro, sempre anda mais na ponta.
    const baixa = pico(curva(0.4)) * 0.4;
    const alta = pico(curva(1.6)) * 1.6;
    expect(alta).toBeGreaterThan(4 * baixa);
  });

  it('sem pop: começa em zero, some suave e não passa da vida do sopro', () => {
    for (const h of [0.3, 1.2, 3.0, 6.0]) {
      const c = curva(h);
      expect(Math.abs(c[0])).toBeLessThan(1e-9);
      let salto = 0;
      for (let i = 1; i < c.length; i++) salto = Math.max(salto, Math.abs(c[i] - c[i - 1]));
      // Pop seria um salto acima do que o próprio balanço anda em DT.
      expect(salto, `h ${h}`).toBeLessThan((1.5 * pico(c) * 2 * Math.PI * DT) / leiDaAltura(h).periodo);
      expect(respostaDaBrisa(VIDA, h)).toBe(0);
      expect(respostaDaBrisa(VIDA + 1, h)).toBe(0);
    }
    // A cauda cabe na calma: no mesmo ponto não há dois sopros vivos juntos.
    expect(BRISA_CAUDA).toBeLessThanOrEqual(BRISA_FOLGA);
  });

  it('a cauda nunca encosta no sopro seguinte da mesma célula', () => {
    const passo = 0.05;
    for (const semente of [0, 42, 1234]) {
      let ultima: number | null = null;
      let recomecos = 0;
      for (let t = 0; t < 2000; t += passo) {
        const b = soproDaCelula(3, -2, t, RUMO, semente);
        if (!b) continue;
        // A idade voltou: é outro sopro (com ou sem pausa no meio). O anterior tinha chegado ao fim da vida.
        if (ultima !== null && b.s < ultima) {
          recomecos++;
          expect(ultima, `semente ${semente}, t ${t}`).toBeGreaterThan(VIDA - 2 * passo);
        }
        ultima = b.s;
      }
      expect(recomecos, `semente ${semente}`).toBeGreaterThan(20);
    }
  });

  it('o que o shader lê (Vento.brisasPerto) dá a resposta da regra, na cauda também', () => {
    const v = new Vento(ventoJson);
    v.semente = 42;
    const saida = new Float32Array(BRISAS_MAX * 4);
    const aqui = { x: 131, y: -47 };
    let naCauda = 0;
    for (let k = 0; k < 1500; k++) {
      v.avancar(0.1);
      v.brisasPerto(saida, BRISAS_MAX, aqui);
      const pura = new Float32Array(BRISAS_MAX * 4);
      brisasPerto(pura, BRISAS_MAX, aqui, v.tempo, v.uniformizar(aqui).direcao, 42);
      expect(Array.from(pura)).toEqual(Array.from(saida));
      for (let i = 0; i < BRISAS_MAX; i++) if (saida[i * 4 + 2] > 0 && saida[i * 4 + 3] > BRISA_DURACAO) naCauda++;
    }
    expect(naCauda).toBeGreaterThan(5);
  });

  it('o shader tem a lei da altura e toda a vegetação passa a altura', () => {
    expect(GLSL_VENTO_PORTE).toContain(GLSL_RESPOSTA_ALTURA);
    expect(GLSL_VENTO_PORTE).toContain('float ventoPorte(vec2 p, float fase, float ritmo, float altura)');
    // Só a versão com a altura (a de 3 argumentos saiu: nenhum shader a chamava).
    expect(GLSL_VENTO_PORTE).not.toContain('float ventoPorte(vec2 p, float fase, float ritmo) {');
    // Grama, cartão, flor, beira e a flora do sub-bosque chamam com a altura.
    const fonte = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    const chamadas = [...fonte('grama_view.ts').matchAll(/ventoPorte\(([^;]*)\)\s*,\s*-/g), ...fonte('sim/tomba_planta.ts').matchAll(/ventoPorte\(([^;]*)\)\s*,\s*-/g),
      // R11: a flor (da grama e da rasteira) chama em sim/flor_vento, com a altura dela (fh).
      ...fonte('sim/flor_vento.ts').matchAll(/ventoPorte\(([^;]*)\)\s*,\s*-/g)];
    expect(chamadas.length).toBe(5);
    for (const m of chamadas) expect(m[1]).toMatch(/,\s*(gramaH|cartaoH|fh|beiraAltura|plantaAltura)$/);
  });

  it('a grama (curta) cala muito antes da planta alta no mesmo sopro', () => {
    // Pedido do operador: a grama balançava demais e por tempo demais.
    expect(assenta(curva(0.4))).toBeLessThan(0.45 * assenta(curva(2.0)));
    expect(leiDaAltura(2.0).periodo).toBeGreaterThan(2 * leiDaAltura(0.4).periodo - 0.1);
  });
});
