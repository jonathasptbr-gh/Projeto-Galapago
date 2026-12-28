/**
 * URZE (MA3, espécie aprovada pelo operador): tapete roxo e baixo da serra, do
 * campo alto e do prado. A malha, gerada em código, e a regra de onde nasce.
 * Não dá fruto, não esconde e não barra. Puro e determinístico.
 */
import { facePlanta, type MalhaPlanta } from './face_planta';
import { sorteio } from './rng';
import { cruz, mul, soma, sub, unit, type V3 } from './v3';
import { climaEm } from './mapa/beira_plantas';
import { MONTANHA, pesoDaMontanha, somaDaMontanha } from './mapa/montanha';
import { INGREME, caminhoEm, pedraEm, quedaDoMiolo } from './mapa/montanha_pedra';
import { urzeNoPlato } from './mapa/platos_montanha';
import { LONGE_DO_RELEVO } from './mapa/relevo';

import { hash2, ruidoValor, smoothstep } from './mapa/ruido';
import { serraEm, urzeNaSerra } from './mapa/serra';

export const PREFIXO_URZE = 'Urze';
/** Raio (u) da touceira cheia na escala 1. */
const RAIO = 0.72;

/** Uma idade da planta: hastes, alcance e altura (u), e o miolo que a velha abre (fração do raio). */
interface Idade { hastes: number; raio: number; alto: number; miolo: number; troncos: number }
const IDADES: readonly Idade[] = [
  { hastes: 26, raio: 0.52, alto: 0.42, miolo: 0, troncos: 4 },
  { hastes: 45, raio: RAIO, alto: 0.56, miolo: 0, troncos: 8 },
  { hastes: 44, raio: 0.84, alto: 0.48, miolo: 0.34, troncos: 8 },
];
export const VARIANTES_URZE = IDADES.length;
/** O nome da malha da giesta, que vai no material da urze, e o que se soma ao sorteio da haste dela para o shader a reconhecer. */
export const MALHA_GIESTA = 'Giesta_0';
export const SORTE_DA_GIESTA = 2;
/** As malhas do tapete da serra, e a fração do raio a partir da qual a haste dele mostra o pé. */
export const PREFIXO_URZAL = 'Urzal';
const NA_BEIRA = 0.8;
/** Meia largura (u) da fita da haste: as agulhas e os sininhos cabem nela. */
const FITA = 0.066;

const COR_LENHO = ['#4a3427', '#755239'] as const, COR_FLOR = ['#a8489f', '#b26cc6', '#7f4cb8'] as const;

/** A touceira: `h` leva, por vértice, o lado da fita (0..1), a altura na haste (0..1) e o sorteio dela (0 = tronco, sem recorte). */
export interface MalhaUrze extends MalhaPlanta { h: number[] }

const entre = (a: V3, b: V3, t: number): V3 => soma(mul(a, 1 - t), mul(b, t));

/**
 * Uma touceira de *Calluna*: de um pé só saem troncos finos e deitados, que se
 * abrem em hastes arqueadas. Cada haste são duas fitas cruzadas (a segunda, só na metade de cima); o material
 * (`urze_view`) recorta nelas o talo, as agulhas e a espiga de sininhos. No
 * `tapete` fechado da serra o tronco e o pé das hastes não se veem: não vêm.
 */
