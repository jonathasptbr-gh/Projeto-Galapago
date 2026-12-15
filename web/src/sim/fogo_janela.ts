/**
 * Fogo da JANELA (P27, 2026-12-04): monta a grade de fogo (`fogo.ts`) a partir
 * do mapa 80×80, da vegetação e dos selos de relevo, e decide o raio da
 * tempestade seca. Puro: sem DOM, `three` nem `Math.random`.
 *
 * - Ficha de cada célula: o bioma da G2 (`biomas[z][x]`; água fixa = sem
 *   combustível), a árvore da célula (espécie de `vegetacao.arvores`) e o
 *   sub-bosque (bioma com chão vegetado).
 * - Cratera e aterro deixam terra exposta: a célula perde o combustível de vez
 *   (aceiro), como a planta que o fundo da cratera já perde.
 */

import {
  type AmbienteFogo,
  type FichaCombustivel,
  Fogo,
  biomaFogoDoRotulo,
  cfgFogoMesclada,
  fichaDaCelula,
  fichaDaCelulaMesclada,
} from './fogo';
import type { MapaGerado } from './mapa/janela';
import type { VegetacaoMapa } from './mapa/vegetacao';
import { type EdicaoRelevo, contribuicao } from './mapa/edicao_relevo';
import type { Rng } from './rng';

/** A partir deste rebaixo/aterro (unidades) a célula é terra exposta. */
export const TERRA_EXPOSTA = 0.12;

/** Biomas com sub-bosque (o mesmo critério de `planejarFlora`). */
const COM_SUB_BOSQUE = new Set(['floresta', 'planicie', 'margem', 'pantano']);

/** Grade de fogo da janela, com as fichas de combustível de cada célula. */
export function fogoDaJanela(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa | null,
  edicoes: readonly EdicaoRelevo[] = [],
  cfg: unknown = {},
  /**
   * L7 (`OTIM.fogoRapido`): o mesmo resultado, valor a valor, sem a chave em
   * texto nem o objeto por célula e com a configuração mesclada uma vez
   * (3–3,5 → ~1 ms no Node; 7–11 ms no aparelho na `prep_extras`).
   */
  rapido = true,
): Fogo {
  if (rapido) return fogoDaJanelaRapido(mapa, vegetacao, edicoes, cfg);
  const fogo = new Fogo(mapa.largura, mapa.altura, mapa.origem, mapa.semente, cfg);
  const arvores = new Map<number, string>();
  for (const a of vegetacao?.arvores ?? []) {
    const lx = Math.floor(a.x) - mapa.origem[0], lz = Math.floor(a.z) - mapa.origem[1];
    if (lx < 0 || lz < 0 || lx >= mapa.largura || lz >= mapa.altura) continue;
    arvores.set(lz * mapa.largura + lx, a.especie);
  }
  // A ficha só depende de (bioma, espécie, sub-bosque): umas poucas dezenas
  // por janela. Montá-la célula a célula mesclava a configuração 6400 vezes
  // (~100 ms na troca de janela, o engasgo medido no aparelho em 2026-12-10).
  // `definirCelula` copia os valores, então a mesma ficha serve a várias.
  const fichas = new Map<string, ReturnType<typeof fichaDaCelula>>();
  for (let z = 0; z < mapa.altura; z++) {
    for (let x = 0; x < mapa.largura; x++) {
      const rotulo = mapa.biomas[z]?.[x] ?? 'planicie';
      const agua = rotulo === 'oceano' || mapa.celulas[z]?.[x] === '~';
      const bioma = agua ? 'agua' : biomaFogoDoRotulo(rotulo);
      const arvore = agua ? null : arvores.get(z * mapa.largura + x) ?? null;
      const subBosque = !agua && COM_SUB_BOSQUE.has(rotulo);
      const chave = `${bioma}|${arvore ?? ''}|${subBosque ? 1 : 0}`;
      let ficha = fichas.get(chave);
      if (!ficha) {
        ficha = fichaDaCelula(bioma, arvore, subBosque, cfg);
        fichas.set(chave, ficha);
      }
      fogo.definirCelula({ x, y: z }, ficha);
    }
  }
  for (const e of edicoes) aplicarSeloAoFogo(fogo, e);
  return fogo;
}

