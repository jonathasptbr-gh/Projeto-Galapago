import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { inclinacaoEm } from '../../src/sim/niveis';
import { aguaEm } from '../../src/sim/mapa/hidrografia';
test('censo', () => {
  for (const s of [1, 7, 42, 99, 1234]) {
    const conta: Record<string, number> = {}; const ex: Record<string, string[]> = {}; let max = 0, mx = '';
    for (const ox of [-160, 0, 160]) for (const oz of [-160, 0, 160]) {
      const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson), r = m.relevo!;
      for (let j = 1; j < 79; j++) for (let i = 1; i < 79; i++) {
        const p = g.agua[j * m.largura + i]; if (p < .45) continue;
        const x = ox + i + .5, z = oz + j + .5, t = aguaEm(x, z, s)?.tipo ?? '?';
        conta[t] = (conta[t] ?? 0) + 1;
        if (p > max) { max = p; mx = `${x},${z} ${t} ${p.toFixed(2)}`; }
        let fal = 0; for (const a of [.1,.35,.6,.85]) for (const b of [.1,.35,.6,.85]) if (inclinacaoEm(r, ox + i + a, oz + j + b) > 45) fal++;
        if (fal) { const k = 'falesia_' + t; conta[k] = (conta[k] ?? 0) + 1; (ex[k] ??= []).length < 3 && ex[k].push(`${x},${z} p${p.toFixed(2)} f${fal}/16`); }
        const n0 = g.chao[j * m.largura + i] + p;
        for (const d of [1, m.largura]) { const q = j * m.largura + i + d; if (g.agua[q] < .45) continue; const dn = Math.abs(g.chao[q] + g.agua[q] - n0); for (const L of [.1, .2, .4]) if (dn > L) { const k = 'degrau' + L; conta[k] = (conta[k] ?? 0) + 1; (ex[k] ??= []).length < 2 && ex[k].push(`${x},${z} ${dn.toFixed(2)}`); } }
      }
    }
    console.log(s, JSON.stringify(conta), 'max', mx, JSON.stringify(ex));
  }
}, 160000);
