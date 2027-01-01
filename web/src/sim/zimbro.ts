/**
 * ZIMBRO (LC2): o arbusto rasteiro da serra. Perene, azulado, espalha-se
 * rente ao chão no abrigo da pedra (`mapa/zonas_serra`, a regra de onde nasce);
 * esconde quem se deita nele e dá um fruto azul que fica no galho pelo inverno.
 * A malha, gerada em código. É uma moita da F2 (material, passagem, fruto e
 * abrigo), fora do sorteio dela. Puro e determinístico.
 */
import registro from '../../../dados/flora_especies.json';
import { misturarHex } from './cor';
import { facePlanta, type MalhaPlanta } from './face_planta';
import type { EspecieF2, FormaF2 } from './flora_f2';
import { lugarNaFolha } from './lugar_folha';
import { sorteio } from './rng';
import { cruz, mul, soma, sub, unit, type V3 } from './v3';

/** O quanto do pé à ponta e o lado de um canto do raminho; e os dois triângulos do cartão dele. */
type Lugar = readonly [number, number];
const CARTAO: readonly (readonly [Lugar, Lugar, Lugar])[] = [[[0, 0], [1, 1], [0, 1]], [[0, 0], [1, 0], [1, 1]]];
/** A malha com o lugar de cada vértice na folha recortada. */
type MalhaZimbro = MalhaPlanta & { fo: number[] };

const DADOS = registro.serra.zimbro;
export const ZIMBRO: EspecieF2 = { ...DADOS, chave: 'zimbro', forma: DADOS.forma as FormaF2, escala: [DADOS.escala[0], DADOS.escala[1]] };
const MALHA_ZIMBRO = `F2_${ZIMBRO.malha}_0`;

/** Ramos da moita, raminhos de cada um, e o maior alcance (u) de um ramo. */
const RAMOS = 11;
const RAMINHOS = 9;
const ALCANCE = 1.02;
const COR_PE = '#26352c', COR_RAMO = '#466457', COR_PONTA = '#7f9f93';

/** A moita e as âncoras do fruto: ramos que saem do pé, deitam e levantam a ponta, cobertos de raminhos. */
function fazer(): { malha: MalhaZimbro; ancoras: number[][] } {
  const r = sorteio(0x21b0), m: MalhaZimbro = { v: [], c: [], n: [], tri: 0, fo: [] }, ancoras: number[][] = [];
  // O raminho é um cartão; o contorno é o pixel que recorta (`folha_recortada`).
  const folha = (pe: V3, ponta: V3, meia: number, giro: number, corPe: string, corPonta: string): void => {
    const eixo = unit(sub(ponta, pe)), l = mul(unit(cruz(eixo, unit([Math.cos(giro), 0.9, Math.sin(giro)]))), meia);
    const canto = ([t, lado]: Lugar): V3 => soma(t ? ponta : pe, mul(l, lado * 2 - 1));
    const corEm = ([t]: Lugar): string => (t ? corPonta : corPe);
    for (const q of CARTAO) {
      const p: [V3, V3, V3] = [canto(q[0]), canto(q[1]), canto(q[2])];
      const cheia: V3 = unit([(p[0][0] + p[1][0] + p[2][0]) / 3, 0.75, (p[0][2] + p[1][2] + p[2][2]) / 3]);
      const ordem = facePlanta(m, p, [corEm(q[0]), corEm(q[1]), corEm(q[2])], cheia);
      for (const o of ordem) m.fo.push(lugarNaFolha('lanca', ...q[o]));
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
