/**
 * A FOLHA QUE BOIA REAGE (R33) — regra pura: nenúfar, agrião e folhas caídas
 * estão presos por um talo. A folha tomba e afunda na borda em que o animal toca, gira um
 * pouco, quase não sai do lugar e volta devagar, balançando; e sobe e desce com
 * as ondas dele, do peixe e do sapo (os epicentros do rastro na água).
 *
 * O toque é uma mola presa ao LUGAR: o corpo a comprime enquanto está ali e,
 * ao seguir, larga essa e comprime outra adiante. Por isso cada folha volta no
 * seu tempo, e nenhuma segue o corpo.
 */
import { fracaoDoPasso, pesoNoCorte } from './agua_rastro';
import { smoothstep } from './rng';
import { RASTRO_ONDA_MAX, VIDA_EPICENTRO, type EpicentroAgua } from './agua_fluidez';

/** Ondas que as folhas leem: as mais novas. */
export const MAX_ONDAS_BOIA = 12;
/** Molas do toque: a de agora e as que ainda balançam atrás dela. */
export const TOQUES_BOIA = 10;
/** Distância (u) andada entre uma mola e a seguinte. */
const PASSO_TOQUE = 0.4;
/** A que distância (u) do toque a folha mais tomba. */
export const BOIA_CONTATO = 0.42;
/** Quanto tomba (u por u de folha), afunda inteira (u), escorrega (u) e gira (rad), no máximo. */
export const BOIA_TOMBA = 0.2;
export const BOIA_AFUNDA = 0.035;
export const BOIA_DESLIZA = 0.05;
export const BOIA_GIRA = 0.16;
/** A mola: ritmo (rad/s) e amortecimento. Volta em ~1 s, com dois ou três balanços cada vez menores. */
const MOLA = { ritmo: 3.4, amortece: 0.24 } as const;
/** As três últimas molas somem com o caminho andado (e-vezes a cada tantas unidades): nenhuma sai da lista ainda dobrada. */
const SOME_ANDANDO = 0.24;
/** Quanto (s) a onda leva para nascer. */
const BOIA_SURGE = 0.25;
/** Quanto a onda que passa leva a folha para fora (u) e quanto ergue cada ponta (u). */
export const BOIA_LEVA = 0.03;
export const BOIA_ERGUE = 0.045;
/** Meia largura da onda (u): larga como uma folha, para inclinar e não tremer. */
export const BOIA_ONDA = 0.28;
/** A partir daqui (em larguras) a onda não conta. */
const ALCANCE = 2.5;

export interface OndasBoia {
  /** x, z, raio e força de cada onda (força 0: vaga). */
  readonly dados: Float32Array;
  /** Círculo (x, z, raio) que cobre todas; raio 0: nenhuma. */
  readonly caixa: Float32Array;
  /** As molas, da de agora à mais velha: x, z, quanto está dobrada (1 = o peso todo; < 0 no balanço de volta) e a velocidade disso. Na vaga a mais do fim, onde o corpo está e o raio (u) em volta dele fora do qual nenhuma mola conta. */
  readonly toques: Float32Array;
}

export function criarOndasBoia(): OndasBoia {
  return { dados: new Float32Array(MAX_ONDAS_BOIA * 4), caixa: new Float32Array(3), toques: new Float32Array((TOQUES_BOIA + 1) * 4) };
}

/** A partir daqui (em `BOIA_CONTATO`) o toque não conta, e abaixo disto a mola está parada. */
const LONGE_DO_TOQUE = 4;
const PARADA = 1e-3;

/** O corpo em x, z, `dt` s depois; `toca`: está ali, e não no ar. */
export function corpoNaBoia(saida: OndasBoia, x: number, z: number, toca: boolean, dt: number): void {
  const t = saida.toques, fim = TOQUES_BOIA * 4, andou = Math.hypot(x - t[fim], z - t[fim + 1]);
  let raio = 0;
  if (toca && Math.hypot(x - t[0], z - t[1]) >= PASSO_TOQUE) {
    t.copyWithin(4, 0, (TOQUES_BOIA - 1) * 4);
    t.set([x, z, 0, 0]);
  }
  // Passos curtos: a mola não ganha força num quadro lento.
  const total = Math.min(0.25, Math.max(0, dt)), n = Math.ceil(total * 60), h = total / Math.max(1, n);
  for (let k = 0; k < TOQUES_BOIA; k++) {
    const o = k * 4, alvo = k === 0 && toca ? 1 : 0;
    const some = k >= TOQUES_BOIA - 3 ? Math.exp(-andou / SOME_ANDANDO) : 1;
    for (let i = 0; i < n; i++) {
      t[o + 3] += (MOLA.ritmo * MOLA.ritmo * (alvo - t[o + 2]) - 2 * MOLA.amortece * MOLA.ritmo * t[o + 3]) * h;
      t[o + 2] += t[o + 3] * h;
    }
    t[o + 2] *= some;
    t[o + 3] *= some;
    if (Math.abs(t[o + 2]) > PARADA) raio = Math.max(raio, Math.hypot(t[o] - x, t[o + 1] - z) + LONGE_DO_TOQUE * BOIA_CONTATO);
  }
  t.set([x, z, raio], fim);
}

