/**
 * PLANTAS BAIXAS NO SOPRO DO PULO, CONTÍNUAS (B50f, operador 2026-12-18) —
 * LÓGICA PURA.
 *
 * O operador: "as plantas menores estão sendo afetadas pelo vento do pulo de
 * forma instantânea, o mesmo problema que as árvores tinham no passado, dando
 * um movimento de repente e depois se movendo mais naturalmente… ficam bem
 * na altura do vento e são mais leves, como folhas, então seu movimento é
 * mais rápido que as árvores, mas deve ser mais contínuo".
 *
 * **A causa.** A grama, o capim, a beira (junco, ciperácea, moita), a flora
 * (samambaia, sub-bosque, moitas F2, taboa) liam o sopro pela CRISTA do B38
 * (`soproEm`): uma gaussiana que corre a partir da linha do bote. Perto da
 * linha a crista já nasce em cima da planta (no 1º quadro ela está a meio
 * caminho do máximo: o tranco); a idade apaga a onda inteira em 1,7 s, por
 * cima do balanço; e o `uSopro` tem UMA vaga — o pulo novo trocava o sopro e
 * a planta voltava de uma vez (o B50e só resolveu isso nas árvores).
 *
 * **Agora: onda e mola.** A onda corre pelo chão (`frenteDoSopro`) a
 * partir da linha; quando chega a um ponto (`chegadaDoSopro`) a planta dali
 * faz a curva `curvaBaixa(tau)`, com `tau = idade − chegada`:
 *
 * - **dobra** em meia onda (`½ − ½·cos`) até o máximo em `BAIXA_PICO`
 *   (0,22 s): sai parada e chega parada — sem salto de posição nem de
 *   velocidade;
 * - **volta** por uma mola amortecida (`BAIXA_PERIODO`, `BAIXA_AMORTECE`)
 *   que começa no próprio pico (posição e velocidade casam): passa do outro
 *   lado ~40 %, volta ~16 %, ~6 % — 2–3 balanços cada vez menores — e
 *   assenta em ~1,5 s; um apagar suave (`BAIXA_APAGA`) leva o resto a zero;
 * - a força cai com a distância e com a chegada como no B38 (fixas por
 *   ponto, não mudam no tempo).
 *
 * É mais leve e rápida que a árvore (o tronco chega ao pico em ~1,2 s e
 * assenta em ~3 s; as folhas da copa sobem em ~1,2 s).
 *
 * **Sopros seguidos somam** (como o B50e nas árvores): `SoprosBaixos` guarda
 * o sopro de agora e os que perderam a vaga do `uSopro` (`herdarBaixo`), até
 * `SOPROS_BAIXOS`, e os manda ao `uSoproBaixo` (2 `vec4` por sopro, os vivos
 * primeiro; faltando vaga, o mais velho sai apagando em 0,3 s). Cada curva sai parada, então a soma é contínua em posição e
 * velocidade; o teto da ponta é macio (`tetoBaixo`: linear até 75 % do teto,
 * depois encosta nele sem quina).
 *
 * **Custo.** A curva depende da chegada em cada ponto, então ela fica no
 * vértice; a CPU só guarda, envelhece e empacota os sopros (≤ 5 × 8
 * números por quadro). No vértice, por sopro VIVO: a distância à linha e, só
 * dentro da janela da curva, um `cos` (subida) ou `exp`·`sin` (volta) — o
 * mesmo peso dos dois `exp` da crista de antes. Sem sopro, o laço para no 1º
 * teste de uniforme (`break`).
 */
import {
  SOPRO_ARRANQUE, SOPRO_FIM, SOPRO_FREIO, SOPRO_PONTA, SOPRO_PONTA_TETO, SOPRO_VIDA, alturaDoSopro, chegadaDoSopro,
  foraDaLinha, glslAlturaDoSopro, mesmoSopro, restoDoSopro,
} from './sopro';
import { smoothstep } from './rng';

/**
 * Vagas do `uSoproBaixo`: até 4 sopros inteiros (o de agora e os que
 * perderam a vaga) + 1 de reserva para o mais velho sair apagando.
 */
