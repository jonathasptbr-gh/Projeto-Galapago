// "Chuva, neve e água apagam" (docs/guias/clima.md, seção Fogo): com os números dos dados, o clima CHUVA apaga?
import { describe, expect, it } from 'vitest';
import fogoJson from '../../../dados/fogo.json';
import climaJson from '../../../dados/clima.json';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../../src/sim/fogo';

const precip = (e: string): number => (climaJson as never as { estados: Record<string, { precipitacao: number }> }).estados[e].precipitacao;
function duracao(chuva: number, neve: number): { s: number; resta: number } {
  const f = new Fogo(9, 9, [0, 0], 42, fogoJson);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) f.definirCelula({ x, y }, fichaDaCelula('campo', x === 4 && y === 4 ? 'mata' : null, false, fogoJson));
  const i = f.indice({ x: 4, y: 4 });
  const seco = { ...AMBIENTE_NEUTRO, secura: 0.9 };
  expect(f.acender({ x: 4, y: 4 }, seco)).toBe(true);
  for (let k = 0; k < 600; k++) { f.passo(0.1, { ...seco, chuva, neve }); if (f.calor[i] <= 0) return { s: k / 10, resta: f.resta.arvore[i] }; }
  return { s: 60, resta: f.resta.arvore[i] };
}
describe('fogo × chuva do jogo', () => {
  const seco = duracao(0, 0);
  for (const [nome, c, n] of [['chuva', precip('chuva'), 0], ['neve', 0, precip('chuva')], ['tempestade', precip('tempestade'), 0]] as const) {
    it(`${nome} apaga a árvore em chamas antes de ela queimar inteira`, () => {
      const r = duracao(c, n);
      console.log(`seco ${seco.s} s (resta ${seco.resta}); ${nome} ${Math.max(c, n)}: ${r.s} s, resta ${r.resta.toFixed(2)}`);
      expect(r.resta).toBeGreaterThan(0.1);
    });
  }
});
