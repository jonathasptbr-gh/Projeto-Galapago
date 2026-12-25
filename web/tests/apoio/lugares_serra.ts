/**
 * LC2: os lugares da serra com que os testes a provam, na ordem: o topo (junto do
 * castelo de pedra), a encosta (urzal, capim dourado e degrau), a borda com a
 * mata e a passagem para a montanha. A procura vai em anéis em volta dela e lê
 * só a regra. Puro em `(semente, de onde)`.
 */
import { alturaJogoEm, inclinacaoJogoEm } from '../../src/sim/mapa/altura_jogo';
import { climaEm } from '../../src/sim/mapa/beira_plantas';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { CASTELO, castelosNaArea } from '../../src/sim/mapa/pedras_serra';
import { distanciaDaAguaDoRelevo } from '../../src/sim/mapa/relevo';
import { zonasDaSerra } from '../../src/sim/mapa/zonas_serra';
import { expostoEm, serraEm } from '../../src/sim/mapa/serra';

export const PARADAS_DA_SERRA = ['topo', 'encosta', 'borda', 'montanha'] as const;
export type ParadaDaSerra = (typeof PARADAS_DA_SERRA)[number];
export interface LugarDaSerra { x: number; z: number; /** Para onde ela e a câmera olham (unitário, no plano). */ olhar: readonly [number, number] }

/** Passo (u) entre dois pontos da procura, até onde (u) ela vai, e quantos rumos olha em volta de cada ponto. */
const PASSO = 9;
const ALCANCE = 520;
const RUMOS = 12;
/** Até onde (u) a parada mostra o lugar, a folga (u) da água e a inclinação (graus) em que ela fica de pé à vontade. */
const VISTA = 9;
const SECO = 4;
const MANSO = 24;
/** Distância (u) da encosta ao castelo de pedra. */
const LONGE_DO_CASTELO = 22;

const serve = (x: number, z: number, semente: number): boolean => pesoDaMontanha(x, z, semente) <= 0 && seguro(x, z, semente);
const seguro = (x: number, z: number, semente: number): boolean => inclinacaoJogoEm(x, z, semente) < MANSO && distanciaDaAguaDoRelevo(x, z, SECO, semente) >= SECO;
const olhando = (dx: number, dz: number): readonly [number, number] => {
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
};
/** As médias de `f` em volta do ponto, por rumo. */
const emVolta = <T>(x: number, z: number, raio: number, f: (px: number, pz: number) => T): T[] =>
  Array.from({ length: RUMOS }, (_, k) => f(x + raio * Math.cos((k * 2 * Math.PI) / RUMOS), z + raio * Math.sin((k * 2 * Math.PI) / RUMOS)));
const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** Na frente da ferradura, olhando o fundo dela. */
function doTopo(de: { x: number; z: number }, semente: number): LugarDaSerra | null {
  let melhor: LugarDaSerra | null = null, perto = Infinity;
  // Do quadrado menor ao maior: achar os topos do alcance inteiro leva segundos no celular.
  for (let raio = ALCANCE / 4; raio <= ALCANCE && perto > raio / 2; raio *= 2) for (const c of castelosNaArea(de.x - raio, de.z - raio, de.x + raio, de.z + raio, semente)) {
    const d = Math.hypot(c.x - de.x, c.z - de.z), dx = Math.cos(c.abre), dz = Math.sin(c.abre), r = CASTELO.raio + 1.8;
    const x = c.x + dx * r, z = c.z + dz * r;
    if (d < perto && serve(x, z, semente)) { melhor = { x, z, olhar: [-dx, -dz] }; perto = d; }
  }
  return melhor;
}

/** Morro acima, onde o urzal, o capim dourado e o abrigo de um degrau dividem o chão. */
function daEncosta(x: number, z: number, semente: number): LugarDaSerra | null {
  if (serraEm(x, z, semente) < 0.95) return null;
  const exposto = expostoEm(x, z, semente);
  if (exposto < 0.35 || exposto > 0.75 || !serve(x, z, semente)) return null;
  const zonas = [VISTA / 4, VISTA / 2].flatMap((r) => emVolta(x, z, r, (px, pz) => zonasDaSerra(px, pz, semente)));
  const urze = media(zonas.map((q) => q.urze));
  if (urze < 0.35 || urze > 0.7 || media(zonas.map((q) => q.dourado)) < 0.15 || !zonas.some((q) => q.abrigo > 0.5)) return null;
  // Longe do castelo: ao lado dele a encosta seria o topo outra vez.
  if (castelosNaArea(x, z, x, z, semente, LONGE_DO_CASTELO).length) return null;
  const dx = alturaJogoEm(x + 4, z, semente) - alturaJogoEm(x - 4, z, semente), dz = alturaJogoEm(x, z + 4, semente) - alturaJogoEm(x, z - 4, semente);
  return Math.hypot(dx, dz) < 0.8 ? null : { x, z, olhar: olhando(dx, dz) };
}

/** Entre as duas, de lado para a mata e a serra. */
function daBorda(x: number, z: number, semente: number): LugarDaSerra | null {
  const serra = serraEm(x, z, semente);
  if (serra < 0.4 || serra > 0.75) return null;
  const mata = emVolta(x, z, VISTA, (px, pz) => climaEm(px, pz, semente).mata), alto = emVolta(x, z, VISTA, (px, pz) => serraEm(px, pz, semente));
  if (!mata.some((m) => m > 0.6) || !alto.some((s) => s > 0.9) || !serve(x, z, semente)) return null;
  const a = (mata.indexOf(Math.max(...mata)) * 2 * Math.PI) / RUMOS;
  return { x, z, olhar: olhando(Math.cos(a), Math.sin(a)) };
}

/** Onde a serra encosta na montanha, olhando para ela: em qualquer distância, a mais perto. */
function daMontanha(de: { x: number; z: number }, semente: number): LugarDaSerra | null {
  if (!MONTANHA.ligada) return null;
  const m = primeiraMontanha(semente);
  let melhor: LugarDaSerra | null = null, perto = Infinity;
  for (let k = 0; k < 360; k++) {
    const c = Math.cos((k * Math.PI) / 180), s = Math.sin((k * Math.PI) / 180);
    for (let r = RAIO_MACICO; r > RAIO_MACICO - 80; r -= 8) {
      const x = m.x + r * c, z = m.z + r * s, d = Math.hypot(x - de.x, z - de.z);
      if (d >= perto || serraEm(x, z, semente) < 0.5 || !seguro(x, z, semente)) continue;
      melhor = { x, z, olhar: [-c, -s] };
      perto = d;
    }
  }
  return melhor;
}

/** A parada pedida mais perto de `de`, ou `null` se não há no alcance. */
export function lugarDaSerra(parada: ParadaDaSerra, semente: number, de: { x: number; z: number }): LugarDaSerra | null {
  if (parada === 'topo') return doTopo(de, semente);
  if (parada === 'montanha') return daMontanha(de, semente);
  const acha = parada === 'encosta' ? daEncosta : daBorda;
  for (let anel = 0; anel * PASSO <= ALCANCE; anel++) for (let j = -anel; j <= anel; j++) for (let i = -anel; i <= anel; i += Math.abs(j) === anel ? 1 : 2 * anel || 1) {
    const p = acha(Math.round(de.x / PASSO + i) * PASSO, Math.round(de.z / PASSO + j) * PASSO, semente);
    if (p) return p;
  }
  return null;
}
