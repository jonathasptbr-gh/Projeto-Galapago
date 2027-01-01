/**
 * F2 (item 3) — ARBUSTOS E PLANTAS DE CHÃO, a regra pura de onde cada uma nasce.
 *
 * As espécies estão em `dados/flora_especies.json` (chave `f2`): nicho por
 * bioma, colônia, faixa de escala, forma (o material de vento e passagem),
 * sombra, comida e as faixas de clima do GL3. A malha de cada uma é
 * `F2_<Malha>_0` do `flora_estilo.json` (oficina `tools/flora/geometry.mjs`),
 * e o fruto segue a camada do item 2 (`sim/frutos`, `dados/frutos.json`).
 *
 * Três regras, todas por coordenada de mundo e semente (nenhum lugar fixo):
 *
 * - **Teto por chunk**: cada bloco de `BLOCO_F2` u (o chunk) escolhe no
 *   máximo `MAX_F2_POR_BLOCO` espécies — sorteio ponderado pelo nicho dos
 *   biomas em cinco pontos do bloco. Espécie nova num chunk é um grupo de
 *   instância (draw call, e outra na sombra); o teto segura o custo e ainda
 *   faz a moita aparecer em manchas, como na natureza.
 * - **Colônia**: dentro do bloco, a espécie só nasce onde o ruído de
 *   `colonia.escala` u passa de `colonia.limiar` (moitas que se fecham e abrem).
 * - **Nicho**: na colônia, a chance por célula é o `nicho[bioma]` (× 2,5, a
 *   média da colônia), um item por célula no máximo.
 */

import registro from '../../../dados/flora_especies.json';
import { hash2, ruidoValor, smoothstep } from './mapa/ruido';
import { elevacao, rotuloBioma, umidade } from './mapa/campo';
import { pesosHabitat } from './mapa/habitat';
import type { MapaGerado } from './mapa/janela';
import { chaveDoMundo } from './mapa/montanha';
import { aguaFixaEm } from './mapa/relevo';
import { biomaDaMoita } from './mapa/flora_montanha';
import { ZIMBRO } from './zimbro';

/** O material da moita: `perene` é o arbusto que não muda de cor no outono (o azevinho). */
export type FormaF2 = 'arbusto' | 'perene' | 'baixo' | 'erva';

export interface EspecieF2 {
  chave: string;
  nome: string;
  /** Nome da malha: `F2_<malha>_0`. */
  malha: string;
  forma: FormaF2;
  escala: readonly [number, number];
  sombra: boolean;
  nicho: Readonly<Record<string, number>>;
  colonia: { escala: number; limiar: number };
  comida: { item: string; atrito: string; scanner: string };
  faixas: readonly string[];
}

interface EspecieF2Json {
  nome: string; malha: string; forma: string; escala: number[]; sombra: boolean;
  nicho: Record<string, number>; colonia: { escala: number; limiar: number };
  comida: { item: string; atrito: string; scanner: string }; faixas: string[];
}

const TABELA = (registro as unknown as { f2: Record<string, EspecieF2Json> }).f2;

/** As espécies F2, na ordem do registro (o índice entra nos sais). */
export const ESPECIES_F2: readonly EspecieF2[] = Object.entries(TABELA).map(([chave, j]) => ({
  chave,
  nome: j.nome,
  malha: j.malha,
  forma: j.forma as FormaF2,
  escala: [j.escala[0], j.escala[1]] as const,
  sombra: j.sombra,
  nicho: j.nicho,
  colonia: j.colonia,
  comida: j.comida,
  faixas: j.faixas,
}));

export const PREFIXO_F2 = 'F2_';
export function malhaDaEspecieF2(e: EspecieF2): string {
  return `${PREFIXO_F2}${e.malha}_0`;
}
/** A espécie de uma malha `F2_*` (ou `null`). */
export function especieDaMalhaF2(nome: string): EspecieF2 | null {
  if (!nome.startsWith(PREFIXO_F2)) return null;
  // LC2: o zimbro é uma moita daqui que não entra no sorteio dos blocos.
  return ESPECIES_F2.find((e) => malhaDaEspecieF2(e) === nome) ?? (nome === malhaDaEspecieF2(ZIMBRO) ? ZIMBRO : null);
}

