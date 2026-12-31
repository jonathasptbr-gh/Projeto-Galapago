/**
 * A BOLA DE PELO: um slime peludo, sem pernas. O molde é uma bola inteira; quem a assenta no chão é a junta `base`, a
 * barriga de pelo que se espalha na carga e no pouso e se recolhe no ar e na rolagem.
 */
import { smoothstep } from '../sim/rng';
import { mul, ponto, soma, sub, unit, type V3 } from '../sim/v3';
import { TAU } from '../sim/vec';
import { bola, casca, dosDoisLados, type Molde, type Preso } from './molde';
import { acaso, pelagem, type Couro, type Fio } from './pelo';
import { onda, porChaves, type Marcha, type NomePose, type Pose } from './pose';
import type { Forma } from './forma';

const R = 0.36, C: V3 = [0, R, 0];
/** Os tufos que a cobrem inteira, por igual, e quanto a ponta deles sai da bola (m). */
const TUFOS = 400, PELO = 0.034;
/** O raio com que ela rola: a bola e o pelo amassado. */
const ROLA = R + 0.03;
/** Para onde o rosto olha, onde ficam os olhos e o focinho: ali o pelo não nasce. */
const ROSTO: V3 = unit([0, 0.05, 1]), OLHO: V3 = unit([0.155, 0.095, 0.305]), NARIZ: V3 = unit([0, -0.06, 0.38]);

const presoDaBola = (u: V3): Preso => ['corpo', 'base', smoothstep(0.1, 0.85, -u[1])];

/** A pele dela, por direção a partir do meio. */
const COURO: Couro<V3> = {
  pele: (u, sai) => [u[0] * (R * 1.04 + sai), C[1] + u[1] * (R * 0.98 + sai), u[2] * (R + sai)],
  fora: (u) => u,
  meio: () => C,
  preso: presoDaBola,
};

/** Tufos por igual na bola toda (espiral), também embaixo: rolando, ela é a mesma de todo lado. No rosto, mais curtos e abertos em volta do focinho. */
function* tufos(): Generator<Fio<V3>> {
  for (let i = 0; i < TUFOS; i++) {
    const y = 1 - (2 * (i + 0.5)) / TUFOS, r = Math.sqrt(1 - y * y), a = i * 2.39996, u: V3 = [Math.sin(a) * r, y, Math.cos(a) * r];
    if (Math.min(ponto([Math.abs(u[0]), u[1], u[2]], OLHO) - 0.02, ponto(u, NARIZ)) > 0.965) continue;
    const rosto = smoothstep(0.6, 0.92, ponto(u, ROSTO)), sorte = acaso(i);
    const rumo = soma(mul(unit([0, -0.6, -0.8]), 1 - rosto), mul(unit(sub(u, mul(ROSTO, ponto(u, ROSTO)))), rosto)), deita = unit(sub(rumo, mul(u, ponto(rumo, u))));
    const longo = (0.15 - 0.06 * rosto) * (0.8 + 0.4 * sorte), fim = unit(soma(mul(u, R), mul(deita, longo)));
    yield { de: u, ate: fim, larg: 0.092 - 0.022 * rosto, sai: PELO * (1 - 0.6 * rosto) * (0.7 + 0.6 * sorte), tom: i % 3 ? 'dorso' : 'corpo', ponta: i % 4 ? 'ponta' : 'manta' };
  }
}

function molde(m: Molde): void {
  bola(m, C, [R * 1.04, R * 0.98, R], 10, 7, presoDaBola, 'corpo');
  pelagem(m, COURO, tufos());
  dosDoisLados((s, l) => {
    const j = `orelha${l}`;
    casca(m, [{ c: [s * 0.21, 0.58, 0.1], w: 0.085, cima: 0.05, j }, { c: [s * 0.238, 0.655, 0.1], w: 0.1, cima: 0.046, j }, { c: [s * 0.255, 0.71, 0.1], w: 0.08, cima: 0.04, j }, { c: [s * 0.263, 0.745, 0.1], w: 0.042, cima: 0.03, j }], 8, 'dorso', { bico: [s * 0.266, 0.756, 0.1] });
    casca(m, [{ c: [s * 0.225, 0.61, 0.138], w: 0.05, cima: 0.02, j }, { c: [s * 0.247, 0.67, 0.138], w: 0.052, cima: 0.018, j }, { c: [s * 0.257, 0.705, 0.13], w: 0.026, cima: 0.012, j }], 6, 'pele');
    bola(m, [s * 0.155, 0.455, 0.305], [0.062, 0.072, 0.045], 8, 5, 'corpo', 'olho');
    bola(m, [s * 0.155 + 0.018, 0.492, 0.338], [0.02, 0.022, 0.014], 5, 3, 'corpo', 'brilho');
    bola(m, [s * 0.055, 0.31, 0.335], [0.058, 0.044, 0.046], 7, 4, 'corpo', 'dorso');
  });
  bola(m, [0, 0.345, 0.385], [0.036, 0.026, 0.024], 6, 4, 'corpo', 'focinho');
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
    raiz: { d: [0, ROLA - R + quique * Math.abs(onda(f)), 0] },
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
