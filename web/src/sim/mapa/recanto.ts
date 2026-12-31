/**
 * E6h, ENSAIO (só neste ramo): o recanto posto num lugar que a regra de `ensaio-recanto/regra.ts` achou.
 * Da semente e do lugar saem, por sorteio da célula: o anel de árvores e moitas com uma entrada só, o
 * canteiro de comida e a toca (o chão que ela molda, a grama que ela tira e a que cresce em cima).
 * Lógica pura; o lugar das duas imagens está em `RECANTOS`, no papel do que o mundo sortearia.
 */
import { hash2 } from './ruido';
import { clamp, distAoSegmento, smoothstep } from '../rng';
import { FORMAS_DE_TOCA, telhadoDaToca, type FormaToca } from '../toca_malha';
import type { EspecieF1 } from './flora_f1';
import type { Especie } from './vegetacao';

export interface Toca { x: number; z: number; /** Para onde a boca olha: (sen, cos). */ giro: number; forma: FormaToca; /** A altura (u) do piso. */ piso: number }
export interface Recanto {
  semente: number; tipo: 'vale' | 'clareira';
  x: number; z: number;
  /** Raio (u) do miolo, sem árvore nem moita, e a largura do anel que o fecha. */
  raio: number; anel: number;
  /** Rumo (rad, de x para z) da entrada e meia largura (rad) dela. */
  entrada: number; vao: number;
  /** Quanto do anel tem árvore e moita (0..1): no vale quem fecha é o barranco. */
  cheio: number;
  toca: Toca;
  /** Canteiro de morango: centro e raio. */
  canteiro: { x: number; z: number; raio: number };
}

const FORMA = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_TOCA as FormaToca | undefined;
const forma = (padrao: FormaToca): FormaToca => (FORMA && FORMAS_DE_TOCA.includes(FORMA) ? FORMA : padrao);

/** `VITE_TOCA=sem`: o jogo de hoje, para a comparação e o custo. */
export const RECANTOS: readonly Recanto[] = (FORMA as string) === 'sem' ? [] : [
  { semente: 222732, tipo: 'vale', x: -343.4, z: 184, raio: 6, anel: 5, entrada: Math.PI / 2, vao: 0.6, cheio: 0.35,
    toca: { x: -341.7, z: 183.4, giro: -Math.PI / 2, forma: forma('barranco'), piso: Number.NaN }, canteiro: { x: -343.5, z: 180.9, raio: 1.25 } },
  { semente: 183137, tipo: 'clareira', x: -272, z: 321.3, raio: 7, anel: 4.6, entrada: 2.15, vao: 0.3, cheio: 1,
    toca: { x: -275.6, z: 318.7, giro: Math.PI / 5, forma: forma('raizes'), piso: Number.NaN }, canteiro: { x: -271.7, z: 323, raio: 1.25 } },
];

export const recantoDe = (semente: number): Recanto | null => RECANTOS.find((r) => r.semente === semente) ?? null;
/** O recanto a até `folga` u do ponto. */
const perto = (x: number, z: number, folga: number, semente?: number): Recanto | null =>
  RECANTOS.find((r) => (semente === undefined || r.semente === semente) && Math.hypot(x - r.x, z - r.z) < r.raio + r.anel + folga) ?? null;

/** O ponto no espaço da toca: x de lado, z para fora da boca. */
export function naToca(t: Toca, x: number, z: number): [number, number] {
  const dx = x - t.x, dz = z - t.z, s = Math.sin(t.giro), c = Math.cos(t.giro);
  return [dx * c - dz * s, dx * s + dz * c];
}
export function daToca(t: Toca, lx: number, lz: number): [number, number] {
  const s = Math.sin(t.giro), c = Math.cos(t.giro);
  return [t.x + lx * c + lz * s, t.z - lx * s + lz * c];
}

// --- o chão ------------------------------------------------------------------

/** O morrinho da toca (u): o alto, e de onde a onde ele desce. */
const MORRO = { alto: 0.95, de: 2.2, ate: 4.2 } as const;
/** O vão (u) escavado: meia largura, fundo e o pedaço plano diante da boca. */
const VAO = { meia: 1.05, fundo: 1.9, fora: 0.7 } as const;

/**
 * A toca molda o chão: um morrinho em ferradura que encosta no barranco (ou se ergue no plano) e, no meio
 * dele, um vão plano na altura do chão diante da boca. `chao` é a altura sem a toca.
 */
