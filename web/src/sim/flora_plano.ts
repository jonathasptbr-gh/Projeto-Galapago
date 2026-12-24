/**
 * PLANO DA FLORA (puro) — onde cada tronco, copa e planta do sub-bosque fica.
 *
 * Saiu de `flora_detalhada.ts` (2026-12-12) para rodar também no Worker da
 * pré-construção: aqui não entra `three`, DOM nem `Math.random`. O plano só
 * precisa saber QUAIS malhas o asset tem e quantos triângulos cada uma soma
 * (`ResumoFlora`): o Worker recebe esse resumo uma vez, não o asset de ~2 MB.
 * O `flora_detalhada.ts` reexporta tudo e cria os `InstancedMesh`.
 *
 * `floraTipada` devolve o plano em arrays tipados agrupados por malha (matrizes
 * compostas com a MESMA aritmética de `Matrix4.compose`, cor RGB por
 * instância), para atravessar o Worker por transferência e a thread principal
 * só copiar os buffers.
 */

import {
  crateras,
  escombrosDasCrateras,
  deltaEm,
  fundoDeCratera,
  seloTocaArea,
  type EdicaoRelevo,
} from './mapa/edicao_relevo';
import { clamp01, hash2, ruidoValor, smoothstep } from './mapa/ruido';
import { distAoSegmento } from './rng';
import { plantasDaBeiraDoRelevo } from './mapa/plantas_beira';
import { aguaComBordaEm, decorDaMargemDoRelevo, granitoDoRelevo, margemVivaDoRelevo } from './mapa/relevo';
import { aguaDaPedra, desenhoNaDisputa, grupoDePedras, pisoDaMiuda, type Disputa } from './mapa/grupo_pedras';
import { inclinacaoDaArvore, troncosNaCurva, type BordaEm, type Inclinacao } from './mapa/beira_mata';
import { MONTANHA, encostaSemPlanta, pesoDaMontanha } from './mapa/montanha';
import { raizesDosBarrancos } from './mapa/raizes_barranco';
import { RELEVO_NOVO } from './mapa/relevo_opcao';
import { coberturaDaMontanha, tomDoAlto } from './mapa/cobertura_montanha';
import { lugarEm, trocaDoLugar } from './mapa/lugar_planta';
import { biomaDaMoita, folhaLargaNoAlto, moitaNoAlto, tortaPeloVento } from './mapa/flora_montanha';
import { MALHA_GIESTA, PREFIXO_URZE, urzeDaCelula } from './urze';
import { pedrasDaMontanha } from './mapa/pedras_montanha';
import { pedrasDaSerra, peTirado, sobPedra } from './mapa/pedras_serra';
import { TRONCO_DO_MARCO, chaoDaZona, marcosNaArea } from './mapa/mata_zonas';
import { SERRA_VIVA, serraPorCima } from './mapa/serra_viva';
import { moitaDoAbrigo } from './mapa/serra_nova';
import { ZIMBRO, zimbroDaCelula } from './zimbro';
import { noPeDaFormacao } from './mapa/formacoes_montanha';
import { naLajeDaMontanha } from './mapa/lajes_montanha';
import { ALTO_DO_DESENHO, POR_ROCHA, PREFIXO_PEDRA, tintaDaPedraDaAgua, type FormaPedra } from './pedra_malha';
import { fundirPedras, seFunde, type PedrasFundidas } from './pedras_fundidas';
import { PREFIXO_BEIRA } from './beira_malha';
import { PREFIXO_RAIZ, RAIZ_DESCE_POR_SAIR, RAIZ_ESTICA_MAX, RAIZ_PAREDE } from './raiz_malha';
import { ALTURA_NIVEL } from './natureza';
import { alturaChao, baseNaPegada } from './mapa/altura_jogo';
import type { MapaGerado } from './mapa/janela';
import type { ArvoreMapa, VegetacaoMapa } from './mapa/vegetacao';
import { ESPECIES_F1, type EspecieF1 } from './mapa/flora_f1';
import { CURVA_FATOR, curvarPonto, direcaoLocal } from './curva_arvore';
import { idadeDoBosque } from './mapa/porte';
import { COMPRIMENTO_CAIDO, PREFIXO_RECENTE, RECENTE, type FormaCopaCaida } from './caidos_malha';
import { lerNomeDaCopaCaida, nomeDaCopaCaida } from './copa_deitada';
import { ancoraNaAntiga, nomeDaAntigaInteira } from './arvore_antiga';
import { MALHA_COVA, assentar, copaNoChao, covaDaCaida, formaDaCaida, gramaDasRecentes, malhaDaCova, medirDeitada, nomeDaRecenteInteira, trisDaTouceira, troncoDaCaida, troncoDaRecente, vetorNoMundo, type CopaNoChao, type MedidaDeitada, type RecenteNoChao } from './arvore_deitada';
import { CAIDAS_DADOS, VAO_PONTE, caidaRecente, eixoDaCaida, ponteFica, type TipoCaida } from './caidas';
import { pontosDoCogumelo, pontosDoFruto } from './frutos';
import { arbustoMiudoDaCelula, BLOCO_F2, ESCALA_MIUDO, cogumelosDoCaido, ESPECIES_F2, especieF2DaCelula, especiesDoBloco, malhaDaEspecieF2, tufosDeCogumelo, type EspecieF2 } from './flora_f2';
import { varianteEm } from './folhas_especie';
import { mataEm } from './mapa/beira_plantas';
import {
  ALTURA_EXTRA, BIOMAS_MATA, CHANCE_EXTRA_CELULA, CHAO_MATA, ESCALA_EXTRA, ESCALA_EXTRA_F2, MATA_MINIMA, MISTURA_EXTRA, camadasExtras,
} from './chao_mata';
import { ENTERRA_PE, cascaDaMalha, encaixeDaMalha, peDaMalha, pontoDaCasca } from './tronco_grosso';

/**
 * O que o plano lê do asset: os nomes das malhas e os triângulos de cada uma
 * (`tri`, ou `c.length / 3` no asset inteiro). O `FloraAsset` cabe aqui.
 */
export interface AssetPlanoFlora {
  meshes: Readonly<Record<string, MalhaPlano>>;
  /** Item 2: âncoras de fruto por malha (`Macieira_0` → pontos no espaço da malha). */
  ancoras?: Readonly<Record<string, readonly (readonly number[])[]>>;
}

/**
 * Uma malha como o plano a lê: triângulos e, para a curva da árvore da beira
 * (L5), a faixa de altura `y0..y1` (do resumo, ou medida nos vértices `v`).
 */
export interface MalhaPlano {
  tri?: number;
  c?: { length: number };
  v?: ArrayLike<number>;
  y0?: number;
  y1?: number;
  /** B20: altura do pé e raio da raiz no chão (`sim/tronco_grosso.peDaMalha`), nos troncos. */
  peY?: number;
  peR?: number;
  /** T2b: altura do encaixe da copa (`sim/tronco_grosso.encaixeDaMalha`), nos troncos. */
  encY?: number;
  /** RT5b: a copa da árvore deitada vista de cima (`sim/arvore_deitada.copaNoChao`), nos troncos. */
  caida?: CopaNoChao;
}

/** Resumo do asset para o Worker: nome → triângulos, faixa de altura e pé do tronco. */
export interface ResumoFlora {
  meshes: Record<string, { tri: number; y0?: number; y1?: number; peY?: number; peR?: number; encY?: number; caida?: CopaNoChao }>;
  ancoras?: Record<string, readonly (readonly number[])[]>;
}

export function resumoDaFlora(asset: AssetPlanoFlora): ResumoFlora {
  const meshes: ResumoFlora['meshes'] = {};
  for (const nome of Object.keys(asset.meshes)) {
    const m = asset.meshes[nome];
    const faixa = faixaYDaMalha(m);
    const caida = copaCaidaDoTronco(asset, nome);
    const pe = /^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(nome) ? peDoTronco(m) : null;
    meshes[nome] = {
      tri: m.tri ?? (m.c ? m.c.length / 3 : 0),
      ...(faixa ? { y0: faixa[0], y1: faixa[1] } : {}),
      ...(pe ? { peY: pe.altura, peR: pe.raio } : {}),
      ...(pe && encaixeDoTronco(m) !== null ? { encY: encaixeDoTronco(m)! } : {}),
      ...(caida ? { caida } : {}),
    };
  }
  return { meshes, ...(asset.ancoras ? { ancoras: { ...asset.ancoras } } : {}) };
}

/** R37: a medida da árvore deitada, pelo tronco e pela copa da espécie; `null` sem os vértices (o Worker só tem o resumo). */
export function medidaDaCaida(asset: AssetPlanoFlora, tronco: string): MedidaDeitada | null {
  const v = asset.meshes[tronco]?.v, faixa = faixaYDaMalha(asset.meshes[tronco.replace('Troncos_', 'Folhas_')]);
  return v && v.length >= 9 && faixa ? medirDeitada({ v }, { y0: faixa[0], y1: faixa[1] }) : null;
}

const copasMedidas = new WeakMap<object, CopaNoChao | null>();
/** RT5b: a copa deitada da espécie vista de cima (do resumo, ou medida no tronco uma vez). */
export function copaCaidaDoTronco(asset: AssetPlanoFlora, tronco: string): CopaNoChao | null {
  const m = asset.meshes[tronco] as MalhaPlano | undefined;
  if (!m || !/^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(tronco)) return null;
  if (m.caida) return m.caida;
  const memo = copasMedidas.get(m);
  if (memo !== undefined) return memo;
  const medida = medidaDaCaida(asset, tronco), c = medida && copaNoChao(medida);
  copasMedidas.set(m, c);
  return c;
}

const pesMedidos = new WeakMap<object, { altura: number; raio: number } | null>();
/** B20: o pé do tronco (do resumo, ou medido nos vértices uma vez). */
export function peDoTronco(m: MalhaPlano | undefined): { altura: number; raio: number } | null {
  if (!m) return null;
  if (m.peY !== undefined && m.peR !== undefined) return { altura: m.peY, raio: m.peR };
  const v = m.v;
  if (!v || v.length < 9) return null;
  const memo = pesMedidos.get(m);
  if (memo !== undefined) return memo;
  const pe = peDaMalha(v);
  pesMedidos.set(m, pe);
  return pe;
}

const encaixesMedidos = new WeakMap<object, number>();
/** T2b: o encaixe da copa no tronco (do resumo, ou medido nos vértices uma vez). */
export function encaixeDoTronco(m: MalhaPlano | undefined): number | null {
  if (!m) return null;
  if (m.encY !== undefined) return m.encY;
  const v = m.v;
  if (!v || v.length < 9) return null;
  const memo = encaixesMedidos.get(m);
  if (memo !== undefined) return memo;
  const e = encaixeDaMalha(v, pesMedidos.get(m)?.altura);
  encaixesMedidos.set(m, e);
  return e;
}

const faixasMedidas = new WeakMap<object, [number, number] | null>();
/** Menor e maior Y da malha (do resumo, ou dos vértices, medido uma vez). */
export function faixaYDaMalha(m: MalhaPlano | undefined): [number, number] | null {
  if (!m) return null;
  if (m.y0 !== undefined && m.y1 !== undefined) return [m.y0, m.y1];
  const v = m.v;
  if (!v || v.length < 3) return null;
  const memo = faixasMedidas.get(m);
  if (memo !== undefined) return memo;
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 1; i < v.length; i += 3) {
    if (v[i] < y0) y0 = v[i];
    if (v[i] > y1) y1 = v[i];
  }
  const faixa: [number, number] | null = Number.isFinite(y0) ? [y0, y1] : null;
  faixasMedidas.set(m, faixa);
  return faixa;
}


export type EspecieFlora = 'mata' | 'tilia' | 'betula' | 'arvoreta' | 'salgueiro' | EspecieF1;

/** `arbusto`: as moitas e plantas de chão da F2 (item 3, `sim/flora_f2`). */
export type TipoFlora = 'tronco' | 'copa' | 'samambaia' | 'sub_bosque' | 'rocha' | 'tronco_caido' | 'galho' | 'raiz' | 'beira' | 'arbusto' | 'copa_caida' | 'cova' | 'urze';

/**
 * AC18: todos os tipos, em tempo de execução. O aquecimento dos programas da
 * flora (`SistemaFlora.montarAquecimento`) monta um de cada material que eles
 * pedem. Tipo novo no `TipoFlora` sem entrar aqui não compila (abaixo).
 */
export const TIPOS_FLORA = [
  'tronco', 'copa', 'samambaia', 'sub_bosque', 'rocha', 'tronco_caido', 'galho', 'raiz', 'beira', 'arbusto', 'copa_caida', 'cova', 'urze',
] as const satisfies readonly TipoFlora[];
const TIPOS_FLORA_COMPLETO: [Exclude<TipoFlora, (typeof TIPOS_FLORA)[number]>] extends [never] ? true : never = true;
void TIPOS_FLORA_COMPLETO;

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
  /** A7b: pedra de escombro no fundo de uma cratera (fica sob a água que a enche). */
  escombro?: boolean;
  /** MA1: pedra que não barra a criatura (cascalho, pedra encravada na parede). */
  solta?: boolean;
  /** MA4: multiplicador de cor por canal, sobre `cor`: a rocha de que a pedra da montanha é feita. */
  tinta?: readonly [number, number, number];
  /** MA4: os círculos que barram, quando não são o da própria pedra (os pés do arco). */
  pes?: ReadonlyArray<{ x: number; z: number; raio: number; altura?: number }>;
  /** LC2: o raio (u) do vão que abriga, na laje do meio do castelo de pedra. */
  abrigo?: number;
  /** A8b: peça da margem viva (pedra da beira, olho d'água): nasce pela linha do rio, não pela célula. */
  margem?: boolean;
  /**
   * R6: inclinação depois do giro — `[ângulo, dx, dz]`: o +Y local pende
   * `ângulo` rad para a direção (dx, dz) do mundo (a árvore sobre a água; o
   * tronco caído, cujo +X aponta para (dx, dz), desce a ponta). Ausente =
   * de pé (a matriz sai igual à de antes, bit a bit).
   */
  inclina?: [number, number, number];
  /**
   * R37: o mesmo que `inclina`, só no desenho (`sim/arvore_deitada.assentar`):
   * o contato, a ponte e a água seguem lendo a caída deitada no plano.
   */
  assenta?: [number, number, number];
  /**
   * L5 (B10): a árvore da beira não tomba rígida, se CURVA para a água —
   * `[dx, dz, ângulo, encaixe]` no espaço da malha (`sim/curva_arvore`),
   * aplicado no shader. T2b: na copa o encaixe vem negativo (ela só
   * translada, de pé). Ausente = reta.
   */
  curva?: [number, number, number, number];
  /** R6: o tronco caído é recente (com o torrão e a copa deitada, item `copa_caida` à parte) ou antigo. */
  caida?: TipoCaida;
  /** RT5b: a copa deitada da espécie vista de cima, para o abrigo (`sim/caidas`). */
  copaVista?: CopaNoChao;
  /** FL1: planta da camada a mais do chão da mata (`sim/chao_mata`); fica no fim do grupo da malha. */
  fl1?: boolean;
  /** R27: a moita pequena e solta (`flora_f2.arbustoMiudoDaCelula`), fora da colônia. */
  miudo?: boolean;
  /** LC8: a moita que tomou o lugar de outra planta do sub-bosque ou da F2, que não servia ali. */
  trocada?: boolean;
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
  /** Item 2: os frutos das árvores do plano (`sim/frutos`, PASSO_FRUTO floats cada). */
  frutos: number[];
}

