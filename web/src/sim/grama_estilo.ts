/**
 * L2.3 — O ESTILO ESTÁTICO DA GRAMA POR INSTÂNCIA (lado puro, sem `three`).
 *
 * O vértice do cartão e da cerda calculava, em TODO vértice (8 no cartão, 15
 * na cerda), a mancha quente/fria e a clareira de terra na base da instância
 * (`estiloQuente`, `estiloTerra` e o sorteio `estiloSome` de
 * `estilo_chao.GLSL_ESTILO_CHAO`): 17 hashes, ~55% da conta do vértice. Os
 * três dependem só da base e de três números do `dados/estilo.json`
 * (`manchaEscala`, `terraEscala`, `terraLimiar`), escritos uma vez na
 * montagem da cena — nada de estação, neve nem uniform vivo. Então saem
 * aqui, uma vez por instância, no preparo do lote (Worker ou thread
 * principal), e a vista lê o atributo `aEstilo` = (quente, terra, campo).
 *
 * As contas são as do GLSL em float32: `Math.fround` em cada operação, `mix`
 * como `a + (b − a)·t`, `smoothstep` como `t·t·(3 − 2t)` e `mod` como
 * `x − y·floor(x/y)`, sem FMA. Uma GPU que contraia `a·b + c` num FMA pode
 * discordar em ±1 ulp; o sorteio `some` só troca onde o hash e a terra
 * empatam até ~1e-7 (alguns tufos fixos na borda das clareiras, P3 aprovado).
 *
 * As instâncias com `some = 1` (que o shader encolhia a tamanho 0 e não
 * pintavam nada; na clareira, pelo `estiloRala`) SAEM do lote — depois de `yMin`/`yMax`, extensão e cortes
 * terem sido calculados com elas (C7): o recorte e a ordem dos trechos não
 * mudam.
 */

import estiloJson from '../../../dados/estilo.json';
import type { AosPoucos } from './aos_poucos';
import { chaveDoPe } from './grama_borda';
import type { LoteGrama } from './grama_lote';
import { clamp01 } from './rng';

/** Os números do estilo do chão que a grama lê na base (`EstiloChao` serve). */
export interface ParamsEstiloGrama {
  manchaEscala: number;
  terraEscala: number;
  terraLimiar: number;
}

/** Os do jogo: as manchas quentes e frias do capim e as clareiras de terra que o chão pinta. */
export const CHAO_DO_JOGO: ParamsEstiloGrama = { manchaEscala: estiloJson.chao.mancha_escala, terraEscala: estiloJson.chao.terra_escala, terraLimiar: estiloJson.chao.terra_limiar };
/** Quanto (0 a 1) a clareira tira dos fios ali: só no miolo dela o chão fica limpo. */
export const semFios = (x: number, z: number): number => estiloRala(x, z, CHAO_DO_JOGO);

/** Números por instância no `aEstilo`: quente, terra (negativa na beira da trilha de bicho, que só pinta o pé: `mapa/estilo_no_lugar`), campo. */
export const PASSO_ESTILO = 3;

const f = Math.fround;
const K_HASH = f(0.1031);
const K_33 = f(33.33);
const K_289 = f(289);
const K_065 = f(0.65);
const K_035 = f(0.35);
const K_23 = f(2.3);
const K_71 = f(7.1);
const K_03 = f(0.3);
const K_07 = f(0.7);
const K_QUENTE_FAIXA = f(K_07 - K_03);
const K_317 = f(31.7);
const K_123 = f(12.3);
const K_27 = f(2.7);
const K_33T = f(3.3);
const K_012 = f(0.12);
/** LC10: a grama avança esta faixa do ruído clareira adentro, cada vez mais rala; a cor do chão chega à terra na mesma faixa, e a terra batida, em `K_012`. */
export const FAIXA_RALA = 0.155;
const K_RALA = f(FAIXA_RALA);
const K_137 = f(1.37);
const K_51 = f(5.1);
const K_97 = f(9.7);

/** `fract` exato em float32 (x − floor(x) de um float32 é representável). */
function fract(x: number): number {
  return f(x - Math.floor(x));
}

/** `mod(x, 289.0)` do GLSL: x − 289·floor(x / 289). */
function mod289(x: number): number {
  return f(x - f(K_289 * Math.floor(f(x / K_289))));
}

/** `estiloHash` (Hoskins, sem `sin`). Entradas em float32. */
export function estiloHash(px: number, py: number): number {
  const x = fract(f(px * K_HASH));
  const y = fract(f(py * K_HASH));
  const z = x; // p.xyx
  // p3 += dot(p3, p3.yzx + 33.33)
  const d = f(f(f(x * f(y + K_33)) + f(y * f(z + K_33))) + f(z * f(x + K_33)));
  const x2 = f(x + d);
  const y2 = f(y + d);
  const z2 = f(z + d);
  return fract(f(f(x2 + y2) * z2));
}