export function malhaUrze(variante: number, tapete = false): MalhaUrze {
  const r = sorteio(0x0e2e + variante * 7919), m: MalhaUrze = { v: [], c: [], n: [], tri: 0, h: [] };
  const { hastes, raio, alto, miolo, troncos } = IDADES[variante];
  const cheia = (p: V3): V3 => unit([p[0] / raio, 0.75, p[2] / raio]);
  const tronco = (pe: V3, ponta: V3, meia: number, giro: number): void => {
    const lado = mul(unit(cruz(unit(sub(ponta, pe)), [Math.cos(giro), 0.35, Math.sin(giro)])), meia);
    facePlanta(m, [soma(pe, lado), sub(pe, lado), ponta], [COR_LENHO[0], COR_LENHO[0], COR_LENHO[1]], cheia(ponta));
    m.h.push(0.5, 0, 0, 0.5, 0, 0, 0.5, 0, 0);
  };
  const garfos: V3[] = [];
  for (let i = 0; i < troncos; i++) {
    const a = (i * Math.PI * 2) / troncos + 0.5 * r(), longe = raio * (0.3 + 0.35 * miolo + 0.1 * r());
    const garfo: V3 = [Math.cos(a) * longe, alto * (0.3 - 0.25 * miolo) + 0.03 * r(), Math.sin(a) * longe];
    if (!tapete) {
      tronco([0, 0.01, 0], garfo, 0.03, a + 1.4);
      tronco(garfo, [garfo[0] * 0.15, 0.02, garfo[2] * 0.15], 0.016, a + 1.4);
    }
    garfos.push(garfo);
  }
  for (let i = 0; i < hastes; i++) {
    const d = miolo + (1 - miolo) * Math.sqrt((i + 0.5) / hastes), a = i * 2.399963 + 0.5 * r();
    const topo: V3 = [Math.cos(a) * d * raio, alto * (1 - 0.42 * d * d) * (0.8 + 0.34 * r()), Math.sin(a) * d * raio];
    const garfo = garfos.reduce((x, y) => (Math.hypot(x[0] - topo[0], x[2] - topo[2]) <= Math.hypot(y[0] - topo[0], y[2] - topo[2]) ? x : y));
    // A haste sai de lado e levanta: o arco da urze.
    const cotovelo: V3 = [garfo[0] + (topo[0] - garfo[0]) * 0.9, garfo[1] + (topo[1] - garfo[1]) * 0.12, garfo[2] + (topo[2] - garfo[2]) * 0.9];
    const em = (t: number): V3 => entre(entre(garfo, cotovelo, t), entre(cotovelo, topo, t), t);
    const giro = r() * 6.28, cor = COR_FLOR[Math.floor(r() * COR_FLOR.length)], sorte = 0.05 + 0.95 * r(), meia = FITA * (0.85 + 0.3 * r());
    for (let q = 0; q < 2; q++) {
      const g = giro + (q * Math.PI) / 2, lado: V3 = [Math.cos(g) * meia, 0, Math.sin(g) * meia];
      const canto = (t: number, s: number): V3 => soma(em(t), mul(lado, s));
      for (const [t0, t1] of q || (tapete && Math.hypot(topo[0], topo[2]) < NA_BEIRA * raio) ? [[0.5, 1]] : [[0, 0.5], [0.5, 1]]) {
        for (const tres of [[[t0, -1], [t0, 1], [t1, 1]], [[t0, -1], [t1, 1], [t1, -1]]] as const) {
          const cantos = tres.map(([t, s]) => canto(t, s)) as [V3, V3, V3];
          for (const k of facePlanta(m, cantos, [cor, cor, cor], cheia(cantos[2]))) m.h.push(0.5 + 0.5 * tres[k][1], tres[k][0], sorte);
        }
      }
    }
  }
  return m;
}

/** O ano da urze (0 = começo da primavera): quanto está em flor, quanto da flor velha ficou parda no pé, e o bronze da folha no frio. */
export function urzeNoAno(fracao: number): { flor: number; parda: number; bronze: number } {
  const f = fracao - Math.floor(fracao), entraSai = (a: number, b: number, c: number, d: number, x: number): number => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));
  return {
    flor: entraSai(0.3, 0.42, 0.62, 0.74, f),
    parda: entraSai(0.62, 0.74, 1.02, 1.12, f < 0.3 ? f + 1 : f),
    bronze: entraSai(0.68, 0.8, 0.98, 1.08, f < 0.3 ? f + 1 : f),
  };
}

/** As malhas com os nomes do asset (`Urze_0`.., `Urzal_0`..). */
export function malhasDeUrze(): Record<string, MalhaUrze> {
  return Object.fromEntries([PREFIXO_URZE, PREFIXO_URZAL].flatMap((p) => Array.from({ length: VARIANTES_URZE }, (_, i) => [`${p}_${i}`, malhaUrze(i, p === PREFIXO_URZAL)])));
}

const COR_GIESTA = ['#e8b81e', '#f2cc3a', '#d99a12'] as const;

