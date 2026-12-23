/**
 * URZE (MA3, espécie aprovada pelo operador): tapete roxo e baixo da serra, do
 * campo alto e do prado. A malha, gerada em código, e a regra de onde nasce.
 * Não dá fruto, não esconde e não barra. Puro e determinístico.
 */
import { misturarHex } from './cor';
import { sorteio } from './rng';
import type { V3 } from './v3';
import { climaEm } from './mapa/beira_plantas';
import { MONTANHA, pesoDaMontanha, somaDaMontanha } from './mapa/montanha';
import { hash2, ruidoValor, smoothstep } from './mapa/ruido';

/** A urze fora da montanha (serra e campo alto do resto do mundo): opção de teste, desligada. Na montanha ela vem com a MONTANHA. */
export const URZE = { fora: false };

export const PREFIXO_URZE = 'Urze';
export const VARIANTES_URZE = 2;
/** Raminhos por touceira e flores por raminho (um triângulo cada). */
const RAMOS = 32;
const FLORES = 6;
/** Raio (u) da touceira na escala 1. */
const RAIO = 0.72;

const COR_PE = '#2e3b22', COR_FOLHA = '#56683a', COR_FLOR = ['#c25cd2', '#d67adb', '#b34cc4', '#df92d2'] as const;

export interface MalhaUrze { v: number[]; c: string[]; tri: number }

/** Uma touceira: raminhos verdes em pé, cada um com as flores miúdas em volta da ponta. */
export function malhaUrze(variante: number): MalhaUrze {
  const r = sorteio(0x0e2e + variante * 7919), v: number[] = [], c: string[] = [];
  // Frente horária vista de cima e de fora, a convenção do asset.
  const ramo = (pe: V3, topo: V3, raio: number, giro: number): void => {
    for (let i = 0; i < 3; i++) {
      const a = giro + (i * Math.PI * 2) / 3, b = giro + ((i + 1) * Math.PI * 2) / 3;
      v.push(pe[0] + Math.cos(a) * raio, pe[1], pe[2] + Math.sin(a) * raio, pe[0] + Math.cos(b) * raio, pe[1], pe[2] + Math.sin(b) * raio, ...topo);
      c.push(COR_PE, COR_PE, COR_FOLHA);
    }
  };
  const flor = (p: V3, raio: number, giro: number, cor: string): void => {
    for (let i = 0; i < 3; i++) {
      const a = giro + (i * Math.PI * 2) / 3;
      v.push(p[0] + Math.cos(a) * raio, p[1] + (i === 0 ? -0.6 : 0.2) * raio, p[2] + Math.sin(a) * raio);
      c.push(i === 0 ? misturarHex(cor, COR_FOLHA, 0.35) : cor);
    }
  };
  for (let i = 0; i < RAMOS; i++) {
    const d = Math.sqrt((i + 0.5) / RAMOS), a = i * 2.399963 + r() * 0.5, x = Math.cos(a) * d * RAIO, z = Math.sin(a) * d * RAIO;
    const alto = (0.5 - 0.2 * d * d) * (0.8 + 0.35 * r()), abre = 0.13 * d, giro = r() * 6.3, cor = COR_FLOR[Math.floor(r() * COR_FLOR.length)];
    ramo([x, 0, z], [x + Math.cos(a) * abre, alto, z + Math.sin(a) * abre], 0.1 + 0.04 * r(), giro);
    // A espiga: as flores sobem em espiral pela metade de cima do raminho, menores na ponta.
    for (let k = 0; k < FLORES; k++) {
      const t = (k + 0.5) / FLORES, volta = giro + k * 2.4, longe = 0.075 * (1 - 0.7 * t), s = 0.45 + 0.6 * t;
      flor([x + Math.cos(a) * abre * s + Math.cos(volta) * longe, alto * s, z + Math.sin(a) * abre * s + Math.sin(volta) * longe], 0.075 - 0.03 * t, volta + Math.PI, cor);
    }
  }
  return { v, c, tri: c.length / 3 };
}

/** As malhas com os nomes do asset (`Urze_0`..). */
export function malhasDeUrze(): Record<string, MalhaUrze> {
  return Object.fromEntries(Array.from({ length: VARIANTES_URZE }, (_, i) => [`${PREFIXO_URZE}_${i}`, malhaUrze(i)]));
}

/** Tamanho (u) das manchas e faixa do ruído em que elas se abrem. */
const MANCHA = 11;
const LIMIAR: readonly [number, number] = [0.54, 0.66];
/** Chance por célula de 1 u no miolo da mancha. */
const CHANCE = 0.8;
/** Altura (u) na montanha em que a urze aparece, em que é plena, em que rareia e em que acaba. */
const FAIXA = [16, 32, 60, 98] as const;
/** Serra do clima (0..1) do campo alto, fora da montanha. */
const CAMPO_ALTO: readonly [number, number] = [0.02, 0.25];
const S_URZE = 60013;

export interface TouceiraUrze { x: number; z: number; giro: number; escala: number; alto: number; variante: number }

/** A touceira da célula `(wx, wz)` do bioma dado, ou `null`. */
export function urzeDaCelula(wx: number, wz: number, bioma: string, semente: number): TouceiraUrze | null {
  if (bioma !== 'montanha' && bioma !== 'planicie') return null;
  const x = wx + 0.1 + 0.8 * hash2(wx, wz, S_URZE + 1), z = wz + 0.1 + 0.8 * hash2(wx, wz, S_URZE + 2), sorte = hash2(wx, wz, S_URZE);
  if (sorte >= CHANCE) return null;
  const naMontanha = MONTANHA.ligada && pesoDaMontanha(x, z, semente) >= 0.5;
  if (!naMontanha && !URZE.fora) return null;
  const mancha = smoothstep(LIMIAR[0], LIMIAR[1], 0.75 * ruidoValor(x / MANCHA, z / MANCHA, S_URZE + 3 + semente) + 0.25 * ruidoValor(x / 2.6, z / 2.6, S_URZE + 4 + semente));
  if (sorte >= CHANCE * mancha) return null;
  let lugar: number;
  if (naMontanha) {
    const h = somaDaMontanha(x, z, semente);
    lugar = smoothstep(FAIXA[0], FAIXA[1], h) * (1 - smoothstep(FAIXA[2], FAIXA[3], h));
  } else {
    lugar = bioma === 'montanha' ? 1 : smoothstep(CAMPO_ALTO[0], CAMPO_ALTO[1], climaEm(x, z, semente).serra);
  }
  if (sorte >= CHANCE * mancha * lugar) return null;
  const escala = (0.75 + 0.5 * hash2(wx, wz, S_URZE + 5)) * (0.7 + 0.3 * mancha);
  return { x, z, giro: hash2(wx, wz, S_URZE + 6) * Math.PI * 2, escala, alto: 0.85 + 0.35 * hash2(wx, wz, S_URZE + 7), variante: Math.floor(hash2(wx, wz, S_URZE + 8) * VARIANTES_URZE) };
}