export const SOPROS_BAIXOS = 5;
/** Quanto (s) o sopro mais velho leva para sair quando falta vaga (apaga a força, sem degrau). */
export const BAIXA_SAIDA = 0.3;
/** O máximo da dobra (s depois da chegada da onda). */
export const BAIXA_PICO = 0.22;
/** A mola da volta: período (s) e amortecimento (fração do crítico). */
export const BAIXA_PERIODO = 0.55;
export const BAIXA_AMORTECE = 0.28;
/** O apagar suave do resto da mola (s depois da chegada): começa e termina. */
export const BAIXA_APAGA: readonly [number, number] = [1.4, 1.9];
/** O teto macio: linear até esta fração do teto, depois encosta nele. */
export const BAIXA_TETO_LINEAR = 0.75;
/**
 * A vida (s) de um sopro nas plantas baixas: a chegada mais longe
 * (`SOPRO_VIDA`) + a curva inteira (`BAIXA_APAGA[1]`).
 */
export const SOPRO_VIDA_BAIXA = SOPRO_VIDA + BAIXA_APAGA[1];

const W0 = (2 * Math.PI) / BAIXA_PERIODO;
const MA = BAIXA_AMORTECE * W0;
const MWD = W0 * Math.sqrt(1 - BAIXA_AMORTECE * BAIXA_AMORTECE);
/** O pico da mola (s, a partir do zero dela) e o valor ali (para ir a 1). */
const MTPK = Math.atan2(MWD, MA) / MWD;
const MNORMA = Math.exp(-MA * MTPK) * Math.sin(MWD * MTPK);

/**
 * A curva (máximo 1) da planta baixa `tau` s depois que a onda chegou: sobe
 * em meia onda até `BAIXA_PICO`, volta pela mola (do pico dela, contínua) e
 * apaga suave. 0 antes da chegada e depois de `BAIXA_APAGA[1]`. Espelho do
 * GLSL de `curvaBaixa`.
 */
export function curvaBaixa(tau: number): number {
  if (!(tau > 0) || !(tau < BAIXA_APAGA[1])) return 0;
  if (tau < BAIXA_PICO) return 0.5 - 0.5 * Math.cos((Math.PI * tau) / BAIXA_PICO);
  const u = MTPK + tau - BAIXA_PICO;
  return ((Math.exp(-MA * u) * Math.sin(MWD * u)) / MNORMA) * (1 - smoothstep(BAIXA_APAGA[0], BAIXA_APAGA[1], tau));
}

/**
 * O empurrão (vetor xz, adimensional: força × curva) dos sopros `d` no ponto
 * (x, z): `d` são blocos de 8 números (a forma do `uSopro`: a linha, idade,
 * força, alcance, 0), os vivos primeiro (o 1º com força ≤ 0 encerra). Para
 * fora da linha de cada sopro; as parcelas somam. Espelho do GLSL de `soproBaixo`.
 */
export function soproBaixoEm(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  let sx = 0, sz = 0;
  for (let o = 0; o + 8 <= d.length; o += 8) {
    const idade = d[o + 4];
    const forca = d[o + 5];
    const alcance = d[o + 6];
    if (!(forca > 0)) break;
    const { dx, dz, r } = foraDaLinha(d, o, x, z);
    if (r > alcance || r < 1e-3) continue;
    const c = curvaBaixa(idade - chegadaDoSopro(r));
    if (c === 0) continue;
    const k = forca * c * restoDoSopro(r) * (1 - smoothstep(0.55 * alcance, alcance, r));
    sx += (dx / r) * k;
    sz += (dz / r) * k;
  }
  return { x: sx, z: sz };
}

/**
 * O teto macio (C¹): igual até `BAIXA_TETO_LINEAR` × teto, depois encosta no
 * teto sem passar. Espelho do GLSL de `soproPonta` (o fim dela).
 */
export function tetoBaixo(px: number, pz: number, teto: number): { x: number; z: number } {
  const l = Math.hypot(px, pz);
  const k0 = BAIXA_TETO_LINEAR * teto;
  if (!(l > k0)) return { x: px, z: pz };
  const resto = (1 - BAIXA_TETO_LINEAR) * teto;
  const novo = teto - resto * Math.exp(-(l - k0) / resto);
  return { x: (px * novo) / l, z: (pz * novo) / l };
}

/**
 * O deslocamento (m) da ponta de uma planta baixa de `altura` m pelos sopros
 * (pela altura efetiva do B50d). Espelho do GLSL de `soproPonta`.
 * @soTeste cópia em TS da conta do shader; `tests/glsl_vento.test.ts` a compara com ele.
 */
