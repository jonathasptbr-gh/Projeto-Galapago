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
  /**
   * B45: velocidade relativa à água filtrada (u/s, vetor): andando, nadando ou
   * PARADO no rio (aí é a água passando, −correnteza); e a força da proa
   * (0..1), que acende com |rel| molhado, ande ou não.
   */
  relX: number; relZ: number;
  forcaProa: number;
  ok: boolean;
}

export function criarEsteira(): EstadoEsteira {
  return { x: 0, z: 0, tempo: 0, vx: 0, vz: 0, dirX: 0, dirZ: 1, velRel: 0, forcaV: 0, forcaAneis: 0, t0Aneis: 0, parado: false, fundo: 0,
    relX: 0, relZ: 0, forcaProa: 0, ok: false };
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
  // B45: a água passando pelo corpo (relativa), filtrada; a proa acende com ela.
  const relX = aproxima(e.relX, molhado ? ux : 0, dt, 0.2);
  const relZ = aproxima(e.relZ, molhado ? uz : 0, dt, 0.2);
  const alvoP = molhado ? suave(0.12, 0.9, u) : 0;
  const forcaProa = aproxima(e.forcaProa, alvoP, dt, alvoP > e.forcaProa ? 0.15 : 0.35);
  return { x: a.x, z: a.z, tempo: a.tempo, vx, vz, dirX, dirZ, velRel: anda ? Math.max(u, Math.hypot(vx, vz)) : 0,
    forcaV, forcaAneis, t0Aneis, parado, fundo, relX, relZ, forcaProa, ok: true };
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
// B45 (2026-12-17): o rastro refeito pelo comportamento real de esteiras.
//
// O R8 desenhava, no rio, anéis que se abriam em volta da pedra também para
// montante (a crista subia contra a corrente) e um V próprio no peito do
// animal, empilhado sobre o envelope dos epicentros (A5b), que já fazia o V e
// só estava fraco. Aqui:
//
// - **Obstáculo fixo (pedra, tronco):** no referencial do objeto o rio é uma
//   fonte parada numa correnteza U, e o padrão é ESTACIONÁRIO nele (o mesmo de
//   um barco a U em água parada, visto do barco):
//   · almofada rio acima: a água sobe ~U²/2g no peito do objeto e quebra em
//     espuma na face de montante (no tronco, ao longo da face inteira);
//   · ondas paradas em V: braços das pontas laterais abrindo rio abaixo com a
//     meia-abertura de Kelvin, asin(1/3) ≈ 19,5°, fechando no rápido (como a
//     esteira de barco rápido, Rabaud & Moisy 2013, ~Fr⁻¹, até ~12°); cristas
//     divergentes de λ = 2π·U²·cos²35°/g dentro de cada braço e transversais
//     de λ = 2πU²/g atrás, entre eles;
//   · esteira turbulenta rio abaixo: fios de espuma alongados na correnteza,
//     levados a 0,9 U, e redemoinhos alternados de von Kármán (Strouhal 0,2:
//     um a cada D/(0,2·U) s, espaçados 0,85·U·D/0,2 ≈ 4,25 D rio abaixo, as
//     duas fileiras a 0,28 desse espaço), levados a 0,85 U e se desfazendo.
//   Nenhuma crista se afasta para montante: tudo que é onda está parado no
//   objeto, e tudo que anda (espuma, redemoinhos) anda rio abaixo. Rio lento
//   (< ~0,35 u/s): quase sem V, só uma leve esteira. Lago: a linha de contato
//   e os anéis lentos de antes.
// - **O animal:** o envelope dos epicentros (A5b) no referencial da ÁGUA, agora
//   com c = |U|/3: o envelope de círculos que crescem a U/3 tem meia-abertura
//   asin(1/3) = 19,47°, o ângulo de Kelvin (a energia anda na velocidade de
//   grupo, metade da de fase). Cada epicentro deriva com a correnteza que
//   havia onde nasceu, então no rio o V, as ondas e os anéis descem com a
//   água. Por cima, no peito: a onda de proa (ferradura com espuma) e as
//   transversais de λ = 2πU²/g atrás, pela velocidade relativa à água.
// ---------------------------------------------------------------------------

/** Meia-abertura de Kelvin (rad): asin(1/3) ≈ 19,47°. */
export const KELVIN_MEIA_ABERTURA = Math.asin(1 / 3);
/** Razão c/U do epicentro (B45): o envelope abre no ângulo de Kelvin. */
export const RAZAO_KELVIN = 1 / 3;
/** g em u/s² (1 u ≈ 1 m). */
export const GRAVIDADE_AGUA = 9.8;
/** Teto da velocidade da onda do epicentro (u/s): galope na água rasa. */
export const ONDA_KELVIN_MAX = 1.2;

/** As três forças do obstáculo (0..1) pela velocidade do rio no objeto. */
export function forcasObstaculo(v: number): { almofada: number; v: number; esteira: number } {
  return { almofada: suave(0.08, 1, v), v: suave(0.3, 1.3, v), esteira: suave(0.05, 0.9, v) };
}

/** tan da meia-abertura do V do obstáculo: Kelvin (0,354) no rio comum, ~12° (0,21) no rápido. */
export function tanAberturaB45(v: number): number {
  return 0.354 + (0.21 - 0.354) * suave(0.6, 1.6, v);
}

/** λ das ondas transversais paradas (u): 2πU²/g, no intervalo que a tela mostra. */
export function lambdaTransversal(v: number): number {
  return Math.min(1.4, Math.max(0.3, (2 * Math.PI * v * v) / GRAVIDADE_AGUA));
}

/** λ das divergentes (u): 2π·U²·cos²(35°)/g ≈ 0,43·U². */
export function lambdaDivergente(v: number): number {
  return Math.min(0.9, Math.max(0.18, 0.43 * v * v));
}

/** Von Kármán: espaçamento rio abaixo `a` (≈ 4,25 D, St 0,2), entre fileiras `b` e a velocidade dos redemoinhos. */
export function ruaDeKarman(diametro: number, v: number): { a: number; b: number; uc: number } {
  const a = Math.min(5, Math.max(1.6, 4.25 * diametro));
  return { a, b: 0.28 * a, uc: 0.85 * v };
}

/** Geometria do obstáculo no referencial da correnteza (o mesmo cálculo do GLSL). */
export interface LocalObstaculo {
  /** Ao longo da correnteza a partir do centro (u). */
  s: number;
  /** Lateral (u), +n = esquerda de quem desce. */
  lat: number;
  /** Rio abaixo da silhueta do objeto, nessa faixa lateral (u). */
  sd: number;
  /** Distância à casca da cápsula (u). */
  d: number;
  /** 1 = a casca olha rio acima. */
  olha: number;
  /** Meia largura projetada (u). */
  meia: number;
  /** Linha do braço do V nesse sd (u de |lat|). */
  braco: number;
}

export function localObstaculo(x: number, z: number, c: Capsula, f: Correnteza): LocalObstaculo {
  const nx = -f.fz, nz = f.fx;
  const cx = (c.ax + c.bx) / 2, cz = (c.az + c.bz) / 2;
  const la = (c.ax - cx) * nx + (c.az - cz) * nz;
  const meia = Math.abs(la) + c.r;
  const s = (x - cx) * f.fx + (z - cz) * f.fz;
  const lat = (x - cx) * nx + (z - cz) * nz;
  // O ponto do segmento com esta lateral: a silhueta do tronco atravessado.
  const tq = Math.abs(la) > 1e-4 ? Math.min(1, Math.max(0, (lat - la) / (-2 * la))) : 0.5;
  const sSeg = (c.ax + (c.bx - c.ax) * tq - cx) * f.fx + (c.az + (c.bz - c.az) * tq - cz) * f.fz;
  const sd = s - sSeg - c.r * 0.6;
  const sx = c.bx - c.ax, sz = c.bz - c.az;
  const l2 = sx * sx + sz * sz;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / l2)) : 0;
  const px = x - c.ax - sx * t, pz = z - c.az - sz * t;
  const dq = Math.hypot(px, pz);
  const olha = dq > 1e-6 ? -(px * f.fx + pz * f.fz) / dq : 1;
  return { s, lat, sd, d: dq - c.r, olha, meia, braco: meia * 0.8 + Math.max(0, sd) * tanAberturaB45(f.v) };
}

