/** A GARÇA: pernas finas, pescoço em S, bico comprido e a asa de três segmentos (`asa.ts`), que dobra em Z junto ao corpo. */
import type { V3 } from '../sim/v3';
import { GRAU } from '../sim/vec';
import { altoDaBatida, asas, ASA_FECHADA, batida, juntasDaAsa, moldeDaAsa } from './asa';
import { bola, casca, dosDoisLados, mecha, pena, type Anel, type Molde, type Preso } from './molde';
import { cadeia, misturarPoses, onda, pisada, porChaves, type Junta, type Marcha, type NomePose, type Pe, type Pose } from './pose';
import type { Forma, Osso } from './forma';

const PESCOCO = ['p1', 'p2', 'p3', 'p4', 'cabeca'] as const;
const NUCA: V3 = [0, 0.84, 0.2], GOMO = 0.135;
const QUADRIL_Y = 0.62, JOELHO_Y = 0.34, PE_Y = 0.03, PERNA_X = 0.065;
/** O ombro esquerdo, onde a asa nasce. */
const OMBRO: V3 = [0.085, 0.82, 0.11];

function molde(m: Molde): void {
  const t = (z: number, y: number, w: number, cima: number, baixo: number): Anel => ({ c: [0, y, z], w, cima, baixo, j: 'tronco' });
  casca(m, [t(-0.36, 0.67, 0.03, 0.02, 0.03), t(-0.24, 0.7, 0.085, 0.065, 0.075), t(-0.06, 0.735, 0.13, 0.11, 0.125), t(0.1, 0.77, 0.12, 0.105, 0.12), t(0.2, 0.81, 0.075, 0.07, 0.085), t(0.25, 0.84, 0.045, 0.04, 0.05)], 8, (alto) => (alto > 0.2 ? 'dorso' : alto > -0.5 ? 'corpo' : 'ventre'));
  const gomo = (k: number): string => PESCOCO[Math.min(4, k)];
  casca(m, [{ c: [0, 0.8, 0.19], w: 0.06, cima: 0.065, j: 'p1' }, ...[0, 1, 2, 3, 4].flatMap((k): Anel[] => {
    const r = 0.047 - 0.0045 * k, y = NUCA[1] + k * GOMO, dobra: Preso = k === 0 ? 'p1' : [gomo(k - 1), gomo(k), 0.5];
    return k === 4 ? [{ c: [0, y, 0.2], w: r, cima: r, j: dobra }] : [{ c: [0, y, 0.2], w: r, cima: r, j: dobra }, { c: [0, y + GOMO / 2, 0.2], w: r * 0.96, cima: r * 0.96, j: gomo(k) }];
  })], 6, (alto, k) => (k < 2 ? 'corpo' : alto > 0.6 && k > 2 && k < 8 ? 'mancha' : 'manta'));
  const topo = NUCA[1] + 4 * GOMO, cab = (z: number, y: number, w: number, cima: number, baixo = cima): Anel => ({ c: [0, topo + y, 0.2 + z], w, cima, baixo, j: 'cabeca' });
  casca(m, [cab(-0.07, 0.0, 0.03, 0.03), cab(-0.02, 0.012, 0.05, 0.05), cab(0.05, 0.01, 0.052, 0.05, 0.042), cab(0.12, 0, 0.032, 0.03)], 8, (alto) => (alto > 0.3 && alto < 0.95 ? 'mancha' : 'manta'));
  casca(m, [cab(0.1, 0.002, 0.026, 0.024, 0.006), cab(0.24, -0.006, 0.017, 0.016, 0.004)], 6, 'focinho', { bico: [0, topo - 0.014, 0.6] });
  casca(m, [{ c: [0, topo - 0.012, 0.29], w: 0.022, cima: 0.004, baixo: 0.016, j: 'bico' }, { c: [0, topo - 0.014, 0.42], w: 0.014, cima: 0.003, baixo: 0.011, j: 'bico' }], 6, 'boca', { bico: [0, topo - 0.016, 0.57] });
  // As duas penas compridas da nuca.
  for (const x of [-0.02, 0.02]) mecha(m, [x, topo + 0.035, 0.15], [x * 2.4, topo - 0.02, -0.1], 0.034, [0, 1, 0], 'cabeca', 'mancha');
  for (const x of [-0.04, 0, 0.04]) mecha(m, [x, 0.79, 0.24], [x * 0.7, 0.6, 0.25], 0.055, [0, 0, 1], 'p1', 'ventre', 'manta');
  for (const x of [-0.07, 0.07, -0.035, 0.035, 0]) pena(m, [x * 0.4, 0.7 - Math.abs(x) * 0.1, -0.26], [x * 1.1, 0.635 - Math.abs(x) * 0.15, -0.53 + Math.abs(x) * 0.3], 0.085, [0, 1, 0], 'cauda', 'corpo', 'dorso');
  dosDoisLados((s, l) => {
    bola(m, [s * 0.044, topo + 0.018, 0.275], [0.014, 0.016, 0.017], 6, 4, 'cabeca', 'olho');
    bola(m, [s * 0.053, topo + 0.024, 0.282], [0.005, 0.005, 0.006], 4, 3, 'cabeca', 'brilho');
    const perna = (y: number, r: number, j: Preso): Anel => ({ c: [s * PERNA_X, y, 0], w: r, cima: r, j });
    casca(m, [perna(QUADRIL_Y + 0.05, 0.05, `coxa${l}`), perna(QUADRIL_Y - 0.08, 0.04, `coxa${l}`), perna(JOELHO_Y + 0.1, 0.019, `coxa${l}`), perna(JOELHO_Y, 0.024, [`coxa${l}`, `canela${l}`, 0.5]), perna(JOELHO_Y - 0.06, 0.016, `canela${l}`), perna(PE_Y, 0.016, `canela${l}`)], 5, (_, k) => (k < 2 ? 'ventre' : 'casco'));
    for (const [dx, dz] of [[0.06, 0.13], [0, 0.16], [-0.06, 0.13], [0, -0.09]]) mecha(m, [s * PERNA_X, PE_Y - 0.012, 0], [s * PERNA_X + dx, 0.006, dz], 0.036, [0, 1, 0], `pe${l}`, 'casco');
  });
  moldeDaAsa(m, OMBRO);
  // As escapulares: a capa curta que cobre a raiz da asa, aberta ou fechada.
  dosDoisLados((s) => { for (const [x, longo] of [[0.075, 0.3], [0.035, 0.34]] as const) pena(m, [s * x, 0.862 + 0.01 * (0.075 - x) * 20, 0.15], [s * x * 0.75, 0.85, 0.15 - longo], 0.1, [s * 0.35, 1, 0], 'tronco', 'dorso', 'dorso'); });
}