/** Lado do bloco (u): o chunk do streaming (`BLOCO_VARIANTE` do plano). */
export const BLOCO_F2 = 16;
/** Espécies F2 no máximo por bloco. */
export const MAX_F2_POR_BLOCO = 2;
/** A colônia cobre ~40% do chão; a chance dentro dela compensa (média ≈ o nicho). */
const GANHO_COLONIA = 2.5;
const SAL_BLOCO = 51013;
const SAL_COLONIA = 52021;
const SAL_CELULA = 53011;

/** Bioma dominante num ponto pelo campo puro (o mesmo rótulo da vegetação). */
export function biomaNoPonto(x: number, z: number, semente: number): string {
  const h = elevacao(x, z, semente);
  if (aguaFixaEm(x + 0.5, z + 0.5, semente)) return 'oceano';
  const u = umidade(x, z, h, semente);
  return biomaDaMoita(rotuloBioma(pesosHabitat(x, z, h, u, undefined, undefined, semente)), x, z, semente);
}

/** O mesmo, da célula já pronta na janela: na montanha, refazê-la lê a rocha a frio (dezenas de ms). Fora da janela, `biomaNoPonto`. */
export function biomaNaJanela(mapa: Pick<MapaGerado, 'biomas' | 'origem' | 'semente'>, x: number, z: number): string {
  const i = Math.floor(x), k = Math.floor(z), b = mapa.biomas[k - mapa.origem[1]]?.[i - mapa.origem[0]];
  if (b === undefined) return biomaNoPonto(i, k, mapa.semente);
  return b === 'oceano' || aguaFixaEm(i + 0.5, k + 0.5, mapa.semente) ? 'oceano' : biomaDaMoita(b, i, k, mapa.semente);
}

const memoBlocos = new Map<string, readonly EspecieF2[]>();

/**
 * As espécies do bloco `(bx, bz)`: até `MAX_F2_POR_BLOCO`, sorteadas com peso
 * pela soma do nicho nos cinco pontos do bloco (centro e os quatro quartos).
 * Amostragem ponderada sem reposição (chave u^(1/peso)): a mais pesada sai
 * mais vezes, mas toda espécie com nicho pode sair.
 */
export function especiesDoBloco(bx: number, bz: number, semente: number): readonly EspecieF2[] {
  const chave = `${chaveDoMundo(semente)},${bx},${bz}`;
  const pronto = memoBlocos.get(chave);
  if (pronto) return pronto;
  const x0 = bx * BLOCO_F2, z0 = bz * BLOCO_F2, q = BLOCO_F2 / 4;
  const pontos: ReadonlyArray<readonly [number, number]> = [[2, 2], [1, 1], [3, 1], [1, 3], [3, 3]];
  const biomas = pontos.map(([a, b]) => biomaNoPonto(Math.floor(x0 + a * q), Math.floor(z0 + b * q), semente));
  const candidatas: Array<[EspecieF2, number]> = [];
  ESPECIES_F2.forEach((e, i) => {
    let peso = 0;
    for (const b of biomas) peso += e.nicho[b] ?? 0;
    if (peso <= 0) return;
    const u = Math.max(1e-9, hash2(bx, bz, SAL_BLOCO + i * 131 + (semente | 0) * 7));
    candidatas.push([e, Math.pow(u, 1 / peso)]);
  });
  candidatas.sort((a, b) => b[1] - a[1]);
  const escolhidas = candidatas.slice(0, MAX_F2_POR_BLOCO).map(([e]) => e);
  if (memoBlocos.size > 4096) memoBlocos.clear();
  memoBlocos.set(chave, escolhidas);
  return escolhidas;
}

/** A colônia da espécie (0..1) num ponto: 0 fora, 1 no miolo. */
export function coloniaEm(e: EspecieF2, x: number, z: number, semente: number): number {
  const i = ESPECIES_F2.indexOf(e);
  const s = semente | 0;
  const v = ruidoValor(x / e.colonia.escala + (s % 977) * 0.37, z / e.colonia.escala - (s % 613) * 0.41, SAL_COLONIA + i * 97);
  return smoothstep(0, 1, (v - (e.colonia.limiar - 0.08)) / 0.16);
}

