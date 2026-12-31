/** MA4b: em volta de toda cachoeira da montanha o chão é rocha, e pedra solta nenhuma cai em cima dela (as pedras dela: `montanha_pedra_quedas`). */
import { afterEach, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { cachoeirasNaArea, rochaDaCachoeira, type Cachoeira } from '../src/sim/mapa/cachoeiras';
import { pedraDaCobertura, type CobrePedra } from '../src/sim/mapa/chao_pedras';
import { coberturaDaMontanha, coberturaVazia, type CoberturaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { FECHA } from '../src/sim/mapa/formacoes_montanha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';

import { distAoSegmento } from '../src/sim/rng';

afterEach(() => { MONTANHA.ligada = false; });

function todas(s: number): Cachoeira[] {
  const m = primeiraMontanha(s), R = RAIO_MACICO;
  return cachoeirasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s);
}


describe('as cachoeiras com rocha', () => {
  it.each([42, 99])('semente %i: nenhuma pedra solta em cima da queda, e a rocha toma o lugar da grama', (s) => {
    MONTANHA.ligada = true;
    const quedas = todas(s).sort((a, b) => b.alto - a.alto), q = quedas[0], [x, z] = q.linha[0], chao = (a: number, b: number): number => alturaJogoEm(a, b, s);
    expect(quedas.length).toBeGreaterThan(40);
    for (const o of quedas.slice(0, 6)) {
      const [ox, oz] = o.linha[0], x0 = Math.floor(ox) - 12, z0 = Math.floor(oz) - 12;
      for (const p of pedrasDaMontanha(x0, z0, x0 + 24, z0 + 24, s, chao)) if (p.forma !== 'passo' && p.zona !== 'formacao') for (let i = 1; i < o.linha.length; i++) {
        expect(distAoSegmento(p.x, p.z, ...o.linha[i - 1], ...o.linha[i])).toBeGreaterThanOrEqual(Math.max(o.meia[i - 1], o.meia[i]) + FECHA * p.escala);
      }
    }
    // Junto da borda o chão é de rocha: quase nada de grama, e a rocha da queda à vista na maior parte.
    const c = coberturaVazia();
    let pontos = 0, grama = 0, molhados = 0, com: CoberturaMontanha | null = null;
    for (const o of quedas.filter((_, i) => i % 3 === 0)) for (let a = 0; a < 12; a++) {
      const r = o.meia[0] + 0.6 + 0.8 * (a % 2), px = o.linha[0][0] + r * Math.cos(a / 2), pz = o.linha[0][1] + r * Math.sin(a / 2);
      coberturaDaMontanha(px, pz, s, chao, c);
      expect(c.grama + c.rocha + c.terra + c.pedra).toBeCloseTo(1, 9);

      pontos++;
      grama += c.grama;
      if (c.queda > 0.6) { molhados++; if (c.queda > 0.9) com ??= { ...c }; }
    }
    expect(grama / pontos).toBeLessThan(0.02);
    expect(molhados / pontos).toBeGreaterThan(0.4);
    // A água lava a pedra miúda dali, e o chão rachado aparece.
    const lavada: CobrePedra = { solo: 0, seixo: 0, feitas: 0 }, seca: CobrePedra = { ...lavada };
    pedraDaCobertura({ ...com!, queda: 0 }, seca);
    expect(pedraDaCobertura(com!, lavada).solo).toBeLessThan(0.55 * seca.solo);
    MONTANHA.ligada = false;
    expect(rochaDaCachoeira(x, z, s)).toBe(0);
    expect(cachoeirasNaArea(x - 20, z - 20, x + 20, z + 20, s)).toEqual([]);
  }, 60_000);
});
