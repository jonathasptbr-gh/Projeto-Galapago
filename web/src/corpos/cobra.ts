/** A COBRA: uma fila de gomos que se deita na linha do corpo, e a cabeça na ponta dela (`ator_fio.ts` diz por onde a linha passa). */
import { pelaLinha } from '../sim/fio';
import { clamp01, smoothstep } from '../sim/rng';
import type { V3 } from '../sim/v3';
import type { Cabeca, FormaDeFio } from './ator_fio';
import { bola, casca, dosDoisLados, mecha, type Anel, type Molde, type Preso } from './molde';
import type { Junta, Pose } from './pose';
import type { Osso } from './forma';

const GOMOS = 30, COMPRIMENTO = 4.75, GOMO = COMPRIMENTO / GOMOS;
/** O tamanho da cabeça: pouco mais larga que o corpo (operador). Maior que isto, ela lê como um bicho de cauda. */
const CABECA: V3 = [0.68, 0.71, 0.76];
/** O crânio, da nuca ao focinho: z, meia-largura e altura acima da boca. É a de uma jiboia (operador): de cima, o mais largo fica atrás, na articulação da mandíbula, a nuca passa sem degrau para o pescoço e o focinho é largo e quase truncado. De lado e de frente, cheia e redonda (operador): bochecha a prumo, focinho alto e sem aresta. */
const CRANIO: readonly (readonly [number, number, number])[] = [
  [-0.24, 0.088, 0.086], [-0.17, 0.099, 0.098], [-0.11, 0.113, 0.108], [-0.06, 0.126, 0.117], [-0.015, 0.131, 0.124], [0.05, 0.121, 0.121], [0.12, 0.106, 0.109], [0.18, 0.093, 0.093], [0.23, 0.081, 0.077], [0.262, 0.069, 0.061], [0.282, 0.048, 0.037],
];
/** A mandíbula: z, meia-largura e altura abaixo da boca. A garganta, atrás do queixo, não abre com ela. */
const MANDIBULA: readonly (readonly [number, number, number])[] = [[-0.24, 0.086, 0.05], [-0.16, 0.097, 0.06], [-0.075, 0.116, 0.07], [-0.01, 0.123, 0.073], [0.08, 0.11, 0.067], [0.17, 0.09, 0.054], [0.235, 0.074, 0.042], [0.265, 0.052, 0.026]];
/** O quanto a seção da cabeça é mais cheia que a elipse. */
const CHEIA = 0.72;
/** A altura da linha da boca, contada do meio do pescoço. */
const BOCA = -0.012;
const NOMES = Array.from({ length: GOMOS }, (_, i) => `c${i}`);
/** Um ponto da cabeça no tamanho dela. */
const naCabeca = ([x, y, z]: V3): V3 => [x * CABECA[0], y * CABECA[1], z * CABECA[2]];
/** A nuca passa aos poucos da cabeça ao primeiro gomo, para não abrir degrau quando o pescoço dobra. */
const daNuca = (z: number): Preso => (z < -0.06 ? ['cabeca', NOMES[0], clamp01((-0.06 - z) / 0.18)] : 'cabeca');

/** O raio do corpo a `s` metros da nuca. */
const raio = (s: number): number => 0.062 + 0.013 * smoothstep(0, 1, s) - 0.07 * smoothstep(0.5 * COMPRIMENTO, COMPRIMENTO, s);

