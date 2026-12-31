/**
 * A COBRA: um fio de gomos que segue uma curva. Deslizando, cada gomo passa por onde a cabeça passou: a curva é fixa no
 * chão e o corpo corre por ela, então nada escorrega de lado.
 */
import { clamp01, smoothstep } from '../sim/rng';
import type { V3 } from '../sim/v3';
import { TAU } from '../sim/vec';
import { bola, casca, dosDoisLados, mecha, type Anel, type Molde } from './molde';
import { misturarPoses, onda, porChaves, type Junta, type Marcha, type NomePose, type Pose } from './pose';
import type { Forma, Osso } from './forma';

const GOMOS = 16, COMPRIMENTO = 2.5, GOMO = COMPRIMENTO / GOMOS;
/** O meio do corpo fica sobre o ponto do jogo: a cabeça vai à frente dele. */
const FRENTE = 0.85;
/** A cabeça maior que a de verdade: de cima, é ela que diz para onde a cobra olha. No molde, uma ponta de seta: larga na mandíbula, atrás, e estreita no focinho. */
const CABECA: V3 = [1.02, 1.04, 1.08];
const NOMES = Array.from({ length: GOMOS }, (_, i) => `c${i}`);

/** O raio do corpo a `s` metros da nuca. */
const raio = (s: number): number => 0.037 + 0.039 * smoothstep(0.05, 0.8, s) - 0.07 * smoothstep(1.25, COMPRIMENTO, s);

function molde(m: Molde): void {
  const passos = GOMOS * 2, aneis: Anel[] = [];
  for (let k = 0; k <= passos; k++) {
    const s = (k / passos) * COMPRIMENTO, r = raio(s), i = s / GOMO - 0.5, a = Math.max(0, Math.min(GOMOS - 1, Math.floor(i))), b = Math.min(GOMOS - 1, a + 1);
    aneis.push({ c: [0, 0, -s], w: r * 1.08, cima: r, baixo: r * 0.8, j: [NOMES[a], NOMES[b], clamp01(i - a)] });
  }
  // As selas escuras do dorso: dois anéis sim, dois não.
  casca(m, aneis, 7, (alto, k) => (alto < -0.5 ? 'ventre' : k > passos - 4 ? 'ponta' : alto > 0.35 && k % 4 < 2 ? 'mancha' : alto > 0.35 ? 'dorso' : 'corpo'));
  const cab = (z: number, y: number, w: number, cima: number, baixo: number): Anel => ({ c: [0, y, z], w, cima, baixo, j: 'cabeca' });
  casca(m, [cab(-0.075, 0, 0.036, 0.036, 0.026), cab(-0.052, 0.002, 0.108, 0.042, 0.022), cab(-0.015, 0.005, 0.138, 0.052, 0.02), cab(0.1, 0.005, 0.084, 0.056, 0.018), cab(0.2, 0, 0.048, 0.04, 0.014), cab(0.27, -0.004, 0.028, 0.026, 0.012)], 8,
    (alto, k) => (k === 5 ? 'focinho' : alto < 0 ? 'boca' : alto > 0.6 && k > 0 && k < 4 ? 'mancha' : 'dorso'));
  const que = (z: number, w: number, baixo: number): Anel => ({ c: [0, -0.016, z], w, cima: 0.01, baixo, j: 'queixo' });
  casca(m, [que(-0.05, 0.085, 0.022), que(-0.015, 0.118, 0.03), que(0.1, 0.072, 0.027), que(0.25, 0.026, 0.015)], 6, (alto) => (alto > 0 ? 'boca' : 'ventre'));
  dosDoisLados((s) => {
    bola(m, [s * 0.058, 0.042, 0.112], [0.019, 0.022, 0.028], 6, 4, 'cabeca', 'olho');
    bola(m, [s * 0.068, 0.054, 0.122], [0.008, 0.009, 0.01], 4, 3, 'cabeca', 'brilho');
    mecha(m, [s * 0.03, -0.005, 0.215], [s * 0.029, -0.072, 0.195], 0.018, [0, 0, 1], 'cabeca', 'casco');
    mecha(m, [0, -0.012, 0.36], [s * 0.03, -0.01, 0.43], 0.014, [0, 1, 0], 'lingua', 'boca');
  });
  mecha(m, [0, -0.014, 0.2], [0, -0.012, 0.4], 0.022, [0, 1, 0], 'lingua', 'boca');
}

/** Onde o fio passa, a partir da nuca; `u` não precisa ser o comprimento. */
type Curva = (u: number) => V3;
interface Cabeca { readonly baixa?: number; readonly vira?: number; readonly abre?: number; readonly lingua?: number }