/** A giesta (da serra): moita alta de hastes verdes e finas em leque, cobertas de flor amarela na primavera. */
export function malhaDaGiesta(): MalhaUrze {
  const r = sorteio(0x61e5), m: MalhaUrze = { v: [], c: [], n: [], tri: 0, h: [] };
  const HASTES = 62, L = 0.95, A = 1.28;
  for (let i = 0; i < HASTES; i++) {
    const d = Math.sqrt((i + 0.5) / HASTES), a = i * 2.399963 + 0.5 * r(), pe: V3 = [Math.cos(a) * 0.16 * d, 0, Math.sin(a) * 0.16 * d];
    const topo: V3 = [Math.cos(a) * d * L, A * (1 - 0.5 * d * d) * (0.82 + 0.3 * r()), Math.sin(a) * d * L], ombro: V3 = [topo[0] * 0.55, topo[1] * 0.72, topo[2] * 0.55];
    const em = (t: number): V3 => entre(entre(pe, ombro, t), entre(ombro, topo, t), t), cheia = unit([topo[0], 0.7, topo[2]]);
    const cor = COR_GIESTA[Math.floor(r() * COR_GIESTA.length)], sorte = SORTE_DA_GIESTA + 0.05 + 0.95 * r(), meia = 0.085 * (0.85 + 0.3 * r()), giro = r() * 6.28;
    for (let q = 0; q < 2; q++) {
      const g = giro + (q * Math.PI) / 2, lado: V3 = [Math.cos(g) * meia, 0, Math.sin(g) * meia], canto = (t: number, s: number): V3 => soma(em(t), mul(lado, s));
      for (const [t0, t1] of q ? [[0.45, 1]] : [[0.12, 0.55], [0.55, 1]]) for (const tres of [[[t0, -1], [t0, 1], [t1, 1]], [[t0, -1], [t1, 1], [t1, -1]]] as const) {
        const cantos = tres.map(([t, s]) => canto(t, s)) as [V3, V3, V3];
        for (const k of facePlanta(m, cantos, [cor, cor, cor], cheia)) m.h.push(0.5 + 0.5 * tres[k][1], tres[k][0], sorte);
      }
    }
  }
  return m;
}

/** Quanto (0..1) a giesta está em flor: do fim do inverno ao fim da primavera. */
export function giestaNoAno(fracao: number): number {
  const f = fracao - Math.floor(fracao);
  return Math.max(smoothstep(0.02, 0.09, f) * (1 - smoothstep(0.27, 0.36, f)), 0.12 * smoothstep(0.02, 0.09, f) * (1 - smoothstep(0.4, 0.5, f)));
}

/** Tamanho (u) das manchas e faixa do ruído em que elas se abrem. */
const MANCHA = 11;
const LIMIAR: readonly [number, number] = [0.54, 0.66];
/** Chance por célula de 1 u no miolo da mancha. */
const CHANCE = 0.8;
/** Na serra o urzal é um tapete fechado, partido só pelas zonas do vento (`mapa/zonas_serra`). */
const NO_URZAL = { chance: 0.78, escala: 1.44, alto: 0.65 } as const;
/** Só o pé da touceira fica sem capim: o curto fecha o vão entre uma e outra. */
const SO_O_PE = 0.27;
/** Quanto do raio esconde a lâmina de perto (a cerda): ali só nasce o tapete. */
export const SOB_A_COPA = 0.7;
/** Altura (u) na montanha em que a urze aparece, em que é plena, em que rareia e em que acaba. */
const FAIXA = [16, 32, 60, 98] as const;
/** Serra do clima (0..1) do campo alto, fora da montanha. */
const CAMPO_ALTO: readonly [number, number] = [0.02, 0.25];
const S_URZE = 60013;

/** Na montanha de pedra ela cobre também o pé da rocha: até onde (u) dela, a faixa do ruído das manchas dali, o lado (u) delas e a altura (u) em que acaba. */
const NO_PE_DA_ROCHA = { ate: 3, limiar: [0.3, 0.42], lado: 13, alto: [70, 95], trilha: 1.5 } as const;

/** Quanto (0..1) o ponto é tapete de urze no pé da rocha; negativo na trilha e em cima da rocha nua. */
function noPeDaRocha(x: number, z: number, semente: number): number {
  const p = pedraEm(x, z, semente, LONGE_DO_RELEVO), r = NO_PE_DA_ROCHA;
  if (p.bloco || quedaDoMiolo(x, z, semente, LONGE_DO_RELEVO) > INGREME || caminhoEm(x, z, semente, LONGE_DO_RELEVO).meio < r.trilha) return -1;
  const junto = [0, 1, 2, 3, 4, 5].some((k) => pedraEm(x + r.ate * Math.cos(k * 1.047), z + r.ate * Math.sin(k * 1.047), semente, LONGE_DO_RELEVO).bloco);
  return junto ? smoothstep(r.limiar[0], r.limiar[1], ruidoValor(x / r.lado, z / r.lado, S_URZE + 9 + semente)) * (1 - smoothstep(r.alto[0], r.alto[1], somaDaMontanha(x, z, semente))) : 0;
}

/** A idade (`IDADES`) da touceira: jovem na beira da mancha, cheia no corpo, velha só no miolo. */
const idadeNaMancha = (mancha: number, sorte: number): number => {
  const idade = 0.6 * mancha + 0.4 * sorte;
  return idade < 0.3 ? 0 : idade < 0.84 ? 1 : 2;
};

