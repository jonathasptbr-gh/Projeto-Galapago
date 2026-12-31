/**
 * A BOLA DE PELO: um slime peludo, sem pernas. O molde é uma bola inteira; quem a assenta no chão é a junta `base`, a
 * saia de gel que alarga na carga e no pouso e se recolhe no ar e na rolagem.
 */
import { smoothstep } from '../sim/rng';
import type { V3 } from '../sim/v3';
import { TAU } from '../sim/vec';
import { bola, casca, dosDoisLados, mecha, type Molde, type Preso } from './molde';
import { onda, porChaves, type Marcha, type NomePose, type Pose } from './pose';
import type { Forma } from './forma';

const R = 0.36, C: V3 = [0, R, 0];
/** Quantas mechas cobrem o alto, e quantas fazem a franja sobre o gel. */
const MECHAS = 44, FRANJA = 15;

const presoDaBola = (u: V3): Preso => ['corpo', 'base', smoothstep(0.1, 0.85, -u[1])];

function molde(m: Molde): void {
  bola(m, C, [R * 1.04, R * 0.98, R], 12, 8, presoDaBola, (u) => (u[1] < -0.3 ? 'ventre' : u[1] > 0.45 ? 'dorso' : 'corpo'));
  // As mechas em espiral, do alto para baixo, deitadas para trás e para baixo. O gel de baixo fica liso.
  for (let i = 0; i < MECHAS; i++) {
    const y = 0.96 - (i / (MECHAS - 1)) * 0.98, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    const u: V3 = [Math.sin(a) * r, y, Math.cos(a) * r];
    if (u[2] > 0.62 && y < 0.62 && y > -0.3) continue;
    const raiz: V3 = [u[0] * R * 1.0, C[1] + y * R * 0.95, u[2] * R * 0.96], alto = 0.12 + 0.05 * ((i * 7) % 5) / 4;
    const ate: V3 = [raiz[0] + u[0] * alto * 0.3, Math.max(0.03, raiz[1] + (y * 0.5 - 0.75 + 0.75 * Math.max(0, y)) * alto), raiz[2] + u[2] * alto * 0.3 - alto * 0.8];
    mecha(m, raiz, ate, 0.27, u, presoDaBola(u), y > 0.45 ? 'dorso' : 'corpo', i % 3 ? 'ponta' : 'manta');
  }
  for (let i = 0; i < FRANJA; i++) {
    const a = ((i + 0.5) / FRANJA) * TAU, u: V3 = [Math.sin(a), 0, Math.cos(a)], desce = 0.15 + 0.045 * (i % 2);
    mecha(m, [u[0] * R * 0.98, C[1] - 0.03, u[2] * R * 0.94], [u[0] * R * 1.1, C[1] - 0.03 - desce, u[2] * R * 1.06], 0.21, u, 'corpo', 'corpo', 'manta');
  }
  dosDoisLados((s, l) => {
    const j = `orelha${l}`;
    casca(m, [{ c: [s * 0.2, 0.6, 0.12], w: 0.1, cima: 0.05, j }, { c: [s * 0.235, 0.7, 0.12], w: 0.105, cima: 0.04, j }, { c: [s * 0.25, 0.765, 0.12], w: 0.045, cima: 0.025, j }], 6, 'corpo');
    casca(m, [{ c: [s * 0.21, 0.62, 0.155], w: 0.05, cima: 0.02, j }, { c: [s * 0.235, 0.7, 0.155], w: 0.048, cima: 0.016, j }, { c: [s * 0.245, 0.735, 0.15], w: 0.02, cima: 0.01, j }], 5, 'pele');
    bola(m, [s * 0.155, 0.455, 0.305], [0.062, 0.072, 0.045], 8, 5, 'corpo', 'olho');
    bola(m, [s * 0.155 + 0.018, 0.492, 0.338], [0.02, 0.022, 0.014], 5, 3, 'corpo', 'brilho');
    bola(m, [s * 0.055, 0.31, 0.335], [0.07, 0.05, 0.05], 7, 4, 'corpo', 'dorso');
    // A bochecha: o tufo que emoldura o rosto.
    for (const k of [0, 1]) mecha(m, [s * 0.25, 0.4 - 0.09 * k, 0.24], [s * (0.39 - 0.03 * k), 0.3 - 0.09 * k, 0.24], 0.17, [s * 0.6, 0.1, 0.8], 'corpo', 'corpo', 'ponta');
  });
  bola(m, [0, 0.345, 0.385], [0.036, 0.026, 0.024], 6, 4, 'corpo', 'focinho');
  // O topete.
  for (const x of [-0.07, 0, 0.07]) mecha(m, [x, 0.68, 0.1], [x * 1.7, 0.84 - Math.abs(x), 0.02], 0.11, [0, 0.3, 1], 'corpo', 'dorso', 'ponta');
}

