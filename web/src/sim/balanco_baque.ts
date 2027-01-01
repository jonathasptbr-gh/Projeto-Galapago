/**
 * O BALANÇO DO BAQUE (VF1) — LÓGICA PURA: a árvore cortada que bateu no chão repica, se curva e assenta; folhas e galhos seguem
 * balançando um tempo e param devagar.
 *
 * - **Tronco:** a ponta pula e volta pelo peso (o pé fica no toco), e a vara se curva entre o pé e o ponto em que se apoia, que a
 *   ponta em balanço acompanha ao contrário. O comprido e fino anda mais; o grosso, menos.
 * - **Galhos e folhas:** quanto mais longe do tronco, mais andam. Amassam e abrem na batida, e cada lado da copa acha o seu ritmo.
 *   O lugar do ponto dá o movimento dele: o galho e a folha presa nele andam juntos.
 * - **Nada desce além do que há:** o tronco, até o que está embaixo dele (`embaixoDaQueda`); cada ponto, até o piso da deitada ou o chão dali.
 *
 * Números: `dados/corte.json` (`balanco`). Metros, nos eixos da deitada: +X do pé à ponta, +Y para longe do chão.
 */
import corteJson from '../../../dados/corte.json';
import { eixoDeitadoEm } from './arvore_deitada';
import { RECENTE } from './caidos_malha';
import type { Queda } from './corte';
import { clamp01, smoothstep } from './rng';
import { TAU } from './vec';

const N = corteJson.balanco;
/** O peso (m/s²) na ponta de uma vara que gira em torno do pé. */
const PESO_NA_PONTA = 1.5 * 9.8;

/** De quantos lugares, de um lado a outro da copa deitada, se lê o chão, e a que distância do tronco fica o último (na escala da deitada). */
export const LADOS = { quantos: 5, ate: 3 } as const;
/**
 * O que há embaixo do tronco deitado: o vão (m) em cada parte dele, do pé à ponta, e a parte em que ele se apoia.
 * `chao`: quanto o chão passa do piso da deitada (m), em `LADOS.quantos` lugares por parte, do lado −Z ao +Z.
 */
export interface Embaixo { vaos: readonly number[]; apoio: number; chao: readonly number[] }

/** Como uma árvore balança depois do baque. */
export interface Balanco {
  /** Escala da deitada, comprimento do tronco (m) e quanto dura (s). */
  escala: number; L: number; dura: number;
  /** Os pulos da ponta: quando começam, quanto duram (s) e até onde vão (m). */
  pulos: readonly { de: number; dura: number; alto: number }[];
  /** A curva do tronco (m), o período dela (s) e o que há embaixo. */
  curva: number; periodo: number; embaixo: Embaixo;
  /** Quanto a ponta do galho mais longo anda (m), e o período dela (s). */
  galho: number; ritmo: number;
}

/** O balanço de uma que caiu. */
export function balancoDe(q: Queda, embaixo: Embaixo): Balanco {
  const L = RECENTE.comprimento * q.escala, [fina0, fina1] = N.esbelta, fina = clamp01((L / q.raio - fina0) / (fina1 - fina0));
  // A que fica quase a prumo no barranco bate de raspão.
  const cheio = Math.max(0, Math.cos(q.desce)), entre = ([de, ate]: readonly number[]): number => de + (ate - de) * fina;
  // Da muito comprida, o pulo e a curva crescem menos que ela: o peso segura.
  const anda = L * Math.min(1, Math.sqrt(N.segura_m / L)) * cheio, pulos: { de: number; dura: number; alto: number }[] = [];
  for (let n = 0, de = 0, alto = anda * entre(N.pula); n < N.pulos; n++, alto *= N.volta) {
    const dura = 2 * Math.sqrt((2 * alto) / PESO_NA_PONTA);
    pulos.push({ de, dura, alto });
    de += dura;
  }
  const raiz = Math.sqrt(L / 6);
  return {
    escala: q.escala, L, dura: entre(N.dura_s) * (0.7 + 0.3 * Math.min(1.5, raiz)), pulos,
    curva: anda * entre(N.curva), periodo: entre(N.curva_s) * raiz, embaixo, galho: entre(N.galho) * q.escala * cheio, ritmo: entre(N.galho_s) * Math.sqrt(raiz),
  };
}

/** Uma descida que acaba em `ate`, sem parada seca; a subida passa inteira. */
const desceAte = (d: number, ate: number): number => (d >= 0 ? d : ate > 1e-4 ? d / (1 - d / ate) : 0);
/** Uma oscilação que morre: `perde` é o que some por volta. */
const oscila = (t: number, periodo: number, perde: number): number => Math.exp((-perde * t) / periodo) * Math.sin((TAU * t) / periodo);
/** O fim de tudo chega a zero sem corte. */
const resta = (b: Balanco, t: number): number => 1 - smoothstep(0.5 * b.dura, b.dura, t);

