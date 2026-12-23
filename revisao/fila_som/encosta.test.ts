// R30 × CB5: o filme de chuva que desce a encosta depressa soa como corredeira?
import { it } from 'vitest';
import { AmbienteDaArea } from '../src/sim/som_ambiente';
import { DEFS_SOM } from '../src/audio/som_jogo';
import { fluxoVisualGrade } from '../src/sim/agua_poca';
it('filme', () => {
  for (const [prof, q] of [[0.01, 0.03], [0.01, 0.05], [0.02, 0.06], [0.04, 0.12], [0.06, 0.2]]) {
    const [, , v, branca] = fluxoVisualGrade(q, 0, prof);
    const a = new AmbienteDaArea(DEFS_SOM.area, DEFS_SOM.ambiente, DEFS_SOM.distancia);
    for (let i = 0; i < 900; i++) a.quadro({ dt: 1 / 30, x: 0, z: 0, luzSolar: 1, vento: 1, chuva: 0.9, neve: 0, agua: null, aguaSom: () => ({ v, branca }), bichos: () => [], sorteio: () => 0.5 });
    console.log(`filme ${prof * 100} cm, vazão ${q}: v ${v.toFixed(2)} branca ${branca.toFixed(2)} → corredeira ${a.corredeira.volume.toFixed(3)} (cheia ${DEFS_SOM.area.corredeira.volume}, rio lento ${DEFS_SOM.area.agua.lento})`);
  }
});