/**
 * Escala por espécie. Derivada da altura total da árvore simples que a F6
 * desenha (`world_gen.construirMata`, fator 1): mata 5,58 · figueira 4,95 ·
 * emergente 8,31 · arvoreta 2,99 unidades. Dividida pela altura
 * da malha antiga (11,77 · 8,51 · 13,75 · 5,43) dá 0,474 · 0,582 ·
 * 0,604 · 0,551. O salgueiro (T2, no lugar da palmeira de 4,73 u) fica
 * com ~5 u (malha de ~8,4). Ou seja: a troca de malha não muda a silhueta que o
 * jogador já vê; só devolve o detalhe. O `ESCALA_FLORA` abaixo é o botão único
 * de ajuste fino (1 = casar com a mata simples atual; 0,12 deixaria a árvore
 * com a altura do lobo e a samambaia com 8 cm).
 */
export const ESCALA_ARVORE: Readonly<Record<EspecieFlora, number>> = {
  mata: 0.474,
  // T2b: a tília (malha de ~9,8 u) fica com ~4,8 u, a altura da figueira que ela
  // substitui; a bétula (~14,6 u, como a emergente) segue com ~8,8 u.
  tilia: 0.49,
  betula: 0.604,
  arvoreta: 0.551,
  salgueiro: 0.6,
  carvalho: 0.55,
  macieira: 0.55,
  cerejeira: 0.47,
  castanheiro: 0.55,
  // T2: a pereira (malha de ~7 u) fica com ~4,9 u, a altura do butiá que ela substitui.
  pereira: 0.7,
  conifera: 0.85,
};

/** Fator global de ajuste da árvore detalhada (1 = silhueta da mata atual). */
export const ESCALA_FLORA = 1;

/** Quantas variantes `_0/_1/...` a vegetação usa por espécie. */
const ESPECIES: readonly EspecieFlora[] = ['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro', ...ESPECIES_F1];

// Sais fixos do planejamento (mesma ideia dos sais de `sim/mapa/vegetacao`).
const SAL_COR = 32003;
const SAL_SUB_VARIANTE = 34019;
const SAL_SUB_X = 35023;
/** MA4: folga (u) do pé de uma formação em que não nasce sub-bosque. */
const FOLGA_NO_PE = 0.5;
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

/** FL1: sal da camada a mais do chão da mata. */
const SAL_FL1 = 47093;
/** O sal do sorteio da caída do chão da mata (o mesmo em `caidaProvavel`). */
const SAL_CAIDA_CHAO = 44017;
/**
 * Sub-bosque: probabilidades por célula (janela de 80×80 ≈ 3–6 mil células de
 * terra).
 */
const SUB_BOSQUE: readonly SpecSubBosque[] = [
  // R27 e B87: a samambaia e a folha larga cederam lugar à moita de esconder (`chao_mata.MOITA_MATA`), à moita pequena (`arbustoMiudoDaCelula`) e à grama alta (`mapa/grama_alta`).
  { tipo: 'samambaia', prefixo: 'Samambaias', sal: 41003, prob: 0.014, escalaMin: 0.55, escalaMax: 1.13, sombra: true },
  { tipo: 'sub_bosque', prefixo: 'Sub_bosque', sal: 42013, prob: 0.021, escalaMin: 0.55, escalaMax: 1.3, sombra: true },
  { tipo: 'rocha', prefixo: 'Rochas', sal: 43003, prob: 0.015, escalaMin: 0.2, escalaMax: 0.69, sombra: true },
  // T1: a escala do caído é `ESCALA_CAIDO` da malha × 0,65–1,15 (a idade do
  // bosque puxa para cima); os galhos só no chão da mata.
  // B49: a chance vem de `dados/caidas.json` (era 0,006: caídas em excesso).
  { tipo: 'tronco_caido', prefixo: 'Troncos_caidos', sal: SAL_CAIDA_CHAO, prob: CAIDAS_DADOS.probChao, escalaMin: 0.65, escalaMax: 1.15, sombra: true },
  { tipo: 'galho', prefixo: 'Galhos_caidos', sal: 45007, prob: 0.04, escalaMin: 0.75, escalaMax: 1.3, sombra: false },
];

/**
 * T1: escala-base de cada malha de tronco caído (as outras, 1). A malha
 * congelada `Troncos_caidos` tem 0,54 u de diâmetro e 3,7 de comprimento —
 * mais grossa que o tronco de qualquer árvore de porte médio; a 0,62 ela fica
 * com 0,22–0,39 u, do tronco de uma árvore grande ou anciã. As versões novas
 * (`sim/caidos_malha`) já nascem na medida.
 */
export const ESCALA_CAIDO: Readonly<Record<string, number>> = { Troncos_caidos: 0.62 };

/**
 * T1, custo: cada versão de malha num chunk é um `InstancedMesh` (draw call,
 * e outro na sombra). O bloco de `BLOCO_VARIANTE` u — o chunk — sorteia
 * quantas versões de tronco caído e de galho ele usa (seguidas, a partir de
 * uma sorteada): o chunk tem no máximo 2 grupos de caído e 1 de galho, e o
 * mundo, todas as versões.
 */
export const BLOCO_VARIANTE = 16;
export const VARIANTES_POR_BLOCO: Readonly<Partial<Record<TipoFlora, number>>> = { tronco_caido: 2, galho: 1 };
const SAL_BLOCO = 46021;
/** MA4: a pedra solta sobre o granito é mais clara e fria; sobre a rocha em camadas, mais quente. */
const TINTA_DA_ROCHA: Readonly<Record<0 | 1, readonly [number, number, number]>> = { 0: [1.04, 1.02, 1.02], 1: [1, 0.93, 0.83] };
/** O tom da altitude na pedra (1: o alto): mais clara e fria, como o chão (`terreno_relevo_view`). */
const TINTA_DO_ALTO = [1.06, 1.12, 1.2] as const;
/** PT1b: o declive da água em que a corrente come a quina da pedra, a escala da pedra da beira que já é média, a que já é grande, e a célula (u) que troca o desenho. */
const CORRENTE_FORTE = 0.05;
const PEDRA_MEDIA = 0.17;
const PEDRA_GRANDE = 0.34;
/** Distância (u) em que duas grandes da beira não têm o mesmo desenho, e até onde a sozinha não tem outra. */
const PERTO_NA_BEIRA = 3;
const SAL_LIMO = 58417;
/** A tinta da pedra pequena da montanha. */
function tintaDaPedra(rocha: 0 | 1, alto: number): [number, number, number] {
  return [0, 1, 2].map((q) => TINTA_DA_ROCHA[rocha][q] * (1 + (TINTA_DO_ALTO[q] - 1) * alto)) as [number, number, number];
}
/** PT1b: a tinta da pedra da água: a rocha da malha, o nível e o limo, menos na corrente forte. */
function tintaNaAgua(x: number, z: number, escala: number, semente: number, rocha?: 0 | 1): [number, number, number] {
  const agua = aguaDaPedra(x, z, 0.9 * escala + 0.15, semente);
  if (!agua) return tintaDaPedraDaAgua(rocha);
  return tintaDaPedraDaAgua(rocha, { nivel: agua.nivel, limo: (0.45 + 0.55 * hash2(Math.floor(x * 8), Math.floor(z * 8), SAL_LIMO)) * (1 - 0.6 * clamp01(agua.declive / CORRENTE_FORTE)) });
}
/** A rocha da pedra da beira: na montanha, a de lá; fora, em manchas, sem pedir o plano da montanha, que custa segundos. */
const rochaDaBeira = (x: number, z: number, semente: number): 0 | 1 =>
  (pesoDaMontanha(x, z, semente) > 0 ? granitoDoRelevo(x, z, semente) : ruidoValor(x / 45, z / 45, SAL_LIMO + semente)) > 0.5 ? 0 : 1;
function varianteNoBloco(lista: readonly string[], wx: number, wz: number, porBloco?: number): string {
  const sorte = hash2(wx, wz, SAL_SUB_VARIANTE);
  if (!porBloco || porBloco >= lista.length) return lista[Math.floor(sorte * lista.length) % lista.length];
  const bx = Math.floor(wx / BLOCO_VARIANTE), bz = Math.floor(wz / BLOCO_VARIANTE);
  const inicio = Math.floor(hash2(bx, bz, SAL_BLOCO) * lista.length);
  return lista[(inicio + (Math.floor(sorte * porBloco) % porBloco)) % lista.length];
}

/** R6: a malha do tronco recente (uma versão; a copa deitada muda com a árvore). */
const MALHA_RECENTE = `${PREFIXO_RECENTE}_0`;

/** R6: a árvore mais perto da caída (até 8 u), a que caiu. */
function arvoreDaCaida(x: number, z: number, arvores: readonly ArvoreMapa[]): ArvoreMapa | null {
  let melhor: ArvoreMapa | null = null;
  let dm = 64;
  for (const a of arvores) {
    const d = (a.x - x) ** 2 + (a.z - z) ** 2;
    if (d < dm) { dm = d; melhor = a; }
  }
  return melhor;
}

/**
 * R6: a forma da copa deitada é a da árvore que caiu: o salgueiro e a conífera
 * têm a sua, o resto é folhosa; sem árvore perto, a beira e o pântano dão salgueiro.
 */
function formaDaArvore(melhor: ArvoreMapa | null, bioma: string): FormaCopaCaida {
  const esp: string | null = melhor ? (melhor.especieF1 ?? melhor.especie) : null;
  if (esp === 'salgueiro' || esp === 'conifera') return esp;
  if (!esp && (bioma === 'margem' || bioma === 'pantano')) return 'salgueiro';
  return 'folhosa';
}

/** B49b: a espécie da copa deitada quando não há árvore perto, pela forma. */
const ESPECIE_DA_FORMA: Record<FormaCopaCaida, EspecieFlora> = { folhosa: 'mata', salgueiro: 'salgueiro', conifera: 'conifera' };

/**
 * B49b: a malha da copa deitada — a forma (R6) e a copa em pé da árvore que
 * caiu (`Folhas_<Espécie>_<n>`, a mesma variante que a árvore usaria naquela
 * célula), para o jogo desenhar a folhagem da mata (`sim/copa_deitada`). Sem
 * a copa no asset, só a forma, e a caída fica antiga.
 */
export function malhaDaCopaCaida(
  x: number, z: number, arvores: readonly ArvoreMapa[], bioma: string, asset: AssetPlanoFlora,
): string {
  const a = arvoreDaCaida(x, z, arvores);
  const forma = formaDaArvore(a, bioma);
  let copa: string | null = null;
  const tentar = (especie: EspecieFlora, cx: number, cz: number): void => {
    const variantes = variantesDaEspecie(asset, especie);
    if (!variantes.length) return;
    const variante = variantes[varianteEm(cx, cz, variantes.length)];
    copa = parDaEspecie(asset, especie, variante)?.copa ?? null;
  };
  if (a) {
    const f1 = a.especieF1 as EspecieFlora | undefined;
    tentar(f1 && variantesDaEspecie(asset, f1).length ? f1 : (a.especie as EspecieFlora), Math.floor(a.x), Math.floor(a.z));
  }
  if (!copa) tentar(ESPECIE_DA_FORMA[forma], Math.floor(x), Math.floor(z));
  return nomeDaCopaCaida(forma, copa);
}

/** RT5b: a caída antiga com o tronco da árvore mais perto; a de desenho próprio, ou sem espécie no asset, fica como é. */
function antigaDaEspecie(malha: string, x: number, z: number, arvores: readonly ArvoreMapa[], bioma: string, asset: AssetPlanoFlora): string {
  const { copa } = lerNomeDaCopaCaida(malhaDaCopaCaida(x, z, arvores, bioma, asset));
  const nome = copa ? nomeDaAntigaInteira(malha, copa) : malha, tronco = troncoDaCaida(nome);
  return tronco && asset.meshes[tronco] ? nome : malha;
}

/** LC5: o marco da clareira da mata pega neste ponto: fora de POI, da beira da água e da encosta íngreme? */
export const marcoPega = (x: number, z: number, semente: number, pois: VegetacaoMapa['pois'], chao: (x: number, z: number) => number): boolean =>
  !dentroDePoi(pois, x, z) && aguaComBordaEm(x, z, semente).borda <= -1.6 && !paredaoEm(x, z, semente, chao);

/**
 * B49: a caída do chão com a malha, a posição, o giro e a escala dados
 * deitaria sobre água ou vala (a mesma regra de `ponteDeCaidas`, nos pontos
 * 0,3 / 0,5 / 0,7 do eixo que `marcarPontes` lê)?
 */
export function caidaSeriaPonte(
  malha: string, x: number, z: number, giro: number, escala: number, semente: number,
  alturaChao?: (x: number, z: number) => number,
): boolean {
  const { raio, x1, z1 } = eixoDaCaida({ malha, x, z, giro, escala: [escala] });
  const topo = alturaChao ? alturaChao(x, z) - 0.02 + raio * 0.92 + raio : 0;
  for (const t of [0.3, 0.5, 0.7]) {
    const px = x + (x1 - x) * t, pz = z + (z1 - z) * t;
    if (aguaComBordaEm(px, pz, semente).borda > 0) return true;
    if (alturaChao && topo - alturaChao(px, pz) > 2 * raio + VAO_PONTE) return true;
  }
  return false;
}

/**
 * B49: onde deve haver uma caída do tipo pedido perto de (x, z), além da
 * janela (os botões LEVAR À CAÍDA RECENTE / ANTIGA / À PONTE, quando a janela
 * não tem nenhuma): a mesma regra do mapa sem a flora — a célula sorteada para
 * caída (`CAIDAS_DADOS.probChao` × a densidade do sub-bosque), do tipo, no
 * seco; a ponte, o tronco do rio (`troncosNaCurva`). É candidato: o bioma, a
 * árvore na célula ou a clareira podem tirá-lo, e a busca do TELEPORTE, com a
 * janela já lá, acha a caída de fato ou segue. Até `raio` u; `null` sem nenhum.
 */
