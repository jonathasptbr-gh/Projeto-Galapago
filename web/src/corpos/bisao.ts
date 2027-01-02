/** O BISÃO: grande e pesado. A corcova em cima das patas da frente, a cabeça enorme, larga e baixa, encostada no peito, e a manta de pelo da frente fazem a silhueta. */
import type { Postura } from '../sim/corpo_forca';
import { clamp01, smoothstep } from '../sim/rng';
import { soma, unit, type V3 } from '../sim/v3';
import type { Forma, Momento } from './forma';
import { bola, casca, dosDoisLados, type Anel, type Molde, type Preso } from './molde';
import { couroDosAneis, deCima, fiosDoTrecho, pelagem, type Trecho } from './pelo';
import { entre, misturarPoses, onda, pisada, porChaves, somarPose, type Junta, type Marcha, type NomePose, type Pose } from './pose';

/** O tronco, da garupa ao pescoço: z, topo, ventre, meia-largura e a junta. */
const TRONCO: readonly (readonly [number, number, number, number, Preso])[] = [
  [-1.1, 1.0, 0.82, 0.12, 'tronco'], [-1.02, 1.13, 0.66, 0.27, 'tronco'], [-0.8, 1.18, 0.57, 0.36, 'tronco'], [-0.42, 1.18, 0.54, 0.38, 'tronco'],
  [-0.12, 1.21, 0.53, 0.41, ['tronco', 'peito', 0.3]], [0.1, 1.36, 0.52, 0.43, ['tronco', 'peito', 0.7]], [0.28, 1.55, 0.51, 0.44, 'peito'], [0.45, 1.61, 0.5, 0.44, 'peito'],
  [0.63, 1.53, 0.5, 0.41, 'peito'], [0.79, 1.38, 0.48, 0.38, ['peito', 'cabeca', 0.25]], [0.94, 1.2, 0.5, 0.29, ['peito', 'cabeca', 0.6]],
];
const ANEIS = TRONCO.map(([z, topo, ventre, w, j]): Anel => { const y = ventre + (topo - ventre) * 0.52; return { c: [0, y, z], w, cima: topo - y, baixo: y - ventre, j }; });
/** Quanto o jarrete da perna de trás fica atrás do casco (m). */
const JARRETE = 0.03;
/** Em que anel a manta de pelo da frente começa, e onde ficam a corcova e o fim do pescoço. */
const MANTA = 4.7, CORCOVA = 7, NUCA = 9.8;

/** A casca com o pelo dela: a forma e os trechos de tufos. */
function peludo(m: Molde, aneis: readonly Anel[], trechos: readonly Trecho[]): void {
  const couro = couroDosAneis(aneis);
  for (const t of trechos) pelagem(m, couro, fiosDoTrecho(aneis, t), 0.022);
}

/** O perfil de uma perna, de cima para baixo: altura, meia-largura, meia-profundidade, quanto sai para a frente (m) e a junta (0 a coxa, 1 a canela, 2 o pé, com fração entre elas). */
type Perfil = readonly (readonly [number, number, number, number, number])[];
/** A dianteira sustenta a corcova, a prumo: antebraço de músculo cheio, o joelho marcado, a canela enxuta e o boleto antes do casco. */
const DIANTEIRA: Perfil = [[0.9, 0.12, 0.17, -0.02, 0], [0.74, 0.17, 0.2, -0.01, 0], [0.61, 0.158, 0.178, 0.01, 0], [0.5, 0.112, 0.128, 0.008, 0], [0.425, 0.108, 0.122, 0.018, 0.5], [0.35, 0.078, 0.086, 0.004, 1], [0.22, 0.072, 0.08, -0.004, 1], [0.12, 0.09, 0.1, 0.004, 1.6]];
/** A traseira: coxa e quadril cheios, que se fundem na garupa, e a canela quase a prumo do jarrete ao casco. */
const TRASEIRA: Perfil = [[1.0, 0.08, 0.13, 0.08, 0], [0.92, 0.145, 0.215, 0.085, 0], [0.82, 0.19, 0.26, 0.09, 0], [0.66, 0.17, 0.215, 0.06, 0], [0.53, 0.118, 0.142, 0.005, 0], [0.43, 0.09, 0.108, -JARRETE, 0.5], [0.34, 0.074, 0.082, -0.02, 1], [0.21, 0.07, 0.078, -0.006, 1], [0.11, 0.088, 0.096, 0, 1.6]];

