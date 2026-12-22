/**
 * OBSTÁCULOS NA ÁGUA — lógica pura, sem `three`, DOM nem sorteio.
 *
 * A pedra e o tronco como cápsula (raiz → ponta) com a correnteza amostrada
 * uma vez por objeto (`correntezaNoObstaculo`), a seção deles na linha d'água
 * (`secaoPedra`, `secaoTronco`), o espelho do contorno do AG1b
 * (`contornoAntigoEm`) e os pontos dos botões de teste (pedra, tronco e nado).
 * O RASTRO NA ÁGUA desenhado é o ANTIGO (`agua_relevo_view`).
 */
import { clamp01, smoothstep } from './rng';

/** Uma cápsula na água: segmento (ax, az) → (bx, bz) de raio `r`. */
export interface Capsula {
  ax: number; az: number; bx: number; bz: number; r: number;
}

/** Correnteza no objeto: direção unitária (fx, fz) e velocidade (u/s). */
export interface Correnteza {
  fx: number; fz: number; v: number;
}

/**
 * Amostra a correnteza num obstáculo: a mais rápida entre o centro, os pontos
 * ao longo do tronco e uma volta em torno da pedra (a pedra da beira tem a
 * velocidade zero do N2 no centro; o lado do rio é o que corre).
 */
export function correntezaNoObstaculo(
  c: Capsula, fluxoEm: (x: number, z: number) => readonly number[] | null,
): Correnteza {
  const pts: [number, number][] = [];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) pts.push([c.ax + (c.bx - c.ax) * t, c.az + (c.bz - c.az) * t]);
  const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) pts.push([mx + dx * c.r * 1.4, mz + dz * c.r * 1.4]);
  let melhor: Correnteza = { fx: 0, fz: 0, v: 0 };
  for (const [x, z] of pts) {
    const f = fluxoEm(x, z);
    if (!f || !(f[2] > melhor.v)) continue;
    const l = Math.hypot(f[0], f[1]);
    if (l < 1e-6) continue;
    melhor = { fx: f[0] / l, fz: f[1] / l, v: f[2] };
  }
  return melhor;
}

// ---------------------------------------------------------------------------
// B45b: o objeto meio afundado. A SEÇÃO do objeto na linha d'água, não a
// pegada no chão: a pedra 3/4 dentro d'água corta a superfície num círculo
// menor que ela; o tronco inclinado, numa elipse curta onde o cilindro
// atravessa o nível. A força cai conforme o objeto afunda; inteiro abaixo da
// água, a fervura (a lâmina por cima dele).
// ---------------------------------------------------------------------------

/** Altura da malha da pedra (u) na escala 1 (`Rochas_*`: y de −0,06 a 0,78). */
export const ALTURA_PEDRA = 0.78;

/** A seção do objeto na linha d'água: a cápsula cortada, a força (0..1) e a fervura do submerso (0..1). */
export interface SecaoNaAgua {
  cap: Capsula;
  forca: number;
  fervura: number;
}

const escalarCapsula = (c: Capsula, q: number): Capsula => {
  const cx = (c.ax + c.bx) / 2, cz = (c.az + c.bz) / 2;
  return { ax: cx + (c.ax - cx) * q, az: cz + (c.az - cz) * q, bx: cx + (c.bx - cx) * q, bz: cz + (c.bz - cz) * q, r: c.r * q };
};

/** Fervura de um objeto inteiro abaixo da água, pela lâmina por cima dele (u); 0 a ~0,25 + 0,5·altura. */
export function fervuraSubmersa(laminaPorCima: number, altura: number): number {
  return 1 - smoothstep(0, 0.25 + 0.5 * altura, laminaPorCima);
}

/**
 * Pedra: meio elipsoide de altura `altura` com a base em `base` (y) e a
 * pegada `cap`. Na linha d'água (nível − base = h) o corte encolhe por
 * √(1 − (h/H)²) — a esfera de raio R corta √(R² − (nível − centro)²) — e a
 * força cai por √(1 − h/H) (a parte de fora). Base acima da água (pedra na
 * beira, o chão já seco): o pé dela inteiro. Submersa: a fervura, numa
 * mancha de 0,8 da pegada; funda demais, `null`.
 */
