// Carnívoro perseguindo ela PARADA (6–9 m, reta com obstáculo), no mapa real: treme (rumo vai e volta) e fica preso?
import { expect, it } from 'vitest';
import perigoJson from '../../../dados/perigo.json';
import { Cacadores, type DefsCacadores } from '../../src/sim/cacadores';
import { janelaDeTeste } from '../apoio/cena_node';
import aguaJson from '../../../dados/agua.json';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { Rng } from '../../src/sim/rng';

const DC = perigoJson.cacadores as unknown as DefsCacadores;
const grau = (a: number, b: number): number => { let d = a - b; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return d * 57.2958; };
it('perseguição contornando obstáculo', () => {
  const tab: Record<string, { n: number; preso: number; treme: number; idas: number; quadros: number; ex: string[] }> = {};
  for (const [s, ox, oz] of [[42, 112, -128], [7, 48, 48], [1234, -64, 32]] as const) {
    const j = janelaDeTeste(ox, oz, s) as any; const mapa = j.mapa, mundo = j.mundo, agua = campoAguaDaJanela(mapa, aguaJson);
    const prof = (x: number, z: number): number => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0; };
    const and = (x: number, z: number): boolean => mundo.andavel({ x: Math.floor(x - ox), y: Math.floor(z - oz) }, 'superficie') && prof(x, z) < 0.45;
    const q = { livre: and, queimando: () => false, mata: () => 1, agua: (x: number, z: number) => prof(x, z) > 0.05, prof };
    const seco = (x: number, z: number): boolean => and(x, z) && prof(x, z) <= 0.3;
    const rng = new Rng(s); let casos = 0;
    for (let k = 0; k < 6000 && casos < 60; k++) {
      const x = ox + rng.range(12, 68), z = oz + rng.range(12, 68), a = rng.range(0, 6.283), d = rng.range(5, 9);
      const jx = x + Math.cos(a) * d, jz = z + Math.sin(a) * d;
      if (!seco(x, z) || !seco(jx, jz)) continue;
      let fechado = 0; for (let u = 0.1; u < 0.9; u += 0.05) if (!seco(x + (jx - x) * u, z + (jz - z) * u)) fechado++;
      if (!fechado) continue;
      casos++;
      for (const fps of [30, 60, 120]) {
        const c = new Cacadores(DC, perigoJson.predador, 1); const jog = { x: jx, z: jz, noAr: false, escondido: false, dieta: 'onivora' as const, comida: null, corridaMax: 5.8, vida: 1 };
        c.trazer('carnivoro', { ...jog, x: 1e6 } as any, { ...q, livre: () => true } as any); c.prox.herbivoro = 1e9;
        const b = c.bichos.carnivoro!; Object.assign(b, { x, z, lugar: { x: (x + jx) / 2, z: (z + jz) / 2 }, cria: false, estado: 'perseguir', motivo: 'fome', fome: 0.95, folego: 1, rumo: a });
        let ant = b.rumo, dA = 0, idas = 0, t = 0, chegou = false, n = 0;
        for (; t < 9; t += 1 / fps) { b.recargaT = 9; c.passo(1 / fps, 1, jog as any, q as any); if (b.estado !== 'perseguir') break; n++; const g = grau(b.rumo, ant); if (Math.abs(g) > 20) { if (g * dA < 0) idas++; dA = g; } ant = b.rumo; if (Math.hypot(b.x - jx, b.z - jz) < 1.3) { chegou = true; break; } }
        const T = (tab[fps] ??= { n: 0, preso: 0, treme: 0, idas: 0, quadros: 0, ex: [] }); T.n++; T.quadros += n; T.idas += idas; if (idas >= 5) T.treme++; if (!chegou) { T.preso++; if (T.ex.length < 3) T.ex.push(`s${s} (${x.toFixed(1)},${z.toFixed(1)})->(${jx.toFixed(1)},${jz.toFixed(1)}) parou a ${Math.hypot(b.x - jx, b.z - jz).toFixed(1)} m ${b.estado}`); }
      }
    }
    void mapa;
  }
  for (const [f, T] of Object.entries(tab)) console.log(`${f} fps: ${T.n} perseguições com obstáculo na reta; ${T.treme} tremem (≥5 idas e voltas do rumo > 20°), ${T.idas} idas em ${T.quadros} quadros; ${T.preso} presas até cansar (9 s). ${T.ex.join(' | ')}`);
  expect(tab[60].treme).toBe(0);
}, 160000);