export function caidaProvavel(
  x: number, z: number, semente: number, tipo: TipoCaida | 'ponte', densidadeSub: number, raio = 400,
): { x: number; z: number } | null {
  if (tipo === 'ponte') {
    const bordaEm: BordaEm = (px, pz) => aguaComBordaEm(px, pz, semente);
    const chao = (px: number, pz: number): number => alturaChao(null, px, pz, semente);
    // Em anéis de blocos de 64 u, do mais perto para fora.
    for (let anel = 0; anel * 64 <= raio; anel++) {
      let melhor: { x: number; z: number } | null = null, dm = Infinity;
      for (let i = -anel; i <= anel; i++) for (let k = -anel; k <= anel; k++) {
        if (Math.max(Math.abs(i), Math.abs(k)) !== anel) continue;
        const bx = Math.floor(x / 64) * 64 + i * 64, bz = Math.floor(z / 64) * 64 + k * 64;
        for (const t of troncosNaCurva(bx, bz, bx + 64, bz + 64, semente, bordaEm, (px, pz) => margemVivaDoRelevo(px, pz, semente), chao)) {
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < dm) { dm = d; melhor = { x: t.x, z: t.z }; }
        }
      }
      if (melhor) return melhor;
    }
    return null;
  }
  const prob = CAIDAS_DADOS.probChao * densidadeSub;
  const x0 = Math.floor(x), z0 = Math.floor(z);
  for (let anel = 0; anel <= raio; anel++) {
    let melhor: { x: number; z: number } | null = null, dm = Infinity;
    for (let i = -anel; i <= anel; i++) for (let k = -anel; k <= anel; k++) {
      if (Math.max(Math.abs(i), Math.abs(k)) !== anel) continue;
      const wx = x0 + i, wz = z0 + k;
      if (hash2(wx, wz, SAL_CAIDA_CHAO) >= prob) continue;
      if (caidaRecente(wx, wz) !== (tipo === 'recente')) continue;
      if (aguaComBordaEm(wx + 0.5, wz + 0.5, semente).borda > -1.5) continue;
      const d = Math.hypot(wx + 0.5 - x, wz + 0.5 - z);
      if (d < dm) { dm = d; melhor = { x: wx + 0.5, z: wz + 0.5 }; }
    }
    if (melhor) return melhor;
  }
  return null;
}

/** Os galhos caídos nascem só no chão destes biomas (debaixo da mata). */
const BIOMAS_GALHO: ReadonlySet<string> = new Set(['floresta', 'margem']);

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
  /**
   * Todos os selos que `alturaChao` traz, crateras e aterros, também os de fora do chunk: a árvore caída deita no
   * chão de antes das crateras, e nenhum selo a faz virar ponte. Ausente: `crateras`.
   */
  selosEmVolta?: readonly EdicaoRelevo[];
  /** Pedras e plantas da margem viva dos rios (A8b); `false` desliga. */
  margemViva?: boolean;
  /**
   * FL1: o fator do chão da mata (1 = o de antes; 2 e 3 somam a camada a
   * mais 1 e 2 vezes). Ausente: o vigente (`CHAO_MATA.fator`).
   */
  fatorChaoMata?: number;
}

/** Raio da pegada do tronco na encosta (o menor chão dela é a base). */
const PEGADA_TRONCO = 0.25;
/** B20: até onde a pegada cresce com a raiz aberta (u). */
const PEGADA_MAX = 0.45;

/** Tronco e copa da variante `variante` da espécie, se o asset tiver o par. */
export function parDaEspecie(
  asset: AssetPlanoFlora,
  especie: EspecieFlora,
  variante: number,
): { tronco: string; copa: string } | null {
  const t = `Troncos_${especie[0].toUpperCase()}${especie.slice(1)}_${variante}`;
  const par = { tronco: t, copa: t.replace('Troncos_', 'Folhas_') };
  return asset.meshes[par.tronco] && asset.meshes[par.copa] ? par : null;
}

/** As malhas e a escala com que uma árvore é desenhada. */
interface EscolhaArvore {
  especie: EspecieFlora;
  par: { tronco: string; copa: string };
  base: number;
  fatorAltura: number;
  fatorLargura: number;
}

/**
 * A malha (tronco + copa) e a escala de uma árvore da vegetação, como o plano
 * a desenha: a espécie (a F1 quando o asset a traz), a variante pela célula e
 * os fatores de altura e largura. `null`: o asset não tem a espécie.
 */
export function arvoreDoAsset(
  asset: AssetPlanoFlora,
  variantesPorEspecie: ReadonlyMap<EspecieFlora, number[]>,
  a: ArvoreMapa,
): EscolhaArvore | null {
  const especie = (a.especieF1 && variantesPorEspecie.get(a.especieF1)?.length ? a.especieF1 : a.especie) as EspecieFlora;
  const variantes = variantesPorEspecie.get(especie);
  if (!variantes || !variantes.length) return null;
  const variante = variantes[varianteEm(a.x, a.z, variantes.length)];
  const par = parDaEspecie(asset, especie, variante);
  if (!par) return null;
  return {
    especie,
    par,
    base: ESCALA_ARVORE[especie] * ESCALA_FLORA,
    // Os mesmos fatores da mata simples (`mundo_chunks.arvoresDaCena`), para a
    // árvore detalhada não só ter a mesma altura média: a variedade fica igual.
    // T1: e o porte da árvore (`sim/mapa/porte`), da muda à anciã.
    fatorAltura: (0.78 + 0.44 * clamp01((a.altura - 0.8) / 0.7)) * (a.porte ?? 1),
    fatorLargura: (0.9 + 0.2 * clamp01((a.raio - 0.55) / 0.4)) * (a.largura ?? 1),
  };
}

const variantesDoAsset = new WeakMap<object, Map<EspecieFlora, number[]>>();
/** `arvoreDoAsset` para quem pergunta por uma árvore só (as variantes do asset ficam guardadas). */
function escolhaDaArvore(asset: AssetPlanoFlora, a: ArvoreMapa): EscolhaArvore | null {
  let vars = variantesDoAsset.get(asset);
  if (!vars) {
    vars = new Map();
    for (const e of ESPECIES) vars.set(e, variantesDaEspecie(asset, e));
    variantesDoAsset.set(asset, vars);
  }
  return arvoreDoAsset(asset, vars, a);
}

/**
 * B20: a altura da base do tronco. O pé desce no chão (`ENTERRA_PE` da altura
 * do pé da malha), e a base é o menor chão sob a raiz aberta: na encosta, o lado
 * de baixo da raiz encosta no chão e o de cima entra nele (segue o terreno).
 */
function baseDoTronco(asset: AssetPlanoFlora, esc: EscolhaArvore, a: ArvoreMapa, chao: ((x: number, z: number) => number) | undefined): number {
  const pe = peDoTronco(asset.meshes[esc.par.tronco]);
  const enterra = pe ? ENTERRA_PE * pe.altura * esc.base * esc.fatorAltura : 0;
  const pegada = pe ? Math.min(PEGADA_MAX, Math.max(PEGADA_TRONCO, 0.5 * pe.raio * esc.base * esc.fatorLargura)) : PEGADA_TRONCO;
  return (chao ? baseNaPegada(chao, a.x, a.z, pegada) : a.nivel * ALTURA_NIVEL) - 0.02 - enterra;
}

/**
 * L5/T2b: a inclinação vira CURVA do tronco (`sim/curva_arvore`), que volta à
 * vertical no encaixe — o maior entre o fim do fuste e a base da copa.
 */
function curvaDoTronco(asset: AssetPlanoFlora, par: EscolhaArvore['par'], inc: Inclinacao, giro: number): [number, number, number, number] {
  const [lx, lz] = direcaoLocal(inc.dx, inc.dz, giro);
  const copaY = faixaYDaMalha(asset.meshes[par.copa]);
  const troncoY = faixaYDaMalha(asset.meshes[par.tronco]);
  const fuste = encaixeDoTronco(asset.meshes[par.tronco]) ?? (troncoY ? 0.5 * troncoY[1] : 3);
  return [lx, lz, inc.angulo * CURVA_FATOR, Math.max(copaY ? copaY[0] : 0, fuste, 0.1)];
}

const cascasMedidas = new WeakMap<object, Float32Array>();
/**
 * B62: a casca do tronco desenhado da árvore `a`: dada a altura acima do chão
 * dela (m) e o lado (rad, no mundo), o ponto da superfície em relação a
 * `(a.x, a.z)` — com a variante, o porte, o giro, o pé enterrado e a curva da
 * árvore da beira. `null`: o asset não a desenha, ou só traz o resumo.
 */
export function cascaDaArvore(
  asset: AssetPlanoFlora, a: ArvoreMapa, semente: number, chaoEm: (x: number, z: number) => number,
): ((h: number, lado: number) => [number, number]) | null {
  const esc = escolhaDaArvore(asset, a);
  const malha = esc ? asset.meshes[esc.par.tronco] : undefined;
  if (!esc || !malha?.v) return null;
  let casca = cascasMedidas.get(malha);
  if (!casca) cascasMedidas.set(malha, (casca = cascaDaMalha(malha.v, encaixeDoTronco(malha) ?? 0)));
  const medida = casca;
  const inc = inclinacaoDaArvore((x, z) => aguaComBordaEm(x, z, semente), a.x, a.z) ?? tortaPeloVento(a.x, a.z, semente);
  const curva = inc ? curvaDoTronco(asset, esc.par, inc, a.giro) : null;
  const sy = esc.base * esc.fatorAltura, sx = esc.base * esc.fatorLargura;
  const pe = baseDoTronco(asset, esc, a, chaoEm) - chaoEm(a.x, a.z);
  const c = Math.cos(a.giro), s = Math.sin(a.giro);
  return (h, lado) => {
    const y = (h - pe) / sy;
    const [ux, uz] = direcaoLocal(Math.cos(lado), Math.sin(lado), a.giro);
    let [x, z] = pontoDaCasca(medida, y, ux, uz);
    if (curva) {
      const na = { dx: curva[0], dz: curva[1], angulo: curva[2], comprimento: curva[3] };
      // A curva também baixa o ponto: acha o que chega à altura pedida.
      const sobra = y - curvarPonto([x, y, z], na)[1];
      [x, z] = pontoDaCasca(medida, y + sobra, ux, uz);
      [x, , z] = curvarPonto([x, y + sobra, z], na);
    }
    return [(c * x + s * z) * sx, (c * z - s * x) * sx];
  };
}
/**
 * R18e: a altura do 1º galho da árvore (m acima do chão dela): o encaixe da
 * copa no tronco (`encaixeDoTronco`, onde o fuste termina e os galhos abrem),
 * na escala da árvore, menos o pé enterrado. `null`: o asset não a desenha.
 */
export function galhoDaArvore(asset: AssetPlanoFlora, a: ArvoreMapa): number | null {
  const esc = escolhaDaArvore(asset, a);
  if (!esc) return null;
  const malha = asset.meshes[esc.par.tronco];
  const enc = encaixeDoTronco(malha);
  if (enc === null) return null;
  const sy = esc.base * esc.fatorAltura;
  const pe = peDoTronco(malha);
  return Math.max(0, enc * sy - (pe ? ENTERRA_PE * pe.altura * sy : 0) - 0.02);
}

