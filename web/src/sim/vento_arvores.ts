/**
 * VENTO POR ÁRVORE, COM ACÚMULO DE ENERGIA (B50c, TG1, operador 2026-12-17) —
 * LÓGICA PURA. É também a proposta nº 1 do AC14 (o vento das copas fora do
 * vértice).
 *
 * O operador, sobre a 0.1.159: "o vento acumula energia: o empurrão é bem
 * mais lento e sem tranco, a volta é elástica e mais rápida"; "o tronco
 * grosso é rígido, o movimento fica nas folhas"; "força geral menor"; e o
 * salgueiro "mais leve, a volta lenta (resistência do ar)". Acumular pede
 * ESTADO por árvore — o que o shader sozinho não guarda. Então o termo por
 * árvore (`sim/dobra_arvore`) sai do vértice e passa a ser calculado aqui,
 * na CPU, uma vez por lugar e por quadro:
 *
 * - **o campo**: uma grade de `CAMPO_LADO`² células de `CAMPO_CELULA` u,
 *   presa ao MUNDO e dobrada como um toro (a célula `(i, j)` do mundo vive na
 *   vaga `(i mod N, j mod N)`). Só a janela de N células em volta do animal é
 *   calculada; a árvore mais longe lê a vaga de outro lugar (um vento
 *   plausível, sem borda). A árvore fica sempre na mesma célula: o estado
 *   dela não pula. A janela que anda reaproveita a vaga que sai pela que
 *   entra, e o filtro alisa a troca (longe, fora da vista).
 * - **o acúmulo** (`acumular`): a força entra devagar (`ACUMULO.carga`) e
 *   sai depressa (`ACUMULO.solta`), e uma mola (`MOLA_TRONCO`, pouco
 *   amortecida) leva a árvore até ela — o empurrão sobe macio, sem quina, e a
 *   volta passa um pouco do repouso e assenta (elástica).
 * - **as folhas** (`ACUMULO_FOLHAS`, `MOLA_FOLHAS`): uma camada à parte, mais
 *   leve e rápida, que as pontas da copa somam por cima do tronco (saem antes).
 * - **a cortina do salgueiro** (`ACUMULO_CORTINA`): o vento das mechas sobe
 *   no ritmo da rajada e volta DEVAGAR (o ar segura a mecha leve).
 * - a vibração das pontas tem a amplitude alisada (`ACUMULO_PONTAS`).
 *
 * O sopro do bote e a batida (`sim/sopro`, que já têm as molas deles) somam
 * por cima, fora do acúmulo; a batida vale na célula da árvore batida.
 *
 * Saída (`dados`, 3 texels RGBA por célula, a textura `uCampoArvores`):
 * `A = (tronco x, tronco z, folhas x, folhas z)` em u do mundo à
 * `DOBRA_ALTURA`, sem a rigidez (o vértice a aplica pela espessura da
 * instância); `B = (vento da cortina, amplitude das pontas, tem sopro, 0)`;
 * `C = (sopro no tronco x, z, sopro nas folhas x, z)`.
 *
 * **B50d (TG2, operador 2026-12-18): a altura do vento.** O sopro do pulo e
 * do bote nasce perto do chão: ele sai de `A` e vai para `C`, e o vértice o
 * dobra pela ALTURA EFETIVA (`alturaDoSopro`, `sim/sopro`): a copa da árvore
 * alta quase não o sente. O vento do clima (e a batida) segue em `A`, igual.
 * `C` só é lido onde `B.z` marca sopro (fora dele, nenhum texel a mais).
 */
