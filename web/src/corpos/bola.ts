/**
 * A BOLA DE PELO: um slime peludo, sem pernas. O molde é um bicho redondo e torto, de mechas grandes sobre o pelo miúdo; quem o
 * assenta no chão é a junta `base`, a barriga que se espalha parada, na carga e no pouso, e se recolhe no ar e na rolagem.
 */
import { clamp01, smoothstep } from '../sim/rng';
import { mul, ponto, soma, sub, unit, type V3 } from '../sim/v3';
import { TAU } from '../sim/vec';
import { bola, casca, dosDoisLados, type Molde, type Preso } from './molde';
import { acaso, pelagem, type Couro, type Fio } from './pelo';
import { misturarPoses, onda, porChaves, type Marcha, type NomePose, type Pose } from './pose';
import type { Forma, Momento } from './forma';

const R = 0.36, C: V3 = [0, R, 0];
/** O pelo miúdo, que a cobre inteira, e as mechas, que lhe fazem o contorno: quantos, e quanto a ponta sai da pele (m). */
const TUFOS = 300, PELO = 0.034, MECHAS = 72, MECHA = 0.046;
/** O raio com que ela rola: a bola e o pelo amassado. */
const ROLA = R + 0.03;
/** Para onde o rosto olha, onde ficam os olhos e o focinho: ali o pelo não nasce. */
const ROSTO: V3 = unit([0, 0.05, 1]), OLHO: V3 = unit([0.155, 0.095, 0.305]), NARIZ: V3 = unit([0, -0.06, 0.38]);

const presoDaBola = (u: V3): Preso => ['corpo', 'base', smoothstep(0.05, 0.8, -u[1])];
/** Quanto a pele foge da bola em cada direção: as bochechas, a nuca alta, a garupa larga e um calombo ou outro. */
const torta = (u: V3): number => 1 + 0.13 * smoothstep(0.2, 0.9, Math.abs(u[0])) * smoothstep(0.55, -0.25, u[1]) + 0.16 * smoothstep(0.1, 0.9, -u[2]) * smoothstep(0.75, -0.1, u[1])
  + 0.04 * smoothstep(0.6, 1, u[1]) + 0.03 * Math.sin(5 * u[0] + 1.3) * Math.sin(4 * u[1] + 2.1 * u[2]);

/** A pele dela, por direção a partir do meio. */
const COURO: Couro<V3> = {
  pele: (u, sai) => { const r = R * torta(u) + sai; return [u[0] * r * 1.04, C[1] + u[1] * r * 0.98, u[2] * r]; },
  fora: (u) => u,
  meio: () => C,
  preso: presoDaBola,
};

/** O mesmo couro com o meio do lado de fora: o que nasce nele olha para dentro. */
const AVESSO: Couro<V3> = { ...COURO, meio: (u) => soma(C, mul(u, 3)) };

/** O ponto `i` de `n` espalhados por igual na bola toda (espiral). */
const espalhado = (i: number, n: number): V3 => {
  const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return [Math.sin(a) * r, y, Math.cos(a) * r];
};

/** As mechas: poucas, grandes e de tamanho desigual, caídas para trás e para baixo. Fora do rosto, e também embaixo, que rola. */
function* mechas(): Generator<Fio<V3>> {
  for (let i = 0; i < MECHAS; i++) {
    const u = espalhado(i, MECHAS), sorte = acaso(i + 7);
    if (ponto(u, ROSTO) > 0.5) continue;
    const torce = (acaso(i * 3 + 1) - 0.5) * 1.1, rumo: V3 = unit([torce, -0.75, -0.55]), deita = unit(sub(rumo, mul(u, ponto(rumo, u))));
    yield { de: u, ate: unit(soma(mul(u, R), mul(deita, 0.13 + 0.08 * sorte))), larg: 0.19 + 0.07 * sorte, sai: MECHA * (0.55 + 0.9 * sorte), tom: i % 2 ? 'dorso' : 'corpo', ponta: i % 3 ? 'ponta' : 'manta' };
  }
}