/** Daqui para cima (m) a perna se funde no corpo. */
const EMENDA = 0.8;

function perna(m: Molde, x: number, z: number, l: string, perfil: Perfil, manta: boolean): void {
  const ossos = [`coxa${l}`, `canela${l}`, `pe${l}`], casco = perfil[perfil.length - 1][1];
  const aneis = perfil.map(([y, w, cima, dz, j]): Anel => ({ c: [x, y, z + dz], w, cima, j: j % 1 ? [ossos[Math.floor(j)], ossos[Math.floor(j) + 1], j % 1] : ossos[j] }));
  // A calça: o pelo comprido da perna da frente, até o joelho; na de trás, curto.
  peludo(m, aneis, [{ de: manta ? 0.4 : 0.9, ate: manta ? 2.5 : 3.2, passo: manta ? 0.09 : 0.12, fio: () => ({ longo: manta ? 0.15 : 0.13, larg: 0.085, sai: manta ? 0.022 : 0.006, corre: 1, tom: manta ? 'manta' : 'corpo', ponta: manta ? 'mancha' : 'corpo' }) }]);
  const joelho = aneis.findIndex((a) => typeof a.j !== 'string');
  // A perna se fecha dentro do corpo: a tampa do alto, chata, pegaria a luz como um risco.
  const { c: [, y, zAlto], w, cima } = aneis[0], dentro: Anel = { c: [x * 0.7, y + 0.09, zAlto], w: w * 0.3, cima: cima * 0.4, j: ossos[0] };
  const de = m.pos.length / 3;
  casca(m, [dentro, ...aneis], 8, (_, k) => (k <= joelho ? (manta ? 'manta' : 'corpo') : k === joelho + 1 ? 'mancha' : 'ponta'));
  // O alto dela recebe a luz de lado, como o flanco de onde sai: virado um pouco para cima, clareava num retângulo.
  for (let v = de; v < m.pos.length / 3; v++) if (m.pos[3 * v + 1] > EMENDA) m.normal[v] = unit([(m.pos[3 * v] - x) / w, 0, (m.pos[3 * v + 2] - zAlto) / cima]);
  casca(m, [{ c: [x, 0.13, z + 0.01], w: casco * 1.1, cima: casco * 1.22, j: ossos[2] }, { c: [x, 0, z + 0.03], w: casco * 1.22, cima: casco * 1.42, j: ossos[2] }], 7, 'casco');
}

