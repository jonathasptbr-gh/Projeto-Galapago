/** O BISÃO: grande e pesado. A corcova, a manta de pelo da frente e a cabeça baixa fazem a silhueta; a garupa é magra. */
import { smoothstep } from '../sim/rng';
import type { V3 } from '../sim/v3';
import { bola, casca, dosDoisLados, mecha, type Anel, type Molde, type Preso } from './molde';
import { onda, pisada, porChaves, type Junta, type Marcha, type NomePose, type Pe, type Pose } from './pose';
import type { Forma } from './forma';

/** O tronco, da garupa ao pescoço: z, topo, ventre, meia-largura e a junta. */
const TRONCO: readonly (readonly [number, number, number, number, Preso])[] = [
  [-1.08, 1.0, 0.84, 0.1, 'tronco'], [-1.0, 1.14, 0.68, 0.24, 'tronco'], [-0.78, 1.22, 0.6, 0.32, 'tronco'], [-0.42, 1.21, 0.54, 0.35, 'tronco'],
  [-0.06, 1.34, 0.5, 0.39, ['tronco', 'peito', 0.4]], [0.2, 1.56, 0.47, 0.42, ['tronco', 'peito', 0.85]], [0.44, 1.64, 0.48, 0.41, 'peito'],
  [0.68, 1.52, 0.54, 0.35, ['peito', 'cabeca', 0.15]], [0.9, 1.32, 0.64, 0.27, ['peito', 'cabeca', 0.6]], [1.02, 1.2, 0.74, 0.2, 'cabeca'],
];
/** Onde a manta de pelo começa. */
const MANTA_Z = 0.1;

function perna(m: Molde, x: number, z: number, topo: number, joelho: V3, l: string, grossa: number, tomAlto: 'corpo' | 'manta'): void {
  const pe: V3 = [x, 0.1, z];
  casca(m, [
    { c: [x * 0.92, topo + 0.12, z], w: grossa * 0.75, cima: grossa * 1.15, j: `coxa${l}` }, { c: [x, topo - 0.06, z], w: grossa, cima: grossa * 1.3, j: `coxa${l}` },
    { c: joelho, w: grossa * 0.66, cima: grossa * 0.74, j: [`coxa${l}`, `canela${l}`, 0.5] }, { c: [x, 0.24, z], w: grossa * 0.46, cima: grossa * 0.5, j: `canela${l}` },
    { c: pe, w: grossa * 0.52, cima: grossa * 0.56, j: [`canela${l}`, `pe${l}`, 0.6] },
  ], 6, (_, k) => (k < 2 ? tomAlto : k === 2 ? 'mancha' : 'ponta'));
  casca(m, [{ c: [x, 0.11, z + 0.01], w: grossa * 0.54, cima: grossa * 0.6, j: `pe${l}` }, { c: [x, 0, z + 0.03], w: grossa * 0.68, cima: grossa * 0.8, j: `pe${l}` }], 6, 'casco');
}

