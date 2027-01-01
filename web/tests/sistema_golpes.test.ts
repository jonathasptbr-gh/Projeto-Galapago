/** O que a boca dela alcança no jogo (`sistemas/golpes`): o mesmo chão, sem parede nem tronco de árvore no meio. */
import { describe, expect, it } from 'vitest';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { colisoresDe } from '../src/sim/contato';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarGolpes } from '../src/sistemas/golpes';
import type { FatosDoCorpo, Jogo, Quadro } from '../src/sistemas/tipos';
import { DT, Mesa } from './apoio/mesa';

const PX = 32;
function montar(alvo: { x: number; z: number }, chao: (x: number, z: number) => number, tipo: 'bicho' | 'tronco' = 'bicho') {
  const m = new Mesa(), { corpo, mundo } = m, buscas = { bicho: 0, tronco: 0 };
  const a: AlvoDeGolpe = { id: 'a', tipo, pos: v2(alvo.x, alvo.z), raio: 0.16, kg: 0.3, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {} };
  const lista = (t: typeof tipo) => (...q: unknown[]): void => { buscas[t]++; if (t === tipo) (q.at(-1) as (a: AlvoDeGolpe) => void)(a); };
  const golpes = criarGolpes({
    janela: { mundo },
    chao: { px: (x: number, z: number) => v2(x * PX, z * PX), fundura: () => 0, comLaje: chao, cena: (p: Vec2, s = { x: 0, z: 0 }) => Object.assign(s, { x: p.x / PX, z: p.y / PX }) },
    criatura: { corpo, sobra: () => 0, medidas: () => ({ meio_m: 0.5 }), ator: () => ({ adiante: () => 0.6 }) },
    fauna: { alvos: lista('bicho') }, troncos: { alvos: lista('tronco') },
  } as unknown as Jogo);
  const quadro = (n = 1): void => { for (let k = 0; k < n; k++) golpes.passo({ dt: DT } as Quadro, { corpo, eventos: [], impactos: [], crateras: [] } as unknown as FatosDoCorpo); };
  return { corpo, mundo, quadro, buscas, morde: (): boolean => { corpo.golpear(null); quadro(12); return !!corpo.golpes.preso; } };
}
/** Ela, em metros, no começo da mesa. */
const ELA = { x: 200 / PX, z: 20 };

describe('o que a boca alcança', () => {
  it.each([1, 7, 23, 42, 99])('no mesmo chão, sim; embaixo ou em cima do paredão, não; semente %i', (s) => {
    const r = new Rng(s), a = { x: ELA.x + 0.8 + r.next() * 0.5, z: ELA.z + (r.next() - 0.5) * 0.4 };
    for (const tipo of ['bicho', 'tronco'] as const) for (const [d, pega] of [[0, true], [0.5, true], [-6, false], [6, false]] as const) {
      expect(montar(a, (x) => (x > ELA.x + 0.5 ? d : 0), tipo).morde(), `${tipo} a ${d} m`).toBe(pega);
    }
  });

  it.each([1, 7, 23, 42, 99])('por trás de uma árvore ou pedra alta, não; por cima da pedra baixa, sim; semente %i', (s) => {
    const r = new Rng(s), a = { x: ELA.x + 1.1 + r.next() * 0.3, z: ELA.z };
    for (const [altura, pega] of [[3, false], [0.3, true]] as const) {
      const j = montar(a, () => 0), c = v2((ELA.x + 0.6) * PX, ELA.z * PX);
      colisoresDe(j.mundo).definir('flora', [{ tipo: 'pedra', a: c, b: c, raio: 6, altura }]);
      expect(j.morde(), `${altura} m`).toBe(pega);
    }
  });

  it('correndo, só os bichos são procurados: os troncos ficam para a mordida', () => {
    const j = montar({ x: 50, z: 50 }, () => 0);
    j.corpo.correndo = () => true;
    j.corpo.emDeslocamento = () => true;
    j.quadro(30);
    expect(j.buscas).toEqual({ bicho: 30, tronco: 0 });
    j.corpo.golpear(null);
    j.quadro(12);
    expect(j.buscas.tronco).toBeGreaterThan(0);
  });
});