export function secaoPedra(cap: Capsula, base: number, altura: number, nivel: number): SecaoNaAgua | null {
  const h = nivel - base;
  if (!(altura > 0) || h <= 0) return { cap, forca: 1, fervura: 0 };
  if (h >= altura) {
    const fervura = fervuraSubmersa(h - altura, altura);
    return fervura > 0.01 ? { cap: escalarCapsula(cap, 0.8), forca: 0, fervura } : null;
  }
  const q = Math.sqrt(1 - (h / altura) ** 2);
  return { cap: escalarCapsula(cap, q), forca: Math.sqrt(1 - h / altura), fervura: 0 };
}

/**
 * Tronco caído: cilindro de raio `raio` deitado sobre a base `base` na raiz
 * (`cap.a`), descendo `inclina` rad para a ponta (`cap.b`, já no comprimento
 * horizontal). Na linha d'água ele corta onde |nível − eixo| < raio: do ponto
 * em que o fundo toca a água ao ponto em que o topo afunda, com a meia largura
 * √(raio² − (nível − eixo)²), cheia onde o eixo cruza o nível. A cápsula vai
 * só nesse trecho (a raiz em terra e a ponta afundada saem). Todo acima da
 * água (ponte): `null`. Todo abaixo: a fervura ao longo dele.
 */
export function secaoTronco(cap: Capsula, base: number, raio: number, inclina: number, nivel: number): SecaoNaAgua | null {
  const sx = cap.bx - cap.ax, sz = cap.bz - cap.az;
  const L = Math.hypot(sx, sz);
  if (!(raio > 0) || L < 1e-6) return { cap, forca: 1, fervura: 0 };
  const ux = sx / L, uz = sz / L;
  const tg = Math.tan(Math.max(0, inclina));
  // Altura acima da água do fundo e do topo na raiz; descem d·tg ao longo.
  const fundo0 = base - nivel, topo0 = base + 2 * raio - nivel;
  if (topo0 <= 0) {
    const fervura = fervuraSubmersa(-topo0, 2 * raio);
    return fervura > 0.01 ? { cap: { ...cap, r: raio * 0.8 }, forca: 0, fervura } : null;
  }
  if (fundo0 - L * tg >= 0) return null;
  const d0 = fundo0 > 0 ? (tg > 1e-6 ? fundo0 / tg : L) : 0;
  const d1 = tg > 1e-6 ? Math.min(L, topo0 / tg) : L;
  const dm = Math.min(d1, Math.max(d0, tg > 1e-6 ? (fundo0 + raio) / tg : 0));
  const eixo = fundo0 + raio - dm * tg;
  const r = Math.max(0.04, Math.sqrt(Math.max(0, raio * raio - eixo * eixo)));
  // As pontas da elipse de corte (não as cortadas pela raiz ou pela ponta) recuam um raio: a tampa da cápsula fecha nelas.
  let s0 = d0 + (d0 > 0 ? r : 0), s1 = d1 - (d1 < L ? r : 0);
  if (s0 > s1) s0 = s1 = (d0 + d1) / 2;
  // Raiz já molhada: a força pela parte de fora no ponto mais alto da seção.
  const forca = Math.min(1, Math.sqrt(Math.max(0, topo0 - d0 * tg) / raio));
  return {
    cap: { ax: cap.ax + ux * s0, az: cap.az + uz * s0, bx: cap.ax + ux * s1, bz: cap.az + uz * s1, r },
    forca, fervura: 0,
  };
}

/**
 * AG1b: o contorno do ANTIGO com o CONTORNO NA LINHA D'ÁGUA ligado. Espelho do
 * GLSL de `LACO_ANTIGO_LINHA` (`agua_contorno_linha`), sem ruído nem tempo, na seção `c` do objeto na
 * linha d'água: a distância à casca (`d0`), a linha de contato,
 * exp(−(d0/0,05)²), e o teto dos anéis (0,45 × a força, até 0,9 u da casca).
 * A espuma e o anel nascem só aqui: fora da seção não há contorno.
 * @soTeste cópia em TS da conta do shader; `tests/glsl_agua.test.ts` a compara com ele.
 */