/** Variantes que o asset traz para a espécie (`Troncos_Mata_0/1` → 2). */
export function variantesDaEspecie(asset: AssetPlanoFlora, especie: EspecieFlora): number[] {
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
export function malhasDoPrefixo(asset: AssetPlanoFlora, prefixo: string): string[] {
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
  const tom = 0.86 + 0.14 * clamp01((a.tom - 0.85) / 0.3);
  return tom * (0.97 + 0.06 * hash2(celulaX, celulaZ, SAL_COR));
}

/**
 * Onde ela nasce, a planta baixa só não fica em cima dela (u, até o pé da planta: cabe a maior amora com o miolo que
 * esconde). O resto do chão é o do lugar, sem um círculo limpo à vista.
 */
const RAIO_NASCER = 2;
/** As plantas do sub-bosque que não barram o passo. */
const BAIXAS: ReadonlySet<TipoFlora> = new Set(['samambaia', 'sub_bosque']);

/** A célula de mundo já tem POI (clareira/ninho/selo)? Evita plantar em cima. A planta `baixa` nasce na clareira do início. */
function dentroDePoi(pois: VegetacaoMapa['pois'], x: number, z: number, baixa = false): boolean {
  for (const poi of pois) {
    if (Math.hypot(x - poi.x, z - poi.z) <= (baixa && poi.tipo === 'inicio' ? RAIO_NASCER : poi.raio + 0.8)) return true;
  }
  return false;
}

/** Distância mínima (u) da moita à linha d'água (o raio da copa dela). */
const SUB_LONGE_AGUA = 0.4;

const celulasComArvore = (vegetacao: VegetacaoMapa): Set<string> =>
  new Set(vegetacao.arvores.map((a) => `${Math.floor(a.x)},${Math.floor(a.z)}`));

/** A célula recebe sub-bosque: seca, de bioma vegetado, sem árvore e fora de POI (na clareira do início, só as `BAIXAS`: `lugarNoChao`). */
function celulaDoSubBosque(
  mapa: MapaGerado, vegetacao: VegetacaoMapa, comArvore: ReadonlySet<string>, lx: number, lz: number,
): { nivel: number; bioma: string } | null {
  const nivel = mapa.alturas?.[lz]?.[lx];
  if (!Number.isFinite(nivel) || (nivel as number) <= 0) return null;
  if (mapa.celulas?.[lz]?.[lx] === '~') return null;
  const bioma = mapa.biomas?.[lz]?.[lx];
  // G2: margem e pântano também têm chão vegetado (sub-bosque de margem).
  if (bioma !== 'floresta' && bioma !== 'planicie' && bioma !== 'margem' && bioma !== 'pantano') return null;
  const wx = mapa.origem[0] + lx, wz = mapa.origem[1] + lz;
  if (comArvore.has(`${wx},${wz}`) || dentroDePoi(vegetacao.pois, wx + 0.5, wz + 0.5, true)) return null;
  return { nivel: nivel as number, bioma };
}

/** O que decide o lugar de uma planta de chão além do sorteio da célula. */
interface LugarDoChao {
  semente: number;
  pois: VegetacaoMapa['pois'];
  crs: readonly EdicaoRelevo[];
  chao?: (x: number, z: number) => number;
  /** O chão sem selo nenhum, o da caída: nem o vão da cratera nem o aterro a fazem ponte ou parede. */
  chaoSemSelos?: (x: number, z: number) => number;
}

/** Onde a planta de chão da célula fica (posição, giro e escala), ou `null` se o ponto não a aceita. */
function lugarNoChao(
  spec: SpecSubBosque, malha: string, wx: number, wz: number, em: LugarDoChao,
): { x: number; z: number; giro: number; escala: number; ponte: boolean } | null {
  const comSemente = Number.isFinite(em.semente);
  let sorteioEscala = hash2(wx, wz, SAL_SUB_ESCALA);
  if (spec.tipo === 'tronco_caido' || spec.tipo === 'galho') {
    // T1: o caído do bosque velho é maior (mesma idade que puxa o porte).
    sorteioEscala = 0.5 * sorteioEscala + 0.5 * idadeDoBosque(wx, wz, em.semente);
  }
  const escala = (ESCALA_CAIDO[formaDaCaida(malha)] ?? 1) * (spec.escalaMin + sorteioEscala * (spec.escalaMax - spec.escalaMin));
  const x = wx + 0.15 + hash2(wx, wz, SAL_SUB_X) * 0.7;
  const z = wz + 0.15 + hash2(wx, wz, SAL_SUB_Z) * 0.7;
  // O jitter pode encostar na clareira mesmo com o CENTRO da célula fora: o
  // teste final é na posição da planta, não na célula.
  const baixa = BAIXAS.has(spec.tipo);
  if (dentroDePoi(em.pois, x, z, baixa) || (!baixa && dentroDePoi(em.pois, wx + 0.5, wz + 0.5))) return null;
  if (comSemente && noPeDaFormacao(x, z, em.semente, FOLGA_NO_PE)) return null;
  if (comSemente && spec.tipo !== 'rocha' && naLajeDaMontanha(x, z, em.semente)) return null;
  if (em.crs.length && fundoDeCratera(em.crs, x, z)) return null;
  // Chão da beira: a célula seca pode ter a posição sorteada dentro do
  // contorno real da água (ou rente a ele) — a moita lia como tufo no rio.
  if (comSemente && aguaComBordaEm(x, z, em.semente).borda > -SUB_LONGE_AGUA) return null;
  if (paredaoEm(x, z, em.semente, spec.tipo === 'tronco_caido' ? em.chaoSemSelos : em.chao)) return null;
  const giro = hash2(wx, wz, SAL_SUB_GIRO) * Math.PI * 2;
  // B49: a caída que deitaria sobre água ou vala (seria ponte) é rara.
  const ponte = spec.tipo === 'tronco_caido' && comSemente && caidaSeriaPonte(malha, x, z, giro, escala, em.semente, em.chaoSemSelos);
  return ponte && !ponteFica(wx, wz) ? null : { x, z, giro, escala, ponte };
}

/** MA3: a fração do sub-bosque que fica na célula (1 fora da montanha): a mesma no plano da flora e na cova que a grama abre. */
const folhaNoSubBosque = (wx: number, wz: number, semente: number): number => (Number.isFinite(semente) ? folhaLargaNoAlto(wx, wz, semente) : 1);

/**
 * R36: as caídas recentes de uma região, pela mesma regra de `planejarFlora`:
 * a grama abre a cova e planta a touceira onde a flora vai desenhar a árvore.
 */
export function recentesDaRegiao(
  mapa: MapaGerado, vegetacao: VegetacaoMapa, densidadeSub: number,
  chao: (x: number, z: number) => number, selos: readonly EdicaoRelevo[],
): RecenteNoChao[] {
  const spec = SUB_BOSQUE.find((s) => s.tipo === 'tronco_caido')!;
  const comArvore = celulasComArvore(vegetacao);
  const crs = crateras(selos), chaoDeAntes = semSelos(chao, crs);
  const em: LugarDoChao = {
    semente: mapa.semente, pois: vegetacao.pois, crs, chao, chaoSemSelos: semSelos(chao, selos),
  };
  const out: RecenteNoChao[] = [];
  for (let lz = 1; lz < mapa.altura - 1; lz++) {
    for (let lx = 1; lx < mapa.largura - 1; lx++) {
      const wx = mapa.origem[0] + lx, wz = mapa.origem[1] + lz;
      if (!caidaRecente(wx, wz) || hash2(wx, wz, spec.sal) >= spec.prob * densidadeSub * folhaNoSubBosque(wx, wz, mapa.semente)) continue;
      if (!celulaDoSubBosque(mapa, vegetacao, comArvore, lx, lz)) continue;
      const lugar = lugarNoChao(spec, MALHA_RECENTE, wx, wz, em);
      if (!lugar) continue;
      const { x, z, giro, escala, ponte } = lugar;
      out.push({
        x, y: chao(x, z) - 0.02, z, giro, escala,
        assenta: ponte ? null : assentar(x, z, giro, escala, chaoDeAntes),
        cova: covaDaCaida(x, z, giro, escala, chao, bordaDaAgua(mapa.semente)),
      });
    }
  }
  return out;
}

const bordaDaAgua = (semente: number) => (x: number, z: number): number =>
  (Number.isFinite(semente) ? aguaComBordaEm(x, z, semente).borda : -Infinity);

/** O chão como era antes dos `selos` do jogador. */
const semSelos = (chao: (x: number, z: number) => number, selos: readonly EdicaoRelevo[]): ((x: number, z: number) => number) =>
  (selos.length ? (x, z) => chao(x, z) - deltaEm(selos, x, z) : chao);

/** MA1 e RT8: nenhuma planta de chão na parede da montanha nem na do barranco. */
const paredaoEm = (x: number, z: number, semente: number, chao?: (x: number, z: number) => number): boolean =>
  (MONTANHA.ligada || RELEVO_NOVO.ligada) && !!chao && Number.isFinite(semente) && encostaSemPlanta(x, z, semente, chao);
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
 * do selo (menos as plantas baixas), os POIs de ninho/clareira e a célula do tronco.
 */
export function planejarFlora(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  asset: AssetPlanoFlora,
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
    galho: 0,
    raiz: 0,
    beira: 0,
    arbusto: 0,
    copa_caida: 0,
    cova: 0,
    urze: 0,
  };
  const usadas = new Set<string>();

  // --- árvores: tronco + copa pareados -------------------------------------
  const variantesPorEspecie = new Map<EspecieFlora, number[]>();
  for (const especie of ESPECIES) variantesPorEspecie.set(especie, variantesDaEspecie(asset, especie));

  const crs = opcoes.crateras ?? [], selosEmVolta = opcoes.selosEmVolta ?? crs, crsEmVolta = crateras(selosEmVolta);
  // O tronco caído deita no chão de antes das crateras.
  const chaoEditado = opcoes.alturaChao;
  const chaoDeAntes = chaoEditado && semSelos(chaoEditado, crsEmVolta);
  // R6: beira de mata (árvore inclinada, raízes, troncos caídos na curva de fora).
  const beiraDeMata = opcoes.margemViva !== false && Number.isFinite(mapa.semente);
  const bordaEm: BordaEm = (x, z) => aguaComBordaEm(x, z, mapa.semente);
  const raizes = malhasDoPrefixo(asset, PREFIXO_RAIZ);
  // Item 2: os frutos das árvores com âncora (`sim/frutos`).
  const frutos: number[] = [];
  const cogumelosDasArvores: Array<() => void> = [];
  let arvores = 0;
  for (let i = 0; i < vegetacao.arvores.length; i++) {
    const a = vegetacao.arvores[i];
    if (crs.length && fundoDeCratera(crs, a.x, a.z)) continue;
    const escolha = arvoreDoAsset(asset, variantesPorEspecie, a);
    if (!escolha) continue;
    const { especie, par, base, fatorAltura, fatorLargura } = escolha;
    const celulaX = Math.floor(a.x);
    const celulaZ = Math.floor(a.z);
    const chao = opcoes.alturaChao;
    const y = baseDoTronco(asset, escolha, a, chao);
    const cor = corDaArvore(a, celulaX, celulaZ);
    // R6: a árvore rente à água pende para ela (`sim/mapa/beira_mata`); na
    // frente dela, se a beira é parede, as raízes do R2 pendem do barranco.
    const inc = beiraDeMata ? inclinacaoDaArvore(bordaEm, a.x, a.z) : null;
    // A copa da árvore curvada só translada (fica de pé). A matriz é a da árvore de pé.
    let curva: [number, number, number, number] | undefined;
    let curvaCopa: [number, number, number, number] | undefined;
    const pende = inc ?? (Number.isFinite(mapa.semente) ? tortaPeloVento(a.x, a.z, mapa.semente) : null);
    if (pende) {
      curva = curvaDoTronco(asset, par, pende, a.giro);
      curvaCopa = [curva[0], curva[1], curva[2], -curva[3]];
    }
    if (inc && chao && raizes.length) {
      const giroRaiz = Math.atan2(inc.dx, inc.dz);
      const ate = Math.max(0, inc.longe - 1);
      for (const lado of [-0.3, 0.3]) {
        const rx = a.x + inc.dx * ate + inc.dz * lado, rz = a.z + inc.dz * ate - inc.dx * lado;
        const qx = Math.floor(rx * 16), qz = Math.floor(rz * 16);
        const escalaRaiz = 0.9 + 0.4 * hash2(qx, qz, SAL_SUB_ESCALA);
        const ancora = ancoraDaRaiz(chao, rx, rz, giroRaiz, escalaRaiz);
        if (!ancora) continue;
        const malhaRaiz = raizes[Math.floor(hash2(qx, qz, SAL_SUB_VARIANTE) * raizes.length) % raizes.length];
        itens.push({
          tipo: 'raiz', malha: malhaRaiz, x: ancora[0], y: chao(ancora[0], ancora[1]) - 0.02, z: ancora[1],
          giro: giroRaiz + (hash2(qx, qz, SAL_SUB_GIRO) - 0.5) * 0.5,
          escala: [escalaRaiz, escalaRaiz, escalaRaiz * ancora[2]], cor: 0.85 + 0.15 * hash2(qx, qz, SAL_SUB_COR),
          sombra: false, margem: true,
        });
        usadas.add(malhaRaiz);
        contagens.raiz++;
      }
    }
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
      ...(curva ? { curva } : {}),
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
      ...(curvaCopa ? { curva: curvaCopa } : {}),
    });
    const ancoras = asset.ancoras?.[par.copa.replace(/^Folhas_/, '')];
    if (ancoras) {
      const escala = [base * fatorLargura, base * fatorAltura, base * fatorLargura] as const;
      const chaoFruto = chao ?? (() => y);
      // Só a árvore da beira (a que pende) alcança a água com o fruto que cai.
      const aguaFruto = inc ? (x: number, z: number) => bordaEm(x, z).borda > 0 : null;
      pontosDoFruto({ especie, ancoras, x: a.x, y, z: a.z, giro: a.giro, escala, ...(curvaCopa ? { curva: curvaCopa } : {}) }, chaoFruto, aguaFruto, frutos);
    }
    // F2: os cogumelos em volta do tronco (boleto, mata-moscas), no chão seco;
    // entram no buffer depois dos frutos de todas as árvores.
    if (Number.isFinite(mapa.semente)) {
      for (const [c, cx, cz, n] of tufosDeCogumelo(especie, a.x, a.z)) {
        if (dentroDePoi(vegetacao.pois, cx, cz, true) || (crs.length && fundoDeCratera(crs, cx, cz))) continue;
        if (bordaEm(cx, cz).borda > -0.6) continue;
        const yArv = y;
        cogumelosDasArvores.push(() => pontosDoCogumelo(c.chave, cx, cz, n, 0.35, chao ?? (() => yArv), frutos));
      }
    }
    usadas.add(par.tronco);
    usadas.add(par.copa);
    contagens.tronco++;
    contagens.copa++;
    arvores++;
  }

  for (const f of cogumelosDasArvores) f();

  // --- sub-bosque -----------------------------------------------------------
  const celulasDeArvore = celulasComArvore(vegetacao);
  const malhasSub = new Map<TipoFlora, string[]>();
  for (const spec of SUB_BOSQUE) malhasSub.set(spec.tipo, malhasDoPrefixo(asset, spec.prefixo));

  let subBosque = 0;
  const margem = 1;
  const noParedao = (x: number, z: number): boolean => paredaoEm(x, z, mapa.semente, opcoes.alturaChao);
  const noChao: LugarDoChao = { semente: mapa.semente, pois: vegetacao.pois, crs, chao: chaoEditado, chaoSemSelos: chaoEditado && semSelos(chaoEditado, selosEmVolta) };
  const naCova = opcoes.alturaChao && asset.meshes[MALHA_RECENTE]
    ? gramaDasRecentes(recentesDaRegiao(mapa, vegetacao, densidadeSub, opcoes.alturaChao, selosEmVolta)).tira : null;
  /** MA3: na montanha a moita pega onde há grama, e só de vez em quando na pedra. */
  const semSolo = (x: number, z: number, sorte: number): boolean => {
    if (!MONTANHA.ligada || !opcoes.alturaChao) return false;
    const c = coberturaDaMontanha(x, z, mapa.semente, opcoes.alturaChao);
    return sorte < c.peso * (1 - smoothstep(0, 0.35, c.grama + 0.05));
  };
  /** LC8: quem nasce no lugar da planta `chave` (`sim/mapa/lugar_planta`), ou `null` se ela serve ali. */
  const certaNoLugar = (chave: string, escala: number, wx: number, wz: number, bioma: string): ReturnType<typeof trocaDoLugar> => {
    if (!Number.isFinite(mapa.semente)) return null;
    const t = trocaDoLugar(chave, escala, wx, wz, lugarEm(wx + 0.5, wz + 0.5, biomaDaMoita(bioma, wx, wz, mapa.semente), mapa.semente), mapa.semente);
    return t && asset.meshes[malhaDaEspecieF2(t.especie)] ? t : null;
  };
  const porMoita = ({ especie, escala }: NonNullable<ReturnType<typeof trocaDoLugar>>, x: number, z: number, giro: number, nivel: number, cor: number): void => {
    const malha = malhaDaEspecieF2(especie);
    itens.push({
      tipo: 'arbusto', malha, x, y: (opcoes.alturaChao ? opcoes.alturaChao(x, z) : nivel * ALTURA_NIVEL) - 0.02, z, giro,
      escala: [escala, escala, escala], cor, sombra: especie.sombra, trocada: true,
    });
    // A moita do porte de adulta dá metade dos frutos, como a pequena da R27; a nova, nenhum.
    const it = itens[itens.length - 1], ancoras = escala >= especie.escala[0] ? asset.ancoras?.[malha]?.filter((_, i) => i % 2 === 0) : undefined;
    if (ancoras) pontosDoFruto({ especie: especie.chave, ancoras, x, y: it.y, z, giro, escala: it.escala, planta: especie.forma }, opcoes.alturaChao ?? (() => it.y), (px, pz) => aguaComBordaEm(px, pz, mapa.semente).borda > 0, frutos);
    usadas.add(malha);
    contagens.arbusto++;
    subBosque++;
  };
  /** LC2: as pedras da serra viva, e as de volta que entram aqui: planta nenhuma nasce debaixo delas. */
  const pedrasSerra = SERRA_VIVA.ligada && densidadeSub > 0 && opcoes.alturaChao && Number.isFinite(mapa.semente)
    ? pedrasDaSerra(mapa.origem[0] - 2, mapa.origem[1] - 2, mapa.origem[0] + mapa.largura + 2, mapa.origem[1] + mapa.altura + 2, mapa.semente, opcoes.alturaChao) : [];
  for (let lz = margem; lz < mapa.altura - margem; lz++) {
    for (let lx = margem; lx < mapa.largura - margem; lx++) {
      const wx = mapa.origem[0] + lx;
      const wz = mapa.origem[1] + lz;
      const celula = celulaDoSubBosque(mapa, vegetacao, celulasDeArvore, lx, lz);
      if (!celula) continue;
      const { nivel, bioma } = celula;

      const folhaLarga = folhaNoSubBosque(wx, wz, mapa.semente);
      const naZona = (tipo: TipoFlora): number => (tipo === 'samambaia' || tipo === 'sub_bosque' || tipo === 'galho' ? chaoDaZona(tipo, wx + 0.5, wz + 0.5, mapa.semente) : 1);
      for (const spec of SUB_BOSQUE) {
        if (hash2(wx, wz, spec.sal) >= spec.prob * densidadeSub * (spec.tipo === 'rocha' ? 1 : folhaLarga) * naZona(spec.tipo)) continue;
        const lista = malhasSub.get(spec.tipo) ?? [];
        if (!lista.length) continue;
        if (spec.tipo === 'galho' && !BIOMAS_GALHO.has(bioma)) continue;
        let malha = varianteNoBloco(lista, wx, wz, VARIANTES_POR_BLOCO[spec.tipo]);
        // R6: 1 recente para 3 antigas, pela regra do mapa (`sim/caidas`); um
        // asset sem as malhas da recente (sem `malhasDeCaidos`) faz todas antigas.
        const copaCaida = spec.tipo === 'tronco_caido' && caidaRecente(wx, wz) && asset.meshes[MALHA_RECENTE]
          ? malhaDaCopaCaida(wx + 0.5, wz + 0.5, vegetacao.arvores, bioma, asset)
          : null;
        // B49b: a copa deitada é a copa em pé da espécie, que o jogo deita (`sim/copa_deitada`);
        // sem ela no asset, a caída fica antiga.
        const recente = !!copaCaida && !!lerNomeDaCopaCaida(copaCaida).copa;
        if (recente) malha = nomeDaRecenteInteira(lerNomeDaCopaCaida(copaCaida).copa!);
        else if (spec.tipo === 'tronco_caido') malha = antigaDaEspecie(malha, wx + 0.5, wz + 0.5, vegetacao.arvores, bioma, asset);
        const lugar = lugarNoChao(spec, malha, wx, wz, noChao);
        if (!lugar) continue;
        const { x, z, giro, escala } = lugar;
        // R36: a planta saiu com a terra (o abrigo dela também); pedra e tronco ficam, que são contato.
        if ((spec.tipo === 'samambaia' || spec.tipo === 'sub_bosque') && naCova?.(x, z, 0)) continue;
        // LC8: a planta de sombra sorteada ao sol dá a vez à moita certa dali.
        const troca = spec.tipo === 'samambaia' || spec.tipo === 'sub_bosque' ? certaNoLugar(spec.tipo, escala, wx, wz, bioma) : null;
        if (troca) {
          porMoita(troca, x, z, giro, nivel, 0.86 + 0.14 * hash2(wx, wz, SAL_SUB_COR));
          continue;
        }
        const assenta = recente && !lugar.ponte && chaoDeAntes ? assentar(x, z, giro, escala, chaoDeAntes) : null;
        const tronco = troncoDaRecente(malha), copaVista = tronco ? copaCaidaDoTronco(asset, tronco) : null;
        itens.push({
          tipo: spec.tipo,
          malha,
          x,
          y: (opcoes.alturaChao ? opcoes.alturaChao(x, z) : (nivel as number) * ALTURA_NIVEL) - 0.02,
          z,
          giro,
          escala: [escala, escala, escala],
          cor: 0.82 + hash2(wx, wz, SAL_SUB_COR) * 0.18,
          sombra: spec.sombra,
          ...(assenta ? { assenta } : {}),
          ...(spec.tipo === 'tronco_caido' ? { caida: recente ? 'recente' as const : 'antiga' as const } : {}),
          ...(copaVista ? { copaVista } : {}),
        });
        // F2: o cogumelo-ostra na casca do tronco caído (âncoras da malha).
        // R37: na recente inteira, só as do tronco à vista (além delas é a copa).
        const ancorasMalha = spec.tipo === 'tronco_caido' ? asset.ancoras?.[formaDaCaida(malha)] : undefined;
        const ancorasCaido = tronco ? ancorasMalha?.filter((a) => a[0] > 0.6 && a[0] < 2.6)
          : troncoDaCaida(malha) ? ancorasMalha?.map((a) => ancoraNaAntiga(formaDaCaida(malha), a)) : ancorasMalha;
        const ostra = ancorasCaido?.length ? cogumelosDoCaido(x, z) : null;
        if (ostra && ancorasCaido) {
          const [c, n] = ostra;
          const k0 = Math.floor(hash2(wx, wz, SAL_SUB_VARIANTE + 9) * ancorasCaido.length);
          const sub = Array.from({ length: Math.min(n, ancorasCaido.length) }, (_, k) => ancorasCaido[(k0 + k) % ancorasCaido.length]);
          const it = itens[itens.length - 1];
          // No tronco que acompanha a encosta, a âncora leva o assento junto.
          const lugarDaOstra = assenta
            ? { ancoras: sub.map((a) => vetorNoMundo([a[0], a[1], a[2]], it.giro, escala, assenta)), giro: 0, escala: [1, 1, 1] as const }
            : { ancoras: sub, giro: it.giro, escala: it.escala };
          pontosDoFruto({ especie: c.chave, ...lugarDaOstra, x, y: it.y, z, parado: true }, opcoes.alturaChao ?? (() => it.y), null, frutos);
        }
        usadas.add(malha);
        contagens[spec.tipo]++;
        subBosque++;
        if (recente && copaCaida) {
          // R6, R37: a copa deitada anda com o tronco: a mesma matriz, no meio
          // dela (`RECENTE.centroCopa` ao longo do +X).
          const it = itens[itens.length - 1];
          const meio = vetorNoMundo([RECENTE.centroCopa, 0, 0], it.giro, escala, assenta);
          itens.push({
            ...(assenta ? { assenta } : {}),
            tipo: 'copa_caida', malha: copaCaida, x: x + meio[0],
            y: it.y + meio[1], z: z + meio[2],
            giro: it.giro, escala: [escala, escala, escala],
            cor: 0.9 + hash2(wx, wz, SAL_SUB_COR + 1) * 0.1, sombra: false,
          });
          usadas.add(copaCaida);
          contagens.copa_caida++;
          // R36: a cova de onde ela saiu.
          const cova = opcoes.alturaChao ? covaDaCaida(x, z, giro, escala, opcoes.alturaChao, bordaDaAgua(mapa.semente)) : null;
          if (cova) {
            itens.push({
              tipo: 'cova', malha: MALHA_COVA, x: cova.x, y: cova.y, z: cova.z, giro, escala: [escala, escala, escala],
              cor: it.cor, sombra: false, ...(cova.assenta ? { assenta: cova.assenta } : {}),
            });
            usadas.add(MALHA_COVA);
            contagens.cova++;
          }
        }
      }
    }
  }

  // --- F2 (item 3): arbustos e plantas de chão ------------------------------
  // Regra em `sim/flora_f2`: até 2 espécies por chunk, em colônias, pelo nicho
  // do bioma. Também na serra (o mirtilo e a framboesa sobem; a linha de árvore
  // não vale para eles). Somam ao sub-bosque, que não muda.
  const malhasF2 = new Map(ESPECIES_F2.map((e) => [e.chave, malhaDaEspecieF2(e)] as const));
  if (densidadeSub > 0 && Number.isFinite(mapa.semente) && ESPECIES_F2.some((e) => asset.meshes[malhasF2.get(e.chave)!])) {
    for (let lz = margem; lz < mapa.altura - margem; lz++) {
      for (let lx = margem; lx < mapa.largura - margem; lx++) {
        const nivel = mapa.alturas?.[lz]?.[lx];
        if (!Number.isFinite(nivel) || (nivel as number) <= 0) continue;
        if (mapa.celulas?.[lz]?.[lx] === '~') continue;
        const doMapa = mapa.biomas?.[lz]?.[lx];
        if (!doMapa) continue;
        const wx = mapa.origem[0] + lx;
        const wz = mapa.origem[1] + lz;
        if (celulasDeArvore.has(`${wx},${wz}`)) continue;
        const bioma = biomaDaMoita(doMapa, wx, wz, mapa.semente);
        // Na serra nova a moita só nasce no abrigo da pedra.
        if (SERRA_VIVA.nova && serraPorCima(wx + 0.5, wz + 0.5, mapa.semente) > 0.5) continue;
        const quantas = densidadeSub * chaoDaZona('moita', wx + 0.5, wz + 0.5, mapa.semente);
        const daColonia = especieF2DaCelula(wx, wz, bioma, mapa.semente, quantas);
        const sorteada = daColonia ?? arbustoMiudoDaCelula(wx, wz, bioma, mapa.semente, quantas);
        if (!sorteada) continue;
        const e = certaNoLugar(sorteada.chave, 1, wx, wz, doMapa)?.especie ?? sorteada;
        const malha = malhasF2.get(e.chave)!;
        if (!asset.meshes[malha]) continue;
        const qx = wx * 7 + 3, qz = wz * 7 + 5;
        const x = wx + 0.15 + hash2(qx, qz, SAL_SUB_X) * 0.7;
        const z = wz + 0.15 + hash2(qx, qz, SAL_SUB_Z) * 0.7;
        if (dentroDePoi(vegetacao.pois, x, z, true) || naCova?.(x, z, 0)) continue;
        if (crs.length && fundoDeCratera(crs, x, z)) continue;
        const borda = aguaComBordaEm(x, z, mapa.semente).borda;
        if (borda > -SUB_LONGE_AGUA || noParedao(x, z) || semSolo(x, z, hash2(qx, qz, SAL_SUB_COR + 2)) || sobPedra(pedrasSerra, x, z, 0.12) || naLajeDaMontanha(x, z, mapa.semente)) continue;
        const s = moitaNoAlto(x, z, mapa.semente) * (e.escala[0] + hash2(qx, qz, SAL_SUB_ESCALA) * (e.escala[1] - e.escala[0]))
          * (daColonia ? 1 : ESCALA_MIUDO[0] + (ESCALA_MIUDO[1] - ESCALA_MIUDO[0]) * hash2(qx, qz, SAL_SUB_ESCALA + 2));
        const sy = s * (0.9 + 0.2 * hash2(qx, qz, SAL_SUB_ESCALA + 1));
        const y = (opcoes.alturaChao ? opcoes.alturaChao(x, z) : (nivel as number) * ALTURA_NIVEL) - 0.02;
        const giro = hash2(qx, qz, SAL_SUB_GIRO) * Math.PI * 2;
        itens.push({
          tipo: 'arbusto', malha, x, y, z, giro,
          escala: [s, sy, s],
          cor: 0.86 + hash2(qx, qz, SAL_SUB_COR) * 0.14,
          sombra: e.sombra,
          ...(daColonia ? {} : { miudo: true }),
          ...(e === sorteada ? {} : { trocada: true }),
        });
        // R27: a moita pequena dá metade dos frutos.
        const ancoras = asset.ancoras?.[malha]?.filter((_, i) => daColonia || i % 2 === 0);
        if (ancoras) {
          const chaoFruto = opcoes.alturaChao ?? (() => y);
          // Perto da água o fruto que rola pode cair nela (e some).
          const aguaFruto = borda > -1.2 ? (px: number, pz: number) => bordaEm(px, pz).borda > 0 : null;
          pontosDoFruto({ especie: e.chave, ancoras, x, y, z, giro, escala: [s, sy, s], planta: e.forma }, chaoFruto, aguaFruto, frutos);
        }
        usadas.add(malha);
        contagens.arbusto++;
        subBosque++;
      }
    }
  }

  // --- MA3: a urze (`sim/urze`), tapete baixo da serra e do campo alto -------
  const urzes = malhasDoPrefixo(asset, PREFIXO_URZE);
  if (urzes.length && densidadeSub > 0 && Number.isFinite(mapa.semente)) {
    for (let lz = margem; lz < mapa.altura - margem; lz++) for (let lx = margem; lx < mapa.largura - margem; lx++) {
      const bioma = mapa.biomas?.[lz]?.[lx], wx = mapa.origem[0] + lx, wz = mapa.origem[1] + lz;
      if (!bioma || mapa.celulas?.[lz]?.[lx] === '~' || !((mapa.alturas?.[lz]?.[lx] ?? 0) > 0) || celulasDeArvore.has(`${wx},${wz}`)) continue;
      const u = urzeDaCelula(wx, wz, bioma, mapa.semente);
      if (!u || dentroDePoi(vegetacao.pois, u.x, u.z, true) || (crs.length && fundoDeCratera(crs, u.x, u.z))) continue;
      if (aguaComBordaEm(u.x, u.z, mapa.semente).borda > -SUB_LONGE_AGUA || (!u.noPe && noParedao(u.x, u.z)) || semSolo(u.x, u.z, 0.55 + 0.45 * hash2(wx, wz, SAL_SUB_COR + 3)) || sobPedra(pedrasSerra, u.x, u.z, 0.12) || naLajeDaMontanha(u.x, u.z, mapa.semente)) continue;
      const malha = urzes[u.variante % urzes.length];
      itens.push({
        tipo: 'urze', malha, x: u.x, y: (opcoes.alturaChao ? opcoes.alturaChao(u.x, u.z) : (mapa.alturas![lz][lx]) * ALTURA_NIVEL) - 0.03, z: u.z,
        giro: u.giro, escala: [u.escala, u.escala * u.alto, u.escala], cor: 0.82 + 0.18 * hash2(wx, wz, SAL_SUB_COR), sombra: false,
      });
      usadas.add(malha);
      contagens.urze++;
      subBosque++;
    }
  }

  // --- LC5: o marco da clareira da mata (`sim/mapa/mata_zonas`): o tronco caído ou a pedra; a árvore velha é da vegetação ---
  if (densidadeSub > 0 && opcoes.alturaChao) {
    const chaoM = opcoes.alturaChao, doTronco = SUB_BOSQUE.find((s) => s.tipo === 'tronco_caido')!, caidos = malhasSub.get('tronco_caido') ?? [];
    for (const n of marcosNaArea(mapa.origem[0] + margem, mapa.origem[1] + margem, mapa.origem[0] + mapa.largura - margem, mapa.origem[1] + mapa.altura - margem, mapa.semente)) {
      const wx = Math.floor(n.x), wz = Math.floor(n.z);
      // No chão sem os selos: o aterro do jogador não tira o marco do lugar (B83).
      if (!marcoPega(n.x, n.z, mapa.semente, vegetacao.pois, noChao.chaoSemSelos ?? chaoM) || (crs.length && fundoDeCratera(crs, n.x, n.z))) continue;
      if (n.motivo === 'tronco' && caidos.length) {
        const malha = antigaDaEspecie(varianteNoBloco(caidos, wx, wz, VARIANTES_POR_BLOCO.tronco_caido), n.x, n.z, vegetacao.arvores, 'floresta', asset);
        const { x, z } = n, escala = (ESCALA_CAIDO[formaDaCaida(malha)] ?? 1) * 0.5 * (doTronco.escalaMin + doTronco.escalaMax) * TRONCO_DO_MARCO * n.escala;
        // Deita no primeiro rumo em que não vira ponte, de preferência sem atravessar árvore; sem nenhum, o marco é a pedra.
        const rumos = Array.from({ length: 8 }, (_, q) => n.giro + (q * Math.PI) / 4).filter((g) => !caidaSeriaPonte(malha, x, z, g, escala, mapa.semente, noChao.chaoSemSelos));
        const giro = rumos.find((g) => {
          const { raio, x1, z1 } = eixoDaCaida({ malha, x, z, giro: g, escala: [escala] });
          return vegetacao.arvores.every((a) => distAoSegmento(a.x, a.z, x, z, x1, z1) > raio + 0.35);
        }) ?? rumos[0];
        if (giro !== undefined) {
          itens.push({ tipo: 'tronco_caido', malha, x, y: chaoM(x, z) - 0.02, z, giro, escala: [escala, escala, escala], cor: 0.82 + 0.18 * hash2(wx, wz, SAL_SUB_COR), sombra: n.escala === 1, caida: 'antiga' });
          usadas.add(malha);
          contagens.tronco_caido++;
          subBosque++;
          continue;
        }
      }
      if (asset.meshes[`${PREFIXO_PEDRA.calhau}_0`]) {
        const rocha = rochaDaBeira(n.x, n.z, mapa.semente), h = (q: number): number => hash2(wx, wz, SAL_LIMO + 40 + q), desenho = 0, escala = n.escala * (0.85 + 0.45 * h(1));
        const por = (forma: FormaPedra, x: number, z: number, e: number, alto: number, giro: number, afunda: number, qual: number, solta: boolean): void => {
          const malha = `${PREFIXO_PEDRA[forma]}_${2 * qual + rocha}`;
          itens.push({ tipo: 'rocha', malha, x, y: (solta ? pisoDaMiuda(chaoM, x, z) : chaoM(x, z)) - 0.02 - afunda, z, giro, escala: [e, e * alto, e], cor: 1, sombra: true, ...(solta ? { solta } : {}), tinta: tintaDaPedraDaAgua(rocha, solta ? undefined : { nivel: chaoM(x, z) + 0.15 * e, limo: 1 }) });
          usadas.add(malha);
          contagens.rocha++;
          subBosque++;
        };
        por(n.escala === 1 ? 'quebrada' : 'calhau', n.x, n.z, escala, ALTO_DO_DESENHO[desenho], n.giro, 0.14 * escala, desenho, false);
        // Só o marco do meio tem as miúdas em volta: elas entram na malha fundida, que faz sombra.
        if (n.escala === 1) for (const m of grupoDePedras(n.x, n.z, 0.75 * escala, mapa.semente, chaoM, (q) => h(10 + q))) if (!crs.length || !fundoDeCratera(crs, m.x, m.z)) por('calhau', m.x, m.z, m.escala, m.alto, m.giro, m.afunda, m.desenho, true);
      }
    }
  }

  // --- LC2: as pedras e o zimbro da serra viva (`sim/mapa/pedras_serra`, `sim/zimbro`) ---
  const malhaZimbro = malhaDaEspecieF2(ZIMBRO);
  if (SERRA_VIVA.ligada && densidadeSub > 0 && opcoes.alturaChao && Number.isFinite(mapa.semente)) {
    const chaoS = opcoes.alturaChao, x0 = mapa.origem[0] + margem, z0 = mapa.origem[1] + margem, x1 = mapa.origem[0] + mapa.largura - margem, z1 = mapa.origem[1] + mapa.altura - margem;
    for (const p of pedrasSerra) {
      if (p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
      const cx = Math.floor(p.x), cz = Math.floor(p.z);
      if (dentroDePoi(vegetacao.pois, p.x, p.z) || (crs.length && fundoDeCratera(crs, p.x, p.z)) || vegetacao.arvores.some((a) => sobPedra([p], a.x, a.z, 0.25))) continue;
      const lista = malhasDoPrefixo(asset, PREFIXO_PEDRA[p.forma]), porRocha = POR_ROCHA.has(p.forma);
      if (!lista.length) continue;
      const malha = varianteNoBloco(porRocha ? lista.filter((_, i) => i % 2 === p.rocha) : lista, cx, cz, 1);
      itens.push({
        tipo: 'rocha', malha, x: p.x, y: chaoS(p.x, p.z) - p.afunda, z: p.z, giro: p.giro, escala: [p.escala, p.escala * p.alto, p.escala],
        cor: porRocha ? 1 : 0.78 + 0.22 * hash2(cx, cz, SAL_SUB_COR), sombra: p.forma !== 'laje' && p.escala > 0.25,
        ...(porRocha ? {} : { tinta: tintaDaPedra(p.rocha, 0) }), ...(p.pes ? { pes: p.pes.filter((q) => !peTirado(crsEmVolta, q)) } : { solta: true }), ...(p.abrigo ? { abrigo: p.abrigo } : {}),
      });
      usadas.add(malha);
      contagens.rocha++;
      subBosque++;
    }
    if (SERRA_VIVA.nova) for (let lz = margem; lz < mapa.altura - margem; lz++) for (let lx = margem; lx < mapa.largura - margem; lx++) {
      // SERRA NOVA: o jardim do abrigo, atrás de cada degrau (`serra_nova.moitaDoAbrigo`).
      const wx = mapa.origem[0] + lx, wz = mapa.origem[1] + lz;
      if (mapa.celulas?.[lz]?.[lx] === '~' || !((mapa.alturas?.[lz]?.[lx] ?? 0) > 0) || celulasDeArvore.has(`${wx},${wz}`)) continue;
      const u = moitaDoAbrigo(wx, wz, mapa.semente);
      if (!u || dentroDePoi(vegetacao.pois, u.x, u.z, true) || (crs.length && fundoDeCratera(crs, u.x, u.z)) || naLajeDaMontanha(u.x, u.z, mapa.semente) || noParedao(u.x, u.z)) continue;
      if (aguaComBordaEm(u.x, u.z, mapa.semente).borda > -SUB_LONGE_AGUA - u.escala) continue;
      const y = chaoS(u.x, u.z) - 0.04, escala: [number, number, number] = [u.escala, u.escala * u.alto, u.escala], cor = 0.84 + 0.16 * hash2(wx, wz, SAL_SUB_COR);
      const e = u.especie === 'giesta' ? null : u.especie === 'zimbro' ? ZIMBRO : ESPECIES_F2.find((f) => f.chave === u.especie)!, malha = e ? malhaDaEspecieF2(e) : MALHA_GIESTA;
      if (!asset.meshes[malha]) continue;
      itens.push({ tipo: e ? 'arbusto' : 'urze', malha, x: u.x, y, z: u.z, giro: u.giro, escala, cor, sombra: !e || e.sombra });
      const ancoras = e && asset.ancoras?.[malha];
      if (e && ancoras) pontosDoFruto({ especie: e.chave, ancoras, x: u.x, y, z: u.z, giro: u.giro, escala, planta: e.forma }, chaoS, null, frutos);
      usadas.add(malha);
      contagens[e ? 'arbusto' : 'urze']++;
      subBosque++;
    }
    else if (asset.meshes[malhaZimbro]) for (let lz = margem; lz < mapa.altura - margem; lz++) for (let lx = margem; lx < mapa.largura - margem; lx++) {
      const wx = mapa.origem[0] + lx, wz = mapa.origem[1] + lz;
      if (mapa.celulas?.[lz]?.[lx] === '~' || !((mapa.alturas?.[lz]?.[lx] ?? 0) > 0) || celulasDeArvore.has(`${wx},${wz}`)) continue;
      const u = zimbroDaCelula(wx, wz, mapa.semente);
      if (!u || dentroDePoi(vegetacao.pois, u.x, u.z, true) || (crs.length && fundoDeCratera(crs, u.x, u.z)) || sobPedra(pedrasSerra, u.x, u.z, 0.3)) continue;
      const borda = aguaComBordaEm(u.x, u.z, mapa.semente).borda;
      if (borda > -SUB_LONGE_AGUA - u.escala || noParedao(u.x, u.z) || semSolo(u.x, u.z, 0.5)) continue;
      const y = chaoS(u.x, u.z) - 0.04, escala: [number, number, number] = [u.escala, u.escala * u.alto, u.escala];
      itens.push({ tipo: 'arbusto', malha: malhaZimbro, x: u.x, y, z: u.z, giro: u.giro, escala, cor: 0.84 + 0.16 * hash2(wx, wz, SAL_SUB_COR), sombra: true });
      const ancoras = asset.ancoras?.[malhaZimbro];
      if (ancoras) pontosDoFruto({ especie: ZIMBRO.chave, ancoras, x: u.x, y, z: u.z, giro: u.giro, escala, planta: ZIMBRO.forma }, chaoS, null, frutos);
      usadas.add(malhaZimbro);
      contagens.arbusto++;
      subBosque++;
    }
  }

  // --- FL1: a camada a mais do chão da mata (`sim/chao_mata`) ----------------
  // Por cima do de hoje (que não muda): cada camada sorteia, em cada célula de
  // mata fora do tronco, uma planta que já existe com a mesma chance em toda
  // parte (sem colônia: espalhado por igual), menor e mais variada.
  const extras = camadasExtras(opcoes.fatorChaoMata ?? CHAO_MATA.fator);
  if (extras > 0 && densidadeSub > 0 && Number.isFinite(mapa.semente)) {
    const pesoTotal = MISTURA_EXTRA.reduce((s, [, p]) => s + p, 0);
    const mirtilo = ESPECIES_F2.find((e) => e.chave === 'mirtilo');
    const morango = ESPECIES_F2.find((e) => e.chave === 'morango');
    const chance = CHANCE_EXTRA_CELULA * densidadeSub * 2;
    for (let lz = margem; lz < mapa.altura - margem; lz++) {
      for (let lx = margem; lx < mapa.largura - margem; lx++) {
        const nivel = mapa.alturas?.[lz]?.[lx];
        if (!Number.isFinite(nivel) || (nivel as number) <= 0) continue;
        if (mapa.celulas?.[lz]?.[lx] === '~') continue;
        const bioma = mapa.biomas?.[lz]?.[lx];
        if (!bioma || !BIOMAS_MATA.has(bioma)) continue;
        const wx = mapa.origem[0] + lx;
        const wz = mapa.origem[1] + lz;
        if (celulasDeArvore.has(`${wx},${wz}`)) continue;
        if (bioma !== 'floresta' && mataEm(wx + 0.5, wz + 0.5, mapa.semente) < MATA_MINIMA) continue;
        const naZona = chaoDaZona('miuda', wx + 0.5, wz + 0.5, mapa.semente);
        for (let c = 1; c <= extras; c++) {
          const qx = wx * 13 + c * 7919, qz = wz * 11 - c * 104729;
          if (hash2(qx, qz, SAL_FL1) >= chance * naZona) continue;
          // O que nasce: pela mistura, com o mesmo sorteio em qualquer chunk.
          let u = hash2(qx, qz, SAL_FL1 + 1) * pesoTotal;
          let qual = MISTURA_EXTRA[0][0];
          for (const [k, p] of MISTURA_EXTRA) {
            if (u < p) { qual = k; break; }
            u -= p;
          }
          // FL1c: a parte livre é da moita de esconder (as touceiras de `beira_plantas.moitasDaMata`).
          if (qual === 'livre') continue;
          let especie: EspecieF2 | undefined;
          if (qual === 'f2') {
            const doBloco = especiesDoBloco(Math.floor(wx / BLOCO_F2), Math.floor(wz / BLOCO_F2), mapa.semente);
            especie = doBloco.length ? doBloco[Math.floor(hash2(qx, qz, SAL_FL1 + 2) * doBloco.length) % doBloco.length] : mirtilo;
          } else if (qual === 'mirtilo') especie = mirtilo;
          else if (qual === 'morango') especie = morango;
          especie = certaNoLugar(especie?.chave ?? qual, 1, wx, wz, bioma)?.especie ?? especie;
          let malha: string | undefined;
          let tipo: TipoFlora;
          let s: number;
          let sombra: boolean;
          const t = hash2(qx, qz, SAL_FL1 + 3);
          if (!especie && (qual === 'samambaia' || qual === 'sub_bosque')) {
            const lista = malhasSub.get(qual) ?? [];
            if (!lista.length) continue;
            malha = lista[Math.floor(hash2(qx, qz, SAL_FL1 + 4) * lista.length) % lista.length];
            tipo = qual;
            const [a, b] = ESCALA_EXTRA[qual];
            // Mais pequenas que grandes: o quadrado puxa para o piso.
            s = a + t * t * (b - a);
            sombra = true;
          } else {
            if (!especie) continue;
            malha = malhaDaEspecieF2(especie);
            if (!asset.meshes[malha]) continue;
            tipo = 'arbusto';
            const [a, b] = ESCALA_EXTRA_F2;
            s = (especie.escala[0] + hash2(qx, qz, SAL_FL1 + 5) * (especie.escala[1] - especie.escala[0])) * (a + t * (b - a));
            sombra = especie.sombra;
          }
          const x = wx + 0.08 + hash2(qx, qz, SAL_FL1 + 6) * 0.84;
          const z = wz + 0.08 + hash2(qx, qz, SAL_FL1 + 7) * 0.84;
          if (dentroDePoi(vegetacao.pois, x, z, true) || naCova?.(x, z, 0)) continue;
          if (crs.length && fundoDeCratera(crs, x, z)) continue;
          if (aguaComBordaEm(x, z, mapa.semente).borda > -SUB_LONGE_AGUA || noParedao(x, z)) continue;
          const sy = s * (ALTURA_EXTRA[0] + hash2(qx, qz, SAL_FL1 + 8) * (ALTURA_EXTRA[1] - ALTURA_EXTRA[0]));
          const y = (opcoes.alturaChao ? opcoes.alturaChao(x, z) : (nivel as number) * ALTURA_NIVEL) - 0.02;
          const giro = hash2(qx, qz, SAL_FL1 + 9) * Math.PI * 2;
          itens.push({
            tipo, malha, x, y, z, giro,
            escala: [s, sy, s],
            cor: 0.8 + hash2(qx, qz, SAL_FL1 + 10) * 0.22,
            sombra,
            fl1: true,
          });
          // O fruto da moita a mais, como o da moita de hoje.
          const ancoras = especie ? asset.ancoras?.[malha] : undefined;
          if (especie && ancoras) {
            pontosDoFruto({ especie: especie.chave, ancoras, x, y, z, giro, escala: [s, sy, s], planta: especie.forma }, opcoes.alturaChao ?? (() => y), null, frutos);
          }
          usadas.add(malha);
          contagens[tipo]++;
          subBosque++;
        }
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
        escombro: true,
      });
      usadas.add(malha);
      contagens.rocha++;
    }
  }

  // MA1: as pedras da montanha (`sim/mapa/pedras_montanha`), por zona do paredão.
  if (MONTANHA.ligada && densidadeSub > 0 && opcoes.alturaChao && Number.isFinite(mapa.semente)) {
    const chaoP = opcoes.alturaChao;
    const x0 = mapa.origem[0] + margem, z0 = mapa.origem[1] + margem;
    for (const p of pedrasDaMontanha(x0, z0, mapa.origem[0] + mapa.largura - margem, mapa.origem[1] + mapa.altura - margem, mapa.semente, chaoP)) {
      const cx = Math.floor(p.x), cz = Math.floor(p.z);
      if (p.barra && !p.pes && celulasDeArvore.has(`${cx},${cz}`)) continue;
      if (dentroDePoi(vegetacao.pois, p.x, p.z) || (crs.length && fundoDeCratera(crs, p.x, p.z))) continue;
      const daAgua = p.zona === 'margem' || p.zona === 'agua' || p.zona === 'miuda' || p.zona === 'queda';
      if (!daAgua && aguaComBordaEm(p.x, p.z, mapa.semente).borda > -SUB_LONGE_AGUA - p.escala) continue;
      const lista = malhasDoPrefixo(asset, PREFIXO_PEDRA[p.forma]);
      if (!lista.length) continue;
      const porRocha = POR_ROCHA.has(p.forma);
      const malha = p.desenho !== undefined ? `${PREFIXO_PEDRA[p.forma]}_${2 * p.desenho + p.rocha}` : varianteNoBloco(porRocha ? lista.filter((_, i) => i % 2 === p.rocha) : lista, cx, cz, 1);
      itens.push({
        tipo: 'rocha', malha, x: p.x, y: (p.zona === 'miuda' ? pisoDaMiuda(chaoP, p.x, p.z) : chaoP(p.x, p.z)) - p.afunda, z: p.z, giro: p.giro,
        escala: [p.largo ?? p.escala, p.escala * p.alto, p.escala],
        // A grande é pintada como o paredão, com a altitude dela: aqui, só o tom.
        cor: porRocha ? 1 : 0.78 + 0.22 * hash2(cx, cz, SAL_SUB_COR),
        sombra: p.forma !== 'cascalho' && p.escala > 0.15,
        ...(p.inclina ? { inclina: p.inclina } : {}),
        ...(p.barra ? {} : { solta: true }),
        ...(porRocha ? (p.desenho !== undefined || p.zona === 'queda' ? { tinta: tintaNaAgua(p.x, p.z, p.escala, mapa.semente, p.desenho === undefined ? undefined : p.rocha) } : {}) : { tinta: tintaDaPedra(p.rocha, tomDoAlto(p.x, p.z, mapa.semente)) }),
        ...(p.pes ? { pes: p.pes } : {}),
      });
      usadas.add(malha);
      contagens.rocha++;
      subBosque++;
    }
  }

  // Margem viva (A8b): pedras e seixos na beira dos rios, o anel de pedras e
  // as plantas do olho d'água — da linha do rio, não da célula.
  if (opcoes.margemViva !== false && densidadeSub > 0 && Number.isFinite(mapa.semente)) {
    const x0 = mapa.origem[0] + margem, z0 = mapa.origem[1] + margem;
    const x1 = mapa.origem[0] + mapa.largura - margem, z1 = mapa.origem[1] + mapa.altura - margem;
    const plantas = malhasSub.get('sub_bosque') ?? [];
    const samambaias = malhasSub.get('samambaia') ?? [];
    // As pedras da beira de dentro e de perto do chunk, para vizinha nenhuma ter o mesmo desenho.
    let beiras: { grande: Disputa[]; media: Disputa[] } | undefined;
    const pedrasDaBeira = (grande: boolean): Disputa[] => {
      if (!beiras) {
        const M = 3 * PERTO_NA_BEIRA, l = decorDaMargemDoRelevo(x0 - M, z0 - M, x1 + M, z1 + M, mapa.semente).filter((d) => d.tipo === 'rocha' && d.escala >= PEDRA_MEDIA);
        const de = (g: boolean): Disputa[] => l.filter((d) => d.escala >= PEDRA_GRANDE === g).map(({ x, z }) => ({ x, z, vez: hash2(Math.floor(x * 16), Math.floor(z * 16), SAL_LIMO + 90) }));
        beiras = { grande: de(true), media: de(false) };
      }
      return beiras[grande ? 'grande' : 'media'];
    };
    for (const d of decorDaMargemDoRelevo(x0, z0, x1, z1, mapa.semente)) {
      if (crs.length && fundoDeCratera(crs, d.x, d.z)) continue;
      // MA3: na margem de pedra da montanha as pedras são as dela; aqui fica só o anel do olho d'água.
      if (d.tipo === 'rocha' && MONTANHA.ligada && opcoes.alturaChao) {
        const { margem: beira } = coberturaDaMontanha(d.x, d.z, mapa.semente, opcoes.alturaChao);
        if (beira && beira.comum < 0.5 && margemVivaDoRelevo(d.x, d.z, mapa.semente).nascente <= 0) continue;
      }
      // PT1b: a média e a grande são a rocha partida, com as miúdas em volta da grande; o seixo é o de sempre.
      if (d.tipo === 'rocha' && d.escala >= PEDRA_MEDIA && opcoes.alturaChao && asset.meshes[`${PREFIXO_PEDRA.calhau}_0`]) {
        const chao = opcoes.alturaChao, qx = Math.floor(d.x * 16), qz = Math.floor(d.z * 16), s = mapa.semente;
        const por = (forma: FormaPedra, x: number, z: number, escala: number, alto: number, giro: number, afunda: number, desenho: number, solta: boolean): void => {
          const rocha = rochaDaBeira(x, z, s), malha = `${PREFIXO_PEDRA[forma]}_${2 * desenho + rocha}`;
          itens.push({ tipo: 'rocha', malha, x, y: (solta ? pisoDaMiuda(chao, x, z) : chao(x, z)) - 0.02 - afunda, z, giro, escala: [escala, escala * alto, escala], cor: 1, sombra: escala > 0.15, margem: true, ...(solta ? { solta } : {}), tinta: tintaNaAgua(x, z, escala, s, rocha) });
          usadas.add(malha);
          contagens.rocha++;
          subBosque++;
        };
        const grande = d.escala >= PEDRA_GRANDE, todas = pedrasDaBeira(grande), ela = todas.find((o) => o.x === d.x && o.z === d.z)!, desenho = desenhoNaDisputa(ela, () => todas, grande ? PERTO_NA_BEIRA : 1, 2), forte = grande && (aguaDaPedra(d.x, d.z, d.escala, s)?.declive ?? 0) > 0.5 * CORRENTE_FORTE;
        por(!grande ? 'calhau' : forte ? 'lavada' : 'quebrada', d.x, d.z, d.escala, (0.8 + 0.25 * hash2(qx, qz, SAL_SUB_ESCALA)) * (grande ? ALTO_DO_DESENHO[desenho] : 0.8), d.giro, d.afundar, desenho, false);
        // As miúdas são da grande sozinha; o anel do olho d'água já é um grupo.
        if (grande && margemVivaDoRelevo(d.x, d.z, s).nascente <= 0 && todas.every((o) => o === ela || Math.hypot(o.x - d.x, o.z - d.z) > PERTO_NA_BEIRA)) for (const m of grupoDePedras(d.x, d.z, 0.75 * d.escala, s, chao, (q) => hash2(qx, qz, SAL_LIMO + 1 + q))) if (!crs.length || !fundoDeCratera(crs, m.x, m.z)) por('calhau', m.x, m.z, m.escala, m.alto, m.giro, m.afunda, m.desenho, true);
        continue;
      }
      const lista = d.tipo === 'rocha' ? rochas : d.tipo === 'planta' ? plantas : d.tipo === 'raiz' ? raizes : samambaias;
      if (!lista.length) continue;
      const qx = Math.floor(d.x * 16), qz = Math.floor(d.z * 16);
      const malha = lista[Math.floor(hash2(qx, qz, SAL_SUB_VARIANTE) * lista.length) % lista.length];
      const tipo: TipoFlora = d.tipo === 'rocha' ? 'rocha' : d.tipo === 'planta' ? 'sub_bosque' : d.tipo === 'raiz' ? 'raiz' : 'samambaia';
      // A pedra da beira é um pouco achatada (lavada pela água) e mais escura.
      const achata = d.tipo === 'rocha' ? 0.7 + 0.2 * hash2(qx, qz, SAL_SUB_ESCALA) : 1;
      // R2: a raiz segue a encosta do chão DESENHADO (a malha de 0,5 u deixa
      // a parede bem menos íngreme que a do relevo): estica para fora (+Z
      // local, para a água) até descer menos que ela, senão some enterrada.
      let estica = 1;
      let px = d.x, pz = d.z;
      if (d.tipo === 'raiz' && opcoes.alturaChao) {
        const ancora = ancoraDaRaiz(opcoes.alturaChao, d.x, d.z, d.giro, d.escala);
        if (!ancora) continue;
        [px, pz, estica] = ancora;
      }
      itens.push({
        tipo,
        malha,
        x: px,
        y: (opcoes.alturaChao ? opcoes.alturaChao(px, pz) : 0) - 0.02 - d.afundar,
        z: pz,
        giro: d.giro,
        escala: [d.escala, d.escala * achata, d.escala * estica],
        cor: d.tipo === 'rocha' ? 0.66 + 0.2 * hash2(qx, qz, SAL_SUB_COR) : 0.85 + 0.15 * hash2(qx, qz, SAL_SUB_COR),
        sombra: d.tipo !== 'raiz' && d.escala > 0.15,
        margem: true,
      });
      usadas.add(malha);
      contagens[tipo]++;
      subBosque++;
    }

    // RT8: a raiz à mostra na quina dos barrancos e das ravinas do relevo novo.
    if (RELEVO_NOVO.ligada && raizes.length && opcoes.alturaChao) {
      const chaoR = opcoes.alturaChao;
      const naMata = (x: number, z: number): boolean => mapa.biomas?.[Math.floor(z) - mapa.origem[1]]?.[Math.floor(x) - mapa.origem[0]] === 'floresta';
      for (const r of raizesDosBarrancos(x0, z0, x1, z1, mapa.semente, chaoR, naMata)) {
        if (crs.length && fundoDeCratera(crs, r.x, r.z)) continue;
        const qx = Math.floor(r.x * 16), qz = Math.floor(r.z * 16);
        const malha = raizes[Math.floor(hash2(qx, qz, SAL_SUB_VARIANTE) * raizes.length) % raizes.length];
        itens.push({
          tipo: 'raiz', malha, x: r.x, y: chaoR(r.x, r.z) - 0.01, z: r.z, giro: r.giro, inclina: [r.tomba, -r.dx, -r.dz],
          escala: [r.escala, r.escala, r.escala], cor: 0.85 + 0.15 * hash2(qx, qz, SAL_SUB_COR), sombra: false, margem: true,
        });
        usadas.add(malha);
        contagens.raiz++;
        subBosque++;
      }
    }

    // R6: troncos caídos na curva de fora (a malha do sub-bosque), da beira
    // para dentro do rio, a ponta de dentro afundando.
    const caidos = malhasSub.get('tronco_caido') ?? [];
    if (caidos.length && opcoes.alturaChao) {
      const chaoT = opcoes.alturaChao;
      for (const t of troncosNaCurva(x0, z0, x1, z1, mapa.semente, bordaEm, (x, z) => margemVivaDoRelevo(x, z, mapa.semente), chaoT)) {
        if (crs.length && fundoDeCratera(crs, t.x, t.z)) continue;
        const qx = Math.floor(t.x * 16), qz = Math.floor(t.z * 16);
        const forma = varianteNoBloco(caidos, Math.floor(t.x), Math.floor(t.z), VARIANTES_POR_BLOCO.tronco_caido);
        const malha = antigaDaEspecie(forma, t.x, t.z, vegetacao.arvores, 'margem', asset);
        // T1: a medida da versão (`ESCALA_CAIDO`); a ponta (a ~80% do
        // comprimento dela) desce até um pouco abaixo do nível do rio.
        const escala = t.escala * (ESCALA_CAIDO[forma] ?? 1);
        const queda = chaoT(t.x, t.z) - (t.nivel - 0.12);
        const angulo = Math.max(0.03, Math.min(0.35, Math.atan2(queda, 0.8 * (COMPRIMENTO_CAIDO[forma] ?? 3.7) * escala)));
        itens.push({
          tipo: 'tronco_caido', malha, x: t.x, y: chaoT(t.x, t.z) - 0.1, z: t.z,
          // O +X da malha aponta para dentro do rio.
          giro: Math.atan2(-t.dz, t.dx),
          escala: [escala, escala, escala],
          cor: 0.72 + 0.16 * hash2(qx, qz, SAL_SUB_COR),
          sombra: true, margem: true,
          inclina: [angulo, t.dx, t.dz],
          // R6: o tronco do rio é sempre antigo (o velho que a cheia deitou).
          caida: 'antiga',
        });
        usadas.add(malha);
        contagens.tronco_caido++;
        subBosque++;
      }
    }

    // N3: a vegetação da beira (malhas geradas no jogo, `sim/beira_malha`):
    // a taboa no raso parado (`sim/mapa/beira_plantas`). N3b: o junco, a
    // ciperácea e o nenúfar são cartões da grama (camada `beira`), não flora.
    const porEspecie: Record<string, string[]> = {
      taboa: malhasDoPrefixo(asset, `${PREFIXO_BEIRA}_Taboa`),
    };
    for (const p of plantasDaBeiraDoRelevo(x0, z0, x1, z1, mapa.semente)) {
      if (crs.length && fundoDeCratera(crs, p.x, p.z)) continue;
      const lista = porEspecie[p.tipo];
      if (!lista?.length) continue;
      const qx = Math.floor(p.x * 16), qz = Math.floor(p.z * 16);
      const malha = lista[Math.floor(hash2(qx, qz, SAL_SUB_VARIANTE) * lista.length) % lista.length];
      const chao = opcoes.alturaChao ? opcoes.alturaChao(p.x, p.z) : 0;
      // A taboa finca no chão (sob a água, no raso).
      const y = chao - 0.03;
      itens.push({
        tipo: 'beira',
        malha,
        x: p.x,
        y,
        z: p.z,
        giro: p.giro,
        escala: [p.escala, p.escala * (0.9 + 0.2 * hash2(qx, qz, SAL_SUB_ESCALA)), p.escala],
        cor: 0.86 + 0.14 * hash2(qx, qz, SAL_SUB_COR),
        sombra: false,
        margem: true,
      });
      usadas.add(malha);
      contagens.beira++;
      subBosque++;
    }
  }

  const malhas = [...usadas].sort();
  let triangulos = 0;
  for (const item of itens) {
    // B49b: a copa deitada conta a copa em pé da espécie (a malha que o jogo deita);
    // a antiga da espécie, por estimativa, a malha de antes da forma dela.
    const nomes = item.tipo === 'copa_caida' ? lerNomeDaCopaCaida(item.malha) : null;
    const tronco = item.tipo === 'tronco_caido' ? troncoDaRecente(item.malha) : null;
    const malha = asset.meshes[nomes?.copa ?? tronco ?? formaDaCaida(item.malha)];
    if (tronco) triangulos += trisDaTouceira();
    if (item.tipo === 'cova') triangulos += malhaDaCova().tri;
    triangulos += malha?.tri ?? (malha?.c ? malha.c.length / 3 : 0);
  }

  return { itens, arvores, subBosque, contagens, malhas, triangulos, frutos };
}

