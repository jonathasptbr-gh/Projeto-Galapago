/**
 * CAIXAS REAIS DOS BALDES DA GRAMA (L2.1/C7, 2026-12-15).
 *
 * A folga fixa de 1,5 u em volta do balde não cobre tudo: o cartão grande da
 * beira d'água (até ~0,9 u da base) com o vento, a passagem e a trilha por
 * cima passa dela (medido: até ~0,6 u para fora). Aqui sai, por balde e por
 * camada, o alcance REAL da forma em repouso: a matriz de cada instância
 * aplicada aos vértices da sua geometria (no junco, o segundo plano
 * decodificado do canal b, como o shader faz). A vista soma a escala do
 * estilo (`uGramaLargura`/`uGramaAltura`) e a folga dinâmica (vento,
 * passagem, trilha, cheia e, com ele vivo, o sopro do pulo), que não são da
 * instância.
 *
 * Por eixo `a` (x, y, z), 6 números: o mínimo e o máximo da posição da
 * instância (`t`), da parte que vem das colunas x e z locais (`h`, escala
 * horizontal do estilo) e da parte da coluna y local (`y`, escala de
 * altura). `h` e `y` incluem 0 (a forma que encolhe — clareira, neve, flor
 * fora da estação — fica dentro). Puro: roda no Worker e no caminho síncrono.
 */
import { PAR_ALTURA, PAR_DESLOCA, TUFO_AFINA } from './mapa/beira_plantas';

/** Números por balde e camada em `BaldesGrama.extensao`. */
export const EXTENSAO_POR_BALDE = 18;
/** Ordem das camadas em `extensao`: cartões, tufos, flores, beira. */
export const CAMADAS_EXTENSAO = 4;

// --- formas (as posições das geometrias da `grama_view` saem daqui) ---------

/** Inclinação do cartão do carpete (rad): deita ~18°, cobre melhor de cima. */
export const CARTAO_INCLINA = 0.32;
/** Lâminas por tufo de cerda: um leque de 120° fecha a silhueta dos 4 lados. */
export const LAMINAS_CERDA = 3;
/** Altura relativa de cada lâmina do leque (a mais alta chega a 1). */
export const CERDA_ALTURA: readonly number[] = [0.84, 1.0, 0.9];
/** Largura relativa da base de cada lâmina (a ponta afila em todas). */
export const CERDA_LARGURA: readonly number[] = [1.0, 0.82, 1.12];
/**
 * Ponta de cada lâmina, em unidades de MUNDO: `x`/`z` são a VERGA (a curva).
 * As três apontam para lados diferentes — é o que tira a cara de "estrela de
 * triângulos retos" que o operador recusou.
 */
export const CERDA_PONTA: ReadonlyArray<readonly [number, number]> = [
  [0.05, 0.022],
  [-0.03, 0.046],
  [0.01, -0.058],
];
/** Base de cada lâmina dentro do tufo: elas não nascem do mesmo ponto. */
export const CERDA_BASE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.012, -0.008],
  [-0.009, 0.011],
];
/** Altura relativa da linha do meio (o "joelho" da curva). */
export const CERDA_MEIO = 0.48;
/**
 * Quanto da verga o "joelho" já andou, em fração da ponta. `0,23 ≈ 0,48²`: é a
 * curva de uma folha que nasce reta e verga cada vez mais para a ponta. Com a
 * fração LINEAR (0,48) a lâmina sairia reta, só inclinada — era um triângulo
 * reto com outro nome, e é o que o operador recusou.
 */
export const CERDA_CURVA = 0.23;

/** Os 8 vértices do cartão do carpete (geometria unitária: dois quadrados cruzados), x,y,z seguidos. */
export function pontosCartao(): number[] {
  const c = Math.cos(CARTAO_INCLINA);
  const s = Math.sin(CARTAO_INCLINA);
  const m = 0.5;
  return [-m, 0, 0, m, 0, 0, m, c, -s, -m, c, -s, 0, 0, -m, 0, 0, m, s, c, m, s, c, -m];
}

/**
 * A lâmina `i` do tufo: o lado (`ux`, `uz`), a meia-largura da base e do meio,
 * e os 5 pontos (base esquerda e direita, meio esquerdo e direito, ponta).
 */