function molde(m: Molde): void {
  casca(m, ANEIS, 14, (alto, k) => (k > MANTA ? (alto > 0.75 && k <= CORCOVA ? 'corpo' : 'manta') : alto > 0.6 ? 'dorso' : alto < -0.55 ? 'ventre' : 'corpo'));
  peludo(m, ANEIS, [
    // A traseira: pelo curto e rente, que cresce aos poucos até a manta.
    { de: 0.5, ate: MANTA, passo: 0.125, fio: (u) => {
      const cresce = smoothstep(2.4, MANTA, u.k), tom = deCima(u) < 0.32 ? 'dorso' : deCima(u) > 0.7 ? 'ventre' : 'corpo';
      return { longo: 0.13 + 0.07 * cresce, larg: 0.095, sai: 0.008 + 0.02 * cresce, corre: -0.9 + 0.1 * cresce, tom, ponta: deCima(u) < 0.32 ? 'dorso' : 'corpo' };
    } },
    // A manta: mais longa e cheia, caindo para trás e para baixo. A borda tem a ponta da cor da garupa, e uma passa na outra.
    { de: MANTA, ate: NUCA, passo: 0.088, fio: (u) => {
      // A corcova é clara em cima e escurece por igual para os lados e para a frente.
      const borda = 1 - smoothstep(MANTA, MANTA + 0.8, u.k), escuro = deCima(u) + 0.4 * smoothstep(CORCOVA - 0.5, CORCOVA + 1.5, u.k), sai = 0.034 - 0.012 * smoothstep(CORCOVA, CORCOVA + 2, u.k);
      return { longo: 0.17 + 0.03 * borda, larg: 0.095, sai, corre: -0.68, tom: escuro < 0.24 ? 'corpo' : 'manta', ponta: escuro < 0.17 || borda > 0.7 || (deCima(u) < 0.2 && u.k < CORCOVA + 1.3) ? 'corpo' : escuro < 0.3 || borda > 0.2 ? 'manta' : 'mancha' };
    } },
    // A saia: o pelo que pende do peito, curto para a perna aparecer.
    { de: MANTA + 0.3, ate: NUCA, passo: 0.075, volta: [Math.PI * 0.68, Math.PI], fio: (u) => ({ longo: 0.07, larg: 0.085, sai: 0.01, corre: -0.3, pende: [0, -0.07 - 0.05 * smoothstep(CORCOVA, NUCA, u.k), 0], tom: 'manta', ponta: 'mancha' }) },
  ]);
  // A cabeça desce quase a prumo do pescoço ao focinho: larga e quadrada, com a testa e as bochechas cheias de pelo e só o focinho nu.
  const cab = (y: number, z: number, w: number, cima: number): Anel => ({ c: [0, y, z], w, cima, j: 'cabeca' });
  const cabeca = [cab(1.12, 0.8, 0.26, 0.25), cab(1.03, 0.94, 0.29, 0.26), cab(0.91, 1.05, 0.27, 0.225), cab(0.79, 1.135, 0.215, 0.175), cab(0.68, 1.2, 0.178, 0.142), cab(0.6, 1.245, 0.168, 0.128), cab(0.575, 1.262, 0.13, 0.098)], rosto = couroDosAneis(cabeca);
  casca(m, cabeca, 12, (_, k) => (k >= 5 ? 'focinho' : k === 4 ? 'pele' : k > 1 ? 'mancha' : 'manta'));
  const OLHO = { k: 2.15, a: 1.42 };
  peludo(m, cabeca, [
    // O gorro: cheio entre os chifres, cai para a frente por cima da testa.
    { de: 0.3, ate: 2.3, passo: 0.062, volta: [0, Math.PI * 0.4], fio: (u) => ({ longo: 0.15, larg: 0.08, sai: 0.075 - 0.02 * u.k, corre: 0.92, tom: 'manta', ponta: 'mancha' }) },
    // As bochechas: pelo que cai em volta do olho e quase o cobre.
    { de: 0.2, ate: 3.1, passo: 0.07, volta: [Math.PI * 0.38, Math.PI], fio: (u) => (Math.hypot((u.k - OLHO.k) * 0.6, Math.abs(u.a) - OLHO.a) < 0.17 ? null : { longo: 0.14, larg: 0.08, sai: 0.045 - 0.008 * u.k, corre: 0.75, pende: [0, -0.02, 0], tom: 'manta', ponta: 'mancha' }) },
    { de: 2.3, ate: 3.6, passo: 0.065, volta: [0, Math.PI * 0.45], fio: () => ({ longo: 0.09, larg: 0.065, sai: 0.012, corre: 0.9, tom: 'mancha', ponta: 'mancha' }) },
  ]);
  // A barba: larga e cheia, do queixo para baixo, colada ao pelo do peito.
  const barba = ([[0.74, 0.96, 0.15], [0.6, 0.99, 0.135], [0.47, 1.0, 0.095], [0.38, 1.01, 0.04]] as const).map(([y, z, w]): Anel => ({ c: [0, y, z], w, cima: w * 1.15, j: 'cabeca' }));
  casca(m, barba, 8, 'manta');
  peludo(m, barba, [{ de: 0.2, ate: 2.9, passo: 0.075, fio: () => ({ longo: 0.13, larg: 0.075, sai: 0.024, corre: 1, pende: [0, -0.02, 0], tom: 'manta', ponta: 'mancha' }) }]);
  dosDoisLados((s, l) => {
    const daCabeca = (c: V3, r: number): Anel => ({ c, w: r, cima: r, j: 'cabeca' });
    // O chifre sai do lado da testa, curto e grosso, e vira para cima. A orelha fica embaixo dele, no meio do pelo.
    casca(m, [daCabeca([s * 0.22, 1.1, 0.93], 0.07), daCabeca([s * 0.36, 1.1, 0.95], 0.062), daCabeca([s * 0.445, 1.17, 0.97], 0.046), daCabeca([s * 0.46, 1.27, 0.98], 0.022)], 7, (_, k) => (k > 0 ? 'casco' : 'pele'), [s * 0.44, 1.33, 0.98], [0, 0, 1]);
    casca(m, [daCabeca([s * 0.25, 1.0, 0.87], 0.03), daCabeca([s * 0.34, 0.97, 0.84], 0.05), daCabeca([s * 0.4, 0.93, 0.83], 0.028)], 6, 'manta', [s * 0.425, 0.915, 0.825], [0, 1, 0]);
    bola(m, rosto.pele({ k: OLHO.k, a: s * OLHO.a }, -0.004), [0.024, 0.03, 0.028], 6, 4, 'olhos', 'olho');
    bola(m, soma(rosto.pele({ k: OLHO.k, a: s * OLHO.a }, 0.014), [0, 0.012, 0.012]), [0.009, 0.009, 0.009], 4, 3, 'olhos', 'brilho');
    perna(m, s * 0.24, 0.46, `F${l}`, DIANTEIRA, true);
    perna(m, s * 0.22, -0.8, `T${l}`, TRASEIRA, false);
  });
  const cauda = (c: V3, r: number, j: Preso): Anel => ({ c, w: r, cima: r, j });
  // Ele também nasce dentro da garupa.
  casca(m, [cauda([0, 1.06, -0.99], 0.04, 'rabo1'), cauda([0, 0.88, -1.16], 0.032, ['rabo1', 'rabo2', 0.5]), cauda([0, 0.72, -1.18], 0.028, 'rabo2')], 5, 'corpo');
  const pincel = [cauda([0, 0.76, -1.18], 0.03, 'rabo2'), cauda([0, 0.66, -1.185], 0.045, 'rabo2'), cauda([0, 0.54, -1.19], 0.015, 'rabo2')];
  casca(m, pincel, 5, 'mancha');
  peludo(m, pincel, [{ de: 0.1, ate: 1.7, passo: 0.05, fio: () => ({ longo: 0.11, larg: 0.05, sai: 0.012, corre: 1, tom: 'mancha', ponta: 'ponta' }) }]);
}

