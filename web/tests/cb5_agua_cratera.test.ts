/**
 * CB5 — a cratera aberta no riacho: o rio de cima corre para dentro dela, também
 * onde ele é uma fila de células em diagonal (só a quina as liga) e onde o
 * trecho solto leva a nascente.
 */
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { Agua } from '../src/sim/agua';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { chuva } from './apoio/agua';

/** Até `max` pontos de rio da semente, longe uns dos outros. */
function pontosDeRio(s: number, max: number): [number, number][] {
  const vistos: [number, number][] = [];
  for (let x = -240; x <= 240; x += 7) for (let z = -240; z <= 240; z += 7) {
    for (let d = 0; d < 7; d++) {
      const a = aguaFixaEm(x + d + 0.5, z + 0.5, s);
      if (a?.tipo !== 'rio' || (a.poca ?? 0) > 0.5) continue;
      const c: [number, number] = [x + d + 0.5, z + 0.5];
      if (!vistos.some(([p, q]) => Math.hypot(p - c[0], q - c[1]) < 45)) vistos.push(c);
      break;
    }
    if (vistos.length >= max) return vistos;
  }
  return vistos;
}

describe('CB5 — a cratera no riacho não o seca', () => {
  it.each([42, 7, 1, 3])('semente %i: toda cratera em rio tem fonte e segue cheia', (s) => {
    let n = 0;
    for (const c of pontosDeRio(s, 8)) {
      const ox = Math.floor((c[0] - 40) / 16) * 16, oz = Math.floor((c[1] - 40) / 16) * 16;
      const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson);
      const i = Math.floor(c[1] - oz) * 80 + Math.floor(c[0] - ox);
      if (!g.rios.has(i)) continue;
      n++;
      const selo = { x: c[0], z: c[1], ...SELO_RELEVO.cratera };
      aplicarEdicoes(m.relevo!, [selo]);
      aguaSobreSelo(g, m, selo);
      expect(g.alimentadores.size, `cratera ${c}`).toBeGreaterThan(0);
      chuva(g, 0, 60);
      const antes = g.agua[i];
      chuva(g, 0, 20);
      // Sem fonte ela perdia de 2 a 3 cm nestes 20 s, até secar.
      expect(g.agua[i], `cratera ${c}`).toBeGreaterThan(0.1);
      expect(g.agua[i], `cratera ${c}`).toBeGreaterThan(antes - 0.015);
      // A janela refeita com o mesmo selo solta o mesmo trecho, com as mesmas fontes.
      const g2 = campoAguaDaJanela(m, aguaJson);
      expect([...g2.alimentadores].sort()).toEqual([...g.alimentadores].sort());
      expect([...g2.rios.keys()].sort()).toEqual([...g.rios.keys()].sort());
    }
    expect(n).toBeGreaterThan(5);
  });
});

describe('CB5 — a água pela quina', () => {
  /** Chão alto (2) com um degrau em diagonal: (1,1) em cima, (2,2) embaixo. */
  function diagonal(): Agua {
    const g = new Agua(4, 4, { campo: { evaporacao: 0 } });
    for (let i = 0; i < 16; i++) g.definirChao({ x: i % 4, y: i >> 2 }, 2);
    g.definirChao({ x: 1, y: 1 }, 0.5);
    g.definirChao({ x: 2, y: 2 }, 0);
    return g;
  }
  it('passa da mais alta para a mais baixa, nivela e conserva', () => {
    const g = diagonal();
    g.definirAgua({ x: 1, y: 1 }, 1);
    g.ligarQuina({ x: 1, y: 1 }, { x: 2, y: 2 });
    for (let k = 0; k < 600; k++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(1, 5);
    expect(0.5 + g.agua[5]).toBeCloseTo(g.agua[10], 1);
  });
  it('sem a quina ligada, a diagonal não passa', () => {
    const g = diagonal();
    g.definirAgua({ x: 1, y: 1 }, 1);
    for (let k = 0; k < 300; k++) g.passo(1 / 30);
    expect(g.agua[10]).toBe(0);
  });
  it('a fixa só dá água quando é fonte; a de baixo sorve', () => {
    for (const fonte of [true, false]) {
      const g = diagonal();
      g.rio({ x: 1, y: 1 }, 0.4, { x: 1, y: 0 }, 1);
      if (fonte) g.alimentar({ x: 1, y: 1 });
      g.ligarQuina({ x: 2, y: 2 }, { x: 1, y: 1 });
      for (let k = 0; k < 900; k++) g.passo(1 / 30);
      expect(g.agua[5]).toBeCloseTo(0.4, 6);
      if (fonte) expect(g.agua[10]).toBeCloseTo(0.9, 1);
      else expect(g.agua[10]).toBe(0);
    }
  });
});
