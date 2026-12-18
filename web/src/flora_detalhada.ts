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
import { atributoFronde, criarUniformesPassagem, makePlantaMaterial, type FormaPlanta, type MalhaComFrondes, type UniformesPassagem } from './flora_vento';
import { PORTES } from './sim/vento_porte';
import { aplicarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import { comFragmentoVazio, profundidadeSemCor } from './sombra_tela';
import { invalidarSombra, vigiarNaSombra } from './sombra_cache';
import { LARGURA_SOMBRA_ARBUSTO } from './mancha_contato_view';
import type { ChaoUniforms } from './chao_view';
import type { MapaGerado } from './sim/mapa/janela';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import { ESPECIES_F1 } from './sim/mapa/flora_f1';
import { malhasDeRaiz } from './sim/raiz_malha';
import { malhasDaBeira } from './sim/beira_malha';
import { COPA_CAIDA, malhasDeCaidos } from './sim/caidos_malha';
import { COPA_DEITADA, deitarCopa, lerNomeDaCopaCaida, nomeDaCopaCaida } from './sim/copa_deitada';
import { FORMAS_COPA_CAIDA } from './sim/caidos_malha';
import { aplicarCopaDeitada } from './copa_caida_view';
import { GLSL_CURVA } from './sim/curva_arvore';
import { aplicarPendulo, atributoPendulo } from './pendulo_view';
import { compactaNaCopaT3, compactarGeometria, compactarSolto } from './atributos_compactos';
import { ajustarCartoesT3, aplicarCopaT3, atributoT3, lerContornosT3, type ContornosT3, carregarAtlasT3, comPrepasseT3, criarSombraT3, gemeaDePrepasseT3, criarUniformesT3, maiorBillboard, validarFloraT3, type MalhaT3, type UniformesT3 } from './copa_t3_view';
import { engrossarTroncosF1 } from './sim/tronco_grosso';
import { criarCamadasFruto, criarMaterialCogumelo, criarMaterialFruto } from './frutos_view';
import { ancorasDoAsset } from './sim/frutos';
import { ancorasDoCaido, especieDaMalhaF2, PREFIXO_F2, type FormaF2 } from './sim/flora_f2';

/**
 * F2 (item 3): as três formas das moitas — o mesmo vento por porte (com a
 * altura, V2c) e a mesma passagem das plantas do L13 (`flora_vento`), cada
 * uma com a medida das malhas dela (`F2_*` da oficina): arbusto (amora,
 * framboesa, rosa-mosqueta; até ~1,6 × 1,0 u), perene (o azevinho, em cone
 * de ~1,8 × 0,75 u, sem a cor do outono), baixo (mirtilo,
 * ~0,45 × 0,35) e erva (haste fina).
 */
export const FORMAS_F2: Readonly<Record<FormaF2, FormaPlanta>> = {
  arbusto: { porte: PORTES.arbusto, abre: 0.14, altura: 1.45, raio: 1.0 },
  perene: { porte: PORTES.arbusto, abre: 0.12, altura: 1.6, raio: 0.75 },
  baixo: { porte: PORTES.sub_bosque, abre: 0.07, altura: 0.42, raio: 0.35 },
  erva: { porte: PORTES.ciperacea, abre: 0.2, altura: 0.9, raio: 0.3 },
};
import {
  floraTipada,
  planejarFlora,
  variantesDaEspecie,
  type FloraTipada,
  type OpcoesPlanoFlora,
  type PlanoFlora,
  type TipoFlora,
  TIPOS_FLORA,
} from './sim/flora_plano';
import superficieJson from './data/superficie.json';
import { urlDoArquivo } from './arquivos';
import { OTIM } from './otim';
import { registrarRecorteFlora } from './recorte_flora';
import { MEDIUMP_COPA, comMediumpNoFragmento } from './fragmento_mediump';
import { comChavesDaCopa, vigiarChavesDaCopa } from './flora_sombra_medicao';
import { registrarSombraSimples, simplificarCopaDaSombra, type ModeloSombraSimples } from './copa_sombra_simples';

// --- asset ------------------------------------------------------------------

export interface MalhaFlora {
  /** Posições (x,y,z por vértice) — mesma ordem de `types.MeshData.v`. */
  v: number[];
  /** Cor por vértice em hex (`#rrggbb`), como no `cena.json`. */
  c: string[];
  /** Triângulos da malha (conveniência para orçamento; `c.length / 3`). */
  tri?: number;
  /** Normais por vértice (só as malhas geradas no jogo, ex. `sim/caidos_malha`). */
  n?: number[];
  /** T2b: pêndulo por vértice (queda, comprimento, fase) das cortinas do salgueiro. */
  p?: number[];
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
  /** Item 2: âncoras de fruto por malha (`Macieira_0`), do `meta.ancoras` do `flora_f1.json`. */
  ancoras?: Record<string, number[][]>;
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
      const url = urlDoArquivo('data/flora.json');
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const lido = comRaizes(validarFlora(await resposta.json()));
      // T2b: as âncoras de flor da tília (`meta.ancoras` do `flora.json`), na casca da copa.
      const brutas = lido.meta?.ancoras as Record<string, number[][]> | undefined;
      return brutas ? { ...lido, ancoras: ancorasDoAsset(brutas, lido.meshes) } : lido;
    })().catch((erro: unknown) => {
      console.warn('[flora] asset detalhado indisponível; fica a mata simples da F6:', erro);
      return null;
    });
  }
  return promessaFlora;
}

/**
 * R2: as raízes do barranco (`sim/raiz_malha`) somadas ao asset — geradas no
 * jogo, porque o `flora.json` é o asset congelado da oficina. N3: e as
 * plantas da beira (`sim/beira_malha`).
 */
export function comRaizes(asset: FloraAsset): FloraAsset {
  // T1: e as versões novas de tronco caído e os galhos (`sim/caidos_malha`).
  // E o pé do tronco da mata engrossado por regra (`sim/tronco_grosso`).
  // R6: a recente e as copas deitadas (fixo desde o R19; o `'antes'` de
  // `malhasDeCaidos` fica só como régua dos testes).
  return { ...asset, meshes: { ...malhasDeRaiz(), ...malhasDaBeira(), ...malhasDeCaidos('r6'), ...engrossarTroncosF1(asset.meshes) } };
}

/**
 * R6: a copa deitada balança com o vento do sub-bosque e abre na passagem do
 * animal (as folhas rentes ao chão, na beira da copa, são as que mais andam:
 * o peso do vértice é a distância ao centro, `flora_vento`).
 */
export const FORMA_COPA_CAIDA: FormaPlanta = { porte: PORTES.sub_bosque, abre: 0.2, altura: COPA_CAIDA.altura, raio: 1.6 };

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
      // F2: o estilo vem junto (em paralelo): as moitas da F2 moram nele.
      const estilo = carregarEstiloLido();
      // E a copa da qualidade (T3 ou a do estilo), também em paralelo.
      const copas = carregarCopasDaQualidade();
      const base = await carregarFloraDetalhada();
      if (!base) return null;
      const url = urlDoArquivo('data/flora_f1.json');
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const lidos = validarFlora(await resposta.json());
      // T1: o pé do tronco das F1 engrossa por regra (`sim/tronco_grosso`).
      const novos = { ...lidos, meshes: engrossarTroncosF1(lidos.meshes) };
      for (const especie of ESPECIES_F1) {
        if (variantesDaEspecie(novos, especie).length !== 2) throw new Error(`F1 sem par de variantes: ${especie}`);
      }
      for (const nome of Object.keys(novos.meshes)) {
        if (base.meshes[nome]) throw new Error(`F1 colide com a malha congelada: ${nome}`);
      }
      // Item 2: as âncoras de fruto, levadas à casca da copa (`sim/frutos`).
      const brutas = lidos.meta?.ancoras as Record<string, number[][]> | undefined;
      // T2b: as âncoras da tília (F0) vêm do flora.json; as das F1, do flora_f1.json.
      const ancorasF1 = { ...base.ancoras, ...(brutas ? ancorasDoAsset(brutas, lidos.meshes) : {}) };
      const lido = await estilo;
      const f2 = f2DoEstilo(lido);
      // F2: as âncoras do cogumelo-ostra na casca de cada tronco caído (a do estilo, se houver).
      const caidos: Record<string, number[][]> = {};
      for (const nome of Object.keys(base.meshes)) {
        if (!nome.startsWith('Troncos_caidos')) continue;
        const a = ancorasDoCaido(lido?.meshes[nome] ?? base.meshes[nome]);
        if (a.length) caidos[nome] = a;
      }
      const ancoras = { ...ancorasF1, ...f2.ancoras, ...caidos };
      await copas;
      return {
        meta: base.meta,
        meshes: { ...base.meshes, ...novos.meshes, ...f2.meshes },
        ...(Object.keys(ancoras).length ? { ancoras } : {}),
      };
    })().catch((erro: unknown) => {
      console.warn('[flora] árvores F1 indisponíveis; fica a flora anterior:', erro);
      return null;
    });
  }
  return promessaF1;
}