export interface TouceiraUrze { x: number; z: number; giro: number; escala: number; alto: number; variante: number; /** Do tapete fechado da serra (`PREFIXO_URZAL`). */ tapete?: true; /** Nasce no pé da rocha da montanha de pedra, onde a parede ao lado não é o chão dela. */ noPe?: true }

/** A touceira da célula `(wx, wz)` do bioma dado, ou `null`. */
export function urzeDaCelula(wx: number, wz: number, bioma: string, semente: number): TouceiraUrze | null {
  if (bioma !== 'montanha' && bioma !== 'planicie') return null;
  const x = wx + 0.1 + 0.8 * hash2(wx, wz, S_URZE + 1), z = wz + 0.1 + 0.8 * hash2(wx, wz, S_URZE + 2), sorte = hash2(wx, wz, S_URZE);
  if (sorte >= CHANCE) return null;
  const naMontanha = MONTANHA.ligada && pesoDaMontanha(x, z, semente) >= 0.5;
  if (!naMontanha && serraEm(x, z, semente) > 0) {
    const lugar = urzeNaSerra(x, z, semente);
    if (sorte >= NO_URZAL.chance * lugar) return null;
    return { tapete: true, x, z, giro: hash2(wx, wz, S_URZE + 6) * Math.PI * 2, escala: NO_URZAL.escala * (0.8 + 0.4 * hash2(wx, wz, S_URZE + 5)) * (0.72 + 0.28 * lugar), alto: NO_URZAL.alto * (0.85 + 0.35 * hash2(wx, wz, S_URZE + 7)), variante: idadeNaMancha(0.9 * lugar, hash2(wx, wz, S_URZE + 8)) };
  }
  const mancha = Math.max(naMontanha ? urzeNoPlato(x, z, semente) : 0, smoothstep(LIMIAR[0], LIMIAR[1], 0.75 * ruidoValor(x / MANCHA, z / MANCHA, S_URZE + 3 + semente) + 0.25 * ruidoValor(x / 2.6, z / 2.6, S_URZE + 4 + semente)));
  const pe = naMontanha && somaDaMontanha(x, z, semente) > 0 ? noPeDaRocha(x, z, semente) : 0;
  if (pe < 0 || sorte >= Math.max(CHANCE * mancha, pe)) return null;
  let lugar: number;
  if (naMontanha) {
    const h = somaDaMontanha(x, z, semente);
    lugar = smoothstep(FAIXA[0], FAIXA[1], h) * (1 - smoothstep(FAIXA[2], FAIXA[3], h));
  } else {
    lugar = bioma === 'montanha' ? 1 : smoothstep(CAMPO_ALTO[0], CAMPO_ALTO[1], climaEm(x, z, semente).serra);
  }
  if (sorte >= pe && sorte >= CHANCE * mancha * lugar) return null;
  const escala = (0.75 + 0.5 * hash2(wx, wz, S_URZE + 5)) * (0.7 + 0.3 * Math.max(mancha, pe));
  return { x, z, giro: hash2(wx, wz, S_URZE + 6) * Math.PI * 2, escala, alto: 0.85 + 0.35 * hash2(wx, wz, S_URZE + 7), variante: idadeNaMancha(Math.max(mancha, pe), hash2(wx, wz, S_URZE + 8)), ...(pe > 0 ? { noPe: true } : {}) };
}

/** O que diz se o ponto está debaixo de uma touceira do tapete da serra, até `parte` do raio dela (no pé o capim não nasce); guarda as células já lidas. `nasce` diz se o plano da flora aceita a touceira ali. */
export function sobUrzeDaSerra(semente: number, parte = SO_O_PE, nasce?: (u: TouceiraUrze) => boolean): (x: number, z: number) => boolean {
  const lidas = new Map<number, TouceiraUrze | null>();
  return (x, z) => {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const chave = (cz + b) * 4194304 + cx + a;
      let u = lidas.get(chave);
      if (u === undefined) {
        u = urzeDaCelula(cx + a, cz + b, 'montanha', semente);
        // Abaixo de meia serra a célula é de outro bioma, que pode não ter urze nenhuma.
        if (u && (!u.tapete || serraEm(u.x, u.z, semente) <= 0.5 || (nasce && !nasce(u)))) u = null;
        lidas.set(chave, u);
      }
      if (u && Math.hypot(u.x - x, u.z - z) < parte * RAIO * u.escala) return true;
    }
    return false;
  };
}
