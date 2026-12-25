/**
 * DS23: na janela que por pouco não alcança o maciço, as formas da montanha não vêm com ela, e o anel dos vivos lê o
 * chão lá dentro. Ele espera as formas do Worker: a thread principal não traça caminho nenhum no quadro.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { alturaVisivelPeloTeto, estaticoDaJanela, type EstaticoJanela } from '../src/sim/mapa/estatico_janela';
import { formasDaMontanha, type FormasDaMontanha } from '../src/sim/mapa/formacoes_montanha';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import type { JogadorMicro, MundoMicro } from '../src/sim/microfauna';

const DT = 1 / 20;

/** A thread principal: os módulos com a memória vazia, só com as bacias e as ravinas que vieram com a janela. */
async function principal(semente: number, mapa: MapaGerado, estatico: EstaticoJanela, formasVem: () => boolean) {
  vi.resetModules();
  const [H, R, F, P, E, EB, C, M] = await Promise.all([
    import('../src/sim/mapa/hidrografia'), import('../src/sim/mapa/relevo_formas'), import('../src/sim/mapa/formacoes_montanha'), import('../src/sim/mapa/montanha_pedra'),
    import('../src/sim/mapa/estatico_janela'), import('../src/sim/espera_bacias'), import('../src/sim/cenario_vivo'), import('../src/sim/microfauna'),
  ]);
  H.instalarBacias(semente, structuredClone(estatico.bacias!));
  R.instalarRavinas(semente, structuredClone(estatico.ravinas!));
  const espera = new EB.EsperaBacias(formasVem), lidos: Array<[number, number, number]> = [];
  const mundo: MundoMicro & { altura: (x: number, z: number) => number } = {
    prof: () => 0,
    bioma: () => 'planicie',
    junco: () => null,
    entorno: (x, z, raio) => espera.pronto(x, z, raio, semente),
    altura: (x, z) => {
      const h = E.alturaVisivelPeloTeto(mapa, x, z);
      lidos.push([x, z, h]);
      return h;
    },
  };
  // O anel lê o chão de cada célula, como a vista ao assentar a planta e o bicho.
  const bioma = mundo.bioma;
  mundo.bioma = (x, z) => { mundo.altura(x, z); return bioma(x, z); };
  const cena = new C.CenarioVivo(semente), micro = new M.Microfauna(semente);
  const jog: JogadorMicro = { x: mapa.origem[0] + MARGEM_JANELA, z: primeiraMontanha(semente).z, movendo: true, correndo: true, noAr: false, nadando: false, escondida: false };
  return {
    lidos, cena,
    temCaminhos: () => P.temCaminhos(semente),
    receber: (f: FormasDaMontanha) => F.receberFormas(semente, structuredClone(f)),
    abrir: () => cena.prepararManchas(jog.x, jog.z, { ...mundo, tronco: () => null }, 0.3),
    correr: (s: number) => {
      for (let t = 0; t < s; t += DT) {
        espera.quadro(DT);
        // Sem `altura` no mundo dos bichos, a do chão dela não conta como leitura do anel.
        micro.passo(DT, jog, { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false }, { ...mundo, altura: undefined }, null);
        cena.passo(DT, jog, { posicao: 0.3, noite: false }, { ...mundo, tronco: () => null });
      }
    },
  };
}

describe.each([42, 7, 1234])('DS23 — a beira do maciço (semente %i)', (semente) => {
  let mapa: MapaGerado, estatico: EstaticoJanela, formas: FormasDaMontanha;
  beforeAll(() => {
    const m = primeiraMontanha(semente);
    mapa = gerarJanela(Math.ceil((m.x + RAIO_MACICO) / 16) * 16, Math.round(m.z / 16) * 16 - 32, semente);
    estatico = estaticoDaJanela(mapa);
    formas = formasDaMontanha(semente);
  }, 60_000);

  it('sem as formas o anel não lê nada, por mais que demorem; com elas lê, com as alturas da conta direta', async () => {
    expect(mapa.montanha).toBeUndefined();
    const p = await principal(semente, mapa, estatico, () => true);
    p.abrir();
    p.correr(8);
    expect(p.lidos.length).toBe(0);
    expect(p.temCaminhos()).toBe(false);

    p.receber(formas);
    p.correr(3);
    expect(p.cena.plantas.length).toBeGreaterThan(0);
    const { x, z } = primeiraMontanha(semente);
    expect(p.lidos.filter(([a, b]) => Math.hypot(a - x, b - z) < RAIO_MACICO).length).toBeGreaterThan(0);
    for (const [a, b, h] of p.lidos) expect(h, `${a},${b}`).toBe(alturaVisivelPeloTeto(mapa, a, b));
  }, 60_000);

  it('o Worker das formas falha: a espera acaba e o lugar não fica vazio', async () => {
    let vem = true;
    const p = await principal(semente, mapa, estatico, () => vem);
    p.correr(6);
    expect(p.lidos.length).toBe(0);
    vem = false;
    p.correr(3);
    expect(p.cena.plantas.length).toBeGreaterThan(0);
  }, 60_000);
});

it.each([42, 7])('DS23: semente %i: a espera olha os quatro lados: falta forma onde o anel entra no maciço, e só ali', async (semente) => {
  vi.resetModules();
  const { EsperaBacias, ESPERA_BACIAS_S } = await import('../src/sim/espera_bacias'), { MONTANHA } = await import('../src/sim/mapa/montanha');
  const { x, z } = primeiraMontanha(semente), e = new EsperaBacias(() => true), R = RAIO_MACICO + 30;
  // Esgotada a espera das bacias, só as formas ainda seguram a leitura.
  e.pronto(x + 2 * R, z, 1, semente);
  e.quadro(ESPERA_BACIAS_S);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    expect(e.pronto(x + a * R, z + b * R, 40, semente), `${a},${b}`).toBe(false);
    expect(e.pronto(x + a * R, z + b * R, 20, semente), `${a},${b}`).toBe(true);
  }
  MONTANHA.ligada = false;
  expect(e.pronto(x, z, 40, semente)).toBe(true);
});

describe('DS23 — o jogo', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  it('a espera sabe se as formas vêm, e o fim e a falha do Worker a soltam', () => {
    expect(main).toMatch(/new EsperaBacias\(\(\) => planoNoWorker !== null\)/);
    expect(main).toMatch(/const acabar = \(\): void => \{\n\s+w\.terminate\(\);\n\s+planoNoWorker = null;/);
    expect(main).toMatch(/w\.onerror = acabar;\n\s+w\.postMessage\(\{ formasDe: semente \}/);
  });
  it('no boot, o fogo usa a serra que o Worker mandou: refazê-la leria a rocha a frio', () => {
    const doBoot = main.slice(main.indexOf("marcarBoot('mapa')"), main.indexOf("marcarBoot('aquecerTroca')")).match(/fogoDaJanela\(.*\)/g)!;
    expect(doBoot.length).toBe(2);
    for (const f of doBoot) expect(f).toContain('feito?.estatico?.serra');
  });
});