function molde(m: Molde): void {
  const aneis = TRONCO.map(([z, topo, ventre, w, j]): Anel => { const y = ventre + (topo - ventre) * 0.52; return { c: [0, y, z], w, cima: topo - y, baixo: y - ventre, j }; });
  casca(m, aneis, 10, (alto, k) => (k >= 5 ? (alto > 0.75 && k < 8 ? 'corpo' : 'manta') : alto > 0.6 ? 'dorso' : alto < -0.55 ? 'ventre' : 'corpo'));
  // A borda da manta: mechas que caem para trás sobre a garupa magra.
  dosDoisLados((s) => {
    for (let i = 0; i < 7; i++) {
      const a = 0.12 + (i / 6) * 2.3, x = Math.sin(a) * 0.41, y = 1.05 + Math.cos(a) * (Math.cos(a) > 0 ? 0.47 : 0.5), z = MANTA_Z + 0.06 * (i % 2);
      mecha(m, [s * x, y, z + 0.08], [s * x * 1.06, y - 0.1, z - 0.24], 0.27, [s * Math.sin(a), Math.cos(a), 0.2], ['tronco', 'peito', 0.6], i < 2 ? 'corpo' : 'manta', 'mancha');
    }
    // A barra da manta, embaixo do peito e sobre a perna da frente.
    for (let i = 0; i < 5; i++) mecha(m, [s * 0.32, 0.66, 0.22 + i * 0.14], [s * 0.34, 0.36 + 0.04 * (i % 2), 0.2 + i * 0.14], 0.2, [s, 0, 0.1], 'peito', 'manta', 'mancha');
  });
  for (let i = 0; i < 4; i++) mecha(m, [0, 0.62 - 0.01 * i, 0.5 + i * 0.13], [0, 0.32 + 0.05 * i, 0.5 + i * 0.13], 0.26, [0, 0, 1], i > 2 ? 'cabeca' : 'peito', 'manta', 'mancha');
  // A cabeça desce do pescoço ao focinho.
  const cab = (c: V3, w: number, cima: number): Anel => ({ c, w, cima, j: 'cabeca' });
  casca(m, [cab([0, 1.02, 0.86], 0.25, 0.25), cab([0, 1.0, 1.06], 0.25, 0.25), cab([0, 0.9, 1.2], 0.19, 0.19), cab([0, 0.79, 1.32], 0.125, 0.13), cab([0, 0.725, 1.4], 0.094, 0.092)], 8, (alto, k) => (k >= 4 ? 'focinho' : k === 3 ? 'pele' : alto > 0 ? 'mancha' : 'manta'), { bico: [0, 0.7, 1.44] });
  // O topete entre os chifres e a barba.
  for (const x of [-0.13, 0, 0.13]) mecha(m, [x, 1.2, 1.02], [x * 1.1, 1.06, 1.3], 0.18, [0, 0.8, 0.6], 'cabeca', 'manta', 'mancha');
  for (const z of [1.02, 1.14]) mecha(m, [0, 0.76, z], [0, 0.48, z - 0.02], 0.2, [0, 0, 1], 'cabeca', 'manta', 'mancha');
  dosDoisLados((s, l) => {
    const chifre = (c: V3, r: number): Anel => ({ c, w: r, cima: r, j: 'cabeca' });
    casca(m, [chifre([s * 0.2, 1.13, 1.0], 0.062), chifre([s * 0.33, 1.15, 1.0], 0.055), chifre([s * 0.42, 1.25, 1.01], 0.04), chifre([s * 0.43, 1.36, 1.03], 0.018)], 6, (_, k) => (k > 1 ? 'casco' : 'pele'), { lado: [0, 0, 1], bico: [s * 0.41, 1.42, 1.04] });
    mecha(m, [s * 0.22, 1.05, 0.95], [s * 0.42, 1.0, 0.9], 0.13, [0, 0.3, 1], 'cabeca', 'pele', 'manta');
    bola(m, [s * 0.185, 0.97, 1.17], [0.028, 0.034, 0.032], 6, 4, 'cabeca', 'olho');
    bola(m, [s * 0.202, 0.985, 1.186], [0.01, 0.01, 0.01], 4, 3, 'cabeca', 'brilho');
    perna(m, s * 0.24, 0.46, 0.72, [s * 0.24, 0.4, 0.49], `F${l}`, 0.135, 'manta');
    perna(m, s * 0.22, -0.74, 0.76, [s * 0.22, 0.42, -0.8], `T${l}`, 0.15, 'corpo');
  });
  const cauda = (c: V3, r: number, j: Preso): Anel => ({ c, w: r, cima: r, j });
  casca(m, [cauda([0, 1.06, -1.06], 0.04, 'rabo1'), cauda([0, 0.88, -1.16], 0.032, ['rabo1', 'rabo2', 0.5]), cauda([0, 0.72, -1.18], 0.028, 'rabo2')], 5, 'corpo');
  for (const x of [-0.03, 0.03]) mecha(m, [x, 0.74, -1.18], [x * 1.5, 0.5, -1.2], 0.1, [x, 0, -1], 'rabo2', 'mancha', 'ponta');
}

/** Os quatro pés em descanso. */
const PES: Readonly<Record<string, V3>> = { FE: [0.24, 0.1, 0.46], FD: [-0.24, 0.1, 0.46], TE: [0.22, 0.1, -0.74], TD: [-0.22, 0.1, -0.74] };
const ASSENTADOS: Readonly<Record<string, Pe>> = Object.fromEntries(Object.entries(PES).map(([n, em]) => [n, { em }]));
/** Em que ponto do ciclo cada pé pousa: o passo de quatro tempos e o galope pesado, em que as da frente e as de trás batem quase juntas. */
const FASES = { andar: { TE: 0, FE: 0.25, TD: 0.5, FD: 0.75 }, correr: { TE: 0, TD: 0.1, FE: 0.48, FD: 0.58 } } as const;

function marchando(f: number, marcha: Marcha, fases: Readonly<Record<string, number>>, juntas: Readonly<Record<string, Junta>>): Pose {
  const pes = Object.fromEntries(Object.entries(PES).map(([n, em]): [string, Pe] => {
    const p = pisada(f - fases[n], marcha);
    return [n, { em: [em[0] * 0.9, em[1] + p.y, em[2] + p.z], giro: p.noChao ? 0 : 0.6 * Math.min(1, p.y / marcha.alto) }];
  }));
  return { juntas, pes };
}

const rabo = (a: number, b: number): Record<string, Junta> => ({ rabo1: { g: [a, 0, b] }, rabo2: { g: [a * 0.6, 0, b * 1.4] } });

/** As patas afastadas e firmes no chão. */
const FIRME: Readonly<Record<string, Pe>> = { FE: { em: [0.31, 0.1, 0.56] }, FD: { em: [-0.31, 0.1, 0.56] }, TE: { em: [0.28, 0.1, -0.86] }, TD: { em: [-0.28, 0.1, -0.86] } };

