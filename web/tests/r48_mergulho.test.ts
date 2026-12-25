import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { mundoDaJanela } from '../src/mundo_chunks';
import { PROF_NADO } from '../src/sim/agua';
import { Corpo, type Defs } from '../src/sim/corpo';
import { gerarJanela } from '../src/sim/mapa/janela';
import type { Cachoeira } from '../src/sim/mapa/cachoeiras';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { REGRA_MONTANHA, SUPERFICIE, type Mundo, type Terrenos } from '../src/sim/mundo';
import { pontoDaQueda, quedasDaMontanha } from './apoio/quedas';

const PX = 32, antes = MONTANHA.ligada;
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = antes; });

/** O mundo do corpo em volta da queda, com a água fixa ligada, e o ponto (px) a `ao`, `lado` u da borda. */
function cena(q: Cachoeira, s: number): { mundo: Mundo; em: (ao: number, lado?: number) => { x: number; y: number }; rumo: { x: number; y: number } } {
  const [x, z] = q.linha[0], ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
  const mundo = mundoDaJanela(gerarJanela(ox, oz, s), terrenosJson as unknown as Terrenos, { arvores: [], pois: [] } as never);
  mundo.agua = { lamina: (p) => aguaFixaEm(ox + p.x / PX, oz + p.y / PX, s)?.nivel ?? null, profNado: () => PROF_NADO };
  const em = (ao: number, lado = 0): { x: number; y: number } => { const [a, b] = pontoDaQueda(q, ao, lado); return { x: (a - ox) * PX, y: (b - oz) * PX }; };
  const a = em(0), b = em(1);
  return { mundo, em, rumo: { x: (b.x - a.x) / PX, y: (b.y - a.y) / PX } };
}

/** Do ponto, andando ou nadando na treliça de 0,5 u, dá para chegar a chão seco a `longe` u dele? */
function sai(mundo: Mundo, de: { x: number; y: number }, longe: number): boolean {
  const passo = PX / 2, fila = [[0, 0]], vistos = new Set(['0,0']), em = (i: number, j: number): { x: number; y: number } => ({ x: de.x + i * passo, y: de.y + j * passo });
  for (let k = 0; k < fila.length && k < 6000; k++) {
    const [i, j] = fila[k], p = em(i, j);
    if (Math.hypot(i, j) * 0.5 > longe && mundo.agua!.lamina(p) === null) return true;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const v = em(i + a, j + b), chave = `${i + a},${j + b}`;
      if (vistos.has(chave) || !mundo.dentro(mundo.celulaDe(v)) || !mundo.caminhoLivre(p, v, SUPERFICIE)) continue;
      vistos.add(chave);
      fila.push([i + a, j + b]);
    }
  }
  return false;
}

describe.each([1, 4, 42])('R48: o corpo na cachoeira (semente %i)', (s) => {
  it('salta da borda da queda alta, cai o tempo da altura, nada no poço e sai dele', () => {
    let altas = 0, noPoco = 0, saem = 0;
    for (const q of quedasDaMontanha(s, 260).filter((c) => c.alto > 5).slice(0, 4)) {
      const { mundo, em, rumo } = cena(q, s), corpo = new Corpo(acoesJson as unknown as Defs);
      corpo.pos = em(-0.45);
      corpo.olhar = { ...rumo };
      corpo._autoEspera = 1e9;
      const saida = mundo.apoioEm(corpo.pos);
      corpo.comandar({ acao: 'pular' }, mundo, []);
      let voou = 0;
      for (let k = 0; k < 240; k++) {
        corpo.passo(1 / 60, mundo, []);
        corpo._autoEspera = 1e9;
        if (corpo.noAr()) voou += 1 / 60; else if (voou > 0) break;
      }
      altas++;
      const desceu = saida - mundo.apoioEm(corpo.pos);
      if (desceu > 0.8 * q.alto) {
        noPoco++;
        expect(mundo.sustentadoEm(corpo.pos) || desceu <= REGRA_MONTANHA.puloDesce + 0.5, 'só a água funda ampara a queda alta').toBe(true);
        expect(voou).toBeGreaterThan(0.75 * Math.sqrt((2 * desceu) / 14));
      }
      if (sai(mundo, corpo.pos, 5)) saem++;
    }
    expect(altas).toBeGreaterThan(2);
    // Os outros param num degrau de rocha da parede, de onde se salta de novo.
    expect(noPoco / altas).toBeGreaterThanOrEqual(0.5);
    expect(saem).toBe(altas);
  }, 60_000);

  // Uma rocha grande no leito pode fazer da parede uma rampa que se vence a pé: é da rocha, e é rara.
  it('a pé ela não desce nem sobe a parede: a borda a segura', () => {
    let retas = 0, livres = 0;
    for (const q of quedasDaMontanha(s, 260).filter((c) => c.alto > 2).slice(0, 8)) {
      const { mundo, em } = cena(q, s);
      for (const lado of [-0.4, 0, 0.4].map((l) => l * q.meia[0])) {
        retas++;
        if (mundo.caminhoLivre(em(-0.6, lado), em(2, lado), SUPERFICIE) || mundo.caminhoLivre(em(2, lado), em(-0.6, lado), SUPERFICIE)) livres++;
      }
    }
    expect(retas).toBeGreaterThan(12);
    expect(livres / retas).toBeLessThan(0.2);
  }, 60_000);
});