/**
 * Malhas do estilo (`node tools/flora/cli-estilo.mjs`), todas com normais
 * (`n`) e os mesmos nomes do asset: copas `Folhas_*` em cartões de folha
 * (E3); samambaias, rochas e o tronco caído refeitos com cor e normal por
 * vértice (E4). É buscado ao montar o sistema; até chegar, ou se falhar,
 * ficam as malhas do `flora.json`.
 */
export const PREFIXOS_ESTILO = ['Folhas_', 'Samambaias_', 'Rochas_', 'Troncos_caidos'] as const;
export function estilizavel(nome: string): boolean {
  return PREFIXOS_ESTILO.some((p) => nome.startsWith(p));
}
export interface MalhaFloraEstilo extends MalhaFlora, MalhaComFrondes {
  n: number[];
  c: string[];
}
/** L15: as malhas com grupos de frondes (`aFronde`), que giram inteiros na passagem; V3b: e as hastes do sub-bosque. */
export function comFrondes(nome: string): boolean {
  return nome.startsWith('Samambaias_') || nome.startsWith('Sub_bosque_');
}
/** O `flora_estilo.json` lido: as malhas e as âncoras de fruto da F2 (`meta.ancoras`). */
export interface EstiloLido {
  meshes: Record<string, MalhaFloraEstilo>;
  ancoras: Record<string, number[][]>;
}
let promessaEstilo: Promise<EstiloLido | null> | null = null;
function carregarEstiloLido(): Promise<EstiloLido | null> {
  if (!promessaEstilo) {
    promessaEstilo = (async () => {
      const url = urlDoArquivo('data/flora_estilo.json');
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const json = await resposta.json();
      const ancoras = (json?.meta?.ancoras ?? {}) as Record<string, number[][]>;
      return { meshes: validarFloraEstilo(json), ancoras };
    })().catch((erro: unknown) => {
      console.warn('[flora] flora_estilo.json indisponível; ficam as malhas do flora.json (e sem a F2):', erro);
      return null;
    });
  }
  return promessaEstilo;
}
export function carregarFloraEstilo(): Promise<Record<string, MalhaFloraEstilo> | null> {
  return carregarEstiloLido().then((e) => e?.meshes ?? null);
}

// --- T3: folhagem E (qualidades alta e média) --------------------------------
// A baixa fica com as copas do estilo (E3); a troca é ao vivo, como a do estilo:
// atributos da geometria compartilhada e o material das instâncias de copa.

let folhagemT3Ligada = true;
const sistemasT3 = new Set<() => void>();
/** Perfil de qualidade: liga (alta, média) ou desliga (baixa) a copa T3 em todos os sistemas vivos. */
export function definirFolhagemT3(ligada: boolean): void {
  if (folhagemT3Ligada === ligada) return;
  folhagemT3Ligada = ligada;
  for (const f of sistemasT3) f();
}
export function folhagemT3Desejada(): boolean {
  return folhagemT3Ligada;
}
/**
 * Fim das copas de reserva (decisão do operador, 2026-12-14: "não precisamos
 * de reserva, o objetivo é fazer a T3 funcionar"): a alta e a média baixam e
 * usam SÓ a copa T3; a baixa, só a copa do estilo (`flora_estilo_copas.json`).
 * A copa clássica de `flora.json`/`flora_f1.json` vai só como resumo
 * (`tools/flora/copa_resumo.mjs`). Se a copa da qualidade falha (asset, atlas
 * ou shader da T3), o erro fica no console e no painel `?debug=1`
 * (`falhasDaCopa`) e a árvore fica sem copa até recarregar: nenhuma outra copa
 * é baixada no lugar.
 */
let folhagemT3Quebrada = false;
const falhas: string[] = [];
export function folhagemT3Falhou(): boolean {
  return folhagemT3Quebrada;
}
/** As falhas de copa desta sessão, para o painel `?debug=1`. */
export function falhasDaCopa(): readonly string[] {
  return falhas;
}
function registrarFalhaCopa(texto: string, erro?: unknown): void {
  const linha = `ERRO copa: ${texto}`;
  if (!falhas.includes(linha)) falhas.push(linha);
  console.error(`[flora] ${texto} (sem copa de reserva)`, ...(erro === undefined ? [] : [erro]));
}
export function marcarFolhagemT3Quebrada(motivo: string): void {
  if (folhagemT3Quebrada) return;
  folhagemT3Quebrada = true;
  registrarFalhaCopa(`T3 desligada: ${motivo}`);
  for (const f of sistemasT3) f();
}
/** Some o programa que usa o atlas T3 (copa ou sombra dela) e não compila: a copa T3 fica desligada (sem reserva). */
export function ehShaderT3(gl: Pick<WebGLRenderingContext, 'getShaderSource'>, vs: WebGLShader, fs: WebGLShader): boolean {
  return /uAtlasT3/.test(`${gl.getShaderSource(vs) ?? ''}\n${gl.getShaderSource(fs) ?? ''}`);
}
/**
 * Liga a queda segura no renderer: com `debug.onShaderError` o three não loga
 * sozinho, então o log fica aqui (o mesmo `THREE.WebGLProgram` de antes).
 */
export function instalarQuedaSeguraT3(renderer: Pick<THREE.WebGLRenderer, 'debug'>): void {
  renderer.debug.onShaderError = (gl, programa, vs, fs) => {
    console.error('THREE.WebGLProgram: Shader Error', gl.getError(),
      '\nprograma:', gl.getProgramInfoLog(programa)?.trim(),
      '\nvértice:', gl.getShaderInfoLog(vs)?.trim(),
      '\nfragmento:', gl.getShaderInfoLog(fs)?.trim());
    if (ehShaderT3(gl, vs, fs)) marcarFolhagemT3Quebrada('shader não compilou');
  };
}
/** Só para testes: esquece os assets de copa buscados e as falhas marcadas. */
export function reiniciarFolhagemT3ParaTeste(): void {
  promessaT3 = null;
  contornosT3 = null;
  promessaAtlasT3 = null;
  promessaCopasEstilo = null;
  folhagemT3Quebrada = false;
  copasEstiloQuebradas = false;
  falhas.length = 0;
}
let promessaT3: Promise<Record<string, MalhaT3> | null> | null = null;
/** AC7b: os contornos do `flora_t3.json` (null: asset sem eles, o cartão fica inteiro). */
let contornosT3: ContornosT3 | null = null;
/**
 * AC7b: liga ou desliga o cartão ajustado das copas T3 (`OTIM.cartaoAjustadoCopas`)
 * e troca, na hora, os atributos das copas vivas (as duas formas ficam
 * guardadas: a volta não refaz nada). É o único jeito de trocar a chave.
 */
export function definirCartaoAjustadoCopas(ligado: boolean): void {
  if (OTIM.cartaoAjustadoCopas === ligado) return;
  OTIM.cartaoAjustadoCopas = ligado;
  for (const f of sistemasT3) f();
}
/**
 * RT2: a copa deitada com ~50 % (ligado) ou ~70 % das folhas (`OTIM.copaCaidaRala`);
 * troca na hora os atributos das deitadas vivas (as duas ficam guardadas).
 */
export function definirCopaCaidaRala(ligado: boolean): void {
  if (OTIM.copaCaidaRala === ligado) return;
  OTIM.copaCaidaRala = ligado;
  for (const f of sistemasT3) f();
}
/** Busca `flora_t3.json` uma vez (só quando a qualidade pede). */
export function carregarFloraT3(): Promise<Record<string, MalhaT3> | null> {
  if (!promessaT3) {
    promessaT3 = (async () => {
      const url = urlDoArquivo('data/flora_t3.json');
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const json: unknown = await resposta.json();
      const malhas = validarFloraT3(json);
      contornosT3 = lerContornosT3(json);
      return malhas;
    })().catch((erro: unknown) => {
      registrarFalhaCopa('flora_t3.json indisponível', erro);
      return null;
    });
  }
  return promessaT3;
}
let promessaAtlasT3: Promise<THREE.Texture | null> | null = null;
/** O atlas da T3, buscado uma vez (a textura vai aos uniformes de cada sistema). */
export function carregarTexturaAtlasT3(): Promise<THREE.Texture | null> {
  if (!promessaAtlasT3) promessaAtlasT3 = carregarAtlasT3(urlDoArquivo('data/flora_t3_atlas.png'));
  return promessaAtlasT3;
}

