import { describe, expect, it } from 'vitest';
import { Agua, BACIA_MAX, DESNIVEL_LAGO } from '../src/sim/agua';
import { criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { geometriaPocas } from '../src/agua_relevo_view';

/**
 * B1 (operador): na tempestade a água das poças nascia de repente em grande
 * volume — bolhas que subiam como nascente no meio do nada e se espalhavam.
 * Três causas na simulação: a gota de uma bacia inteira (até ~2 mil células)
 * assentava numa célula só (13 cm em 1/30 s); a faixa nova da troca de janela
 * despejava a chuva guardada no mesmo ponto (7,7 u); e a poça rasa isolada
 * (A7d) ficava até 6 cm ACIMA do chão, um platô redondo de água. A tempestade
 * em janelas reais está em `agua_tempestade.test.ts`.
 */

/** Bacia redonda: o chão sobe 0,02 por célula de distância ao centro. */
function tigela(n = 15): Agua {
  const g = new Agua(n, n, { campo: { evaporacao: 0 } });
  const c = (n - 1) / 2;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) g.definirChao({ x, y: z }, Math.hypot(x - c, z - c) * 0.02);
  return g;
}

describe('B1 — a água que chega a uma depressão enche pelo nível', () => {
  it('a bacia enche plana, sem monte no ponto de chegada, e conserva o volume', () => {
    const g = tigela();
    const centro = 7 * 15 + 7;
    const kept = g.encherBacia(centro, 0.5);
    expect(kept).toBeCloseTo(0.5, 5);
    expect(g.total()).toBeCloseTo(0.5, 5);
    const nivel = g.chao[centro] + g.agua[centro];
    let molhadas = 0;
    for (let i = 0; i < g.agua.length; i++) {
      if (!(g.agua[i] > 0)) continue;
      molhadas++;
      expect(g.chao[i] + g.agua[i]).toBeCloseTo(nivel, 5);
    }
    expect(molhadas).toBeGreaterThan(20);
    // Antes: 0,5 u numa célula só.
    expect(g.agua[centro]).toBeLessThan(0.1);
  });

  it('pouca água vai direto para a célula (a película da chuva no plano continua)', () => {
    const g = new Agua(5, 5);
    expect(g.encherBacia(12, DESNIVEL_LAGO * 0.5)).toBeCloseTo(DESNIVEL_LAGO * 0.5, 9);
    expect(g.agua[12]).toBeCloseTo(DESNIVEL_LAGO * 0.5, 9);
    expect(g.agua[11]).toBe(0);
  });

  it('passou do vertedouro, desce e enche a bacia de baixo', () => {
    // Duas covas em x = 2 e x = 8; a soleira em x = 4 é mais alta que o lado de x = 8.
    const g = new Agua(11, 1, { campo: { evaporacao: 0 } });
    const chao = [0.2, 0.1, 0, 0.1, 0.12, 0.1, 0.05, 0, -0.1, 0, 0.3];
    chao.forEach((h, x) => g.definirChao({ x, y: 0 }, h));
    g.encherBacia(2, 0.5);
    expect(g.total()).toBeCloseTo(0.5, 5);
    // A cova de cima fica no nível da soleira; o resto foi para a de baixo.
    expect(g.chao[2] + g.agua[2]).toBeCloseTo(0.12, 4);
    expect(g.agua[8]).toBeGreaterThan(0.1);
    for (let x = 5; x <= 9; x++) if (g.agua[x] > 0) expect(g.chao[x] + g.agua[x]).toBeCloseTo(g.chao[8] + g.agua[8], 4);
  });

  it('a bacia que chega ao nível do rio não sobe acima dele: o resto é sorvido', () => {
    const g = new Agua(9, 1, { campo: { evaporacao: 0 } });
    for (let x = 0; x < 9; x++) g.definirChao({ x, y: 0 }, Math.abs(x - 3) * 0.05);
    g.rio({ x: 8, y: 0 }, 0.05); // superfície do rio: 0,25 + 0,05
    const ficou = g.encherBacia(3, 5);
    expect(ficou).toBeLessThan(5);
    expect(g.total() - 0.05).toBeCloseTo(ficou, 4);
    for (let x = 0; x < 8; x++) expect(g.chao[x] + g.agua[x]).toBeLessThanOrEqual(0.3 + 1e-4);
  });

  it('a região tem teto de células (custo limitado)', () => {
    const g = new Agua(40, 40);
    expect(g.encherBacia(20 * 40 + 20, 10)).toBeCloseTo(10, 4);
    let molhadas = 0;
    for (let i = 0; i < g.agua.length; i++) if (g.agua[i] > 0) molhadas++;
    expect(molhadas).toBeLessThanOrEqual(BACIA_MAX);
  });
});

describe('B1 — a poça rasa isolada fica no chão, não acima dele', () => {
  function plano(): Agua {
    const g = new Agua(7, 7, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 7; z++) for (let x = 0; x < 7; x++) g.definirChao({ x, y: z }, 1);
    const b = new Float32Array(49);
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) b[z * 7 + x] = 0.06;
    g.bolsao = b;
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) g.definirAgua({ x, y: z }, 0.06);
    return g;
  }

  it('cheia, a superfície fica no nível do chão e a água não escorre', () => {
    const g = plano();
    expect(g.fundo(3 * 7 + 3)).toBeCloseTo(0.94, 6);
    for (let k = 0; k < 90; k++) g.passo(1 / 30);
    for (let i = 0; i < 49; i++) expect(g.fundo(i) + g.agua[i]).toBeLessThanOrEqual(1 + 1e-6);
    expect(g.agua[3 * 7 + 3]).toBeCloseTo(0.06, 6);
    expect(g.agua[0]).toBe(0);
  });

  it('o que passa da borda escorre só pelo excesso', () => {
    const g = plano();
    g.definirAgua({ x: 3, y: 3 }, 0.12);
    for (let k = 0; k < 300; k++) g.passo(1 / 30);
    // O excesso (6 cm) se espalhou; nenhuma célula fica 2 cm acima do chão.
    for (let i = 0; i < 49; i++) expect(g.fundo(i) + g.agua[i]).toBeLessThan(1.02);
  });

  it('desenho: a lâmina da poça rasa cheia fica no chão, com o mesmo contorno', () => {
    const campo = criarCampoNiveis([0, 0], 7, 7, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const com = plano();
    const sem = plano();
    sem.bolsao = null;
    const geoCom = geometriaPocas(com, mapa);
    const geoSem = geometriaPocas(sem, mapa);
    const yMax = (geo: ReturnType<typeof geometriaPocas>): number => {
      const p = geo.getAttribute('position');
      let m = -Infinity;
      for (let i = 0; i < p.count; i++) m = Math.max(m, p.getY(i));
      return m;
    };
    // Sem a microdepressão a mesma água é um platô de ~6 cm (a "bolha").
    expect(yMax(geoSem)).toBeGreaterThan(1.05);
    expect(yMax(geoCom)).toBeLessThan(1.015);
    // Contorno, cobertura e profundidade visual iguais: a poça continua à vista.
    for (const nome of ['margemAgua', 'profAgua']) {
      const a = geoCom.getAttribute(nome), b = geoSem.getAttribute(nome);
      expect(a.count).toBe(b.count);
      for (let i = 0; i < a.count; i++) expect(a.getX(i)).toBeCloseTo(b.getX(i), 6);
    }
    geoCom.dispose();
    geoSem.dispose();
  });
});