function molde(m: Molde): void {
  const passos = GOMOS * 2, aneis: Anel[] = [];
  for (let k = 0; k <= passos; k++) {
    const s = (k / passos) * COMPRIMENTO, r = raio(s), i = s / GOMO - 0.5, a = Math.max(0, Math.min(GOMOS - 1, Math.floor(i))), b = Math.min(GOMOS - 1, a + 1);
    aneis.push({ c: [0, 0, -s], w: r * 1.08, cima: r, baixo: r * 0.8, j: [NOMES[a], NOMES[b], clamp01(i - a)] });
  }
  // As selas escuras do dorso: dois anéis sim, dois não.
  casca(m, aneis, 7, (alto, k) => (alto < -0.5 ? 'ventre' : k > passos - 4 ? 'ponta' : alto > 0.35 && k % 4 < 2 ? 'mancha' : alto > 0.35 ? 'dorso' : 'corpo'));
  const daCabeca = m.pos.length;
  // O céu da boca é vermelho; por fora só aparece a linha entre os lábios.
  casca(m, CRANIO.map(([z, w, cima]): Anel => ({ c: [0, BOCA, z], w, cima, baixo: 0.008, cheio: CHEIA, j: daNuca(z) })), 14,
    (alto, k) => (alto < -0.5 ? (k > 1 ? 'boca' : 'ventre') : k > 8 ? 'focinho' : alto > 0.6 && k > 1 && k < 7 ? 'mancha' : 'dorso'));
  // A linha da boca: uma fita escura entre os lábios, um dedo para fora deles.
  casca(m, CRANIO.slice(3).map(([z, w]): Anel => ({ c: [0, BOCA - 0.002, z + 0.002], w: w * 1.012, cima: 0.006, cheio: CHEIA, j: 'cabeca' })), 14, 'pele');
  casca(m, MANDIBULA.map(([z, w, baixo]): Anel => ({ c: [0, BOCA - 0.004, z], w, cima: 0.008, baixo, cheio: CHEIA, j: z < 0 ? daNuca(z) : 'queixo' })), 14, (alto, k) => (alto > 0.5 && k > 2 ? 'boca' : k < 3 ? 'mancha' : 'ventre'));
  dosDoisLados((s) => {
    // O olho fica no lado da cabeça, rente a ela e perto do focinho, com a pálpebra em volta, e a narina na ponta.
    bola(m, [s * 0.079, 0.038, 0.167], [0.015, 0.026, 0.03], 8, 5, 'cabeca', 'mancha');
    bola(m, [s * 0.085, 0.037, 0.175], [0.017, 0.02, 0.022], 8, 5, 'cabeca', 'olho');
    bola(m, [s * 0.099, 0.045, 0.183], [0.005, 0.007, 0.008], 6, 4, 'cabeca', 'brilho');
    bola(m, [s * 0.052, 0.026, 0.266], [0.007, 0.006, 0.007], 4, 3, 'cabeca', 'olho');
    mecha(m, [s * 0.05, -0.008, 0.215], [s * 0.046, -0.04, 0.175], 0.018, [0, 0, 1], 'cabeca', 'casco');
    mecha(m, [0, -0.012, 0.36], [s * 0.03, -0.01, 0.43], 0.014, [0, 1, 0], 'lingua', 'boca');
  });
  mecha(m, [0, -0.014, 0.2], [0, -0.012, 0.4], 0.022, [0, 1, 0], 'lingua', 'boca');
  for (let i = daCabeca; i < m.pos.length; i++) m.pos[i] *= CABECA[i % 3];
}

/** Do pé do pescoço erguido à nuca (m): daí para trás o corpo fica no chão. */
const PESCOCO: readonly [number, number] = [0.05, 0.6];
/** A altura do meio do corpo sobre o apoio: um dedo acima do chão, para a grama rasteira não o cobrir. */
const altura = (s: number): number => raio(Math.min(s, COMPRIMENTO)) * 0.8 + 0.025;

/** Os gomos deitados na linha (m do molde, da nuca à cauda, no apoio), um a cada `GOMO` metros dela. */
function deitar(linha: readonly V3[], { ergue, baixa, vira, abre, lingua }: Cabeca): Pose {
  let s = 0;
  const em = pelaLinha(linha.map((p, i): V3 => {
    if (i) s += Math.hypot(p[0] - linha[i - 1][0], p[1] - linha[i - 1][1], p[2] - linha[i - 1][2]);
    return [p[0], p[1] + altura(s) + ergue * (1 - smoothstep(PESCOCO[0], PESCOCO[1], s)), p[2]];
  }));
  const juntas: Record<string, Junta> = {};
  const deita = (nome: string, onde: number, descanso: V3, folga: number): readonly [number, number] => {
    const a = em(Math.max(0, onde - folga)), p = em(onde), b = em(onde + folga), d: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const g: V3 = [-Math.atan2(d[1], Math.hypot(d[0], d[2])), Math.atan2(d[0], d[2]), 0];
    juntas[nome] = { d: [p[0] - descanso[0], p[1] - descanso[1], p[2] - descanso[2]], g };
    return [g[0], g[1]];
  };
  const [cai, rumo] = deita('cabeca', 0, [0, 0, 0], 0.04);
  NOMES.forEach((n, k) => deita(n, (k + 0.5) * GOMO, [0, 0, -(k + 0.5) * GOMO], GOMO / 2));
  // A cabeça olha para a frente: metade do rumo do pescoço passa para ela, e nada dele quando ele vem de trás.
  juntas.cabeca = { d: juntas.cabeca.d, g: [cai * 0.15 + baixa, Math.sin(rumo) * 0.5 + vira, 0] };
  juntas.queixo = { g: [abre, 0, 0] };
  juntas.lingua = { d: [0, 0, -0.17 * CABECA[2] * (1 - lingua)], e: [1, 1, Math.max(0.3, lingua)] };
  return juntas;
}

export const COBRA: FormaDeFio = {
  juntas: {
    raiz: { pai: null, em: [0, 0, 0] },
    ...Object.fromEntries(NOMES.map((n, k): [string, Osso] => [n, { pai: 'raiz', em: [0, 0, -(k + 0.5) * GOMO] }])),
    cabeca: { pai: 'raiz', em: [0, 0, 0] }, queixo: { pai: 'cabeca', em: naCabeca([0, -0.012, -0.02]) }, lingua: { pai: 'cabeca', em: naCabeca([0, -0.012, 0.2]) },
  },
  molde, deitar, longo: COMPRIMENTO, focinho: naCabeca([0, 0, 0.282])[2], meio: NOMES[Math.round(GOMOS * 0.4)], ventre: NOMES[1],
};