/** Quanto o tronco está acima do lugar dele (m) `t` s depois da batida, em cada parte de `b.embaixo.vaos`. */
export function erguer(b: Balanco, t: number, saida: Float32Array): Float32Array {
  const { vaos, apoio } = b.embaixo, n = vaos.length - 1, some = resta(b, t), p = b.pulos.find((o) => t >= o.de && t < o.de + o.dura);
  const u = p ? (t - p.de) / p.dura : 0, ponta = p ? 4 * u * (1 - u) * p.alto : 0, curva = -b.curva * oscila(t, b.periodo, N.perde.curva);
  for (let i = 0; i <= n; i++) {
    const s = i / n, x = (Math.PI * s) / apoio, forma = s <= apoio ? Math.sin(x) : -Math.sin(Math.min(x - Math.PI, Math.PI / 2));
    saida[i] = some * desceAte(ponta * s + curva * forma, N.desce * vaos[i]);
  }
  return saida;
}

/** O que cada ponto da malha precisa para andar, feito uma vez (`CAMPO` números por ponto). */
export const CAMPO = 6;
/** Quanto o chão passa do piso da deitada (m) na parte `e` do tronco (em vãos), a `z` dele. */
function chaoEm({ vaos, chao }: Embaixo, e: number, z: number): number {
  const l = clamp01((z / LADOS.ate + 1) / 2) * (LADOS.quantos - 1), i = Math.min(vaos.length - 2, e | 0), k = Math.min(LADOS.quantos - 2, l | 0), o = i * LADOS.quantos + k, u = e - i, v = l - k;
  return (chao[o] * (1 - v) + chao[o + 1] * v) * (1 - u) + (chao[o + LADOS.quantos] * (1 - v) + chao[o + LADOS.quantos + 1] * v) * u;
}
/**
 * O campo de uma malha deitada: `v` em unidades dela, com `escala` m cada.
 * Por ponto: a parte do tronco (em vãos), até onde desce (m), quanto anda (m), para que lado abre, e dois sorteios suaves no lugar.
 */
export function campoDaMalha(b: Balanco, v: ArrayLike<number>, escala: number): Float32Array {
  const out = new Float32Array((v.length / 3) * CAMPO), n = b.embaixo.vaos.length - 1, k = escala / b.escala;
  for (let i = 0, o = 0; i < v.length; i += 3, o += CAMPO) {
    const x = v[i] * k, y = v[i + 1] * k, z = v[i + 2] * k, longe = Math.hypot(y - eixoDeitadoEm(Math.max(0, x)), z);
    const e = (out[o] = clamp01(x / RECENTE.comprimento) * n);
    out[o + 1] = N.desce * Math.max(0, y * b.escala - Math.max(0, chaoEm(b.embaixo, e, z)));
    // O tronco em si só se curva.
    out[o + 2] = b.galho * Math.pow(Math.min(1.3, Math.max(0, longe - 1.5 * RECENTE.raio) / N.galho_longe), 1.3);
    out[o + 3] = z / (0.5 + Math.abs(z));
    out[o + 4] = Math.sin(1.9 * x + 2.3 * z + 0.7) * Math.cos(1.3 * y - 1.1 * z);
    out[o + 5] = Math.cos(1.5 * x - 2.1 * z + 2.1) * Math.sin(1.7 * y + 0.9 * x);
  }
  return out;
}

const ERGUIDO = new Float32Array(64);
/** Escreve em `saida` os pontos de `de` (a malha em repouso, `escala` m por unidade) `t` s depois da batida. Em `b.dura`, são os de `de`. */
export function balancar(b: Balanco, t: number, de: ArrayLike<number>, campo: Float32Array, escala: number, saida: Float32Array): void {
  const tronco = erguer(b, t, ERGUIDO), ultimo = b.embaixo.vaos.length - 1, some = resta(b, t), perde = N.perde.galho, solta = 1 - Math.exp((-2 * t) / b.ritmo);
  // Amassa junto na batida; o ritmo de cada lado entra depois.
  const junto = -some * oscila(t, b.ritmo, perde), umLado = some * solta * oscila(t, b.ritmo / 1.6, perde), outroLado = some * solta * oscila(t, b.ritmo * 1.35, perde);
  for (let i = 0, o = 0; i < de.length; i += 3, o += CAMPO) {
    const e = campo[o], j = Math.min(ultimo - 1, e | 0), base = tronco[j] + (tronco[j + 1] - tronco[j]) * (e - j), anda = campo[o + 2];
    const y = desceAte(base + anda * (junto + 0.5 * (campo[o + 4] * umLado + campo[o + 5] * outroLado)), campo[o + 1]);
    saida[i] = de[i] + (0.35 * anda * campo[o + 4] * outroLado) / escala;
    saida[i + 1] = de[i + 1] + y / escala;
    saida[i + 2] = de[i + 2] + (anda * (0.45 * campo[o + 5] * umLado - 0.5 * campo[o + 3] * junto)) / escala;
  }
}