const S_ALTO = [52, -28, -14, 30, 4], S_BAIXO = [72, -66, -40, 62, 6], S_RECOLHIDO = [96, -70, -78, 92, 10];

const FECHADAS = asas(ASA_FECHADA);

const EM_PE: Readonly<Record<string, Pe>> = { E: { em: [PERNA_X, PE_Y, 0.02] }, D: { em: [-PERNA_X, PE_Y, 0.02] } };
const parada = (graus: readonly number[], juntas: Readonly<Record<string, Junta>> = {}, pes = EM_PE): Pose => ({ juntas: { ...FECHADAS, ...cadeia(PESCOCO, graus), ...juntas }, pes });

/** O voo: o pescoço recolhido, as pernas esticadas para trás e a batida da asa, que o corpo acompanha. */
function voo(f: number, forca: number, inclina: number): Pose {
  // O corpo sobe com a descida da asa, e um pouco depois dela.
  const sobe = -0.05 * forca * altoDaBatida(f - 0.07);
  return {
    juntas: {
      ...asas(batida(f, forca)), ...cadeia(PESCOCO, S_RECOLHIDO.map((g, i) => g - (inclina / GRAU + 12) * (i === 4 ? 1 : 0.2))),
      raiz: { d: [0, sobe, 0] }, tronco: { g: [0.2 + inclina + 0.03 * altoDaBatida(f - 0.1), 0, 0] }, cauda: { g: [-0.15, 0, 0], e: [1.35, 1, 1] },
    },
    pes: { E: { em: [PERNA_X * 0.6, 0.66, -0.58], giro: 1.35 }, D: { em: [-PERNA_X * 0.6, 0.63, -0.6], giro: 1.35 } },
  };
}

