import { expect, it } from 'vitest';
import climaJson from '../../../dados/clima.json';
import calJson from '../../../dados/calendario.json';
import fogoJson from '../../../dados/fogo.json';
import { Clima } from '../../src/sim/clima';
import { Tempo } from '../../src/sim/tempo';
import { raioDaTempestade } from '../../src/sim/fogo_janela';
import { Fogo, crescimentoDaEstacao, securaDoTempo } from '../../src/sim/fogo';
import { Rng } from '../../src/sim/rng';

/** O raio que acende fogo e o clarão (a condição de `ceu_view.atualizarClarao`): coincidem alguma vez? */
it('raio × clarão ao longo de anos de jogo', () => {
  const por: Record<string, number> = {};
  let raios = 0, comClarao = 0, acendeu = 0, seg = 0, segClarao = 0;
  for (let semente = 1; semente <= 6; semente++) {
    const tempo = new Tempo(calJson as never), clima = new Clima({ ...(climaJson as object), semente } as never), rng = new Rng(0x5eed1234 + semente);
    const e0 = tempo.estado();
    const ano = e0.diasPorAno * 86400 / tempo.segundosDeJogo(1);
    for (let t = 0; t < ano; t += 0.5) {
      tempo.avancar(0.5); seg += 0.5;
      const e = tempo.estado(), c = clima.atualizar(e);
      const clarao = c.chuva > 0.65 && c.vento > 1.4 && c.nuvens > 0.85;
      if (clarao) segClarao += 0.5;
      const r = raioDaTempestade(rng, c.tipo, c.chuva, 0.5, 80, 80);
      if (!r) continue;
      raios++;
      if (clarao) comClarao++;
      const f = new Fogo(1, 1, [0, 0], 1, fogoJson);
      f.definirCelula({ x: 0, y: 0 }, { capim: 0.5, arbusto: 0.9, arvore: 1, umidade: 0.35 });
      const ok = f.acender({ x: 0, y: 0 }, { vento: { x: 0, y: 0 }, chuva: c.chuva, neve: c.neve, secura: securaDoTempo(e.estacao, 0.5, c.chuva, fogoJson), crescimento: crescimentoDaEstacao(e.estacao, fogoJson), dias: 0 });
      if (ok) { acendeu++; const k = `estação ${e.estacao} ${c.neve > c.chuva ? 'neve' : 'chuva'}`; por[k] = (por[k] ?? 0) + 1; }
    }
  }
  console.log(`${(seg / 3600).toFixed(0)} h reais: raios ${raios}, que acendem na mata ${acendeu} (1 a cada ${(seg / 3600 / acendeu).toFixed(1)} h)`, por, `| com clarão junto ${comClarao} de ${raios} (ESPERADO: todos) | h de clarão ${(segClarao / 3600).toFixed(1)}`);
  expect(comClarao).toBeGreaterThan(0);
}, 100000);
