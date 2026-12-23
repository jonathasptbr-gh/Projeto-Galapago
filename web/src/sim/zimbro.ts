/**
 * ZIMBRO (LC2): o arbusto rasteiro da serra viva. Perene, azulado, espalha-se
 * rente ao chão no solo raso; esconde quem se deita nele e dá um fruto azul
 * que fica no galho pelo inverno. A malha, gerada em código, e a regra de onde
 * nasce. É uma moita da F2 (material, passagem, fruto e abrigo), fora do
 * sorteio dela: só nasce por aqui. Puro e determinístico.
 */
import registro from '../../../dados/flora_especies.json';
import { misturarHex } from './cor';
import type { EspecieF2, FormaF2 } from './flora_f2';
import { sorteio } from './rng';
import { cruz, ponto, sub, unit, type V3 } from './v3';
import { hash2, ruidoValor, smoothstep } from './mapa/ruido';
import { coberturaDaSerra } from './mapa/serra_viva';

const DADOS = registro.serra.zimbro;
export const ZIMBRO: EspecieF2 = { ...DADOS, chave: 'zimbro', forma: DADOS.forma as FormaF2, escala: [DADOS.escala[0], DADOS.escala[1]] };
const MALHA_ZIMBRO = `F2_${ZIMBRO.malha}_0`;

/** Ramos da moita, raminhos de cada um, e o maior alcance (u) de um ramo. */
const RAMOS = 11;
const RAMINHOS = 9;
const ALCANCE = 1.02;
const COR_PE = '#26352c', COR_RAMO = '#466457', COR_PONTA = '#7f9f93';

export interface MalhaZimbro { v: number[]; c: string[]; n: number[]; tri: number }

/** A moita e as âncoras do fruto: ramos que saem do pé, deitam e levantam a ponta, cobertos de raminhos. */
function fazer(): { malha: MalhaZimbro; ancoras: number[][] } {
  const r = sorteio(0x21b0), m: MalhaZimbro = { v: [], c: [], n: [], tri: 0 }, ancoras: number[][] = [];
  const folha = (pe: V3, ponta: V3, meia: number, giro: number, corPe: string, corPonta: string): void => {
    const eixo = unit(sub(ponta, pe)), lado = unit(cruz(eixo, unit([Math.cos(giro), 0.9, Math.sin(giro)])));
    const meio: V3 = [pe[0] + (ponta[0] - pe[0]) * 0.45, pe[1] + (ponta[1] - pe[1]) * 0.45, pe[2] + (ponta[2] - pe[2]) * 0.45];
    const a: V3 = [meio[0] + lado[0] * meia, meio[1] + lado[1] * meia, meio[2] + lado[2] * meia];
    const b: V3 = [meio[0] - lado[0] * meia, meio[1] - lado[1] * meia, meio[2] - lado[2] * meia];
    const corMeio = misturarHex(corPe, corPonta, 0.5);
    for (const [q, cores] of [[[pe, a, ponta], [corPe, corMeio, corPonta]], [[pe, ponta, b], [corPe, corPonta, corMeio]]] as Array<[V3[], string[]]>) {
      const cheia: V3 = unit([(q[0][0] + q[1][0] + q[2][0]) / 3, 0.75, (q[0][2] + q[1][2] + q[2][2]) / 3]);
      // Frente horária vista de cima e de fora, a convenção do asset.
      const ordem = ponto(cruz(sub(q[1], q[0]), sub(q[2], q[0])), cheia) > 0 ? [0, 2, 1] : [0, 1, 2];
      for (const o of ordem) { m.v.push(...q[o]); m.c.push(cores[o]); m.n.push(...cheia); }
      m.tri++;
    }
  };
  for (let i = 0; i < RAMOS; i++) {
    const dentro = i < 4, a = i * 2.399963 + 0.4 * r(), longe = ALCANCE * (dentro ? 0.42 : 0.78 + 0.22 * r()), alto = dentro ? 0.5 + 0.12 * r() : 0.2 + 0.18 * r();
    const em = (t: number): V3 => [Math.cos(a) * longe * t, 0.04 + alto * (1.7 * t - 0.75 * t * t), Math.sin(a) * longe * t];
    for (let k = 0; k < RAMINHOS; k++) {
      const t = 0.14 + (0.86 * k) / (RAMINHOS - 1), pe = em(t * 0.9), lado = (k % 2 ? 1 : -1) * (k === RAMINHOS - 1 ? 0 : 0.75 + 0.35 * r()), l = 0.3 - 0.1 * t + 0.06 * r();
      const ponta: V3 = [pe[0] + Math.cos(a + lado) * l, pe[1] + 0.1 + 0.13 * r(), pe[2] + Math.sin(a + lado) * l];
      const claro = 0.25 + 0.75 * t;
      folha(pe, ponta, 0.075 + 0.02 * r(), r() * 6.28, misturarHex(COR_PE, COR_RAMO, 0.7 * t), misturarHex(COR_RAMO, COR_PONTA, claro * (0.7 + 0.3 * r())));
      if (k === 4 || (k === 7 && i % 2 === 0)) ancoras.push([pe[0] * 0.6 + ponta[0] * 0.4, pe[1] * 0.6 + ponta[1] * 0.4 + 0.03, pe[2] * 0.6 + ponta[2] * 0.4]);
    }
  }
  return { malha: m, ancoras };
}

