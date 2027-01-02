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
import { aplicarFolhagem, folhasDaEspecie, type UniformesFolhagem } from './folhagem_view';
import { FOLHAGENS, folhagemDaMalha } from './sim/folhas_especie';
import { aplicarFolhaNaSombra, aplicarFolhaRecortada, atributoFolha } from './folha_recortada';
import { aplicarLuzDaFolha } from './luz_folha';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import { comFragmentoVazio, profundidadeSemCor } from './sombra_tela';
import { invalidarSombra, vigiarNaSombra } from './sombra_cache';
import { soltarGemeas } from './sombra_indexada';
import { LARGURA_SOMBRA_ARBUSTO } from './mancha_contato_view';
import type { ChaoUniforms } from './chao_view';
import type { MapaGerado } from './sim/mapa/janela';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import { ESPECIES_F1 } from './sim/mapa/flora_f1';
import { malhasDeRaiz } from './sim/raiz_malha';
import { PREFIXO_BEIRA, malhasDaBeira } from './sim/beira_malha';
import { malhasDeCaidos, type MalhaCaido } from './sim/caidos_malha';
import { MALHA_COVA, formaDaCaida, malhaDaCova, nomeDaRecenteInteira, recenteInteira, troncoDaCaida, troncoDaRecente, type MedidaDeitada } from './sim/arvore_deitada';
import { antigaInteira, lerTronco, troncoLido } from './sim/arvore_antiga';
import { deitarCopa, lerNomeDaCopaCaida, nomeDaCopaCaida } from './sim/copa_deitada';
import { copaCortada, malhaDoToco, malhaDoTroncoCortado, nomeDoToco, pecaCortada } from './sim/arvore_cortada';
import { FORMAS_COPA_CAIDA, RECENTE } from './sim/caidos_malha';
import { aplicarCopaDeitada, aplicarVentoNaCasca } from './copa_caida_view';
import { encadearRemendo, remendar } from './remendo';
import { GLSL_CURVA } from './sim/curva_arvore';
import { aplicarPendulo, atributoPendulo } from './pendulo_view';
import { compactarGeometria, compactarSolto } from './atributos_compactos';
import { DEFINE_MASSA, aplicarCopaT3, atributoT3, lerContornosT3, type ContornosT3, comPrepasseT3, criarSombraT3, gemeaDePrepasseT3, criarUniformesT3, maiorBillboard, massaDaCopa, texturaDoAtlasT3, type MalhaT3, type UniformesT3 } from './copa_t3_view';
import { engrossarTroncosF1 } from './sim/tronco_grosso';
import { DOBRA_DA_CASCA, amaciarNormais } from './sim/normal_macia';
import { criarCamadasFruto, criarMaterialCogumelo, criarMaterialFruto } from './frutos_view';
import { ancorasDoAsset } from './sim/frutos';
import { PLANTAS_F2 } from './sim/tomba_planta';
import { solturaDe } from './sim/vento_caida';
import { aplicarCascaBetula } from './casca_betula';
import { ANCORAS_DAS_CAIDAS, ancorasDoCaido, especieDaMalhaF2, PREFIXO_F2, type FormaF2 } from './sim/flora_f2';

/**
 * F2 (item 3): as três formas das moitas — o mesmo vento por porte (com a
 * altura, V2c) e a mesma passagem das plantas do L13 (`flora_vento`), cada
 * uma com a medida das malhas dela (`PLANTAS_F2`, a mesma que o fruto usa
 * para balançar junto). O perene não leva a cor do outono.
 */
export const FORMAS_F2: Readonly<Record<FormaF2, FormaPlanta>> = {
  // R53: cada vara da amora, da framboesa e da rosa-mosqueta dobra inteira; `abre` só vale para a malha sem grupos.
  arbusto: { ...PLANTAS_F2.arbusto, abre: 0.14, frondes: true, dePe: true, macia: true, tomba: true, porHaste: true },
  perene: { ...PLANTAS_F2.perene, abre: 0.12, tomba: true },
  baixo: { ...PLANTAS_F2.baixo, abre: 0.07, tomba: true },
  erva: { ...PLANTAS_F2.erva, abre: 0.2, tomba: true },
};
import {
  medidaCortada,
  medidaDaCaida,
  floraTipada,
  planejarFlora,
  variantesDaEspecie,
  type FloraTipada,
  type OpcoesPlanoFlora,
  type PlanoFlora,
  type TipoFlora,
  TIPOS_FLORA,
} from './sim/flora_plano';
import superficieJson from '../../dados/superficie.json';
import { baixarComprimido, baixarJson, FalhaAoBaixar } from './arquivos';
import { lerFloraT3, type FloraT3 } from './flora_t3_bin';
import { doTopoParaABase } from './malha_t3';
import { registrarRecorteFlora } from './recorte_flora';
import { MEDIUMP_COPA, comMediumpNoFragmento } from './fragmento_mediump';
import { comChavesDaCopa, vigiarChavesDaCopa } from './flora_sombra_medicao';
import { malhasDePedra } from './sim/pedra_malha';
import { TINTA_NO_VERTICE, aplicarRochaDaMontanha, ehRochaPintada, pintarSoCamadas } from './rocha_montanha_view';
import { BORDA_PADRAO } from './terreno_relevo_view';
import { MONTANHA } from './sim/mapa/montanha';
import { MALHA_GIESTA, malhaDaGiesta, malhasDeUrze } from './sim/urze';
import { materialDaUrze } from './urze_view';
import { ancorasDoZimbro, malhaDoZimbro } from './sim/zimbro';
import { FOLGA_ESFERA_CURVADA, registrarEsferaReta } from './esfera_curvada';
import { registrarQueda } from './folha_caida';
import { registrarSombraSimples, simplificarCopaDaSombra, type ModeloSombraSimples } from './copa_sombra_simples';

// --- asset ------------------------------------------------------------------

export interface MalhaFlora {
  /** Posições (x,y,z por vértice) — mesma ordem de `types.MeshData.v`. */
  v: number[];
  /** Cor por vértice em hex (`#rrggbb`), como no `flora.json`. */
  c: string[];
  /** Triângulos da malha (conveniência para orçamento; `c.length / 3`). */
  tri?: number;
  /** Normais por vértice (só as malhas geradas no jogo, ex. `sim/caidos_malha`). */
  n?: number[];
  /** T2b: pêndulo por vértice (queda, comprimento, fase) das cortinas do salgueiro. */
  p?: number[];
  /** O recorte da haste por vértice, só na urze (`sim/urze`). */
  h?: number[];
  /** O lugar de cada vértice na folha recortada (`sim/lugar_folha`). */
  fo?: number[];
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

let faltaBaixar = false;
/** Algum arquivo da flora não baixou, mesmo tentando de novo (o boot avisa e oferece outra tentativa). */
export function floraIncompleta(): boolean {
  return faltaBaixar;
}
function anotarFalta(erro: unknown): void {
  if (erro instanceof FalhaAoBaixar) faltaBaixar = true;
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
      return montarFloraBase(await baixarJson('data/flora.json'));
    })().catch((erro: unknown) => {
      anotarFalta(erro);
      console.warn('[flora] asset detalhado indisponível; fica a mata simples da F6:', erro);
      return null;
    });
  }
  return promessaFlora;
}