import {
  DOBRA_RAJADA_ATRASO, PONTA_CALMA, PONTA_FUNDO_CHEIO, PONTA_GANHO, forteDaArvore,
} from './dobra_arvore';
import { ALTURA_COPA, COPA_FLEXIVEL, COPA_TETO, RIGIDEZ_LENHOSA, ondaDaCopa } from './vento_copa';
import { BRISA_CHEIA, partesDoVento, rajadaEm } from './vento_porte';
import { BRISA_RAIO, BRISA_TRANCO, BRISAS_MAX } from './brisas';
import { envelopeDoSopro, leiDaAltura } from './resposta_altura';
import { BATIDA_VAGAS, empurraoDasParcelas, parcelaDoSopro, parcelasDaBatida, type Parcela } from './sopro';

/**
 * Células por lado do campo (potência de 2: o módulo no shader é exato). A
 * janela (64 u) cobre a vista ortográfica mais aberta (~41 × 25 u no chão).
 */
export const CAMPO_LADO = 32;
/** Lado (u) de uma célula: a árvore lê a célula da base dela. */
export const CAMPO_CELULA = 2;

/** Um filtro de acúmulo: constante de tempo (s) com a força subindo e descendo. */
export interface Acumulo { carga: number; solta: number }
/** Uma mola: período (s) e amortecimento (fração do crítico). */
export interface MolaCampo { periodo: number; amortece: number }

/**
 * O tronco: a força leva ~2,4 s para carregar e ~0,35 s para soltar. Com a
 * mola (2 s, 0,42 do crítico), numa rajada em degrau: 50 % do empurrão em
 * ~1,5 s (90 % em ~4,5 s), a volta a 50 % em ~0,7 s, passando ~13 % do
 * repouso antes de assentar.
 */
export const ACUMULO: Acumulo = { carga: 2.4, solta: 0.35 };
/** A mola do tronco: pouco amortecida (a volta passa um pouco e assenta). */
export const MOLA_TRONCO: MolaCampo = { periodo: 2, amortece: 0.42 };
/** As folhas: leves, carregam e soltam mais depressa. */
export const ACUMULO_FOLHAS: Acumulo = { carga: 0.9, solta: 0.35 };
export const MOLA_FOLHAS: MolaCampo = { periodo: 1.1, amortece: 0.4 };
/** As cortinas do salgueiro: sobem no ritmo da rajada, voltam devagar (resistência do ar). */
export const ACUMULO_CORTINA: Acumulo = { carga: 1.1, solta: 3.4 };
/** A amplitude da vibração das pontas: alisada (sem degrau quando a rajada chega). */
export const ACUMULO_PONTAS: Acumulo = { carga: 0.8, solta: 1.4 };

/**
 * Forças (u do mundo à `DOBRA_ALTURA`, vento forte cheio = 1): bem menores
 * que as do B50 (0,5 no tronco) — "só folhas e elementos leves cedem".
 */
export const CAMPO_TRONCO = 0.26;
export const CAMPO_FOLHAS = 0.14;
/** A brisa (`brisaNaCopa`, até 0,25 u): fração no tronco e nas folhas. */
export const CAMPO_BRISA_TRONCO = 0.45;
export const CAMPO_BRISA_FOLHAS = 0.5;
/** O sopro do bote e a batida: fração do empurrão do B50b. */
export const CAMPO_SOPRO = 0.75;
/** Teto macio (u, `tanh`) do tronco: a árvore alta não chega ao teto do vértice. */
export const CAMPO_TETO_TRONCO = 0.26;
export const CAMPO_TETO_FOLHAS = 0.14;
/** A cortina: o vento das mechas (rajada + parte forte + brisa), com teto. */
export const CORTINA_BRISA = 0.5;
export const CORTINA_TETO = 1.8;

/** Texels RGBA por célula na textura. */
export const TEXELS = 3;
/** Floats de estado por célula. */
const ESTADO = 14;
/** O passo máximo da integração (s): quadro longo é partido. */
const PASSO_MAX = 1 / 30;

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const modN = (i: number): number => ((i % CAMPO_LADO) + CAMPO_LADO) % CAMPO_LADO;

/** O fator de um passo `dt` de um filtro de constante `tau` (0..1). */
export function fatorDoFiltro(dt: number, tau: number): number {
  return tau > 0 ? 1 - Math.exp(-Math.max(0, dt) / tau) : 1;
}