/** `fogoDaJanela` pelo caminho barato: as mesmas fichas, nas mesmas células. */
function fogoDaJanelaRapido(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa | null,
  edicoes: readonly EdicaoRelevo[],
  cfg: unknown,
): Fogo {
  const fogo = new Fogo(mapa.largura, mapa.altura, mapa.origem, mapa.semente, cfg);
  const L = mapa.largura;
  // A espécie da última árvore de cada célula (o `Map.set` de antes também fica com a última).
  const arvores: Array<string | undefined> = new Array(L * mapa.altura);
  for (const a of vegetacao?.arvores ?? []) {
    const lx = Math.floor(a.x) - mapa.origem[0], lz = Math.floor(a.z) - mapa.origem[1];
    if (lx < 0 || lz < 0 || lx >= L || lz >= mapa.altura) continue;
    arvores[lz * L + lx] = a.especie;
  }
  const c = cfgFogoMesclada(cfg);
  // Ficha gravada por (bioma, espécie, sub-bosque); sem árvore, por rótulo do mapa.
  const porChave = new Map<string, FichaCombustivel>();
  const ficha = (bioma: ReturnType<typeof biomaFogoDoRotulo>, arvore: string | null, subBosque: boolean): FichaCombustivel => {
    const chave = `${bioma}|${arvore ?? ''}|${subBosque ? 1 : 0}`;
    let f = porChave.get(chave);
    if (!f) porChave.set(chave, (f = Fogo.fichaGravada(fichaDaCelulaMesclada(bioma, arvore, subBosque, c))));
    return f;
  };
  const semArvore = new Map<string, FichaCombustivel>();
  const fichaAgua = (): FichaCombustivel => ficha('agua', null, false);
  for (let z = 0; z < mapa.altura; z++) {
    const linhaBioma = mapa.biomas[z];
    const linhaCel = mapa.celulas[z];
    for (let x = 0; x < L; x++) {
      const i = z * L + x;
      const rotulo = linhaBioma?.[x] ?? 'planicie';
      const agua = rotulo === 'oceano' || linhaCel?.[x] === '~';
      let f: FichaCombustivel;
      if (agua) {
        f = fichaAgua();
      } else {
        const arvore = arvores[i];
        if (arvore !== undefined) {
          f = ficha(biomaFogoDoRotulo(rotulo), arvore, COM_SUB_BOSQUE.has(rotulo));
        } else {
          let g = semArvore.get(rotulo);
          if (!g) semArvore.set(rotulo, (g = ficha(biomaFogoDoRotulo(rotulo), null, COM_SUB_BOSQUE.has(rotulo))));
          f = g;
        }
      }
      fogo.definirIndice(i, f);
    }
  }
  for (const e of edicoes) aplicarSeloAoFogo(fogo, e);
  return fogo;
}

/** O selo de relevo tira o combustível das células que viram terra exposta. */
export function aplicarSeloAoFogo(fogo: Fogo, e: EdicaoRelevo): number {
  const [ox, oz] = fogo.origem;
  const r = Math.ceil(e.raio) + 1;
  let n = 0;
  for (let z = Math.floor(e.z) - r; z <= Math.floor(e.z) + r; z++) {
    for (let x = Math.floor(e.x) - r; x <= Math.floor(e.x) + r; x++) {
      const c = { x: x - ox, y: z - oz };
      if (!fogo.dentro(c)) continue;
      if (Math.abs(contribuicao(e, x + 0.5, z + 0.5)) < TERRA_EXPOSTA) continue;
      fogo.removerCombustivel(c, true);
      n++;
    }
  }
  return n;
}

/**
 * Raio da TEMPESTADE SECA (decisão do operador: raro). Só em tempestade com
 * pouca chuva; a chance por segundo é `porSegundo`. Devolve a célula local que
 * o raio atinge, ou `null`. O `rng` é da sessão (semente fixa).
 */
export function raioDaTempestade(
  rng: Rng,
  tipoClima: string,
  chuva: number,
  dt: number,
  largura: number,
  altura: number,
  porSegundo = 1 / 240,
  chuvaMax = 0.3,
): { x: number; y: number } | null {
  if (tipoClima !== 'tempestade' || !(chuva < chuvaMax) || !(dt > 0)) return null;
  if (rng.next() >= porSegundo * dt) return null;
  return { x: Math.floor(rng.next() * largura), y: Math.floor(rng.next() * altura) };
}

/** Ambiente do fogo sem vento local (o `main` soma o campo de vento por célula). */
export type { AmbienteFogo };
