/**
 * O custo de um lugar do mundo, sem navegador: o que o preparo da janela planta em volta
 * dele, somado em células de `CELULA` u e lido no retângulo que a câmera vê. Serve à
 * varredura dos piores lugares (`bench/piores_lugares.mjs`) e ao teste que reprova a
 * estação do MAPA DE TESTES que deixou de ser pesada (`tests/estacoes_pesadas.test.ts`).
 *
 * O `peso` só ordena lugares (não é ms medido): os multiplicadores estão em `PESOS`. O
 * custo de verdade (chamadas, triângulos, fragmentos) sai do navegador, na segunda metade
 * da varredura.
 */
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { resumoDaFlora, type ResumoFlora } from '../src/sim/flora_plano';
import { floraDoJogo } from '../tests/apoio/flora';

/** Lado da célula da conta (u); a janela tem 80. */
export const CELULA = 2;

/** O que se soma em cada célula. */
export const MEDIDAS = [
  'cartoes', 'cerdas', 'junco', 'folhas', 'pedrisco', 'planta', 'planta_tri', 'copa_tri', 'rocha_tri', 'sombra_tri', 'arvores', 'salgueiros', 'urze', 'boia', 'agua', 'queda',
] as const;
export type Medida = (typeof MEDIDAS)[number];
export type Custo = Record<Medida, number>;
const N = MEDIDAS.length;
const I = Object.fromEntries(MEDIDAS.map((m, i) => [m, i])) as Record<Medida, number>;

/**
 * Quanto cada medida pesa na ordem dos lugares. Triângulo de copa e de planta conta o
 * vértice e a folha que ele pinta; a água, pela fração da tela (é o que mais custa por
 * pixel: reflexo, luz e refração, 15,75 ms com a tela na beira do lago, no S24).
 */
const PESOS: Partial<Record<Medida, number>> = {
  cartoes: 0.8e-3, cerdas: 0.4e-3, junco: 1.5e-3, folhas: 0.8e-3, pedrisco: 0.8e-3,
  planta_tri: 25e-6, copa_tri: 40e-6, rocha_tri: 15e-6, sombra_tri: 20e-6,
};
const PESO_DA_AGUA = 16;

export function pesoDe(c: Custo, celulas: number): number {
  let p = PESO_DA_AGUA * (c.agua / Math.max(1, celulas));
  for (const m of MEDIDAS) p += c[m] * (PESOS[m] ?? 0);
  return p;
}

/** Células de um pedaço do mundo: a origem (u), quantas por lado e as medidas seguidas. */
export interface Grade {
  x0: number;
  z0: number;
  lado: number;
  v: Float32Array;
  /** 1 onde ela fica de pé à vontade: seco, manso, fora de árvore e pedra. */
  livre: Uint8Array;
  /** Tempo do preparo (ms) deste pedaço, nesta máquina. */
  ms: number;
}

let resumo: ResumoFlora | null = null;
const triDe = (malha: string): number => resumo?.meshes[malha]?.tri ?? 0;