/** Um passo do acúmulo de um valor escalar: sobe com `carga`, desce com `solta`. */
export function acumular(atual: number, alvo: number, dt: number, a: Acumulo): number {
  const tau = Math.abs(alvo) >= Math.abs(atual) ? a.carga : a.solta;
  return atual + (alvo - atual) * fatorDoFiltro(dt, tau);
}

/** Um passo da mola (posição `x`, velocidade `v`) puxada para `alvo`; devolve [x, v]. */
export function passoDaMola(x: number, v: number, alvo: number, dt: number, m: MolaCampo): [number, number] {
  const w = (2 * Math.PI) / m.periodo;
  const a = w * w * (alvo - x) - 2 * m.amortece * w * v;
  const v2 = v + a * dt;
  return [x + v2 * dt, v2];
}

/** Teto macio de um vetor (|v| → teto·tanh(|v|/teto)): igual perto de zero, nunca passa. */
export function tetoMacio(x: number, z: number, teto: number): [number, number] {
  const m = Math.hypot(x, z);
  if (!(m > 1e-9)) return [0, 0];
  const k = (teto * Math.tanh(m / teto)) / m;
  return [x * k, z * k];
}

/** O que o campo lê do vento no quadro (os mesmos números que iam aos uniformes). */
export interface EntradasCampo {
  /** Força de fundo (`uVentoBase`). */
  fundo: number;
  /** Rumo do vento (unitário, mundo xz). */
  dir: { x: number; z: number };
  tempo: number;
  /** As bandas de rajada das árvores (`UNIFORME_RAJADAS_ARVORE`). */
  rajadas: ArrayLike<number>;
  /** As brisas (`uBrisas`). */
  brisas: ArrayLike<number>;
  /** O sopro do bote (`uSopro`, 8 números) e a batida (`uBatida`). */
  sopro: ArrayLike<number>;
  batida: ArrayLike<number> | null;
  /** O centro da janela (mundo xz: o animal). */
  centro: { x: number; z: number };
}

/** A amostra de uma célula (o que a textura leva). */
export interface AmostraCampo {
  tronco: { x: number; z: number };
  folhas: { x: number; z: number };
  cortina: number;
  pontas: number;
  /** B50d: o sopro do pulo e do bote, à parte (o vértice o dobra pela altura efetiva). */
  sopro?: { tronco: { x: number; z: number }; folhas: { x: number; z: number } };
}

export class CampoVentoArvores {
  /** A textura: 3 texels RGBA por célula, `3N × N` (B50d: o 3º é o sopro). */
  readonly dados = new Float32Array(CAMPO_LADO * CAMPO_LADO * TEXELS * 4);
  private readonly estado = new Float32Array(CAMPO_LADO * CAMPO_LADO * ESTADO);
  /** As brisas vivas do quadro: centro e os dois pesos (copa, sopro cru). */
  private readonly brisas = new Float64Array(BRISAS_MAX * 4);
  /** Células calculadas no último passo (medição). */
  celulas = 0;

  /** A vaga (índice de célula) do ponto (x, z) do mundo. */
  static vaga(x: number, z: number): number {
    return modN(Math.floor(z / CAMPO_CELULA)) * CAMPO_LADO + modN(Math.floor(x / CAMPO_CELULA));
  }

  /** O que a árvore com base em (x, z) lê agora. */
  amostra(x: number, z: number): AmostraCampo {
    const o = CampoVentoArvores.vaga(x, z) * TEXELS * 4;
    const d = this.dados;
    return {
      tronco: { x: d[o], z: d[o + 1] }, folhas: { x: d[o + 2], z: d[o + 3] }, cortina: d[o + 4], pontas: d[o + 5],
      sopro: { tronco: { x: d[o + 8], z: d[o + 9] }, folhas: { x: d[o + 10], z: d[o + 11] } },
    };
  }