function pose(nome: NomePose, f: number, marcha: Marcha | null): Pose {
  switch (nome) {
    case 'andar': return marchando(f, marcha!, FASES.andar, {
      tronco: { d: [0.02 * onda(f), -0.09 + 0.012 * onda(2 * f), 0], g: [0, 0, 0.025 * onda(f)] }, peito: { g: [0.02 * onda(2 * f, 0.2), 0, 0] },
      cabeca: { g: [0.1 + 0.07 * onda(2 * f, 0.1), 0.03 * onda(f), 0] }, ...rabo(-0.1, 0.12 * onda(f)),
    });
    case 'correr': return marchando(f, marcha!, FASES.correr, {
      tronco: { d: [0, -0.13 + 0.035 * onda(f, 0.42), 0], g: [0.05 * onda(f, 0.12), 0, 0] }, peito: { g: [0.03 * onda(f, 0.3), 0, 0] },
      cabeca: { d: [0, -0.05, 0.02], g: [0.42 + 0.12 * onda(f, 0.5), 0, 0] }, ...rabo(0.9 + 0.2 * onda(f), 0.1 * onda(f)),
    });
    // Abaixado: o peito perto do chão, a cabeça rente a ele e as patas abertas.
    case 'abaixado': return { juntas: { tronco: { d: [0, -0.36 + 0.006 * onda(f), 0], g: [0.03, 0, 0] }, peito: { g: [0.05, 0, 0] }, cabeca: { d: [0, -0.04, 0.03], g: [0.02, 0, 0] }, ...rabo(-0.05, 0.03 * onda(f)) }, pes: FIRME };
    // A cabeçada: recolhe o peso, enterra a cabeça, sobe com tudo e volta.
    case 'golpe': {
      const pe: Pose = { juntas: { tronco: { d: [0, -0.03, 0] }, peito: {}, cabeca: {}, ...rabo(0, 0) }, pes: ASSENTADOS };
      return porChaves([[0, pe],
        [0.36, { juntas: { tronco: { d: [0, -0.1, -0.2], g: [0.06, 0, 0] }, peito: { g: [0.12, 0, 0] }, cabeca: { d: [0, -0.1, -0.02], g: [0.75, 0, 0] }, ...rabo(0.5, 0) }, pes: FIRME }],
        [0.5, { juntas: { tronco: { d: [0, -0.02, 0.24], g: [-0.02, 0, 0] }, peito: { g: [0.02, 0, 0] }, cabeca: { d: [0, -0.02, 0.1], g: [0.35, 0, 0] }, ...rabo(1.1, 0) }, pes: FIRME }],
        [0.62, { juntas: { tronco: { d: [0, 0.03, 0.26], g: [-0.12, 0, 0] }, peito: { g: [-0.1, 0, 0] }, cabeca: { d: [0, 0.06, 0.08], g: [-0.42, 0, 0] }, ...rabo(1.3, 0) }, pes: FIRME }], [1, pe]], f);
    }
    default: return { juntas: { tronco: { d: [0, -0.03 + 0.006 * onda(f), 0] }, peito: { e: [1 + 0.008 * onda(f), 1, 1] }, cabeca: { g: [0.05 + 0.04 * onda(f, 0.3), 0.08 * onda(f), 0] }, ...rabo(-0.05, 0.3 * smoothstep(0.5, 0.6, f) * onda(3 * f)) }, pes: ASSENTADOS };
  }
}

const daPerna = (l: string, x: number, z: number, topo: number, joelhoY: number): Record<string, Forma['juntas'][string]> => ({
  [`coxa${l}`]: { pai: l[0] === 'F' ? 'peito' : 'tronco', em: [x, topo, z] }, [`canela${l}`]: { pai: `coxa${l}`, em: [x, joelhoY, z] }, [`pe${l}`]: { pai: `canela${l}`, em: [x, 0.1, z] },
});
const noPe = (l: string, joelho: 1 | -1): NonNullable<Forma['pernas']>[string] => ({ coxa: `coxa${l}`, canela: `canela${l}`, pe: `pe${l}`, joelho });

export const BISAO: Forma = {
  juntas: {
    raiz: { pai: null, em: [0, 0, 0] }, tronco: { pai: 'raiz', em: [0, 0.95, -0.4] }, peito: { pai: 'tronco', em: [0, 1.0, 0.1] }, cabeca: { pai: 'peito', em: [0, 1.12, 0.82] },
    rabo1: { pai: 'tronco', em: [0, 1.06, -1.05] }, rabo2: { pai: 'rabo1', em: [0, 0.86, -1.16] },
    ...daPerna('FE', 0.24, 0.46, 0.76, 0.42), ...daPerna('FD', -0.24, 0.46, 0.76, 0.42), ...daPerna('TE', 0.22, -0.74, 0.8, 0.44), ...daPerna('TD', -0.22, -0.74, 0.8, 0.44),
  },
  pernas: { FE: noPe('FE', 1), FD: noPe('FD', 1), TE: noPe('TE', -1), TD: noPe('TD', -1) },
  molde, pose,
};
