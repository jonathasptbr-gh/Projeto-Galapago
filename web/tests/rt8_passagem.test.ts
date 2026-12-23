/** RT8: com o relevo novo ninguém fica preso e os rios correm no fundo dos vales, em várias sementes. */
import { afterEach, describe, expect, it } from 'vitest';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { passagemAPe } from './apoio/passagem_a_pe';
import { riosNoVale } from './apoio/rios_no_vale';

const SEMENTES = [42, 20261130, 7, 1, 2, 3, 99, 1234];

afterEach(() => { RELEVO_NOVO.ligada = false; });

describe('RT8: passagem e rios', () => {
  it.each(SEMENTES)('semente %i: nada prende, e a parede é pouca', (s) => {
    RELEVO_NOVO.ligada = true;
    const [ix, iz] = inicioDoMundo(s);
    for (const [dx, dz] of [[-70, -70], [160, 60]]) {
      const r = passagemAPe(ix + dx, iz + dz, 140, s);
      expect(r.onde).toEqual([]);
      expect(r.ilhadas).toBeLessThan(0.004);
      expect(r.falesia).toBeLessThan(0.07);
    }
  });

  it.each(SEMENTES)('semente %i: B84, o rio só desce e corre com o chão ao lado mais alto', (s) => {
    RELEVO_NOVO.ligada = true;
    const r = riosNoVale(-280, -280, 280, 280, s);
    expect(r.pontos).toBeGreaterThan(700);
    // O raro ponto que sobe já subia: é a foz, onde a água de um rio puxa a do outro.
    expect(r.sobe).toBeLessThan(3);
    // Desligada: ~10% com um lado mais baixo e ~1% com os dois.
    expect(r.umLado / r.pontos).toBeLessThan(0.01);
    expect(r.crista).toBe(0);
  });
});