export function comToca(h: number, x: number, z: number, semente: number, chao: (x: number, z: number) => number): number {
  const r = recantoDe(semente);
  if (!r) return h;
  const t = r.toca, [lx, lz] = naToca(t, x, z);
  if (Math.hypot(lx, lz) > MORRO.ate + 3) return h;
  if (Number.isNaN(t.piso)) t.piso = chao(...daToca(t, 0, 0.9)) + 0.05;
  const longe = Math.hypot(lx, 0.9 * (lz + 1.1));
  // Sobe o que está baixo e desbasta a encosta até 1 u mais alta; o barranco alto fica como está.
  const falta = t.piso + MORRO.alto - h;
  let y = h + falta * (falta < 0 ? 1 - smoothstep(0.9, 1.7, -falta) : 1) * (1 - smoothstep(MORRO.de, MORRO.ate, longe)) * (1 - smoothstep(-0.7, 0.35, lz));
  // O vão: plano, da parede do fundo até um passo fora da boca; dali em diante volta ao chão de antes.
  const lado = 1 - smoothstep(VAO.meia, VAO.meia + 0.35 + 0.5 * smoothstep(-0.4, 0.6, lz), Math.abs(lx));
  const ao = smoothstep(-VAO.fundo - 0.3, -VAO.fundo, lz) * (1 - smoothstep(VAO.fora, VAO.fora + 1.5, lz));
  y += (t.piso - y) * lado * ao;
  return y;
}

// --- a grama -----------------------------------------------------------------

/** A toca tira a grama do vão e do pedaço pisado diante da boca. */
export function tocaTira(x: number, z: number, folga = 0): boolean {
  const r = perto(x, z, 2);
  if (!r) return false;
  const c = r.canteiro;
  if (Math.hypot(x - c.x, z - c.z) < c.raio * (0.8 + 0.12 * Math.sin(4 * Math.atan2(z - c.z, x - c.x))) + folga) return true;
  const [lx, lz] = naToca(r.toca, x, z), meia = lz > 0 ? 0.85 - 0.35 * lz : 1.25;
  return lz > -2.3 && lz < 0.85 + folga && Math.abs(lx) < meia + folga + 0.1 * Math.sin(5 * lz + 3 * lx);
}

interface Solto { x: number; y: number; z: number; giro: number; tombo: number; tam: number }
/** Os tufos e os cartões da grama do lugar em cima da toca. */
export function gramaDaToca(t: Toca): { tufos: Solto[]; cartoes: Array<Solto & { alto: number }> } {
  const tufos: Solto[] = [], cartoes: Array<Solto & { alto: number }> = [];
  for (const p of telhadoDaToca(t.forma)) {
    const [x, z] = daToca(t, p.p[0], p.p[2]), s = Math.sin(t.giro), c = Math.cos(t.giro);
    const nx = p.n[0] * c + p.n[2] * s, nz = -p.n[0] * s + p.n[2] * c;
    const solto = { x, y: t.piso + p.p[1], z, giro: Math.atan2(nx, nz) + (p.cartao ? 0 : 6.28 * hash2(Math.floor(x * 32), Math.floor(z * 32), 911)), tombo: 0.6 * Math.acos(clamp(p.n[1], -1, 1)), tam: p.tam };
    if (p.cartao) cartoes.push({ ...solto, alto: p.alto });
    else tufos.push(solto);
  }
  return { tufos, cartoes };
}

// --- as plantas --------------------------------------------------------------

