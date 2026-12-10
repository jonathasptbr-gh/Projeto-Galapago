/**
 * FLORA DETALHADA — as malhas autorais da mata no mundo procedural em chunks.
 *
 * A F6 trocou a mata detalhada por cilindros e icosaedros (`world_gen.construirMata`)
 * para caber na janela. Este módulo devolve o desenho detalhado: baixa
 * `web/public/data/flora.json` (as cinco árvores refeitas pela oficina com
 * `node tools/flora/cli.mjs --pack` em 2026-12-04; o resto vem da cena
 * histórica), pareia tronco+copa por espécie e instancia as
 * samambaias, o sub-bosque, as rochas e os troncos caídos — com os MESMOS
 * materiais da cena antiga (vento, folhagem, neve e oclusão), não um Lambert
 * sem patch.
 *
 * Três decisões que sustentam o resto:
 *
 * - **Asset separado**: 2,2 MB de JSON (`fetch` com cache de uma promessa), sem
 *   `n` (o `makeGeometry` recomputa) e sem `mundo`/`batches`. O `cena.json` de
 *   8 MB de onde ele saiu foi removido com o mundo antigo (`?mundo=antigo`) em
 *   2026-12-02: o `flora.json` é agora o asset-fonte da flora detalhada. Se o `fetch`
 *   falhar, o chamador cai na mata simples da F6 — o jogo não quebra.
 * - **Escala**: as malhas antigas têm 8,5–13,7 unidades de altura. A escala de
 *   cada espécie aqui é derivada para a árvore detalhada ter a MESMA altura
 *   total da árvore simples que ela substitui (~0,47–0,60), e não o
 *   `transform` original de 0,77–1,23 da cena antiga: a janela procedural usa
 *   o mesmo lobo de 1,4 unidade e a mesma câmera de 25, mas as árvores simples
 *   da F6 já estão nessa escala. Samambaias, sub-bosque, rochas e caídos ficam
 *   na escala antiga (0,2–1,3), que é a que conversa com a grama (tufos de
 *   0,12–0,32) e com o lobo.
 * - **Planejamento puro**: `planejarFlora` não toca em WebGL — devolve a lista
 *   de instâncias (malha, posição de mundo, giro, escala, cor). É o que os
 *   testes cobrem; `criarSistemaFlora` só transforma essa lista em
 *   `InstancedMesh`.
 */