function pose(nome: NomePose, f: number, marcha: Marcha | null): Pose {
  switch (nome) {
    case 'andar': {
      const pe = (x: number, desvio: number): Pe => { const p = pisada(f + desvio, marcha!); return { em: [x, PE_Y + p.y, 0.02 + p.z], giro: p.noChao ? 0 : 1.1 * (p.y / marcha!.alto) }; };
      // A cabeça espera e se adianta a cada passo.
      const vai = 9 * onda(2 * f);
      return parada(S_ALTO.map((g, i) => g + (i < 4 ? vai * (i % 2 ? -0.6 : 1) : 0)), { tronco: { d: [0.012 * onda(f), 0.01 * onda(2 * f, 0.3) - 0.065, 0], g: [0.03 * onda(2 * f), 0, 0] } }, { E: pe(PERNA_X, 0), D: pe(-PERNA_X, 0.5) });
    }
    case 'voar': return voo(f, 0.62, 0);
    case 'correr': return voo(f, 0.8, 0.16);
    // Abaixada: agacha, encolhe o pescoço nos ombros e fica imóvel.
    case 'abaixado': return parada(S_BAIXO, { tronco: { d: [0, -0.27 + 0.003 * onda(f), 0], g: [-0.04, 0, 0] } });
    // O bico: arma o S, dispara para a frente e para baixo, e volta.
    case 'golpe': {
      const pe = parada(S_ALTO), arma = parada([58, -58, -34, 66, 28], { tronco: { d: [0, -0.02, -0.03], g: [0.04, 0, 0] } });
      const fere = parada([104, 118, 126, 122, 58], { tronco: { d: [0, -0.05, 0.05], g: [0.3, 0, 0] }, bico: { g: [0.22, 0, 0] } });
      return porChaves([[0, pe], [0.38, arma], [0.52, fere], [0.64, misturarPoses(fere, pe, 0.06)], [1, pe]], f);
    }
    default: return parada(S_ALTO.map((g, i) => g + (i < 4 ? 1.5 * onda(f) : 5 * onda(f, 0.4))), { cabeca: { g: [-26 * GRAU + 0.05 * onda(f), 0.28 * onda(f, 0.1), 0] }, tronco: { d: [0, 0.003 * onda(f), 0] } });
  }
}

function esqueleto(): Record<string, Osso> {
  const juntas: Record<string, Osso> = { raiz: { pai: null, em: [0, 0, 0] }, tronco: { pai: 'raiz', em: [0, 0.72, 0] }, cauda: { pai: 'tronco', em: [0, 0.69, -0.28] } };
  PESCOCO.forEach((n, k) => { juntas[n] = { pai: k ? PESCOCO[k - 1] : 'tronco', em: [0, NUCA[1] + k * GOMO, NUCA[2]] }; });
  juntas.bico = { pai: 'cabeca', em: [0, NUCA[1] + 4 * GOMO - 0.01, 0.29] };
  dosDoisLados((s, l) => {
    juntas[`coxa${l}`] = { pai: 'tronco', em: [s * PERNA_X, QUADRIL_Y, 0] };
    juntas[`canela${l}`] = { pai: `coxa${l}`, em: [s * PERNA_X, JOELHO_Y, 0] };
    juntas[`pe${l}`] = { pai: `canela${l}`, em: [s * PERNA_X, PE_Y, 0] };
  });
  return { ...juntas, ...juntasDaAsa('tronco', OMBRO) };
}

export const GARCA: Forma = {
  juntas: esqueleto(), molde, pose,
  pernas: { E: { coxa: 'coxaE', canela: 'canelaE', pe: 'peE', joelho: -1 }, D: { coxa: 'coxaD', canela: 'canelaD', pe: 'peD', joelho: -1 } },
};