const S = 60413;
const angulo = (r: Recanto, x: number, z: number): number => Math.abs(((Math.atan2(z - r.z, x - r.x) - r.entrada + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

/** O chão da toca e da frente dela: ali não nasce planta, pedra nem tronco caído nenhum. */
export function naPlantaDaToca(x: number, z: number, semente: number): boolean {
  const r = perto(x, z, 6, semente);
  if (!r) return false;
  const [lx, lz] = naToca(r.toca, x, z);
  return lz < 1.6 && Math.hypot(lx, 0.8 * (lz + 0.9)) < 2.1;
}

/** O miolo, a entrada e a frente da toca ficam livres de árvore e de moita. */
export function recantoLimpa(x: number, z: number, semente: number, folga = 0): boolean {
  const r = perto(x, z, 6, semente);
  if (!r) return false;
  const d = Math.hypot(x - r.x, z - r.z), [lx, lz] = naToca(r.toca, x, z);
  if (Math.hypot(lx, 0.8 * (lz + 0.9)) < 2 + folga || (lz > -0.6 && lz < 3.5 && Math.abs(lx) < 2.1 + folga)) return true;
  if (r.tipo === 'vale') {
    // No vale o miolo é o fundo dele, diante da toca; as árvores da encosta e da beira ficam.
    const [fx, fz] = daToca(r.toca, 0, 5.5);
    return distAoSegmento(x, z, r.toca.x, r.toca.z, fx, fz) < 2.6 + folga;
  }
  return d < r.raio + folga || (d < r.raio + r.anel + 4 && angulo(r, x, z) < r.vao);
}

export interface ArvoreDoRecanto { x: number; z: number; especie: Especie; especieF1?: EspecieF1; faixa: number; porte: number; sorte: number; largura?: number }
/** Um ponto do anel que o chão aceita: seco, sem parede. */
type Serve = (x: number, z: number, daAgua: number) => boolean;

/** O anel de árvores: altas atrás da toca e dos lados, fruteiras e pequenas na frente dela, para se ver dentro. */
export function arvoresDoRecanto(semente: number, serve: Serve): ArvoreDoRecanto[] {
  const r = recantoDe(semente);
  if (!r) return [];
  const out: ArvoreDoRecanto[] = [], rumoDaToca = Math.atan2(r.toca.z - r.z, r.toca.x - r.x);
  const n = Math.round((2 * Math.PI * (r.raio + 2.5)) / 2.7);
  for (const fila of [0, 1]) for (let k = 0; k < n; k++) {
    const h = (q: number): number => hash2(k, fila, S + q + semente), a = ((k + 0.5 * fila + 0.5 * (h(0) - 0.5)) / n) * 2 * Math.PI, d = r.raio + 1.9 + 2.5 * fila + 0.9 * h(1);
    if (h(2) >= r.cheio) continue;
    const x = r.x + d * Math.cos(a), z = r.z + d * Math.sin(a);
    if (angulo(r, x, z) < r.vao + 0.12 || recantoLimpa(x, z, semente, 0.8) || !serve(x, z, 1.2)) continue;
    const atras = Math.cos(a - rumoDaToca), alta = atras > 0.1;
    out.push(alta
      ? { x, z, ...(h(3) < 0.55 ? { especie: 'tilia' as const } : { especie: 'mata' as const, especieF1: 'carvalho' as const }), faixa: 2, porte: 0.85 + 0.3 * h(4), sorte: h(5) }
      : { x, z, ...(h(3) < 0.4 ? { especie: 'mata' as const, especieF1: 'cerejeira' as const } : { especie: 'arvoreta' as const }), faixa: 1, porte: 0.6 + 0.25 * h(4), sorte: h(5) });
  }
  // A árvore velha em cujas raízes ela dorme.
  if (r.toca.forma === 'raizes') {
    const [x, z] = daToca(r.toca, 0.1, -2.95);
    out.push({ x, z, especie: 'mata', especieF1: 'carvalho', faixa: 4, porte: 1.6, largura: 3, sorte: 0.4 });
  }
  return out;
}

/** As moitas do anel: duas filas cerradas por dentro das árvores, com a entrada aberta. */
export function moitasDoRecanto(semente: number, serve: Serve): Array<{ x: number; z: number; escala: number; giro: number }> {
  const r = recantoDe(semente);
  if (!r) return [];
  const out: Array<{ x: number; z: number; escala: number; giro: number }> = [];
  for (const fila of [0, 1, 2]) {
    const d0 = r.raio + 0.7 + 1.25 * fila, n = Math.round((2 * Math.PI * d0) / 1.15);
    for (let k = 0; k < n; k++) {
      const h = (q: number): number => hash2(k, fila, S + 40 + q + semente), a = ((k + 0.4 * (h(0) - 0.5)) / n) * 2 * Math.PI, d = d0 + 0.5 * (h(1) - 0.5);
      const x = r.x + d * Math.cos(a), z = r.z + d * Math.sin(a);
      if (h(2) >= r.cheio * (r.tipo === 'vale' ? 0.8 : 0.94) || angulo(r, x, z) < r.vao || recantoLimpa(x, z, semente, 0.3) || !serve(x, z, 0.75)) continue;
      out.push({ x, z, escala: 0.95 + 0.45 * h(3), giro: h(4) * 2 * Math.PI });
    }
  }
  return out;
}

/** O canteiro: morango em volta, com mirtilo e framboesa na borda (a chave da espécie em `flora_especies.json`). */
export function comidaDoRecanto(semente: number, serve: Serve): Array<{ chave: string; x: number; z: number; escala: number; giro: number }> {
  const r = recantoDe(semente);
  if (!r) return [];
  const out: Array<{ chave: string; x: number; z: number; escala: number; giro: number }> = [], c = r.canteiro;
  for (let k = 0; k < 24; k++) {
    const h = (q: number): number => hash2(k, 7, S + 80 + q + semente), d = c.raio * Math.sqrt((k + 0.5) / 24), a = k * 2.4 + 0.6 * h(0), borda = r.tipo === 'vale' && k > 20;
    const x = c.x + d * Math.cos(a), z = c.z + d * Math.sin(a);
    if (serve(x, z, 0.6) && !(borda && naToca(r.toca, x, z)[1] < 4)) out.push({ chave: borda ? 'framboesa' : 'morango', x, z, escala: borda ? 0.9 : 1.2 + 0.4 * h(1), giro: h(2) * 2 * Math.PI });
  }
  return out;
}
