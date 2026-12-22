import { expect, test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { fluxoVisual } from '../../src/sim/agua_fluidez';
import { aguaFixaEm, aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { bocasDaChave, chaveBocas } from '../../src/sim/mapa/bocas_janela';
import { alturaChao } from '../../src/sim/mapa/altura_jogo';
import { chuva } from '../apoio/agua';
/** Lâmina da cheia × lâmina fixa: pluma da foz, turbidez da faixa alagada, altura. */
const tot = { pluma: 0, sumiu: 0, alag: 0, claras: 0, alagFunda: 0 };
test('cheia: pluma, turvo e altura', () => {
  for (const s of [42, 7, 1, 3, 6]) {
    // a janela centrada num lago ou pântano perto da origem
    const vistos: [number, number][] = [];
    for (const querPantano of [false, true]) {
      let c: [number, number] | null = null;
      for (let x = -400; x <= 400 && !c; x += 8) for (let z = -400; z <= 400; z += 8) { const a = aguaFixaEm(x, z, s); if (a && a.tipo !== 'rio' && ((a.turvo ?? 0) > .8) === querPantano) { c = [x, z]; break; } }
      if (c) vistos.push(c);
    }
    for (const [cx, cz] of vistos) {
      const ox = Math.floor((cx - 40) / 16) * 16, oz = Math.floor((cz - 40) / 16) * 16;
      const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
      g.encharque = 1; g.cheia = 1; chuva(g, 1, 40);
      const geo = geometriaPocas(g, mapa), p = geo.getAttribute('position'), t = geo.getAttribute('turvoAgua'), f = geo.getAttribute('fluxoAgua'), m = geo.getAttribute('margemAgua'), pr = geo.getAttribute('profAgua');
      let pl = 0, su = 0, mv = 0, al = 0, cl = 0, alf = 0, ma = 0, exP = '', exA = '', exT = '', corpoDif = 0, exC = '';
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i); if (m.getX(i) < .1) continue;
        const a = aguaFixaEm(x, z, s);
        if (a) {
          const fx = fluxoVisual(a, x, z, bocasDaChave(chaveBocas(x), chaveBocas(z), s)), semB = fluxoVisual(a, x, z, []);
          if (a.tipo !== 'rio' && fx[2] > .15) { pl++; if (f.getZ(i) < .05) su++; if (fx[2] > mv) { mv = fx[2]; exP = `${x},${z} fixa ${fx[2].toFixed(2)} u/s, cheia ${f.getZ(i).toFixed(2)}, semBocas ${semB[2].toFixed(2)}`; } }
          const dy = p.getY(i) - (a.nivel + g.sobeCheia + .008); if (Math.abs(dy) > Math.abs(ma)) { ma = dy; exA = `${x},${z} ${a.tipo} declive ${a.declive.toFixed(2)}`; }
          const lc = g.agua[(Math.floor(z - oz)) * 80 + Math.floor(x - ox)] + g.chao[(Math.floor(z - oz)) * 80 + Math.floor(x - ox)];
          if (Math.abs(p.getY(i) - lc) > Math.abs(corpoDif) && g.agua[(Math.floor(z - oz)) * 80 + Math.floor(x - ox)] > .1) { corpoDif = p.getY(i) - lc; exC = `${x},${z}`; }
        } else {
          let turvoPerto = 0; for (let k = 0; k < 8; k++) for (const r of [1, 2, 3]) turvoPerto = Math.max(turvoPerto, aguaFixaEm(x + Math.cos(k * .785) * r, z + Math.sin(k * .785) * r, s)?.turvo ?? 0);
          if (turvoPerto > .8) { al++; if (t.getX(i) < .1) cl++; if (pr.getX(i) > .08) alf++; if (!exT && pr.getX(i) > .12) exT = `${x},${z} prof ${pr.getX(i).toFixed(2)}`; }
        }
      }
      tot.pluma += pl; tot.sumiu += su; tot.alag += al; tot.claras += cl; tot.alagFunda += alf;
      console.log(s, 'centro', cx, cz, '| pluma: vértices', pl, 'parados na cheia', su, exP, '| alagada junto do pântano', al, 'com turvo<0,1', cl, 'fundas >8cm', alf, exT, '| altura cheia−esperada', ma.toFixed(2), exA, '| lâmina−corpo', corpoDif.toFixed(2), exC);
    }
  }
  expect(tot.sumiu, `pluma ${JSON.stringify(tot)}`).toBeLessThan(tot.pluma * .1);
}, 160000);