// --- plano em arrays tipados (Worker → thread principal) --------------------

/** As instâncias de uma malha com a mesma sombra: um `InstancedMesh` na thread principal. */
export interface GrupoFloraTipado {
  malha: string;
  /** O tipo do primeiro item (a malha é de um tipo só) e a sombra de todos eles. */
  tipo: TipoFlora;
  sombra: boolean;
  /** Primeira instância do grupo e quantas são, nos buffers do plano. */
  inicio: number;
  quantidade: number;
  /** FL1: quantas das últimas são da camada a mais do chão da mata (ausente = 0). */
  fl1?: number;
}

/**
 * O plano da flora pronto para virar `InstancedMesh`: grupos por malha em
 * ordem alfabética (dois quando ela tem itens com e sem sombra), as matrizes
 * (16 floats por instância, coluna a coluna) e a cor (RGB) de todas as
 * instâncias em sequência, mais os números do plano.
 */
export interface FloraTipada {
  grupos: GrupoFloraTipado[];
  matrizes: Float32Array;
  cores: Float32Array;
  /** L5: `aCurva` de cada instância (4 floats; zero = reta, e o que não é árvore). */
  curvas: Float32Array;
  /** Item 2: os frutos do plano (`sim/frutos`, PASSO_FRUTO floats cada). */
  frutos: Float32Array;
  /** PT1b: as pedras da água, fora dos grupos: uma malha só. */
  pedras?: PedrasFundidas;
  arvores: number;
  subBosque: number;
  contagens: Record<TipoFlora, number>;
  malhas: string[];
  triangulos: number;
}