/** A pose em que os gomos se deitam na curva, um a cada `GOMO` metros dela. */
function naCurva(curva: Curva, ate: number, { baixa = 0, vira = 0, abre = 0, lingua = 0 }: Cabeca = {}): Pose {
  const PASSOS = 160, pontos: V3[] = [], longe: number[] = [0];
  for (let i = 0; i <= PASSOS; i++) {
    pontos.push(curva((i / PASSOS) * ate));
    if (i > 0) longe.push(longe[i - 1] + Math.hypot(pontos[i][0] - pontos[i - 1][0], pontos[i][1] - pontos[i - 1][1], pontos[i][2] - pontos[i - 1][2]));
  }
  let i = 1;
  const em = (s: number): V3 => {
    while (i < PASSOS && longe[i] < s) i++;
    while (i > 1 && longe[i - 1] > s) i--;
    // Além do fim da curva, segue reto.
    const t = (s - longe[i - 1]) / Math.max(1e-6, longe[i] - longe[i - 1]), a = pontos[i - 1], b = pontos[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  const juntas: Record<string, Junta> = {};
  const deita = (nome: string, s: number, descanso: V3, folga: number): readonly [number, number] => {
    const p = em(s), a = em(Math.max(0, s - folga)), b = em(s + folga), d: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const g: V3 = [-Math.atan2(d[1], Math.hypot(d[0], d[2])), Math.atan2(d[0], d[2]), 0];
    juntas[nome] = { d: [p[0] - descanso[0], p[1] - descanso[1], p[2] - descanso[2]], g };
    return [g[0], g[1]];
  };
  NOMES.forEach((n, k) => deita(n, (k + 0.5) * GOMO, [0, 0, -(k + 0.5) * GOMO], GOMO / 2));
  const [cai, rumo] = deita('cabeca', 0, [0, 0, 0], 0.04);
  // A cabeça olha para a frente: só um pouco do rumo do pescoço passa para ela.
  juntas.cabeca = { d: juntas.cabeca.d, g: [cai * 0.15 + baixa, rumo * 0.35 + vira, 0], e: CABECA };
  juntas.queixo = { g: [abre, 0, 0] };
  juntas.lingua = { d: [0, 0, -0.17 * (1 - lingua)], e: [1, 1, Math.max(0.3, lingua)] };
  return { juntas };
}

/** A altura do meio do corpo: um dedo acima do chão, para a grama rasteira não o cobrir. */
const chao = (s: number): number => raio(Math.min(s, COMPRIMENTO)) * 0.8 + 0.025;

/** O deslizar: a onda parada no chão, percorrida pela fase. `ergue` é a altura da cabeça. */
const desliza = (f: number, onde: number, larga: number, ergue: number, cabeca: Cabeca): Pose => naCurva((u) => {
  const solta = 0.3 + 0.7 * smoothstep(0, 0.45, u);
  return [larga * solta * Math.sin((f - u / onde) * TAU), chao(u) + ergue * (1 - smoothstep(0, 0.42, u)), FRENTE - u];
}, COMPRIMENTO * 1.05, cabeca);

/** O S da espera: o corpo em ondas fundas, e o pescoço erguido `alto` e recolhido `recuo`. */
const espreita = (alto: number, recuo: number, cabeca: Cabeca, respira = 0): Pose => naCurva((u) => {
  const pescoco = 1 - smoothstep(0.05, 0.55, u), v = u + 0.12;
  return [0.27 * smoothstep(0.1, 0.6, u) * Math.sin(v * 5.6 + 0.4), chao(u) * (1 + 0.03 * respira) + alto * pescoco, 0.42 - recuo * pescoco - u * 0.58 + 0.12 * Math.sin(v * 11.2) * smoothstep(0.3, 0.8, u)];
}, COMPRIMENTO * 1.6, cabeca);

/** Enrolada: a cauda por fora, e o pescoço sobe por dentro com a cabeça no alto. */
const rolo = (respira: number, lingua: number): Pose => naCurva((u) => {
  const t = u / 2.4, a = 0.35 + t * TAU * 1.95, r = 0.09 + 0.25 * smoothstep(0, 0.62, t);
  return [r * Math.sin(a), chao(u) + (0.2 + 0.008 * respira) * (1 - smoothstep(0.06, 0.5, t)), r * Math.cos(a) + 0.02];
}, 2.65, { lingua });

/** O bote esticado: a frente do corpo dispara reta, e a cauda fica. */
const bote: Pose = naCurva((u) => [0.2 * smoothstep(0.75, 1.3, u) * Math.sin((u - 0.75) * 6), chao(u) + 0.2 * (1 - smoothstep(0.15, 0.85, u)), 1.12 - u], COMPRIMENTO * 1.2, { abre: 0.95, baixa: -0.35 });

const pisca = (f: number): number => (f > 0.6 && f < 0.85 ? Math.abs(onda((f - 0.6) * 6)) : 0);

function pose(nome: NomePose, f: number, marcha: Marcha | null): Pose {
  switch (nome) {
    case 'andar': return desliza(f, marcha!.passada, 0.17, 0.09, { lingua: pisca(f) });
    case 'correr': return desliza(f, marcha!.passada, 0.12, 0.02, {});
    case 'abaixado': return rolo(onda(f), pisca(f));
    case 'golpe': {
      const pronta = espreita(0.3, 0.05, {}), armada = espreita(0.36, 0.3, { abre: 0.35, baixa: -0.1 });
      return porChaves([[0, pronta], [0.34, armada], [0.48, bote], [0.6, misturarPoses(bote, pronta, 0.1)], [1, pronta]], f);
    }
    default: return espreita(0.17 + 0.012 * onda(f), 0, { lingua: pisca(f), vira: 0.12 * onda(f) }, onda(f));
  }
}

export const COBRA: Forma = {
  juntas: {
    raiz: { pai: null, em: [0, 0, 0] },
    ...Object.fromEntries(NOMES.map((n, k): [string, Osso] => [n, { pai: 'raiz', em: [0, 0, -(k + 0.5) * GOMO] }])),
    cabeca: { pai: 'raiz', em: [0, 0, 0] }, queixo: { pai: 'cabeca', em: [0, -0.012, -0.02] }, lingua: { pai: 'cabeca', em: [0, -0.012, 0.2] },
  },
  molde, pose,
};
