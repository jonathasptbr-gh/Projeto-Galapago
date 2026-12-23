// Manada + fogo + água: o fogo pega o herbívoro ou alguém da manada, com um lago ao lado; ninguém some, surge ou salta à vista; alguém para dentro do fogo?
import { expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import { Cacadores, type ConsultasCacador, type DefsCacadores, type JogadorCacador } from '../src/sim/cacadores';
import { DEFS_MICRO } from '../src/sim/microfauna';
const DC = perigoJson.cacadores as unknown as DefsCacadores, V = DEFS_MICRO.populacao.vista_m;
it.each([42, 7, 1234, 5, 9001])('semente %i', (s) => {
  const erros: string[] = [], tFogo: number[] = [], nAgua: number[] = []; let marcha = 0;
  for (const esp of ['herbivoro', 'carnivoro'] as const) for (const lago of [2, 4, 7]) for (const foco of ['bicho', 'manada'] as const) {
    const cs = new Cacadores(DC, perigoJson.predador, s), j: JogadorCacador = { x: 6, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, corridaMax: 5.8 };
    let fogo = 0, t = 0; const F = foco === 'bicho' ? [0, 0] : [-2.5, 0];
    const q: ConsultasCacador = { livre: (x) => x > -lago, queimando: (x, z) => fogo > 0 && Math.hypot(x - F[0], z - F[1]) < fogo, mata: () => 1, agua: (x) => x <= -lago, prof: (x) => (x <= -lago ? 1 : 0) } as ConsultasCacador;
    cs.trazer(esp, { ...j, x: 7 }, { ...q, livre: () => true }, 7); cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
    const c = cs.bichos[esp]!; Object.assign(c, { x: 0, z: 0, lugar: { x: 0, z: 0 }, wx: 0, wz: 0, cria: true });
    const todos = () => { const b = cs.bichos[esp]; return new Map<object, { x: number; z: number }>([...cs.grupos[esp], ...(b && b.estado !== 'ausente' ? [b] : [])].map((m) => [m, { x: m.x, z: m.z }])); };
    let antes: Map<object, { x: number; z: number }> | null = null; let noFogo = 0;
    for (; t < 110; t += 1 / 30) {
      if (t > 3 && t < 40) fogo = Math.min(3, (t - 3) * 0.4); else fogo = 0;
      cs.passo(1 / 30, 1, j, q); const ag = todos();
      if (antes) { for (const [m, p] of antes) { const v = ag.get(m), d = Math.hypot(p.x - j.x, p.z - j.z); if (!v) { if (d < V - 0.7) erros.push(`${esp} lago ${lago} ${foco} t ${t.toFixed(1)} sumiu a ${d.toFixed(1)}`); } else if (Math.hypot(v.x - p.x, v.z - p.z) > 0.5) erros.push(`${esp} lago ${lago} ${foco} t ${t.toFixed(1)} saltou`); }
        for (const [m, p] of ag) if (!antes.has(m) && t > 0.1 && Math.hypot(p.x - j.x, p.z - j.z) < V - 0.7) erros.push(`${esp} lago ${lago} ${foco} t ${t.toFixed(1)} surgiu`); }
      for (const m of cs.grupos[esp]) { if (q.queimando(m.x, m.z)) noFogo += 1 / 30; if (m.andando && antes?.get(m) && Math.hypot(antes.get(m)!.x - m.x, antes.get(m)!.z - m.z) < 1e-9) marcha++; }
      antes = ag;
    }
    tFogo.push(+noFogo.toFixed(0)); nAgua.push([...todos().values()].filter((p) => p.x <= -lago).length);
  }
  console.log(s, erros.length, erros.slice(0, 6).join(' | '), 'membro·s dentro das chamas por caso', tFogo.join(' '), 'na água', nAgua.join(' '), 'quadros marchando parado', marcha);
  expect(erros).toEqual([]);
});