function suave(t: number): number {
  return f(f(t * t) * f(3 - f(2 * t)));
}

function mistura(a: number, b: number, t: number): number {
  return f(a + f(f(b - a) * t));
}

/** `estiloRuido` (ruído de valor de período 289). */
export function estiloRuido(px: number, py: number): number {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = suave(fract(px));
  const fy = suave(fract(py));
  const mx0 = mod289(ix);
  const my0 = mod289(iy);
  const mx1 = mod289(f(ix + 1));
  const my1 = mod289(f(iy + 1));
  const a = estiloHash(mx0, my0);
  const b = estiloHash(mx1, my0);
  const c = estiloHash(mx0, my1);
  const d = estiloHash(mx1, my1);
  return mistura(mistura(a, b, fx), mistura(c, d, fx), fy);
}

/** `faixa` é o quanto vai do começo ao fim, e não o fim. */
function smoothstep(e0: number, faixa: number, x: number): number {
  const t = clamp01(f(f(x - e0) / faixa));
  return suave(t);
}

/** As manchas largas do campo: dois ruídos do mundo (frequência em x e z, deslocamento, peso) e a rampa. O chão faz a mesma conta no pixel. */
export const CAMPO = { largo: [0.55, 0.8, 7.3, 0.65], miudo: [1.7, 2.3, 31, 0.35], rampa: [0.25, 0.75] } as const;
/** `estiloCampo(xz)`: 0 = mancha funda, 1 = clara. */
export function estiloCampo(x: number, z: number): number {
  const [a, b, c, p] = CAMPO.largo, [d, e, g, q] = CAMPO.miudo;
  const em = (v: number, freq: number, soma: number): number => f(f(v * f(freq)) + f(soma));
  const n = f(f(estiloRuido(em(x, a, c), em(z, b, c)) * f(p)) + f(estiloRuido(em(x, d, g), em(z, e, g)) * f(q)));
  return smoothstep(CAMPO.rampa[0], CAMPO.rampa[1] - CAMPO.rampa[0], n);
}

/** `estiloQuente(xz)`: 0 = mancha fria, 1 = quente. */
export function estiloQuente(x: number, z: number, p: ParamsEstiloGrama): number {
  const e = f(p.manchaEscala);
  const px = f(x * e);
  const pz = f(z * e);
  const n = f(
    f(estiloRuido(px, pz) * K_065) + f(estiloRuido(f(f(px * K_23) + K_71), f(f(pz * K_23) + K_71)) * K_035)
  );
  return smoothstep(K_03, K_QUENTE_FAIXA, n);
}

/**
 * A mancha (`aEstilo.x`, já com o tom do lugar) dos fios do lote (cartões e
 * cerdas) numa grade de 1 u, de `lado` células com canto em (x0, z0); célula
 * sem fio fica `NaN`. Ler o fio não consulta o mundo.
 */
export function gradeDosFios(lote: LoteGrama, x0: number, z0: number, lado: number): Float32Array {
  const grade = new Float32Array(lado * lado).fill(Number.NaN);
  for (const [m, e] of [[lote.matrizesCartoes, lote.estiloCartoes], [lote.matrizesTufos, lote.estiloTufos]] as const) {
    if (!e) continue;
    for (let i = 0, j = 0; i < e.length; i += PASSO_ESTILO, j += 16) {
      const cx = Math.floor(m[j + 12] - x0), cz = Math.floor(m[j + 14] - z0);
      if (cx >= 0 && cz >= 0 && cx < lado && cz < lado) grade[cz * lado + cx] = e[i];
    }
  }
  return grade;
}

/** A altura média (m) dos fios de cada célula do lote (`lado`², a partir do canto), como se desenham: a das cerdas ou, sem elas, a dos cartões; 0 onde não há nenhum. */
export function alturaDosFios({ matrizesTufos, matrizesCartoes }: Pick<LoteGrama, 'matrizesTufos' | 'matrizesCartoes'>, x0: number, z0: number, lado: number): Float32Array {
  const cerdas = mediaDasAlturas(matrizesTufos, x0, z0, lado), cartoes = mediaDasAlturas(matrizesCartoes, x0, z0, lado);
  return cerdas.map((h, i) => h || cartoes[i]);
}
function mediaDasAlturas(m: Float32Array, x0: number, z0: number, lado: number): Float32Array {
  const soma = new Float32Array(lado * lado), fios = new Uint16Array(lado * lado);
  for (let j = 0; j < m.length; j += 16) {
    const cx = Math.floor(m[j + 12] - x0), cz = Math.floor(m[j + 14] - z0);
    if (cx < 0 || cz < 0 || cx >= lado || cz >= lado) continue;
    soma[cz * lado + cx] += Math.hypot(m[j + 4], m[j + 5], m[j + 6]);
    fios[cz * lado + cx]++;
  }
  return soma.map((s, i) => (fios[i] ? s / fios[i] : 0));
}

