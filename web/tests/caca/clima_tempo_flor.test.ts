import { expect, it } from 'vitest';
import { Tempo, misturaDeEstacao } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
it('mede: quantas vezes a flor da grama liga/desliga por ano (uFlor = estação 0 e neve < 0,15)', () => {
  const clima = new Clima(climaJson as never); const L: string[] = [];
  for (let ano = 1; ano <= 6; ano++) { let ant = -1, n = 0, txt = '';
    for (let s = ano * 112 * 86400 - 3600; s < (ano * 112 + 29) * 86400; s += 60) { const e = new Tempo(calendario as never, { segundos: s }).estado(), c = clima.atualizar(e);
      const f = misturaDeEstacao(e.posicaoEstacao, 4).atual === 0 && c.neve < 0.15 ? 1 : 0; if (ant >= 0 && f !== ant) { n++; txt += ` ${ant}->${f} dia ${e.diaNoAno} ${e.hora.toFixed(1)}h pos ${e.posicaoEstacao.toFixed(3)} neve ${c.neve.toFixed(2)};`; } ant = f; }
    L.push(`ano ${ano}: ${n}${txt}`); }
  console.log(L.join('\n')); expect(L.filter((l) => +l.split(': ')[1].split(' ')[0] > 2), 'ESPERADO: no máximo abrir e fechar uma vez por primavera').toEqual([]);
});