/** O que o obstáculo B45 deixa num ponto (sem os ruídos: quebra = 1). */
export interface PontoObstaculoB45 {
  /** Altura relativa da almofada (0..1), rio acima. */
  almofada: number;
  /** Onda parada do V (−1..1, crista > 0). */
  ondaV: number;
  /** Onda transversal parada atrás (−1..1). */
  transversal: number;
  /** Peso da esteira turbulenta (0..1) e o redemoinho mais forte ali. */
  esteira: number;
  redemoinho: number;
  /** Espuma total sem ruído (0..1). */
  espuma: number;
}

/**
 * Espelho do GLSL `aguaObstaculoB45` sem os ruídos: o padrão de uma pedra ou
 * de um tronco na correnteza num ponto (x, z) e hora `tempo`. As ondas não
 * dependem do tempo (paradas no objeto); só os redemoinhos e os fios andam,
 * rio abaixo.
 */
export function obstaculoB45Em(x: number, z: number, c: Capsula, f: Correnteza, tempo = 0): PontoObstaculoB45 {
  const o = localObstaculo(x, z, c, f);
  const k = forcasObstaculo(f.v);
  const out: PontoObstaculoB45 = { almofada: 0, ondaV: 0, transversal: 0, esteira: 0, redemoinho: 0, espuma: 0 };
  // Almofada: só na face de montante, uma lombada de ~0,1–0,4 u que quebra na casca.
  const wP = 0.1 + 0.3 * k.almofada * Math.min(1, 0.5 + o.meia);
  const frente = suave(-0.25, 0.6, o.olha);
  if (o.d > -0.03) {
    const hq = Math.max(0, o.d) / wP;
    out.almofada = Math.exp(-hq * hq) * frente * k.almofada;
    const wF = 0.05 + 0.2 * k.almofada;
    out.espuma = Math.max(out.espuma, (1 - suave(0, wF, Math.max(0, o.d))) * frente * (0.3 + 0.7 * k.almofada));
  }
  // V parado: cristas divergentes dentro de cada braço.
  const lenV = Math.min(9, (1.5 + 6 * k.v) * (0.8 + o.meia));
  if (k.v > 0.01 && o.sd > -o.meia) {
    const lamD = lambdaDivergente(f.v);
    const e = Math.abs(o.lat) - o.braco;
    const nasce = suave(-o.meia * 0.6, 0.3, o.sd);
    const some = 1 - suave(0.4 * lenV, lenV, o.sd);
    const amp = k.v * nasce * some / Math.sqrt(1 + Math.max(0, o.sd) / (0.5 + o.meia));
    const env = e > 0 ? Math.exp(-((e / 0.07) ** 2)) : Math.exp(e / (1.4 * lamD));
    out.ondaV = Math.cos((2 * Math.PI * e) / lamD) * env * amp;
    const cr = Math.max(0, Math.cos((2 * Math.PI * e) / lamD));
    out.espuma = Math.max(out.espuma, cr ** 6 * env * amp * Math.exp(-Math.max(0, o.sd) / (0.8 + 2 * k.v)) * 0.8);
    const lamT = lambdaTransversal(f.v);
    const dentro = (1 - suave(o.braco * 0.55, o.braco * 0.9, Math.abs(o.lat))) * suave(0.2, 0.2 + lamT, o.sd);
    out.transversal = Math.cos((2 * Math.PI * o.sd) / lamT) * dentro * k.v * Math.exp(-Math.max(0, o.sd) / (2.5 * lamT + o.meia));
  }
  // Esteira turbulenta e von Kármán, rio abaixo.
  const lenE = Math.min(10, (2 + 7 * k.esteira) * (0.6 + o.meia));
  if (k.esteira > 0.01 && o.sd > -0.3 && o.sd < lenE) {
    const wk = o.meia * (0.85 + 0.3 * Math.sqrt(Math.max(0, o.sd)));
    const ql = o.lat / wk;
    const corpo = Math.exp(-ql * ql * 1.2);
    const cis = Math.exp(-((Math.abs(ql) - 0.9) ** 2) * 10) * Math.exp(-Math.max(0, o.sd) / (1 + 2.5 * k.esteira));
    const some = (1 - suave(0.35 * lenE, lenE, o.sd)) * suave(-0.3, 0.25, o.sd);
    out.esteira = Math.max(corpo * 0.6, cis) * some * (0.35 + 0.65 * k.esteira);
    for (const r of redemoinhosKarman(c, f, tempo)) {
      const rho = Math.hypot(o.sd - r.sd, o.lat - r.lat);
      if (rho < 1.6 * r.raio) out.redemoinho = Math.max(out.redemoinho, Math.exp(-((rho / r.raio) ** 2)) * r.vive * k.esteira);
    }
    out.espuma = Math.max(out.espuma, out.esteira, out.redemoinho * 0.7);
  }
  return out;
}