/** Quanto a sola fica abaixo da junta do pé (m). */
const SOLA = 0.1;
type Pata = 'FE' | 'FD' | 'TE' | 'TD';
/** Os quatro pés em descanso. */
const PES: Readonly<Record<Pata, V3>> = { FE: [0.24, SOLA, 0.46], FD: [-0.24, SOLA, 0.46], TE: [0.22, SOLA, -0.8], TD: [-0.22, SOLA, -0.8] };
const PATAS = Object.keys(PES) as readonly Pata[];
/** Em que ponto do ciclo cada pé pousa: o passo de quatro tempos e o galope pesado, em que as da frente e as de trás batem quase juntas. */
const FASES: Readonly<Record<'andar' | 'correr', Readonly<Record<Pata, number>>>> = { andar: { TE: 0, FE: 0.25, TD: 0.5, FD: 0.75 }, correr: { TE: 0, TD: 0.1, FE: 0.48, FD: 0.58 } };

/** Os pés a `de` metros do descanso, e quanto a ponta de cada um baixa (rad). */
const pes = (de: (n: Pata) => V3, ponta: (n: Pata) => number = () => 0): Record<string, Junta> => Object.fromEntries(PATAS.map((n) => [`pe${n}`, { d: soma(PES[n], de(n)), g: [ponta(n), 0, 0] as V3 }]));
const daFrente = (n: Pata): boolean => n[0] === 'F';
const ASSENTADOS = pes(() => [0, 0, 0]);
/** As patas afastadas e firmes no chão. */
const FIRMES = pes((n) => [daFrente(n) ? Math.sign(PES[n][0]) * 0.07 : Math.sign(PES[n][0]) * 0.06, 0, daFrente(n) ? 0.1 : -0.06]);
const rabo = (a: number, b: number): Record<string, Junta> => ({ rabo1: { g: [a, 0, b] }, rabo2: { g: [a * 0.6, 0, b * 1.4] } });

