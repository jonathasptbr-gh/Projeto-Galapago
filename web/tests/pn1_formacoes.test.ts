import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { formacoesDaMontanha } from '../src/sim/mapa/formacoes_montanha';
import { NOMES_DA_MONTANHA, lugarDaMontanha, lugaresDasFormacoes } from '../src/sim/mapa/lugares_montanha';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, distanciaDaAguaDoRelevo, planoDoRelevo } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { ARCO } from '../src/sim/pedra_malha';

beforeAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = true; });
afterAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = false; });

/** Meia largura (u) da trilha pisada: o corpo passa por ela sem tocar os pés do arco. */
const TRILHA = 1.2;

describe.each([42, 7, 1, 1234, 99])('MONTANHA DE PEDRA: arcos e pináculos (semente %i)', (s) => {
  // À parte: é a maior conta, e cada caso cabe no tempo dele.
  it('o plano da montanha sai', () => { expect(planoDoRelevo(s)).toBeTruthy(); });

  it('o arco é um portão: a trilha passa pelo vão, com um pé de cada lado, no seco', () => {
    const arcos = formacoesDaMontanha(s).filter((f) => f.tipo === 'arco');
    expect(arcos.length).toBeGreaterThanOrEqual(1);
    expect(arcos.length).toBeLessThanOrEqual(2);
    for (const a of arcos) {
      expect((ARCO.pe - ARCO.raio) * a.escala).toBeGreaterThan(TRILHA + 0.3);
      expect(distanciaDaAguaDoRelevo(a.x, a.z, 7, s)).toBeGreaterThanOrEqual(7);
      const [p, q] = a.pes, l = Math.hypot(p.x - q.x, p.z - q.z), ux = (p.x - q.x) / l, uz = (p.z - q.z) / l;
      expect(caminhoEm(a.x, a.z, s, LONGE_DO_RELEVO).meio).toBeLessThan(0.6);
      for (const pe of a.pes) expect(caminhoEm(pe.x, pe.z, s, LONGE_DO_RELEVO).meio).toBeGreaterThan(pe.raio + TRILHA);
      for (let u = -3; u <= 3; u += 0.5) expect(inclinacaoJogoEm(a.x - uz * u, a.z + ux * u, s)).toBeLessThan(45);
    }
  });

  it('há pináculo, fincado abaixo do chão em volta e fora do caminho', () => {
    const m = primeiraMontanha(s), pinaculos = formacoesDaMontanha(s).filter((f) => f.tipo === 'pinaculo');
    expect(pinaculos.length).toBeGreaterThanOrEqual(1);
    expect(pinaculos.length).toBeLessThanOrEqual(3 * m.cumes.length);
    for (const p of pinaculos) {
      expect(p.afunda).toBeGreaterThanOrEqual(0.25);
      const [pe] = p.pes, fundo = alturaJogoEm(p.x, p.z, s) - p.afunda;
      expect(caminhoEm(p.x, p.z, s, LONGE_DO_RELEVO).beira).toBeGreaterThan(pe.raio);
      for (let k = 0; k < 8; k++) expect(alturaJogoEm(p.x + pe.raio * Math.cos(k * Math.PI / 4), p.z + pe.raio * Math.sin(k * Math.PI / 4), s)).toBeGreaterThan(fundo);
    }
  });
});

describe('MONTANHA DE PEDRA: o TELEPORTE', () => {
  it.each(NOMES_DA_MONTANHA)('leva a %s, no seco', (nome) => {
    const l = lugarDaMontanha(42, nome)!;
    expect(l).not.toBeNull();
    expect(aguaFixaEm(l.x, l.z, 42)).toBeNull();
  });

  it('e a um arco e a um pináculo', () => {
    expect(lugaresDasFormacoes(42).map((l) => l.nome)).toEqual(expect.arrayContaining(['arco', 'pinaculo']));
  });
});
