import { describe, expect, it } from 'vitest';
import type { ObjetoMapa } from '../src/sim/mundo';
import { v2 } from '../src/sim/vec';
import { Mesa } from './apoio/mesa';
import { semDesvio } from './apoio/sem_desvio';

/**
 * LR2 — a CORRIDA TRAVADA (docs/guias/criatura.md#gestos-e-traço), função aprovada pelo operador: correndo pelo
 * segurar, arrastar o mesmo dedo desenha a rota nova e, ao soltar, ela segue correndo. Do toque até parar, com o
 * caminho, os comandos e o corpo do jogo; o e2e `dois_dedos` confere com o dedo na tela.
 */

const DT = 1 / 30;

class Jogo extends Mesa {
  constructor(objetos: ObjetoMapa[] = []) {
    // Para os lados o traço rende o dobro: com metade da sensibilidade, 1 px do dedo é 1 px do chão.
    super({ objetos, dt: DT, le: { sensibilidade: () => 0.5 } });
    this.corpo.pos = v2(100, 240);
  }

  /** Com rota e correndo, arrasta o mesmo dedo e solta: a corrida fica travada. */
  travar(dx: number, dy = 0): void {
    this.tracoComum(600);
    expect(this.corpo._correndo()).toBe(false);
    this.segurar();
    expect(this.corpo.correndo()).toBe(true);
    this.arrastar(dx, dy);
    this.soltar();
  }
}

const correndo = (j: Jogo): boolean => j.corpo.correndo();

describe('corrida travada — do toque até parar', () => {
  it.each([[200, 0], [150, 60], [150, -60], [120, 100]])('o arrasto que começa devagar (%i, %i) também trava a corrida', (dx, dy) => {
    for (const px of [2, 3, 5]) {
      const j = new Jogo();
      j.tracoComum(600);
      j.segurar();
      expect(correndo(j)).toBe(true);
      const l = Math.hypot(dx, dy);
      // do limiar em diante, uns quadros de poucos px; depois o arrasto de sempre
      j.arrastar((dx / l) * 18, (dy / l) * 18, 1);
      j.arrastar((dx / l) * px * 2, (dy / l) * px * 2, 2);
      j.arrastar(dx, dy);
      j.soltar();
      j.rodar(0.2);
      expect(j.eventos).not.toContain('rota:fim');
      expect(correndo(j)).toBe(true);
    }
  });

  it('arrastar o mesmo dedo troca a rota sem parar a corrida, e ao soltar ela segue correndo', () => {
    const j = new Jogo();
    j.travar(500, 120);
    expect(correndo(j)).toBe(true);
    expect(j.eventos).not.toContain('sprint:off');
    // A rota é a nova: termina onde o dedo levou, para baixo do traço de antes.
    const fim = j.corpo.rota[j.corpo.rota.length - 1];
    expect(fim.y).toBeGreaterThan(320);
    const de = j.corpo.pos.x;
    j.rodar(1);
    expect(correndo(j)).toBe(true);
    // No mesmo tempo, o trote de um traço comum anda bem menos.
    const trote = new Jogo();
    trote.tracoComum(600);
    trote.rodar(1);
    const deTrote = trote.corpo.pos.x;
    trote.rodar(1);
    expect(j.corpo.pos.x - de).toBeGreaterThan(1.3 * (trote.corpo.pos.x - deTrote));
  });

  it('sem arrastar, soltar para a corrida', () => {
    const j = new Jogo();
    j.tracoComum(600);
    j.segurar();
    expect(correndo(j)).toBe(true);
    j.soltar();
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('outro traço não a para', () => {
    const j = new Jogo();
    j.travar(400);
    j.tracoComum(500, -60);
    expect(correndo(j)).toBe(true);
    j.rodar(0.5);
    expect(correndo(j)).toBe(true);
    expect(j.eventos).not.toContain('sprint:off');
  });
});

describe('corrida travada — o que a para', () => {
  const travada = (objetos?: ObjetoMapa[], dx = 500): Jogo => {
    const j = new Jogo(objetos);
    j.travar(dx);
    expect(correndo(j)).toBe(true);
    return j;
  };

  it('o fim da rota', () => {
    const j = travada([], 200);
    j.rodar(6);
    expect(j.corpo.emRota()).toBe(false);
    expect(correndo(j)).toBe(false);
  });

  it('o esbarrão na árvore, de quem não se desvia; o lobo a contorna e segue correndo', () => {
    const ir = (): ReturnType<typeof travada> => { const j = travada([{ tipo: 'arvore', celula: [22, 7] } as ObjetoMapa], 900); j.rodar(6); return j; };
    const lobo = ir();
    expect(lobo.eventos).not.toContain('esbarrao:arvore');
    expect(lobo.corpo.pos.x).toBeGreaterThan(24 * 32);
    const j = semDesvio(ir);
    expect(j.eventos).toContain('esbarrao:arvore');
    expect(correndo(j)).toBe(false);
    expect(j.corpo.pos.x).toBeLessThan(22.5 * 32);
  });

  it('o golpe, e a rota continua', () => {
    const j = travada();
    j.corpo.levarGolpe(v2(-1, 0), 20, 0.2);
    expect(correndo(j)).toBe(false);
    j.rodar(0.5);
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('o cansaço, nunca: corre até o fim do caminho', () => {
    const j = travada([], 1300);
    let s = 0;
    for (; j.corpo.emRota() && s < 30; s += DT) {
      expect(correndo(j)).toBe(true);
      j.rodar(DT);
    }
    expect(s).toBeGreaterThan(2.3); // mais do que a estamina antiga durava
    expect(s).toBeLessThan(30);
  });

  it('segurar de novo sem arrastar, e soltar', () => {
    const j = travada([], 900);
    j.segurar();
    expect(correndo(j)).toBe(true);
    j.soltar();
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });
});
