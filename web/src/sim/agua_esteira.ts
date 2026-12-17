/**
 * ESTEIRA NA ÁGUA DO RIO (R8, conceito fechado com o operador em 2026-12-17) —
 * lógica pura, sem `three`, DOM nem sorteio.
 *
 * - **Pedra e tronco no rio:** um V de esteira rio abaixo, preso ao objeto e
 *   alinhado pela correnteza NO OBJETO (não a do fragmento), com uma faixa de
 *   espuma branca na frente, onde a água bate; mais forte no rio rápido.
 * - **O animal na água:** andando ou nadando, um V atrás; parado, anéis que se
 *   abrem.
 *
 * Por que o efeito antigo (A5/A8c) ficava torto: cada fragmento usava a SUA
 * correnteza (o atributo `fluxoAgua` interpolado na malha). A pedra e a base
 * do tronco ficam na beira, onde o N2 zera a velocidade; com velocidade zero
 * `fluxoVisual` devolve direção (0, 0) e o shader caía no padrão (0, 1): o
 * rastro apontava para +Z do mundo, girando de um fragmento para o outro
 * conforme a interpolação. E o tronco era um CÍRCULO em volta da raiz (a
 * origem da malha, na margem), não o tronco que entra no rio.
 *
 * Aqui: a correnteza é amostrada uma vez por objeto (no chunk, junto com a
 * lista) e vai ao shader como uniform; o tronco é uma cápsula (raiz → ponta).
 * `esteiraEm` é o ESPELHO em TypeScript do GLSL `aguaEsteiraV` de
 * `agua_relevo_view.ts`: os testes provam a forma por ele (mudou um, muda o
 * outro).
 */

/** Uma cápsula na água: segmento (ax, az) → (bx, bz) de raio `r`. */
export interface Capsula {
  ax: number; az: number; bx: number; bz: number; r: number;
}

/** Correnteza no objeto: direção unitária (fx, fz) e velocidade (u/s). */
export interface Correnteza {
  fx: number; fz: number; v: number;
}

const suave = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Força do V pela velocidade do rio: 0 no lago e no remanso, 1 na corredeira.
 * A raiz deixa o rio comum (0,3–0,8 u/s, onde moram as pedras da beira) já
 * visível; o rápido ainda ganha mais.
 */
export function forcaEsteira(v: number): number {
  return Math.sqrt(suave(0.05, 1.2, v));
}

/** Tangente do meio-ângulo do V: abre mais no rio lento, fecha no rápido. */
export function aberturaEsteira(k: number): number {
  return 0.42 + (0.3 - 0.42) * k;
}

/** Comprimento (u) dos braços do V, rio abaixo. */
export function comprimentoEsteira(k: number, meiaLargura: number): number {
  return Math.min(8, (1.6 + 4.4 * k) * (1 + 0.6 * meiaLargura));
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

/** O que o V deixa num ponto: espuma 0..1 e inclinação (gx, gz) da superfície. */
export interface PontoEsteira {
  espuma: number;
  /** Só a faixa da frente (onde a água bate). */
  frente: number;
  /** Só os braços do V. */
  bracos: number;
  gx: number; gz: number;
}

/**
 * Espelho do GLSL `aguaEsteiraV` sem os ruídos (quebra = 1): a forma do V num
 * ponto (x, z). `k` é a força (0..1), `tempo` só anda as cristas.
 */
export function esteiraEm(x: number, z: number, c: Capsula, f: Correnteza, k: number, tempo = 0): PontoEsteira {
  const nx = -f.fz, nz = f.fx;
  const cx = (c.ax + c.bx) / 2, cz = (c.az + c.bz) / 2;
  // Ponto mais perto no segmento e distância à casca.
  const sx = c.bx - c.ax, sz = c.bz - c.az;
  const l2 = sx * sx + sz * sz;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / l2)) : 0;
  const qx = c.ax + sx * t, qz = c.az + sz * t;
  const dq = Math.hypot(x - qx, z - qz);
  const d = dq - c.r;
  // Frente: a normal da casca olhando rio acima.
  const olha = dq > 1e-6 ? -((x - qx) * f.fx + (z - qz) * f.fz) / dq : 1;
  const w = 0.07 + 0.22 * k;
  const faixa = d < -0.03 ? 0 : 1 - suave(0, w, Math.max(0, d));
  const frente = faixa * suave(-0.35, 0.55, olha) * (0.35 + 0.65 * k);
  // Braços: das pontas laterais do objeto, abrindo rio abaixo.
  const hA = Math.abs((c.ax - cx) * nx + (c.az - cz) * nz);
  const meia = hA + c.r;
  const traseira = Math.abs((c.ax - cx) * f.fx + (c.az - cz) * f.fz) + c.r * 0.5;
  const s = (x - cx) * f.fx + (z - cz) * f.fz - traseira;
  const lat = (x - cx) * nx + (z - cz) * nz;
  const tg = aberturaEsteira(k);
  const L = meia * 0.85 + Math.max(0, s) * tg;
  const len = comprimentoEsteira(k, meia);
  const wA = 0.09 + 0.045 * Math.max(0, s);
  const qa = (Math.abs(lat) - L) / wA;
  const nasce = suave(-meia - 0.2, 0.2, s);
  const some = 1 - suave(0.35 * len, len, s);
  const braco = Math.exp(-qa * qa) * nasce * some;
  const bracos = braco * k / (1 + 0.1 * Math.max(0, s));
  // Inclinação: cruzando o braço (derivada da gaussiana) e as cristas
  // transversais paradas dentro do V (onda estacionária atrás do objeto).
  const sinal = lat >= 0 ? 1 : -1;
  const dBraco = -2 * qa / wA * braco * k * 0.008;
  let gx = nx * sinal * dBraco, gz = nz * sinal * dBraco;
  const lambda = Math.min(1, Math.max(0.35, (2 * Math.PI * f.v * f.v) / 9.8));
  const dentro = s > 0 ? (1 - suave(L - wA, L + wA, Math.abs(lat))) * some : 0;
  const crista = Math.cos((s / lambda) * 2 * Math.PI - tempo * 0.6) * dentro * k * 0.02;
  gx += f.fx * crista; gz += f.fz * crista;
  return { espuma: Math.max(frente * 0.95, bracos * 0.9), frente, bracos, gx, gz };
}