/** Os redemoinhos de von Kármán vivos atrás do objeto na hora `tempo` (sd, lat, raio, vida). */
export function redemoinhosKarman(c: Capsula, f: Correnteza, tempo: number): { sd: number; lat: number; raio: number; vive: number; lado: number }[] {
  const nx = -f.fz, nz = f.fx;
  const cx = (c.ax + c.bx) / 2, cz = (c.az + c.bz) / 2;
  const meia = Math.abs((c.ax - cx) * nx + (c.az - cz) * nz) + c.r;
  const D = 2 * meia;
  const k = forcasObstaculo(f.v).esteira;
  if (k <= 0.01) return [];
  const lenE = Math.min(10, (2 + 7 * k) * (0.6 + meia));
  const { a, b, uc } = ruaDeKarman(D, f.v);
  const out: { sd: number; lat: number; raio: number; vive: number; lado: number }[] = [];
  const j0 = Math.ceil((0.4 * D - uc * tempo) / (0.5 * a));
  for (let j = j0; ; j++) {
    const sj = j * 0.5 * a + uc * tempo;
    if (sj > lenE) break;
    const lado = (((j % 2) + 2) % 2) < 0.5 ? 1 : -1;
    const vive = Math.exp(-sj / (0.6 * lenE)) * suave(0.4 * D, 0.4 * D + 0.6, sj);
    out.push({ sd: sj, lat: lado * 0.5 * b, raio: 0.3 * Math.min(D, 2) + 0.06 * sj, vive, lado });
  }
  return out;
}

