import { test, expect } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { inclinacaoEm, alturaEm } from '../../src/sim/niveis';
import { aplicarEdicoes, SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
test('parede', () => { expect(1).toBe(1); let pontos = 0, com1 = 0, com2 = 0; const ex: string[] = [];
  for (const s of [1, 7, 42, 99, 5]) for (const [ox, oz] of [[-160, -80], [0, 80], [160, 0], [128, 48]]) {
      const m0 = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m0, aguaJson); let k = 0;
      for (let j = 10; j < 70 && k < 12; j += 7) for (let i = 10; i < 70 && k < 12; i += 5) { if (g.agua[j*80+i] < .15) continue; k++; pontos++;
        for (const n of [1, 2]) { const m = gerarJanela(ox, oz, s); const x = ox+i+.5, z = oz+j+.5; aplicarEdicoes(m.relevo!, Array.from({ length: n }, () => ({ x, z, ...SELO_RELEVO.cratera })));
          const niv = g.chao[j*80+i] + g.agua[j*80+i]; let f = 0, mx = 0, onde = ''; for (let a = -3; a <= 3; a += .25) for (let b = -3; b <= 3; b += .25) { const p = niv - alturaEm(m.relevo!, x+a, z+b); if (p < .45) continue; const c = inclinacaoEm(m.relevo!, x+a, z+b); if (c > 45) f++; if (c > mx) { mx = c; onde = `${x+a},${z+b} fundo ${p.toFixed(2)}`; } }
          if (f) { if (n === 1) com1++; else com2++; ex.push(`s${s} jan ${ox},${oz} cratera ${x},${z} n${n} pontos ${f} max ${mx.toFixed(0)}° em ${onde}`); } } }
  }
  console.log('RES', pontos, com1, com2, '\n' + ex.map((e) => 'RES ' + e).join('\n'));
}, 170000);