/** As medidas da janela de origem `(ox, oz)`; `chunks` limita aos pedidos (o teste mede só em volta da estação). */
export function gradeDaJanela(ox: number, oz: number, semente: number, chunks?: [number, number][]): Grade {
  resumo ??= resumoDaFlora(floraDoJogo());
  const largura = 5 * TAMANHO_CHUNK, lado = largura / CELULA;
  const d = prepararJanela(ox, oz, semente, chunks, [], resumo);
  const v = new Float32Array(lado * lado * N), livre = new Uint8Array(lado * lado).fill(1);
  const celula = (x: number, z: number): number => {
    const i = Math.floor((x - ox) / CELULA), j = Math.floor((z - oz) / CELULA);
    return i < 0 || j < 0 || i >= lado || j >= lado ? -1 : j * lado + i;
  };
  const soma = (x: number, z: number, m: Medida, q: number): void => {
    const k = celula(x, z);
    if (k >= 0) v[k * N + I[m]] += q;
  };
  const daMatriz = (a: Float32Array | undefined, de: number, n: number, m: Medida, q: number): void => {
    for (let k = de; a && k < de + n; k++) soma(a[k * 16 + 12], a[k * 16 + 14], m, q);
  };
  for (const { lote: l } of d.gramaChunks) {
    daMatriz(l.matrizesCartoes, 0, l.cartoes, 'cartoes', 1);
    daMatriz(l.matrizesTufos, 0, l.tufos, 'cerdas', 1);
    daMatriz(l.matrizesFlores, 0, l.flores, 'cerdas', 1);
    daMatriz(l.matrizesBeira, 0, l.beira, 'junco', 1);
    daMatriz(l.folhas?.matrizes, 0, (l.folhas?.matrizes.length ?? 0) / 16, 'folhas', 1);
    daMatriz(l.pedras?.matrizesCartoes, 0, (l.pedras?.matrizesCartoes.length ?? 0) / 16, 'pedrisco', 1);
    daMatriz(l.pedras?.matrizesPedras, 0, (l.pedras?.matrizesPedras.length ?? 0) / 16, 'pedrisco', 2);
  }
  for (const { flora: f, colisores } of d.floras ?? []) {
    for (const g of f.grupos) {
      const tri = triDe(g.malha), copa = g.tipo === 'copa' || g.tipo === 'copa_caida', rocha = g.tipo === 'rocha';
      daMatriz(f.matrizes, g.inicio, g.quantidade, copa ? 'copa_tri' : rocha ? 'rocha_tri' : 'planta_tri', tri);
      if (g.sombra) daMatriz(f.matrizes, g.inicio, g.quantidade, 'sombra_tri', tri);
      if (!copa && !rocha && g.tipo !== 'tronco') daMatriz(f.matrizes, g.inicio, g.quantidade, 'planta', 1);
      if (g.tipo === 'urze') daMatriz(f.matrizes, g.inicio, g.quantidade, 'urze', 1);
      if (g.tipo === 'copa') daMatriz(f.matrizes, g.inicio, g.quantidade, 'arvores', 1);
      if (/^Folhas_Salgueiro/.test(g.malha)) daMatriz(f.matrizes, g.inicio, g.quantidade, 'salgueiros', 1);
    }
    // As pedras da água, numa malha só: cada triângulo no lugar dele, todos com sombra.
    const p = f.pedras;
    for (let k = 0; p && k < p.indices.length; k += 3) {
      const o = 3 * p.indices[k];
      for (const m of ['rocha_tri', 'sombra_tri'] as const) soma(p.posicoes[o], p.posicoes[o + 2], m, 1);
    }
    for (const c of colisores ?? []) for (const [x, z] of [[c.ax, c.az], [c.bx, c.bz], [(c.ax + c.bx) / 2, (c.az + c.bz) / 2]]) {
      const k = celula(x, z);
      if (k >= 0) livre[k] = 0;
    }
  }
  for (const p of plantasDaBeiraDoRelevo(ox, oz, ox + largura, oz + largura, semente)) if (p.tipo === 'nenufar') soma(p.x, p.z, 'boia', 1);
  for (const a of d.vegetacao.arvores) if (celula(a.x, a.z) >= 0) livre[celula(a.x, a.z)] = 0;
  const pedidos = chunks && new Set(chunks.map(String));
  for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) {
    const k = j * lado + i, x = ox + (i + 0.5) * CELULA, z = oz + (j + 0.5) * CELULA;
    if (pedidos && !pedidos.has(`${Math.floor(x / TAMANHO_CHUNK)},${Math.floor(z / TAMANHO_CHUNK)}`)) continue;
    const a = aguaFixaEm(x, z, semente);
    if (a) {
      v[k * N + I.agua] = 1;
      livre[k] = 0;
      // A queda: o nível da água muda de verdade dentro da célula.
      for (const [dx, dz] of [[CELULA, 0], [0, CELULA]]) {
        const b = aguaFixaEm(x + dx, z + dz, semente);
        if (b) v[k * N + I.queda] = Math.max(v[k * N + I.queda], Math.abs(b.nivel - a.nivel));
      }
    } else if (livre[k] && inclinacaoJogoEm(x, z, semente) > 25) livre[k] = 0;
  }
  return { x0: ox, z0: oz, lado, v, livre, ms: d.ms.totalMs };
}

/** O meio lado e o meio fundo (u, no chão) do que a câmera vê: em pé e deitado, no zoom de partida. */
export const QUADROS_DA_VISTA = { em_pe: [4.2, 12], deitado: [9.4, 5.4] } as const;

/** Soma as medidas na vista de `(x, z)` com a câmera em `yaw`; devolve também quantas células entraram. */
export function custoNaVista(grades: (x: number, z: number) => Grade | null, x: number, z: number, yaw: number, [lado, fundo]: readonly [number, number]): { custo: Custo; celulas: number } {
  const custo = Object.fromEntries(MEDIDAS.map((m) => [m, 0])) as Custo;
  const s = Math.sin(yaw), c = Math.cos(yaw), r = Math.hypot(lado, fundo);
  let celulas = 0;
  for (let gz = Math.floor((z - r) / CELULA); gz <= Math.floor((z + r) / CELULA); gz++) {
    for (let gx = Math.floor((x - r) / CELULA); gx <= Math.floor((x + r) / CELULA); gx++) {
      const px = (gx + 0.5) * CELULA, pz = (gz + 0.5) * CELULA, dx = px - x, dz = pz - z;
      if (Math.abs(dx * c - dz * s) > lado || Math.abs(dx * s + dz * c) > fundo) continue;
      const g = grades(px, pz);
      if (!g) continue;
      celulas++;
      const k = (Math.floor((pz - g.z0) / CELULA) * g.lado + Math.floor((px - g.x0) / CELULA)) * N;
      MEDIDAS.forEach((m, i) => { custo[m] = m === 'queda' ? Math.max(custo[m], g.v[k + i]) : custo[m] + g.v[k + i]; });
    }
  }
  return { custo, celulas };
}

/** Ela cabe ali e o chão atrás dela (de onde a câmera olha) não sobe na frente da lente. */
export function serveDeEstacao(g: Grade, x: number, z: number, yaw: number, semente: number): boolean {
  if (!g.livre[Math.floor((z - g.z0) / CELULA) * g.lado + Math.floor((x - g.x0) / CELULA)]) return false;
  const h = alturaJogoEm(x, z, semente);
  return [4, 8, 12, 18].every((q) => alturaJogoEm(x + Math.sin(yaw) * q, z + Math.cos(yaw) * q, semente) - h < 0.6 * q);
}