let promessaCopasEstilo: Promise<Record<string, MalhaFloraEstilo> | null> | null = null;
let copasEstiloQuebradas = false;
/** As copas em cartões (E3), só da qualidade baixa: `flora_estilo_copas.json`, buscado uma vez. */
export function carregarCopasEstilo(): Promise<Record<string, MalhaFloraEstilo> | null> {
  if (!promessaCopasEstilo) {
    promessaCopasEstilo = (async () => {
      const url = urlDoArquivo('data/flora_estilo_copas.json');
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status} em ${url}`);
      const copas = validarFloraEstilo(await resposta.json());
      for (const nome of Object.keys(copas)) if (!nome.startsWith('Folhas_')) throw new Error(`flora_estilo_copas.json: ${nome} não é copa`);
      return copas;
    })().catch((erro: unknown) => {
      copasEstiloQuebradas = true;
      registrarFalhaCopa('flora_estilo_copas.json indisponível', erro);
      for (const f of sistemasT3) f();
      return null;
    });
  }
  return promessaCopasEstilo;
}

/**
 * A copa da qualidade atual, pronta (ou falha registrada): o boot espera por
 * ela junto da flora, para a árvore nunca aparecer sem copa no começo.
 */
export function carregarCopasDaQualidade(): Promise<unknown> {
  return folhagemT3Ligada
    ? Promise.all([carregarFloraT3(), carregarTexturaAtlasT3()])
    : carregarCopasEstilo();
}

/**
 * F2 (item 3): as moitas e plantas de chão (`F2_*`) e as âncoras de fruto
 * delas, tiradas do estilo. Não há versão antiga delas no `flora.json`:
 * entram no asset do plano já na arte nova (sem o estilo, não há F2).
 */
export function f2DoEstilo(estilo: EstiloLido | null): { meshes: Record<string, MalhaFlora>; ancoras: Record<string, number[][]> } {
  const meshes: Record<string, MalhaFlora> = {};
  const ancoras: Record<string, number[][]> = {};
  if (!estilo) return { meshes, ancoras };
  for (const nome of Object.keys(estilo.meshes).sort()) {
    if (!nome.startsWith(PREFIXO_F2)) continue;
    meshes[nome] = estilo.meshes[nome];
    const a = estilo.ancoras[nome];
    if (Array.isArray(a)) ancoras[nome] = a.map((p) => [p[0], p[1], p[2]]);
  }
  return { meshes, ancoras };
}

export function validarFloraEstilo(json: unknown): Record<string, MalhaFloraEstilo> {
  const asset = validarFlora(json);
  for (const [nome, malha] of Object.entries(asset.meshes)) {
    const n = (malha as Partial<MalhaFloraEstilo>).n;
    if (!(estilizavel(nome) || nome.startsWith(PREFIXO_F2)) || !Array.isArray(n) || n.length !== malha.v.length) {
      throw new Error(`flora_estilo.json: ${nome} sem normais ou fora das malhas do estilo`);
    }
  }
  return asset.meshes as Record<string, MalhaFloraEstilo>;
}

// --- planejamento (puro) ----------------------------------------------------
// Mora em `sim/flora_plano.ts` (2026-12-12) para rodar também no Worker; daqui
// só é reexportado, para não quebrar quem importa.

export {
  ESCALA_ARVORE,
  ESCALA_FLORA,
  comporGiroY,
  craterasDoChunk,
  entradaFloraDoChunk,
  floraTipada,
  malhasDoPrefixo,
  parDaEspecie,
  planejarFlora,
  resumoDaFlora,
  variantesDaEspecie,
} from './sim/flora_plano';
export type {
  AssetPlanoFlora,
  EspecieFlora,
  FloraTipada,
  GrupoFloraTipado,
  ItemFlora,
  OpcoesPlanoFlora,
  PlanoFlora,
  ResumoFlora,
  TipoFlora,
} from './sim/flora_plano';

// --- cena (three) -----------------------------------------------------------

export interface MateriaisFlora {
  casca: THREE.MeshLambertMaterial;
  /** L5: a casca do tronco das árvores, com a curva da beira. */
  cascaArvore: THREE.MeshLambertMaterial;
  /** L5: a profundidade (sombra) do tronco e da copa, com a mesma curva. */
  sombraArvore: THREE.MeshDepthMaterial;
  /** B9: a sombra da copa caduca sem T3 — a curva e a queda por árvore (`uQueda`). */
  sombraCopa: THREE.MeshDepthMaterial;
  /** R14: a sombra do sol dos arbustos (F2 com sombra, sub-bosque, samambaia), mais larga (`LARGURA_SOMBRA_ARBUSTO`). */
  sombraArbusto: THREE.MeshDepthMaterial;
  copa: THREE.MeshLambertMaterial;
  /** T2b: a copa do salgueiro — a copa comum com o pêndulo das cortinas (`pendulo_view`). */
  copaSalgueiro: THREE.MeshLambertMaterial;
  /** L13: a planta do sub-bosque (vento por porte e passagem, `flora_vento`). */
  subBosque: THREE.MeshLambertMaterial;
  /** L13: a samambaia e a taboa, cada uma com o seu porte e a sua medida. */
  samambaia: THREE.MeshLambertMaterial;
  taboa: THREE.MeshLambertMaterial;
  /** F2 (item 3): um material por forma de moita (`FORMAS_F2`). */
  f2: Record<FormaF2, THREE.MeshLambertMaterial>;
  /** R6: a copa deitada da caída recente (o desenho do R6, sem a copa da espécie). */
  copaCaida: THREE.MeshLambertMaterial;
  /**
   * B49b: a copa deitada com a folhagem da mata — o programa das copas em pé
   * (T3 na alta e na média, a do estilo na baixa; a perene na conífera), sem
   * a dobra do vento e com a passagem (`copa_caida_view`).
   */
  copaDeitada: {
    t3: THREE.MeshLambertMaterial;
    t3Perene: THREE.MeshLambertMaterial;
    estilo: THREE.MeshLambertMaterial;
    estiloPerene: THREE.MeshLambertMaterial;
  };
  /** Folhagem perene da F1: neve/chuva/vento preservados, sem queda sazonal. */
  copaPerene?: THREE.MeshLambertMaterial;
  /**
   * 1 com as copas de `flora_estilo.json`: o verso do cartão NÃO inverte a
   * normal (a normal esférica já aponta para fora da copa). 0 enquanto só há
   * as malhas do `flora.json`.
   */
  copaEsferica: { value: number };
  /** T3: as copas de ramos e billboards (comum, salgueiro, perene) e as sombras delas. */
  t3: {
    u: UniformesT3;
    copa: THREE.MeshLambertMaterial;
    copaSalgueiro: THREE.MeshLambertMaterial;
    copaPerene?: THREE.MeshLambertMaterial;
    sombra: THREE.MeshDepthMaterial;
    sombraPerene: THREE.MeshDepthMaterial;
    /** AC1: o material de pré-passe de profundidade de cada copa T3 (`OTIM.prepasseCopasT3`). */
    pre: ReadonlyMap<THREE.Material, THREE.MeshLambertMaterial>;
  };
}

/**
 * Copa de cartões (E3): no verso de um triângulo o three inverte a normal
 * (`DoubleSide`); com normal esférica isso escureceria metade dos cartões do
 * lado do sol. Com o uniforme em 0 vale a inversão padrão, sem recompilar
 * quando as malhas do estilo chegam.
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
  /**
   * L13: a passada do animal (os MESMOS uniformes da grama, que o `main`
   * enche a cada quadro). Sem ela, nada abre.
   */
  passagem?: UniformesPassagem;
}

export interface SistemaFlora {
  readonly materiais: MateriaisFlora;
  montar(mapa: MapaGerado, vegetacao: VegetacaoMapa, opcoes?: OpcoesPlanoFlora): CenaFlora;
  /**
   * Monta o plano que o Worker fez (`prepararJanela`): só cria os
   * `InstancedMesh` a partir dos buffers. O `plano.itens` da cena fica vazio.
   */
  montarPreparada(dados: FloraTipada): CenaFlora;
  /**
   * AC18: uma cena com UMA instância degenerada (matriz nula: não rasteriza)
   * de cada combinação de material e sombra que um chunk pode pedir, de todos
   * os tipos (`TIPOS_FLORA`) e malhas do asset. O desenho de aquecimento do
   * boot a desenha: o programa de cor, o de sombra e as variantes do esmaecer
   * de toda a flora compilam ali, mesmo a espécie que a janela do boot não tem.
   */
  montarAquecimento(): CenaFlora;
  /** Remove a cena e solta os buffers de instância; geometria/material ficam. */
  descartarCena(cena: CenaFlora): void;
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
  // L13: os uniformes da passada, da brisa e do vento forte (os da grama).
  // V3b: as copas, os troncos das árvores e os frutos também leem a brisa e o
  // vento forte em ondas, rígidos (`sim/vento_copa`).
  const passagem = opcoes.passagem ?? criarUniformesPassagem();
  const casca = makeBarkMaterial(opcoes.wind);
  aplicarNeveNoObjeto(casca, opcoes.chao, superficieJson);
  aplicarOclusao(casca, opcoes.oclusao, 'casca');
  // L5: o tronco das árvores é a mesma casca com a curva da beira (atributo
  // `aCurva`, que só a árvore tem); rocha, caído e raiz ficam na `casca`.
  const cascaArvore = makeBarkMaterial(opcoes.wind, passagem);
  aplicarNeveNoObjeto(cascaArvore, opcoes.chao, superficieJson);
  aplicarOclusao(cascaArvore, opcoes.oclusao, 'casca');
  aplicarCurva(cascaArvore);

  const copaEsferica = { value: 0 };
  const copa = makeLeafMaterial(opcoes.wind, 0.3, 9, true, passagem);
  aplicarFolhagem(copa, opcoes.folhagem, true);
  aplicarCopaEsferica(copa, copaEsferica);
  aplicarOclusao(copa, opcoes.oclusao, 'folha');
  aplicarCurva(copa);

  const copaSalgueiro = makeLeafMaterial(opcoes.wind, 0.3, 9, true, passagem);
  aplicarFolhagem(copaSalgueiro, opcoes.folhagem, true);
  aplicarCopaEsferica(copaSalgueiro, copaEsferica);
  aplicarOclusao(copaSalgueiro, opcoes.oclusao, 'folha');
  aplicarCurva(copaSalgueiro);

  // L13 (B24): samambaia, planta do sub-bosque e taboa, cada uma com o seu
  // material (vento por porte e passagem); as árvores não passam por aqui.
  // T2b: as cortinas do salgueiro sentem os mesmos sopros e rajadas no ponto que a grama (V2/V2b).
  aplicarPendulo(copaSalgueiro, opcoes.wind, passagem);
  const subBosque = makePlantaMaterial(opcoes.wind, passagem, 'sub_bosque');
  const samambaia = makePlantaMaterial(opcoes.wind, passagem, 'samambaia');
  const taboa = makePlantaMaterial(opcoes.wind, passagem, 'taboa');
  const f2 = {
    arbusto: makePlantaMaterial(opcoes.wind, passagem, 'f2-arbusto', FORMAS_F2.arbusto),
    baixo: makePlantaMaterial(opcoes.wind, passagem, 'f2-baixo', FORMAS_F2.baixo),
    erva: makePlantaMaterial(opcoes.wind, passagem, 'f2-erva', FORMAS_F2.erva),
    perene: makePlantaMaterial(opcoes.wind, passagem, 'f2-perene', FORMAS_F2.perene),
  };
  const copaCaida = makePlantaMaterial(opcoes.wind, passagem, 'copa-caida', FORMA_COPA_CAIDA);
  for (const mat of [subBosque, samambaia, taboa, f2.arbusto, f2.baixo, f2.erva, copaCaida]) aplicarFolhagem(mat, opcoes.folhagem, false);
  // O azevinho é perene: neve e chuva sim, a cor do outono não (como a conífera).
  aplicarFolhagem(f2.perene, { ...opcoes.folhagem, uQueda: { value: 0 }, uMistura: { value: 0 } }, false);

  // Lote 12: sem `alphaTest` na malha (a flora não recorta), fragmento vazio (`OTIM.sombraFragmentoVazio`).
  const sombraArvore = comFragmentoVazio(criarSombraCurva());
  const sombraCopa = comFragmentoVazio(criarSombraCopa(opcoes.folhagem.uQueda));
  const sombraArbusto = comFragmentoVazio(criarSombraArbusto());
  // L3.5/C3: a queda das copas entra na profundidade; o limiar de cada tufo
  // (`hash` da GPU, e na T3 `mix(aT3.w, hash, 0,25)`) fica em [0, 1]. O
  // cache da sombra redesenha quando a queda anda por essa faixa.
  vigiarNaSombra(opcoes.folhagem.uQueda, [0, 1]);
  vigiarNaSombra(opcoes.folhagem.uQuedaT3, [0, 1]);
  // T3: as mesmas cadeias de patch, com a queda por cartão e o atlas por último.
  const uT3 = criarUniformesT3();
  const perene = { ...opcoes.folhagem, uQueda: { value: 0 }, uQuedaT3: { value: 0 }, uMistura: { value: 0 } };
  const prepassesT3 = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  const copaT3 = (folhagem: UniformesFolhagem, salgueiro: boolean): THREE.MeshLambertMaterial => {
    const m = makeLeafMaterial(opcoes.wind, 0.3, 9, true, passagem);
    m.name = 'copa-t3';
    aplicarFolhagem(m, folhagem, true, true);
    aplicarCopaEsferica(m, copaEsferica);
    aplicarOclusao(m, opcoes.oclusao, 'folha');
    aplicarCurva(m);
    if (salgueiro) aplicarPendulo(m, opcoes.wind, passagem);
    aplicarCopaT3(m, uT3);
    // AC14: as chaves de medição do TESTE DE GPU (vento por árvore, 1 amostra de sombra); ligadas = hoje.
    comChavesDaCopa(m);
    // AC5: mediump no fragmento (cor e luz; o recorte e o dither que o pré-passe repete seguem highp).
    comMediumpNoFragmento(m, MEDIUMP_COPA);
    // AC1: o pré-passe de profundidade (`OTIM.prepasseCopasT3`), por último na cadeia.
    const pre = comPrepasseT3(m);
    // AC14: o vértice da gêmea troca junto com o da cor (sem isso o EqualDepth abriria furos).
    vigiarChavesDaCopa(pre);
    prepassesT3.set(m, pre);
    return m;
  };
  const t3 = {
    u: uT3,
    copa: copaT3(opcoes.folhagem, false),
    copaSalgueiro: copaT3(opcoes.folhagem, true),
    ...(previewF1 ? { copaPerene: copaT3(perene, false) } : {}),
    sombra: criarSombraT3(uT3, opcoes.folhagem.uQuedaT3),
    sombraPerene: criarSombraT3(uT3, { value: 0 }),
    pre: prepassesT3,
  };
  // B49b: a copa deitada — a mesma cadeia da copa em pé (folhagem, esférica,
  // atlas da T3, mediump), sem curva, sem pêndulo, sem pré-passe, e a dobra do
  // vento trocada pela passagem.
  const deitada = (folhagem: UniformesFolhagem, comT3: boolean): THREE.MeshLambertMaterial => {
    const m = makeLeafMaterial(opcoes.wind, 0.3, 9, true, passagem);
    m.name = comT3 ? 'copa-deitada-t3' : 'copa-deitada';
    aplicarFolhagem(m, folhagem, true, comT3);
    aplicarCopaEsferica(m, copaEsferica);
    aplicarCopaDeitada(m, passagem);
    if (comT3) {
      aplicarCopaT3(m, uT3);
      comMediumpNoFragmento(m, MEDIUMP_COPA);
    }
    return m;
  };
  const copaDeitada = {
    t3: deitada(opcoes.folhagem, true),
    t3Perene: deitada(perene, true),
    estilo: deitada(opcoes.folhagem, false),
    estiloPerene: deitada(perene, false),
  };
  if (!previewF1) return { casca, cascaArvore, copa, copaSalgueiro, subBosque, samambaia, taboa, f2, copaCaida, copaDeitada, copaEsferica, sombraArvore, sombraCopa, sombraArbusto, t3 };
  const copaPerene = makeLeafMaterial(opcoes.wind, 0.3, 9, true, passagem);
  aplicarFolhagem(copaPerene, {
    ...opcoes.folhagem,
    uQueda: { value: 0 },
    uMistura: { value: 0 },
  }, true);
  aplicarCopaEsferica(copaPerene, copaEsferica);
  aplicarOclusao(copaPerene, opcoes.oclusao, 'folha');
  aplicarCurva(copaPerene);
  return { casca, cascaArvore, copa, copaSalgueiro, subBosque, samambaia, taboa, f2, copaCaida, copaDeitada, copaPerene, copaEsferica, sombraArvore, sombraCopa, sombraArbusto, t3 };
}

/**
 * L5 (B10): a curva da árvore da beira (`sim/curva_arvore`) no vertex shader,
 * antes do vento e dos outros patches (entra logo depois do `begin_vertex`).
 * O material passa a exigir o atributo `aCurva` (vec4 por instância).
 */
export function aplicarCurva(mat: THREE.Material): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.vertexShader = GLSL_CURVA + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal = curvarNormal(objectNormal, position, aCurva);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = curvarPonto(transformed, aCurva);`);
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|curva-arvore`;
}

/** Sombra da árvore com a mesma curva (o material de profundidade padrão a ignoraria). */
function criarSombraCurva(): THREE.MeshDepthMaterial {
  const mat = profundidadeSemCor(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  mat.name = 'sombra-arvore';
  aplicarCurva(mat);
  return mat;
}

/**
 * R14 (SOMBRA DO ARBUSTO): a sombra do sol do arbusto, do sub-bosque e da
 * samambaia sai do mesmo desenho, LARGO em volta do pé. Medido na captura de
 * 2026-12-17 (amora, sub-bosque e samambaia às 11 h, quadro parado): a grama
 * tira ~13 % da sombra do arbusto e a própria planta esconde ~6 %; o resto é
 * a sombra em si, pequena e salpicada, quase toda debaixo da planta com o sol
 * alto. Aqui, só no passe de sombra, a malha abre na horizontal em volta do
 * eixo da instância (`uSombraLargura`, 1 = como antes): a sombra passa da copa
 * da moita e assenta no chão e na grama em volta do pé (+46 % de sombra visível
 * a 1,2×, +81 % a 1,35×). O desenho da planta não muda; o uniform troca sem
 * recompilar. R14c: a NOVA (1,3×) aprovada no TG1 fica fixa (o botão saiu).
 */
function criarSombraArbusto(): THREE.MeshDepthMaterial {
  const mat = profundidadeSemCor(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  mat.name = 'sombra-arbusto';
  const largura = { value: LARGURA_SOMBRA_ARBUSTO };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSombraLargura = largura;
    shader.vertexShader = 'uniform float uSombraLargura;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.xz *= uSombraLargura;`);
  };
  mat.customProgramCacheKey = () => 'sombra-arbusto';
  return mat;
}