/** A mancha na célula de (x, z) ou, vazia ela, na célula com fio mais perto (até 2 u). */
export function quenteNaGrade(grade: Float32Array, x0: number, z0: number, lado: number, x: number, z: number): number | undefined {
  const cx = Math.floor(x - x0), cz = Math.floor(z - z0);
  for (let r = 0; r <= 2; r++) {
    for (let k = Math.max(0, cz - r); k <= Math.min(lado - 1, cz + r); k++) {
      for (let i = Math.max(0, cx - r); i <= Math.min(lado - 1, cx + r); i++) {
        const q = grade[k * lado + i];
        if (!Number.isNaN(q)) return q;
      }
    }
  }
  return undefined;
}

/** Células por unidade da `coberturaDosFios`, com quantos fios a célula está coberta (um só, na franja, não cobre) e o vão (células) entre fios que ainda é gramado. */
const COBRE_POR_U = 2;
const COBRE_FIOS = 2;
const COBRE_VAO = 2;

/** Que meias unidades do lote, com canto em (x0, z0), estão cobertas de grama (1): têm fios (cartões e cerdas) ou são um vão estreito entre fios. */
export function coberturaDosFios(lote: LoteGrama, x0: number, z0: number, lado: number): Uint8Array {
  const n = lado * COBRE_POR_U, grade = new Uint8Array(n * n);
  for (const m of [lote.matrizesCartoes, lote.matrizesTufos]) for (let j = 0; j < m.length; j += 16) {
    const cx = Math.floor((m[j + 12] - x0) * COBRE_POR_U), cz = Math.floor((m[j + 14] - z0) * COBRE_POR_U);
    if (cx >= 0 && cz >= 0 && cx < n && cz < n && grade[cz * n + cx] < COBRE_FIOS) grade[cz * n + cx]++;
  }
  const tem = (cx: number, cz: number): boolean => cx >= 0 && cz >= 0 && cx < n && cz < n && grade[cz * n + cx] >= COBRE_FIOS;
  /** Do outro lado da divisa o lote não se vê: vale como gramado, desde que haja fios deste lado. */
  const fora = (cx: number, cz: number): boolean => cx < 0 || cz < 0 || cx >= n || cz >= n;
  /** Há fios dos dois lados, neste rumo, com até `COBRE_VAO` células vazias no meio? */
  const entre = (cx: number, cz: number, dx: number, dz: number): boolean => {
    for (let a = 1; a <= COBRE_VAO; a++) for (let b = 1; a + b <= COBRE_VAO + 1; b++) {
      const ax = cx - a * dx, az = cz - a * dz, bx = cx + b * dx, bz = cz + b * dz;
      if (tem(ax, az) ? tem(bx, bz) || fora(bx, bz) : fora(ax, az) && tem(bx, bz)) return true;
    }
    return false;
  };
  return Uint8Array.from(grade, (_v, i) => {
    const cx = i % n, cz = (i - cx) / n;
    return tem(cx, cz) || entre(cx, cz, 1, 0) || entre(cx, cz, 0, 1) || entre(cx, cz, 1, 1) || entre(cx, cz, 1, -1) ? 1 : 0;
  });
}

/** O ponto (dentro do lote) está coberto de fios? */
export const cobertoDeFios = (grade: Uint8Array, x0: number, z0: number, lado: number, x: number, z: number): boolean =>
  grade[Math.floor((z - z0) * COBRE_POR_U) * lado * COBRE_POR_U + Math.floor((x - x0) * COBRE_POR_U)] > 0;

/** `estiloTerra(xz)`: clareira de terra, 0–1. */
export function estiloTerra(x: number, z: number, p: ParamsEstiloGrama): number {
  return faixaDaTerra(x, z, p, K_012);
}

/** LC10: quanto a clareira tira da grama, 0–1: nunca mais que `estiloTerra`, então só sobra lâmina na borda, nunca falta. */
export function estiloRala(x: number, z: number, p: ParamsEstiloGrama): number {
  return faixaDaTerra(x, z, p, K_RALA);
}

function faixaDaTerra(x: number, z: number, p: ParamsEstiloGrama, faixa: number): number {
  const e = f(p.terraEscala);
  const l = f(p.terraLimiar);
  const px = f(f(x * e) + K_317);
  const pz = f(f(z * e) + K_123);
  const n = f(
    f(estiloRuido(px, pz) * K_07) + f(estiloRuido(f(f(px * K_27) + K_33T), f(f(pz * K_27) + K_33T)) * K_03)
  );
  return smoothstep(l, f(f(l + faixa) - l), n);
}

