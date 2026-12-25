import { cachoeirasNaArea, type Cachoeira } from '../../src/sim/mapa/cachoeiras';
import { primeiraMontanha } from '../../src/sim/mapa/montanha';

/** Onde o ponto está em relação à borda da queda (u): ao longo do rio (positivo, já embaixo) e de lado. */
export function naQueda(q: Cachoeira, x: number, z: number): { ao: number; lado: number } {
  const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz), u = (cx - bx) / l, v = (cz - bz) / l;
  return { ao: (x - bx) * u + (z - bz) * v, lado: (z - bz) * u - (x - bx) * v };
}

/** O ponto da queda a `ao` u da borda e `lado` u do meio. */
export function pontoDaQueda(q: Cachoeira, ao: number, lado: number): [number, number] {
  const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz), u = (cx - bx) / l, v = (cz - bz) / l;
  return [bx + u * ao - v * lado, bz + v * ao + u * lado];
}

/** O ponto está na parede a prumo de uma queda, onde a água e o chão dão mesmo um degrau? */
export const naParedeDaQueda = (x: number, z: number, s: number): boolean => cachoeirasNaArea(x - 5, z - 5, x + 5, z + 5, s).some((q) => {
  const { ao, lado } = naQueda(q, x, z);
  return Math.abs(ao) < 1.6 && Math.abs(lado) < q.meia[0] + 2;
});

/** O ponto do meio do rio está entre a borda da queda e onde a água bate, sobre a rocha da parede? */
export const caindoNaRocha = (x: number, z: number, s: number): boolean => cachoeirasNaArea(x - 1, z - 1, x + 1, z + 1, s).some((q) => {
  const { ao, lado } = naQueda(q, x, z), [fx, fz] = q.linha[q.linha.length - 1];
  return ao > -0.3 && ao < naQueda(q, fx, fz).ao && Math.abs(lado) < q.meia[0] + 0.5;
});

/** As quedas a menos de `raio` u da primeira montanha da semente, da mais alta à mais baixa. */
export function quedasDaMontanha(s: number, raio = 220): Cachoeira[] {
  const m = primeiraMontanha(s);
  return cachoeirasNaArea(m.x - raio, m.z - raio, m.x + raio, m.z + raio, s).sort((a, b) => b.alto - a.alto);
}