export function laminaDaCerda(i: number, largura: number): { ux: number; uz: number; meia: number; meiaMeio: number; pontos: number[] } {
  const h = CERDA_ALTURA[i];
  const meia = Math.max(0.008, largura) * 0.5 * CERDA_LARGURA[i];
  const [px, pz] = CERDA_PONTA[i];
  const [bx, bz] = CERDA_BASE[i];
  // Cada lâmina vira o seu plano: giro de 120° + um degrau, para o leque não
  // ficar perfeitamente simétrico.
  const yaw = (i * Math.PI * 2) / LAMINAS_CERDA + 0.22 * (i - 1);
  const ux = Math.cos(yaw);
  const uz = Math.sin(yaw);
  const meioX = bx + px * CERDA_CURVA;
  const meioZ = bz + pz * CERDA_CURVA;
  const meiaMeio = meia * 0.62;
  const pontos = [
    bx - meia * ux, 0, bz - meia * uz,
    bx + meia * ux, 0, bz + meia * uz,
    meioX - meiaMeio * ux, CERDA_MEIO * h, meioZ - meiaMeio * uz,
    meioX + meiaMeio * ux, CERDA_MEIO * h, meioZ + meiaMeio * uz,
    bx + px, h, bz + pz,
  ];
  return { ux, uz, meia, meiaMeio, pontos };
}

/** Os 15 pontos do tufo de cerdas, x,y,z seguidos. */
export function pontosCerdas(largura: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < LAMINAS_CERDA; i++) out.push(...laminaDaCerda(i, largura).pontos);
  return out;
}

/**
 * Os cantos da flor: o cabinho fino (y de 0 a 0,99), a flor vista de lado
 * (y de 1,02 a 1,36) e, R17, o cartão deitado das pétalas (y = 1,4).
 */
export function pontosFlor(): number[] {
  const haste = 0.012;
  const r = 0.2;
  const c = 0.34;
  return [
    -haste, 0, 0, haste, 0, 0, haste, 0.99, 0, -haste, 0.99, 0,
    -r, 1.02, 0, r, 1.02, 0, r, 1.36, 0, -r, 1.36, 0,
    -c, 1.4, -c, c, 1.4, -c, c, 1.4, c, -c, 1.4, c,
  ];
}

/** Os 8 vértices do cartão da beira (dois quadrados verticais cruzados). */
export function pontosBeira(): number[] {
  const m = 0.5;
  return [-m, 0, 0, m, 0, 0, m, 1, 0, -m, 1, 0, 0, 0, -m, 0, 0, m, 0, 1, m, 0, 1, -m];
}

/**
 * A forma em repouso de UM cartão da beira, como o shader a monta
 * (`BEIRA_VERTICE_CODIGO`): junco com o 2º plano do canal b (deslocado até
 * `PAR_DESLOCA` e até `PAR_ALTURA[1]` de altura), plano deitado (nenúfar,
 * agrião, folhas), o par cruzado da ciperácea ou os dois tufos da moita (R62).
 * O tufo pode estar virado para qualquer lado: entram os cantos da caixa de tudo o que ele pode
 * ocupar, e `esbelto` (largura ÷ altura da instância, `esbeltezDaBeira`) dá o
 * tamanho dele na vertical. Escreve em `out` e devolve quantos pontos.
 */