/** No fim do apoio o casco rola para a ponta (rad), e no ar a pata se dobra (rad). Cada radiano levanta a junta do pé isto (m). */
const ROLA = 0.3, DOBRA = 0.45, ERGUE = 0.13;
/** As patas na marcha, do passo (`galopa` 0) ao galope (1): cada uma sai do tempo de uma para o da outra. */
function marchando(f: number, marcha: Marcha, galopa: number): Record<string, Junta> {
  const altoDaFrente = entre(PASSO_BAIXO, 1, galopa), atras = entre(ATRAS, 0, galopa);
  const ciclo = (n: Pata) => {
    const u = f - entre(FASES.andar[n], FASES.correr[n], galopa), v = u - Math.floor(u), m = daFrente(n) ? { ...marcha, alto: marcha.alto * altoDaFrente } : marcha, p = pisada(v, m), ar = clamp01((v - m.apoio) / (1 - m.apoio));
    const rola = ROLA * (p.noChao ? smoothstep(0.65, 1, v / m.apoio) : (1 - ar) ** 2);
    return { ...p, y: p.y + ERGUE * rola, ponta: rola + (p.noChao ? 0 : DOBRA * Math.sin(Math.PI * ar)) };
  };
  return pes((n) => { const { y, z } = ciclo(n); return [PES[n][0] * -0.1, y, daFrente(n) ? z - atras : z]; }, (n) => ciclo(n).ponta);
}

/** A perna da frente esticada, da junta de cima à do pé (m), quanto o passo levanta a pata da frente, em partes da de trás, e quanto ele a põe mais para trás (m). */
const PERNA = 0.655, PASSO_BAIXO = 0.42, ATRAS = 0.05;
/** Do meio do quadril à pata da frente (m), e a que parte disso fica a junta do tronco. */
const ENTRE_EIXOS = 1.18, NO_TRONCO = 0.27;
/**
 * O passo: a perna da frente vai quase reta, e é o corpo que passa por cima dela. A corcova sobe no meio de cada apoio e
 * desce quando as duas estão no chão; a garupa, mais baixa, leva o jarrete dobrado.
 */
function passo(f: number, marcha: Marcha, patas: Pose): Pose {
  const alcance = (marcha.passada * marcha.apoio) / 2 - ATRAS, desce = PERNA - Math.sqrt(PERNA * PERNA - alcance * alcance);
  const frente = -0.004 - desce * (0.1 + 0.9 * (0.5 + 0.5 * onda(2 * (f - 0.81), 0.25)) ** 1.5), garupa = -0.055 + 0.008 * onda(2 * f);
  return {
    ...patas, ...rabo(-0.1, 0.12 * onda(f)),
    tronco: { d: [0.02 * onda(f), garupa + (frente - garupa) * NO_TRONCO, 0], g: [(garupa - frente) / ENTRE_EIXOS, 0, 0.025 * onda(f)] },
    cabeca: { g: [0.03 + 0.06 * onda(2 * f, 0.1), 0.03 * onda(f), 0] },
  };
}

const galope = (f: number, patas: Pose): Pose => ({
  ...patas, ...rabo(0.9 + 0.2 * onda(f), 0.1 * onda(f)),
  tronco: { d: [0, -0.13 + 0.035 * onda(f, 0.42), 0], g: [0.05 * onda(f, 0.12), 0, 0] }, peito: { g: [0.03 * onda(f, 0.3), 0, 0] },
  cabeca: { d: [0, 0.03, 0.03], g: [-0.04 + 0.1 * onda(f, 0.5), 0, 0] },
});

/** Freando, ele senta na garupa, com o corpo baixo e a cabeça erguida. Na curva, a cabeça e o peito viram para dentro antes do resto, e ele se deita um pouco. */
const FREIA: Pose = { tronco: { d: [0, -0.1, -0.05], g: [-0.05, 0, 0] }, cabeca: { d: [0, 0.02, -0.02], g: [0.08, 0, 0] }, rabo1: { g: [0.5, 0, 0] } };
const NA_CURVA: Pose = { tronco: { g: [0, 0, -0.07] }, peito: { g: [0, 0.22, 0] }, cabeca: { g: [0, 0.5, -0.05] }, rabo1: { g: [0, 0, 0.25] } };
const levado = (p: Pose, curva = 0, freia = 0): Pose => somarPose(somarPose(p, FREIA, freia), NA_CURVA, curva);