/**
 * Enche `saida` com as ondas vivas no instante `tempo` (epicentros do mais
 * velho ao mais novo).
 */
export function ondasDaBoia(epicentros: readonly EpicentroAgua[], tempo: number, saida: OndasBoia): OndasBoia {
  const { dados, caixa } = saida;
  dados.fill(0);
  const fracao = fracaoDoPasso(epicentros[epicentros.length - 1], tempo);
  let n = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = epicentros.length - 1; i >= 0 && n < MAX_ONDAS_BOIA; i--) {
    const e = epicentros[i], idade = tempo - e.t0;
    if (!(idade >= 0) || idade >= VIDA_EPICENTRO) continue;
    // A mesma onda da água: abre a RASTRO_ONDA_MAX e perde força com a idade e o raio.
    const vida = 1 - idade / VIDA_EPICENTRO, raio = 0.2 + RASTRO_ONDA_MAX * idade;
    const peso = smoothstep(0, BOIA_SURGE, idade) * pesoNoCorte(n, fracao, MAX_ONDAS_BOIA);
    dados.set([e.x, e.z, raio, (Math.max(0, e.forca) * vida * vida * peso) / (1 + 0.6 * raio)], n * 4);
    n++;
    const r = raio + ALCANCE * BOIA_ONDA;
    x0 = Math.min(x0, e.x - r); x1 = Math.max(x1, e.x + r);
    z0 = Math.min(z0, e.z - r); z1 = Math.max(z1, e.z + r);
  }
  caixa.set(n > 0 ? [(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2] : [0, 0, 0]);
  return saida;
}

/**
 * `boiaOnda(q)`: no ponto `q` do mundo (x, z), para onde a onda leva (xy, ≤ 1) e quanto ergue (z, ≤ 1).
 * `boiaToque(q)`: para longe do corpo (xy, ≤ 1) e quanto ele pesa ali (z).
 */
export const GLSL_BOIA = `uniform vec4 uBoiaOndas[${MAX_ONDAS_BOIA}];
uniform vec3 uBoiaCaixa;
uniform vec4 uBoiaToques[${TOQUES_BOIA + 1}];
vec3 boiaToque(vec2 q) {
  vec3 soma = vec3(0.0);
  // Quase toda folha está longe dela e não faz a conta das molas.
  if (distance(q, uBoiaToques[${TOQUES_BOIA}].xy) >= uBoiaToques[${TOQUES_BOIA}].z) return soma;
  for (int k = 0; k < ${TOQUES_BOIA}; k++) {
    // Nada para o lado bem no meio do toque: o rumo não vira de repente com ele por cima.
    vec2 r = (q - uBoiaToques[k].xy) / ${BOIA_CONTATO.toFixed(3)};
    float g = exp(-0.5 * dot(r, r)) * uBoiaToques[k].z;
    soma += vec3(r * g * 1.6487, g);
  }
  soma.xy /= max(1.0, length(soma.xy));
  soma.z = clamp(soma.z, -1.0, 1.0);
  return soma;
}
vec3 boiaOnda(vec2 q) {
  vec3 soma = vec3(0.0);
  if (uBoiaCaixa.z <= 0.0 || distance(q, uBoiaCaixa.xy) > uBoiaCaixa.z) return soma;
  for (int k = 0; k < ${MAX_ONDAS_BOIA}; k++) {
    vec4 o = uBoiaOndas[k];
    if (o.w <= 0.0) continue;
    vec2 rel = q - o.xy;
    float d = length(rel);
    float faixa = (d - o.z) / ${BOIA_ONDA.toFixed(3)};
    if (abs(faixa) > ${ALCANCE.toFixed(1)}) continue;
    float g = exp(-faixa * faixa) * o.w;
    soma += vec3(rel / max(d, 1e-3) * g, g);
  }
  float l = length(soma.xy);
  if (l > 1.0) soma.xy /= l;
  soma.z = min(soma.z, 1.0);
  return soma;
}
`;