/** Chance da espécie na célula `(wx, wz)` de bioma `bioma` (sem o teto do bloco). */
export function chanceF2(e: EspecieF2, bioma: string, wx: number, wz: number, semente: number): number {
  const n = e.nicho[bioma] ?? 0;
  if (n <= 0) return 0;
  return n * GANHO_COLONIA * coloniaEm(e, wx + 0.5, wz + 0.5, semente);
}

/**
 * A espécie F2 da célula, ou `null`: só as do bloco, um item por célula, cada
 * espécie com o próprio sorteio (a ordem é a do bloco).
 */
export function especieF2DaCelula(wx: number, wz: number, bioma: string, semente: number, densidade = 1): EspecieF2 | null {
  if (densidade <= 0) return null;
  const doBloco = especiesDoBloco(Math.floor(wx / BLOCO_F2), Math.floor(wz / BLOCO_F2), semente);
  for (const e of doBloco) {
    const i = ESPECIES_F2.indexOf(e);
    if (hash2(wx, wz, SAL_CELULA + i * 53) < chanceF2(e, bioma, wx, wz, semente) * densidade) return e;
  }
  return null;
}

/** R27: chance por célula (na densidade cheia) de um arbusto pequeno no lugar da samambaia e da folha larga que saíram. */
const CHANCE_MIUDO = 0.028;
/** R27: a escala do arbusto pequeno, × a da espécie. */
export const ESCALA_MIUDO: readonly [number, number] = [0.45, 0.75];
const SAL_MIUDO = 55021;

/**
 * R27: a moita pequena e solta da célula, fora da colônia: uma das espécies
 * do bloco (nenhuma chamada de desenho de espécie nova), onde o nicho dela
 * aceita o bioma; ou `null`.
 */
export function arbustoMiudoDaCelula(wx: number, wz: number, bioma: string, semente: number, densidade = 1): EspecieF2 | null {
  if (hash2(wx, wz, SAL_MIUDO) >= CHANCE_MIUDO * densidade) return null;
  const servem = especiesDoBloco(Math.floor(wx / BLOCO_F2), Math.floor(wz / BLOCO_F2), semente).filter((e) => (e.nicho[bioma] ?? 0) > 0);
  return servem[Math.floor(hash2(wx, wz, SAL_MIUDO + 1) * servem.length)] ?? null;
}

// --- cogumelos -----------------------------------------------------------------

/**
 * Cogumelos por nicho (`cogumelos` em `flora_especies.json`): `perto` de certas
 * árvores (tufos no chão em volta do tronco) ou `em` tronco caído (na casca).
 * Desenho e calendário pela camada de fruto (`sim/frutos`); só no outono.
 */
export interface CogumeloF2 {
  chave: string;
  nome: string;
  perto: readonly string[];
  em: string | null;
  chance: number;
  tufo: readonly [number, number];
  comida: { item: string; atrito: string; scanner: string };
  faixas: readonly string[];
}

interface CogumeloJson {
  nome: string; perto?: string[]; em?: string; chance: number; tufo: number[];
  comida: { item: string; atrito: string; scanner: string }; faixas: string[];
}

export const COGUMELOS_F2: readonly CogumeloF2[] = Object.entries(
  (registro as unknown as { cogumelos: Record<string, CogumeloJson> }).cogumelos,
).map(([chave, j]) => ({
  chave,
  nome: j.nome,
  perto: j.perto ?? [],
  em: j.em ?? null,
  chance: j.chance,
  tufo: [j.tufo[0], j.tufo[1]] as const,
  comida: j.comida,
  faixas: j.faixas,
}));

const SAL_COGUMELO = 54013;

/** Os tufos de cogumelo em volta de uma árvore: `[espécie, centro x, centro z, quantos]`. */
export function tufosDeCogumelo(especieArvore: string, x: number, z: number): Array<[CogumeloF2, number, number, number]> {
  const out: Array<[CogumeloF2, number, number, number]> = [];
  const qx = Math.floor(x * 8), qz = Math.floor(z * 8);
  COGUMELOS_F2.forEach((c, i) => {
    if (!c.perto.includes(especieArvore)) return;
    const sal = SAL_COGUMELO + i * 211;
    if (hash2(qx, qz, sal) >= c.chance) return;
    const ang = hash2(qx, qz, sal + 1) * Math.PI * 2;
    const d = 0.9 + 0.9 * hash2(qx, qz, sal + 2);
    const n = c.tufo[0] + Math.floor(hash2(qx, qz, sal + 3) * (c.tufo[1] - c.tufo[0] + 1));
    out.push([c, x + Math.cos(ang) * d, z + Math.sin(ang) * d, n]);
  });
  return out;
}

