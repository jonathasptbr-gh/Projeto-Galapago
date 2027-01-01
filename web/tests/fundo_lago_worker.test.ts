import { beforeEach, expect, it, vi } from 'vitest';

/**
 * O FUNDO DOS LAGOS VEM DO WORKER: o voto lê a rocha em volta do lago, e no pé da montanha a primeira leitura passa
 * de um quadro. A cor das poças da beira o pede na thread principal: com os fundos da janela recebidos, ela não vota nenhum.
 */
vi.mock('../src/sim/mapa/habitat', { spy: true });
const LADO = 80;
/** Uma thread nova: as memórias dos módulos começam vazias. */
const thread = async () => {
  vi.resetModules();
  const [fundo, relevo, habitat] = await Promise.all([import('../src/sim/mapa/fundo_lago'), import('../src/sim/mapa/relevo'), import('../src/sim/mapa/habitat')]);
  return { ...fundo, ...relevo, votou: () => vi.mocked(habitat.pesosHabitat).mock.calls.length };
};
beforeEach(() => void vi.clearAllMocks());

/** Janelas com lago no miolo, na borda e só com o rio dele. */
it.each([[42, -604, -453], [42, -725, 143], [7, 332, 571], [42, 384, 90], [99, 3, -707]])('semente %i, janela (%i, %i)', async (s, ox, oz) => {
  const celulas = Array.from({ length: LADO * LADO }, (_, i) => [ox + (i % LADO) + 0.5, oz + Math.floor(i / LADO) + 0.5] as const);
  const cores = (t: Awaited<ReturnType<typeof thread>>): unknown[] => celulas.map(([x, z]) => { const a = t.aguaFixaEm(x, z, s); return a && t.fundosEm(x, z, a, s); });
  const la = await thread(), fundos = la.fundosNaArea(ox, oz, ox + LADO, oz + LADO, s), certas = cores(la);
  expect(fundos.length).toBeGreaterThan(0);
  expect(la.votou()).toBeGreaterThan(0);

  vi.clearAllMocks();
  const aqui = await thread();
  aqui.receberFundos(s, structuredClone(fundos));
  expect(cores(aqui)).toEqual(certas);
  expect(aqui.votou()).toBe(0);
});