/** A malha com o nome do asset. */
export function malhaDoZimbro(): Record<string, MalhaZimbro> {
  return { [MALHA_ZIMBRO]: fazer().malha };
}
/** As âncoras de fruto dela. */
export function ancorasDoZimbro(): Record<string, number[][]> {
  return { [MALHA_ZIMBRO]: fazer().ancoras };
}

/** Chance por célula de 1 u no miolo da mancha. */
const CHANCE = 0.075;
const S_ZIMBRO = 63029;

export interface PeZimbro { x: number; z: number; giro: number; escala: number; alto: number }

/** O zimbro da célula `(wx, wz)`, ou `null`: em manchas, no solo raso, mais baixo quanto mais vento. */
export function zimbroDaCelula(wx: number, wz: number, semente: number): PeZimbro | null {
  const sorte = hash2(wx, wz, S_ZIMBRO);
  if (sorte >= CHANCE) return null;
  const x = wx + 0.1 + 0.8 * hash2(wx, wz, S_ZIMBRO + 1), z = wz + 0.1 + 0.8 * hash2(wx, wz, S_ZIMBRO + 2), s = S_ZIMBRO + semente;
  const { escala: lado, limiar } = ZIMBRO.colonia;
  const mancha = smoothstep(limiar - 0.08, limiar + 0.12, 0.7 * ruidoValor(x / lado, z / lado, s + 3) + 0.3 * ruidoValor(x / 3.4, z / 3.4, s + 4));
  if (sorte >= CHANCE * mancha) return null;
  const c = coberturaDaSerra(x, z, semente, 0);
  const lugar = smoothstep(0.55, 0.85, c.peso) * smoothstep(0.2, 0.42, c.exposto) * (1 - 0.7 * smoothstep(0.75, 1, c.exposto)) * (1 - smoothstep(0.5, 0.85, c.umido));
  if (sorte >= CHANCE * mancha * lugar) return null;
  const [a, b] = ZIMBRO.escala, h = hash2(wx, wz, S_ZIMBRO + 5);
  return { x, z, giro: hash2(wx, wz, S_ZIMBRO + 6) * Math.PI * 2, escala: a + (b - a) * h * (0.6 + 0.4 * mancha), alto: (1.15 - 0.45 * c.exposto) * (0.9 + 0.2 * hash2(wx, wz, S_ZIMBRO + 7)) };
}