export function soproBaixoNaPonta(d: ArrayLike<number>, x: number, z: number, altura: number): { x: number; z: number } {
  const s = soproBaixoEm(d, x, z);
  const h = Math.max(alturaDoSopro(altura), 0.05);
  return tetoBaixo(s.x * SOPRO_PONTA * h, s.z * SOPRO_PONTA * h, SOPRO_PONTA_TETO * h);
}

/**
 * O sopro do quadro anterior (`antes`, 8 números) que não continua em
 * `agora` (lugar diferente ou idade que voltou) e ainda vive vai para
 * `herdados`, envelhecido `dt` — a regra do B50e (`mesmoSopro`, a do
 * `herdar` de `sim/vento_arvores`) com a vida das plantas baixas.
 */
export function herdarBaixo(antes: ArrayLike<number>, agora: ArrayLike<number>, dt: number, herdados: Float32Array[]): void {
  if (!(antes[5] > 0)) return;
  const idade = antes[4] + dt;
  if (!(idade < SOPRO_VIDA_BAIXA)) return;
  if (mesmoSopro(antes, 0, agora, 0)) return;
  const h = Float32Array.from({ length: 8 }, (_, k) => antes[k]);
  h[4] = idade;
  h[7] = -1;
  herdados.push(h);
}

/**
 * Os sopros das plantas baixas: o de agora (o `uSopro`) e os que perderam a
 * vaga dele antes de assentar (`herdarBaixo`, a regra do B50e), envelhecendo aqui até
 * `SOPRO_VIDA_BAIXA`. `dados` é o `uSoproBaixo` (os vivos primeiro). Com
 * mais de `SOPROS_BAIXOS − 1` vivos (pulos a cada ~0,3 s), o mais velho
 * apaga em `BAIXA_SAIDA` s na vaga de reserva — continua em posição.
 */
export class SoprosBaixos {
  // VF1 (só no ramo do ensaio): o vec4 a mais é o anel do pulo (x, z, raio, força).
  readonly dados = new Float32Array(8 * SOPROS_BAIXOS + 4);
  private readonly herdados: Float32Array[] = [];
  private readonly ultimo = new Float32Array(8);

  /** Quantos sopros estão no uniforme agora. */
  get vivos(): number {
    let n = 0;
    while (n < SOPROS_BAIXOS && this.dados[n * 8 + 5] > 0) n++;
    return n;
  }

  /** Avança `dt` s com o sopro de agora (`atual`, 8 números; força 0: nenhum). */
  passo(atual: ArrayLike<number>, dt: number): void {
    const passo = Math.max(0, Number.isFinite(dt) ? dt : 0);
    // h[7] é o relógio da saída (< 0: não está saindo).
    for (const h of this.herdados) {
      h[4] += passo;
      if (h[7] >= 0) h[7] += passo;
    }
    herdarBaixo(this.ultimo, atual, passo, this.herdados);
    for (let i = this.herdados.length - 1; i >= 0; i--) {
      const h = this.herdados[i];
      if (!(h[4] < SOPRO_VIDA_BAIXA) || h[7] >= BAIXA_SAIDA) this.herdados.splice(i, 1);
    }
    const agoraVivo = atual[5] > 0 && atual[4] >= 0 && atual[4] < SOPRO_VIDA_BAIXA;
    // Mais sopros que vagas: o mais velho SAI apagando em `BAIXA_SAIDA` s
    // (na vaga de reserva), sem degrau. Se já houver um saindo, ele sai de vez.
    for (;;) {
      const ficam = this.herdados.filter((h) => h[7] < 0);
      if (ficam.length + (agoraVivo ? 1 : 0) <= SOPROS_BAIXOS - 1) break;
      const saindo = this.herdados.findIndex((h) => h[7] >= 0);
      if (saindo >= 0) this.herdados.splice(saindo, 1);
      let v = ficam[0];
      for (const h of ficam) if (h[4] > v[4]) v = h;
      v[7] = 0;
    }
    for (let k = 0; k < 8; k++) this.ultimo[k] = Number(atual[k]) || 0;
    this.dados.fill(0);
    let n = 0;
    if (agoraVivo) {
      for (let k = 0; k < 7; k++) this.dados[k] = Number(atual[k]) || 0;
      n = 1;
    }
    // Os herdados, do mais novo ao mais velho (o que está saindo é o último).
    const ordem = [...this.herdados].sort((a, b) => a[4] - b[4]);
    for (const h of ordem) {
      const fator = h[7] >= 0 ? 1 - smoothstep(0, BAIXA_SAIDA, h[7]) : 1;
      if (n >= SOPROS_BAIXOS || !(fator > 0)) continue;
      this.dados.set(h.subarray(0, 7), n * 8);
      this.dados[n * 8 + 5] *= fator;
      n++;
    }
  }
}

