import { expect, it } from 'vitest';
import { Vento } from '../../src/sim/vento';
import { CAMADAS_FORTE, ondasDoForte } from '../../src/sim/vento_forte';
import { ondaDaCopa } from '../../src/sim/vento_copa';
import ventoJson from '../../../dados/vento.json';

/** O ponto entra em coordenada de MUNDO nas ondas (fase = k·(x·dir − v·t)); `dir` gira devagar (vaivém ±0,25 rad em 120 s). */
function medir(R: number) {
  const v = new Vento(ventoJson as never); v.ambiente = 2.2; // tempestade
  const dir = { x: 0, y: 0 };
  const dt = 1 / 60;
  // um ponto a R u da origem, de través ao vento médio (0,6 rad), e outro 1 u adiante no rumo
  const px = -Math.sin(0.6) * R, pz = Math.cos(0.6) * R;
  let ant = NaN, antC = NaN, trocas = 0, sinal = 0, soma = 0, pior = 0, somaC = 0, n = 0, contra = 0, ao0 = NaN, velPior = 0;
  for (let k = 0; k < 120 * 60; k++) {
    v.avancar(dt);
    const u = v.uniformizar({ x: px, y: pz });
    const a = k ? 1 - Math.exp(-dt / 2.5) : 1; // a inércia do main
    dir.x += (u.direcao.x - dir.x) * a; dir.y += (u.direcao.y - dir.y) * a;
    const l = Math.hypot(dir.x, dir.y); dir.x /= l; dir.y /= l;
    const ao = px * dir.x + pz * dir.y, at = -px * dir.y + pz * dir.x;
    const g = ondasDoForte(ao, at, u.tempo, 0.5), c = ondaDaCopa(px, pz, ao, at, u.tempo, 1);
    if (k > 600) {
      const d = g - ant; soma += Math.abs(d) / dt; somaC += Math.abs(c - antC) / dt; pior = Math.max(pior, Math.abs(d)); n++;
      const s = Math.sign(d); if (s && s !== sinal) { trocas++; sinal = s; }
      const vel = CAMADAS_FORTE[0].velocidade - (ao - ao0) / dt; // velocidade com que a onda longa passa no ponto
      if (vel < 0) contra++; velPior = Math.max(velPior, Math.abs(vel));
    }
    ant = g; antC = c; ao0 = ao;
  }
  return { 'distância da origem (u)': R, 'vaivéns/s na grama': +(trocas / 2 / (n * dt)).toFixed(2), 'ritmo médio grama (/s)': +(soma / n).toFixed(2), 'ritmo médio copa (/s)': +(somaC / n).toFixed(2), 'maior degrau num quadro (0..1)': +pior.toFixed(3), 'vel. da onda longa, pior (u/s)': +velPior.toFixed(1), '% do tempo contra o vento': +(100 * contra / n).toFixed(0) };
}
it('na tempestade a grama ondula no mesmo ritmo longe e perto da origem', () => {
  const l = [0, 200, 500, 1000, 3000, 10000].map(medir);
  console.table(l);
  console.log('ESPERADO: a mesma linha em toda distância (onda longa a 4 u/s, sempre a favor do vento)');
  const r = l.map((x) => x['ritmo médio grama (/s)']);
  expect(Math.max(...r) / r[0]).toBeLessThan(1.3);
});