  /** Avança `dt` s: recalcula a janela em volta de `e.centro`. */
  passo(dt: number, e: EntradasCampo): void {
    const resta = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
    const n = Math.max(1, Math.ceil(resta / PASSO_MAX - 1e-9));
    const h = resta / n;
    // A batida vale na célula da árvore batida (o raio dela, 0,9 u, cabe numa célula).
    const batidas: { vaga: number; x: number; z: number }[] = [];
    if (e.batida) {
      for (let i = 0; i < BATIDA_VAGAS; i++) {
        if (e.batida[i * 8 + 5] > 0) batidas.push({ vaga: CampoVentoArvores.vaga(e.batida[i * 8], e.batida[i * 8 + 1]), x: e.batida[i * 8], z: e.batida[i * 8 + 1] });
      }
    }
    const soproVivo = e.sopro[5] > 0;
    const dx = e.dir.x, dz = e.dir.z;
    const fundo = Number.isFinite(e.fundo) ? Math.max(0, e.fundo) : 0;
    const forteCortina = partesDoVento(fundo).forte;
    const calma = PONTA_CALMA * clamp(fundo / PONTA_FUNDO_CHEIO, 0, 1);
    // Os fatores do passo (iguais em toda célula).
    const ftCarga = fatorDoFiltro(h, ACUMULO.carga), ftSolta = fatorDoFiltro(h, ACUMULO.solta);
    const ffCarga = fatorDoFiltro(h, ACUMULO_FOLHAS.carga), ffSolta = fatorDoFiltro(h, ACUMULO_FOLHAS.solta);
    const fcCarga = fatorDoFiltro(h, ACUMULO_CORTINA.carga), fcSolta = fatorDoFiltro(h, ACUMULO_CORTINA.solta);
    const fpCarga = fatorDoFiltro(h, ACUMULO_PONTAS.carga), fpSolta = fatorDoFiltro(h, ACUMULO_PONTAS.solta);
    const wt = (2 * Math.PI) / MOLA_TRONCO.periodo, wf = (2 * Math.PI) / MOLA_FOLHAS.periodo;
    const wt2 = wt * wt, at = 2 * MOLA_TRONCO.amortece * wt;
    const wf2 = wf * wf, af = 2 * MOLA_FOLHAS.amortece * wf;
    // As brisas vivas: o que só depende do sopro (a lei da altura da copa e o envelope) sai do laço.
    const lei = leiDaAltura(ALTURA_COPA, RIGIDEZ_LENHOSA);
    const r2 = 1 / (BRISA_RAIO * BRISA_RAIO);
    const fundoBrisa = clamp(fundo / BRISA_CHEIA, 0, 1);
    const br = this.brisas;
    let nb = 0;
    for (let b = 0; b < BRISAS_MAX; b++) {
      const peso = e.brisas[b * 4 + 2];
      if (!(peso > 0)) continue;
      const sb = e.brisas[b * 4 + 3];
      const u = Math.max(0, sb - BRISA_TRANCO);
      const k = Math.exp(-u / lei.tau) * Math.sin((2 * Math.PI * u) / lei.periodo);
      const env = envelopeDoSopro(sb);
      br[nb * 4] = e.brisas[b * 4];
      br[nb * 4 + 1] = e.brisas[b * 4 + 1];
      br[nb * 4 + 2] = peso * (lei.deita * env + (1 - lei.deita) * k);
      br[nb * 4 + 3] = peso * env;
      nb++;
    }
    const i0 = Math.floor(e.centro.x / CAMPO_CELULA) - CAMPO_LADO / 2;
    const j0 = Math.floor(e.centro.z / CAMPO_CELULA) - CAMPO_LADO / 2;
    const s = this.estado;
    const out = this.dados;
    const parcelas: Parcela[] = [];
    for (let j = j0; j < j0 + CAMPO_LADO; j++) {
      const z = (j + 0.5) * CAMPO_CELULA;
      const lin = modN(j) * CAMPO_LADO;
      for (let i = i0; i < i0 + CAMPO_LADO; i++) {
        const x = (i + 0.5) * CAMPO_CELULA;
        const vaga = lin + modN(i);
        // O que a árvore sente no lugar (as contas de antes, agora uma vez por célula).
        const raj = rajadaEm(e.rajadas, x - dx * DOBRA_RAJADA_ATRASO, z - dz * DOBRA_RAJADA_ATRASO);
        const forte = forteDaArvore(fundo + raj);
        const onda = ondaDaCopa(x, z, x * dx + z * dz, -x * dz + z * dx, e.tempo, fundo);
        // A brisa: `brisaNaCopa` e `brisaEm` com a parte do tempo já feita por sopro.
        let somaC = 0, somaR = 0;
        for (let b = 0; b < nb; b++) {
          const ox = x - br[b * 4], oz = z - br[b * 4 + 1];
          const q = 1 - (ox * ox + oz * oz) * r2;
          if (q > 0) { somaC += br[b * 4 + 2] * q * q; somaR += br[b * 4 + 3] * q * q; }
        }
        const brisa = clamp(COPA_FLEXIVEL * ALTURA_COPA * lei.amplitude * somaC * fundoBrisa, -COPA_TETO, COPA_TETO);
        const tT = CAMPO_TRONCO * forte * onda;
        const tF = CAMPO_FOLHAS * forte * onda;
        const cort = Math.min(CORTINA_TETO, raj + forteCortina + CORTINA_BRISA * Math.min(1, somaR));
        // A batida (com a mola dela), por cima do acúmulo, em A.
        parcelas.length = 0;
        for (const b of batidas) if (b.vaga === vaga && e.batida) parcelas.push(...parcelasDaBatida(e.batida, b.x, b.z));
        let stx = 0, stz = 0, spx = 0, spz = 0, mSopro = 0;
        if (parcelas.length) {
          const emp = empurraoDasParcelas(parcelas);
          stx = emp.tronco.x * CAMPO_SOPRO; stz = emp.tronco.z * CAMPO_SOPRO;
          spx = (emp.pontas.x - emp.tronco.x) * CAMPO_SOPRO; spz = (emp.pontas.z - emp.tronco.z) * CAMPO_SOPRO;
          mSopro = Math.hypot(emp.tronco.x, emp.tronco.z);
        }
        // B50d: o sopro do pulo e do bote, à parte (C): o vértice o dobra pela altura.
        let ctx = 0, ctz = 0, cfx = 0, cfz = 0;
        const ps = soproVivo ? parcelaDoSopro(e.sopro, x, z) : null;
        if (ps) {
          const emp = empurraoDasParcelas([ps]);
          ctx = emp.tronco.x * CAMPO_SOPRO; ctz = emp.tronco.z * CAMPO_SOPRO;
          cfx = (emp.pontas.x - emp.tronco.x) * CAMPO_SOPRO; cfz = (emp.pontas.z - emp.tronco.z) * CAMPO_SOPRO;
          mSopro += Math.hypot(emp.tronco.x, emp.tronco.z);
        }
        const alvoPontas = calma + PONTA_GANHO * Math.min(1.5, raj + forte + mSopro);
        const o = vaga * ESTADO;
        let ex = s[o], ez = s[o + 1], xx = s[o + 2], vx = s[o + 3], xz = s[o + 4], vz = s[o + 5];
        let gx = s[o + 6], gz = s[o + 7], yx = s[o + 8], ux = s[o + 9], yz = s[o + 10], uz = s[o + 11];
        let c = s[o + 12], p = s[o + 13];
        for (let k = 0; k < n; k++) {
          // Tronco: acúmulo (vetor no rumo do vento) e mola.
          const ft = Math.hypot(ex, ez) <= Math.abs(tT) ? ftCarga : ftSolta;
          ex += (dx * tT - ex) * ft;
          ez += (dz * tT - ez) * ft;
          vx += (wt2 * (ex + dx * brisa * CAMPO_BRISA_TRONCO - xx) - at * vx) * h;
          vz += (wt2 * (ez + dz * brisa * CAMPO_BRISA_TRONCO - xz) - at * vz) * h;
          xx += vx * h;
          xz += vz * h;
          // Folhas: o mesmo, leve e rápido.
          const ff = Math.hypot(gx, gz) <= Math.abs(tF) ? ffCarga : ffSolta;
          gx += (dx * tF - gx) * ff;
          gz += (dz * tF - gz) * ff;
          ux += (wf2 * (gx + dx * brisa * CAMPO_BRISA_FOLHAS - yx) - af * ux) * h;
          uz += (wf2 * (gz + dz * brisa * CAMPO_BRISA_FOLHAS - yz) - af * uz) * h;
          yx += ux * h;
          yz += uz * h;
          // Cortina e amplitude das pontas: escalares.
          c += (cort - c) * (Math.abs(cort) >= Math.abs(c) ? fcCarga : fcSolta);
          p += (alvoPontas - p) * (Math.abs(alvoPontas) >= Math.abs(p) ? fpCarga : fpSolta);
        }
        s[o] = ex; s[o + 1] = ez; s[o + 2] = xx; s[o + 3] = vx; s[o + 4] = xz; s[o + 5] = vz;
        s[o + 6] = gx; s[o + 7] = gz; s[o + 8] = yx; s[o + 9] = ux; s[o + 10] = yz; s[o + 11] = uz;
        s[o + 12] = c; s[o + 13] = p;
        // O teto macio (`tetoMacio`), sem criar vetor por célula.
        const mt = Math.hypot(xx, xz), mf = Math.hypot(yx, yz);
        const kt = mt > 1e-9 ? (CAMPO_TETO_TRONCO * Math.tanh(mt / CAMPO_TETO_TRONCO)) / mt : 0;
        const kf = mf > 1e-9 ? (CAMPO_TETO_FOLHAS * Math.tanh(mf / CAMPO_TETO_FOLHAS)) / mf : 0;
        const t = vaga * TEXELS * 4;
        out[t] = xx * kt + stx;
        out[t + 1] = xz * kt + stz;
        out[t + 2] = yx * kf + spx;
        out[t + 3] = yz * kf + spz;
        out[t + 4] = c;
        out[t + 5] = p;
        out[t + 6] = ps ? 1 : 0;
        out[t + 8] = ctx;
        out[t + 9] = ctz;
        out[t + 10] = cfx;
        out[t + 11] = cfz;
      }
    }
    this.celulas = CAMPO_LADO * CAMPO_LADO;
  }
}

const f1 = (n: number): string => n.toFixed(1);

/**
 * GLSL: `uniform sampler2D uCampoArvores` e `campoArvores(p, out a, out b)`:
 * os texels da célula da base `p` (mundo xz). O módulo é feito em float
 * com meio passo de folga (nunca cai na borda da divisão). B50d: o 3º texel
 * (o sopro) vai para `campoSopro`, lido só onde `b.z` marca sopro.
 */
export const GLSL_CAMPO_ARVORES = `
uniform sampler2D uCampoArvores;
vec4 campoSopro;
void campoArvores(vec2 cP, out vec4 cA, out vec4 cB) {
  vec2 cQ = floor(cP / ${f1(CAMPO_CELULA)});
  cQ -= ${f1(CAMPO_LADO)} * floor((cQ + 0.5) / ${f1(CAMPO_LADO)});
  ivec2 cT = ivec2(int(cQ.x) * ${TEXELS}, int(cQ.y));
  cA = texelFetch(uCampoArvores, cT, 0);
  cB = texelFetch(uCampoArvores, cT + ivec2(1, 0), 0);
  campoSopro = cB.z > 0.5 ? texelFetch(uCampoArvores, cT + ivec2(2, 0), 0) : vec4(0.0);
}
`;
