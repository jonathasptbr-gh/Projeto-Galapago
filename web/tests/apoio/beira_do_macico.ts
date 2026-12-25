/** DS23: a beira do maciço numa semente. As de `ds23_beira_do_macico*.test.ts` se repartem: só o preparo de cada uma leva ~5 s. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MARGEM_JANELA } from '../../src/sim/mapa/gerenciador';
import { alturaVisivelPeloTeto, estaticoDaJanela, type EstaticoJanela } from '../../src/sim/mapa/estatico_janela';
import { formasDaMontanha, type FormasDaMontanha } from '../../src/sim/mapa/formacoes_montanha';
import { gerarJanela, type MapaGerado } from '../../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import type { JogadorMicro, MundoMicro } from '../../src/sim/microfauna';

const DT = 1 / 20;

/** A thread principal: os módulos com a memória vazia, só com as bacias e as ravinas que vieram com a janela. */
async function principal(semente: number, mapa: MapaGerado, estatico: EstaticoJanela, formasVem: () => boolean) {
  vi.resetModules();
  const [H, R, F, P, E, EB, C, M] = await Promise.all([
    import('../../src/sim/mapa/hidrografia'), import('../../src/sim/mapa/relevo_formas'), import('../../src/sim/mapa/formacoes_montanha'), import('../../src/sim/mapa/montanha_pedra'),
    import('../../src/sim/mapa/estatico_janela'), import('../../src/sim/espera_bacias'), import('../../src/sim/cenario_vivo'), import('../../src/sim/microfauna'),
  ]);
  H.instalarBacias(semente, structuredClone(estatico.bacias!));
  R.instalarRavinas(semente, structuredClone(estatico.ravinas!));
  const espera = new EB.EsperaBacias(formasVem), lidos: Array<[number, number, number]> = [];
  const mundo: MundoMicro & { altura: (x: number, z: number) => number } = {
    prof: () => 0,
    bioma: () => 'planicie',
    junco: () => null,
    entorno: (x, z, raio) => espera.pronto(x, z, raio, semente),
    rocha: (x, z) => espera.rocha(x, z, semente),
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
    /** A vista lê o chão de cada planta. */
    assentar: () => { for (const q of cena.plantas) mundo.altura(q.x, q.z); },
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

export const beiraDoMacico = (semente: number) => describe(`DS23 — a beira do maciço (semente ${semente})`, () => {
  let mapa: MapaGerado, estatico: EstaticoJanela, formas: FormasDaMontanha;
  beforeAll(() => {
    const m = primeiraMontanha(semente);
    mapa = gerarJanela(Math.ceil((m.x + RAIO_MACICO) / 16) * 16, Math.round(m.z / 16) * 16 - 32, semente);
    estatico = estaticoDaJanela(mapa);
    formas = formasDaMontanha(semente);
  }, 60_000);

  const noMacico = (p: { x: number; z: number }): boolean => { const m = primeiraMontanha(semente); return Math.hypot(p.x - m.x, p.z - m.z) < RAIO_MACICO; };

  it('sem as formas nada nasce no maciço, por mais que demorem, e o resto do anel nasce já; com elas o maciço também, com as alturas da conta direta', async () => {
    expect(mapa.montanha).toBeUndefined();
    const p = await principal(semente, mapa, estatico, () => true);
    p.abrir();
    const naAbertura = p.cena.plantas.length;
    expect(naAbertura).toBeGreaterThan(0);
    p.correr(8);
    p.assentar();
    expect(p.temCaminhos()).toBe(false);
    expect(p.lidos.length).toBeGreaterThan(0);
    expect(p.cena.plantas.some(noMacico)).toBe(false);

    p.receber(formas);
    p.correr(3);
    p.assentar();
    expect(p.cena.plantas.some(noMacico)).toBe(true);
    for (const [a, b, h] of p.lidos) expect(h, `${a},${b}`).toBe(alturaVisivelPeloTeto(mapa, a, b));
  }, 60_000);

  it('o Worker das formas falha: a espera acaba, e o maciço não fica vazio', async () => {
    let vem = true;
    const p = await principal(semente, mapa, estatico, () => vem);
    p.correr(6);
    expect(p.cena.plantas.some(noMacico)).toBe(false);
    vem = false;
    p.correr(3);
    expect(p.cena.plantas.some(noMacico)).toBe(true);
  }, 60_000);
});