function marcha(f: number, m: Marcha, galopa: number): Pose {
  const patas = marchando(f, m, galopa);
  return misturarPoses(passo(f, m, patas), galope(f, patas), galopa);
}

/** O pulo, curto e pesado: a frente se levanta, as patas se recolhem, e as da frente se esticam para o chão. */
const SALTA: Pose = { ...pes((n) => (daFrente(n) ? [0, 0.1, 0.1] : [0, 0, -0.14]), (n) => (daFrente(n) ? 0.5 : 0.25)), ...rabo(0.7, 0), tronco: { d: [0, -0.05, 0.03], g: [-0.12, 0, 0] }, peito: { g: [-0.04, 0, 0] }, cabeca: { g: [-0.08, 0, 0] } };
const NO_AR: Pose = { ...pes((n) => (daFrente(n) ? [0, 0.2, 0.08] : [0, 0.14, -0.2]), (n) => (daFrente(n) ? 0.9 : 0.8)), ...rabo(1, 0), tronco: { g: [-0.02, 0, 0] }, cabeca: { g: [0.04, 0, 0] } };
const DESCE: Pose = { ...pes((n) => (daFrente(n) ? [0, 0.02, 0.16] : [0, 0.16, -0.06]), (n) => (daFrente(n) ? -0.1 : 0.5)), ...rabo(0.8, 0), tronco: { d: [0, -0.03, 0], g: [0.1, 0, 0] }, cabeca: { g: [-0.12, 0, 0] } };
const POUSO: Pose = { ...FIRMES, ...rabo(0.3, 0), tronco: { d: [0, -0.17, 0], g: [0.05, 0, 0] }, peito: { g: [0.05, 0, 0] }, cabeca: { d: [0, -0.03, 0.03], g: [0.16, 0, 0] } };
/** Parado, a perna da frente fica reta, a prumo, e a de trás com o jarrete do molde. Ele respira para os lados. */
const parado = (f: number): Pose => ({
  ...ASSENTADOS, ...rabo(-0.05, 0.3 * smoothstep(0.5, 0.6, f) * (1 - smoothstep(0.9, 1, f)) * onda(3 * f)),
  tronco: { e: [1 + 0.006 * onda(f), 1, 1] }, cabeca: { g: [0.02 + 0.03 * onda(f, 0.3), 0.08 * onda(f), 0] },
});
const QUIETO = parado(0);

/** A nado, a corcova e a cabeça vão fora da água, e as patas remam por baixo. */
function nado(f: number): Pose {
  const rema = (n: Pata): number => f + (n === 'FE' || n === 'TD' ? 0 : 0.5);
  return {
    ...pes((n) => [0, 0.14 + 0.1 * onda(rema(n), 0.25), 0.2 * onda(rema(n))], (n) => 0.5 + 0.4 * onda(rema(n), 0.25)), ...rabo(0.5, 0.25 * onda(f)),
    tronco: { d: [0, 0.015 * onda(2 * f), 0], g: [-0.05, 0, 0.02 * onda(f)] }, peito: { g: [-0.06, 0, 0] }, cabeca: { d: [0, 0.05, 0.03], g: [-0.5 + 0.04 * onda(2 * f), 0, 0] },
  };
}