/** O pelo miúdo por igual na bola toda, também embaixo. No rosto, mais curto e aberto em volta do focinho. */
function* tufos(): Generator<Fio<V3>> {
  for (let i = 0; i < TUFOS; i++) {
    const u = espalhado(i, TUFOS);
    if (Math.min(ponto([Math.abs(u[0]), u[1], u[2]], OLHO) - 0.02, ponto(u, NARIZ)) > 0.965) continue;
    const rosto = smoothstep(0.6, 0.92, ponto(u, ROSTO)), sorte = acaso(i);
    const rumo = soma(mul(unit([0, -0.6, -0.8]), 1 - rosto), mul(unit(sub(u, mul(ROSTO, ponto(u, ROSTO)))), rosto)), deita = unit(sub(rumo, mul(u, ponto(rumo, u))));
    const longo = (0.15 - 0.06 * rosto) * (0.8 + 0.4 * sorte), fim = unit(soma(mul(u, R), mul(deita, longo)));
    yield { de: u, ate: fim, larg: 0.092 - 0.022 * rosto, sai: PELO * (1 - 0.6 * rosto) * (0.7 + 0.6 * sorte), tom: i % 3 ? 'dorso' : 'corpo', ponta: i % 4 ? 'ponta' : 'manta' };
  }
}

function molde(m: Molde): void {
  bola(m, [0, R, -0.03], [R * 1.11, R * 0.98, R * 1.09], 10, 7, presoDaBola, 'corpo');
  pelagem(m, COURO, tufos());
  // A mecha se solta da pele: o avesso dela também se vê, ou o chão apareceria pela fresta.
  for (const couro of [COURO, AVESSO]) pelagem(m, couro, mechas());
  dosDoisLados((s, l) => {
    const j = `orelha${l}`;
    casca(m, [{ c: [s * 0.21, 0.58, 0.1], w: 0.085, cima: 0.05, j }, { c: [s * 0.238, 0.655, 0.1], w: 0.1, cima: 0.046, j }, { c: [s * 0.255, 0.71, 0.1], w: 0.08, cima: 0.04, j }, { c: [s * 0.263, 0.745, 0.1], w: 0.042, cima: 0.03, j }], 8, 'dorso', [s * 0.266, 0.756, 0.1]);
    casca(m, [{ c: [s * 0.225, 0.61, 0.138], w: 0.05, cima: 0.02, j }, { c: [s * 0.247, 0.67, 0.138], w: 0.052, cima: 0.018, j }, { c: [s * 0.257, 0.705, 0.13], w: 0.026, cima: 0.012, j }], 6, 'pele');
    bola(m, [s * 0.155, 0.455, 0.305], [0.062, 0.072, 0.045], 8, 5, 'corpo', 'olho');
    bola(m, [s * 0.155 + 0.018, 0.492, 0.338], [0.02, 0.022, 0.014], 5, 3, 'corpo', 'brilho');
    bola(m, [s * 0.055, 0.31, 0.335], [0.058, 0.044, 0.046], 7, 4, 'corpo', 'dorso');
  });
  bola(m, [0, 0.345, 0.385], [0.036, 0.026, 0.024], 6, 4, 'corpo', 'focinho');
}

/** O corpo assentado: a saia larga e baixa. `a` é quanto ele achata (negativo estica). */
const assenta = (a: number, saia: number): Pose => ({
  raiz: {},
  corpo: { d: [0, -R * a, 0], e: [1 + a * 0.5, 1 - a, 1 + a * 0.5] },
  base: { e: [saia, 0.42, saia] },
  orelhaE: { g: [0, 0, -a * 0.9] }, orelhaD: { g: [0, 0, a * 0.9] },
});
const PARADA = assenta(0.13, 1.24), CARGA = assenta(0.34, 1.4), POUSO = assenta(0.42, 1.35);
/** No ar ela estica, e a saia pende como uma gota. */
const NO_AR: Pose = { raiz: {}, corpo: { d: [0, 0.03, 0], e: [0.9, 1.14, 0.9], g: [-0.12, 0, 0] }, base: { d: [0, -0.06, -0.03], e: [0.72, 1.35, 0.72] }, orelhaE: { g: [0.25, 0, -0.35] }, orelhaD: { g: [0.25, 0, 0.35] } };
const SALTA = assenta(-0.1, 0.95), DESCE = assenta(0.05, 1.1);

/**
 * O pulo. No chão ela não anda: `z` desfaz o avanço do corpo enquanto está assentada, e o salto o devolve. Assim quem
 * joga vai em velocidade constante e o slime não patina.
 */
function pulo(f: number, { passada, apoio, alto }: Marcha): Pose {
  // O ciclo começa no meio do apoio: pouso, parada, carga; e salta.
  const meio = apoio / 2, forma = porChaves([[0, PARADA], [meio * 0.6, CARGA], [meio, SALTA], [meio + 0.1, NO_AR], [1 - meio - 0.1, NO_AR], [1 - meio, DESCE], [1 - meio * 0.55, POUSO], [1, PARADA]], f);
  const noAr = f > meio && f < 1 - meio, u = (f - meio) / (1 - apoio);
  const y = noAr ? alto * 4 * u * (1 - u) : 0;
  const z = noAr ? -meio * passada + 2 * meio * passada * u : -passada * (f < 0.5 ? f : f - 1);
  return { ...forma, raiz: { d: [0, y, z] } };
}