// ---------------------------------------------------------------------------
// B45b: o objeto meio afundado. O padrão nasce da SEÇÃO do objeto na linha
// d'água, não da pegada no chão: a pedra 3/4 dentro d'água corta a superfície
// num círculo menor que ela; o tronco inclinado, numa elipse curta onde o
// cilindro atravessa o nível. A força cai conforme o objeto afunda; inteiro
// abaixo da água, só um leve "boil" (a água subindo por cima), sem anel nem V.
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
  return 1 - suave(0, 0.25 + 0.5 * altura, laminaPorCima);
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
 * AG1b: espelho (sem ruído nem tempo) do contorno do ANTIGO com o CONTORNO NA
 * LINHA D'ÁGUA ligado (`agua_contorno_linha`), na seção `c` do objeto na
 * linha d'água: a distância à casca (`d0`), a linha de contato,
 * exp(−(d0/0,05)²), e o teto dos anéis (0,45 × a força, até 0,9 u da casca).
 * A espuma e o anel nascem só aqui: fora da seção não há contorno.
 */
export function contornoAntigoEm(x: number, z: number, c: Capsula, forca = 1): { d0: number; contato: number; aneis: number } {
  const sx = c.bx - c.ax, sz = c.bz - c.az;
  const l2 = sx * sx + sz * sz;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / l2)) : 0;
  const d0 = Math.hypot(x - c.ax - sx * t, z - c.az - sz * t) - c.r;
  const aneis = d0 >= 0 && d0 <= 0.9 ? 0.45 * Math.max(0, Math.min(1, forca)) * (1 - d0 / 0.9) ** 2 : 0;
  return { d0, contato: Math.exp(-((d0 / 0.05) ** 2)), aneis };
}

/**
 * Espelho do GLSL `aguaFervuraB45` sem ruído: o "boil" de um objeto inteiro
 * abaixo da água — a superfície sobe numa lombada larga e lisa, um pouco rio
 * abaixo do objeto (0,3–0,8 r pela correnteza), sem anel nem V. Só na água que
 * corre (some abaixo de ~0,05 u/s). Devolve a altura relativa (0..1).
 */
export function fervuraEm(x: number, z: number, c: Capsula, f: Correnteza, fervura: number): number {
  const kv = suave(0.05, 0.5, f.v);
  if (kv <= 0 || fervura <= 0) return 0;
  const sh = c.r * (0.3 + 0.5 * suave(0.2, 1.2, f.v));
  const sx = c.bx - c.ax, sz = c.bz - c.az;
  const l2 = sx * sx + sz * sz;
  const px0 = x - f.fx * sh - c.ax, pz0 = z - f.fz * sh - c.az;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, (px0 * sx + pz0 * sz) / l2)) : 0;
  const dq = Math.hypot(px0 - sx * t, pz0 - sz * t);
  const rb = 1.3 * c.r + 0.15;
  return Math.exp(-((dq / rb) ** 2)) * fervura * kv;
}

