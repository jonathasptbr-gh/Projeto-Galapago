import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { alturaChao } from '../../src/sim/mapa/altura_jogo';
test('água vista x água do corpo', () => {
  for (const [s, ox, oz] of [[42, 32, -48], [7, 112, 32], [1, 112, 32], [42, 80, -48], [7,-80,-224]]) {
    const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
    let vista = 0, fund10 = 0, seco = 0, max = 0, secoMolha = 0, secoFundo = 0, dif = 0, nado = 0; const ex: string[] = [];
    for (let j = 0; j < 320; j++) for (let i = 0; i < 320; i++) {
      const x = ox + (i + .5) * .25, z = oz + (j + .5) * .25, b = aguaComBordaEm(x, z, s), p = g.agua[(j >> 2) * 80 + (i >> 2)];
      const c = alturaChao(mapa.relevo, x, z, s);
      if (b.agua && b.borda > .05) { vista++; const d = b.agua.nivel - c; if (d > .1) fund10++; if (d > .1 && p <= .04) { seco++; if (d > max) { max = d; ex[0] = `${x},${z} vista ${d.toFixed(2)} corpo ${p.toFixed(2)}`; } } if (d < .25 && p >= .45) nado++; dif = Math.max(dif, Math.abs(d - p)); }
      else if (b.borda < -.1 && b.borda > -9 && p > .05) { secoMolha++; if (p > .2) { secoFundo++; ex[1] = `${x},${z} terra a ${(-b.borda).toFixed(2)} u da água, corpo ${p.toFixed(2)}`; } }
    }
    console.log(s, ox, oz, 'água vista', vista / 16, 'com >10 cm', fund10 / 16, 'dessas o corpo acha seco', seco / 16, 'nada em <25 cm', nado / 16, '| terra seca onde o corpo acha água >5 cm', secoMolha / 16, '>20 cm', secoFundo / 16, ex.join(' | '));
  }
}, 100000);
