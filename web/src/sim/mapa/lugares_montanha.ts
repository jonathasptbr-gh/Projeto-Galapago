/**
 * Os lugares da montanha a que o TELEPORTE › MONTANHA leva: o pé do paredão
 * gigante, a borda dele, o cume e o começo de uma rampa. Puro na semente.
 */
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { pedrasDaMontanha } from './pedras_montanha';
import { aguaFixaEm, giganteDoRelevo, rampasDoRelevo } from './relevo';

/** Inclinação (graus) da parede, e a maior do chão em que ela fica de pé à vontade. */
const PAREDE = 45;
const MANSO = 30;
/** Vão (u) de chão andável que ainda é a mesma parede. */
const VAO = 1.5;
/** Quanto (u) o pé fica da parede e a borda, da quina; folga (u) até a pedra que barra; passo e alcance da procura. */
const DO_PE = 5;
const DA_QUINA = 2;
const SEM_PEDRA = 3;
const PASSO = 0.5;
const ALCANCE = 40;
/** Soma (u) do maciço onde a rampa entra nos paredões. */
const SOMA_DA_SUBIDA = 14;

export interface LugarDaMontanha {
  nome: 'pe' | 'borda' | 'cume' | 'subida';
  x: number;
  z: number;
  /** Para onde ela e a câmera olham (unitário, no plano). */
  olhar: readonly [number, number];
}

/** Os quatro lugares, na ordem em que o botão passa por eles. */
export function lugaresDaMontanha(semente: number): LugarDaMontanha[] {
  const m = primeiraMontanha(semente), g = giganteDoRelevo(semente);
  const graus = (x: number, z: number): number => inclinacaoJogoEm(x, z, semente);
  const serve = (x: number, z: number): boolean => graus(x, z) < MANSO && !aguaFixaEm(x, z, semente)
    && pedrasDaMontanha(Math.floor(x - SEM_PEDRA), Math.floor(z - SEM_PEDRA), Math.ceil(x + SEM_PEDRA), Math.ceil(z + SEM_PEDRA), semente, (a, b) => alturaJogoEm(a, b, semente))
      .every((p) => !p.barra || Math.hypot(p.x - x, p.z - z) > p.escala + 1);
  /** Do meio da parede do gigante no sentido `s` (1: para baixo): o primeiro ponto que serve a `folga` u do fim dela. */
  const daParede = (s: 1 | -1, folga: number): { x: number; z: number } => {
    const em = (u: number): { x: number; z: number } => ({ x: g.x + s * g.c * u, z: g.z + s * g.s * u });
    let fim = 0;
    for (let u = 0; u <= fim + VAO; u += PASSO) if (graus(em(u).x, em(u).z) > PAREDE) fim = u;
    for (let u = fim + folga; u < fim + ALCANCE; u += PASSO) if (serve(em(u).x, em(u).z)) return em(u);
    return em(fim + folga);
  };
  // O começo da rampa: de fora para dentro, o primeiro ponto dela na altura dos paredões.
  const eixo = rampasDoRelevo(semente)[0];
  const subida = [...eixo].reverse().find(([x, z]) => somaDaMontanha(x, z, semente) >= SOMA_DA_SUBIDA && serve(x, z)) ?? eixo[eixo.length - 1];
  const rs = Math.min(RAIO_MACICO, Math.hypot(m.x - subida[0], m.z - subida[1])) || 1;
  return [
    { nome: 'pe', ...daParede(1, DO_PE), olhar: [-g.c, -g.s] },
    { nome: 'borda', ...daParede(-1, DA_QUINA), olhar: [g.c, g.s] },
    { nome: 'cume', x: m.x, z: m.z, olhar: [g.c, g.s] },
    { nome: 'subida', x: subida[0], z: subida[1], olhar: [(m.x - subida[0]) / rs, (m.z - subida[1]) / rs] },
  ];
}
