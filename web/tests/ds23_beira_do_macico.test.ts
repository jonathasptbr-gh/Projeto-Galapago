/**
 * DS23: na janela que por pouco não alcança o maciço, as formas da montanha não vêm com ela, e o anel dos vivos lê o
 * chão lá dentro. As células de lá esperam as formas do Worker: a thread principal não traça caminho nenhum no quadro.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { beiraDoMacico } from './apoio/beira_do_macico';

beiraDoMacico(42);

it.each([42, 7])('DS23: semente %i: a célula espera a rocha dos quatro lados do maciço, e só perto dele', async (semente) => {
  vi.resetModules();
  const { EsperaBacias } = await import('../src/sim/espera_bacias'), { MONTANHA } = await import('../src/sim/mapa/montanha');
  const { x, z } = primeiraMontanha(semente), e = new EsperaBacias(() => true);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    expect(e.rocha(x + a * (RAIO_MACICO + 30), z + b * (RAIO_MACICO + 30), semente), `${a},${b}`).toBe(false);
    expect(e.rocha(x + a * (RAIO_MACICO + 34), z + b * (RAIO_MACICO + 34), semente), `${a},${b}`).toBe(true);
  }
  expect(new EsperaBacias(() => false).rocha(x, z, semente)).toBe(true);
  MONTANHA.ligada = false;
  expect(e.rocha(x, z, semente)).toBe(true);
});


it('DS23: a grama a 16,5 u do maciço procura pedra dentro dele, e a célula de lá espera', async () => {
  vi.resetModules();
  const semente = 7, x = 1120, z = 765;
  const [{ EsperaBacias }, { temCaminhos }, { zonasDaSerra }] = await Promise.all([import('../src/sim/espera_bacias'), import('../src/sim/mapa/montanha_pedra'), import('../src/sim/mapa/zonas_serra')]);
  expect(new EsperaBacias(() => true).rocha(x, z, semente)).toBe(false);
  zonasDaSerra(x, z, semente);
  expect(temCaminhos(semente)).toBe(true);
});

it('DS23: longe do maciço as manchas só se refazem quando ela muda de célula', async () => {
  const { CenarioVivo, DEFS_CENA } = await import('../src/sim/cenario_vivo'), cel = DEFS_CENA.manchas.celula_m, cena = new CenarioVivo(42);
  const mundo = { prof: () => 0, bioma: () => 'planicie', junco: () => null, tronco: () => null, rocha: () => true };
  const em = (x: number): number => { cena.prepararManchas(x, 1, mundo, 0.3); return cena.versaoPlantas; };
  const versao = em(0.1);
  for (let x = 0.2; x < cel; x += 0.1) expect(em(x), String(x)).toBe(versao);
  let trocas = 0;
  for (let k = 1; k < 9; k++) if (em(k * cel + 0.1) !== em((k - 1) * cel + 0.1)) trocas++;
  expect(trocas).toBeGreaterThan(0);
});

describe('DS23 — o jogo', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  it('a espera sabe se as formas vêm, e o fim e a falha do Worker a soltam', () => {
    expect(main).toMatch(/new EsperaBacias\(\(\) => planoNoWorker !== null\)/);
    expect(main).toMatch(/const acabar = \(\): void => \{\n\s+w\.terminate\(\);\n\s+planoNoWorker = null;/);
    expect(main).toMatch(/w\.onerror = acabar;\n\s+w\.postMessage\(\{ formasDe: semente \}/);
  });
  it('o fogo usa a serra que o Worker mandou, no boot e na troca com os extras vencidos por uma cratera: refazê-la leria a rocha a frio', () => {
    expect(main).toMatch(/if \(estatico\?\.serra\) serraDoMapa\.set\(mapa, estatico\.serra\);/);
    expect(main).toMatch(/pronto \?\? fogoDaJanela\(mapaJanela, .*, serraDoMapa\.get\(mapaJanela\)\)/);
    const doBoot = main.slice(main.indexOf("marcarBoot('mapa')"), main.indexOf("marcarBoot('aquecerTroca')")).match(/fogoDaJanela\(.*\)/g)!;
    expect(doBoot.length).toBe(2);
    for (const f of doBoot) expect(f).toContain('feito?.estatico?.serra');
  });
});
