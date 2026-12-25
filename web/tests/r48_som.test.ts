import { describe, expect, it } from 'vitest';
import { DEFS_SOM } from '../src/audio/som_jogo';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { cachoeirasNaArea } from '../src/sim/mapa/cachoeiras';
import { malhaDaQueda, tracoDaQueda, vozDaQueda, type VozDaQueda } from '../src/sim/mapa/traco_queda';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { AmbienteDaArea, borbulho, type AguaQueSoa, type EntradaArea } from '../src/sim/som_ambiente';

const W = DEFS_SOM.area, Q = W.queda;
const novo = (): AmbienteDaArea => new AmbienteDaArea(W, DEFS_SOM.ambiente, DEFS_SOM.distancia);
const entrada = (o: Partial<EntradaArea>): EntradaArea => ({
  dt: 1 / 30, x: 0, z: 0, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, aguaSom: () => null, quedas: () => [], bichos: () => [], sorteio: () => 0.5, ...o,
});
function rodar(a: AmbienteDaArea, s: number, o: Partial<EntradaArea>): AmbienteDaArea {
  for (let i = 0; i < s * 30; i++) a.quadro(entrada(o));
  return a;
}
const voz = (x: number, forca = 1, coluna = false): VozDaQueda => ({ x, y: 0, z: 0, forca, coluna });

describe('R48: a voz da cachoeira', () => {
  it('cai com a distância até sumir, e cresce com a força', () => {
    const em = (...v: VozDaQueda[]): number => rodar(novo(), 12, { quedas: () => v }).queda.volume;
    let antes = Infinity;
    for (const d of [2, 10, 25, 45]) { const v = em(voz(d)); expect(v, `a ${d} u`).toBeLessThan(antes); expect(v).toBeGreaterThan(0); antes = v; }
    expect(em(voz(2))).toBeCloseTo(Q.volume, 2);
    expect(em(voz(Q.distancia.max))).toBe(0);
    expect(em(voz(10, 0.4))).toBeCloseTo(0.4 * em(voz(10)), 3);
    // Muitas juntas não passam do teto.
    expect(em(voz(1), voz(-1), voz(2))).toBeLessThanOrEqual(Q.volume);
  });

  it('a coluna é mais grave, e o timbre é o da que mais soa', () => {
    const taxa = (...v: VozDaQueda[]): number => rodar(novo(), 12, { quedas: () => v }).taxaQueda;
    expect(taxa(voz(5, 1, true))).toBeCloseTo(Q.taxa_coluna, 3);
    expect(taxa(voz(5))).toBeCloseTo(Q.taxa_degraus, 3);
    expect(taxa(voz(5, 1, true), voz(30))).toBeCloseTo(Q.taxa_coluna, 3);
    const a = rodar(novo(), 12, { quedas: () => [voz(4), voz(30, 0.5, true)] });
    expect(Math.abs(a.queda.pos.x - 4)).toBeLessThan(1);
    expect(rodar(novo(), 12, { quedas: () => [voz(5, 0.3)] }).corteQuedaHz).toBeLessThan(rodar(novo(), 12, { quedas: () => [voz(5)] }).corteQuedaHz);
  });

  it('andar entre duas quedas não dá salto, e o teleporte cala a de antes', () => {
    const a = novo();
    let antes = 0, salto = 0;
    for (let i = 0; i < 1800; i++) {
      a.quadro(entrada({ x: i / 15, quedas: () => [voz(30), voz(80, 0.7, true)] }));
      salto = Math.max(salto, Math.abs(a.queda.volume - antes));
      antes = a.queda.volume;
    }
    expect(salto).toBeLessThan(Q.volume * 0.03);
    rodar(a, 5, { x: 80, quedas: () => [voz(80)] });
    a.quadro(entrada({ x: 900 }));
    expect(a.queda.volume).toBe(0);
  });

  it('a corredeira borbulha dentro da faixa; a cachoeira ronca igual', () => {
    const cheia: AguaQueSoa = { v: 1.6, branca: 1, queda: 0 }, a = rodar(novo(), 12, { aguaSom: () => cheia, quedas: () => [voz(3)] });
    const agua: number[] = [], queda: number[] = [];
    for (let i = 0; i < 600; i++) {
      a.quadro(entrada({ aguaSom: () => cheia, quedas: () => [voz(3)] }));
      agua.push(a.agua.volume); queda.push(a.queda.volume);
      expect(borbulho(i / 7)).toBeLessThanOrEqual(1);
      expect(borbulho(i / 7)).toBeGreaterThan(0.8);
    }
    const vai = (v: number[]): number => (Math.max(...v) - Math.min(...v)) / Math.max(...v);
    expect(vai(agua)).toBeGreaterThan(0.03);
    expect(vai(queda)).toBeLessThan(0.002);
    expect(Math.max(...agua)).toBeLessThanOrEqual(W.agua.volume);
  });

  it.each([2, 42, 7, 1])('semente %i: toda queda que chega ao poço tem voz, no poço dela, mais forte na mais alta', (semente) => {
    const m = primeiraMontanha(semente), R = 260;
    let n = 0, colunas = 0;
    const alturas: [number, number][] = [];
    for (const q of cachoeirasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, semente)) {
      const t = tracoDaQueda(q, semente);
      if (!t?.batidas.some((b) => b.noPoco)) continue;
      const v = vozDaQueda(t)!;
      expect(malhaDaQueda(t, semente).voz).toEqual(v);
      expect(v.forca).toBeGreaterThan(0.1);
      expect(v.forca).toBeLessThanOrEqual(1);
      expect(Math.abs((aguaFixaEm(v.x, v.z, semente)?.nivel ?? v.y) - v.y)).toBeLessThan(1);
      expect(v.coluna).toBe(q.aperta);
      n++;
      if (v.coluna) colunas++;
      alturas.push([t.topo - t.baixo, v.forca]);
    }
    expect(n).toBeGreaterThan(5);
    expect(colunas).toBeGreaterThan(0);
    const meia = (v: [number, number][]): number => v.reduce((s, a) => s + a[1], 0) / v.length;
    alturas.sort((a, b) => a[0] - b[0]);
    const k = Math.floor(n / 3);
    expect(meia(alturas.slice(-k))).toBeGreaterThan(1.3 * meia(alturas.slice(0, k)));
  }, 60_000);
});