/**
 * B9: sombra da copa rígida sem T3 — a curva e a MESMA queda por árvore do
 * desenho (`QUEDA_CODIGO` da folhagem: hash da posição da instância abaixo
 * de `uQueda`). Sem isso, a caduca nua no inverno fazia sombra de copa cheia.
 * A conífera e as perenes seguem com `sombraArvore` (queda 0).
 */
function criarSombraCopa(queda: { value: number }): THREE.MeshDepthMaterial {
  const mat = criarSombraCurva();
  mat.name = 'sombra-copa';
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior.call(mat, shader, renderer);
    shader.uniforms.uQueda = queda;
    shader.vertexShader = 'uniform float uQueda;\n' + shader.vertexShader.replace('#include <project_vertex>', `#ifdef USE_INSTANCING
        if (fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) < uQueda) transformed = vec3(0.0);
      #endif
      #include <project_vertex>`);
  };
  const chave = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => `${chave}|queda-copa`;
  return mat;
}

function materialDoTipo(tipo: TipoFlora, materiais: MateriaisFlora, nome = '', t3 = false): THREE.MeshLambertMaterial {
  if (t3 && tipo === 'copa') {
    if (nome.startsWith('Folhas_Conifera_') && materiais.t3.copaPerene) return materiais.t3.copaPerene;
    if (nome.startsWith('Folhas_Salgueiro_')) return materiais.t3.copaSalgueiro;
    return materiais.t3.copa;
  }
  if (tipo === 'copa' && nome.startsWith('Folhas_Conifera_') && materiais.copaPerene) return materiais.copaPerene;
  if (tipo === 'copa' && nome.startsWith('Folhas_Salgueiro_')) return materiais.copaSalgueiro;
  if (tipo === 'copa') return materiais.copa;
  if (tipo === 'tronco') return materiais.cascaArvore;
  if (tipo === 'samambaia') return materiais.samambaia;
  if (tipo === 'sub_bosque') return materiais.subBosque;
  if (tipo === 'beira') return materiais.taboa;
  if (tipo === 'arbusto') return materiais.f2[especieDaMalhaF2(nome)?.forma ?? 'arbusto'];
  if (tipo === 'copa_caida') return materiais.copaCaida;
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
  const materiais = criarMateriaisFlora(opcoes, Boolean(asset.meshes.Folhas_Conifera_0));
  // Item 2: os frutos (`frutos_view`), um material para todos os chunks.
  const materialFruto = criarMaterialFruto(opcoes.wind, opcoes.passagem ?? criarUniformesPassagem());
  // CAM1: o fruto no galho some junto com a copa da árvore na transparência da câmera.
  aplicarOclusao(materialFruto, opcoes.oclusao, 'fruto');
  const materialCogumelo = criarMaterialCogumelo();
  const geometrias = new Map<string, THREE.BufferGeometry>();

  const geometria = (nome: string): THREE.BufferGeometry | null => {
    const cache = geometrias.get(nome);
    if (cache) return cache;
    // B49b: a copa deitada com a copa em pé da espécie (`Copas_caidas_<forma>@Folhas_*`):
    // nasce vazia e veste a copa da qualidade, deitada (`sim/copa_deitada`).
    const deitadaDe = lerNomeDaCopaCaida(nome).copa;
    if (deitadaDe) {
      if (!asset.meshes[deitadaDe]) return null;
      const geo = new THREE.BufferGeometry();
      geo.name = nome;
      esvaziar(geo);
      geometrias.set(nome, geo);
      vestirDeitadaGeo(nome, geo);
      return geo;
    }
    const malha = asset.meshes[nome];
    if (!malha) return null;
    if (nome.startsWith('Folhas_')) {
      // A copa clássica do asset é só resumo: a geometria nasce vazia e veste
      // a copa da qualidade (T3 ou a do estilo) quando ela estiver pronta.
      const geo = new THREE.BufferGeometry();
      geo.name = nome;
      esvaziar(geo);
      geometrias.set(nome, geo);
      vestirCopaGeo(nome, geo);
      return geo;
    }
    // Cópias: o `makeGeometry` corrige o winding NO ARRAY (Godot horário →
    // three anti-horário). Passar o asset direto o mutaria a cada chamada.
    const data: MeshData = {
      v: malha.v.slice(),
      n: malha.n?.slice() ?? [],
      c: malha.c.slice(),
      i: [],
      tri: malha.tri ?? malha.c.length / 3,
    };
    const geo = makeGeometry(data);
    if (malha.p) geo.setAttribute('aPendulo', atributoPendulo(malha.p));
    geo.name = nome;
    geo.computeBoundingSphere();
    // L15: o material da samambaia lê `aFronde`; a histórica leva zeros.
    if (comFrondes(nome)) geo.setAttribute('aFronde', atributoFronde(malha));
    // AC9: atributos compactos (a esfera já saiu do Float32).
    compactarGeometria(geo);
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
    /** T2b: o pêndulo das cortinas (só o salgueiro). */
    pendulo?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    /** L15: os grupos de frondes da samambaia (`flora_vento.atributoFronde`). */
    fronde?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    /** T3: o lugar no atlas e o billboard (canto, lado, sorteio da queda). */
    uvT3?: THREE.BufferAttribute;
    bT3?: THREE.BufferAttribute;
    esfera: THREE.Sphere;
  }
  const antigos = new Map<string, AtributosMalha>();
  const novos = new Map<string, AtributosMalha | null>();
  let malhasEstilo: Record<string, MalhaFloraEstilo> | null = null;
  // T3: as copas de ramos, prontas só com o JSON e o atlas carregados.
  let malhasT3: Record<string, MalhaT3> | null = null;
  let atlasT3 = false;
  const feitosT3 = new Map<string, AtributosMalha | null>();
  // Baixa: as copas em cartões (E3), de `flora_estilo_copas.json`.
  let copasEstilo: Record<string, MalhaFloraEstilo> | null = null;
  const feitosEstilo = new Map<string, AtributosMalha | null>();
  function t3De(nome: string): AtributosMalha | null {
    if (!atlasT3 || !malhasT3) return null;
    // AC7b: a forma do cartão entra na chave (as duas ficam guardadas).
    const ajustado = OTIM.cartaoAjustadoCopas && contornosT3 !== null;
    const chave = ajustado ? `${nome}|ajustado` : nome;
    const pronto = feitosT3.get(chave);
    if (pronto !== undefined) return pronto;
    const original = malhasT3![nome];
    const malha = original && ajustado ? ajustarCartoesT3(original, contornosT3!) : original;
    let feito: AtributosMalha | null = null;
    if (malha) {
      const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
      if (malha.p) geo.setAttribute('aPendulo', atributoPendulo(malha.p));
      compactarGeometria(geo, compactaNaCopaT3());
      feito = {
        ...atributosDe(geo),
        uvT3: compactarSolto('aUvT3', atributoT3(malha.uv, 2), compactaNaCopaT3()),
        bT3: compactarSolto('aT3', atributoT3(malha.b, 4), compactaNaCopaT3()),
      };
      // O billboard abre além do centro gravado na posição.
      feito.esfera.radius += maiorBillboard(malha) * 0.75;
      // AC15: a forma simplificada que o mapa de sombra desenha no lugar desta (das duas formas do cartão).
      const simples = sombraSimplesDe(nome);
      if (simples) registrarSombraSimples(feito.position, simples);
    }
    feitosT3.set(chave, feito);
    return feito;
  }
  /** AC15: a copa T3 simplificada do mapa de sombra, por copa (da malha inteira, com o cartão inteiro). */
  const sombrasSimples = new Map<string, ModeloSombraSimples | null>();
  function sombraSimplesDe(nome: string): ModeloSombraSimples | null {
    const pronto = sombrasSimples.get(nome);
    if (pronto !== undefined) return pronto;
    const original = malhasT3?.[nome];
    const s = original ? simplificarCopaDaSombra(original, contornosT3) : null;
    let feito: ModeloSombraSimples | null = null;
    if (s) {
      const geo = makeGeometry({ v: s.v.slice(), n: s.n.slice(), c: s.c.slice(), i: [], tri: s.c.length / 3 });
      compactarGeometria(geo, compactaNaCopaT3());
      feito = {
        position: geo.getAttribute('position'),
        aUvT3: compactarSolto('aUvT3', atributoT3(s.uv, 2), compactaNaCopaT3()),
        aT3: compactarSolto('aT3', atributoT3(s.b, 4), compactaNaCopaT3()),
      };
    }
    sombrasSimples.set(nome, feito);
    return feito;
  }
  /** Instâncias de copa vivas, para trocar o material quando a qualidade muda. */
  const copasVivas = new Set<THREE.InstancedMesh>();
  /** B49b: as copas deitadas vivas (o material segue a fonte da copa, como as em pé). */
  const deitadasVivas = new Set<THREE.InstancedMesh>();
  const feitosDeitada = new Map<string, AtributosMalha | null>();
  /** B49b: a copa da qualidade (T3 ou a do estilo) deitada, guardada por fonte e forma do cartão. */
  function deitadaDe(nome: string, fonte: 't3' | 'estilo'): AtributosMalha | null {
    const copa = lerNomeDaCopaCaida(nome).copa;
    if (!copa) return null;
    const ajustado = fonte === 't3' && OTIM.cartaoAjustadoCopas && contornosT3 !== null;
    const folhas = OTIM.copaCaidaRala ? COPA_DEITADA.folhas : COPA_DEITADA.folhasAntes;
    const chave = `${nome}|${fonte}${ajustado ? '|ajustado' : ''}|${folhas}`;
    const pronto = feitosDeitada.get(chave);
    if (pronto !== undefined) return pronto;
    let feito: AtributosMalha | null = null;
    if (fonte === 't3') {
      const original = malhasT3?.[copa];
      if (original) {
        const d = deitarCopa(original, folhas);
        const malha = ajustado ? ajustarCartoesT3(d, contornosT3!) : d;
        const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
        compactarGeometria(geo, compactaNaCopaT3());
        feito = {
          ...atributosDe(geo),
          uvT3: compactarSolto('aUvT3', atributoT3(malha.uv, 2), compactaNaCopaT3()),
          bT3: compactarSolto('aT3', atributoT3(malha.b, 4), compactaNaCopaT3()),
        };
        feito.esfera.radius += maiorBillboard(malha) * 0.75;
      }
    } else {
      const original = copasEstilo?.[copa];
      if (original) {
        const d = deitarCopa(original, folhas);
        const geo = makeGeometry({ v: d.v.slice(), n: d.n.slice(), c: d.c.slice(), i: [], tri: d.tri });
        feito = atributosDe(compactarGeometria(geo));
      }
    }
    feitosDeitada.set(chave, feito);
    return feito;
  }
  function vestirDeitadaGeo(nome: string, geo: THREE.BufferGeometry): void {
    const copa = lerNomeDaCopaCaida(nome).copa;
    const desejada = copa ? copaDesejada(copa) : null;
    if (desejada === undefined) return;
    const alvo = desejada?.alvo ? deitadaDe(nome, desejada.fonte) : null;
    if (!alvo) {
      if (geo.userData.copa !== null) esvaziar(geo);
    } else if (geo.getAttribute('position') !== alvo.position) {
      aplicarAtributos(geo, alvo);
      geo.boundingSphere = alvo.esfera.clone();
      geo.userData.copa = desejada!.fonte;
    }
  }
  function vestirDeitada(inst: THREE.InstancedMesh): void {
    const nome = inst.userData.malha as string;
    const conifera = (lerNomeDaCopaCaida(nome).copa ?? '').startsWith('Folhas_Conifera_') && Boolean(materiais.copaPerene);
    const d = materiais.copaDeitada;
    inst.material = geometrias.get(nome)?.userData.copa === 't3'
      ? (conifera ? d.t3Perene : d.t3)
      : (conifera ? d.estiloPerene : d.estilo);
    if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
  }
  const preDaCopa = (m: THREE.Material | THREE.Material[]): THREE.Material | undefined =>
    Array.isArray(m) ? undefined : materiais.t3.pre.get(m);
  function copaEstiloDe(nome: string): AtributosMalha | null {
    if (!copasEstilo) return null;
    const pronto = feitosEstilo.get(nome);
    if (pronto !== undefined) return pronto;
    const malha = copasEstilo[nome];
    let feito: AtributosMalha | null = null;
    if (malha) {
      const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
      if (malha.p) geo.setAttribute('aPendulo', atributoPendulo(malha.p));
      feito = atributosDe(compactarGeometria(geo));
    }
    feitosEstilo.set(nome, feito);
    return feito;
  }
  /**
   * A copa que a qualidade pede: T3 (alta, média) ou a do estilo (baixa).
   * `undefined`: ainda carregando (fica a que está na geometria, na troca de
   * qualidade); `null`: falhou ou não há essa copa — a geometria fica vazia,
   * sem reserva.
   */
  function copaDesejada(nome: string): { fonte: 't3' | 'estilo'; alvo: AtributosMalha | null } | undefined {
    if (folhagemT3Ligada) {
      if (folhagemT3Quebrada) return { fonte: 't3', alvo: null };
      return atlasT3 && malhasT3 ? { fonte: 't3', alvo: t3De(nome) } : undefined;
    }
    if (copasEstiloQuebradas) return { fonte: 'estilo', alvo: null };
    return copasEstilo ? { fonte: 'estilo', alvo: copaEstiloDe(nome) } : undefined;
  }
  function esvaziar(geo: THREE.BufferGeometry): void {
    for (const a of ['position', 'color', 'normal'] as const) geo.setAttribute(a, new THREE.BufferAttribute(new Float32Array(0), 3));
    for (const a of ['aPendulo', 'aUvT3', 'aT3'] as const) geo.deleteAttribute(a);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
    geo.userData.copa = null;
  }
  function vestirCopaGeo(nome: string, geo: THREE.BufferGeometry): void {
    const desejada = copaDesejada(nome);
    if (desejada === undefined) return;
    const { fonte, alvo } = desejada;
    if (!alvo) {
      if (geo.userData.copa !== null) esvaziar(geo);
    } else if (geo.getAttribute('position') !== alvo.position) {
      aplicarAtributos(geo, alvo);
      geo.boundingSphere = alvo.esfera.clone();
      geo.userData.copa = fonte;
    }
    for (const e of envoltas.get(nome) ?? []) vestirEnvolta(geo, e);
  }
  function vestirCopa(inst: THREE.InstancedMesh): void {
    const nome = inst.userData.malha as string;
    const t3 = geometrias.get(nome)?.userData.copa === 't3';
    inst.material = materialDoTipo('copa', materiais, nome, t3);
    // B9: a sombra some com a copa que cai (a perene não cai: `sombraArvore`).
    inst.customDepthMaterial = t3
      ? (nome.startsWith('Folhas_Conifera_') ? materiais.t3.sombraPerene : materiais.t3.sombra)
      : (inst.material === materiais.copaPerene ? materiais.sombraArvore : materiais.sombraCopa);
    // A esfera da copa muda quando a copa chega: a da instância acompanha.
    if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
  }
  function aplicarCopas(): void {
    if (folhagemT3Ligada && !folhagemT3Quebrada && !(malhasT3 && atlasT3)) {
      void Promise.all([carregarFloraT3(), carregarTexturaAtlasT3()])
        .then(([malhas, atlas]) => {
          if (!malhas || !atlas) {
            marcarFolhagemT3Quebrada(!malhas ? 'flora_t3.json não carregou' : 'atlas não carregou');
            return;
          }
          if (malhasT3) return;
          malhasT3 = malhas;
          materiais.t3.u.uAtlasT3.value = atlas;
          atlasT3 = true;
          aplicarCopas();
        });
    }
    if (!folhagemT3Ligada && !copasEstiloQuebradas && !copasEstilo) {
      void carregarCopasEstilo().then((copas) => {
        if (!copas || copasEstilo) return;
        copasEstilo = copas;
        aplicarCopas();
      });
    }
    for (const [nome, geo] of geometrias) if (nome.startsWith('Folhas_')) vestirCopaGeo(nome, geo);
    for (const inst of copasVivas) vestirCopa(inst);
    // B49b: a copa deitada segue a copa da qualidade.
    for (const [nome, geo] of geometrias) if (lerNomeDaCopaCaida(nome).copa) vestirDeitadaGeo(nome, geo);
    for (const inst of deitadasVivas) vestirDeitada(inst);
    // L3.5: a copa (atributos, atlas, material de sombra) mudou: o mapa guardado é refeito.
    invalidarSombra('copas');
  }
  sistemasT3.add(aplicarCopas);

  function atributosDe(geo: THREE.BufferGeometry): AtributosMalha {
    return {
      position: geo.getAttribute('position'),
      color: geo.getAttribute('color'),
      normal: geo.getAttribute('normal'),
      ...(geo.getAttribute('aPendulo') ? { pendulo: geo.getAttribute('aPendulo') } : {}),
      ...(geo.getAttribute('aFronde') ? { fronde: geo.getAttribute('aFronde') } : {}),
      esfera: geo.boundingSphere!.clone(),
    };
  }
  function novoDe(nome: string): AtributosMalha | null {
    if (!malhasEstilo) return null;
    const pronto = novos.get(nome);
    if (pronto !== undefined) return pronto;
    const malha = malhasEstilo[nome];
    let feito: AtributosMalha | null = null;
    if (malha) {
      const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
      if (malha.p) geo.setAttribute('aPendulo', atributoPendulo(malha.p));
      if (comFrondes(nome)) geo.setAttribute('aFronde', atributoFronde(malha));
      feito = atributosDe(compactarGeometria(geo));
    }
    novos.set(nome, feito);
    return feito;
  }
  /** Samambaia, rocha e tronco caído: a malha do estilo (E4) sobre a do \`flora.json\`. */
  function vestir(nome: string, geo: THREE.BufferGeometry): void {
    if (nome.startsWith('Folhas_')) {
      vestirCopaGeo(nome, geo);
      return;
    }
    const antigo = antigos.get(nome);
    if (!antigo) return;
    const novo = novoDe(nome);
    const alvo = novo || antigo;
    if (geo.getAttribute('position') === alvo.position) return;
    aplicarAtributos(geo, alvo);
    // Esfera que cobre as duas versões: as instâncias já montadas guardam a
    // esfera da geometria e não podem ser cortadas da tela na troca.
    const esfera = antigo.esfera.clone();
    if (novo) esfera.union(novo.esfera);
    geo.boundingSphere = esfera;
    for (const e of envoltas.get(nome) ?? []) vestirEnvolta(geo, e);
  }
  function aplicarAtributos(geo: THREE.BufferGeometry, alvo: AtributosMalha): void {
    if (alvo.uvT3 && alvo.bT3) {
      geo.setAttribute('aUvT3', alvo.uvT3);
      geo.setAttribute('aT3', alvo.bT3);
    } else {
      geo.deleteAttribute('aUvT3');
      geo.deleteAttribute('aT3');
    }
    geo.setAttribute('position', alvo.position);
    geo.setAttribute('color', alvo.color);
    geo.setAttribute('normal', alvo.normal);
    if (alvo.pendulo) geo.setAttribute('aPendulo', alvo.pendulo);
    else geo.deleteAttribute('aPendulo');
    if (alvo.fronde) geo.setAttribute('aFronde', alvo.fronde);
  }

  /**
   * L5: o tronco e a copa de um chunk usam uma geometria PRÓPRIA que divide
   * os atributos da compartilhada e soma o `aCurva` por instância (atributo
   * de instância mora na geometria, e a geometria é de todos os chunks). Sem
   * buffer novo de vértice: só o vec4 por árvore.
   */
  const envoltas = new Map<string, Set<THREE.BufferGeometry>>();
  const ATRIBUTOS_ENVOLTA = ['position', 'color', 'normal', 'aPendulo', 'aUvT3', 'aT3'] as const;
  function vestirEnvolta(geo: THREE.BufferGeometry, e: THREE.BufferGeometry): void {
    for (const nome of ATRIBUTOS_ENVOLTA) {
      const a = geo.getAttribute(nome);
      if (a) e.setAttribute(nome, a);
      else e.deleteAttribute(nome);
    }
    const esfera = geo.boundingSphere!.clone();
    // A árvore curvada sai da esfera da reta (o topo anda até ~0,6 da altura).
    if (e.userData.curvada) esfera.radius *= 1.8;
    e.boundingSphere = esfera;
  }
  function envolver(nome: string, geo: THREE.BufferGeometry, curvas: Float32Array): THREE.BufferGeometry {
    const e = new THREE.BufferGeometry();
    e.name = `${nome}:curva`;
    let curvada = false;
    for (let i = 2; i < curvas.length; i += 4) if (curvas[i] > 0) { curvada = true; break; }
    e.userData = { curvada, envolta: nome };
    e.setAttribute('aCurva', new THREE.InstancedBufferAttribute(curvas, 4));
    vestirEnvolta(geo, e);
    let lista = envoltas.get(nome);
    if (!lista) envoltas.set(nome, (lista = new Set()));
    lista.add(e);
    return e;
  }
  /** Solta só o `aCurva`: os atributos divididos são da geometria compartilhada. */
  function soltarEnvolta(e: THREE.BufferGeometry): void {
    envoltas.get(e.userData.envolta as string)?.delete(e);
    for (const nome of ATRIBUTOS_ENVOLTA) e.deleteAttribute(nome);
    e.dispose();
  }
  function aplicarEstilo(): void {
    invalidarSombra('estilo');
    for (const [nome, geo] of geometrias) if (!nome.startsWith('Folhas_')) vestir(nome, geo);
  }
  // Samambaia, rocha e tronco caído: a malha do `flora.json` enquanto a do
  // estilo (E4) carrega, ou se falhar. Alcança inclusive chunks preparados.
  void carregarFloraEstilo().then((malhas) => {
    malhasEstilo = malhas;
    aplicarEstilo();
  });
  // As copas (T3 e a do estilo) têm normal esférica: o verso não inverte.
  materiais.copaEsferica.value = 1;
  aplicarCopas();

  /**
   * O plano já em buffers (do Worker, ou do `floraTipada` aqui) vira um
   * `InstancedMesh` por malha, na ordem alfabética (determinístico e fácil de
   * ler no `children` do grupo no smoke). Só cópia de buffer: as matrizes já
   * vêm compostas.
   */
  const montarTipada = (dados: FloraTipada, plano: PlanoFlora, inicio: number): CenaFlora => {
    const grupo = new THREE.Group();
    grupo.name = 'flora_detalhada';
    grupo.userData = {
      arvores: dados.arvores,
      subBosque: dados.subBosque,
      triangulos: dados.triangulos,
      malhas: dados.malhas.length,
      contagens: dados.contagens,
    };

    let desenhos = 0;
    for (const g of dados.grupos) {
      const base = geometria(g.malha);
      if (!base) continue;
      const arvore = g.tipo === 'tronco' || g.tipo === 'copa';
      const geo = arvore
        ? envolver(g.malha, base, dados.curvas.slice(g.inicio * 4, (g.inicio + g.quantidade) * 4))
        : base;
      const mat = materialDoTipo(g.tipo, materiais, g.malha);
      const inst = new THREE.InstancedMesh(geo, mat, g.quantidade);
      if (arvore) inst.customDepthMaterial = materiais.sombraArvore;
      // R14: o arbusto, o sub-bosque e a samambaia com sombra do sol, mais larga em volta do pé.
      else if (g.sombra && (g.tipo === 'arbusto' || g.tipo === 'sub_bosque' || g.tipo === 'samambaia')) inst.customDepthMaterial = materiais.sombraArbusto;
      inst.name = `flora:${g.malha}`;
      // FL1: `fl1` = quantas das últimas instâncias são da camada a mais do chão da mata.
      inst.userData = { malha: g.malha, tipo: g.tipo, quantidade: g.quantidade, fl1: g.fl1 ?? 0 };
      if (g.tipo === 'copa') {
        copasVivas.add(inst);
        vestirCopa(inst);
        // AC1: a gêmea do pré-passe (só desenha com a copa T3 e a chave).
        gemeaDePrepasseT3(inst, preDaCopa);
      } else if (g.tipo === 'copa_caida' && lerNomeDaCopaCaida(g.malha).copa) {
        deitadasVivas.add(inst);
        vestirDeitada(inst);
      }
      inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      (inst.instanceMatrix.array as Float32Array).set(dados.matrizes.subarray(g.inicio * 16, (g.inicio + g.quantidade) * 16));
      inst.instanceColor = new THREE.InstancedBufferAttribute(
        dados.cores.slice(g.inicio * 3, (g.inicio + g.quantidade) * 3),
        3,
      );
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      inst.castShadow = g.sombra;
      inst.receiveShadow = true;
      inst.frustumCulled = true;
      if (typeof inst.computeBoundingSphere === 'function') inst.computeBoundingSphere();
      // Lote 9b: o recorte por instância na tela (sai sozinho no `dispose`).
      registrarRecorteFlora(inst);
      grupo.add(inst);
      desenhos++;
    }
    // Item 2: os frutos das árvores do chunk (uma instância; some sem fruto visível).
    // F2: e os cogumelos, noutra instância (a malha de chapéu e pé).
    const camadasFruto = criarCamadasFruto(dados.frutos, materialFruto, materialCogumelo);
    for (const c of camadasFruto) grupo.add(c.malha);
    grupo.userData.frutos = camadasFruto.reduce((s, c) => s + c.total, 0);

    // O descarte é do GRUPO, não do sistema: geometria e materiais são
    // compartilhados entre as janelas e só morrem no `descartar()` do sistema.
    const descartar = (): void => {
      for (const c of camadasFruto) c.descartar();
      grupo.removeFromParent();
      grupo.traverse((o) => {
        const inst = o as THREE.InstancedMesh;
        // A gêmea do pré-passe morre com a copa dela (lê a geometria da copa).
        if (!inst.isInstancedMesh || inst.userData.gemeaPrepasse) return;
        copasVivas.delete(inst);
        deitadasVivas.delete(inst);
        inst.dispose();
        if (inst.geometry.userData.envolta) soltarEnvolta(inst.geometry);
      });
      grupo.clear();
    };

    const ms = performance.now() - inicio;
    grupo.userData.ms = Number(ms.toFixed(1));
    return { grupo, plano, triangulos: dados.triangulos, drawCalls: desenhos, ms, descartar };
  };

  // Caminho síncrono (reserva e cena inteira): planeja aqui e passa pela
  // mesma montagem dos buffers.
  const montar = (mapa: MapaGerado, vegetacao: VegetacaoMapa, opcoesPlano: OpcoesPlanoFlora = {}): CenaFlora => {
    const inicio = performance.now();
    const plano = planejarFlora(mapa, vegetacao, asset, opcoesPlano);
    return montarTipada(floraTipada(plano), plano, inicio);
  };

  // O plano feito pelo Worker: sem a lista de itens (`plano.itens` vazio).
  const montarPreparada = (dados: FloraTipada): CenaFlora => {
    const plano: PlanoFlora = {
      itens: [],
      arvores: dados.arvores,
      subBosque: dados.subBosque,
      contagens: dados.contagens,
      malhas: dados.malhas,
      triangulos: dados.triangulos,
      frutos: [],
    };
    return montarTipada(dados, plano, performance.now());
  };

  const montarAquecimento = (): CenaFlora => {
    const nomes = Object.keys(asset.meshes).sort();
    const folhas = nomes.filter((n) => n.startsWith('Folhas_'));
    // A copa deitada (B49b) só existe com o nome composto (forma@copa da espécie).
    const deitadas = folhas.map((f) => nomeDaCopaCaida(FORMAS_COPA_CAIDA[0], f));
    const sombraDe = (tipo: TipoFlora): string =>
      tipo === 'tronco' || tipo === 'copa' ? 'arvore' : tipo === 'arbusto' || tipo === 'sub_bosque' || tipo === 'samambaia' ? 'arbusto' : 'padrao';
    const vistos = new Set<string>();
    const grupos: FloraTipada['grupos'] = [];
    for (const tipo of TIPOS_FLORA) {
      for (const malha of tipo === 'copa_caida' ? [...deitadas, ...nomes] : nomes) {
        // A copa (em pé) veste a geometria pelo nome: só as `Folhas_*`.
        if ((tipo === 'copa') !== malha.startsWith('Folhas_')) continue;
        const deitada = tipo === 'copa_caida' ? lerNomeDaCopaCaida(malha).copa : null;
        const chave = deitada
          ? `deitada|${deitada.startsWith('Folhas_Conifera_')}`
          : tipo === 'copa'
            ? `copa|${materialDoTipo(tipo, materiais, malha).uuid}|${materialDoTipo(tipo, materiais, malha, true).uuid}`
            : `${materialDoTipo(tipo, materiais, malha).uuid}|${sombraDe(tipo)}`;
        if (vistos.has(chave) || !geometria(malha)) continue;
        vistos.add(chave);
        grupos.push({ malha, tipo, sombra: true, inicio: grupos.length, quantidade: 1 });
      }
    }
    const n = grupos.length;
    return montarPreparada({
      grupos,
      matrizes: new Float32Array(n * 16),
      cores: new Float32Array(n * 3),
      curvas: new Float32Array(n * 4),
      frutos: new Float32Array(0),
      arvores: 0,
      subBosque: 0,
      contagens: {} as FloraTipada['contagens'],
      malhas: grupos.map((g) => g.malha),
      triangulos: 0,
    });
  };

  const descartarCena = (cena: CenaFlora): void => cena.descartar();

  const descartar = (): void => {
    for (const geo of geometrias.values()) geo.dispose();
    geometrias.clear();
    sistemasT3.delete(aplicarCopas);
    copasVivas.clear();
    deitadasVivas.clear();
    for (const mat of Object.values(materiais.copaDeitada)) mat.dispose();
    for (const mat of [materiais.t3.copa, materiais.t3.copaSalgueiro, materiais.t3.copaPerene, materiais.t3.sombra, materiais.t3.sombraPerene, ...materiais.t3.pre.values()]) mat?.dispose();
    for (const mat of [materiais.casca, materiais.cascaArvore, materiais.copa, materiais.subBosque, materiais.samambaia, materiais.taboa, materiais.f2.arbusto, materiais.f2.baixo, materiais.f2.erva, materiais.f2.perene, materiais.copaPerene, materiais.sombraArvore, materiais.sombraCopa, materiais.sombraArbusto, materialFruto, materialCogumelo]) mat?.dispose();
  };

  return { materiais, montar, montarPreparada, montarAquecimento, descartarCena, descartar };
}