export function contornoAntigoEm(x: number, z: number, c: Capsula, forca = 1): { d0: number; contato: number; aneis: number } {
  const sx = c.bx - c.ax, sz = c.bz - c.az;
  const l2 = sx * sx + sz * sz;
  const t = l2 > 1e-9 ? clamp01(((x - c.ax) * sx + (z - c.az) * sz) / l2) : 0;
  const d0 = Math.hypot(x - c.ax - sx * t, z - c.az - sz * t) - c.r;
  const aneis = d0 >= 0 && d0 <= 0.9 ? 0.45 * clamp01(forca) * (1 - d0 / 0.9) ** 2 : 0;
  return { d0, contato: Math.exp(-((d0 / 0.05) ** 2)), aneis };
}

// ---------------------------------------------------------------------------
// Botões de teste: levar o lobo a um trecho de rio com pedra, a um tronco
// deitado na água ou a nadar no rio e na água parada.
// ---------------------------------------------------------------------------

/** O que o botão lê de cada obstáculo da janela. */
export interface ObstaculoComCorrente {
  cap?: Capsula;
  corr?: Correnteza;
  pedra?: boolean;
  /** B45b: inteira abaixo da água (só o "boil", sem V): o botão a deixa por último. */
  fervura?: number;
  /** B45b: a parte de fora d'água (0..1; ausente = 1). */
  forca?: number;
}

/** O que `encontroRioLago` lê da água fixa num ponto (`aguaFixaEm`). */
export interface AguaTipo { tipo: 'lago' | 'rio'; turvo?: number }

/** CB5: a água turva de pântano mais perto de (cx, cz), até `raio`, numa grade de `passo` u. */
export function pantanoPerto(
  aguaEm: (x: number, z: number) => AguaTipo | null, cx: number, cz: number, raio = 600, passo = 6,
): [number, number] | null {
  const n = Math.round(raio / passo);
  for (let anel = 0; anel <= n; anel++) {
    for (let j = -anel; j <= anel; j++) {
      for (let i = -anel; i <= anel; i += Math.abs(j) === anel ? 1 : 2 * anel) {
        const x = cx + i * passo, z = cz + j * passo;
        if ((aguaEm(x, z)?.turvo ?? 0) > 0.9) return [x, z];
      }
    }
  }
  return null;
}

/**
 * AG1b: o encontro de riacho com lago mais perto de (cx, cz), até `raio`:
 * numa grade de `passo` u, o ponto de lago a até `perto` u de um de rio (o
 * lago claro vence o turvo do pântano). Devolve o ponto do lago (onde o lobo
 * fica) e o do rio; `null` se não há encontro.
 */
export function encontroRioLago(
  aguaEm: (x: number, z: number) => AguaTipo | null, cx: number, cz: number, raio = 120, passo = 2, perto = 4,
): { lago: [number, number]; rio: [number, number] } | null {
  const n = Math.round(raio / passo), lado = 2 * n + 1;
  const rio = new Uint8Array(lado * lado);
  const lagos: [number, number, number][] = [];
  for (let j = 0; j < lado; j++) {
    for (let i = 0; i < lado; i++) {
      const a = aguaEm(cx + (i - n) * passo, cz + (j - n) * passo);
      if (!a) continue;
      if (a.tipo === 'rio') rio[j * lado + i] = 1;
      else lagos.push([i, j, a.turvo ?? 0]);
    }
  }
  const k = Math.floor(perto / passo);
  let melhor: { lago: [number, number]; rio: [number, number] } | null = null, nota = Infinity;
  for (const [i, j, turvo] of lagos) {
    const d = Math.hypot(i - n, j - n) * passo + (turvo > 0.3 ? 1000 : 0);
    if (d >= nota) continue;
    for (let dj = -k; dj <= k && nota !== d; dj++) {
      for (let di = -k; di <= k; di++) {
        const ri = i + di, rj = j + dj;
        if (ri < 0 || rj < 0 || ri >= lado || rj >= lado || !rio[rj * lado + ri] || Math.hypot(di, dj) * passo > perto) continue;
        nota = d;
        melhor = { lago: [cx + (i - n) * passo, cz + (j - n) * passo], rio: [cx + (ri - n) * passo, cz + (rj - n) * passo] };
        break;
      }
    }
  }
  return melhor;
}

/** AG1b: a fundura da pedra que os lugares do TELEPORTE procuram. */
export type FunduraPedra = 'meia' | 'submersa';