/** O corpo assentado: a saia larga e baixa. `a` é quanto ele achata (negativo estica). */
const assenta = (a: number, saia: number, y = 0, z = 0): Pose => ({
  juntas: {
    raiz: { d: [0, y, z] },
    corpo: { d: [0, -R * a, 0], e: [1 + a * 0.5, 1 - a, 1 + a * 0.5] },
    base: { d: [0, -0.024, 0], e: [saia, 0.6, saia] },
    orelhaE: { g: [0, 0, -a * 0.9] }, orelhaD: { g: [0, 0, a * 0.9] },
  },
});
const PARADA = assenta(0.08, 1.28), CARGA = assenta(0.34, 1.4), POUSO = assenta(0.42, 1.65);
/** No ar ela estica, e a saia pende como uma gota. */
const NO_AR: Pose = { juntas: { raiz: {}, corpo: { d: [0, 0.03, 0], e: [0.9, 1.14, 0.9], g: [-0.12, 0, 0] }, base: { d: [0, -0.06, -0.03], e: [0.72, 1.35, 0.72] }, orelhaE: { g: [0.25, 0, -0.35] }, orelhaD: { g: [0.25, 0, 0.35] } } };

/**
 * O pulo. No chão ela não anda: `z` desfaz o avanço do corpo enquanto está assentada, e o salto o devolve. Assim quem
 * joga vai em velocidade constante e o slime não patina.
 */
function pulo(f: number, { passada, apoio, alto }: Marcha): Pose {
  // O ciclo começa no meio do apoio: pouso, parada, carga; e salta.
  const meio = apoio / 2, forma = porChaves([[0, PARADA], [meio * 0.75, CARGA], [meio, assenta(-0.1, 0.95)], [meio + 0.1, NO_AR], [1 - meio - 0.1, NO_AR], [1 - meio, assenta(0.05, 1.1)], [1 - meio * 0.55, POUSO], [1, PARADA]], f);
  const noAr = f > meio && f < 1 - meio, u = (f - meio) / (1 - apoio);
  const y = noAr ? alto * 4 * u * (1 - u) : 0;
  const z = noAr ? -meio * passada + 2 * meio * passada * u : -passada * (f < 0.5 ? f : f - 1);
  return { juntas: { ...forma.juntas, raiz: { d: [0, y, z] } } };
}

/** A rolagem: a bola inteira, as orelhas coladas, e o chão andado é a volta dela. */
const rola = (f: number, quique: number): Pose => ({
  juntas: {
    raiz: { d: [0, quique * Math.abs(onda(f)), 0] },
    corpo: { g: [f * TAU, 0, 0] },
    orelhaE: { g: [-0.5, 0, 0.75], e: [0.8, 0.7, 0.8] }, orelhaD: { g: [-0.5, 0, -0.75], e: [0.8, 0.7, 0.8] },
  },
});

function pose(nome: NomePose, f: number, marcha: Marcha | null): Pose {
  switch (nome) {
    case 'andar': return pulo(f, marcha!);
    case 'correr': return rola(f, marcha!.alto);
    case 'abaixado': return assenta(0.5 + 0.015 * onda(f), 1.7);
    // O esbarrão: carrega para trás, dispara rolando e volta.
    case 'golpe': return porChaves([[0, PARADA], [0.28, assenta(0.36, 1.2, 0, -0.14)], [0.5, { juntas: { ...NO_AR.juntas, raiz: { d: [0, 0.16, 0.5] }, corpo: { g: [0.5, 0, 0], e: [0.92, 0.94, 1.18] } } }], [0.68, assenta(0.3, 1.3, 0, 0.42)], [1, PARADA]], f);
    default: return assenta(0.08 + 0.02 * onda(f), 1.28 + 0.02 * onda(f));
  }
}

export const BOLA: Forma = {
  juntas: { raiz: { pai: null, em: [0, 0, 0] }, corpo: { pai: 'raiz', em: C }, base: { pai: 'corpo', em: [0, 0.05, 0] }, orelhaE: { pai: 'corpo', em: [0.2, 0.61, 0.12] }, orelhaD: { pai: 'corpo', em: [-0.2, 0.61, 0.12] } },
  molde, pose,
};