/** Os cogumelos de um tronco caído em `(x, z)`: a espécie e quantos (ou `null`). */
export function cogumelosDoCaido(x: number, z: number): [CogumeloF2, number] | null {
  const qx = Math.floor(x * 8), qz = Math.floor(z * 8);
  for (let i = 0; i < COGUMELOS_F2.length; i++) {
    const c = COGUMELOS_F2[i];
    if (c.em !== 'tronco_caido') continue;
    const sal = SAL_COGUMELO + 7000 + i * 211;
    if (hash2(qx, qz, sal) >= c.chance) continue;
    return [c, c.tufo[0] + Math.floor(hash2(qx, qz, sal + 3) * (c.tufo[1] - c.tufo[0] + 1))];
  }
  return null;
}

/** Onde o cogumelo nasce nas caídas de desenho próprio (espaço da malha): é regra do mundo, e redesenhar a malha não o muda de lugar. */
export const ANCORAS_DAS_CAIDAS: Readonly<Record<string, number[][]>> = {
  Troncos_caidos_1: [[0.8649, 0.1026, 0.1706], [1.7341, 0.1066, -0.1333], [2.6, 0.1012, -0.1166], [3.4661, 0.086, 0.1434], [4.3319, 0.0673, -0.0928]],
  Troncos_caidos_2: [[0.9641, 0.1685, -0.179], [1.7983, 0.1647, 0.2053], [2.6398, 0.15, -0.131], [3.4777, 0.1244, -0.1212]],
  Troncos_caidos_3: [[0.6968, 0.1793, 0.2049], [1.3994, 0.1762, -0.1789], [1.649, 0.1472, -0.0649], [2.0973, 0.1472, -0.1857], [2.8132, 0.1456, 0.4958], [3.4269, 0.1272, 0.2965]],
  Troncos_caidos_recente_0: [[-0.4248, 1.0187, 1.1437], [0.8438, 0.5427, -0.1591], [1.4732, 0.5065, 0.2685], [2.1309, 0.4634, -0.083], [3.6511, 0.3483, 0.5286], [4.1225, 0.295, -0.3859]],
};

/**
 * As âncoras de cogumelo na casca de um tronco caído (espaço da malha: deita
 * em +X): vértices do flanco (normal quase horizontal, de lado), um por
 * faixa do comprimento, alternando os lados, um pouco para fora. Sem normais,
 * nenhuma âncora.
 */
export function ancorasDoCaido(m: { v: ArrayLike<number>; n?: ArrayLike<number> }, quantas = 6): number[][] {
  const { v, n } = m;
  if (!n || n.length !== v.length) return [];
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < v.length; i += 3) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); }
  const melhor: Array<{ i: number; s: number } | null> = Array.from({ length: quantas }, () => null);
  const a = x0 + (x1 - x0) * 0.12, b = x1 - (x1 - x0) * 0.12;
  for (let i = 0; i < v.length; i += 3) {
    const ny = n[i + 1], nz = n[i + 2];
    if (Math.abs(ny) > 0.45 || Math.abs(nz) < 0.7) continue;
    const t = (v[i] - a) / (b - a);
    if (t < 0 || t >= 1) continue;
    const faixa = Math.floor(t * quantas);
    const lado = faixa % 2 === 0 ? 1 : -1;
    if (Math.sign(nz) !== lado) continue;
    const s = v[i + 2] * lado;
    if (!melhor[faixa] || s > melhor[faixa]!.s) melhor[faixa] = { i, s };
  }
  const out: number[][] = [];
  for (const mm of melhor) {
    if (!mm) continue;
    const i = mm.i;
    out.push([v[i] + n[i] * 0.03, v[i + 1] + n[i + 1] * 0.03, v[i + 2] + n[i + 2] * 0.03]);
  }
  return out;
}