/**
 * AG1b: a pedra da janela na fundura pedida — `meia`: a seção na linha
 * d'água bem menor que a pedra (força 0,2–0,8, a mais perto de 0,5);
 * `submersa`: inteira abaixo da água (a mais rasa, com a maior fervura).
 * Com `aberta`, a de céu aberto vence a de baixo da copa. `null`: nenhuma.
 */
export function pedraPorFundura<T extends ObstaculoComCorrente>(
  lista: readonly T[], fundura: FunduraPedra, aberta?: (x: number, z: number) => boolean,
): T | null {
  let melhor: T | null = null;
  let nota = -Infinity;
  for (const o of lista) {
    if (!o.cap || !o.pedra) continue;
    const forca = o.forca ?? 1, fervura = o.fervura ?? 0;
    let n: number;
    if (fundura === 'meia') {
      if (fervura > 0 || forca < 0.2 || forca > 0.8) continue;
      n = 1 - Math.abs(forca - 0.5);
    } else {
      if (!(fervura > 0)) continue;
      n = fervura;
    }
    if (aberta && aberta((o.cap.ax + o.cap.bx) / 2, (o.cap.az + o.cap.bz) / 2)) n += 10;
    if (n > nota) { nota = n; melhor = o; }
  }
  return melhor;
}

/**
 * A pedra no rio mais rápido da lista (tronco só se não houver pedra);
 * `null` se nenhum objeto da janela está em água corrente (v ≥ 0,35 u/s).
 */
export function pedraNoRio<T extends ObstaculoComCorrente>(
  lista: readonly T[], molhado?: (x: number, z: number) => boolean, aberta?: (x: number, z: number) => boolean,
): T | null {
  let melhor: T | null = null;
  let nota = -Infinity;
  for (const o of lista) {
    const v = o.corr?.v ?? 0;
    if (!o.cap || v < 0.35) continue;
    // B45b: com `aberta`, a pedra sob copa (salgueiro na semente 42) perde
    // para qualquer uma a céu aberto: o centro e o V rio abaixo sem copa.
    let ceu = 0;
    if (aberta) {
      const mx = (o.cap.ax + o.cap.bx) / 2, mz = (o.cap.az + o.cap.bz) / 2;
      const f = o.corr ?? { fx: 0, fz: 1, v: 0 };
      for (const s of [0, 1.5, 3]) ceu += aberta(mx + f.fx * s, mz + f.fz * s) ? 1 : 0;
    }
    // B45: com `molhado`, conta a água em volta (8 pontos a r + 0,5 u): a
    // pedra da beira com o rio de um lado só mostra metade do padrão.
    let agua = 0;
    if (molhado) {
      const mx = (o.cap.ax + o.cap.bx) / 2, mz = (o.cap.az + o.cap.bz) / 2;
      for (let k = 0; k < 8; k++) agua += molhado(mx + Math.cos(k * Math.PI / 4) * (o.cap.r + 0.5), mz + Math.sin(k * Math.PI / 4) * (o.cap.r + 0.5)) ? 1 : 0;
    }
    const n = v + (o.pedra ? 10 : 0) + agua * 0.5 + ceu * 20 - ((o.fervura ?? 0) > 0 ? 100 : 0);
    if (n > nota) { nota = n; melhor = o; }
  }
  return melhor;
}

/**
 * Onde pôr o lobo para ver o V: ao lado do objeto, um pouco rio acima, em
 * ordem de preferência (os dois lados e mais longe). O `main` fica com o
 * primeiro ponto de água rasa.
 */
export function pontosPertoDaPedra(o: ObstaculoComCorrente): [number, number][] {
  const c = o.cap!, f = o.corr ?? { fx: 0, fz: 1, v: 0 };
  const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
  const nx = -f.fz, nz = f.fx;
  const meia = Math.abs((c.ax - mx) * nx + (c.az - mz) * nz) + c.r;
  const out: [number, number][] = [];
  for (const longe of [1.2, 2, 3]) {
    for (const lado of [1, -1]) {
      const l = (meia + longe) * lado;
      out.push([mx + nx * l - f.fx * 0.6, mz + nz * l - f.fz * 0.6]);
    }
  }
  out.push([mx - f.fx * (meia + 1.5), mz - f.fz * (meia + 1.5)]);
  return out;
}