import * as THREE from 'three';
import type { MeshData } from './types';
import { makeBarkMaterial, makeGeometry, makeLeafMaterial, type WindUniforms } from './world';
import { aplicarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import type { ChaoUniforms } from './chao_view';
import { escombrosDasCrateras, fundoDeCratera, type EdicaoRelevo } from './sim/mapa/edicao_relevo';
import { hash2 } from './sim/mapa/ruido';
import { ALTURA_NIVEL } from './sim/natureza';
import { baseNaPegada } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';
import type { ArvoreMapa, VegetacaoMapa } from './sim/mapa/vegetacao';
import { ESPECIES_F1, type EspecieF1 } from './sim/mapa/flora_f1';
import superficieJson from './data/superficie.json';

// --- asset ------------------------------------------------------------------

export interface MalhaFlora {
  /** Posições (x,y,z por vértice) — mesma ordem de `types.MeshData.v`. */
  v: number[];
  /** Cor por vértice em hex (`#rrggbb`), como no `cena.json`. */
  c: string[];
  /** Triângulos da malha (conveniência para orçamento; `c.length / 3`). */
  tri?: number;
}

export interface FloraAsset {
  meta?: {
    malhas?: number;
    vertices?: number;
    triangulos?: number;
    fonte_gerado?: string | null;
    semente?: number | null;
    [chave: string]: unknown;
  };
  meshes: Record<string, MalhaFlora>;
}

/**
 * Busca o asset uma vez e memoriza a promessa (não o resultado): duas chamadas
 * concorrentes fazem um `fetch` só. Falha vira `null` com um aviso — nunca
 * rejeita, porque o chamador tem o caminho simples da F6.
 */
let promessaFlora: Promise<FloraAsset | null> | null = null;

export function carregarFloraDetalhada(): Promise<FloraAsset | null> {
  if (!promessaFlora) {
    promessaFlora = (async () => {
      const url = `${import.meta.env.BASE_URL}data/flora.json`;
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      return validarFlora(await resposta.json());
    })().catch((erro: unknown) => {
      console.warn('[flora] asset detalhado indisponível; fica a mata simples da F6:', erro);
      return null;
    });
  }
  return promessaFlora;
}

/** Confere o formato mínimo; um asset corrompido cai no caminho simples. */
export function validarFlora(json: unknown): FloraAsset {
  const obj = json as FloraAsset;
  if (!obj || typeof obj !== 'object' || !obj.meshes || typeof obj.meshes !== 'object') {
    throw new Error('flora.json sem `meshes`');
  }
  const nomes = Object.keys(obj.meshes);
  if (!nomes.length) throw new Error('flora.json sem malhas');
  for (const nome of nomes) {
    const malha = obj.meshes[nome];
    if (!malha || !Array.isArray(malha.v) || !Array.isArray(malha.c)) {
      throw new Error(`flora.json: malha ${nome} sem v/c`);
    }
    if (malha.v.length !== malha.c.length * 3) {
      throw new Error(`flora.json: ${nome} com v/c fora de proporção`);
    }
  }
  return obj;
}

/**
 * Árvores da F1 (oficiais desde 2026-12-04): somadas ao asset congelado, que
 * não muda. Falha vira `null` e o chamador fica com a flora de antes (a árvore
 * F1 cai na espécie-base, nunca some).
 */
let promessaF1: Promise<FloraAsset | null> | null = null;
export function carregarFloraF1(): Promise<FloraAsset | null> {
  if (!promessaF1) {
    promessaF1 = (async () => {
      const base = await carregarFloraDetalhada();
      if (!base) return null;
      const url = `${import.meta.env.BASE_URL}data/flora_f1.json`;
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const novos = validarFlora(await resposta.json());
      for (const especie of ESPECIES_F1) {
        if (variantesDaEspecie(novos, especie).length !== 2) throw new Error(`F1 sem par de variantes: ${especie}`);
      }
      for (const nome of Object.keys(novos.meshes)) {
        if (base.meshes[nome]) throw new Error(`F1 colide com a malha congelada: ${nome}`);
      }
      return { meta: base.meta, meshes: { ...base.meshes, ...novos.meshes } };
    })().catch((erro: unknown) => {
      console.warn('[flora] árvores F1 indisponíveis; fica a flora anterior:', erro);
      return null;
    });
  }
  return promessaF1;
}

/**
 * Malhas do estilo novo (`node tools/flora/cli-estilo.mjs`), todas com normais
 * (`n`) e os mesmos nomes do asset: copas `Folhas_*` em cartões de folha
 * (E3); samambaias, rochas e o tronco caído refeitos com cor e normal por
 * vértice (E4). Só é buscado quando o estilo novo é ligado; falha deixa as
 * malhas de antes.
 */
export const PREFIXOS_ESTILO = ['Folhas_', 'Samambaias_', 'Rochas_', 'Troncos_caidos'] as const;
export function estilizavel(nome: string): boolean {
  return PREFIXOS_ESTILO.some((p) => nome.startsWith(p));
}
export interface MalhaFloraEstilo extends MalhaFlora {
  n: number[];
}
let promessaEstilo: Promise<Record<string, MalhaFloraEstilo> | null> | null = null;
export function carregarFloraEstilo(): Promise<Record<string, MalhaFloraEstilo> | null> {
  if (!promessaEstilo) {
    promessaEstilo = (async () => {
      const url = `${import.meta.env.BASE_URL}data/flora_estilo.json`;
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      return validarFloraEstilo(await resposta.json());
    })().catch((erro: unknown) => {
      console.warn('[flora] malhas do estilo novo indisponíveis; ficam as de antes:', erro);
      return null;
    });
  }
  return promessaEstilo;
}

export function validarFloraEstilo(json: unknown): Record<string, MalhaFloraEstilo> {
  const asset = validarFlora(json);
  for (const [nome, malha] of Object.entries(asset.meshes)) {
    const n = (malha as Partial<MalhaFloraEstilo>).n;
    if (!estilizavel(nome) || !Array.isArray(n) || n.length !== malha.v.length) {
      throw new Error(`flora_estilo.json: ${nome} sem normais ou fora das malhas do estilo`);
    }
  }
  return asset.meshes as Record<string, MalhaFloraEstilo>;
}

// --- planejamento (puro) ----------------------------------------------------

export type EspecieFlora = 'mata' | 'figueira' | 'emergente' | 'arvoreta' | 'palmeira' | EspecieF1;

export type TipoFlora = 'tronco' | 'copa' | 'samambaia' | 'sub_bosque' | 'rocha' | 'tronco_caido';

export interface ItemFlora {
  tipo: TipoFlora;
  /** Nome da malha no asset (`Troncos_Mata_0`, `Folhas_Mata_0`, ...). */
  malha: string;
  x: number;
  y: number;
  z: number;
  /** Rotação em torno de Y, em radianos. */
  giro: number;
  /** Escala local (x, y, z) — o giro é aplicado antes dela. */
  escala: [number, number, number];
  /** Multiplicador de cor da instância (1 = cor da malha). */
  cor: number;
  /** A instância entra no mapa de sombra? */
  sombra: boolean;
  /** Índice em `vegetacao.arvores` quando o item é tronco/copa. */
  arvore?: number;
}

export interface PlanoFlora {
  itens: ItemFlora[];
  /** Quantas árvores da vegetação ganharam tronco+copa (as duas instâncias). */
  arvores: number;
  /** Itens de sub-bosque (samambaias + sub-bosque + rochas + caídos). */
  subBosque: number;
  contagens: Record<TipoFlora, number>;
  /** Nomes de malha do asset efetivamente usados (ordem ordenada). */
  malhas: string[];
  triangulos: number;
}

/**
 * Escala por espécie. Derivada da altura total da árvore simples que a F6
 * desenha (`world_gen.construirMata`, fator 1): mata 5,58 · figueira 4,95 ·
 * emergente 8,31 · arvoreta 2,99 · palmeira 4,73 unidades. Dividida pela altura
 * da malha antiga (11,77 · 8,51 · 13,75 · 5,43 · 8,29) dá 0,474 · 0,582 ·
 * 0,604 · 0,551 · 0,571. Ou seja: a troca de malha não muda a silhueta que o
 * jogador já vê; só devolve o detalhe. O `ESCALA_FLORA` abaixo é o botão único
 * de ajuste fino (1 = casar com a mata simples atual; 0,12 deixaria a árvore
 * com a altura do lobo e a samambaia com 8 cm).
 */
export const ESCALA_ARVORE: Readonly<Record<EspecieFlora, number>> = {
  mata: 0.474,
  figueira: 0.582,
  emergente: 0.604,
  arvoreta: 0.551,
  palmeira: 0.571,
  carvalho: 0.55,
  macieira: 0.55,
  cerejeira: 0.47,
  castanheiro: 0.55,
  butia: 0.75,
  conifera: 0.85,
};

/** Fator global de ajuste da árvore detalhada (1 = silhueta da mata atual). */
export const ESCALA_FLORA = 1;

/** Quantas variantes `_0/_1/...` a vegetação usa por espécie. */
const ESPECIES: readonly EspecieFlora[] = ['mata', 'figueira', 'emergente', 'arvoreta', 'palmeira', ...ESPECIES_F1];

// Sais fixos do planejamento (mesma ideia dos sais de `sim/mapa/vegetacao`).
const SAL_VARIANTE = 31013;
const SAL_COR = 32003;
const SAL_SUB_VARIANTE = 34019;
const SAL_SUB_X = 35023;
const SAL_SUB_Z = 36007;
const SAL_SUB_GIRO = 37003;
const SAL_SUB_ESCALA = 38011;
const SAL_SUB_COR = 39019;

interface SpecSubBosque {
  tipo: TipoFlora;
  prefixo: string;
  /** Sal do sorteio da célula (cada tipo tem o seu). */
  sal: number;
  /** Probabilidade por célula de floresta/planície (densidade baixa). */
  prob: number;
  escalaMin: number;
  escalaMax: number;
  /**
   * A instância projeta sombra? Desde a E8 todo o sub-bosque projeta (pedido
   * do operador): ≈ +160 draw calls e +73k tri no passe de sombra.
   */
  sombra: boolean;
}

/**
 * Sub-bosque: probabilidades por célula (janela de 80×80 ≈ 3–6 mil células de
 * terra). Samambaia é a malha cara (800 tri), por isso é a mais rara; o
 * sub-bosque tem 119; rocha 40; caído 222.
 */
const SUB_BOSQUE: readonly SpecSubBosque[] = [
  { tipo: 'samambaia', prefixo: 'Samambaias', sal: 41003, prob: 0.05, escalaMin: 0.55, escalaMax: 1.13, sombra: true },
  { tipo: 'sub_bosque', prefixo: 'Sub_bosque', sal: 42013, prob: 0.08, escalaMin: 0.55, escalaMax: 1.3, sombra: true },
  { tipo: 'rocha', prefixo: 'Rochas', sal: 43003, prob: 0.015, escalaMin: 0.2, escalaMax: 0.69, sombra: true },
  { tipo: 'tronco_caido', prefixo: 'Troncos_caidos', sal: 44017, prob: 0.006, escalaMin: 0.82, escalaMax: 1.2, sombra: true },
];

export interface OpcoesPlanoFlora {
  /** Multiplica só a densidade do sub-bosque (1 = padrão; 0 = desliga). */
  densidadeSubBosque?: number;
  /**
   * Altura do chão em unidades de mundo (T2 do relevo contínuo). Dada, a base
   * da árvore é o menor chão da pegada do tronco e o sub-bosque nasce no chão do
   * ponto; ausente, o nível da célula × `ALTURA_NIVEL` (mapa por nível).
   */
  alturaChao?: (x: number, z: number) => number;
  /**
   * Crateras do jogador (T6): no fundo delas não fica árvore nem sub-bosque, e
   * nascem pedras pequenas de escombro (a terra vem dos pesos do chão).
   */
  crateras?: readonly EdicaoRelevo[];
}

/** Raio da pegada do tronco na encosta (o menor chão dela é a base). */
const PEGADA_TRONCO = 0.25;

function limitar01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Tronco e copa da variante `variante` da espécie, se o asset tiver o par. */
export function parDaEspecie(
  asset: FloraAsset,
  especie: EspecieFlora,
  variante: number,
): { tronco: string; copa: string } | null {
  const t = `Troncos_${especie[0].toUpperCase()}${especie.slice(1)}_${variante}`;
  const par = { tronco: t, copa: t.replace('Troncos_', 'Folhas_') };
  return asset.meshes[par.tronco] && asset.meshes[par.copa] ? par : null;
}

/** Variantes que o asset traz para a espécie (`Troncos_Mata_0/1` → 2). */
export function variantesDaEspecie(asset: FloraAsset, especie: EspecieFlora): number[] {
  const prefixo = `Troncos_${especie[0].toUpperCase()}${especie.slice(1)}_`;
  const out: number[] = [];
  for (const nome of Object.keys(asset.meshes)) {
    if (!nome.startsWith(prefixo)) continue;
    const sufixo = nome.slice(prefixo.length);
    if (/^\d+$/.test(sufixo) && parDaEspecie(asset, especie, Number(sufixo))) out.push(Number(sufixo));
  }
  return out.sort((a, b) => a - b);
}

/**
 * Malhas de um prefixo: `Samambaias` → `Samambaias_0/1/2`; `Troncos_caidos`
 * (sem sufixo numérico) → ele mesmo. A ordem é estável para o sorteio.
 */
export function malhasDoPrefixo(asset: FloraAsset, prefixo: string): string[] {
  const out: string[] = [];
  if (asset.meshes[prefixo]) out.push(prefixo);
  for (const nome of Object.keys(asset.meshes)) {
    if (!nome.startsWith(`${prefixo}_`)) continue;
    if (/^\d+$/.test(nome.slice(prefixo.length + 1))) out.push(nome);
  }
  return out.sort();
}

/** Cor da instância a partir do `tom` da árvore (0,85–1,15 na sim). */
function corDaArvore(a: ArvoreMapa, celulaX: number, celulaZ: number): number {
  const tom = 0.86 + 0.14 * limitar01((a.tom - 0.85) / 0.3);
  return tom * (0.97 + 0.06 * hash2(celulaX, celulaZ, SAL_COR));
}

/** A célula de mundo já tem POI (clareira/ninho/selo)? Evita plantar em cima. */
function dentroDePoi(pois: VegetacaoMapa['pois'], x: number, z: number): boolean {
  for (const poi of pois) {
    if (Math.hypot(x - poi.x, z - poi.z) <= poi.raio + 0.8) return true;
  }
  return false;
}

/**
 * Lista de instâncias da flora para uma janela. Puro: mesma entrada (mapa,
 * vegetação, asset), mesma saída; sem WebGL, sem `Math.random`.
 *
 * - árvores: uma entrada de tronco e uma de copa por árvore, pareadas pela
 *   variante (`_0/_1` sorteada por hash da célula), em coordenada de MUNDO e
 *   com a base em `nivel * ALTURA_NIVEL`;
 * - sub-bosque: no máximo um item de cada tipo por célula de floresta/planície,
 *   fora de água, POI, célula de árvore e da margem de 1 célula da janela.
 *
 * A "pegada" da `Superficie` é dinâmica (nasce do que o lobo pisa em tempo de
 * jogo) e não existe no planejamento; o que dá para evitar aqui é a clareira
 * do selo, os POIs de ninho/clareira e a célula do tronco.
 */
export function planejarFlora(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  asset: FloraAsset,
  opcoes: OpcoesPlanoFlora = {},
): PlanoFlora {
  const densidadeSub = Math.max(0, opcoes.densidadeSubBosque ?? 1);
  const itens: ItemFlora[] = [];
  const contagens: Record<TipoFlora, number> = {
    tronco: 0,
    copa: 0,
    samambaia: 0,
    sub_bosque: 0,
    rocha: 0,
    tronco_caido: 0,
  };
  const usadas = new Set<string>();

  // --- árvores: tronco + copa pareados -------------------------------------
  const variantesPorEspecie = new Map<EspecieFlora, number[]>();
  for (const especie of ESPECIES) variantesPorEspecie.set(especie, variantesDaEspecie(asset, especie));

  const crs = opcoes.crateras ?? [];
  let arvores = 0;
  for (let i = 0; i < vegetacao.arvores.length; i++) {
    const a = vegetacao.arvores[i];
    if (crs.length && fundoDeCratera(crs, a.x, a.z)) continue;
    const especie = (a.especieF1 && variantesPorEspecie.get(a.especieF1)?.length ? a.especieF1 : a.especie) as EspecieFlora;
    const variantes = variantesPorEspecie.get(especie);
    if (!variantes || !variantes.length) continue;
    const celulaX = Math.floor(a.x);
    const celulaZ = Math.floor(a.z);
    const variante = variantes[Math.floor(hash2(celulaX, celulaZ, SAL_VARIANTE) * variantes.length) % variantes.length];
    const par = parDaEspecie(asset, especie, variante);
    if (!par) continue;
    const base = ESCALA_ARVORE[especie] * ESCALA_FLORA;
    // Os mesmos fatores da mata simples (`mundo_chunks.arvoresDaCena`), para a
    // árvore detalhada não só ter a mesma altura média: a variedade fica igual.
    const fatorAltura = 0.78 + 0.44 * limitar01((a.altura - 0.8) / 0.7);
    const fatorLargura = 0.9 + 0.2 * limitar01((a.raio - 0.55) / 0.4);
    const chao = opcoes.alturaChao;
    const y = (chao ? baseNaPegada(chao, a.x, a.z, PEGADA_TRONCO) : a.nivel * ALTURA_NIVEL) - 0.02;
    const cor = corDaArvore(a, celulaX, celulaZ);
    itens.push({
      tipo: 'tronco',
      malha: par.tronco,
      x: a.x,
      y,
      z: a.z,
      giro: a.giro,
      escala: [base * fatorLargura, base * fatorAltura, base * fatorLargura],
      cor,
      sombra: true,
      arvore: i,
    });
    itens.push({
      tipo: 'copa',
      malha: par.copa,
      x: a.x,
      y,
      z: a.z,
      giro: a.giro,
      escala: [base * fatorLargura, base * fatorAltura, base * fatorLargura],
      cor,
      sombra: true,
      arvore: i,
    });
    usadas.add(par.tronco);
    usadas.add(par.copa);
    contagens.tronco++;
    contagens.copa++;
    arvores++;
  }

  // --- sub-bosque -----------------------------------------------------------
  const celulasDeArvore = new Set<string>();
  for (const a of vegetacao.arvores) {
    celulasDeArvore.add(`${Math.floor(a.x)},${Math.floor(a.z)}`);
  }
  const malhasSub = new Map<TipoFlora, string[]>();
  for (const spec of SUB_BOSQUE) malhasSub.set(spec.tipo, malhasDoPrefixo(asset, spec.prefixo));

  let subBosque = 0;
  const margem = 1;
  for (let lz = margem; lz < mapa.altura - margem; lz++) {
    for (let lx = margem; lx < mapa.largura - margem; lx++) {
      const nivel = mapa.alturas?.[lz]?.[lx];
      if (!Number.isFinite(nivel) || (nivel as number) <= 0) continue;
      const celula = mapa.celulas?.[lz]?.[lx];
      if (celula === '~') continue;
      const bioma = mapa.biomas?.[lz]?.[lx];
      // G2: margem e pântano também têm chão vegetado (sub-bosque de margem).
      if (bioma !== 'floresta' && bioma !== 'planicie' && bioma !== 'margem' && bioma !== 'pantano') continue;
      const wx = mapa.origem[0] + lx;
      const wz = mapa.origem[1] + lz;
      if (celulasDeArvore.has(`${wx},${wz}`)) continue;
      if (dentroDePoi(vegetacao.pois, wx + 0.5, wz + 0.5)) continue;

      for (const spec of SUB_BOSQUE) {
        if (hash2(wx, wz, spec.sal) >= spec.prob * densidadeSub) continue;
        const lista = malhasSub.get(spec.tipo) ?? [];
        if (!lista.length) continue;
        const malha = lista[Math.floor(hash2(wx, wz, SAL_SUB_VARIANTE) * lista.length) % lista.length];
        const escala = spec.escalaMin + hash2(wx, wz, SAL_SUB_ESCALA) * (spec.escalaMax - spec.escalaMin);
        const x = wx + 0.15 + hash2(wx, wz, SAL_SUB_X) * 0.7;
        const z = wz + 0.15 + hash2(wx, wz, SAL_SUB_Z) * 0.7;
        // O jitter pode encostar na clareira mesmo com o CENTRO da célula
        // fora: o teste final é na posição da planta, não na célula.
        if (dentroDePoi(vegetacao.pois, x, z)) continue;
        if (crs.length && fundoDeCratera(crs, x, z)) continue;
        itens.push({
          tipo: spec.tipo,
          malha,
          x,
          y: (opcoes.alturaChao ? opcoes.alturaChao(x, z) : (nivel as number) * ALTURA_NIVEL) - 0.02,
          z,
          giro: hash2(wx, wz, SAL_SUB_GIRO) * Math.PI * 2,
          escala: [escala, escala, escala],
          cor: 0.82 + hash2(wx, wz, SAL_SUB_COR) * 0.18,
          sombra: spec.sombra,
        });
        usadas.add(malha);
        contagens[spec.tipo]++;
        subBosque++;
      }
    }
  }

  // Escombros: pedras pequenas no fundo das crateras, dentro do miolo do mapa
  // (a margem de 1 célula é do vizinho, como no sub-bosque).
  const rochas = malhasDoPrefixo(asset, 'Rochas');
  if (crs.length && rochas.length) {
    const x0 = mapa.origem[0] + margem, z0 = mapa.origem[1] + margem;
    const x1 = mapa.origem[0] + mapa.largura - margem, z1 = mapa.origem[1] + mapa.altura - margem;
    for (const e of escombrosDasCrateras(crs, x0, z0, x1, z1)) {
      const malha = rochas[Math.floor(hash2(Math.floor(e.x * 10), Math.floor(e.z * 10), SAL_SUB_VARIANTE) * rochas.length) % rochas.length];
      itens.push({
        tipo: 'rocha',
        malha,
        x: e.x,
        y: (opcoes.alturaChao ? opcoes.alturaChao(e.x, e.z) : 0) - 0.03,
        z: e.z,
        giro: e.giro,
        escala: [e.escala, e.escala * 0.8, e.escala],
        cor: 0.7,
        sombra: true,
      });
      usadas.add(malha);
      contagens.rocha++;
    }
  }

  const malhas = [...usadas].sort();
  let triangulos = 0;
  for (const item of itens) {
    const malha = asset.meshes[item.malha];
    triangulos += malha?.tri ?? (malha ? malha.c.length / 3 : 0);
  }

  return { itens, arvores, subBosque, contagens, malhas, triangulos };
}

// --- cena (three) -----------------------------------------------------------

export interface MateriaisFlora {
  casca: THREE.MeshLambertMaterial;
  copa: THREE.MeshLambertMaterial;
  subBosque: THREE.MeshLambertMaterial;
  /** Folhagem perene da F1: neve/chuva/vento preservados, sem queda sazonal. */
  copaPerene?: THREE.MeshLambertMaterial;
  /**
   * 1 com as copas do estilo novo: o verso do cartão NÃO inverte a normal
   * (a normal esférica já aponta para fora da copa). 0 = como sempre foi.
   */
  copaEsferica: { value: number };
}

/**
 * Copa de cartões (E3): no verso de um triângulo o three inverte a normal
 * (`DoubleSide`); com normal esférica isso escureceria metade dos cartões do
 * lado do sol. Com o uniforme em 0 o resultado é o de antes, sem recompilar
 * na troca de estilo.
 */
export function aplicarCopaEsferica(mat: THREE.MeshLambertMaterial, uniforme: { value: number }): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.uniforms.uCopaEsferica = uniforme;
    shader.fragmentShader = 'uniform float uCopaEsferica;\n' + shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      #ifdef DOUBLE_SIDED
        normal *= mix(1.0, faceDirection, uCopaEsferica);
      #endif`
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|copa-esferica`;
}

export interface CenaFlora {
  grupo: THREE.Group;
  plano: PlanoFlora;
  triangulos: number;
  /** Quantos `InstancedMesh` (≈ draw calls da flora, sem a sombra). */
  drawCalls: number;
  /** Tempo de planejamento + criação das instâncias desta janela, em ms. */
  ms: number;
  /** Tira o grupo da cena e solta os buffers de instância (geometria fica). */
  descartar(): void;
}

export interface OpcoesSistemaFlora {
  asset: FloraAsset;
  wind: WindUniforms;
  folhagem: UniformesFolhagem;
  oclusao: UniformesOclusao;
  chao: ChaoUniforms;
  /** Estilo visual inicial (novo: copas em cartões, E3; chão da mata, E4). */
  estiloNovo?: boolean;
}

export interface SistemaFlora {
  readonly materiais: MateriaisFlora;
  montar(mapa: MapaGerado, vegetacao: VegetacaoMapa, opcoes?: OpcoesPlanoFlora): CenaFlora;
  /** Remove a cena e solta os buffers de instância; geometria/material ficam. */
  descartarCena(cena: CenaFlora): void;
  /**
   * Troca as malhas entre o estilo antigo e o novo (copas em cartões, E3;
   * samambaia, rocha e tronco caído, E4) em todas as janelas de uma vez: os atributos da geometria compartilhada são trocados,
   * sem recriar instâncias nem recompilar material. O novo busca o asset na
   * primeira vez e aplica quando chegar.
   */
  setEstilo(novo: boolean): void;
  /** Descarta também as geometrias e os materiais compartilhados. */
  descartar(): void;
}

/**
 * Materiais da cena antiga, na mesma ordem de patches do construtor dela
 * (removido com o mundo antigo em 2026-12-02): vento → neve (casca) /
 * folhagem (folhas) → oclusão por último. Só copa e casca recebem oclusão
 * (tabela `MATERIAIS_OCLUSAO`), como era no caminho antigo.
 */
export function criarMateriaisFlora(opcoes: Omit<OpcoesSistemaFlora, 'asset'>, previewF1 = false): MateriaisFlora {
  const casca = makeBarkMaterial(opcoes.wind);
  aplicarNeveNoObjeto(casca, opcoes.chao, superficieJson);
  aplicarOclusao(casca, opcoes.oclusao, 'casca');

  const copaEsferica = { value: 0 };
  const copa = makeLeafMaterial(opcoes.wind, 0.3, 9, true);
  aplicarFolhagem(copa, opcoes.folhagem, true);
  aplicarCopaEsferica(copa, copaEsferica);
  aplicarOclusao(copa, opcoes.oclusao, 'folha');

  const subBosque = makeLeafMaterial(opcoes.wind, 0.22, 2.2, false);
  aplicarFolhagem(subBosque, opcoes.folhagem, false);

  if (!previewF1) return { casca, copa, subBosque, copaEsferica };
  const copaPerene = makeLeafMaterial(opcoes.wind, 0.3, 9, true);
  aplicarFolhagem(copaPerene, {
    ...opcoes.folhagem,
    uQueda: { value: 0 },
    uMistura: { value: 0 },
  }, true);
  aplicarCopaEsferica(copaPerene, copaEsferica);
  aplicarOclusao(copaPerene, opcoes.oclusao, 'folha');
  return { casca, copa, subBosque, copaPerene, copaEsferica };
}

function materialDoTipo(tipo: TipoFlora, materiais: MateriaisFlora, nome = ''): THREE.MeshLambertMaterial {
  if (tipo === 'copa' && (nome.startsWith('Folhas_Butia_') || nome.startsWith('Folhas_Conifera_')) && materiais.copaPerene) return materiais.copaPerene;
  if (tipo === 'copa') return materiais.copa;
  if (tipo === 'samambaia' || tipo === 'sub_bosque') return materiais.subBosque;
  return materiais.casca;
}

/**
 * Sistema dono da geometria e dos materiais. Uma instância por cena: os
 * materiais compilam UMA vez (o programa do patch é caro) e as geometrias são
 * compartilhadas entre as janelas do streaming. `montar` só cria os
 * `InstancedMesh` — o que muda a cada shift é a lista de matrizes.
 */
export function criarSistemaFlora(opcoes: OpcoesSistemaFlora): SistemaFlora {
  const { asset } = opcoes;
  const materiais = criarMateriaisFlora(opcoes, Boolean(asset.meshes.Folhas_Butia_0 && asset.meshes.Folhas_Conifera_0));
  const geometrias = new Map<string, THREE.BufferGeometry>();

  const geometria = (nome: string): THREE.BufferGeometry | null => {
    const cache = geometrias.get(nome);
    if (cache) return cache;
    const malha = asset.meshes[nome];
    if (!malha) return null;
    // Cópias: o `makeGeometry` corrige o winding NO ARRAY (Godot horário →
    // three anti-horário). Passar o asset direto o mutaria a cada chamada.
    const data: MeshData = {
      v: malha.v.slice(),
      n: [],
      c: malha.c.slice(),
      i: [],
      tri: malha.tri ?? malha.c.length / 3,
    };
    const geo = makeGeometry(data);
    geo.name = nome;
    geo.computeBoundingSphere();
    geometrias.set(nome, geo);
    if (estilizavel(nome)) {
      antigos.set(nome, atributosDe(geo));
      vestir(nome, geo);
    }
    return geo;
  };

  // --- estilo das malhas (E3 copas, E4 samambaia/rocha/tronco caído) ---
  // A geometria de cada malha é compartilhada por todas as janelas; trocar os
  // atributos dela troca a malha no mundo inteiro, sem tocar nas instâncias.
  interface AtributosMalha {
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    color: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    esfera: THREE.Sphere;
  }
  const antigos = new Map<string, AtributosMalha>();
  const novos = new Map<string, AtributosMalha | null>();
  let estiloNovo = false;
  let malhasEstilo: Record<string, MalhaFloraEstilo> | null = null;
  let pedido = false;

  function atributosDe(geo: THREE.BufferGeometry): AtributosMalha {
    return {
      position: geo.getAttribute('position'),
      color: geo.getAttribute('color'),
      normal: geo.getAttribute('normal'),
      esfera: geo.boundingSphere!.clone(),
    };
  }
  function novoDe(nome: string): AtributosMalha | null {
    if (!malhasEstilo) return null;
    const pronto = novos.get(nome);
    if (pronto !== undefined) return pronto;
    const malha = malhasEstilo[nome];
    const feito = malha
      ? atributosDe(makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 }))
      : null;
    novos.set(nome, feito);
    return feito;
  }
  function vestir(nome: string, geo: THREE.BufferGeometry): void {
    const antigo = antigos.get(nome);
    if (!antigo) return;
    const novo = novoDe(nome);
    const alvo = (estiloNovo && novo) || antigo;
    if (geo.getAttribute('position') === alvo.position) return;
    geo.setAttribute('position', alvo.position);
    geo.setAttribute('color', alvo.color);
    geo.setAttribute('normal', alvo.normal);
    // Esfera que cobre as duas versões: as instâncias já montadas guardam a
    // esfera da geometria e não podem ser cortadas da tela na troca.
    const esfera = antigo.esfera.clone();
    if (novo) esfera.union(novo.esfera);
    geo.boundingSphere = esfera;
  }
  function aplicarEstilo(): void {
    for (const [nome, geo] of geometrias) vestir(nome, geo);
    materiais.copaEsferica.value = estiloNovo && malhasEstilo ? 1 : 0;
  }
  const setEstilo = (novo: boolean): void => {
    estiloNovo = novo;
    if (novo && !pedido) {
      pedido = true;
      void carregarFloraEstilo().then((malhas) => {
        malhasEstilo = malhas;
        aplicarEstilo();
      });
    }
    aplicarEstilo();
  };
  setEstilo(opcoes.estiloNovo ?? false);

  const montar = (mapa: MapaGerado, vegetacao: VegetacaoMapa, opcoesPlano: OpcoesPlanoFlora = {}): CenaFlora => {
    const inicio = performance.now();
    const plano = planejarFlora(mapa, vegetacao, asset, opcoesPlano);
    const grupo = new THREE.Group();
    grupo.name = 'flora_detalhada';
    grupo.userData = {
      arvores: plano.arvores,
      subBosque: plano.subBosque,
      triangulos: plano.triangulos,
      malhas: plano.malhas.length,
      contagens: plano.contagens,
    };

    // Um InstancedMesh por malha, na ordem alfabética (determinístico e fácil
    // de ler no `children` do grupo no smoke).
    const porMalha = new Map<string, ItemFlora[]>();
    for (const item of plano.itens) {
      const lista = porMalha.get(item.malha);
      if (lista) lista.push(item);
      else porMalha.set(item.malha, [item]);
    }

    const matriz = new THREE.Matrix4();
    const posicao = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const eixoY = new THREE.Vector3(0, 1, 0);
    const escala = new THREE.Vector3();
    const cor = new THREE.Color();
    let desenhos = 0;

    for (const nome of [...porMalha.keys()].sort()) {
      const lista = porMalha.get(nome)!;
      const geo = geometria(nome);
      if (!geo) continue;
      const primeiro = lista[0];
      const mat = materialDoTipo(primeiro.tipo, materiais, nome);
      const inst = new THREE.InstancedMesh(geo, mat, lista.length);
      inst.name = `flora:${nome}`;
      inst.userData = { malha: nome, tipo: primeiro.tipo, quantidade: lista.length };
      inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      for (let i = 0; i < lista.length; i++) {
        const item = lista[i];
        posicao.set(item.x, item.y, item.z);
        quat.setFromAxisAngle(eixoY, item.giro);
        escala.set(item.escala[0], item.escala[1], item.escala[2]);
        matriz.compose(posicao, quat, escala);
        inst.setMatrixAt(i, matriz);
        cor.setScalar(item.cor);
        inst.setColorAt(i, cor);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = primeiro.sombra;
      inst.receiveShadow = true;
      inst.frustumCulled = true;
      if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
      grupo.add(inst);
      desenhos++;
    }

    // O descarte é do GRUPO, não do sistema: geometria e materiais são
    // compartilhados entre as janelas e só morrem no `descartar()` do sistema.
    const descartar = (): void => {
      grupo.removeFromParent();
      grupo.traverse((o) => {
        const inst = o as THREE.InstancedMesh;
        if (inst.isInstancedMesh) inst.dispose();
      });
      grupo.clear();
    };

    const ms = performance.now() - inicio;
    grupo.userData.ms = Number(ms.toFixed(1));
    return { grupo, plano, triangulos: plano.triangulos, drawCalls: desenhos, ms, descartar };
  };

  const descartarCena = (cena: CenaFlora): void => cena.descartar();

  const descartar = (): void => {
    for (const geo of geometrias.values()) geo.dispose();
    geometrias.clear();
    for (const mat of [materiais.casca, materiais.copa, materiais.subBosque, materiais.copaPerene]) mat?.dispose();
  };

  return { materiais, montar, descartarCena, setEstilo, descartar };
}