/**
 * `Quaternion.setFromAxisAngle((0,1,0), giro)` seguido de `Matrix4.compose`,
 * com as mesmas operações na mesma ordem: o float sai igual ao do three.
 */
export function comporGiroY(
  out: Float32Array,
  i: number,
  px: number,
  py: number,
  pz: number,
  giro: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const meio = giro / 2;
  const s = Math.sin(meio);
  comporQuaternio(out, i, px, py, pz, 0 * s, 1 * s, 0 * s, Math.cos(meio), sx, sy, sz);
}

/**
 * R6: giro em Y e depois a inclinação de `angulo` rad para a direção
 * `(dx, dz)` (eixo horizontal `(dz, 0, −dx)`): q = q_inclina · q_giro.
 */
export function comporInclinado(
  out: Float32Array, i: number, px: number, py: number, pz: number, giro: number,
  angulo: number, dx: number, dz: number, sx: number, sy: number, sz: number,
): void {
  const sy0 = Math.sin(giro / 2), cy0 = Math.cos(giro / 2);
  const l = Math.hypot(dx, dz) || 1;
  const kx = dz / l, kz = -dx / l;
  const st = Math.sin(angulo / 2), ct = Math.cos(angulo / 2);
  const x = cy0 * kx * st - kz * st * sy0;
  const y = ct * sy0;
  const z = cy0 * kz * st + kx * st * sy0;
  const w = ct * cy0;
  comporQuaternio(out, i, px, py, pz, x, y, z, w, sx, sy, sz);
}