const f4 = (n: number): string => n.toFixed(4);
const f6 = (n: number): string => n.toFixed(6);

/**
 * O mesmo em GLSL: `curvaBaixa(t)`, `soproBaixo(p)` (a soma dos sopros do
 * `uSoproBaixo`) e `soproPonta(p, altura)` (m, com o teto macio) — a função
 * que a grama, a beira, a flora e as flores já chamavam. Vai dentro do
 * `GLSL_VENTO_PORTE`, depois do `GLSL_SOPRO`.
 */
export const GLSL_SOPRO_BAIXO = `uniform vec4 uSoproBaixo[${2 * SOPROS_BAIXOS + 1}];
float curvaBaixa(float t) {
  if (t <= 0.0 || t >= ${f4(BAIXA_APAGA[1])}) return 0.0;
  if (t < ${f4(BAIXA_PICO)}) return 0.5 - 0.5 * cos(${f4(Math.PI / BAIXA_PICO)} * t);
  float u = ${f6(MTPK - BAIXA_PICO)} + t;
  return exp(-${f6(MA)} * u) * sin(${f6(MWD)} * u) * ${f6(1 / MNORMA)}
    * (1.0 - smoothstep(${f4(BAIXA_APAGA[0])}, ${f4(BAIXA_APAGA[1])}, t));
}
vec2 soproBaixoDe(vec4 a, vec4 b, vec2 p) {
  vec2 sab = a.zw - a.xy;
  float st = clamp(dot(p - a.xy, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (a.xy + sab * st);
  float sr = length(sd);
  if (sr > b.z || sr < 1e-3) return vec2(0.0);
  // chegadaDoSopro e restoDoSopro (sim/sopro).
  float c = curvaBaixa(b.x - ${f6(SOPRO_FREIO / SOPRO_ARRANQUE)} * (exp(sr * ${f6(1 / SOPRO_FREIO)}) - 1.0));
  if (c == 0.0) return vec2(0.0);
  return sd * (b.y * c * (1.0 - smoothstep(${f4(0.35 * SOPRO_FIM)}, ${f4(SOPRO_FIM)}, sr))
    * (1.0 - smoothstep(0.55 * b.z, b.z, sr)) / sr);
}
vec2 soproBaixo(vec2 p) {
  vec2 s = vec2(0.0);
  vec4 vf = uSoproBaixo[${2 * SOPROS_BAIXOS}];
  if (vf.w > 0.0) {
    vec2 vd = p - vf.xy;
    float vr = length(vd), vq = (vr - vf.z) / (vr < vf.z ? 0.75 : 0.3);
    s += vd * (vf.w * exp(-vq * vq) / max(vr, 0.05));
  }
  for (int i = 0; i < ${SOPROS_BAIXOS}; i++) {
    vec4 b = uSoproBaixo[2 * i + 1];
    // Os vivos vêm primeiro: o 1º vazio encerra (sem sopro, um teste só).
    if (b.y <= 0.0) break;
    s += soproBaixoDe(uSoproBaixo[2 * i], b, p);
  }
  return s;
}
vec2 soproPonta(vec2 p, float altura) {
  float sh = max(${glslAlturaDoSopro('altura')}, 0.05);
  vec2 s = soproBaixo(p) * (${f4(SOPRO_PONTA)} * sh);
  float sl = length(s);
  float steto = ${f4(SOPRO_PONTA_TETO)} * sh;
  float s0 = ${f4(BAIXA_TETO_LINEAR)} * steto;
  if (sl <= s0) return s;
  float sresto = steto - s0;
  return s * ((steto - sresto * exp(-(sl - s0) / sresto)) / sl);
}
`;