/** O asset congelado a partir do `flora.json` lido (puro: o loader e os testes montam por aqui). */
export function montarFloraBase(json: unknown): FloraAsset {
  const lido = comRaizes(validarFlora(json));
  // T2b: as âncoras de flor da tília (`meta.ancoras` do `flora.json`), na casca da copa.
  const brutas = lido.meta?.ancoras as Record<string, number[][]> | undefined;
  return brutas ? { ...lido, ancoras: ancorasDoAsset(brutas, lido.meshes) } : lido;
}

/**
 * R2: as raízes do barranco (`sim/raiz_malha`) somadas ao asset — geradas no
 * jogo, porque o `flora.json` é o asset congelado da oficina. N3: e as
 * plantas da beira (`sim/beira_malha`).
 */
export function comRaizes(asset: FloraAsset): FloraAsset {
  // T1: e as versões novas de tronco caído e os galhos (`sim/caidos_malha`).
  // E o pé do tronco da mata engrossado por regra (`sim/tronco_grosso`).
  // R6: os caídos, a recente e as copas deitadas. MA1: as pedras da montanha (`sim/pedra_malha`).
  // MA3: a urze. LC2: o zimbro da serra (`sim/zimbro`) e os frutos dele, e a giesta.
  return { ...asset, ancoras: { ...asset.ancoras, ...ancorasDoZimbro() }, meshes: { ...malhasDeRaiz(), ...malhasDaBeira(), ...malhasDeCaidos(), ...malhasDePedra(), ...malhasDeUrze(), ...malhaDoZimbro(), [MALHA_GIESTA]: malhaDaGiesta(), ...engrossarTroncosF1(asset.meshes) } };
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
 * Árvores da F1 (oficiais desde 2026-12-04) e plantas da F2 (`estilo`; null:
 * sem ele, não há F2) somadas ao asset congelado, que não muda. Pura: o loader
 * e os testes montam por aqui; lança se o `flora_f1.json` não serve.
 */
export function montarFloraF1(base: FloraAsset, f1Json: unknown, estilo: EstiloLido | null): FloraAsset {
  const lidos = validarFlora(f1Json);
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
  const f2 = f2DoEstilo(estilo);
  // F2: as âncoras do cogumelo-ostra na casca de cada tronco caído (a do estilo, se houver).
  const caidos: Record<string, number[][]> = {};
  for (const nome of Object.keys(base.meshes)) {
    if (!nome.startsWith('Troncos_caidos')) continue;
    const a = ANCORAS_DAS_CAIDAS[nome] ?? ancorasDoCaido(estilo?.meshes[nome] ?? base.meshes[nome]);
    if (a.length) caidos[nome] = a;
  }
  const ancoras = { ...ancorasF1, ...f2.ancoras, ...caidos };
  return {
    meta: base.meta,
    meshes: { ...base.meshes, ...novos.meshes, ...f2.meshes },
    ...(Object.keys(ancoras).length ? { ancoras } : {}),
  };
}

/**
 * Busca e monta a flora do jogo. Falha vira `null` e o chamador fica com a
 * flora de antes (a árvore F1 cai na espécie-base, nunca some).
 */
let promessaF1: Promise<FloraAsset | null> | null = null;
export function carregarFloraF1(): Promise<FloraAsset | null> {
  if (!promessaF1) {
    promessaF1 = (async () => {
      // F2: o estilo vem junto (em paralelo): as moitas da F2 moram nele.
      const estilo = carregarEstiloLido();
      // E a copa T3, também em paralelo: o boot espera por ela, para a árvore nunca aparecer sem copa no começo.
      const copas = carregarFloraT3();
      const base = await carregarFloraDetalhada();
      if (!base) return null;
      const asset = montarFloraF1(base, await baixarJson('data/flora_f1.json'), await estilo);
      await copas;
      return asset;
    })().catch((erro: unknown) => {
      anotarFalta(erro);
      console.warn('[flora] árvores F1 indisponíveis; fica a flora anterior:', erro);
      return null;
    });
  }
  return promessaF1;
}

/**
 * Malhas do estilo (`node tools/flora/cli-estilo.mjs`), todas com normais
 * (`n`) e os mesmos nomes do asset: samambaias, rochas e o tronco caído
 * refeitos com cor e normal por vértice (E4). É buscado ao montar o sistema; até chegar, ou se falhar,
 * ficam as malhas do `flora.json`.
 */
export const PREFIXOS_ESTILO = ['Samambaias_', 'Sub_bosque_', 'Rochas_', 'Troncos_caidos'] as const;
export function estilizavel(nome: string): boolean {
  return PREFIXOS_ESTILO.some((p) => nome.startsWith(p));
}
export interface MalhaFloraEstilo extends MalhaFlora, MalhaComFrondes {
  n: number[];
  c: string[];
}
/** L15: as malhas com grupos de frondes (`aFronde`), que giram inteiros na passagem; V3b, R60 e R53: e as hastes do sub-bosque, da taboa e das moitas de vara. */
export function comFrondes(nome: string): boolean {
  return nome.startsWith('Samambaias_') || nome.startsWith('Sub_bosque_') || nome.startsWith(`${PREFIXO_BEIRA}_`)
    || especieDaMalhaF2(nome)?.forma === 'arbusto';
}
/** As malhas cujo material lê o lugar na folha (`aFolha`, `folha_recortada`). */
function temFolhaRecortada(nome: string): boolean {
  return nome.startsWith('Samambaias_') || nome.startsWith('Sub_bosque_') || nome.startsWith(`${PREFIXO_BEIRA}_`) || especieDaMalhaF2(nome) !== null;
}
/** `aFolha` na ordem da tela (`atributoT3`). */
function folhaDaMalha(malha: MalhaFlora): THREE.BufferAttribute {
  return atributoFolha(malha.fo && Array.from(atributoT3(malha.fo, 1).array), malha.c.length);
}

/** O `flora_estilo.json` lido: as malhas e as âncoras de fruto da F2 (`meta.ancoras`). */
export interface EstiloLido {
  meshes: Record<string, MalhaFloraEstilo>;
  ancoras: Record<string, number[][]>;
}
/** Confere o `flora_estilo.json` e separa as malhas das âncoras. */
export function lerEstilo(json: unknown): EstiloLido {
  const meshes = validarFloraEstilo(json);
  return { meshes, ancoras: (json as { meta?: Partial<EstiloLido> }).meta?.ancoras ?? {} };
}
let promessaEstilo: Promise<EstiloLido | null> | null = null;
function carregarEstiloLido(): Promise<EstiloLido | null> {
  if (!promessaEstilo) {
    promessaEstilo = (async () => {
      return lerEstilo(await baixarJson('data/flora_estilo.json'));
    })().catch((erro: unknown) => {
      anotarFalta(erro);
      console.warn('[flora] flora_estilo.json indisponível; ficam as malhas do flora.json (e sem a F2):', erro);
      return null;
    });
  }
  return promessaEstilo;
}
export function carregarFloraEstilo(): Promise<Record<string, MalhaFloraEstilo> | null> {
  return carregarEstiloLido().then((e) => e?.meshes ?? null);
}

// --- T3: folhagem E -----------------------------------------------------------

let copaEmMassa = false;
/** O modo ARTÍSTICO veste a copa T3 em massa (`copa_t3_view`): um atributo a mais nas copas e outro programa, só enquanto ligada. */
export function definirCopaEmMassa(ligada: boolean): void {
  if (copaEmMassa === ligada) return;
  copaEmMassa = ligada;
  for (const f of sistemasT3) f();
}
const sistemasT3 = new Set<() => void>();
/**
 * Fim das copas de reserva (decisão do operador, 2026-12-14: "não precisamos
 * de reserva, o objetivo é fazer a T3 funcionar"): o jogo baixa e usa SÓ a
 * copa T3. A copa clássica de `flora.json`/`flora_f1.json` vai só como resumo
 * (`tools/flora/copa_resumo.mjs`). Se a copa falha (asset, atlas
 * ou shader da T3), o erro fica no console e no registro
 * (`falhasDaCopa`) e a árvore fica sem copa até recarregar: nenhuma outra copa
 * é baixada no lugar.
 */
let folhagemT3Quebrada = false;
const falhas: string[] = [];
/** As falhas de copa desta sessão, para o registro (`falhas_copa`). */
export function falhasDaCopa(): readonly string[] {
  return falhas;
}
function registrarFalhaCopa(texto: string, erro?: unknown): void {
  anotarFalta(erro);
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
/**
 * Só para testes: esquece os assets de copa buscados e as falhas marcadas.
 * @soTeste esquece o estado do módulo entre um caso e outro.
 */
export function reiniciarFolhagemT3ParaTeste(): void {
  promessaT3 = null;
  contornosT3 = null;
  folhagemT3Quebrada = false;
  faltaBaixar = false;
  falhas.length = 0;
}
/** A copa T3 pronta: as malhas e a textura do atlas (que vai aos uniformes de cada sistema). */
interface CopaT3 { flora: FloraT3; atlas: THREE.Texture }
let promessaT3: Promise<CopaT3 | null> | null = null;
/** Os contornos do `flora_t3.bin`: a grade do atlas para a copa da sombra (null: asset sem eles). */
let contornosT3: ContornosT3 | null = null;
/** Busca `flora_t3.bin` uma vez. */
export function carregarFloraT3(): Promise<CopaT3 | null> {
  if (!promessaT3) {
    promessaT3 = (async () => {
      const flora = lerFloraT3(await baixarComprimido('data/flora_t3.bin'));
      contornosT3 = lerContornosT3(flora);
      return { flora, atlas: texturaDoAtlasT3(flora.atlas) };
    })().catch((erro: unknown) => {
      registrarFalhaCopa('flora_t3.bin indisponível', erro);
      return null;
    });
  }
  return promessaT3;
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
    if (Array.isArray(a)) ancoras[nome] = a.map((p) => p.slice(0, 6));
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
// Mora em `sim/flora_plano.ts`, para rodar também no Worker; daqui sai só o
// que a cena importa junto com o resto da flora.

export { entradaFloraDoChunk, resumoDaFlora, vegetacaoEmVolta } from './sim/flora_plano';
export type { ResumoFlora } from './sim/flora_plano';

// --- cena (three) -----------------------------------------------------------

/** Os materiais da copa de uma espécie: em pé, deitada e a sombra. */
export interface CopaDaEspecie {
  /** A copa de ramos e billboards (T3). */
  t3: THREE.MeshLambertMaterial;
  /**
   * B49b: a copa deitada — o programa das copas em pé, com a dobra do vento
   * da deitada e a passagem (`copa_caida_view`).
   */
  deitadaT3: THREE.MeshLambertMaterial;
  /** B9: a sombra com a curva e a mesma queda do desenho. */
  sombraT3: THREE.MeshDepthMaterial;
}

/** Os materiais da copa da malha `Folhas_<Especie>_<n>`, em pé ou deitada. */
export function copaDaMalha(materiais: MateriaisFlora, malha: string): CopaDaEspecie {
  return materiais.copas[folhagemDaMalha(malha).indice];
}

/** O material da copa caída `nome` (`Copas_caidas_…`): a deitada da espécie dela. */
export function copaDaCaida(materiais: MateriaisFlora, nome: string): THREE.MeshLambertMaterial {
  return copaDaMalha(materiais, lerNomeDaCopaCaida(nome).copa ?? '').deitadaT3;
}

export interface MateriaisFlora {
  casca: THREE.MeshLambertMaterial;
  /** A da árvore deitada que guarda a copa: os galhos dela vão no vento (`copa_caida_view`). A antiga usa a `casca`. */
  cascaDeitada: THREE.MeshLambertMaterial;
  /** R37: a mesma, com o desenho da bétula. */
  cascaBetulaCaida: THREE.MeshLambertMaterial;
  cascaBetulaCortada: THREE.MeshLambertMaterial;
  /** MA4c: as rochas grandes da montanha e as pedras da água, pintadas como o paredão. */
  rochaMontanha: THREE.MeshLambertMaterial;
  /** L5: a casca do tronco das árvores, com a curva da beira. */
  cascaArvore: THREE.MeshLambertMaterial;
  /** L5: a profundidade (sombra) do tronco e da copa, com a mesma curva. */
  sombraArvore: THREE.MeshDepthMaterial;
  /** R14: a sombra do sol dos arbustos (F2 com sombra, sub-bosque, samambaia), mais larga (`LARGURA_SOMBRA_ARBUSTO`). */
  sombraArbusto: THREE.MeshDepthMaterial;
  sombraFolha: THREE.MeshDepthMaterial;
  /**
   * R35: os materiais de copa de cada linha da tabela de espécies, na ordem de
   * `FOLHAGENS` (`copaDaMalha`). O programa é o mesmo; mudam as cores, a queda
   * e o que a árvore nova segura. Só o salgueiro tem o pêndulo das cortinas (T2b).
   */
  copas: CopaDaEspecie[];
  /** A copa ainda sem malha (o `flora_t3.bin` não chegou, falhou ou não compila): nada se desenha nem compila. */
  semCopa: THREE.MeshLambertMaterial;
  /** L13: a planta do sub-bosque (vento por porte e passagem, `flora_vento`). */
  subBosque: THREE.MeshLambertMaterial;
  /** L13: a samambaia e a taboa, cada uma com o seu porte e a sua medida. */
  samambaia: THREE.MeshLambertMaterial;
  taboa: THREE.MeshLambertMaterial;
  /** F2 (item 3): um material por forma de moita (`FORMAS_F2`). */
  f2: Record<FormaF2, THREE.MeshLambertMaterial>;
  urze: THREE.MeshLambertMaterial;
  /** T3: os uniformes do atlas e os pré-passes. */
  t3: {
    u: UniformesT3;
    /** AC1: o material de pré-passe de profundidade de cada copa T3 (`OTIM.prepasseCopasT3`). */
    pre: ReadonlyMap<THREE.Material, THREE.MeshLambertMaterial>;
  };
}

/**
 * Copa de cartões (E3): no verso de um triângulo o three inverte a normal
 * (`DoubleSide`); com normal esférica (as copas da T3) isso
 * escureceria metade dos cartões do lado do sol: o verso não inverte.
 */
export function aplicarCopaEsferica(mat: THREE.MeshLambertMaterial): void {
  encadearRemendo(mat, 'copa-esferica', (shader) => remendar(shader, {
    fragmento: [['#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      #ifdef DOUBLE_SIDED
        normal *= faceDirection;
      #endif`]],
  }));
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
  /** Planeja e monta de uma vez, para os testes; o jogo planeja antes (`floraDoChunkAosPoucos`) e chama `montarPreparada`. */
  montar(mapa: MapaGerado, vegetacao: VegetacaoMapa, opcoes?: OpcoesPlanoFlora): CenaFlora;
  /**
   * Monta o plano pronto (do Worker ou de `floraDoChunkAosPoucos`): só cria os
   * `InstancedMesh` a partir dos buffers. O `plano.itens` da cena fica vazio.
   */
  montarPreparada(dados: FloraTipada): CenaFlora;
  /**
   * DO1: faz UMA malha que falta das que o plano usa (a árvore caída nasce do
   * tronco e da copa da espécie na primeira vez: 2–10 ms no Node cada), ou só
   * lê o tronco dela. `true`: ainda pode faltar (chame de novo, noutro
   * quadro se o orçamento acabou); `false`: `montarPreparada` acha tudo pronto.
   */
  prepararMalha(dados: FloraTipada): boolean;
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

/** MA4c: o material da rocha grande: parado no vento, com a neve por cima da pintura (na âncora de cor, o último remendo roda primeiro). */
export function criarRochaDaMontanha(chao: OpcoesSistemaFlora['chao'], laje = false): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = 'rocha-montanha';
  aplicarNeveNoObjeto(mat, chao, superficieJson, laje);
  aplicarRochaDaMontanha(mat, chao.tDetalhe ?? { value: null }, BORDA_PADRAO.escala[0], laje ? [0.4, 0.62] : undefined);
  return mat;
}

/**
 * Materiais da cena antiga, na mesma ordem de patches do construtor dela
 * (removido com o mundo antigo em 2026-12-02): vento → neve (casca) /
 * folhagem (folhas) → oclusão por último. Só a copa e o tronco em pé recebem
 * oclusão (pedido do operador: arbusto, sub-bosque, capim e grama não entram;
 * pedra, tronco caído, galho e raiz também não, em qualquer altitude — B68).
 */
export function criarMateriaisFlora(opcoes: Omit<OpcoesSistemaFlora, 'asset'>): MateriaisFlora {
  // L13: os uniformes da passada, da brisa e do vento forte (os da grama).
  // V3b: as copas, os troncos das árvores e os frutos também leem a brisa e o
  // vento forte em ondas, rígidos (`sim/vento_copa`).
  const passagem = opcoes.passagem ?? criarUniformesPassagem();
  // MA4c: a rocha grande da montanha, pintada como o paredão. PT1b: e as pedras da água, dentro e fora dela.
  if (!MONTANHA.ligada) pintarSoCamadas();
  const rochas = { rochaMontanha: criarRochaDaMontanha(opcoes.chao) };
  const casca = makeBarkMaterial(opcoes.wind);
  aplicarNeveNoObjeto(casca, opcoes.chao, superficieJson);
  // L5: o tronco das árvores é a mesma casca com a curva da beira (atributo
  // `aCurva`, que só a árvore tem); rocha, caído e raiz ficam na `casca`.
  const cascaArvore = makeBarkMaterial(opcoes.wind, passagem);
  aplicarNeveNoObjeto(cascaArvore, opcoes.chao, superficieJson);
  aplicarCascaBetula(cascaArvore);
  aplicarOclusao(cascaArvore, opcoes.oclusao, 'casca');
  aplicarCurva(cascaArvore);
  // A árvore deitada com copa: a casca dos caídos, com os galhos no vento. R37: a da bétula, com o desenho dela ao longo do tronco.
  const cascaNoChao = (betula?: 'caida' | 'cortada'): THREE.MeshLambertMaterial => {
    const mat = makeBarkMaterial(opcoes.wind, passagem);
    aplicarVentoNaCasca(mat);
    aplicarNeveNoObjeto(mat, opcoes.chao, superficieJson);
    if (betula) aplicarCascaBetula(mat, betula);
    return mat;
  };
  const cascaDeitada = cascaNoChao(), cascaBetulaCaida = cascaNoChao('caida'), cascaBetulaCortada = cascaNoChao('cortada');

  // L13 (B24): samambaia, planta do sub-bosque e taboa, cada uma com o seu
  // material (vento por porte e passagem); as árvores não passam por aqui.
  // A moita perene (azevinho): neve e chuva sim, a queda e a cor do outono não.
  const perene = { ...opcoes.folhagem, uQuedaT3: { value: 0 }, uMistura: { value: 0 } };
  const subBosque = makePlantaMaterial(opcoes.wind, passagem, 'sub_bosque');
  const samambaia = makePlantaMaterial(opcoes.wind, passagem, 'samambaia');
  const taboa = makePlantaMaterial(opcoes.wind, passagem, 'taboa');
  const f2 = {
    arbusto: makePlantaMaterial(opcoes.wind, passagem, 'f2-arbusto', FORMAS_F2.arbusto),
    baixo: makePlantaMaterial(opcoes.wind, passagem, 'f2-baixo', FORMAS_F2.baixo),
    erva: makePlantaMaterial(opcoes.wind, passagem, 'f2-erva', FORMAS_F2.erva),
    perene: makePlantaMaterial(opcoes.wind, passagem, 'f2-perene', FORMAS_F2.perene),
  };
  for (const mat of [subBosque, samambaia, taboa, f2.arbusto, f2.baixo, f2.erva]) aplicarFolhagem(mat, opcoes.folhagem, false);
  aplicarFolhagem(f2.perene, perene, false);
  // A moita guarda a normal da planta inteira com a frente da folha para baixo; a folha larga, a de cada face; a taboa, a da face amaciada; a fronde já olha para cima.
  for (const mat of [...Object.values(f2), subBosque, samambaia, taboa]) aplicarFolhaRecortada(mat);
  for (const mat of Object.values(f2)) {
    aplicarLuzDaFolha(mat, { desfazFace: true, reflete: true, bojo: true, cima: 0.12, folga: 0.8 });
  }
  aplicarLuzDaFolha(subBosque, { reflete: true, bojo: true, cima: 0.2, folga: 0.5 });
  aplicarLuzDaFolha(taboa, { reflete: true, bojo: true, cima: 0.45, folga: 0.4 });
  aplicarLuzDaFolha(samambaia, { reflete: true, cima: 0.15, folga: 0.4 });
  const urze = materialDaUrze(opcoes.wind, passagem, perene);

  // Lote 12: sem `alphaTest` na malha (a flora não recorta), fragmento vazio (`OTIM.sombraFragmentoVazio`).
  const sombraArvore = comFragmentoVazio(criarSombraCurva());
  const sombraArbusto = comFragmentoVazio(criarSombraArbusto()), sombraFolha = criarSombraArbusto();
  aplicarFolhaNaSombra(sombraFolha);
  // T3: as mesmas cadeias de patch, com a queda por cartão e o atlas por último.
  const uT3 = criarUniformesT3();
  const prepassesT3 = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  const copaT3 = (folhagem: UniformesFolhagem, salgueiro: boolean): THREE.MeshLambertMaterial => {
    const m = makeLeafMaterial(opcoes.wind, passagem);
    m.name = 'copa-t3';
    aplicarFolhagem(m, folhagem, true);
    aplicarCopaEsferica(m);
    aplicarOclusao(m, opcoes.oclusao, 'folha');
    aplicarCurva(m);
    // T2b: as cortinas do salgueiro sentem os mesmos sopros e rajadas no ponto que a grama (V2/V2b).
    if (salgueiro) aplicarPendulo(m, opcoes.wind, passagem);
    aplicarCopaT3(m, uT3);
    // AC14: a chave de medição das etapas da GPU (vento por árvore); ligada = hoje.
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
  // B49b: a copa deitada — a mesma cadeia da copa em pé (folhagem, esférica,
  // atlas da T3, mediump), sem curva, sem pêndulo, sem pré-passe, com a dobra do
  // vento da deitada e a passagem.
  const deitada = (folhagem: UniformesFolhagem): THREE.MeshLambertMaterial => {
    const m = makeLeafMaterial(opcoes.wind, passagem);
    m.name = 'copa-deitada-t3';
    aplicarFolhagem(m, folhagem, true);
    aplicarCopaEsferica(m);
    aplicarCopaDeitada(m, passagem);
    aplicarCopaT3(m, uT3);
    comMediumpNoFragmento(m, MEDIUMP_COPA);
    return m;
  };
  const copas = FOLHAGENS.map((f): CopaDaEspecie => {
    const folhas = folhasDaEspecie(opcoes.folhagem, f), salgueiro = f.especie === 'salgueiro';
    // L3.5/C3: a queda das copas entra na profundidade; o limiar de cada tufo
    // (`mix(aT3.w, hash, 0,25)`) fica em [0, 1]. O
    // cache da sombra redesenha quando a queda anda por essa faixa.
    vigiarNaSombra(folhas.uQuedaT3, [0, 1]);
    const t3 = copaT3(folhas, salgueiro), deitadaT3 = deitada(folhas), sombraT3 = criarSombraT3(uT3, folhas);
    for (const m of [t3, deitadaT3, sombraT3]) registrarQueda(m, folhas);
    return { t3, deitadaT3, sombraT3 };
  });
  const semCopa = new THREE.MeshLambertMaterial({ visible: false });
  semCopa.name = 'sem-copa';
  return { casca, ...rochas, cascaArvore, cascaDeitada, cascaBetulaCaida, cascaBetulaCortada, copas, semCopa, subBosque, samambaia, taboa, f2, urze, sombraArvore, sombraArbusto, sombraFolha, t3: { u: uT3, pre: prepassesT3 } };
}

/**
 * L5 (B10): a curva da árvore da beira (`sim/curva_arvore`) no vertex shader,
 * antes do vento e dos outros patches (entra logo depois do `begin_vertex`).
 * O material passa a exigir o atributo `aCurva` (vec4 por instância).
 */
export function aplicarCurva(mat: THREE.Material): void {
  encadearRemendo(mat, 'curva-arvore', (shader) => remendar(shader, {
    verticeDecl: GLSL_CURVA,
    vertice: [
      ['#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal = curvarNormal(objectNormal, position, aCurva);`],
      ['#include <begin_vertex>', `#include <begin_vertex>
      transformed = curvarPonto(transformed, aCurva);`],
    ],
  }));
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
  mat.onBeforeCompile = (shader) => remendar(shader, {
    uniforms: { uSombraLargura: largura },
    verticeDecl: 'uniform float uSombraLargura;\n',
    vertice: [['#include <begin_vertex>', '#include <begin_vertex>\n      transformed.xz *= uSombraLargura;']],
  });
  mat.customProgramCacheKey = () => 'sombra-arbusto';
  return mat;
}

/** A da taboa: a haste fina tem três lados, e nela nenhuma quina fica. */
const DOBRA_DA_TABOA = 130;

/** A malha da casca vem sem normal, e o `makeGeometry` dá a cada face a sua: o tronco leria como prisma. */
const amaciarCasca = (geo: THREE.BufferGeometry, dobra = DOBRA_DA_CASCA): void => amaciarNormais([{ posicao: geo.getAttribute('position').array, normal: geo.getAttribute('normal').array as Float32Array }], dobra);
/** A geometria de um tronco feito na hora, como as do asset. */
export function geometriaDaCasca({ v, c }: { v: number[]; c: string[] }): THREE.BufferGeometry {
  const geo = makeGeometry({ v, n: [], c, i: [], tri: c.length / 3 });
  amaciarCasca(geo);
  return compactarGeometria(geo);
}

/** Todos os materiais guardados em `v` (objetos, listas e mapas aninhados: `f2`, `copas`, `t3`), cada um uma vez. */
function materiaisDe(v: unknown, achados = new Set<THREE.Material>()): Set<THREE.Material> {
  if (v instanceof THREE.Material) achados.add(v);
  else if (v instanceof Map || Array.isArray(v)) for (const m of v.values()) materiaisDe(m, achados);
  else if (v && Object.getPrototypeOf(v) === Object.prototype) for (const m of Object.values(v)) materiaisDe(m, achados);
  return achados;
}

/** O `aSolto` de uma malha deitada (`solturaDe`), na ordem de vértices do `makeGeometry`. */
const atributoSolto = (v: ArrayLike<number>, x0 = 0, k = 1, folhas = false): THREE.BufferAttribute => atributoT3(solturaDe(v, x0, k, folhas), 4);
/** A deitada que guarda a copa: a recente do mapa e a cortada, menos o toco. */
const comGalhos = (caida: string): boolean => typeof pecaCortada(caida) === 'number' || (pecaCortada(caida) === null && !!troncoDaRecente(caida));
const ehBetula = (caida: string): boolean => !!troncoDaCaida(caida)?.startsWith('Troncos_Betula_');
function materialDoTipo(tipo: TipoFlora, materiais: MateriaisFlora, nome = ''): THREE.MeshLambertMaterial {
  if (tipo === 'copa') return copaDaMalha(materiais, nome).t3;
  if (tipo === 'tronco') return materiais.cascaArvore;
  if (tipo === 'samambaia') return materiais.samambaia;
  if (tipo === 'sub_bosque') return materiais.subBosque;
  if (tipo === 'beira') return materiais.taboa;
  if (tipo === 'arbusto') return materiais.f2[especieDaMalhaF2(nome)?.forma ?? 'arbusto'];
  if (tipo === 'copa_caida') return copaDaCaida(materiais, nome);
  if (tipo === 'tronco_caido' && comGalhos(nome) && !ehBetula(nome)) return materiais.cascaDeitada;
  if (tipo === 'tronco_caido' && ehBetula(nome)) return pecaCortada(nome) === null ? materiais.cascaBetulaCaida : materiais.cascaBetulaCortada;
  if (tipo === 'urze') return materiais.urze;
  if (tipo === 'rocha' && ehRochaPintada(nome)) return materiais.rochaMontanha;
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
  const materiais = criarMateriaisFlora(opcoes);
  // Item 2: os frutos (`frutos_view`), um material para todos os chunks.
  const materialFruto = criarMaterialFruto(opcoes.wind, opcoes.passagem ?? criarUniformesPassagem());
  // CAM1: o fruto no galho some junto com a copa da árvore na transparência da câmera.
  aplicarOclusao(materialFruto, opcoes.oclusao, 'fruto');
  const materialCogumelo = criarMaterialCogumelo();
  const geometrias = new Map<string, THREE.BufferGeometry>();
  /** Nomes do plano sem malha no asset (não se tenta de novo). */
  const semMalha = new Set<string>();

  /** R37: a medida da árvore deitada, pelo tronco da espécie; a copa e o tronco leem a mesma. */
  const medidaDeitada = (tronco: string): MedidaDeitada | null => medidaDaCaida(asset, tronco);
  /** R37, RT5b: a caída feita do tronco da espécie (a recente com a touceira, a antiga seca), montada na primeira vez que aparece. */
  const caidaInteira = (nome: string): (Omit<MalhaCaido, 'n'> & { n?: number[]; emPe?: Float32Array; casca?: number[] }) | null => {
    const peca = pecaCortada(nome);
    if (peca !== null) {
      const de = troncoDaCaida(nome)!, medida = medidaCortada(asset, de);
      return !medida ? null : peca === 'toco' ? malhaDoToco(asset.meshes[de], medida) : malhaDoTroncoCortado(asset.meshes[de], medida, peca);
    }
    const antiga = troncoDaRecente(nome) ? null : troncoDaCaida(nome);
    if (antiga) return asset.meshes[antiga] ? antigaInteira(formaDaCaida(nome), asset.meshes[antiga]) : null;
    const tronco = troncoDaRecente(nome), medida = tronco && medidaDeitada(tronco);
    return medida ? recenteInteira(asset.meshes[tronco!], medida) : null;
  };

  const geometria = (nome: string): THREE.BufferGeometry | null => {
    const cache = geometrias.get(nome);
    if (cache) return cache;
    // B49b: a copa deitada com a copa em pé da espécie (`Copas_caidas_<forma>@Folhas_*`):
    // nasce vazia e veste a copa T3, deitada (`sim/copa_deitada`).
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
    const malha: (MalhaFlora & { emPe?: Float32Array; casca?: number[] }) | null = asset.meshes[nome] ?? (nome === MALHA_COVA ? malhaDaCova() : caidaInteira(nome));
    if (!malha) return null;
    if (nome.startsWith('Folhas_')) {
      // A copa clássica do asset é só resumo: a geometria nasce vazia e veste
      // a copa T3 quando ela estiver pronta.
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
    if (malha.emPe) geo.userData.emPe = atributoT3(malha.emPe, 3).array;
    if (malha.casca && ehBetula(nome)) geo.setAttribute('aCasca', atributoT3(malha.casca, 3));
    // A bétula antiga e o toco dela têm o mesmo material, e nada que o vento mova.
    if (comGalhos(nome)) geo.setAttribute('aSolto', atributoSolto(malha.v));
    else if (ehBetula(nome)) geo.setAttribute('aSolto', new THREE.BufferAttribute(new Float32Array((malha.v.length / 3) * 4), 4));
    geo.computeBoundingSphere();
    // L15: o material da samambaia lê `aFronde`; a histórica leva zeros.
    if (comFrondes(nome)) geo.setAttribute('aFronde', atributoFronde(malha));
    if (malha.h) geo.setAttribute('aUrze', atributoT3(malha.h, 3));
    if (temFolhaRecortada(nome)) geo.setAttribute('aFolha', folhaDaMalha(malha));
    if (!malha.n && /^(Troncos|Raizes)_/.test(nome)) amaciarCasca(geo);
    if (nome.startsWith(`${PREFIXO_BEIRA}_`)) amaciarCasca(geo, DOBRA_DA_TABOA);
    // AC9: atributos compactos (a esfera já saiu do Float32).
    compactarGeometria(geo);
    geometrias.set(nome, geo);
    if (estilizavel(nome)) {
      antigos.set(nome, atributosDe(geo));
      vestir(nome, geo);
    }
    return geo;
  };

  // --- estilo das malhas (E4: samambaia/rocha/tronco caído) ---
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
    /** O lugar na folha recortada (`folha_recortada`). */
    folha?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    /** T3: o lugar no atlas e o billboard (canto, lado, sorteio da queda). */
    uvT3?: THREE.BufferAttribute;
    bT3?: THREE.BufferAttribute;
    /** O que a copa deitada tem de solto no vento (`sim/vento_caida`). */
    solto?: THREE.BufferAttribute;
    /** A normal e a altura na copa inteira, só lidas no ARTÍSTICO (`massaDaCopa`): nascem na primeira vez que ele as pede. */
    massa?: THREE.BufferAttribute;
    /** VF1e: cada vértice da copa cortada com a árvore ainda de pé. */
    emPe?: Float32Array;
    esfera: THREE.Sphere;
  }
  const antigos = new Map<string, AtributosMalha>();
  const novos = new Map<string, AtributosMalha | null>();
  let malhasEstilo: Record<string, MalhaFloraEstilo> | null = null;
  // T3: as copas de ramos.
  let malhasT3: FloraT3 | null = null;
  const feitosT3 = new Map<string, AtributosMalha | null>();
  function t3De(nome: string): AtributosMalha | null {
    if (!malhasT3) return null;
    const pronto = feitosT3.get(nome);
    if (pronto !== undefined) return pronto;
    const original = malhasT3.malha(nome);
    let feito: AtributosMalha | null = null;
    if (original) {
      const malha = doTopoParaABase(original);
      const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
      if (malha.p) geo.setAttribute('aPendulo', atributoPendulo(malha.p));
      compactarGeometria(geo);
      feito = {
        ...atributosDe(geo),
        uvT3: compactarSolto('aUvT3', atributoT3(malha.uv, 2)),
        bT3: compactarSolto('aT3', atributoT3(malha.b, 4)),
      };
      // O billboard abre além do centro gravado na posição.
      feito.esfera.radius += maiorBillboard(malha) * 0.75;
      // AC15: a forma simplificada que o mapa de sombra desenha no lugar desta.
      const simples = sombraSimplesDe(original);
      if (simples) registrarSombraSimples(feito.position, simples);
    }
    feitosT3.set(nome, feito);
    return feito;
  }
  /** AC15: a copa T3 simplificada do mapa de sombra. Recebe a do arquivo: é pela ordem dele que os ramos se escolhem. */
  function sombraSimplesDe(original: MalhaT3): ModeloSombraSimples | null {
    const simples = simplificarCopaDaSombra(original, contornosT3), s = simples && doTopoParaABase(simples);
    let feito: ModeloSombraSimples | null = null;
    if (s) {
      const geo = makeGeometry({ v: s.v.slice(), n: s.n.slice(), c: s.c.slice(), i: [], tri: s.c.length / 3 });
      compactarGeometria(geo);
      feito = {
        position: geo.getAttribute('position'),
        aUvT3: compactarSolto('aUvT3', atributoT3(s.uv, 2)),
        aT3: compactarSolto('aT3', atributoT3(s.b, 4)),
      };
    }
    return feito;
  }
  /** Instâncias de copa vivas, para trocar o material quando a T3 chega ou falha. */
  const copasVivas = new Set<THREE.InstancedMesh>();
  /** B49b: as copas deitadas vivas (o material segue a copa, como as em pé). */
  const deitadasVivas = new Set<THREE.InstancedMesh>();
  const feitosDeitada = new Map<string, AtributosMalha | null>();
  /** B49b: a copa T3 deitada. */
  function deitadaDe(nome: string): AtributosMalha | null {
    const copa = lerNomeDaCopaCaida(nome).copa;
    if (!copa) return null;
    // A forma do nome não muda a copa: as três da espécie dividem a mesma conta. A da cortada é outra, por giro.
    const giro = pecaCortada(nome), chave = giro === null ? copa : nome, pronto = feitosDeitada.get(chave);
    if (pronto !== undefined) return pronto;
    let feito: AtributosMalha | null = null;
    const original = malhasT3?.malha(copa);
    if (original) {
      const tronco = copa.replace('Folhas_', 'Troncos_'), corte = typeof giro === 'number' ? medidaCortada(asset, tronco) : null;
      const malha: MalhaT3 & { emPe?: Float32Array } = corte ? copaCortada(doTopoParaABase(original), corte, giro as number) : doTopoParaABase(deitarCopa(original, undefined, medidaDeitada(tronco)));
      const geo = makeGeometry({ v: malha.v.slice(), n: malha.n.slice(), c: malha.c.slice(), i: [], tri: malha.c.length / 3 });
      compactarGeometria(geo);
      feito = {
        ...atributosDe(geo),
        uvT3: compactarSolto('aUvT3', atributoT3(malha.uv, 2)),
        bT3: compactarSolto('aT3', atributoT3(malha.b, 4)),
        // A da cortada conta do pé e no tamanho de pé; a do mapa, do meio dela.
        solto: compactarSolto('aSolto', corte ? atributoSolto(malha.v, 0, corte.k, true) : atributoSolto(malha.v, RECENTE.centroCopa, 1, true)),
        ...(malha.emPe ? { emPe: atributoT3(malha.emPe, 3).array as Float32Array } : {}),
      };
      feito.esfera.radius += maiorBillboard(malha) * 0.75;
    }
    feitosDeitada.set(chave, feito);
    return feito;
  }
  function vestirDeitadaGeo(nome: string, geo: THREE.BufferGeometry): void {
    const copa = lerNomeDaCopaCaida(nome).copa;
    const desejada = copa ? copaDesejada(copa) : null;
    if (desejada === undefined) return;
    const alvo = desejada && deitadaDe(nome);
    if (!alvo) {
      if (geo.userData.copa !== null) esvaziar(geo);
    } else if (geo.getAttribute('position') !== alvo.position) {
      aplicarAtributos(geo, alvo);
      geo.boundingSphere = alvo.esfera.clone();
      geo.userData.copa = 't3';
      geo.userData.emPe = alvo.emPe;
    } else vestirMassa(geo, alvo);
  }
  function vestirDeitada(inst: THREE.InstancedMesh): void {
    const nome = inst.userData.malha as string;
    inst.material = geometrias.get(nome)?.userData.copa === 't3' ? copaDaCaida(materiais, nome) : materiais.semCopa;
  }
  const preDaCopa = (m: THREE.Material | THREE.Material[]): THREE.Material | undefined =>
    Array.isArray(m) ? undefined : materiais.t3.pre.get(m);
  /**
   * A copa T3 de `nome`. `undefined`: ainda carregando (fica a que está na
   * geometria); `null`: falhou ou não há essa copa — a geometria fica vazia,
   * sem reserva.
   */
  function copaDesejada(nome: string): AtributosMalha | null | undefined {
    if (folhagemT3Quebrada) return null;
    return malhasT3 ? t3De(nome) : undefined;
  }
  function esvaziar(geo: THREE.BufferGeometry): void {
    for (const a of ['position', 'color', 'normal'] as const) geo.setAttribute(a, new THREE.BufferAttribute(new Float32Array(0), 3));
    for (const a of ['aPendulo', 'aUvT3', 'aT3', 'aMassaT3', 'aSolto'] as const) geo.deleteAttribute(a);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
    geo.userData.copa = null;
  }
  function vestirCopaGeo(nome: string, geo: THREE.BufferGeometry): void {
    const alvo = copaDesejada(nome);
    if (alvo === undefined) return;
    if (!alvo) {
      if (geo.userData.copa !== null) esvaziar(geo);
    } else if (geo.getAttribute('position') !== alvo.position) {
      aplicarAtributos(geo, alvo);
      geo.boundingSphere = alvo.esfera.clone();
      geo.userData.copa = 't3';
    } else vestirMassa(geo, alvo);
    for (const e of envoltas.get(nome) ?? []) vestirEnvolta(geo, e);
  }
  function vestirCopa(inst: THREE.InstancedMesh): void {
    const nome = inst.userData.malha as string;
    const t3 = geometrias.get(nome)?.userData.copa === 't3';
    inst.material = t3 ? copaDaMalha(materiais, nome).t3 : materiais.semCopa;
    // B9: a sombra some com a copa que cai.
    inst.customDepthMaterial = copaDaMalha(materiais, nome).sombraT3;
  }
  function aplicarCopas(): void {
    if (!folhagemT3Quebrada && !malhasT3) {
      void carregarFloraT3().then((copa) => {
        if (!copa) {
          marcarFolhagemT3Quebrada('flora_t3.bin não carregou');
          return;
        }
        if (malhasT3) return;
        malhasT3 = copa.flora;
        materiais.t3.u.uAtlasT3.value = copa.atlas;
        aplicarCopas();
      });
    }
    vestirMateriaisDaMassa();
    for (const [nome, geo] of geometrias) if (nome.startsWith('Folhas_')) vestirCopaGeo(nome, geo);
    // A esfera da geometria muda quando a copa chega: a da instância acompanha
    // (na montagem do chunk, quem a calcula é o `montarTipada`, com as matrizes prontas).
    for (const inst of copasVivas) {
      vestirCopa(inst);
      inst.computeBoundingSphere();
    }
    // B49b: a copa deitada segue a copa em pé.
    for (const [nome, geo] of geometrias) if (lerNomeDaCopaCaida(nome).copa) vestirDeitadaGeo(nome, geo);
    for (const inst of deitadasVivas) {
      vestirDeitada(inst);
      inst.computeBoundingSphere();
    }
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
      ...(geo.getAttribute('aFolha') ? { folha: geo.getAttribute('aFolha') } : {}),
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
      if (temFolhaRecortada(nome)) geo.setAttribute('aFolha', folhaDaMalha(malha));
      feito = atributosDe(compactarGeometria(geo));
    }
    novos.set(nome, feito);
    return feito;
  }
  /** Samambaia, rocha e tronco caído: a malha do estilo (E4) sobre a do \`flora.json\`. */
  function vestir(nome: string, geo: THREE.BufferGeometry): void {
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
  function vestirMassa(geo: THREE.BufferGeometry, alvo: AtributosMalha): void {
    const tinha = geo.hasAttribute('aMassaT3');
    if (copaEmMassa && alvo.bT3) geo.setAttribute('aMassaT3', (alvo.massa ??= compactarSolto('aMassaT3', massaDaCopa(alvo.position))));
    else geo.deleteAttribute('aMassaT3');
    if (geo.hasAttribute('aMassaT3') !== tinha) soltarGemeas(geo, true);
  }
  /** O programa segue o modo: o `define` na cor, na deitada e no pré-passe (a sombra é a mesma nos dois). */
  function vestirMateriaisDaMassa(): void {
    for (const c of materiais.copas) for (const m of [c.t3, c.deitadaT3, materiais.t3.pre.get(c.t3)!]) {
      const defines = (m.defines ??= {}) as Record<string, string>;
      if ((DEFINE_MASSA in defines) === copaEmMassa) continue;
      if (copaEmMassa) defines[DEFINE_MASSA] = '';
      else delete defines[DEFINE_MASSA];
      m.needsUpdate = true;
    }
  }
  function aplicarAtributos(geo: THREE.BufferGeometry, alvo: AtributosMalha): void {
    if (alvo.uvT3 && alvo.bT3) {
      geo.setAttribute('aUvT3', alvo.uvT3);
      geo.setAttribute('aT3', alvo.bT3);
    } else {
      geo.deleteAttribute('aUvT3');
      geo.deleteAttribute('aT3');
    }
    vestirMassa(geo, alvo);
    geo.boundingBox = null;
    geo.setAttribute('position', alvo.position);
    geo.setAttribute('color', alvo.color);
    geo.setAttribute('normal', alvo.normal);
    if (alvo.pendulo) geo.setAttribute('aPendulo', alvo.pendulo);
    else geo.deleteAttribute('aPendulo');
    if (alvo.solto) geo.setAttribute('aSolto', alvo.solto);
    if (alvo.fronde) geo.setAttribute('aFronde', alvo.fronde);
    if (alvo.folha) geo.setAttribute('aFolha', alvo.folha);
  }

  /**
   * L5: o tronco e a copa de um chunk usam uma geometria PRÓPRIA que divide
   * os atributos da compartilhada e soma o `aCurva` por instância (atributo
   * de instância mora na geometria, e a geometria é de todos os chunks). Sem
   * buffer novo de vértice: só o vec4 por árvore.
   */
  const envoltas = new Map<string, Set<THREE.BufferGeometry>>();
  const ATRIBUTOS_ENVOLTA = ['position', 'color', 'normal', 'aPendulo', 'aUvT3', 'aT3', 'aMassaT3'] as const;
  function vestirEnvolta(geo: THREE.BufferGeometry, e: THREE.BufferGeometry): void {
    e.boundingBox = null;
    if (e.hasAttribute('aMassaT3') !== geo.hasAttribute('aMassaT3')) soltarGemeas(e);
    for (const nome of ATRIBUTOS_ENVOLTA) {
      const a = geo.getAttribute(nome);
      if (a) e.setAttribute(nome, a);
      else e.deleteAttribute(nome);
    }
    const reta = geo.boundingSphere!.clone(), esfera = reta.clone();
    // A árvore curvada sai da esfera da reta; os cortes por instância usam a de cada uma (`esfera_curvada`).
    if (e.userData.curvada) esfera.radius *= FOLGA_ESFERA_CURVADA;
    registrarEsferaReta(esfera, reta);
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
  aplicarCopas();

  /**
   * O plano já em buffers (do Worker, ou do `floraTipada` aqui) vira um
   * `InstancedMesh` por malha e sombra, na ordem alfabética (determinístico e fácil de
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
      else if (g.sombra && g.tipo === 'arbusto') inst.customDepthMaterial = materiais.sombraArbusto;
      else if (g.sombra && (g.tipo === 'sub_bosque' || g.tipo === 'samambaia')) inst.customDepthMaterial = materiais.sombraFolha;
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
        // VF1e: a copa cortada guarda as folhas todas, e a sombra que tinha de pé.
        if (g.sombra) inst.customDepthMaterial = copaDaMalha(materiais, lerNomeDaCopaCaida(g.malha).copa!).sombraT3;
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
    // PT1b: as pedras da água, uma malha só e já no lugar: uma instância, com a matriz identidade, para o programa e a sombra serem os das outras rochas.
    if (dados.pedras) {
      const geo = new THREE.BufferGeometry(), p = dados.pedras;
      geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
      geo.setAttribute('position', new THREE.BufferAttribute(p.posicoes, 3));
      for (const [nome, a] of [['normal', p.normais], ['color', p.cores]] as const) geo.setAttribute(nome, new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true));
      geo.setAttribute('aTinta', new THREE.BufferAttribute(p.tintas, 2));
      const [ex, ey, ez, raio] = p.esfera;
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(ex, ey, ez), raio);
      const inst = new THREE.InstancedMesh(geo, materiais.rochaMontanha, 1);
      inst.name = 'flora:Pedras_da_agua';
      inst.userData = { malha: 'Pedras_da_agua', tipo: 'rocha', quantidade: 1, fl1: 0, pedras: p.quantas, inicios: p.inicios, lugares: p.lugares };
      inst.setMatrixAt(0, new THREE.Matrix4());
      // Manda o shader ler `aTinta` (`rocha_montanha_view`).
      inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([1, 0, TINTA_NO_VERTICE]), 3);
      inst.castShadow = inst.receiveShadow = true;
      inst.computeBoundingSphere();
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
        else if (inst.userData.pedras) inst.geometry.dispose();
      });
      grupo.clear();
    };

    const ms = performance.now() - inicio;
    grupo.userData.ms = Number(ms.toFixed(1));
    return { grupo, plano, triangulos: dados.triangulos, drawCalls: desenhos, ms, descartar };
  };

  // Planeja aqui e passa pela mesma montagem dos buffers.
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

  const prepararMalha = (dados: FloraTipada): boolean => {
    for (const { malha } of dados.grupos) {
      if (geometrias.has(malha) || semMalha.has(malha)) continue;
      const tronco = troncoDaRecente(malha) ? null : troncoDaCaida(malha);
      const emPe = tronco ? asset.meshes[tronco] : undefined;
      if (emPe && !troncoLido(emPe)) lerTronco(emPe);
      else if (!geometria(malha)) semMalha.add(malha);
      return true;
    }
    return false;
  };

  const montarAquecimento = (): CenaFlora => {
    const nomes = Object.keys(asset.meshes).sort();
    const folhas = nomes.filter((n) => n.startsWith('Folhas_'));
    // A copa deitada (B49b) só existe com o nome composto (forma@copa da espécie).
    const deitadas = folhas.map((f) => nomeDaCopaCaida(FORMAS_COPA_CAIDA[0], f));
    // R37, VF1e: e a caída inteira, com a casca dos galhos no vento, e a bétula cortada, de casca própria.
    const inteiras = folhas.flatMap((f) => [nomeDaRecenteInteira(f), ...(f.startsWith('Folhas_Betula_') ? [nomeDoToco(f.replace('Folhas_', 'Troncos_'))] : [])]);
    const sombraDe = (tipo: TipoFlora): string =>
      tipo === 'tronco' || tipo === 'copa' ? 'arvore' : tipo === 'arbusto' || tipo === 'sub_bosque' || tipo === 'samambaia' ? 'arbusto' : 'padrao';
    const vistos = new Set<string>();
    const grupos: FloraTipada['grupos'] = [];
    for (const tipo of TIPOS_FLORA) {
      for (const malha of tipo === 'copa_caida' ? deitadas : tipo === 'tronco_caido' ? [...nomes, ...inteiras] : nomes) {
        // A copa (em pé) veste a geometria pelo nome: só as `Folhas_*`.
        if ((tipo === 'copa') !== malha.startsWith('Folhas_')) continue;
        const deitada = tipo === 'copa_caida' ? lerNomeDaCopaCaida(malha).copa : null;
        const chave = deitada
          ? `deitada|${folhagemDaMalha(deitada).indice}`
          : tipo === 'copa'
            ? `copa|${materialDoTipo(tipo, materiais, malha).uuid}`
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
    for (const mat of [...materiaisDe(materiais), materialFruto, materialCogumelo]) mat.dispose();
  };

  return { materiais, montar, montarPreparada, prepararMalha, montarAquecimento, descartarCena, descartar };
}