/** A altura da boca no molde, em descanso, e a mais baixa e a mais alta a que ela chega (m). */
const BOCA = 0.58, CHAO = 0.02, ALTO = 1.4;
/** Pastando, as patas se firmam, o peito baixa e a cabeça vai ao chão; no alto, ele ergue a cabeça e a frente. */
const PASTA: Pose = { ...FIRMES, ...rabo(-0.05, 0), tronco: { d: [0, -0.05, 0.1], g: [0.05, 0, 0] }, peito: { g: [0.08, 0, 0] }, cabeca: { d: [0, -0.16, 0.14], g: [0.48, 0, 0] } };
const ESTICA: Pose = { ...ASSENTADOS, ...rabo(0.1, 0), tronco: { d: [0, -0.03, -0.08], g: [-0.03, 0, 0] }, peito: { g: [-0.03, 0, 0] }, cabeca: { d: [0, 0.07, 0.02], g: [-1.08, 0, 0] } };
function bocada(f: number, alvo: number): Pose {
  const vai = smoothstep(0, 0.42, f) * (1 - smoothstep(0.58, 1, f)), baixa = alvo < BOCA;
  return misturarPoses(QUIETO, baixa ? PASTA : ESTICA, vai * (baixa ? (BOCA - Math.max(CHAO, alvo)) / (BOCA - CHAO) : (Math.min(ALTO, alvo) - BOCA) / (ALTO - BOCA)));
}

/** Dormindo ele se deita sobre o peito, com as patas dobradas embaixo dele, a barba no chão e os olhos fechados num risco. O dorso sobe e desce devagar. */
const DEITA = 0.52;
const dorme = (f: number): Pose => ({
  ...pes((n) => (daFrente(n) ? [0, 0.07, -0.54] : [Math.sign(PES[n][0]) * 0.07, 0.03, 0.58]), (n) => (daFrente(n) ? 1.35 : 0.1)), ...rabo(0.02, 0.3),
  tronco: { d: [0, -DEITA, 0], e: [1 + 0.014 * onda(f), 1 + 0.01 * onda(f), 1] }, cabeca: { d: [0, 0.01 * onda(f), 0.02], g: [-0.36, 0, 0] }, olhos: { e: [1, 0.2, 1] },
});

function pose(nome: NomePose, f: number, { marcha: m, alvo = 0, galopa, curva, freia }: Momento): Pose {
  switch (nome) {
    case 'andar': return levado(marcha(f, m!, galopa ?? 0), curva, freia);
    case 'correr': return levado(marcha(f, m!, galopa ?? 1), curva, freia);
    case 'pular': return porChaves([[0, SALTA], [0.35, NO_AR], [0.6, NO_AR], [1, DESCE]], f);
    case 'pousar': return porChaves([[0, DESCE], [0.35, POUSO], [1, QUIETO]], f);
    case 'nadar': return nado(f);
    case 'comer': return bocada(f, alvo);
    case 'dormir': return dorme(f);
    case 'parado': return levado(parado(f), curva, freia);
  }
}

