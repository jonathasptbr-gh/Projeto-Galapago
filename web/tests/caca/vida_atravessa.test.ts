// NO CHÃO DO JOGO: caçador vivo onde o jogo o põe (herbívoro: junto da água; carnívoro: qualquer chão livre) e ela a 3–8 m, do outro lado de água funda ou parede.
// Mede: (a) o corpo dele passa num quadro por cima do que `livre` recusa (rio ou paredão); (b) ele a fere com água que ele não atravessa no meio.
// ESPERADO: 0 e 0 (moverContornando não atravessa; guia fauna.md "Usar o terreno"). A mata não é exigida do lugar do carnívoro (só chão livre).
import { expect, it } from 'vitest';
import perigoJson from '../../../dados/perigo.json';
import terrenosJson from '../../../dados/terrenos.json';
import { campoAguaDaJanela, mundoDaJanela } from '../../src/mundo_chunks';
import { PROF_NADO } from '../../src/sim/agua';
import { Cacadores, type ConsultasCacador, type DefsCacadores, type Especie, type JogadorCacador } from '../../src/sim/cacadores';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { gerarJanela } from '../../src/sim/mapa/janela';
import type { ConsultasPerigo, DefsPerigo } from '../../src/sim/perigo';
import { Rng } from '../../src/sim/rng';
const DEFS = perigoJson.cacadores as unknown as DefsCacadores, P = perigoJson as unknown as DefsPerigo, DT = 1 / 60;
const SEM = (process.env.SEM ?? '42,7,1234,99,5,11').split(',').map(Number);
type Q = ConsultasCacador & ConsultasPerigo & { prof(x: number, z: number): number };
function doJogo(ox: number, oz: number, s: number): Q {
  const mapa = gerarJanela(ox, oz, s), mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), agua = campoAguaDaJanela(mapa);
  const px = (a: number, b: number) => ({ x: (a - ox) * 32, y: (b - oz) * 32 });
  const prof = (x: number, z: number) => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0; };
  const parede = (a: number, b: number) => prof(a, b) < PROF_NADO && mundo.falesiaEm(px(a, b));
  return { livre: (a, b) => mundo.andavel({ x: Math.floor(a - ox), y: Math.floor(b - oz) }, 'superficie') && prof(a, b) < PROF_NADO && !parede(a, b), parede, prof, altura: (a, b) => mundo.alturaEm(px(a, b)), encosta: (a, b) => mundo.fatorInclinacao(px(a, b)), queimando: () => false, chamasAFerem: () => false, mata: () => 1, agua: (x, z) => prof(x, z) > 0.05 };
}
it.each(SEM)('semente %i', (s) => {
  const [ix, iz] = inicioDoMundo(s), rng = new Rng(s);
  const n = { carnivoro: { casos: 0, passou: 0, feriu: 0, entre: 0, semDano: 0 }, herbivoro: { casos: 0, passou: 0, feriu: 0, entre: 0, semDano: 0 } }; let ex = '';
  for (const [dx, dz] of [[0, 0], [160, 0], [0, -160], [-160, 0], [0, 160], [240, 240]]) {
    const ox = Math.round((ix + dx - 40) / 16) * 16, oz = Math.round((iz + dz - 40) / 16) * 16, q = doJogo(ox, oz, s);
    for (const esp of ['carnivoro', 'herbivoro'] as Especie[]) for (let k = 0; k < 900; k++) {
      const lx = ox + rng.range(14, 66), lz = oz + rng.range(14, 66);
      if (!q.livre(lx, lz)) continue;
      if (esp === 'herbivoro' && !Array.from({ length: 8 }, (_, i) => i * Math.PI / 4).some((a) => q.agua!(lx + Math.cos(a) * DEFS.agua_m, lz + Math.sin(a) * DEFS.agua_m))) continue;
      const a = rng.range(0, 6.283), d = rng.range(3, 8), jx = lx + Math.cos(a) * d, jz = lz + Math.sin(a) * d;
      if (!q.livre(jx, jz) || q.prof(jx, jz) > 0.02) continue;
      const lim = esp === 'carnivoro' ? DEFS.saidas.terreno.agua_m : PROF_NADO - 1e-6;
      const fechado = (x0: number, z0: number, x1: number, z1: number): string => { const L = Math.hypot(x1 - x0, z1 - z0); for (let u = 0.05; u < L; u += 0.05) { const x = x0 + (x1 - x0) * u / L, z = z0 + (z1 - z0) * u / L; if (q.prof(x, z) > lim) return 'agua'; if (q.parede!(x, z)) return 'parede'; } return ''; };
      n[esp].casos++; if (!fechado(lx, lz, jx, jz)) continue; if (n[esp].entre >= 40) break; n[esp].entre++;
      const cs = new Cacadores(DEFS, P.predador, 5 + k); cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
      const jog = (t: number): JogadorCacador => { const w = 0.8 * Math.sin(t * 2); let x = jx - Math.sin(a) * w, z = jz + Math.cos(a) * w; if (!q.livre(x, z)) { x = jx; z = jz; } return { x, z, noAr: false, escondido: false, dieta: 'onivora', comida: null, profAgua: q.prof(x, z), naPonte: false, porte: 0.6, vida: 1, corridaMax: 5 }; };
      cs.trazer(esp, { ...jog(0), x: lx - 7, z: lz }, { ...q, livre: () => true }, 7);
      const c = cs.bichos[esp]!; Object.assign(c, { x: lx, z: lz, lugar: { x: lx, z: lz }, wx: lx, wz: lz, cria: false, fome: 0.8 });
      let passou = '', feriu = false;
      for (let t = 0; t < 25; t += DT) { const x0 = c.x, z0 = c.z, st = c.golpeT > 0 ? c.golpeTipo : c.estado, j = jog(t), r = cs.passo(DT, 1, j, q); if (!passou && fechado(x0, z0, c.x, c.z) && !fechado(x0, z0, x0 + 1e-3, z0) ) { passou = `${esp} ${st}: de (${x0.toFixed(1)}, ${z0.toFixed(1)}) a (${c.x.toFixed(1)}, ${c.z.toFixed(1)}) num quadro, ${fechado(x0, z0, c.x, c.z)} no meio, chão ${q.altura!(x0, z0).toFixed(1)} → ${q.altura!(c.x, c.z).toFixed(1)}`; } if (r.dano > 0 && fechado(x0, z0, j.x, j.z) === 'agua') feriu = true; }
      if (passou) { n[esp].passou++; if (n[esp].passou <= 2) ex += `\n   ${passou}`; } if (feriu) n[esp].feriu++;
    }
  }
  for (const esp of ['carnivoro', 'herbivoro'] as const) { const v = n[esp]; console.log(`semente ${s} ${esp}: de ${v.casos} pares ao acaso, ${v.entre} têm rio/paredão entre o lugar dele e ela; nesses: atravessou num quadro em ${v.passou}; feriu por cima de água que não atravessa em ${v.feriu}`); }
  console.log(ex); expect(n.carnivoro.passou + n.herbivoro.passou + n.carnivoro.feriu + n.herbivoro.feriu).toBe(0);
}, 120_000);