export function pontosDaBeira(col: number, b: number, esbelto: number, out: Float64Array): number {
  const m = 0.5;
  let n = 0;
  const pt = (x: number, y: number, z: number): void => {
    out[n * 3] = x;
    out[n * 3 + 1] = y;
    out[n * 3 + 2] = z;
    n++;
  };
  const tufo = col > 5.5;
  /** O tufo de centro (x, z) à altura `alt` da instância, em qualquer giro da câmera. */
  const caixaDoTufo = (x: number, alt: number, z: number): void => {
    const r = Math.SQRT1_2 * (TUFO_AFINA[0] - (TUFO_AFINA[1] * alt) / esbelto);
    for (const s of [-1, 1]) {
      pt(x - r, alt + s * r * esbelto, z + s * r);
      pt(x + r, alt - s * r * esbelto, z + s * r);
    }
  };
  if (col < 0.5 || tufo) {
    if (tufo) caixaDoTufo(0, 1, 0);
    else { pt(-m, 0, 0); pt(m, 0, 0); pt(m, 1, 0); pt(-m, 1, 0); }
    let k = Math.floor(b + 0.5) - 1;
    const parX = k - 32 * Math.floor(k / 32);
    k = Math.floor(k / 32 + 0.001);
    const parZ = k - 32 * Math.floor(k / 32);
    k = Math.floor(k / 32 + 0.001);
    const parA = (k - 64 * Math.floor(k / 64)) * ((2 * Math.PI) / 64);
    const parH = Math.floor(k / 64 + 0.001) % 32;
    if (parH >= 0.5) {
      const lx = parX * ((2 * PAR_DESLOCA) / 31) - PAR_DESLOCA;
      const lz = parZ * ((2 * PAR_DESLOCA) / 31) - PAR_DESLOCA;
      const alt = PAR_ALTURA[0] + (parH - 1) * ((PAR_ALTURA[1] - PAR_ALTURA[0]) / 30);
      const c = Math.cos(parA), s = Math.sin(parA);
      if (tufo) caixaDoTufo(lx, alt, lz);
      else for (const pz of [-m, m]) for (const py of [0, 1]) pt(lx + pz * c, py * alt, lz + pz * s);
    }
    return n;
  }
  if (col >= 1.5) {
    // Deitado: o quadrado em x vira o plano xz; o de z colapsa na base.
    pt(-m, 0, m); pt(m, 0, m); pt(m, 0, -m); pt(-m, 0, -m);
    return n;
  }
  const p = pontosBeira();
  for (let i = 0; i < 8; i++) pt(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  return n;
}

/** A largura sobre a altura da instância `i` da beira (`pontosDaBeira`). */
export const esbeltezDaBeira = (m: ArrayLike<number>, i: number): number => Math.hypot(m[i * 16], m[i * 16 + 2]) / m[i * 16 + 5];

// --- alcance ------------------------------------------------------------------

/** Zera os `nb` baldes de uma camada a partir de `base` (antes de acumular). */
function iniciar(out: Float32Array, base: number, nb: number): void {
  for (let b = 0; b < nb; b++) {
    const o = base + b * EXTENSAO_POR_BALDE;
    for (let a = 0; a < 3; a++) {
      out[o + a * 6] = Infinity;
      out[o + a * 6 + 1] = -Infinity;
      for (let j = 2; j < 6; j++) out[o + a * 6 + j] = 0;
    }
  }
}

/** Soma a instância `i` (pontos `pts`, `np` deles) no balde que começa em `o`. */
function acumular(out: Float32Array, o: number, m: Float32Array, i: number, pts: ArrayLike<number>, np: number): void {
  const k = i * 16;
  for (let a = 0; a < 3; a++) {
    const t = m[k + 12 + a];
    const e = o + a * 6;
    if (t < out[e]) out[e] = t;
    if (t > out[e + 1]) out[e + 1] = t;
    const mx = m[k + a], my = m[k + 4 + a], mz = m[k + 8 + a];
    let h0 = out[e + 2], h1 = out[e + 3], y0 = out[e + 4], y1 = out[e + 5];
    for (let p = 0; p < np; p++) {
      const h = mx * pts[p * 3] + mz * pts[p * 3 + 2];
      const y = my * pts[p * 3 + 1];
      if (h < h0) h0 = h;
      if (h > h1) h1 = h;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    out[e + 2] = h0; out[e + 3] = h1; out[e + 4] = y0; out[e + 5] = y1;
  }
}

/** Balde vazio: zeros (a vista não cria malha para ele). */
function fechar(out: Float32Array, base: number, nb: number): void {
  for (let b = 0; b < nb; b++) {
    const o = base + b * EXTENSAO_POR_BALDE;
    if (out[o] > out[o + 1]) for (let j = 0; j < EXTENSAO_POR_BALDE; j++) out[o + j] = 0;
  }
}

/**
 * O alcance de uma camada de forma fixa (cartões, tufos, flores) em cada
 * balde de `cortes`, escrito em `out` a partir de `base`.
 */
export function extensaoDaCamada(
  out: Float32Array,
  base: number,
  matrizes: Float32Array,
  cortes: Uint32Array,
  pontos: readonly number[],
): void {
  const nb = cortes.length - 1;
  iniciar(out, base, nb);
  const np = pontos.length / 3;
  for (let b = 0; b < nb; b++) {
    const o = base + b * EXTENSAO_POR_BALDE;
    for (let i = cortes[b]; i < cortes[b + 1]; i++) acumular(out, o, matrizes, i, pontos, np);
  }
  fechar(out, base, nb);
}

/** O mesmo para a beira: a forma de cada cartão sai do `tons` (tipo e canal b). */
export function extensaoDaBeira(
  out: Float32Array,
  base: number,
  matrizes: Float32Array,
  tons: Float32Array,
  cortes: Uint32Array,
): void {
  const nb = cortes.length - 1;
  iniciar(out, base, nb);
  const pts = new Float64Array(8 * 3);
  for (let b = 0; b < nb; b++) {
    const o = base + b * EXTENSAO_POR_BALDE;
    for (let i = cortes[b]; i < cortes[b + 1]; i++) {
      const np = pontosDaBeira(tons[i * 3], tons[i * 3 + 2], esbeltezDaBeira(matrizes, i), pts);
      acumular(out, o, matrizes, i, pts, np);
    }
  }
  fechar(out, base, nb);
}