/** `estiloSome`: 1 onde a clareira sorteia a instância para fora (`step(hash, terra)`). */
export function estiloSome(x: number, z: number, terra: number): 0 | 1 {
  const h = estiloHash(f(f(x * K_137) + K_51), f(f(z * K_137) + K_97));
  return terra < h ? 0 : 1;
}

/** Os números com que um lote foi estilizado batem com os de agora? */
export function mesmoEstilo(a: ParamsEstiloGrama | undefined, b: ParamsEstiloGrama): boolean {
  return !!a && a.manchaEscala === b.manchaEscala && a.terraEscala === b.terraEscala && a.terraLimiar === b.terraLimiar;
}

/** B115: quantos fios entre uma parada e a seguinte. */
export const FIOS_POR_PASSO = 512;

/**
 * Estilo de uma camada (cartões ou tufos): calcula (quente, terra, campo) na base de
 * cada instância e tira as de `some = 1`, mantendo a ordem das que ficam e
 * refazendo os cortes por balde. Devolve as matrizes e o estilo compactados.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* estilizarCamadaAosPoucos(
  matrizes: Float32Array, n: number, cortes: Uint32Array, p: ParamsEstiloGrama, salvos?: ReadonlySet<string>, cheio?: (x: number, z: number) => boolean, daBorda?: ReadonlyMap<number, number>,
): AosPoucos<{ matrizes: Float32Array; estilo: Float32Array; n: number; cortes: Uint32Array; sumiram: number }> {
  const fica = new Uint8Array(n);
  const q = new Float32Array(n);
  const t = new Float32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    if (i % FIOS_POR_PASSO === FIOS_POR_PASSO - 1) yield;
    // A base em float32 é a do buffer (o que o `instanceMatrix[3]` dá na GPU).
    const x = matrizes[i * 16 + 12];
    const z = matrizes[i * 16 + 14];
    const salvo = !!salvos?.has(`${x},${z}`) || !!cheio?.(x, z);
    const terra = salvo ? 0 : estiloTerra(x, z, p);
    // O fio solto e o painel já desfeito na margem da terra (`grama_borda`) são os que avançam por ela.
    if (terra > 0 && estiloSome(x, z, estiloRala(x, z, p)) && !daBorda?.has(chaveDoPe(x, z))) continue;
    fica[i] = 1;
    q[i] = estiloQuente(x, z, p);
    t[i] = terra;
    m++;
  }
  yield;
  const saida = m === n ? matrizes : new Float32Array(m * 16);
  const estilo = new Float32Array(m * PASSO_ESTILO);
  const novos = new Uint32Array(cortes.length);
  let j = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    while (b + 1 < cortes.length && cortes[b + 1] <= i) novos[++b] = j;
    if (!fica[i]) continue;
    if (saida !== matrizes) saida.set(matrizes.subarray(i * 16, i * 16 + 16), j * 16);
    estilo[j * PASSO_ESTILO] = q[i];
    estilo[j * PASSO_ESTILO + 1] = t[i];
    estilo[j * PASSO_ESTILO + 2] = estiloCampo(matrizes[i * 16 + 12], matrizes[i * 16 + 14]);
    j++;
  }
  while (b + 1 < cortes.length) novos[++b] = j;
  return { matrizes: saida, estilo, n: m, cortes: novos, sumiram: n - m };
}

/**
 * Estiliza o lote (cartões e tufos; flor e beira não leem o estilo). Muda o
 * lote no lugar e o devolve. `yMin`/`yMax` e a extensão por balde ficam como
 * vieram — calculadas com todas as instâncias (C7). Onde `cheio` diz sim não há clareira.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* estilizarLoteAosPoucos(lote: LoteGrama, p: ParamsEstiloGrama, cheio?: (x: number, z: number) => boolean): AosPoucos<LoteGrama> {
  const c = yield* estilizarCamadaAosPoucos(lote.matrizesCartoes, lote.cartoes, lote.baldes.cortesCartoes, p, lote.touceiras, cheio, lote.peNaLama);
  yield;
  const t = yield* estilizarCamadaAosPoucos(lote.matrizesTufos, lote.tufos, lote.baldes.cortesTufos, p, lote.touceiras, cheio, lote.peNaLama);
  lote.matrizesCartoes = c.matrizes;
  lote.cartoes = c.n;
  lote.baldes.cortesCartoes = c.cortes;
  lote.matrizesTufos = t.matrizes;
  lote.tufos = t.n;
  lote.baldes.cortesTufos = t.cortes;
  lote.estiloCartoes = c.estilo;
  lote.estiloTufos = t.estilo;
  lote.estiloDe = { manchaEscala: p.manchaEscala, terraEscala: p.terraEscala, terraLimiar: p.terraLimiar };
  lote.estiloSumiram = (lote.estiloSumiram ?? 0) + c.sumiram + t.sumiram;
  return lote;
}
