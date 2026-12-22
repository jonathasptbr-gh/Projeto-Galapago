import { test, expect } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes, SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
/** Cético: outras sementes; controle = crateras COM fonte (não devem secar) no mesmo laço; classifica se há fixa só pela quina e de montante. */
test('cratera em rio, sementes 11/23/99', () => {
  const T0 = Date.now(); let com = 0, comSeca = 0, sem = 0, semSeca = 0; const ex: string[] = [];
  for (const s of [11, 23, 99]) { let ns = 0; const vistos: [number, number][] = [];
    for (let x = -300; x <= 300 && ns < 14 && Date.now() - T0 < 110000; x += 9) for (let z = -300; z <= 300 && ns < 14; z += 9) {
      const a = aguaFixaEm(x + .5, z + .5, s); if (a?.tipo !== 'rio' || vistos.some(([p, q]) => Math.hypot(p - x, q - z) < 40)) continue;
      const c: [number, number] = [x + .5, z + .5]; vistos.push(c);
      const ox = Math.floor((x - 40) / 16) * 16, oz = Math.floor((z - 40) / 16) * 16, m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson);
      const i = (z - oz) * 80 + x - ox; if (!g.rios.has(i)) continue; ns++;
      const fixas = new Set(g.rios.keys?.() ?? g.rios as never) as Set<number>, niv = (j: number) => g.chao[j] + g.agua[j], N = Float64Array.from({ length: 6400 }, (_, j) => niv(j));
      const selo = { x: c[0], z: c[1], ...SELO_RELEVO.cratera }; aplicarEdicoes(m.relevo!, [selo]); aguaSobreSelo(g, m, selo);
      let quina = 0; for (const j of fixas) if (!g.rios.has(j)) for (const d of [-81, -79, 79, 81]) if (g.rios.has(j + d) && N[j + d] >= N[j] - 1e-4) quina++;
      chuva(g, 0, 60); const p1 = g.agua[i]; chuva(g, 0, 240); const p2 = g.agua[i], f = g.alimentadores.size;
      const seca = p2 < p1 - .05; if (f) { com++; if (seca) comSeca++; } else { sem++; if (seca) semSeca++; ex.push(`s${s} ${c} 60 s ${p1.toFixed(2)} → 300 s ${p2.toFixed(2)}, quinas de montante ${quina}`); }
    } }
  console.log(`COM fonte ${com}, secando ${comSeca} | SEM fonte ${sem}, secando ${semSeca}\n` + ex.join('\n'));
  expect(semSeca).toBe(0);
}, 170000);
