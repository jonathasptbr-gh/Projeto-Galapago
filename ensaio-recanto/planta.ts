// O chão em volta de um ponto: altura (dm acima do ponto), ~~ água, ## encosta de 40° ou mais. planta.mjs semente x z [raio]
import { aguaFixaEm, alturaProcedural } from '../web/src/sim/mapa/relevo';
import { inclinacaoJogoEm } from '../web/src/sim/mapa/altura_jogo';
const [s, x, z, R = 13] = process.argv.slice(2).map(Number), h0 = alturaProcedural(x, z, s);
console.log(`     ${Array.from({ length: 2 * R + 1 }, (_, i) => String(i - R).padStart(4)).join('')}`);
for (let k = -R; k <= R; k++) {
  let l = String(k).padStart(4) + ' ';
  for (let i = -R; i <= R; i++) l += aguaFixaEm(x + i, z + k, s) ? '  ~~' : (String(Math.round(10 * (alturaProcedural(x + i, z + k, s) - h0))) + (inclinacaoJogoEm(x + i, z + k, s) >= 40 ? '#' : '')).padStart(4);
  console.log(l);
}