/** O golpe e a força mexem no tronco, no peito e na cabeça; as patas seguem como a pose as tem. */
const porCima = (p: Pose, q: Pose, quanto: number): Pose => ({ ...p, ...misturarPoses(Object.fromEntries(Object.keys(q).map((n) => [n, p[n] ?? {}])), q, quanto) });
/** A cabeçada: recolhe o corpo e baixa a testa; avança de uma vez, com os chifres na frente; e joga a cabeça para o alto. */
const RECOLHE: Pose = { tronco: { d: [0, -0.07, -0.13], g: [0.05, 0, 0] }, peito: { g: [0.07, 0, 0] }, cabeca: { d: [0, -0.1, -0.05], g: [0.62, 0, 0] } };
const BATE: Pose = { tronco: { d: [0, -0.07, 0.16], g: [0.03, 0, 0] }, peito: { g: [0.02, 0, 0] }, cabeca: { d: [0, -0.16, 0.14], g: [0.32, 0, 0] } };
/** A testa `h` (m) mais baixa: o corpo se inclina para a frente e a cabeça desce. */
const abaixar = (q: Pose, h: number): Pose => {
  const { tronco: { d: [x, y, z] = [0, 0, 0], g: [a] = [0] } = {}, peito: { g: [b] = [0] } = {}, cabeca: { d: [u, v, w] = [0, 0, 0], g: [c] = [0] } = {} } = q;
  return { ...q, tronco: { d: [x, y - 0.1 * h, z], g: [a + 0.3 * h, 0, 0] }, peito: { g: [b + 0.3 * h, 0, 0] }, cabeca: { d: [u, v - 0.35 * h, w + 0.1 * h], g: [c - 0.3 * h, 0, 0] } };
};
const JOGA: Pose = { tronco: { d: [0, 0, 0.12], g: [-0.06, 0, 0] }, peito: { g: [-0.1, 0, 0] }, cabeca: { d: [0, 0.08, 0.1], g: [-0.42, 0, 0] } };
function cabecada(p: Pose, quanto: number, indo: boolean, baixo: number): Pose {
  const bate = abaixar(BATE, baixo);
  // A testa já está na frente um pouco antes do golpe: o que se vê vem um quadro atrás da regra.
  if (indo) return quanto < 0.6 ? porCima(p, RECOLHE, smoothstep(0, 0.55, quanto)) : porCima(porCima(p, RECOLHE, 1), bate, smoothstep(0.6, 0.86, quanto));
  const volta = 1 - quanto;
  return volta < 0.4 ? porCima(porCima(p, bate, 1), JOGA, smoothstep(0.1, 0.4, volta)) : porCima(p, JOGA, 1 - smoothstep(0.4, 1, volta));
}
/** De patas firmes ele as abre, baixa o corpo e põe a testa na frente; empurrando, baixa a testa e joga o peso nela. */
const ABERTAS = pes((n) => [Math.sign(PES[n][0]) * 0.1, 0, daFrente(n) ? 0.2 : -0.17]);
const FINCA: Pose = { ...ABERTAS, ...rabo(-0.05, 0), tronco: { d: [0, -0.07, 0], g: [0.03, 0, 0] }, peito: { g: [0.06, 0, 0] }, cabeca: { d: [0, -0.06, 0.02], g: [0.34, 0, 0] } };
const EMPURRA: Pose = { tronco: { d: [0, -0.06, 0.05], g: [0.05, 0, 0] }, peito: { g: [0.06, 0, 0] }, cabeca: { d: [0, -0.1, 0.04], g: [0.5, 0, 0] } };
const postura = (p: Pose, qual: Postura, quanto: number, baixo: number): Pose => (qual === 'firma' ? misturarPoses(p, FINCA, quanto) : porCima(p, abaixar(EMPURRA, baixo), quanto));

const daPerna = (l: Pata, topo: number, joelhoY: number, quadril = 0, recua = 0): Forma['juntas'] => {
  const [x, , z] = PES[l];
  return { [`coxa${l}`]: { pai: daFrente(l) ? 'peito' : 'tronco', em: [x, topo, z + quadril] }, [`canela${l}`]: { pai: `coxa${l}`, em: [x, joelhoY, z - recua] }, [`pe${l}`]: { pai: `canela${l}`, em: PES[l] } };
};

export const BISAO: Forma = {
  juntas: {
    raiz: { pai: null, em: [0, 0, 0] }, tronco: { pai: 'raiz', em: [0, 0.95, -0.4] }, peito: { pai: 'tronco', em: [0, 1.0, 0.1] }, cabeca: { pai: 'peito', em: [0, 1.12, 0.74] }, olhos: { pai: 'cabeca', em: [0, 0.9, 1.06] },
    rabo1: { pai: 'tronco', em: [0, 1.06, -1.05] }, rabo2: { pai: 'rabo1', em: [0, 0.86, -1.16] },
    ...daPerna('FE', 0.76, 0.42), ...daPerna('FD', 0.76, 0.42), ...daPerna('TE', 0.84, 0.43, 0.08, JARRETE), ...daPerna('TD', 0.84, 0.43, 0.08, JARRETE),
  },
  pernas: PATAS.map((l) => ({ coxa: `coxa${l}`, canela: `canela${l}`, pe: `pe${l}`, joelho: daFrente(l) ? 1 : -1 })),
  pisa: PATAS.map((l) => ({ fase: { andar: FASES.andar[l], correr: FASES.correr[l] }, pe: `pe${l}` })),
  quatro: { sola: SOLA, barriga: ['peito', 0.49], noMato: [0.4, -0.25, -0.9] },
  molde, pose, postura,
  testa: 1.2,
  golpe: (p, qual, quanto, indo, baixo) => (qual === 'cabecada' ? cabecada(p, quanto, indo, baixo) : p),
  // Sempre há uma pata no chão, e cada uma marca na sua vez.
  noChao: () => true,
};