/**
 * B45: o tronco deitado na água: o de mais comprimento molhado (`molhado`,
 * nove pontos da raiz à ponta; sem ele, todos contam) e, nele, o rio mais
 * rápido. Com `molhado`, um terço do tronco na água vence; sem nenhum assim,
 * o mais molhado; nenhum ponto molhado, nenhum.
 */
export function troncoNaAgua<T extends ObstaculoComCorrente>(
  lista: readonly T[], molhado?: (x: number, z: number) => boolean,
): T | null {
  let melhor: T | null = null;
  let nota = -1;
  for (const o of lista) {
    const c = o.cap;
    if (!c || o.pedra) continue;
    let n = 9;
    if (molhado) {
      n = 0;
      for (let i = 0; i < 9; i++) if (molhado(c.ax + (c.bx - c.ax) * i / 8, c.az + (c.bz - c.az) * i / 8)) n++;
      if (n < 1) continue;
    }
    // Um terço na água vale mais que qualquer rio; abaixo disso, o mais molhado.
    const v = n / 9 + (n >= 3 ? 1 : 0) + 0.5 * Math.min(1.2, o.corr?.v ?? 0) * (n >= 3 ? 1 : 0.1);
    if (v > nota) { nota = v; melhor = o; }
  }
  return melhor;
}

/** Água num ponto, só o que a rota de nado lê. */
export interface AguaNado { prof: number; v: number; fx: number; fz: number }

/** Profundidade mínima (u) em todo o trecho do nado e a do ponto de partida. */
export const NADO_PROF_TRECHO = 0.22;
export const NADO_PROF_INICIO = 0.3;

/**
 * B45: um trecho reto de nado perto de (x, z): no rio (`rio`, v ≥ 0,45 u/s,
 * de preferência rio acima, onde a água passa mais rápido pelo animal) ou na
 * água parada (v ≤ 0,08). Procura o ponto de partida mais perto (passo de 1 u
 * até `raio`) e, nele, o rumo (16) com o trecho molhado mais longo até
 * `comprimento` u (amostras a cada 0,5 u, todas ≥ 0,22 u de fundo e na mesma
 * classe de água). `null` se não houver trecho de pelo menos 3 u.
 */
export function rotaDeNado(
  aguaEm: (x: number, z: number) => AguaNado | null, x: number, z: number, rio: boolean,
  raio = 40, comprimento = 8,
): { de: [number, number]; para: [number, number]; v: number } | null {
  const classe = (a: AguaNado | null, prof: number): boolean =>
    !!a && a.prof >= prof && (rio ? a.v >= 0.45 : a.v <= 0.08);
  const cand: [number, number, number][] = [];
  for (let dz = -raio; dz <= raio; dz += 1) for (let dx = -raio; dx <= raio; dx += 1) {
    const d = Math.hypot(dx, dz);
    if (d <= raio) cand.push([x + dx, z + dz, d]);
  }
  cand.sort((a, b) => a[2] - b[2]);
  let testados = 0;
  let melhor: { de: [number, number]; para: [number, number]; nota: number; v: number } | null = null;
  for (const [px, pz] of cand) {
    const a0 = aguaEm(px, pz);
    if (!classe(a0, NADO_PROF_INICIO)) continue;
    // Os 60 primeiros pontos molhados (os mais perto): o melhor trecho entre eles.
    if (++testados > 60) break;
    for (let k = 0; k < 16; k++) {
      const ang = (k * Math.PI) / 8;
      const ux = Math.cos(ang), uz = Math.sin(ang);
      let len = 0;
      for (let t = 0.5; t <= comprimento + 1e-9; t += 0.5) {
        if (!classe(aguaEm(px + ux * t, pz + uz * t), NADO_PROF_TRECHO)) break;
        len = t;
      }
      if (len < 3) continue;
      // Rio acima conta mais (a água passa mais rápido pelo animal); depois o comprimento.
      const contra = rio && a0 ? -(ux * a0.fx + uz * a0.fz) : 0;
      const nota = len * (1 + contra);
      if (!melhor || nota > melhor.nota) melhor = { de: [px, pz], para: [px + ux * len, pz + uz * len], nota, v: a0!.v };
    }
  }
  return melhor && { de: melhor.de, para: melhor.para, v: melhor.v };
}
