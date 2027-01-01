/** B119: o bote mirado num paredão cai no pé dele desde a decolagem: não entra na parede nem volta no pouso. */
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { REGRA_RELEVO, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { add, distance, fromAngle, mul, v2 } from '../src/sim/vec';
import { chaoDoLugar, PX } from './apoio/subida_barranco';

describe('o bote contra o paredão da montanha', () => {
  it.each([5, 99, 3, 11, 42])('semente %i: cai onde o voo a leva, embaixo', (s) => {
    const mt = primeiraMontanha(s), voltas: string[] = [];
    let botes = 0, longe = 0;
    for (const [x, z] of [s % 2 ? [mt.x - 200, mt.z + 120] : [mt.x + 60, mt.z - 260]]) {
      const m = chaoDoLugar(x, z, 48, s), r = new Rng(s);
      for (let k = 0; k < 2000; k++) {
        const p = v2(r.range(8, 40) * PX, r.range(8, 40) * PX), rumo = fromAngle(r.range(0, 6.283));
        const c = new Corpo(acoesJson as unknown as Defs);
        const alvo = add(p, mul(rumo, c.comprimentoBote()));
        // Diante da parede: o fim do bote é alto demais, e o chão dela é firme.
        if (m.apoioEm(alvo) - m.apoioEm(p) < REGRA_RELEVO.puloSobe + 0.1 || m.falesiaEm(p) || !m.sobeDemais(p, alvo) || !m.andavel(m.celulaDe(p), SUPERFICIE)) continue;
        c.pos = { ...p };
        c.olhar = rumo;
        expect(c.comandar({ acao: 'pular' }, m, [])).toBe('ok: bote');
        // O quadro sem passo do corpo (tela mais rápida que ele) ainda não sabe onde ela cai: nada a avisar.
        expect(c.drenarEventos()).not.toContain('bote:on');
        botes++;
        let antes = c.pos, linha = c.pos;
        for (let q = 0; q < 60 && (q === 0 || c.noAr()); q++) { antes = { ...c.pos }; c.passo(1 / 60, m, []); if (c.drenarEventos().includes('bote:on')) linha = { ...c._boteAte }; }
        // O vento e o corte leem a linha do bote quando ele avisa: já é a de onde ela cai.
        expect(distance(linha, c.pos) / PX).toBeLessThan(0.2);
        const salto = distance(antes, c.pos) / PX;
        if (salto > 0.2) voltas.push(`${salto.toFixed(2)} u em (${(p.x / PX).toFixed(1)}, ${(p.y / PX).toFixed(1)})`);
        if (distance(c.pos, p) > PX) longe++;
        expect(m.pousoValido(p, c.pos, SUPERFICIE) || distance(c.pos, p) < 1).toBe(true);
      }
    }
    expect(botes).toBeGreaterThan(30);
    // Ela ainda avança até o pé da parede.
    expect(longe).toBeGreaterThan(botes * 0.3);
    expect(voltas).toEqual([]);
  });
});
