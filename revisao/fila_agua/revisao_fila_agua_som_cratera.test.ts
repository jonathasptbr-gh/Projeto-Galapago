/** Encontro CB5 × RT3: no trecho que a cratera soltou, a EscutaDaAgua usa a corrente da GRADE (correnteVisualEm), e o aguaSomEm do RT3 a do rio do MAPA. Refaz as duas contas de main.ts. */
import { expect, test } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { corredeira, velocidadeCorrenteza } from '../src/sim/agua_fluidez';
import { fluxoVisualGrade } from '../src/sim/agua_poca';
import { aguaMansa, volumeCorredeira } from '../src/sim/som_ambiente';
import * as audio from '../../dados/audio.json';
import { chuva } from './apoio/agua';
test('som na cratera do rio', () => {
  const d = ((audio as any).default ?? audio).area; let n = 0, difere = 0, branca = 0; const ex: string[] = [];
  for (const s of [42, 7, 1, 5]) for (const [ox, oz] of [[-48, -48], [32, -48], [112, 32]]) {
    const m0 = gerarJanela(ox, oz, s), g0 = campoAguaDaJanela(m0, aguaJson), L = m0.largura;
    const rio = [...g0.rios.keys()].filter((i) => { const x = i % L, z = Math.floor(i / L), a = aguaFixaEm(ox + x + .5, oz + z + .5, s); return x > 8 && z > 8 && x < L - 8 && z < m0.altura - 8 && a?.tipo === 'rio'; });
    if (!rio.length) continue;
    rio.sort((a, b) => aguaFixaEm(ox + b % L + .5, oz + Math.floor(b / L) + .5, s)!.declive - aguaFixaEm(ox + a % L + .5, oz + Math.floor(a / L) + .5, s)!.declive);
    const i = rio[0], x = ox + i % L + .5, z = oz + Math.floor(i / L) + .5, m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson), selo = { x, z, ...SELO_RELEVO.cratera };
    aplicarEdicoes(m.relevo!, [selo]); aguaSobreSelo(g, m, selo); chuva(g, 0, 90);
    const f = aguaFixaEm(x, z, s)!, mapa = { v: velocidadeCorrenteza(f.declive, f.tipo), b: Math.max(corredeira(f.declive, f.tipo), f.queda ?? 0) };
    const [, , v, b] = fluxoVisualGrade(g.fluxo[i].x, g.fluxo[i].y, g.agua[i]); n++;
    const vm = aguaMansa(mapa.v, d.agua).volume, vg = aguaMansa(v, d.agua).volume; if (Math.abs(mapa.v - v) > 0.3) difere++; if (volumeCorredeira(mapa.b, d.corredeira) - volumeCorredeira(b, d.corredeira) > 0.1) branca++;
    ex.push(`s${s} ${x},${z} fundo ${g.agua[i].toFixed(2)}: mapa v ${mapa.v.toFixed(2)} branca ${mapa.b.toFixed(2)} (vol corredeira ${volumeCorredeira(mapa.b, d.corredeira).toFixed(2)}, mansa ${vm.toFixed(2)}) | grade v ${v.toFixed(2)} branca ${b.toFixed(2)} (corredeira ${volumeCorredeira(b, d.corredeira).toFixed(2)}, mansa ${vg.toFixed(2)})`);
  }
  console.log(`SOM ${n} crateras: velocidade difere >0,3 u/s em ${difere}; corredeira falsa >0,1 em ${branca}\n` + ex.join('\n')); expect(n).toBeGreaterThan(0);
}, 160000);