/**
 * B45b: ganho da onda do animal pela correnteza onde o epicentro nasceu
 * (|c|, u/s). No rio a onda vive menos (é levada e se espalha) e disputa com
 * os riscos claros da correnteza; o ganho a devolve ao contraste do lago.
 */
export function ganhoRioEpicentro(cv: number): number {
  return 1 + 0.9 * suave(0.1, 0.8, cv);
}

/** Vida (s) do epicentro do animal no B45 pela correnteza onde nasceu. */
export function vidaEpicentroB45(cv: number): number {
  return 3.6 / (1 + 0.3 * cv);
}

/**
 * Espelho da onda de um epicentro do animal no B45 (sem ruído): a crista do
 * círculo de raio 0,18 + c·idade (c = min(1,2; |U|/3)), centrado onde nasceu
 * MAIS a deriva da correnteza que havia ali (cx, cz)·idade, pesada perto da
 * tangência radial·Û = c/|U| (o envelope de Kelvin).
 */
export function ondaEpicentroB45(
  x: number, z: number,
  e: { x: number; z: number; t0: number; forca: number; dx: number; dz: number; cx?: number; cz?: number },
  tempo: number,
): number {
  const idade = tempo - e.t0;
  const cv = Math.hypot(e.cx ?? 0, e.cz ?? 0);
  const vidaMax = vidaEpicentroB45(cv);
  if (idade < 0 || idade >= vidaMax) return 0;
  const vida = 1 - idade / vidaMax;
  const rx = x - (e.cx ?? 0) * idade - e.x, rz = z - (e.cz ?? 0) * idade - e.z;
  const d = Math.hypot(rx, rz);
  const vRel = Math.hypot(e.dx, e.dz);
  const andou = vRel > 0.1;
  const c = andou ? Math.min(ONDA_KELVIN_MAX, vRel * RAZAO_KELVIN) : 0.65;
  const raio = 0.18 + c * idade;
  const largura = 0.07 + 0.03 * idade;
  const faixa = (d - raio) / largura;
  let angular = 1;
  if (andou && d > 1e-6) {
    const ab = 0.34 + 0.2 * Math.exp(-idade / 0.22);
    const tg = ((rx * e.dx + rz * e.dz) / (d * vRel) - c / vRel) / ab;
    angular = Math.exp(-tg * tg);
  }
  return Math.exp(-faixa * faixa) * angular * vida ** 1.5 * e.forca * ganhoRioEpicentro(cv) / (1 + raio * 0.35);
}

/**
 * Onda de proa do animal (B45): crista em ferradura em volta do peito, `u` à
 * frente da proa e `lat` ao lado (u, no referencial da água); abre para trás no
 * ângulo de Kelvin. Devolve a distância (u) à crista.
 */
export function distanciaProa(u: number, lat: number, velRel: number): number {
  const rb = 0.16 + 0.06 * Math.min(velRel, 2);
  return u > 0 ? Math.hypot(u, lat) - rb : Math.abs(lat) - (rb - u * Math.tan(KELVIN_MEIA_ABERTURA));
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

/**
 * B45: a proa do animal no referencial da água — onde fica o vértice (o peito,
 * na frente da água que passa: 0,18 u de lado, 0,45 u de frente), a direção
 * (unitária, a do movimento relativo) e a força. Nula em seco ou sem água
 * passando.
 */
export function proaAnimal(e: EstadoEsteira, olharX: number, olharZ: number):
  { x: number; z: number; dirX: number; dirZ: number; forca: number; velRel: number } | null {
  const u = Math.hypot(e.relX, e.relZ);
  if (!e.ok || u < 1e-3 || e.forcaProa < 0.01) return null;
  const dx = e.relX / u, dz = e.relZ / u;
  const ol = Math.hypot(olharX, olharZ) || 1;
  const frente = 0.18 + 0.27 * Math.abs((olharX * dx + olharZ * dz) / ol);
  return { x: e.x + dx * frente, z: e.z + dz * frente, dirX: dx, dirZ: dz, forca: e.forcaProa * e.fundo, velRel: u };
}
