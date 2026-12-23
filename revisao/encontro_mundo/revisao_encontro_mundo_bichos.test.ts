/** MONTANHA ligada: quantos bichos do chão nascem numa parede (declive > 48°) e quantos moram dentro de uma pedra que barra. */
import { expect, it } from 'vitest';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { biomaNoPonto } from '../src/sim/flora_f2';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { DEFS_MICRO, Microfauna } from '../src/sim/microfauna';
import { floraDoJogo } from './apoio/flora';
const ctx: any = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
it('bichos na parede', () => {
  const tot = { bichos: 0, parede: 0, naPedra: 0, declives: [] as number[], esp: {} as Record<string, number> };
  MONTANHA.ligada = true;
  try {
    const resumo = resumoDaFlora(floraDoJogo() as never);
    for (const s of [42, 12, 7]) {
      const m = primeiraMontanha(s);
      for (const [ax, az] of [[-40, -40], [60, 40], [-120, 20]]) {
        const ox = Math.floor((m.x + ax) / 16) * 16, oz = Math.floor((m.z + az) / 16) * 16;
        const d: any = prepararJanela(ox, oz, s, undefined, [], resumo, {});
        const y = (x: number, z: number): number => alturaVisivel(d.mapa, x, z);
        const mu: any = { prof: () => 0, borda: (x: number, z: number) => aguaComBordaEm(x, z, s).borda, junco: () => null, lama: () => 0, bioma: (x: number, z: number) => biomaNoPonto(x, z, s), altura: y };
        const col = d.floras.flatMap((f: any) => f.colisores), mf = new Microfauna(s), cel = DEFS_MICRO.populacao.celula_m;
        if (s === 42 && ax === -40) console.log('colisor', JSON.stringify(col[0]));
        for (let i = Math.ceil((ox + 4) / cel); i * cel < ox + 70; i++) for (let k = Math.ceil((oz + 4) / cel); k * cel < oz + 70; k++) for (const b of mf.daCelula(i, k, mu, ctx) as any[]) {
          const x = b.casaX, z = b.casaZ, g = Math.hypot(y(x + 0.4, z) - y(x - 0.4, z), y(x, z + 0.4) - y(x, z - 0.4)) / 0.8;
          tot.bichos++;
          if (g > 1.1) { tot.parede++; tot.esp[b.esp] = (tot.esp[b.esp] ?? 0) + 1; tot.declives.push(Math.round(Math.atan(g) * 57.3)); }
          if (col.some((c: any) => Math.hypot((c.x ?? c.cx) - x, (c.z ?? c.cz ?? c.y) - z) < (c.raio ?? c.r) * 0.8)) tot.naPedra++;
        }
      }
    }
  } finally { MONTANHA.ligada = false; }
  console.log(JSON.stringify(tot)); expect(tot.bichos).toBeGreaterThan(0);
}, 600000);