// ---------------------------------------------------------------------------
// O animal: V andando ou nadando, anéis parado.
// ---------------------------------------------------------------------------

/** Profundidade (u) a partir da qual o corpo marca a água (a mesma do A5b). */
export const PROF_ESTEIRA = 0.03;
/** Velocidade (u/s, deslocamento real) acima da qual o animal "anda". */
export const ANDA_ESTEIRA = 0.15;
/** Período (s) entre dois anéis do animal parado. */
export const PERIODO_ANEIS = 1.1;
/** Frente do corpo (u): o vértice do V fica no peito. */
export const FRENTE_ESTEIRA = 0.45;

export interface AmostraEsteira {
  x: number; z: number; tempo: number;
  profundidade: number;
  /** Correnteza visual no ponto (vetor, u/s). */
  correnteX: number; correnteZ: number;
  /** Para onde o corpo olha (unitário ou não). */
  olharX: number; olharZ: number;
  noAr?: boolean;
}

export interface EstadoEsteira {
  x: number; z: number; tempo: number;
  /** Velocidade filtrada do deslocamento real (u/s). */
  vx: number; vz: number;
  /** Direção do V (unitária): para onde o animal vai, em relação à água. */
  dirX: number; dirZ: number;
  /** Velocidade relativa à água (u/s). */
  velRel: number;
  /** 0..1: o V acende andando e apaga parado. */
  forcaV: number;
  /** 0..1: os anéis acendem parado. */
  forcaAneis: number;
  /** Hora em que o animal parou (os anéis nascem dali, no relógio da água). */
  t0Aneis: number;
  /** Parado e molhado no último passo. */
  parado: boolean;
  /** Peso pela profundidade (vau raso marca menos). */
  fundo: number;
  ok: boolean;
}

export function criarEsteira(): EstadoEsteira {
  return { x: 0, z: 0, tempo: 0, vx: 0, vz: 0, dirX: 0, dirZ: 1, velRel: 0, forcaV: 0, forcaAneis: 0, t0Aneis: 0, parado: false, fundo: 0, ok: false };
}

const aproxima = (atual: number, alvo: number, dt: number, tau: number): number =>
  atual + (alvo - atual) * (1 - Math.exp(-dt / tau));

/**
 * Um passo do estado da esteira do animal. Puro: devolve um estado novo.
 * Teleporte (> 3 u num passo), relógio que volta ou pausa longa recomeçam.
 */
