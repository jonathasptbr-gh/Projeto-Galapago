// r3_estacoes_neve: serapilheira x copa na virada; pássaros x neve; quanto de neve um inverno dá.
import { describe, expect, it } from 'vitest';
import sup from '../../../dados/superficie.json';
import cli from '../../../dados/clima.json';
import cal from '../../../dados/calendario.json';
import aud from '../../../dados/audio.json';
import { Superficie } from '../../src/sim/superficie';
import { Clima } from '../../src/sim/clima';
import { Tempo } from '../../src/sim/tempo';
import { desfolhaGradual } from '../../src/sim/folhagem';
import { fracaoDoAno } from '../../src/sim/frutos';
import { mixAmbiente } from '../../src/sim/som';
import { condicoesDoClima, presencaNoClima } from '../../src/sim/clima_fauna';

const chao = () => new Superficie(sup as never, { largura: 2, altura: 2, celulas: ['ff', 'ff'] });
const X = sup.origem.x0 + 0.6, Z = sup.origem.z0 + 0.6;

describe('r3', () => {
  it('folhas no chão acompanham a virada', () => {
    const s = chao(), c = new Clima(cli as never), t = new Tempo(cal as never, { segundos: 40 * 86400 });
    const linhas: string[] = [];
    let b24 = 0, peso24 = 0, queda24 = 0;
    for (let h = 0; h < 24 * 60; h++) {
      const e = t.estado(); s.passo(3600, c.atualizar(e), e.estacao); t.segundos += 3600;
      const n = t.estado(); const dia = n.diaNoAno + n.hora / 24;
      const b = s.amostrar(X, Z).serapilheira;
      if (dia >= 55.9 && dia < 72 && Math.abs((dia * 2) % 1) < 0.02) linhas.push(`dia ${dia.toFixed(1)}: folhas no chão ${b.toFixed(2)}  copa caída ${desfolhaGradual(fracaoDoAno(n)).toFixed(2)}  virada ${(n.posicaoEstacao - 1).toFixed(2)}`);
      if (Math.abs(dia - 57) < 0.01) { b24 = b; peso24 = n.posicaoEstacao - 1; queda24 = desfolhaGradual(fracaoDoAno(n)); }
    }
    console.log(linhas.join('\n'));
    const parte = (b24 - 0.15) / 0.85;
    console.log(`1 dia depois da virada: folhas ${b24.toFixed(2)} (${(parte * 100).toFixed(0)} % do caminho) x virada ${(peso24 * 100).toFixed(0)} % x copa caída ${(queda24 * 100).toFixed(0)} %`);
    expect(parte).toBeLessThan(0.5);
  });
  it('pássaros cantam na nevasca', () => {
    const c = new Clima(cli as never), t = new Tempo(cal as never); t.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 12 });
    const out: Record<string, number[]> = {};
    for (const [n, est, frio] of [['chuva', 'chuva', 20], ['neve', 'chuva', -5], ['tempestade', 'tempestade', 20], ['nevasca', 'tempestade', -5], ['limpo', 'limpo', 0]] as const) {
      c.forcar(est, frio); const k = c.atualizar(t.estado());
      const m = mixAmbiente({ luzSolar: 1, vento: k.vento, chuva: k.chuva, distAgua: Infinity }, aud.ambiente as never);
      out[n] = [k.chuva, k.neve, k.vento, m.passaros, presencaNoClima('passaro', condicoesDoClima(k)), presencaNoClima('insetos', condicoesDoClima(k)), mixAmbiente({ luzSolar: 0, vento: k.vento, chuva: k.chuva, distAgua: 5 }, aud.ambiente as never).insetos].map((v) => +v.toFixed(2));
    }
    expect(out.neve[3]).toBeLessThan(0.8);
    console.log('[chuva neve vento | som passaros | passaros presentes | insetos presentes | som insetos à noite]', out);
  });
});