/** `Matrix4.compose` com o quatérnio (x, y, z, w), as mesmas operações do three. */
function comporQuaternio(
  out: Float32Array, i: number, px: number, py: number, pz: number,
  x: number, y: number, z: number, w: number, sx: number, sy: number, sz: number,
): void {
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const o = i * 16;
  out[o] = (1 - (yy + zz)) * sx;
  out[o + 1] = (xy + wz) * sx;
  out[o + 2] = (xz - wy) * sx;
  out[o + 3] = 0;
  out[o + 4] = (xy - wz) * sy;
  out[o + 5] = (1 - (xx + zz)) * sy;
  out[o + 6] = (yz + wx) * sy;
  out[o + 7] = 0;
  out[o + 8] = (xz + wy) * sz;
  out[o + 9] = (yz - wx) * sz;
  out[o + 10] = (1 - (xx + yy)) * sz;
  out[o + 11] = 0;
  out[o + 12] = px;
  out[o + 13] = py;
  out[o + 14] = pz;
  out[o + 15] = 1;
}

/** A matriz e a cor do item na posição `k` dos buffers. */
function comporItem(item: ItemFlora, matrizes: Float32Array, cores: Float32Array, k: number): void {
  const pende = item.inclina ?? item.assenta;
  if (pende) {
    const [a, dx, dz] = pende;
    comporInclinado(matrizes, k, item.x, item.y, item.z, item.giro, a, dx, dz, item.escala[0], item.escala[1], item.escala[2]);
  } else {
    comporGiroY(matrizes, k, item.x, item.y, item.z, item.giro, item.escala[0], item.escala[1], item.escala[2]);
  }
  for (let q = 0; q < 3; q++) cores[k * 3 + q] = item.cor * (item.tinta?.[q] ?? 1);
}