export function avancarEsteira(e: EstadoEsteira, a: AmostraEsteira): EstadoEsteira {
  const dt = a.tempo - e.tempo;
  const salto = Math.hypot(a.x - e.x, a.z - e.z);
  if (!e.ok || !(dt > 0) || dt > 0.5 || salto > 3) {
    const o = Math.hypot(a.olharX, a.olharZ);
    return { ...criarEsteira(), x: a.x, z: a.z, tempo: a.tempo, ok: true,
      dirX: o > 1e-6 ? a.olharX / o : 0, dirZ: o > 1e-6 ? a.olharZ / o : 1, t0Aneis: a.tempo };
  }
  const vx = aproxima(e.vx, (a.x - e.x) / dt, dt, 0.12);
  const vz = aproxima(e.vz, (a.z - e.z) / dt, dt, 0.12);
  const anda = Math.hypot(vx, vz) > ANDA_ESTEIRA;
  const molhado = a.profundidade >= PROF_ESTEIRA && !a.noAr;
  // Em relação à água: parado no rio a água passa por ele, mas o conceito
  // pede anéis parado; o V só anda com o animal.
  const ux = vx - a.correnteX, uz = vz - a.correnteZ;
  const u = Math.hypot(ux, uz);
  let dirX = e.dirX, dirZ = e.dirZ;
  if (anda) {
    // Pela água quando ela conta (contra a corrente), senão pelo passo.
    const [tx, tz, tl] = u > 0.1 ? [ux, uz, u] : [vx, vz, Math.hypot(vx, vz)];
    dirX = aproxima(e.dirX, tx / tl, dt, 0.18);
    dirZ = aproxima(e.dirZ, tz / tl, dt, 0.18);
    const l = Math.hypot(dirX, dirZ);
    if (l > 1e-6) { dirX /= l; dirZ /= l; } else { dirX = tx / tl; dirZ = tz / tl; }
  }
  const alvoV = molhado && anda ? 1 : 0;
  const alvoA = molhado && !anda ? 1 : 0;
  const forcaV = aproxima(e.forcaV, alvoV, dt, alvoV > e.forcaV ? 0.15 : 0.4);
  const forcaAneis = aproxima(e.forcaAneis, alvoA, dt, alvoA > e.forcaAneis ? 0.2 : 0.25);
  // Parou agora: o anel 0 nasce do corpo nesta hora.
  const parado = alvoA > 0;
  const t0Aneis = parado && !e.parado ? a.tempo : e.t0Aneis;
  const fundo = molhado ? 0.55 + 0.45 * suave(PROF_ESTEIRA, 0.2, a.profundidade) : e.fundo;
  return { x: a.x, z: a.z, tempo: a.tempo, vx, vz, dirX, dirZ, velRel: anda ? Math.max(u, Math.hypot(vx, vz)) : 0,
    forcaV, forcaAneis, t0Aneis, parado, fundo, ok: true };
}

/** Força do V do animal (0..1) pelo estado: forte já a passo, mais a galope/nado rápido. */
export function forcaVAnimal(e: EstadoEsteira): number {
  return e.forcaV * e.fundo * (0.7 + 0.3 * suave(0.3, 1.6, e.velRel));
}

/**
 * Espelho do anel do animal parado no shader: o anel `i` (0, 1, 2) tem idade
 * `mod(t − t0, P) + i·P` e raio 0,35 + 0,55·idade; devolve a intensidade da
 * crista a `d` u do corpo.
 */
export function anelAnimal(d: number, t: number, t0: number): number {
  let m = 0;
  const fase = ((t - t0) % PERIODO_ANEIS + PERIODO_ANEIS) % PERIODO_ANEIS;
  for (let i = 0; i < 3; i++) {
    const idade = fase + i * PERIODO_ANEIS;
    if (t - t0 < idade) continue;
    const raio = 0.35 + 0.55 * idade;
    const w = 0.06 + 0.03 * idade;
    const q = (d - raio) / w;
    const vida = 1 - idade / (3 * PERIODO_ANEIS);
    m = Math.max(m, Math.exp(-q * q) * vida * vida);
  }
  return m;
}

// ---------------------------------------------------------------------------
// Botão de teste: levar o lobo a um trecho de rio com pedra.
// ---------------------------------------------------------------------------

/** O que o botão lê de cada obstáculo da janela. */
export interface ObstaculoComCorrente {
  cap?: Capsula;
  corr?: Correnteza;
  pedra?: boolean;
}

/**
 * A pedra no rio mais rápido da lista (tronco só se não houver pedra);
 * `null` se nenhum objeto da janela está em água corrente (v ≥ 0,35 u/s).
 */
export function pedraNoRio<T extends ObstaculoComCorrente>(lista: readonly T[]): T | null {
  let melhor: T | null = null;
  let nota = 0;
  for (const o of lista) {
    const v = o.corr?.v ?? 0;
    if (!o.cap || v < 0.35) continue;
    const n = v + (o.pedra ? 10 : 0);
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
