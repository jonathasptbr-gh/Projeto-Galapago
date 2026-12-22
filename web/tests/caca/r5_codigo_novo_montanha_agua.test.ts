// MONTANHA: tempestade e cheia numa janela da encosta contra uma da planície: custo do passo, água acima do chão, preparo.
import { expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela, gerarVegetacaoDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { alturaChao } from '../../src/sim/mapa/altura_jogo';
import aguaJson from '../../../dados/agua.json';
import { chuva } from '../apoio/agua';
const SEM = (process.env.SEM ?? '42,6').split(',').map(Number);
it.each(SEM)('semente %i', (s) => {
  MONTANHA.ligada = true; const c = primeiraMontanha(s), q = (v: number) => Math.round((v - 40) / 16) * 16;
  for (const [nome, x, z] of [['planície', 40, 40], ['cume', c.x, c.z], ['encosta', c.x + 70, c.z + 40], ['encosta 2', c.x - 90, c.z + 60], ['sopé', c.x + 190, c.z - 60]] as const) {
    let t = performance.now(); const m = gerarJanela(q(x), q(z), s); const tj = performance.now() - t; t = performance.now(); const v = gerarVegetacaoDaJanela(m); const tv = performance.now() - t;
    const a = campoAguaDaJanela(m, aguaJson); const p = { n: 0 }; t = performance.now(); chuva(a, 1, 100, p); const tc = (performance.now() - t) / 3000;
    const med = () => { let mx = 0, on = '', n = 0; for (let i = 0; i < a.agua.length; i++) { if (a.rios.has(i)) continue; if (a.agua[i] > .02) n++; if (!(a.agua[i] <= mx)) { mx = a.agua[i]; on = `${m.origem[0] + i % m.largura},${m.origem[1] + Math.floor(i / m.largura)}`; } } return `poça máx ${mx.toFixed(2)} em ${on}, ${n} células`; };
    const g = geometriaPocas(a, m), P = g.getAttribute('position'), M = g.getAttribute('margemAgua'), C = g.getAttribute('color'); let alto = 0, onde = ''; for (let k = 0; k < P.count; k++) if (M.getX(k) > 0 && C.getW(k) > .5) { const h = P.getY(k) - alturaChao(m.relevo, P.getX(k), P.getZ(k), s); if (h > alto) { alto = h; onde = `${P.getX(k)},${P.getZ(k)}`; } }
    const chuvosa = med(); chuva(a, 0, 60, p); const e = { ...process.memoryUsage() };
    console.log(`semente ${s} ${nome}: janela ${tj.toFixed(0)} ms, vegetação ${tv.toFixed(0)} ms (${v.arvores.length} árvores), passo da água ${tc.toFixed(2)} ms; 100 s de tempestade: ${chuvosa}; sobe ${a.sobeCheia.toFixed(3)}; lâmina até ${alto.toFixed(2)} u acima do chão em ${onde}; 60 s depois: ${med()}`);
  }
  expect(1).toBe(1);
}, 100_000);