function pedrasNumaMalha(itens: readonly ItemFlora[]): PedrasFundidas {
  const matrizes = new Float32Array(itens.length * 16), tintas = new Float32Array(itens.length * 3);
  for (const [k, item] of itens.entries()) comporItem(item, matrizes, tintas, k);
  return fundirPedras(itens.map((i) => i.malha), matrizes, tintas);
}

/**
 * O plano em grupos por malha e sombra (a ordem do `montar`) e buffers tipados.
 * Na margem, a mesma pedra serve ao seixo sem sombra e à pedra grande com
 * sombra: são dois grupos, o que projeta antes.
 */
export function floraTipada(plano: PlanoFlora): FloraTipada {
  const porMalha = new Map<string, ItemFlora[]>();
  const daAgua: ItemFlora[] = [];
  for (const item of plano.itens) {
    if (seFunde(item.malha)) { daAgua.push(item); continue; }
    const lista = porMalha.get(item.malha);
    if (lista) lista.push(item);
    else porMalha.set(item.malha, [item]);
  }
  const n = plano.itens.length - daAgua.length;
  const matrizes = new Float32Array(n * 16);
  const cores = new Float32Array(n * 3);
  const curvas = new Float32Array(n * 4);
  const grupos: GrupoFloraTipado[] = [];
  let k = 0;
  const listas = [...porMalha.keys()].sort()
    .flatMap((malha) => [true, false].map((sombra) => porMalha.get(malha)!.filter((it) => it.sombra === sombra)))
    .filter((lista) => lista.length > 0);
  for (const todos of listas) {
    // FL1: as plantas da camada a mais no fim do grupo (a etapa do TESTE DE
    // GPU desenha só as de antes com `count`); sem elas, a ordem de sempre.
    const fl1 = todos.reduce((n, it) => n + (it.fl1 ? 1 : 0), 0);
    const lista = fl1 ? [...todos.filter((it) => !it.fl1), ...todos.filter((it) => it.fl1)] : todos;
    grupos.push({ malha: lista[0].malha, tipo: lista[0].tipo, sombra: lista[0].sombra, inicio: k, quantidade: lista.length, ...(fl1 ? { fl1 } : {}) });
    for (const item of lista) {
      comporItem(item, matrizes, cores, k);
      if (item.curva) curvas.set(item.curva, k * 4);
      k++;
    }
  }
  return {
    grupos,
    matrizes,
    cores,
    curvas,
    frutos: new Float32Array(plano.frutos),
    ...(daAgua.length ? { pedras: pedrasNumaMalha(daAgua) } : {}),
    arvores: plano.arvores,
    subBosque: plano.subBosque,
    contagens: { ...plano.contagens },
    malhas: plano.malhas.slice(),
    triangulos: plano.triangulos,
  };
}

// --- a flora de um chunk (as mesmas entradas na cena e no Worker) ------------

/**
 * O que o plano de um chunk recebe da janela: as árvores com tronco nele, os
 * POIs cuja clareira alcança a beira dele e as crateras que o tocam. A cena
 * (`mundo_chunks.criarChunk`) e o Worker chamam ESTA função, então o recorte é
 * o mesmo.
 */
export function entradaFloraDoChunk(
  cx: number,
  cz: number,
  tamanho: number,
  vegetacao: VegetacaoMapa,
): { vegetacao: VegetacaoMapa } {
  const x0 = cx * tamanho;
  const z0 = cz * tamanho;
  const dentro = (x: number, z: number): boolean =>
    Math.floor(x) >= x0 && Math.floor(x) < x0 + tamanho && Math.floor(z) >= z0 && Math.floor(z) < z0 + tamanho;
  const arvores = vegetacao.arvores.filter((a) => dentro(a.x, a.z));
  // A flora testa a clareira de QUALQUER POI perto (um POI do vizinho pode
  // cobrir a beira deste chunk): guarda os que alcançam o chunk.
  const poisPerto = vegetacao.pois.filter(
    (p) =>
      p.x + p.raio >= x0 - 1 &&
      p.x - p.raio <= x0 + tamanho + 1 &&
      p.z + p.raio >= z0 - 1 &&
      p.z - p.raio <= z0 + tamanho + 1,
  );
  return { vegetacao: { arvores, pois: poisPerto } };
}

/** R36: o recorte da vegetação que `recentesDaRegiao` lê para a grama de um chunk (a touceira do vizinho entra nele). */
export function vegetacaoEmVolta(cx: number, cz: number, tamanho: number, vegetacao: VegetacaoMapa, folga = 6): VegetacaoMapa {
  const perto = (p: { x: number; z: number }, r: number): boolean =>
    p.x + r >= cx * tamanho - folga && p.x - r <= (cx + 1) * tamanho + folga
    && p.z + r >= cz * tamanho - folga && p.z - r <= (cz + 1) * tamanho + folga;
  return { arvores: vegetacao.arvores.filter((a) => perto(a, 0)), pois: vegetacao.pois.filter((p) => perto(p, p.raio)) };
}

/** T6: as crateras que tocam o chunk (o fundo fica sem planta e com escombros). */
export function craterasDoChunk(cx: number, cz: number, tamanho: number, selos: readonly EdicaoRelevo[]): EdicaoRelevo[] {
  return crateras(selos).filter((e) => seloTocaArea(e, cx * tamanho, cz * tamanho, tamanho, tamanho));
}

/**
 * R2: quanto a raiz do barranco precisa esticar para fora (+Z local) para não
 * entrar no chão DESENHADO, que arredonda a quina da parede (quase plano logo
 * na borda, íngreme mais abaixo): para cada profundidade que a raiz alcança,
 * acha a distância para fora em que o chão já desceu tanto e pede que a raiz
 * esteja além dela. `Infinity` se o chão não desce o bastante em 1,2 u.
 */
export function esticaDaRaiz(
  alturaChao: (x: number, z: number) => number, x: number, z: number, giro: number, escala: number,
): number {
  const fx = Math.sin(giro), fz = Math.cos(giro);
  const h0 = alturaChao(x, z);
  let estica = 1;
  // Anda em passos de 2 cm e interpola o ponto exato em que o chão desceu
  // `desce` (o passo grosso, perto de profundidades de centímetros, inflava
  // o esticão).
  let fora = 0, quedaAntes = 0;
  for (const desce of [0.06, 0.12, 0.2, 0.3, 0.38].map((v) => v * escala)) {
    let queda = h0 - alturaChao(x + fx * fora, z + fz * fora);
    while (queda < desce) {
      quedaAntes = queda;
      fora += 0.02;
      if (fora > 1.2) return Infinity;
      queda = h0 - alturaChao(x + fx * fora, z + fz * fora);
    }
    const exato = fora - 0.02 * (queda - desce) / Math.max(1e-6, queda - quedaAntes);
    estica = Math.max(estica, (Math.max(0, exato) * RAIZ_DESCE_POR_SAIR) / desce);
  }
  return estica;
}

/**
 * R2: onde pendurar a raiz no chão DESENHADO, a partir do ponto `(x, z)` da
 * borda do relevo, olhando para a água (`giro`): o primeiro ponto, até 1,5 u
 * para fora, em que o chão desenhado já é parede (desce mais de `RAIZ_PAREDE`
 * por u) e a raiz desce junto dela esticando no máximo `RAIZ_ESTICA_MAX`
 * (`esticaDaRaiz`). `null` sem parede assim: a raiz não deita para fora
 * (ajuste do operador — na quina arredondada ela esticava até 4× e saía
 * comprida, quase na horizontal).
 */
export function ancoraDaRaiz(
  alturaChao: (x: number, z: number) => number, x: number, z: number, giro: number, escala: number,
): [number, number, number] | null {
  const fx = Math.sin(giro), fz = Math.cos(giro);
  for (let f = -0.3; f <= 1.5; f += 0.05) {
    const ax = x + fx * f, az = z + fz * f;
    if ((alturaChao(ax, az) - alturaChao(ax + fx * 0.1, az + fz * 0.1)) / 0.1 < RAIZ_PAREDE) continue;
    // No meio e nas laterais do tufo (os fios se espalham ~±8 cm em X local).
    let estica = 1;
    for (const lado of [-0.08, 0, 0.08]) {
      const lx = Math.cos(giro) * lado * escala, lz = -Math.sin(giro) * lado * escala;
      estica = Math.max(estica, esticaDaRaiz(alturaChao, ax + lx, az + lz, giro, escala));
    }
    if (estica <= RAIZ_ESTICA_MAX) return [ax, az, estica];
  }
  return null;
}