/** A rolagem: a bola inteira, as orelhas coladas, e o chão andado é a volta dela. */
const rola = (f: number, quique: number): Pose => ({
  raiz: { d: [0, ROLA - R + quique * Math.abs(onda(f)), 0] },
  corpo: { g: [f * TAU, 0, 0] },
  orelhaE: { g: [-0.5, 0, 0.75], e: [0.8, 0.7, 0.8] }, orelhaD: { g: [-0.5, 0, -0.75], e: [0.8, 0.7, 0.8] },
});
/** Boiando ela solta a barriga e balança com a água. */
const boia = (f: number): Pose => ({
  raiz: { d: [0, 0.02 * onda(f), 0] },
  corpo: { g: [0.1 * onda(f, 0.25), 0, 0.07 * onda(f)] },
  orelhaE: { g: [0, 0, -0.1 * onda(f)] }, orelhaD: { g: [0, 0, -0.1 * onda(f)] },
});

/** A altura da boca no molde, parada, e até onde ela salta atrás do que come (m do molde). */
const BOCA = 0.3, SALTO_DA_BOCA = [0.12, 2.2] as const;
/** Ela come aos pulinhos: o de cada bocada leva a boca à altura do que ela pega; o que está no chão, cai em cima. */
function bocada(f: number, alvo: number): Pose {
  const alto = Math.min(SALTO_DA_BOCA[1], Math.max(SALTO_DA_BOCA[0], alvo - BOCA)), u = clamp01((f - 0.25) / 0.5);
  const forma = porChaves([[0, PARADA], [0.2, CARGA], [0.28, SALTA], [0.5, NO_AR], [0.75, DESCE], [0.86, POUSO], [1, PARADA]], f);
  // O rosto vai ao que ela come: para cima no alto, para baixo no chão.
  const olha = (alvo < BOCA ? 0.45 : -0.3) * Math.sin(Math.PI * u);
  return { ...forma, raiz: { d: [0, alto * 4 * u * (1 - u), 0] }, corpo: { ...forma.corpo, g: [(forma.corpo.g?.[0] ?? 0) + olha, 0, 0] } };
}

/** Dormindo ela se esparrama, com o rosto caído para a frente e as orelhas largadas, e sobe e desce devagar. */
function dorme(f: number): Pose {
  const p = assenta(0.27 - 0.03 * onda(f), 1.4 - 0.03 * onda(f));
  return { ...p, corpo: { ...p.corpo, g: [0.3, 0, 0] }, orelhaE: { g: [0.5, 0, -0.85] }, orelhaD: { g: [0.5, 0, 0.85] } };
}

function pose(nome: NomePose, f: number, { marcha, alvo = 0 }: Momento): Pose {
  switch (nome) {
    case 'andar': return pulo(f, marcha!);
    case 'correr': return rola(f, marcha!.alto);
    case 'pular': return porChaves([[0, SALTA], [0.2, NO_AR], [0.8, NO_AR], [1, DESCE]], f);
    case 'pousar': return porChaves([[0, DESCE], [0.35, POUSO], [1, PARADA]], f);
    case 'nadar': return boia(f);
    case 'comer': return bocada(f, alvo);
    case 'dormir': return dorme(f);
    case 'parado': return assenta(0.13 + 0.02 * onda(f), 1.24 + 0.02 * onda(f));
  }
}

/** Copiando o chão, ela se achata nele de orelhas baixas, onde quer que o pulinho a tenha; se sai rolando no meio, o giro é o da rolagem. */
function copia(p: Pose, quanto: number): Pose {
  const m = misturarPoses(p, CARGA, 0.8 * smoothstep(0, 1, quanto));
  return { ...m, raiz: p.raiz, corpo: { ...m.corpo, g: p.corpo.g } };
}

export const BOLA = {
  juntas: { raiz: { pai: null, em: [0, 0, 0] }, corpo: { pai: 'raiz', em: C }, base: { pai: 'corpo', em: [0, 0, 0] }, orelhaE: { pai: 'corpo', em: [0.2, 0.61, 0.12] }, orelhaD: { pai: 'corpo', em: [-0.2, 0.61, 0.12] } },
  molde, pose, rola: true,
  golpe: (p, qual, quanto) => (qual === 'copia' ? copia(p, quanto) : p),
  // Rolando ela não deixa o chão; pulando, está nele no começo e no fim do ciclo.
  noChao: (nome, f, { apoio }) => nome === 'correr' || f <= apoio / 2 || f >= 1 - apoio / 2,
} as const satisfies Forma;
