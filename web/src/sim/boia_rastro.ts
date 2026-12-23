/**
 * A FOLHA QUE BOIA REAGE — regra pura da opção VITÓRIA-RÉGIA REAGE
 * (`OTIM.boiaReage`, desligada): nenúfar, agrião e folhas caídas se afastam
 * do animal que passa e sobem e descem com as ondas dele (e do peixe e do
 * sapo). As ondas são os epicentros do rastro na água; o contato é o corpo
 * agora, e não a passada que abre o junco (`sim/passagem`): a folha anda
 * inteira, e ali o rumo vira de um quadro ao outro com ele por cima.
 */
import { fracaoDoPasso, pesoNoCorte } from './agua_rastro';
import { clamp01, smoothstep } from './rng';
import { RASTRO_ONDA_MAX, VIDA_EPICENTRO, type EpicentroAgua } from './agua_fluidez';

/** Ondas que as folhas leem: as mais novas. */
export const MAX_ONDAS_BOIA = 12;
/** Quanto o corpo empurra a folha inteira (u), e a que distância do meio dele empurra mais (u). */
export const BOIA_AFASTA = 0.2;
export const BOIA_CONTATO = 0.45;
/** Quanto (s) o empurrão leva para aparecer e sumir quando ele cai na água ou pula, e a onda para nascer. */
const BOIA_SURGE = 0.25;
/** Quanto a onda que passa leva a folha para fora (u) e quanto ergue cada ponta (u). */
export const BOIA_LEVA = 0.12;
export const BOIA_ERGUE = 0.045;
/** Meia largura da onda (u): larga como uma folha, para inclinar e não tremer. */
export const BOIA_ONDA = 0.28;
/** A partir daqui (em larguras) a onda não conta. */
const ALCANCE = 2.5;

export interface OndasBoia {
  /** x, z, raio e força de cada onda (força 0: vaga). */
  readonly dados: Float32Array;
  /** Círculo (x, z, raio) que cobre todas; raio 0: nenhuma; raio < 0: a folha não reage (opção desligada). */
  readonly caixa: Float32Array;
  /** O corpo: x, z e quanto empurra (0..1). */
  readonly corpo: Float32Array;
}

export function criarOndasBoia(): OndasBoia {
  return { dados: new Float32Array(MAX_ONDAS_BOIA * 4), caixa: new Float32Array([0, 0, -1]), corpo: new Float32Array(3) };
}

/** O corpo em x, z, `dt` s depois; `toca`: está ali, e não no ar. */
export function corpoNaBoia(saida: OndasBoia, x: number, z: number, toca: boolean, dt: number): void {
  const passo = Math.max(0, dt) / BOIA_SURGE;
  saida.corpo.set([x, z, clamp01(saida.corpo[2] + (toca ? passo : -passo))]);
}

/**
 * Enche `saida` com as ondas vivas no instante `tempo` (epicentros do mais
 * velho ao mais novo); `null`: a opção está desligada.
 */
export function ondasDaBoia(epicentros: readonly EpicentroAgua[] | null, tempo: number, saida: OndasBoia): OndasBoia {
  const { dados, caixa } = saida;
  dados.fill(0);
  if (!epicentros) {
    caixa.set([0, 0, -1]);
    return saida;
  }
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

/** `boiaOnda(q)`: no ponto `q` do mundo (x, z), para onde a onda leva (xy, ≤ 1) e quanto ergue (z, ≤ 1). */
export const GLSL_BOIA = `uniform vec4 uBoiaOndas[${MAX_ONDAS_BOIA}];
uniform vec3 uBoiaCaixa;
uniform vec3 uBoiaCorpo;
// Para onde o corpo empurra a folha em q (≤ 1): nada bem no meio dele, sem virar de repente.
vec2 boiaCorpo(vec2 q) {
  vec2 r = (q - uBoiaCorpo.xy) / ${BOIA_CONTATO.toFixed(3)};
  return r * exp(0.5 - 0.5 * dot(r, r)) * uBoiaCorpo.z;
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
