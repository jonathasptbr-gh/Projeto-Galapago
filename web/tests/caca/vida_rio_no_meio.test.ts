// O caçador numa margem, ela NO SECO da outra, rio que ele não atravessa no meio (carnívoro: > agua_m; herbívoro: ≥ PROF_NADO).
// Guia (fauna, "Usar o terreno"): sem alcançá-la, ele encara da borda e desiste. ESPERADO: dano 0. Controle: parede no meio (MA4).
import { expect, it } from 'vitest';
import perigoJson from '../../../dados/perigo.json';
import { Cacadores, type ConsultasCacador, type DefsCacadores, type JogadorCacador } from '../../src/sim/cacadores';
import type { ConsultasPerigo, DefsPerigo } from '../../src/sim/perigo';
const DEFS = perigoJson.cacadores as unknown as DefsCacadores, P = perigoJson as unknown as DefsPerigo, DT = 1 / 60;
const NADO = 0.55;
function mundo(meia: number, prof: number, parede: boolean): ConsultasCacador & ConsultasPerigo {
  const meio = (x: number) => Math.abs(x) < meia;
  return { livre: (x) => (parede ? !meio(x) : !(meio(x) && prof >= NADO)), parede: (x) => parede && meio(x), prof: (x) => (!parede && meio(x) ? prof : 0), altura: () => 0, queimando: () => false, chamasAFerem: () => false, mata: () => 1, agua: () => true } as ConsultasCacador & ConsultasPerigo;
}
function luta(esp: 'carnivoro' | 'herbivoro', meia: number, prof: number, parede: boolean, seed: number) {
  const q = mundo(meia, prof, parede), cs = new Cacadores(DEFS, P.predador, seed); cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
  const jx = meia + 0.4;
  const jog = (z: number): JogadorCacador => ({ x: jx, z, noAr: false, escondido: false, dieta: 'onivora', comida: null, profAgua: 0, naPonte: false, porte: 0.6, vida: 1, corridaMax: 5 });
  // o lugar dele a 4 m da margem dele; ela passeia pela margem de cá
  cs.trazer(esp, { ...jog(0), x: -meia - 4 - 7 + 0 }, { ...q, livre: () => true }, 7);
  const c = cs.bichos[esp]!; Object.assign(c, { x: -meia - 4, z: 0, lugar: { x: -meia - 4, z: 0 }, wx: -meia - 4, wz: 0, cria: false, fome: 0.8 });
  let dano = 0, golpes = 0, xMax = -99; const ev = new Set<string>();
  for (let t = 0; t < 60; t += DT) { const z = 3 * Math.sin(t * 0.6); const r = cs.passo(DT, 1, jog(z), q); if (r.dano > 0) { dano += r.dano; golpes++; } xMax = Math.max(xMax, c.x); for (const e of r.eventos) ev.add(e); if (dano >= 1) break; }
  return { dano: +dano.toFixed(2), golpes, xMax: +xMax.toFixed(2), ev: [...ev].slice(0, 9).join(' ') };
}
it('rio entre os dois', () => {
  let ruim = 0;
  for (const esp of ['carnivoro', 'herbivoro'] as const) for (const larg of [1.5, 2.5, 3.5, 5]) for (const parede of [false, true]) {
    const rs = [1, 2, 3, 4, 5, 6].map((s) => luta(esp, larg / 2, 1, parede, s)), feridas = rs.filter((r) => r.dano > 0).length;
    console.log(`${esp}, ${parede ? 'PAREDE (controle)' : 'rio de 1 m de fundo'} de ${larg} m: ferida em ${feridas}/6; dano em 60 s ${rs.map((r) => r.dano).join(' ')}; ele chega até x ${Math.max(...rs.map((r) => r.xMax))} (margem dele ${-larg / 2}, ela em ${larg / 2 + 0.4})`);
    if (!parede) ruim += feridas; else if (feridas) console.log("   ^ a PAREDE também: a investida de 8–10 m o leva para o lado dela, e dali ele fere");
  }
  expect(ruim).toBe(0);
});
