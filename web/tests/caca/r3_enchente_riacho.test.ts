import { test, expect } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes, SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
/** Guia da água: "O rio cai na cratera". Cratera do jogo (raio 3, −0,8) no meio de rios, sem chuva: o rio de cima chega nela? */
test('o rio alimenta a cratera aberta no meio dele', () => {
  let n = 0, seco = 0, semFonte = 0; const ex: string[] = [], porSemente: string[] = [];
  for (const s of [42, 7, 1, 3, 6]) { let ns = 0, ss = 0; const vistos: [number, number][] = [];
    for (let x = -240; x <= 240 && ns < 8; x += 7) for (let z = -240; z <= 240 && ns < 8; z += 7) {
      let c: [number, number] | null = null;
      for (let d = 0; d < 7 && !c; d++) { const a = aguaFixaEm(x + d + .5, z + .5, s); if (a?.tipo === 'rio' && !((a.poca ?? 0) > .5)) c = [x + d + .5, z + .5]; }
      if (!c || vistos.some(([a, b]) => Math.hypot(a - c![0], b - c![1]) < 45)) continue;
      vistos.push(c);
      const ox = Math.floor((c[0] - 40) / 16) * 16, oz = Math.floor((c[1] - 40) / 16) * 16, m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson);
      const i = Math.floor(c[1] - oz) * 80 + Math.floor(c[0] - ox); if (!g.rios.has(i)) continue;
      const nivel = g.chao[i] + g.agua[i], selo = { x: c[0], z: c[1], ...SELO_RELEVO.cratera };
      aplicarEdicoes(m.relevo!, [selo]); aguaSobreSelo(g, m, selo); chuva(g, 0, 90);
      // o maior nível de água na cratera, contra o nível que o rio tinha ali
      const cai = nivel - (g.chao[i] + g.agua[i]);
      const fonte = g.alimentadores.size; const antes = g.agua[i]; chuva(g, 0, 60); const perde = antes - g.agua[i];
      n++; ns++; if (!fonte) semFonte++;
      if (!fonte && perde > .01) { seco++; ss++; ex.push(`s${s} cratera ${c} rio era ${nivel.toFixed(2)}, água da cratera ${cai.toFixed(2)} u abaixo aos 90 s e baixando ${(perde * 100).toFixed(1)} cm/min, alimentadores 0`); }
    }
    porSemente.push(`s${s}: ${ss}/${ns}`); }
  console.log('crateras em rio', n, '| sem nenhuma célula de rio alimentando', semFonte, '| e secando', seco, porSemente.join(' '), '\n' + ex.join('\n'));
  expect(seco).toBe(0);
}, 160000);
