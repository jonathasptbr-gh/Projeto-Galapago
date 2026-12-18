import * as THREE from 'three';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import type { EstadoClima } from './sim/clima';
import { ESTILO_PADRAO, type EstiloChao } from './estilo';
import { GLSL_ESTILO_CHAO, NOMES_ESTILO_CHAO, matiz, uniformsEstiloChao } from './estilo_chao';
import { BEIRA_COLUNAS, CARTAO_CONTORNO, mipsDaBeira, texturaBeira, texturaCartaoPintada } from './grama_textura';
import { lerFlor, lerGrama } from './sim/vegetacao';
import { misturaDeEstacao } from './sim/tempo';
import { PAR_ALTURA, PAR_DESLOCA, TOM_MOITA_MATA } from './sim/mapa/beira_plantas';
import { FAIXA_JUNCO, FLOATS_FAIXA } from './sim/mapa/abrigo_junco';
import { GLSL_PASSAGEM, PASSAGEM_AMOSTRAS, gruposDePassagemVazios } from './sim/passagem';
import { ABRE_TRILHA, DESLOCA_TRILHA, GLSL_TRILHA_BAIXA, GRAMA_ALTA } from './sim/trilha_baixa';
import { BRISAS_MAX, GLSL_VENTO_PORTE, PORTES, RAJADAS_MAX } from './sim/vento_porte';
import { GLSL_FLOR_VENTO } from './sim/flor_vento';
import { uFloresNoVento } from './flores_vento_view';
import { UNIFORME_SOPRO_BAIXO } from './flora_vento';
import { ALTURA, LARGURA } from './sim/natureza';
import { definirVolumeDeRecorte, volumeDeRecorte } from './recorte_chunks';
import {
  instanciarGrama,
  prepararCamposGrama,
  type CamposGrama,
  type GramaOpcoes,
  type LoteGrama,
} from './sim/grama_lote';
import {
  CARTAO_INCLINA,
  CERDA_ALTURA,
  CERDA_BASE,
  CERDA_CURVA,
  CERDA_LARGURA,
  CERDA_MEIO,
  CERDA_PONTA,
  EXTENSAO_POR_BALDE,
  LAMINAS_CERDA,
} from './sim/grama_caixas';
import { OTIM } from './otim';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import { compactarGeometria } from './atributos_compactos';
import { MEDIUMP_GRAMA, comMediumpNoFragmento } from './fragmento_mediump';
import { CHEIA_MAX } from './sim/chuva_agua';
import { PASSO_ESTILO, estilizarLote, mesmoEstilo, type ParamsEstiloGrama } from './sim/grama_estilo';

/**
 * GRAMA — a metade de desenho (fatia de 2026-11-29; gramado CHEIO em 2026-11-30).
 *
 * O operador viu 31,7 mil tufos de 4 lâminas e disse que ainda estava longe de
 * um gramado cheio: o chão aparecia entre as lâminas. A conta explica — quatro
 * lâminas de 7 cm de largura por célula somam ~0,6 camada de cobertura a 60° de
 * câmera, então quase metade do piso ficava à mostra. A resposta foram **duas
 * camadas**, em **três draw calls** (cartões, cerdas, flores):
 *
 * 1. **CARPETE** (`cartoes` no JSON): muitos tufos curtos e largos (1,05 × 0,34
 *    unidade) desenhados em cartões TEXTURIZADOS — 2 quadrados cruzados e
 *    inclinados (4 triângulos por instância, 8 vértices). A textura de 128×128
 *    é **gerada em código** (`grama_textura.ts`, LCG, sem asset e sem cache de
 *    URL no `sw.js`) e desenha 12 lâminas curvas, afiladas e de larguras e
 *    alturas diferentes: alfa com `alphaTest` 0,3, cantos transparentes,
 *    silhueta orgânica. É esta camada que FECHA o piso: medido no mapa real,
 *    são 20,5 cartões por célula e ~10 unidades² de cartão por unidade² de chão,
 *    com 43% de preenchimento cada — menos de 1% de chão à mostra, contra ~1
 *    unidade² de lâmina fina (0,6 de cobertura efetiva) de antes.
 * 2. **CERDAS** (`por_celula`): os tufos de lâminas de GEOMETRIA, agora curvas
 *    (2 segmentos, base larga, ponta fina, verga por lâmina) e em leque de 120°
 *    com giros, inclinações e alturas diferentes. São 9 triângulos por tufo (3
 *    lâminas × 3) e 15 vértices — é a camada que dá leitura 3D de perto.
 *
 * Custos que foram respeitados:
 *
 * - **Vértice manda, não triângulo.** Cada cartão gasta **UMA** amostra de
 *   splat (a base: `A` pegada, `R` neve, `G` umidade) porque são 8 vértices ×
 *   ~52 mil instâncias; as cerdas continuam com **três** (base + 2 do gradiente
 *   de `A`), que é o teto combinado, porque são a camada que abre caminho.
 * - **Nada de shader novo por camada**: as duas usam o mesmo
 *   `MeshLambertMaterial` patchado, com `customProgramCacheKey` próprio. O
 *   cartão soma a textura (`map`) e o `alphaTest` do three — sem `transparent`,
 *   então sem ordenação por quadro.
 * - **A normal é sempre para CIMA** (`vNormalCima` = cima em espaço de vista).
 *   Com `DoubleSide` o three invertia a normal nas faces de trás e metade dos
 *   cartões sairia escura (o hemisfério de baixo é marrom). Grama não tem
 *   verso: a lâmina é iluminada por cima dos dois lados.
 * - **Sombreamento artificial** (2026-11-30): a textura do cartão já traz o
 *   gradiente base→ponta e a beira escura (`grama_textura.ts`); o shader
 *   multiplica por cima um AO vertical, um AO por instância (hash da posição) e
 *   um escurecimento de contato no pé. A cerda mantém o gradiente que já tinha
 *   e ganha os mesmos três. Nada disso é o passe de sombra: é cor.
 *
 * O que o shader continua fazendo (e por quê):
 *
 * - **penteia o caminho**: a pegada `A` do splat INCLINA a cerda de leve (dobra
 *   pela base, sem encolher nem mover a base) para LONGE do caminho, ao longo
 *   do gradiente de `A`. Duas amostras a 0,35 unidade (−x e −z) dão
 *   a direção "para fora do caminho"; a direção nasce no MUNDO e vai para o
 *   espaço local pela rotação da instância (o mesmo truque do vento). O
 *   cartão inclina igual (o gradiente só é lido onde há pegada), e a normal
 *   acompanha a inclinação: a trilha lê pelo desenho e pela luz da grama
 *   penteada, e o chão continua coberto.
 * - **neve encurta e branqueia** (`R`), **umidade escurece** (`G`), **cor por
 *   estação** (`uGramaA`/`uGramaB` pelo hash da posição), **flores na
 *   primavera** (`uFlor`).
 * - **vento**: a mesma direção e força das árvores (`world.wind`), `uv.y^1.5`
 *   na cerda e `uv.y` no cartão (AC7; o quadrado só tem 0 e 1, então o
 *   cartão sempre verga em linha), para a base ficar parada.
 *
 * A máscara de grama (R8, 1 byte por célula) é compartilhada com o chão pelo
 * MESMO objeto de uniforme: `chao.uniforms.tMascaraGrama.value = <aqui>`. É ela
 * que impede a pisada de virar terra na grama (`chao_view.ts`), e é ela que
 * garante que nenhuma das duas camadas nasce em água, rocha ou areia.
 *
 * **Sombras de verdade** (2026-11-30): os dois meshes passam a RECEBER sombra
 * (`receiveShadow = true`), então o sol, as árvores, os objetos e a sombra de
 * nuvem (`comSombraDeNuvens`, encadeado ANTES deste patch) escurecem a grama.
 * `castShadow` continua `false`: grama fina não paga o passe de sombra (alfa,
 * 500 mil triângulos), e a sombra ENTRE lâminas é a artificial acima.
 */

/** Os uniforms que o chão publica (o mesmo objeto, não uma cópia). */
export type ChaoUniforms = Record<string, THREE.IUniform>;

/** As malhas de cada camada, uma por balde de 16×16 células (ver `BaldesGrama`). */
export interface CamadasGrama {
  cartoes: THREE.InstancedMesh[];
  tufos: THREE.InstancedMesh[];
  flores: THREE.InstancedMesh[];
  /** N3b: os cartões dos molhos de junco e ciperácea. */
  beira: THREE.InstancedMesh[];
}

export interface Grama {
  /**
   * Grupo com três subgrupos (`cartoes`, `tufos`, `flores`); cada um tem um
   * `InstancedMesh` por balde com instâncias (no lote do chunk, por trecho
   * contíguo do balde, L2.1), com a caixa do balde: a câmera descarta o que
   * está fora da tela (2026-12-03).
   */
  mesh: THREE.Object3D;
  /** As mesmas malhas do `mesh`, por camada, na ordem dos baldes. */
  camadas: CamadasGrama;
  /** R8 46×62 (ou o tamanho do mapa), Nearest, `flipY = false`. */
  mascara: THREE.DataTexture;
  /** Liga/desliga flor e troca a paleta da estação. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /**
   * Uniformes vivos. A cena (`mundo_chunks.ts`) religa `uVentoTime/uVentoDir/uVentoForca`
   * nos MESMOS objetos do vento das árvores: a grama balança junto com a copa.
   */
  uniforms: Record<string, THREE.IUniform>;
  /** Quantos tufos de cerda foram semeados (orçamento/relatório). */
  tufos: number;
  /** Quantos cartões do carpete foram semeados (orçamento/relatório). */
  cartoes: number;
  /** Quantas flores foram semeadas. */
  flores: number;
  /**
   * Solta geometrias, materiais, texturas e a máscara desta janela. A
   * pré-construção mantém DUAS janelas vivas (a atual e a próxima) e descarta
   * a antiga depois da troca; nada aqui é compartilhado entre janelas.
   */
  dispose(): void;
}

/**
 * Folga (unidades) da esfera de cada balde: a instância nasce até 0,6 célula
 * fora da sua célula (franja), o cartão tem meia largura de até ~0,7 e o
 * vento/pegada deslocam a ponta — 1,5 cobre tudo com sobra.
 */
const FOLGA_BALDE = 1.5;
/**
 * Altura máxima de uma instância acima do plantio (cartão alto + inclinação;
 * CB2: o fio de 0,52 u × 2,2 rente à água; N3b: o junco até 1,45 × 1,2 da
 * escala do molho ≈ 1,75 u).
 */
const ALTURA_MAX_INSTANCIA = 1.8;
const _caixaGrama = new THREE.Box3();
const _corPara = new THREE.Vector3();

/**
 * D-L5: a grama lê a sombra do sol com UMA amostra (o `texture` de um
 * `sampler2DShadow` já compara 2×2 texels com filtro), não as 5 do disco de
 * Vogel do PCF do three. É o material com mais fragmentos por pixel (14–24
 * camadas de cartão, todas sombreadas por causa do `discard`); a borda da
 * sombra fica 1 texel mais dura, escondida no ruído das lâminas. O chão, os
 * troncos e as copas seguem com as 5. Sem a âncora (outra versão do three),
 * fica o trecho original. O trecho mora em `sombra_amostras` (o AC14 o mede
 * na copa T3).
 */

/** Hash GLSL 2D (o mesmo de `chao_view.ts`/`folhagem_view.ts`). */
const HASH_GLSL = `float hashGrama(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}`;

/**
 * Precisão do jitter em unidade de mundo que o gradiente de `A` enxerga. É uma
 * constante de shader (menos um uniform): 0,35 unidade é meia célula, perto o
 * bastante para a borda do caminho e longe o bastante para o gradiente não
 * virar ruído de texel.
 */
const PASSO_FORA = 0.35;

/**
 * A7c (operador, 2026-12-12): a pegada INCLINA a cerda em vez de encolhê-la.
 * Operador, 2026-12-13: a A7c deitava 1,35 rad, afastava a cerda 0,3 u e
 * amassava o cartão — a trilha saía com grama 3–4× mais longa e um corredor de
 * chão à vista. O "comprimento mantido" não valia: a instância escala só a
 * altura (0,18–0,52 u), então a ponta andava ~1 u de lado (2–5× a lâmina); a
 * câmera inclinada, que mostra a lâmina deitada inteira e a de pé encurtada,
 * piorava. Agora é uma inclinação SUAVE em unidade de mundo, sem afastar a
 * base, na cerda e no cartão: ângulo máximo na ponta em radianos (~34°); na
 * base é 55% disto (~19°). As lâminas da borda inclinam para fora do eixo do
 * caminho e as do miolo para o lado que o plantio sorteou: a trilha é o
 * desenho da grama penteada (e a luz nela, `BRILHO_TRILHA`), e o chão
 * continua coberto.
 *
 * V3 (operador, 2026-12-14): o giro da lâmina pela pegada era "travado"; a
 * grama baixa agora abre como a alta (a passagem do V1) e a pegada só segura
 * o caminho aberto o mesmo tempo — `sim/trilha_baixa` (de onde vêm
 * `DOBRA_TRILHA`, `ABRE_TRILHA`, `DESLOCA_TRILHA` e `GRAMA_ALTA`).
 */
/**
 * Quanto a normal acompanha a inclinação da trilha (× o ângulo da ponta, ver
 * `NORMAL_PENTEADA`): 0,8 com a dobra máxima deita a normal ~26°. Calibrado
 * por captura: 0,6 sumia no zoom padrão, 1,0 lia como sombra escura.
 */
const BRILHO_TRILHA = 0.8;
/**
 * A7b (operador, 2026-12-12): a trilha da criatura na grama bem mais forte. A
 * pegada `A` do splat abre a grama baixa por esta rampa (`ABRE_TRILHA`) — uma
 * passada (A ≈ 0,2–0,4) já segura a trilha inteira. Só desenho: o splat, a
 * pisada e a regra da neve não mudam.
 */
const ABRE_GLSL = `smoothstep(${ABRE_TRILHA[0].toFixed(2)}, ${ABRE_TRILHA[1].toFixed(2)}, `;

/**
 * B16 (lote L8, 2026-12-14): `DESLOCA_TRILHA` é o teto do quanto a ponta da
 * grama baixa anda de lado na trilha, em unidade de MUNDO, e `GRAMA_ALTA` a
 * altura (u) em que a grama vira "alta" (só abre na passagem e volta, sem a
 * pegada segurar). O campo vai até ~0,42 u; o capim da beira (CB2) passa de
 * 0,9 u rente à água. Os dois moram em `sim/trilha_baixa`.
 */
export { DESLOCA_TRILHA, GRAMA_ALTA };
/**
 * V1/B16: quanto a ponta abre (u de mundo) quando o animal passa, por porte.
 * O arbusto é firme; o junco, o mais alto, abre mais.
 */
export const ABRE_PASSAGEM = { capim: 0.24, junco: 0.32, ciperacea: 0.28, arbusto: 0.14 } as const;

/** Número para o GLSL, com três casas. */
const f3 = (n: number): string => n.toFixed(3);

/**
 * Funções comuns aos três shaders da grama (cartão, cerda, beira): o vento por
 * porte (`sim/vento_porte`), a passagem do animal (`sim/passagem`) e a volta
 * de um deslocamento de MUNDO para o espaço local da instância (matriz de
 * rotação × escala: colunas ortogonais).
 */
const GLSL_COMUM = `${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_TRILHA_BAIXA}
vec2 paraLocalXZ(mat3 r, vec2 w) {
  vec3 m = vec3(w.x, 0.0, w.y);
  return vec2(dot(r[0], m) / max(dot(r[0], r[0]), 1e-6), dot(r[2], m) / max(dot(r[2], r[2]), 1e-6));
}
`;

// --- geometria --------------------------------------------------------------

// As constantes da forma (leque da cerda e inclinação do cartão) moram em
// `sim/grama_caixas`: o Worker mede com elas o alcance real de cada balde (C7).

/**
 * As cerdas: `LAMINAS_CERDA` lâminas CURVAS em leque. Cada lâmina tem duas
 * linhas (base e meio) e a ponta — 5 vértices e 3 triângulos —, com base larga,
 * meio estreito, ponta num ponto deslocado pela verga. A normal é (0,1,0) (a
 * normal de verdade é imposta no fragmento, ver `NORMAL_CIMA`), e `uv.y` vai de
 * 0 na base a 1 na ponta: é ele que o vento, a neve e o gradiente de cor leem.
 *
 * A geometria já nasce em unidade de MUNDO na largura (`largura`) e em 1 na
 * altura: a matriz da instância leva só a rotação, a escala do tufo e a altura.
 * Assim o deslocamento que o shader soma em `transformed.xz` é lido em unidade
 * de mundo (a escala x/z da instância é ~1), e não em fração de lâmina.
 */
export function geometriaCerdas(largura: number): THREE.BufferGeometry {
  const meiaBase = Math.max(0.008, largura) * 0.5;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const lado: number[] = [];
  for (let i = 0; i < LAMINAS_CERDA; i++) {
    const h = CERDA_ALTURA[i];
    const meia = meiaBase * CERDA_LARGURA[i];
    const [px, pz] = CERDA_PONTA[i];
    const [bx, bz] = CERDA_BASE[i];
    // Cada lâmina vira o seu plano: giro de 120° + um degrau, para o leque não
    // ficar perfeitamente simétrico.
    const yaw = (i * Math.PI * 2) / LAMINAS_CERDA + 0.22 * (i - 1);
    const ux = Math.cos(yaw);
    const uz = Math.sin(yaw);
    const meioX = bx + px * CERDA_CURVA;
    const meioZ = bz + pz * CERDA_CURVA;
    const meiaMeio = meia * 0.62;
    // Seis vértices por lâmina, sempre no mesmo bloco: os índices saem de
    // `indiceDasCerdas`. Base esquerda, base direita, meio esquerdo, meio
    // direito e a ponta DUAS vezes no mesmo ponto (AC3: com a espessura mínima
    // as duas se abrem até 1 px na tela; sem ela, só a primeira é usada).
    const pts: [number, number, number][] = [
      [bx - meia * ux, 0, bz - meia * uz],
      [bx + meia * ux, 0, bz + meia * uz],
      [meioX - meiaMeio * ux, CERDA_MEIO * h, meioZ - meiaMeio * uz],
      [meioX + meiaMeio * ux, CERDA_MEIO * h, meioZ + meiaMeio * uz],
      [bx + px, h, bz + pz],
      [bx + px, h, bz + pz],
    ];
    for (const v of pts) {
      pos.push(v[0], v[1], v[2]);
      nor.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 0, CERDA_MEIO, 1, CERDA_MEIO, 0, 1, 1, 1);
    // AC3: o meio-lado da linha (para a direita), igual nos dois vértices dela.
    // Na ponta, largura ~0 (só dá o lado da lâmina à conta do shader).
    lado.push(meia * ux, 0, meia * uz, meia * ux, 0, meia * uz);
    lado.push(meiaMeio * ux, 0, meiaMeio * uz, meiaMeio * ux, 0, meiaMeio * uz);
    lado.push(PONTA_LADO * ux, 0, PONTA_LADO * uz, PONTA_LADO * ux, 0, PONTA_LADO * uz);
  }
  const idx = indiceDasCerdas(OTIM.laminaMinima);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute(ATRIBUTO_LADO, new THREE.Float32BufferAttribute(lado, 3));
  g.setIndex(idx);
  return g;
}

/** O meio-lado (unidade local) dos dois vértices da ponta: só dá a direção. */
const PONTA_LADO = 1e-4;
/** Vértices por lâmina da cerda (`geometriaCerdas`). */
export const VERTICES_LAMINA = 6;

/**
 * O índice das cerdas: o quadrado base→meio e, do meio à ponta, o triângulo
 * de sempre (meio esquerdo, 1ª ponta, meio direito). Com a espessura mínima
 * (AC3) entra um segundo (1ª ponta, 2ª ponta, meio direito), que a ponta
 * aberta no shader transforma em quadrado de 1 px; sem ela, o terceiro
 * triângulo é degenerado na 1ª ponta (a 2ª nem é lida: o custo de vértice e a
 * imagem são os de antes). O comprimento é o mesmo nos dois casos.
 */
export function indiceDasCerdas(comPonta: boolean): number[] {
  const idx: number[] = [];
  for (let i = 0; i < LAMINAS_CERDA; i++) {
    const b = i * VERTICES_LAMINA;
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 4, b + 3);
    if (comPonta) idx.push(b + 4, b + 5, b + 3);
    else idx.push(b + 4, b + 4, b + 4);
  }
  return idx;
}

/** Troca, no lugar, o índice da geometria das cerdas (o mesmo buffer em todas as malhas). */
export function trocarPontaDasCerdas(geo: THREE.BufferGeometry, comPonta: boolean): void {
  const indice = geo.index;
  if (!indice) return;
  const novo = indiceDasCerdas(comPonta);
  let mudou = false;
  for (let k = 0; k < novo.length; k++) {
    if (indice.getX(k) !== novo[k]) {
      indice.setX(k, novo[k]);
      mudou = true;
    }
  }
  if (mudou) indice.needsUpdate = true;
}

/**
 * O cartão do carpete: DOIS quadrados cruzados (90°) e inclinados ao contrário
 * (`CARTAO_INCLINA`), em geometria UNITÁRIA — a matriz da instância leva a
 * largura e a altura da célula. 8 vértices e 4 triângulos.
 *
 * Inclinar é o que faz o cartão cobrir o chão visto de cima: um quadrado
 * vertical apresenta 0,50 da sua área à câmera de 60° (|d·n| entre a direção de
 * vista e a normal horizontal); deitado 18° para o lado da câmera, apresenta
 * 0,75 — 1,5× mais. Os dois inclinados ao contrário (um para −z, outro para +x)
 * e o giro sorteado por instância espalham essa cobertura em todas as direções.
 *
 * AC7: depois dos 8 vértices do quadrado vêm os do CONTORNO (`CARTAO_CONTORNO`,
 * o polígono que cobre todo alfa acima do corte em todos os mips de uso) nos
 * dois planos, pela mesma conta (posição afim no uv do quadrado). O índice tem
 * as duas formas, uma atrás da outra; `comCartaoAjustado` escolhe a faixa de
 * desenho (`INDICES_CARTAO` cada) pela chave `OTIM.cartaoAjustado`, sem subir
 * nada à GPU. Desligada, o desenho é o de antes, vértice por vértice.
 */
export const INDICES_CARTAO = 12;
export function geometriaCartao(contorno: readonly (readonly [number, number])[] = CARTAO_CONTORNO): THREE.BufferGeometry {
  const c = Math.cos(CARTAO_INCLINA);
  const s = Math.sin(CARTAO_INCLINA);
  const m = 0.5;
  const pos = [
    // Quadrado A: largura em X, o topo verga para −Z.
    -m, 0, 0, m, 0, 0, m, c, -s, -m, c, -s,
    // Quadrado B: largura em Z, o topo verga para +X.
    0, 0, -m, 0, 0, m, s, c, m, s, c, -m,
  ];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  const indice = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  // AC7: o contorno em cada plano (A: (u − m, v·c, −v·s); B: (v·s, v·c, u − m)),
  // em leque (o polígono é convexo e anti-horário no uv, como o quadrado).
  const n = contorno.length;
  for (const plano of [0, 1]) {
    const base = 8 + plano * n;
    for (const [u, v] of contorno) {
      if (plano === 0) pos.push(u - m, v * c, -v * s);
      else pos.push(v * s, v * c, u - m);
      uv.push(u, v);
    }
    for (let i = 1; i + 1 < n; i++) indice.push(base, base + i, base + i + 1);
  }
  if (indice.length !== 2 * INDICES_CARTAO) throw new Error('geometriaCartao: o contorno precisa de 4 vértices (2 triângulos por plano)');
  const nor: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) nor.push(0, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indice);
  g.setDrawRange(OTIM.cartaoAjustado ? INDICES_CARTAO : 0, INDICES_CARTAO);
  return g;
}

/**
 * AC7: a faixa de desenho do cartão segue `OTIM.cartaoAjustado` a cada
 * desenho (no `onBeforeRender` do material, antes do three ler o
 * `drawRange`): o quadrado (índices 0..11) ou o contorno (12..23). Vale para
 * o cartão e para a gêmea do pré-passe (a mesma geometria: as duas formas
 * dão a mesma profundidade só se as duas desenham a mesma).
 */
export function comCartaoAjustado(mat: THREE.Material): void {
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    const geo = args[3] as THREE.BufferGeometry | null;
    if (geo?.drawRange) {
      geo.drawRange.start = OTIM.cartaoAjustado ? INDICES_CARTAO : 0;
      geo.drawRange.count = INDICES_CARTAO;
    }
    anterior.apply(this, args);
  };
}

/**
 * A flor: um cabinho fino (quadrado vertical de y=0 a 0,99), um quadrado
 * vertical na ponta (y=1,02 a 1,36: a flor vista de lado) e, R17, um cartão
 * deitado em y=1,4 com as cinco pétalas e o miolo recortados no fragmento —
 * 6 triângulos, como as duas pétalas cruzadas de antes. A geometria é medida em
 * "unidades de tamanho" (1 = `tamanho` do JSON), então a matriz da instância
 * carrega só `tamanho · escala`.
 *
 * `vHaste` sai do `position.y` no shader (não de um atributo novo): cabinho
 * verde, pétala com a cor sorteada; `vFlorCartao` também (y ≥ 1,39), e o
 * `uv` só vale no cartão.
 */
export function geometriaFlor(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number],
    uv: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]]
  ) => {
    const vs = [a, b, c, a, c, d];
    const us = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
    for (const v of vs) pos.push(v[0], v[1], v[2]);
    for (let k = 0; k < 6; k++) nor.push(n[0], n[1], n[2]);
    for (const u of us) uvs.push(u[0], u[1]);
  };
  const haste = 0.012;
  // Cabinho (plano XY).
  quad([-haste, 0, 0], [haste, 0, 0], [haste, 0.99, 0], [-haste, 0.99, 0], [0, 1, 0]);
  // A flor de lado (plano XY), sob o cartão.
  const r = 0.2;
  quad([-r, 1.02, 0], [r, 1.02, 0], [r, 1.36, 0], [-r, 1.36, 0], [0, 1, 0]);
  // R17: o cartão deitado (plano XZ) com as pétalas e o miolo.
  const c = 0.34;
  quad([-c, 1.4, -c], [c, 1.4, -c], [c, 1.4, c], [-c, 1.4, c], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// --- normal para cima -------------------------------------------------------

/**
 * A normal da grama é sempre para CIMA, nos dois lados. O `MeshLambertMaterial`
 * é `DoubleSide` (a lâmina aparece por trás), e com `DOUBLE_SIDED` o three
 * multiplica `normal` por `faceDirection` (`gl_FrontFacing ? 1 : -1`): metade
 * dos cartões ficaria com a normal para BAIXO e seria iluminada pelo hemisfério
 * marrom do chão — cartão escuro no meio do gramado. `vNormalCima` é a direção
 * de cima levada para o espaço de VISTA no vértice (o mesmo valor para toda a
 * grama), e o fragmento a impõe depois do `normal_fragment_begin`.
 */
const NORMAL_CIMA = `#include <normal_fragment_begin>
      normal = normalize(vNormalCima);`;

const NORMAL_CIMA_VERTICE = `vNormalCima = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`;

/**
 * Na trilha a normal "de cima" acompanha a inclinação da lâmina (`dir` em
 * MUNDO, `ang` o ângulo da ponta): o lado penteado para o sol clareia e o
 * outro escurece, como o rastro num gramado. É isso que lê a trilha de longe,
 * onde 20–35° de inclinação quase não mudam o desenho. Fora da pegada
 * `ang` = 0 e a normal é a mesma de sempre.
 */
const NORMAL_PENTEADA = (dir: string, ang: string): string =>
  `vNormalCima = normalize(vNormalCima + (viewMatrix * vec4(${dir}, 0.0)).xyz * (${BRILHO_TRILHA.toFixed(2)} * ${ang}));`;

// --- N3b: cartões da beira (junco e ciperácea) ------------------------------

/**
 * Dois quadrados VERTICAIS cruzados (4 triângulos), base em y = 0 e topo em
 * y = 1, largura 1 em x e em z: a matriz da instância dá a largura e a altura
 * do cartão (`grama_lote`, camada `beira`). Sem inclinação: o junco é ereto.
 */
export function geometriaBeira(): THREE.BufferGeometry {
  const m = 0.5;
  const pos = [-m, 0, 0, m, 0, 0, m, 1, 0, -m, 1, 0, 0, 0, -m, 0, 0, m, 0, 1, m, 0, 1, -m];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  const nor: number[] = [];
  for (let i = 0; i < 8; i++) nor.push(0, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

/** FL1c: o uniforme que tira a moita da mata do desenho (só a etapa do TESTE DE GPU o liga). */
export const SEM_MOITA_MATA: { value: number } = { value: 0 };

/** Quanto o junco e a ciperácea secam (mistura para palha) por estação. */
const BEIRA_SECURA = [0, 0.06, 0.4, 0.62];

const BEIRA_VERTICE_DECL = `uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uCartaoVento;
uniform float uBeiraCheia;
uniform float uSemMoitaMata;
varying float vBeiraTom;
varying float vBeiraY;
varying float vBeiraLado;
varying float vBeiraJunco;
varying vec3 vNormalCima;
${GLSL_COMUM}`;

/**
 * O `instanceColor` (que o three liga sozinho com `USE_INSTANCING_COLOR`)
 * carrega o tipo do cartão (a coluna do atlas) e o tom; a coluna desloca o
 * `vMapUv` (o `uv_vertex` já rodou). O vento verga o topo (`uv.y²`) na
 * direção do vento, com um vaivém por instância.
 *
 * PLANOS (tipos 2 a 5: nenúfar, agrião e folhas da R6; e a copa do arbusto,
 * `instanceColor.b` = 1, que não sobe com a cheia): o mesmo cartão cruzado, deitado — o quadrado em x vira
 * o plano xz (o `uv.y` vai para o z) e o quadrado em z colapsa num ponto
 * (2 triângulos degenerados, que a GPU descarta). Sem vento; sobe com a cheia
 * (`uBeiraCheia` = `Agua.sobeCheia`, a mesma subida de todo rio e lago fixo:
 * a matriz do nenúfar tem altura 1, então a subida é em unidades de mundo) e
 * balança 4 mm, para não ficar sob a lâmina da cheia.
 */
const BEIRA_VERTICE_CODIGO = `#include <begin_vertex>
      float beiraCol = 0.0;
      float beiraTampa = 0.0;
      vBeiraTom = 0.5;
      #ifdef USE_INSTANCING_COLOR
        beiraCol = instanceColor.r;
        vBeiraTom = instanceColor.g;
        beiraTampa = instanceColor.b;
      #endif
      // FL1c: a moita da mata leva o tom + ${TOM_MOITA_MATA} (beira_plantas.TOM_MOITA_MATA).
      float beiraMata = step(${(TOM_MOITA_MATA - 0.5).toFixed(1)}, vBeiraTom);
      vBeiraTom -= ${TOM_MOITA_MATA.toFixed(1)} * beiraMata;
      // L7: no junco (coluna 0) o canal b é o segundo plano do molho (codificado).
      float beiraPar = 0.0;
      if (beiraCol < 0.5) {
        beiraPar = beiraTampa;
        beiraTampa = 0.0;
      }
      vBeiraLado = 1.0;
      vBeiraJunco = beiraCol < 0.5 ? 1.0 : 0.0;
      #ifdef USE_MAP
        vMapUv.x = (vMapUv.x + beiraCol) * ${(1 / BEIRA_COLUNAS).toFixed(6)};
        // A copa do arbusto: o desenho sem o pé (os galhos da base).
        vMapUv.y = mix(vMapUv.y, 0.22 + 0.78 * vMapUv.y, step(0.5, beiraTampa));
      #endif
      float beiraPlano = max(step(1.5, beiraCol) * step(beiraCol, 5.5), step(0.5, beiraTampa));
      vBeiraY = uv.y;
      vec3 beiraBase = vec3(0.0);
      mat3 beiraRot = mat3(1.0);
      #ifdef USE_INSTANCING
        beiraBase = instanceMatrix[3].xyz;
        beiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      // V1: o vento e a passagem do animal, em unidade de MUNDO, por porte
      // (junco, ciperácea, arbusto: sim/vento_porte e sim/passagem).
      vec3 beiraBaseMundo = (modelMatrix * vec4(beiraBase, 1.0)).xyz;
      float beiraFase = beiraBase.x * 0.5 + beiraBase.z * 0.37;
      float beiraArbusto = step(5.5, beiraCol);
      float beiraFlex = beiraCol < 0.5 ? ${f3(PORTES.junco.flexivel)} : mix(${f3(PORTES.ciperacea.flexivel)}, ${f3(PORTES.arbusto.flexivel)}, beiraArbusto);
      float beiraTeto = beiraCol < 0.5 ? ${f3(PORTES.junco.teto)} : mix(${f3(PORTES.ciperacea.teto)}, ${f3(PORTES.arbusto.teto)}, beiraArbusto);
      float beiraRitmo = beiraCol < 0.5 ? ${f3(PORTES.junco.ritmo)} : mix(${f3(PORTES.ciperacea.ritmo)}, ${f3(PORTES.arbusto.ritmo)}, beiraArbusto);
      float beiraAbre = beiraCol < 0.5 ? ${f3(ABRE_PASSAGEM.junco)} : mix(${f3(ABRE_PASSAGEM.ciperacea)}, ${f3(ABRE_PASSAGEM.arbusto)}, beiraArbusto);
      // A copa deitada do arbusto anda com o topo dos painéis (~1 u, a 60%).
      float beiraAltura = beiraTampa > 0.5 ? 1.0 : max(length(beiraRot[1]), 0.05);
      float beiraPeso = beiraTampa > 0.5 ? 0.6 : pow(uv.y, 1.5);
      float beiraVento = clamp(beiraFlex * beiraAltura * ventoPorte(beiraBaseMundo.xz, beiraFase, beiraRitmo / sqrt(beiraAltura), beiraAltura), -beiraTeto, beiraTeto);
      // B38: o sopro do bote (sim/sopro), radial a partir da linha do bote.
      vec2 beiraEmpurra = uVentoDir * beiraVento + soproPonta(beiraBaseMundo.xz, beiraAltura);
      if (beiraPlano > 0.5) {
        transformed = abs(position.x) < 0.01 ? vec3(0.0) : vec3(position.x, 0.0, 0.5 - position.y);
        transformed.y += (1.0 - step(0.5, beiraTampa)) * (uBeiraCheia + 0.004 * sin(uVentoTime * 0.8 + beiraBase.x * 0.9 + beiraBase.z * 0.6));
        if (beiraTampa > 0.5) {
          vec3 beiraRepousoCopa = (modelMatrix * vec4(beiraBase + beiraRot * transformed, 1.0)).xyz;
          beiraEmpurra += passagemEm(beiraRepousoCopa.xz) * beiraAbre;
          transformed += inverse(beiraRot) * vec3(beiraEmpurra.x, 0.0, beiraEmpurra.y) * beiraPeso;
        }
      } else {
        // L7 (B15): o junco não é um par em X — o segundo quadrado é outro
        // plano do molho, com o deslocamento, o eixo e a altura decodificados
        // do canal b (beira_plantas.planoDoPar; altura 0: a instância tem um
        // plano só e o quadrado colapsa num ponto).
        vec3 beiraNormal = vec3(0.0, 0.0, 1.0);
        if (beiraCol < 0.5 && abs(position.x) < 0.01) {
          float parK = floor(beiraPar + 0.5) - 1.0;
          float parX = mod(parK, 32.0); parK = floor(parK / 32.0 + 0.001);
          float parZ = mod(parK, 32.0); parK = floor(parK / 32.0 + 0.001);
          float parA = mod(parK, 64.0) * ${((2 * Math.PI) / 64).toFixed(7)};
          float parH = floor(parK / 64.0 + 0.001);
          vec2 parL = vec2(parX, parZ) * ${((2 * PAR_DESLOCA) / 31).toFixed(7)} - ${PAR_DESLOCA.toFixed(4)};
          float parAlt = parH < 0.5 ? 0.0 : ${PAR_ALTURA[0].toFixed(4)} + (parH - 1.0) * ${((PAR_ALTURA[1] - PAR_ALTURA[0]) / 30).toFixed(7)};
          transformed = parAlt > 0.0
            ? vec3(parL.x + position.z * cos(parA), position.y * parAlt, parL.y + position.z * sin(parA))
            : vec3(0.0);
          beiraNormal = vec3(-sin(parA), 0.0, cos(parA));
        }
        // A passagem: cada vértice no próprio ponto (dobra por contato). O
        // junco pende e tem o pé cisalhado: a volta ao local é pela inversa.
        vec3 beiraRepouso = (modelMatrix * vec4(beiraBase + beiraRot * transformed, 1.0)).xyz;
        beiraEmpurra += passagemEm(beiraRepouso.xz) * beiraAbre;
        transformed += inverse(beiraRot) * vec3(beiraEmpurra.x, 0.0, beiraEmpurra.y) * beiraPeso;
        // Visto de lado o cartão vira uma risca: o fragmento o apaga aos
        // poucos (vBeiraLado, o cosseno entre a normal e a vista).
        if (beiraCol < 0.5) {
          #ifdef USE_INSTANCING
            vec4 beiraMundo = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
            vec3 beiraN = normalize((modelMatrix * instanceMatrix * vec4(beiraNormal, 0.0)).xyz);
          #else
            vec4 beiraMundo = modelMatrix * vec4(transformed, 1.0);
            vec3 beiraN = normalize((modelMatrix * vec4(beiraNormal, 0.0)).xyz);
          #endif
          vBeiraLado = abs(dot(beiraN, normalize(cameraPosition - beiraMundo.xyz)));
        }
      }
      // FL1c: a etapa do TESTE DE GPU tira a moita da mata (triângulos degenerados: a GPU descarta).
      if (beiraMata * uSemMoitaMata > 0.5) transformed = vec3(0.0);
      ${NORMAL_CIMA_VERTICE}`;

/**
 * B2 (lote L2): quanto o cartão que boia vem para a frente da lâmina, em
 * unidades de mundo ao longo do raio da câmera. A lâmina não é um plano fixo
 * (a casca de lama e a folga sobem a água até ~3 cm, a água da grade na cheia
 * sobe e desce com a simulação, a treliça interpola o nível do rio): sem isto
 * ela cortava o nenúfar, o agrião e as folhas. Mover o vértice ao longo do
 * raio não muda onde ele cai na tela, só a profundidade; a lâmina
 * (transparente, desenhada depois) perde o teste de profundidade sobre o
 * cartão até `BOIA_VIES` × o seno da inclinação da câmera de altura.
 */
export const BOIA_VIES = 0.15;

/**
 * B6 (lote L3): alfa que o cartão que boia grava na cena — o mesmo do leito
 * (`terreno_relevo_view.ALFA_LEITO`): a lâmina não o reflete. A tela final
 * não usa o alfa (a composição sai com alfa 1).
 */
export const ALFA_BOIA = 0.25;

/** B2: liga o `BOIA_VIES` nos cartões planos que boiam (não na copa do arbusto); B6: tira o reflexo deles. */
function comBoiaSobreALamina(mat: THREE.Material): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.vertexShader = 'varying float vBeiraBoia;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vBeiraBoia = beiraPlano > 0.5 && beiraTampa < 0.5 ? 1.0 : 0.0;
      if (beiraPlano > 0.5 && beiraTampa < 0.5) {
        float boiaDist = length(mvPosition.xyz);
        mvPosition.xyz *= max(0.0, 1.0 - ${BOIA_VIES.toFixed(3)} / max(boiaDist, 0.001));
        gl_Position = projectionMatrix * mvPosition;
      }`,
    );
    // B6 (lote L3): o que boia grava no alfa da cena a marca do leito: o
    // reflexo por tela (A3) só aceita acerto com alfa > 0,5, então o cartão
    // rente à lâmina não vira reflexo (não há espaço entre ele e a água).
    shader.fragmentShader = 'varying float vBeiraBoia;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      if (vBeiraBoia > 0.5) gl_FragColor.a = ${ALFA_BOIA.toFixed(2)};`,
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|boia`;
}

const BEIRA_FRAGMENTO_DECL = `uniform float uBeiraSecura;
varying float vBeiraTom;
varying float vBeiraY;
varying float vBeiraLado;
varying float vBeiraJunco;
varying vec3 vNormalCima;
`;

/**
 * B8 (lote L3): o cartão de junco visto de lado (cosseno entre a normal e a
 * vista abaixo de `LADO_ATE`) se apaga num pontilhado de tela até sumir em
 * `LADO_DE`: a risca fina e nítida do cartão de perfil era o que desenhava
 * o X. Sem MSAA não há alpha-to-coverage; o pontilhado faz o papel dele.
 */
export const LADO_DE = 0.06;
/**
 * L7: o pé do junco escurece até este fator na base do cartão e clareia até
 * a cor da arte em `JUNCO_PE_ATE` da altura (a parte enterrada e a que fica
 * sob a água no raso).
 */
export const JUNCO_PE_ESCURO = 0.45;
export const JUNCO_PE_ATE = 0.4;
export const LADO_ATE = 0.24;

/**
 * A cor é a da arte (pintada, não a da grama); o tom por instância varia
 * ±14% e a estação seca a planta para a palha, mais no alto. Substitui o
 * `color_fragment`: o `vColor` (o tipo e o tom) não pode multiplicar a cor.
 */
const BEIRA_FRAGMENTO_CODIGO = `if (vBeiraLado < ${LADO_ATE.toFixed(3)}) {
        float beiraRuido = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (beiraRuido > smoothstep(${LADO_DE.toFixed(3)}, ${LADO_ATE.toFixed(3)}, vBeiraLado)) discard;
      }
      vec3 beiraCor = diffuseColor.rgb * (0.86 + 0.28 * vBeiraTom);
      // L7: o pé do junco é mais escuro (o molho faz sombra em si mesmo).
      // Com 14 hastes por plano a parte de baixo fecha quase toda; clara, a
      // parte dela sob a água lia como uma mancha pálida sobre o leito escuro.
      beiraCor *= mix(1.0, ${JUNCO_PE_ESCURO.toFixed(3)} + (1.0 - ${JUNCO_PE_ESCURO.toFixed(3)}) * smoothstep(0.0, ${JUNCO_PE_ATE.toFixed(3)}, vBeiraY), vBeiraJunco);
      float beiraLuz = dot(beiraCor, vec3(0.3, 0.55, 0.15));
      vec3 beiraPalha = vec3(0.95, 0.72, 0.32) * (beiraLuz * 2.1 + 0.04);
      beiraCor = mix(beiraCor, beiraPalha, uBeiraSecura * (0.55 + 0.45 * vBeiraY));
      diffuseColor.rgb = beiraCor;`;

// --- B40: a faixa do junco na água -----------------------------------------

/**
 * B40 (operador, 2026-12-17: "Faixa contínua"; antes R5/R5b, uma mancha por
 * plano que as hastes cobriam): uma faixa escura e macia NA SUPERFÍCIE da
 * água ao longo da touceira de junco — a zona de abrigo (E3d). O worker monta
 * a malha por chunk (`sim/mapa/abrigo_junco.faixaDoJunco`, `LoteGrama.faixaJunco`):
 * por vértice a distância ao pé de junco mais perto e quanto a água cobre o
 * chão; o shader escurece `1 − força × (1 − suave(d / largura)) × água`.
 * Desenhada DEPOIS da água (multiplica a cor da tela), com teste de
 * profundidade e sem escrever nela: o chão e a haste à frente ficam.
 * Força e largura são uniforms (botão FAIXA DO JUNCO, sem refazer a malha).
 */
export const SOMBRA_JUNCO = {
  /** Depois da água (`agua_relevo_view`, 3): fora da cópia da refração e do reflexo. */
  ordem: 4,
} as const;

/** A geometria da faixa (`LoteGrama.faixaJunco`); `null` sem faixa. */
export function geometriaFaixaJunco(dados: Float32Array | undefined): THREE.BufferGeometry | null {
  if (!dados || dados.length < FLOATS_FAIXA * 3) return null;
  const buf = new THREE.InterleavedBuffer(dados, FLOATS_FAIXA);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('aFaixa', new THREE.InterleavedBufferAttribute(buf, 2, 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** O material da faixa: multiplica a cor da tela (o alfa da cena fica). */
function materialFaixaJunco(): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: 'faixa-junco',
    uniforms: {
      // A faixa A (T1b: fixa, sem botão).
      uFaixaForca: { value: FAIXA_JUNCO.forca },
      uFaixaLargura: { value: FAIXA_JUNCO.largura },
    },
    vertexShader: `attribute vec2 aFaixa;
varying vec2 vFaixa;
void main() {
  vFaixa = aFaixa;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform float uFaixaForca;
uniform float uFaixaLargura;
varying vec2 vFaixa;
void main() {
  float f = (1.0 - smoothstep(0.0, uFaixaLargura, vFaixa.x)) * clamp(vFaixa.y, 0.0, 1.0);
  gl_FragColor = vec4(vec3(1.0 - uFaixaForca * f), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  // A chave OTIM.sombraJunco (botão SOMBRA DO JUNCO) liga e desliga sem refazer a malha.
  Object.defineProperty(m, 'visible', { configurable: true, get: (): boolean => OTIM.sombraJunco, set: (): void => {} });
  return m;
}

// --- shader do carpete (cartões) -------------------------------------------

/**
 * L2.3: o define que troca o estilo calculado por vértice pelo atributo
 * `aEstilo` (quente, terra) da instância. Entra no programa pela chave
 * `OTIM.estiloPorInstancia` (`comEstiloPorInstancia`).
 */
export const DEFINE_ESTILO_INST = 'GRAMA_ESTILO_INST';
const ESTILO_ATRIBUTO_DECL = `#ifdef ${DEFINE_ESTILO_INST}
attribute vec2 aEstilo;
#endif`;

const CARTAO_VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uCartaoVento;
uniform float uGramaAbre;
uniform float uGramaEncurta;
uniform float uGramaAltura;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
varying float vQuente;
${ESTILO_ATRIBUTO_DECL}
${GLSL_ESTILO_CHAO}
${GLSL_COMUM}`;

/**
 * E5: mancha quente/fria e clareira de terra lidas na BASE da
 * instância (uma vez por vértice, não por fragmento); a grama fica com
 * \`uGramaAltura\` da altura e some na clareira (a terra é pintada no chão
 * pela mesma função).
 */
const ESTILO_VERTICE = (base: string): string => `
#ifdef ${DEFINE_ESTILO_INST}
      // L2.3: o estilo da instância já vem pronto (sim/grama_estilo, as
      // mesmas contas em float32); as que a clareira apaga nem estão no lote.
      vQuente = aEstilo.x;
      float estiloTerraInst = aEstilo.y;
      float estiloSome = 0.0;
#else
      vQuente = estiloQuente(${base});
      float estiloTerraInst = estiloTerra(${base});
      // Na clareira a grama RAREIA: o tufo some com chance = terra (hash da
      // base) e o que fica encolhe. Miolo vazio, borda esparsa.
      float estiloSome = step(estiloHash(${base} * 1.37 + vec2(5.1, 9.7)), estiloTerraInst);
#endif
      transformed.y *= uGramaAltura * (1.0 - estiloSome) * (1.0 - 0.5 * estiloTerraInst);
      transformed.xz *= 1.0 - estiloSome;`;

/**
 * Depois do `begin_vertex` (o `instanceMatrix` só entra no `project_vertex`,
 * então aqui `transformed` ainda é espaço local).
 *
 * **UMA amostra de splat** fora da trilha: o carpete tem 8 vértices por
 * instância e ~52 mil instâncias. O gradiente de `A` (duas amostras a mais) só
 * é lido no ramo da pegada (`cartaoPegada > 0`), que é a fração pisada do
 * carpete; ali o cartão INCLINA como a cerda — na grama a pisada penteia, não
 * vira terra nem abre o chão.
 */
const CARTAO_VERTICE_CODIGO = `#include <begin_vertex>
      vec3 cartaoBase = vec3(0.0);
      mat3 cartaoRot = mat3(1.0);
      #ifdef USE_INSTANCING
        cartaoBase = instanceMatrix[3].xyz;
        cartaoRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vec3 cartaoMundo = (modelMatrix * vec4(cartaoBase, 1.0)).xyz;
      vBase = cartaoMundo.xz;
      vUvY = uv.y;
      ${ESTILO_VERTICE('cartaoMundo.xz')}

      vec2 cartaoUv = (cartaoMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 cartaoSp = texture2D(tSplat, cartaoUv);
      vNeve = cartaoSp.r;
      vUmido = cartaoSp.g;
      float cartaoPegada = ${ABRE_GLSL}cartaoSp.a);

      // Neve encurta, sem estreitar: o chão não aparece (a A7c amassava até
      // 15% da altura e 60% da largura e abria um corredor de terra). O
      // gradiente de A (duas amostras a mais) só é lido onde há pegada — fora
      // da trilha, que é quase todo o carpete, continua UMA amostra por vértice.
      transformed.y *= 1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve);
      // B16: a altura da planta no mundo decide se ela é "alta" (só abre na
      // passagem) ou baixa (abre na passagem e a pegada segura o caminho).
      float cartaoH = length(cartaoRot[1]) * uGramaAltura;
      float cartaoAlta = gramaAlta(cartaoH);
      vec2 cartaoFora = vec2(1.0, 0.0);
      if (cartaoPegada > 0.0 && cartaoAlta < 1.0) {
        vec2 cartaoD = vec2(${PASSO_FORA.toFixed(2)}) / max(uChaoTam, vec2(0.001));
        float cartaoAx = texture2D(tSplat, cartaoUv - vec2(cartaoD.x, 0.0)).a;
        float cartaoAz = texture2D(tSplat, cartaoUv - vec2(0.0, cartaoD.y)).a;
        vec3 cartaoForaMundo = vec3(cartaoAx - cartaoSp.a, 0.0, cartaoAz - cartaoSp.a);
        vec3 cartaoForaLocal = vec3(dot(cartaoRot[0], cartaoForaMundo), dot(cartaoRot[1], cartaoForaMundo), dot(cartaoRot[2], cartaoForaMundo));
        vec2 cartaoForaXZ = normalize(cartaoForaLocal.xz + vec2(0.03, 0.0));
        cartaoFora = normalize((cartaoRot * vec3(cartaoForaXZ.x, 0.0, cartaoForaXZ.y)).xz + vec2(1e-5, 0.0));
      }

      // V1: vento por porte (a direção e a força das árvores) e a passagem do
      // animal por vértice — V3: na baixa também (sim/trilha_baixa), com a
      // pegada segurando o caminho no que a mola deixa. Em unidade de MUNDO,
      // levados ao local; o topo verga mais e desce o que a inclinação pede.
      float cartaoVento = clamp(uCartaoVento * cartaoH * ventoPorte(cartaoMundo.xz, cartaoBase.x * 0.45 + cartaoBase.z * 0.33, ${f3(PORTES.capim.ritmo)} / sqrt(max(cartaoH, 0.05)), cartaoH), -${f3(PORTES.capim.teto)}, ${f3(PORTES.capim.teto)});
      vec2 cartaoEmpurra = uVentoDir * cartaoVento + soproPonta(cartaoMundo.xz, cartaoH); // B38: o sopro do bote
      vec3 cartaoRepouso = (modelMatrix * vec4(cartaoBase + cartaoRot * transformed, 1.0)).xyz;
      // V3b: cartaoPassaB é a passada da grama baixa (estreita e rígida).
      vec2 cartaoPassaB;
      vec2 cartaoPassa = passagemEm(cartaoRepouso.xz, cartaoPassaB);
      // Só onde há pegada ou passagem (quase todo o carpete pula as contas).
      vec2 cartaoBaixo = vec2(0.0);
      float cartaoPonta = 0.0;
      if (cartaoPegada > 0.0 || dot(cartaoPassa, cartaoPassa) > 0.0) {
        cartaoBaixo = empurraBaixo(cartaoPassaB, cartaoFora, cartaoPegada, cartaoH, uGramaAbre) * (1.0 - cartaoAlta);
        cartaoEmpurra += cartaoPassa * (${f3(ABRE_PASSAGEM.capim)} * cartaoAlta) + cartaoBaixo;
        float cartaoDB = min(0.95, length(cartaoBaixo) / max(cartaoH, 1e-3));
        cartaoPonta = asin(cartaoDB);
        // AC7: o fator da altura vale no TOPO (uv.y = 1) e o empurrão cresce
        // em linha com uv.y — no quadrado (uv.y só 0 ou 1) é a conta de antes,
        // bit a bit; no contorno (topo em uv.y ≈ 0,9) é a forma que o
        // quadrado já desenhava entre a base e o topo.
        transformed.y *= 1.0 - (0.3 * cartaoAlta * length(cartaoPassa) + 1.0 - sqrt(1.0 - cartaoDB * cartaoDB));
      }
      transformed.xz += paraLocalXZ(cartaoRot, cartaoEmpurra) * uv.y;
      vec3 cartaoForaW = vec3(cartaoBaixo.x, 0.0, cartaoBaixo.y) / max(length(cartaoBaixo), 1e-4);
      ${NORMAL_CIMA_VERTICE}
      ${NORMAL_PENTEADA('cartaoForaW', 'cartaoPonta')}`;

const CARTAO_FRAGMENTO_DECL = `uniform sampler2D tDetalhe;
uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaMolhado;
uniform float uGramaBaseTom;
uniform float uGramaPontaTom;
uniform vec3 uGramaBaseCor;
uniform float uGramaVariacao;
uniform float uGramaMatiz;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
varying float vQuente;
${HASH_GLSL}
${GLSL_ESTILO_CHAO}`;

/**
 * Cor PINTADA da lâmina (E5): a cor da estação com menos
 * variação por tufo, tingida pela mancha quente/fria, da base escura e fria
 * (\`uGramaBaseTom\` × \`uGramaBaseCor\`) à ponta clara (\`uGramaPontaTom\`).
 * Sem o grão fino: o gramado lê como pincelada, não granulado.
 */
const COR_PINTADA = (hash: string, ao: string): string => `vec3 corPintada = mix(uGramaA, uGramaB, 0.5 + (${hash} - 0.5) * uGramaVariacao);
      corPintada *= mix(vec3(1.0), estiloTinta(vQuente), uGramaMatiz);
      corPintada *= mix(uGramaBaseTom * mix(vec3(1.0), uGramaBaseCor, uGramaMatiz), vec3(uGramaPontaTom), smoothstep(0.0, 1.0, vUvY));
      corPintada *= mix(1.0, ${ao}, uGramaVariacao);`;

/**
 * Depois do `color_fragment`. A textura (o `map` do material) já multiplicou o
 * `diffuseColor`; aqui entra o MATIZ da estação (a textura é quase neutra de
 * propósito — verde × verde escureceria tudo), a base mais escura que a ponta,
 * o grão do chão, a umidade e a neve na ponta.
 */
const CARTAO_FRAGMENTO_CODIGO = `#include <color_fragment>
      float cartaoHash = hashGrama(vBase);
      // AO POR INSTÂNCIA: um hash diferente do da cor (senão a lâmina mais
      // escura seria sempre a da mesma paleta), 0,86–1,0.
      float cartaoAOInst = 0.86 + 0.14 * hashGrama(vBase * 0.73 + vec2(11.3, 5.7));
      ${COR_PINTADA('cartaoHash', 'cartaoAOInst')}
      vec3 corCartao = corPintada;
      corCartao *= 1.0 - uGramaMolhado * vUmido;
      corCartao = mix(
        corCartao,
        vec3(0.93, 0.96, 1.0),
        smoothstep(0.35, 0.9, vUvY) * smoothstep(0.15, 0.5, vNeve) * 0.9
      );
      diffuseColor.rgb *= corCartao;`;

// --- shader da cerda --------------------------------------------------------

/**
 * AC3: espessura mínima da lâmina NA TELA (`OTIM.laminaMinima`). A cerda tem
 * base de ~0,1 u e afila até a ponta; no zoom afastado, e sempre que a lâmina
 * fica de perfil para a câmera, a largura projetada cai abaixo de 1 px e o
 * rasterizador acende pixel sim, pixel não (traço serrilhado que pisca quando a
 * câmera anda). Depois do `project_vertex`, cada vértice de lado (base e meio)
 * mede a meia-largura da lâmina em PIXELS, na perpendicular ao eixo dela na
 * tela, e empurra o `gl_Position` para fora o que falta para a meia-largura
 * chegar a `uLaminaMinPx / 2`. O alargamento é contínuo no zoom (`max`, sem
 * degrau) e simétrico (os dois vértices da linha fazem a mesma conta). A ponta
 * (um ponto) não se mexe.
 *
 * Para a grama não engordar, a fração que a lâmina de verdade cobriria
 * (largura original / largura desenhada, as duas em `vLaminaLarg` e divididas
 * no fragmento: cada uma varia em reta ao longo da lâmina, a razão não) puxa
 * a cor da lâmina
 * para a cor MÉDIA do gramado atrás dela (a do carpete): é a cobertura parcial
 * de um anti-serrilhado, feita na cor porque a cerda é opaca. Lâmina já larga:
 * `falta` = 0, cobertura 1, o vértice e a cor de antes.
 */
export const DEFINE_LAMINA_MINIMA = 'GRAMA_LAMINA_MINIMA';
/** O atributo do meio-lado da lâmina (unidade local, para a direita). */
export const ATRIBUTO_LADO = 'aLado';
/** Largura mínima da lâmina na tela, em pixels do buffer. */
export const LAMINA_MINIMA_PX = 1.0;

const LAMINA_MINIMA_DECL = `#ifdef ${DEFINE_LAMINA_MINIMA}
attribute vec3 ${ATRIBUTO_LADO};
uniform vec2 uTelaPx;
uniform float uLaminaMinPx;
varying vec2 vLaminaLarg;
#endif
`;

const LAMINA_MINIMA_VERTICE = `#include <project_vertex>
#ifdef ${DEFINE_LAMINA_MINIMA}
      vLaminaLarg = vec2(1.0);
      float laminaLado = uv.x * 2.0 - 1.0;
      if (laminaLado != 0.0) {
        mat3 laminaMV = mat3(modelViewMatrix);
        vec3 laminaLadoV = laminaMV * (gramaRot * (${ATRIBUTO_LADO} * (uGramaLargura * (1.0 - estiloSome))));
        vec3 laminaEixoV = laminaMV * gramaRot[1];
        // Pixels por unidade de vista neste vértice (ortográfica: w = 1).
        vec2 laminaEsc = 0.5 * uTelaPx * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / gl_Position.w;
        vec2 laminaEixo = laminaEixoV.xy * laminaEsc;
        vec2 laminaN = vec2(-laminaEixo.y, laminaEixo.x);
        float laminaNL = length(laminaN);
        laminaN = laminaNL > 1e-6 ? laminaN / laminaNL : vec2(1.0, 0.0);
        float laminaMeia = dot(laminaLadoV.xy * laminaEsc, laminaN);
        laminaN *= laminaMeia < 0.0 ? -1.0 : 1.0;
        laminaMeia = abs(laminaMeia);
        float laminaAlvo = 0.5 * uLaminaMinPx;
        float laminaFalta = max(laminaAlvo - laminaMeia, 0.0);
        vLaminaLarg = vec2(laminaMeia, laminaMeia + laminaFalta);
        gl_Position.xy += laminaN * (laminaFalta * laminaLado * 2.0 * gl_Position.w) / uTelaPx;
      }
#endif`;

/**
 * A cor média do gramado atrás da lâmina fina: a da estação sem a variação por
 * tufo, com a mancha quente/fria, num ponto baixo do gradiente
 * (`LAMINA_FUNDO_ALTURA`) e com o AO médio, vezes o tom médio da textura do
 * carpete (`LAMINA_FUNDO_TOM`). Calibrados no print: a média da imagem com e
 * sem a chave fica igual (a grama não clareia nem escurece).
 */
const LAMINA_FUNDO_ALTURA = 0.3;
const LAMINA_FUNDO_TOM = 0.75;
const LAMINA_MINIMA_FRAGMENTO = `#ifdef ${DEFINE_LAMINA_MINIMA}
      vec3 laminaFundo = mix(uGramaA, uGramaB, 0.5) * mix(vec3(1.0), estiloTinta(vQuente), uGramaMatiz);
      laminaFundo *= mix(uGramaBaseTom * mix(vec3(1.0), uGramaBaseCor, uGramaMatiz), vec3(uGramaPontaTom), ${LAMINA_FUNDO_ALTURA.toFixed(3)});
      laminaFundo *= ${LAMINA_FUNDO_TOM.toFixed(3)} * mix(1.0, 0.93, uGramaVariacao);
      corPintada = mix(laminaFundo, corPintada, clamp(vLaminaLarg.x / max(vLaminaLarg.y, 1e-4), 0.0, 1.0));
#endif`;

const GRAMA_VERTICE_DECL = `${LAMINA_MINIMA_DECL}uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uVentoAmp;
uniform float uGramaAbre;
uniform float uGramaEncurta;
uniform float uGramaAltura;
uniform float uGramaLargura;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
varying float vQuente;
${ESTILO_ATRIBUTO_DECL}
${GLSL_ESTILO_CHAO}
${GLSL_COMUM}`;

/**
 * Depois do `begin_vertex` (o `instanceMatrix` só entra no `project_vertex`,
 * então aqui `transformed` ainda é espaço local — é onde o vento do `world.ts`
 * também mexe). Tudo o que depende do chão é lido na BASE do tufo, uma vez por
 * vértice, e não por fragmento.
 */
const GRAMA_VERTICE_CODIGO = `#include <begin_vertex>
      vec3 gramaBase = vec3(0.0);
      mat3 gramaRot = mat3(1.0);
      #ifdef USE_INSTANCING
        gramaBase = instanceMatrix[3].xyz;
        gramaRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vec3 gramaMundo = (modelMatrix * vec4(gramaBase, 1.0)).xyz;
      vBase = gramaMundo.xz;
      vUvY = uv.y;
      // E5: a cerda alarga (lâmina larga de pincel) antes do vento e da pegada.
      transformed.xz *= uGramaLargura;
      ${ESTILO_VERTICE('gramaMundo.xz')}

      vec2 gramaUv = (gramaMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 gramaSp = texture2D(tSplat, gramaUv);
      // A7b: a rampa da trilha (ABRE_TRILHA) abre a cerda já na primeira passada.
      float gramaA = ${ABRE_GLSL}gramaSp.a);
      vNeve = gramaSp.r;
      vUmido = gramaSp.g;

      // "Para fora do caminho": a diferença de A entre a base e um passo em −x
      // e outro em −z (DUAS amostras; o gradiente central gastava quatro). A
      // direção é a mesma — aponta para onde A cai, longe do caminho — e o
      // gargalo da grama é o VÉRTICE, não o triângulo. Onde A é 0 a diferença é
      // nula e a cerda fica parada.
      // L1.12a: as duas amostras só onde há pegada (gramaA > 0), como no
      // cartão. Com gramaA = 0 a "segura" de empurraBaixo é +0 e a direção
      // não entra na soma (sai igual bit a bit com qualquer direção finita).
      vec2 gramaForaW2 = vec2(1.0, 0.0);
      if (gramaA > 0.0) {
        vec2 gramaD = vec2(${PASSO_FORA.toFixed(2)}) / max(uChaoTam, vec2(0.001));
        float gramaAx = texture2D(tSplat, gramaUv - vec2(gramaD.x, 0.0)).a;
        float gramaAz = texture2D(tSplat, gramaUv - vec2(0.0, gramaD.y)).a;
        vec2 gramaFora = vec2(gramaAx - gramaSp.a, gramaAz - gramaSp.a);
        // A direção nasce no MUNDO e vai para o local pela rotação da instância.
        // No miolo do caminho (A plano, gradiente ~0) vale o eixo x LOCAL da
        // instância, que o plantio sorteou: cada cerda deita para um lado.
        vec3 foraMundo = vec3(gramaFora.x, 0.0, gramaFora.y);
        vec3 foraLocal = vec3(dot(gramaRot[0], foraMundo), dot(gramaRot[1], foraMundo), dot(gramaRot[2], foraMundo));
        vec2 foraXZ = normalize(foraLocal.xz + vec2(0.03, 0.0));
        gramaForaW2 = normalize((gramaRot * vec3(foraXZ.x, 0.0, foraXZ.y)).xz + vec2(1e-5, 0.0));
      }

      // Neve encurta. V3 (operador, 2026-12-14): a pegada não gira mais a
      // lâmina pela base (era "travado"); a grama baixa abre como a alta, na
      // passagem do animal (sim/passagem), e a pegada segura o caminho aberto
      // o mesmo tempo de antes (sim/trilha_baixa): a ponta anda o mesmo que
      // a dobra antiga e desce o que a inclinação pede (comprimento mantido).
      transformed.y *= 1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve);
      // B16: na grama alta a passagem abre e volta sem a pegada segurar.
      float gramaH = length(gramaRot[1]) * uGramaAltura;
      float gramaAltaK = gramaAlta(gramaH);

      // V1: vento por porte (mesma direção e força das árvores; a planta alta
      // anda mais e mais devagar) e a passagem do animal no próprio vértice.
      // Em unidade de MUNDO, levados ao local; só a ponta anda.
      float gramaVento = clamp(uVentoAmp * gramaH * ventoPorte(gramaMundo.xz, gramaBase.x * 0.45 + gramaBase.z * 0.33, ${f3(PORTES.capim.ritmo)} / sqrt(max(gramaH, 0.05)), gramaH), -${f3(PORTES.capim.teto)}, ${f3(PORTES.capim.teto)});
      // B38: o sopro do bote (sim/sopro) dobra a lâmina para fora da linha
      // do bote; ela encurta o que a inclinação pede (não estica).
      vec2 gramaSopro = soproPonta(gramaMundo.xz, gramaH);
      vec2 gramaEmpurra = uVentoDir * gramaVento + gramaSopro;
      vec3 gramaRepouso = (modelMatrix * vec4(gramaBase + gramaRot * transformed, 1.0)).xyz;
      // V3b: gramaPassaB é a passada da grama baixa (estreita e rígida).
      vec2 gramaPassaB;
      vec2 gramaPassa = passagemEm(gramaRepouso.xz, gramaPassaB);
      // Só onde há pegada ou passagem (quase todo o campo pula as contas).
      vec2 gramaBaixo = vec2(0.0);
      float gramaPonta = 0.0;
      if (gramaA > 0.0 || dot(gramaPassa, gramaPassa) > 0.0) {
        gramaBaixo = empurraBaixo(gramaPassaB, gramaForaW2, gramaA, gramaH, uGramaAbre) * (1.0 - gramaAltaK);
        gramaEmpurra += gramaPassa * (${f3(ABRE_PASSAGEM.capim)} * gramaAltaK) + gramaBaixo;
        float gramaDB = min(0.95, length(gramaBaixo) / max(gramaH, 1e-3));
        gramaPonta = asin(gramaDB);
        transformed.y *= 1.0 - (0.3 * gramaAltaK * length(gramaPassa) + 1.0 - sqrt(1.0 - gramaDB * gramaDB)) * uv.y;
      }
      float gramaSK = min(0.95, length(gramaSopro) / max(gramaH, 1e-3));
      transformed.y *= 1.0 - (1.0 - sqrt(max(1.0 - gramaSK * gramaSK, 0.0))) * uv.y;
      transformed.xz += paraLocalXZ(gramaRot, gramaEmpurra) * pow(uv.y, 1.5);
      ${NORMAL_CIMA_VERTICE}
      vec3 gramaForaW = vec3(gramaBaixo.x, 0.0, gramaBaixo.y) / max(length(gramaBaixo), 1e-4);
      ${NORMAL_PENTEADA('gramaForaW', 'gramaPonta')}`;

const GRAMA_FRAGMENTO_DECL = `#ifdef ${DEFINE_LAMINA_MINIMA}
varying vec2 vLaminaLarg;
#endif
uniform sampler2D tDetalhe;
uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaMolhado;
uniform float uGramaBaseTom;
uniform float uGramaPontaTom;
uniform vec3 uGramaBaseCor;
uniform float uGramaVariacao;
uniform float uGramaMatiz;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
varying float vQuente;
${HASH_GLSL}
${GLSL_ESTILO_CHAO}`;

/**
 * Depois do `color_fragment`. A base entra mais escura que a ponta — o
 * gradiente vertical é o que faz a cerda chapada ler como volume. A neve só
 * branqueia a PONTA (`smoothstep(0.45, 0.95, uv.y)`), então o tufo parece
 * enterrado na neve, não pintado de branco.
 */
const GRAMA_FRAGMENTO_CODIGO = `#include <color_fragment>
      float gramaHash = hashGrama(vBase);
      // AO por instância: tufos vizinhos não têm a mesma luz (0,86–1,0).
      float gramaAOInst = 0.86 + 0.14 * hashGrama(vBase * 0.73 + vec2(11.3, 5.7));
      ${COR_PINTADA('gramaHash', 'gramaAOInst')}
      ${LAMINA_MINIMA_FRAGMENTO}
      vec3 corGrama = corPintada;
      corGrama *= 1.0 - uGramaMolhado * vUmido;
      corGrama = mix(
        corGrama,
        vec3(0.93, 0.96, 1.0),
        smoothstep(0.45, 0.95, vUvY) * smoothstep(0.15, 0.5, vNeve) * 0.9
      );
      diffuseColor.rgb *= corGrama;`;

// --- shader da flor ---------------------------------------------------------

const FLOR_VERTICE_DECL = `uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uFlorVento;
uniform float uFlor;
uniform float uFloresNoVento;
varying float vHaste;
varying float vFlorCartao;
varying vec2 vFlorUv;
varying vec2 vFlorBase;
varying vec3 vNormalCima;
${GLSL_VENTO_PORTE}${GLSL_FLOR_VENTO}`;

const FLOR_VERTICE_CODIGO = `#include <begin_vertex>
      // Cabinhi (y < 1) x pétala (y >= 1.02): separa o verde da cor sorteada.
      vHaste = step(position.y, 1.01);
      // R17: o cartão deitado (y = 1,4) leva as pétalas e o miolo.
      vFlorCartao = step(1.39, position.y);
      vFlorUv = uv;
      vec3 florBase = vec3(0.0);
      mat3 florRot = mat3(1.0);
      #ifdef USE_INSTANCING
        florBase = instanceMatrix[3].xyz;
        florRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vec2 florMundo = (modelMatrix * vec4(florBase, 1.0)).xz;
      vFlorBase = florMundo;
      // Fora da primavera uFlor é 0 e a flor inteira colapsa na base: os
      // triângulos ficam degenerados e não chegam a rasterizar.
      transformed *= uFlor;
      vec3 ventoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 ventoLocal = vec3(dot(florRot[0], ventoMundo), dot(florRot[1], ventoMundo), dot(florRot[2], ventoMundo));
      vec2 dirVento = length(ventoLocal.xz) > 1e-4 ? normalize(ventoLocal.xz) : vec2(0.0);
      // V2: a flor anda com o capim em volta (o mesmo porte, a brisa e a
      // rajada no ponto), em unidade de MUNDO levada ao local da instância.
      float florEscala = max(length(florRot[0]), 1e-4);
      float florH = 1.5 * length(florRot[1]);
      // R11 (sim/flor_vento): o capim da mesma altura no mesmo ponto.
      float florVento = ventoFlor(florMundo, florH);
      transformed.xz += dirVento
        * (uFlor * florVento / florEscala * pow(max(position.y, 0.0) / 1.5, 1.5));
      // B38: o sopro do bote (do mundo ao local). R11: com FLORES NO VENTO,
      // pela mola rápida do B41 (curva com um tempinho e volta, sem salto).
      vec2 florSopro = uFloresNoVento > 0.5 ? soproFlor(florMundo, florH) : soproPonta(florMundo, florH);
      vec3 florSoproM = vec3(florSopro.x, 0.0, florSopro.y);
      transformed.xz += vec2(dot(florRot[0], florSoproM), dot(florRot[2], florSoproM)) / (florEscala * florEscala)
        * (uFlor * pow(max(position.y, 0.0) / 1.5, 1.5));
      ${NORMAL_CIMA_VERTICE}`;

const FLOR_FRAGMENTO_DECL = `uniform vec3 uFlorA;
uniform vec3 uFlorB;
uniform vec3 uFlorC;
varying float vHaste;
varying float vFlorCartao;
varying vec2 vFlorUv;
varying vec2 vFlorBase;
varying vec3 vNormalCima;
${HASH_GLSL}
`;

const FLOR_FRAGMENTO_CODIGO = `#include <color_fragment>
      float florHash = hashGrama(vFlorBase);
      vec3 corFlor = florHash < 0.34 ? uFlorA : (florHash < 0.67 ? uFlorB : uFlorC);
      corFlor *= 0.9 + 0.1 * (1.0 - vHaste);
      // R17: no cartão, cinco pétalas redondas (o resto recortado) e o miolo:
      // castanho na flor amarela, amarelo-ouro nas outras.
      if (vFlorCartao > 0.5) {
        vec2 florQ = vFlorUv * 2.0 - 1.0;
        float florR = length(florQ);
        float florP = pow(abs(cos(2.5 * atan(florQ.y, florQ.x))), 0.6);
        if (florR > 0.6 + 0.38 * florP) discard;
        vec3 florMiolo = (corFlor.g > 0.6 && corFlor.b < 0.45) ? vec3(0.22, 0.11, 0.02) : vec3(0.9, 0.6, 0.04);
        corFlor = mix(corFlor * (0.72 + 0.28 * florP), florMiolo, 1.0 - smoothstep(0.24, 0.3, florR));
      }
      vec3 corHaste = vec3(0.30, 0.45, 0.20);
      diffuseColor.rgb *= mix(corFlor, corHaste, vHaste);`;

// --- textura ----------------------------------------------------------------

/** Máscara R8 1 byte por célula; `Nearest` porque é máscara, não imagem. */
function texturaMascara(bytes: Uint8Array, largura: number, altura: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    bytes,
    Math.max(1, largura),
    Math.max(1, altura),
    THREE.RedFormat,
    THREE.UnsignedByteType
  );
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Linear (T2 do relevo, 2026-12-03): com Nearest a sombra de contato e a
  // pisada na grama desenhavam o quadrado de cada célula no chão. O chão
  // ainda empurra a borda com ruído (`chao_view`), então ela sai orgânica.
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  // Linha de 46 bytes não é múltipla de 4: com o alinhamento padrão o WebGL
  // completaria a linha e a máscara sairia deslocada.
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * A textura do cartão como `DataTexture`: RGBA 128×128 gerada em código,
 * `flipY = false` (a linha 0 dos bytes é a BASE do cartão, casando com
 * `uv.y = 0`), `ClampToEdge` (as lâminas já nascem longe das bordas) e mipmap
 * linear — o carpete se afasta da câmera o tempo todo e sem mipmap ele
 * cintilaria. `alphaTest` 0,3 no material: alfa médio do cartão é ~0,4, então
 * no mipmap longe ele não some.
 */
function texturaDoCartao(t: { dados: Uint8Array; lado: number }): THREE.DataTexture {
  const tex = new THREE.DataTexture(t.dados, t.lado, t.lado, THREE.RGBAFormat);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** O canto do mundo que o chão usa (o mesmo `uChaoOrigem`), com reserva. */
function origemDoChao(chao: ChaoUniforms, padrao: [number, number]): [number, number] {
  const v = chao?.uChaoOrigem?.value as THREE.Vector2 | undefined;
  if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return [v.x, v.y];
  return [padrao[0], padrao[1]];
}

/**
 * Cria a grama da cena.
 *
 * `celulas` é o mapa de símbolos (`cena.mundo.celulas` / `mundo.celulas`);
 * `chao` são os uniforms VIVOS do `chao_view` (splat, canto e tamanho do mundo
 * entram por referência — nada é copiado) e recebe de volta a máscara em
 * `tMascaraGrama`. `cfg` é o `dados/superficie.json` inteiro (seção `visual`).
 *
 * `opcoes.terrenos` é a legenda dos terrenos: com ela o semeio monta o CAMPO DE
 * ALTURA (4×4 amostras por célula) e a grama nasce no piso da célula — rampa,
 * planalto e vão —, 2 cm afundada, em vez de y=0. Sem ela o campo é todo chão.
 *
 * `nuvens` é OPCIONAL e é o MESMO conjunto de uniforms do chão/céu: quando vem,
 * os materiais do cartão e da cerda ganham o patch de sombra de nuvem ANTES do
 * patch da grama (o encadeamento roda o `onBeforeCompile` de antes), então a
 * mancha de nuvem escurece a grama com o mesmo desenho e o mesmo deslocamento
 * do chão. A cena gerada (`world_gen.ts`) não tem nuvens e cria a grama sem.
 */
/** As malhas de um lote (uma por balde e camada), sem máscara. */
export interface MalhasGrama {
  /** Grupo `grama` com os subgrupos `cartoes`, `tufos` e `flores`. */
  grupo: THREE.Group;
  camadas: CamadasGrama;
  tufos: number;
  cartoes: number;
  flores: number;
  /** N3b: cartões da beira (junco e ciperácea). */
  beira: number;
  /** Solta os buffers de instância (geometria/material são do sistema). */
  dispose(): void;
}

/** O sistema compartilhado: um material/geometria por cena, N janelas. */
export interface SistemaGrama {
  readonly uniforms: Record<string, THREE.IUniform>;
  /** Monta uma janela: máscara + os três `InstancedMesh` sobre o sistema. */
  criar(campos: CamposGrama, lote: LoteGrama, aplicarNoChao?: boolean): Grama;
  /**
   * Só as malhas de um lote, com a esfera de cada balde a partir de `origem`
   * (canto de mundo do lote). É o que o CHUNK usa (2026-12-03): a máscara do
   * chão é da janela, a grama é de cada chunk.
   */
  malhas(lote: LoteGrama, origem: [number, number]): MalhasGrama;
  /** Paleta da estação e flores: os uniforms são do sistema inteiro. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /** A textura R8 da máscara de grama (o chão a lê em `tMascaraGrama`). */
  mascara(bytes: Uint8Array, largura: number, altura: number): THREE.DataTexture;
  /** Números da lâmina pintada (`dados/estilo.json` → `chao`). */
  configurarEstilo(c: EstiloChao): void;
}

/** Reexporta o tipo puro: a cena continua importando daqui. */
export type { GramaOpcoes } from './sim/grama_lote';

// --- L2.1: caixa real dos trechos (C7) e subida na montagem (C8) -------------

/** Ordem das camadas na `BaldesGrama.extensao` (`sim/grama_caixas`). */
const CAMADAS_GRAMA = ['cartoes', 'tufos', 'flores', 'beira'] as const;
/** Sobra para a conta em float32 da GPU e o arredondamento das matrizes. */
const FOLGA_CONTA = 0.05;
/**
 * O que o shader soma DEPOIS da forma em repouso, em u de mundo (teto de cada
 * termo, em todos os eixos: o fio deitado da beira leva parte do empurrão
 * para o y). Cartão e cerda: vento (teto do capim), passagem
 * (`ABRE_PASSAGEM.capim` × |passada| ≤ 1) e trilha (`DESLOCA_TRILHA`, que
 * `empurraBaixo` não passa). Beira: vento e passagem do maior porte e o
 * `BOIA_VIES` (o vértice anda no raio da câmera). Flor: só o vento.
 */
export const FOLGA_DINAMICA: Record<(typeof CAMADAS_GRAMA)[number], number> = {
  cartoes: PORTES.capim.teto + ABRE_PASSAGEM.capim + DESLOCA_TRILHA + FOLGA_CONTA,
  tufos: PORTES.capim.teto + ABRE_PASSAGEM.capim + DESLOCA_TRILHA + FOLGA_CONTA,
  flores: PORTES.capim.teto + FOLGA_CONTA,
  beira:
    Math.max(PORTES.junco.teto, PORTES.ciperacea.teto, PORTES.arbusto.teto) +
    Math.max(ABRE_PASSAGEM.junco, ABRE_PASSAGEM.ciperacea, ABRE_PASSAGEM.arbusto) +
    BOIA_VIES +
    FOLGA_CONTA,
};
/** A beira deitada sobe com a cheia (`uBeiraCheia` ≤ `CHEIA_MAX`) e balança 4 mm. */
export const SOBE_BEIRA = CHEIA_MAX + 0.004;

/** Rascunho de `caixaRealDaGrama`: roda por malha e por câmera a cada quadro. */
const _caixaLo = new Float64Array(3);
const _caixaHi = new Float64Array(3);

/**
 * A caixa real (C7) de uma camada num balde: a extensão do Worker com a escala
 * do estilo de agora (a cerda alarga com `uGramaLargura`; cartão e cerda
 * crescem com `uGramaAltura`) e a `FOLGA_DINAMICA`. Escreve em `alvo`.
 */
export function caixaRealDaGrama(
  ext: ArrayLike<number>,
  camada: (typeof CAMADAS_GRAMA)[number],
  uniforms: Record<string, THREE.IUniform>,
  alvo: THREE.Box3,
): THREE.Box3 {
  const alto = camada === 'cartoes' || camada === 'tufos' ? Math.max(0, uniforms.uGramaAltura.value as number) : 1;
  const largo = camada === 'tufos' ? Math.max(0, uniforms.uGramaLargura.value as number) : 1;
  const folga = FOLGA_DINAMICA[camada];
  const cima = camada === 'beira' ? SOBE_BEIRA : 0;
  const lo = _caixaLo;
  const hi = _caixaHi;
  for (let a = 0; a < 3; a++) {
    const e = a * 6;
    lo[a] = ext[e] + largo * ext[e + 2] + alto * ext[e + 4] - folga;
    hi[a] = ext[e + 1] + largo * ext[e + 3] + alto * ext[e + 5] + folga + (a === 1 ? cima : 0);
  }
  alvo.min.set(lo[0], lo[1], lo[2]);
  alvo.max.set(hi[0], hi[1], hi[2]);
  return alvo;
}

/** C8: o renderer e a cena vazia da subida (`definirSubidaDaGrama`). */
let subida: { renderer: THREE.WebGLRenderer; cena: THREE.Scene; camera: THREE.Camera; mat: THREE.Material } | null = null;

/**
 * C8 (L2.1) [reserva, `OTIM.subirGramaNaMontagem` desligada]: liga a subida
 * dos buffers da grama na etapa de montagem. O three só sobe o
 * `instanceMatrix` de uma malha no primeiro quadro em que ela é desenhada.
 * Ligada, sobe TODOS os trechos do chunk montado (os que nunca entram na tela
 * também): mais memória de GPU e um job de montagem mais longo, ainda não
 * medidos no aparelho.
 */
export function definirSubidaDaGrama(renderer: THREE.WebGLRenderer | null): void {
  if (!renderer) {
    subida = null;
    return;
  }
  const cena = new THREE.Scene();
  cena.matrixWorldAutoUpdate = false;
  const camera = new THREE.OrthographicCamera();
  // Material invisível: o three passa a malha pelo `objects.update` (que sobe
  // os buffers) e não a põe na lista de desenho — sem programa, sem desenho.
  const mat = new THREE.MeshBasicMaterial();
  mat.visible = false;
  subida = { renderer, cena, camera, mat };
}

/**
 * L2.3: liga o define do estilo por instância no programa do material
 * conforme `OTIM.estiloPorInstancia`. O `defines` entra na chave do programa;
 * se a chave muda (captura A/B), o próximo desenho troca de programa
 * (`needsUpdate` no `onBeforeRender` do material, antes do `setProgram`).
 */
export function comEstiloPorInstancia(mat: THREE.Material): void {
  const defines = (mat.defines ??= {}) as Record<string, string>;
  const aplicar = (): void => {
    const quer = OTIM.estiloPorInstancia;
    if ((DEFINE_ESTILO_INST in defines) === quer) return;
    if (quer) defines[DEFINE_ESTILO_INST] = '';
    else delete defines[DEFINE_ESTILO_INST];
    mat.needsUpdate = true;
  };
  aplicar();
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    aplicar();
    anterior.apply(this, args);
  };
}

const TELA_PX = new THREE.Vector2();

/**
 * AC3: a espessura mínima da lâmina na cerda (`OTIM.laminaMinima`). O trecho
 * entra depois do `project_vertex` (todos os patches de antes já rodaram) e
 * vale só com o define, que segue a chave como o `aEstilo` (`defines` na chave
 * do programa). `uTelaPx` é o tamanho do alvo de agora (o buffer da tela ou o
 * alvo do passe), lido a cada desenho. `aoTrocar` acompanha a troca (o índice
 * das cerdas: a 2ª ponta só entra com a chave).
 */
export function comLaminaMinima(
  mat: THREE.Material,
  uniforms: Record<string, THREE.IUniform>,
  aoTrocar?: (ligada: boolean) => void
): void {
  uniforms.uTelaPx ??= { value: new THREE.Vector2(1, 1) };
  uniforms.uLaminaMinPx ??= { value: LAMINA_MINIMA_PX };
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilar.call(mat, shader, renderer);
    shader.uniforms.uTelaPx = uniforms.uTelaPx;
    shader.uniforms.uLaminaMinPx = uniforms.uLaminaMinPx;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', LAMINA_MINIMA_VERTICE);
  };
  const defines = (mat.defines ??= {}) as Record<string, string>;
  const aplicar = (): void => {
    const quer = OTIM.laminaMinima;
    if ((DEFINE_LAMINA_MINIMA in defines) === quer) return;
    if (quer) defines[DEFINE_LAMINA_MINIMA] = '';
    else delete defines[DEFINE_LAMINA_MINIMA];
    mat.needsUpdate = true;
    aoTrocar?.(quer);
  };
  aplicar();
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    aplicar();
    const renderer = args[0] as THREE.WebGLRenderer | null;
    if (renderer) {
      const alvo = renderer.getRenderTarget();
      if (alvo) TELA_PX.set(alvo.width, alvo.height);
      else renderer.getDrawingBufferSize(TELA_PX);
      (uniforms.uTelaPx.value as THREE.Vector2).set(Math.max(1, TELA_PX.x), Math.max(1, TELA_PX.y));
    }
    anterior.apply(this, args);
  };
}

/** L2.2: o define que põe `invariant gl_Position` no vértice do cartão. */
export const DEFINE_INVARIANTE = 'GRAMA_INVARIANTE';
const INVARIANTE_DECL = `#ifdef ${DEFINE_INVARIANTE}
invariant gl_Position;
#endif
`;
/** `renderOrder` das gêmeas do pré-passe: antes do chão (0) e da reserva (−1). */
export const ORDEM_PREPASSE = -2;
/** `renderOrder` das camadas de grama com a reserva `gramaAntesDoChao`. */
export const ORDEM_GRAMA_ANTES_DO_CHAO = -1;
/**
 * O fragmento do pré-passe: só o alfa do `map` (o `map_fragment` e o
 * `alphatest_fragment` do próprio three, as mesmas linhas do cartão) e o
 * `discard`; cor nenhuma (`colorWrite = false`).
 */
const PREPASSE_FRAGMENTO_MAIN = `void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <map_fragment>
	#include <alphatest_fragment>
	gl_FragColor = vec4( 0.0 );
}
`;

/**
 * L2.2: o pré-passe de profundidade do cartão. Devolve o material das gêmeas:
 * CLONE do `mat`, compilado pelo MESMO `onBeforeCompile` (nuvem + patch da
 * grama + `aEstilo`, C6), com `invariant gl_Position`, sem cor e com o
 * fragmento trocado pelo teste de alfa. O `mat` (o cartão) passa, com a chave
 * `OTIM.prepasseCartoes`, a `EqualDepth` sem gravar profundidade e também com
 * `invariant`: só o fragmento da frente (o mesmo que venceria o `LessEqual`)
 * é sombreado. Nos empates o último desenhado continua vencendo, a
 * profundidade final é a mesma e o chão sob o carpete é rejeitado pelo teste
 * de profundidade antes de sombrear. Chave desligada: o programa e o estado de
 * antes (o define sai, `LessEqual`, `depthWrite`).
 */
export function comPrepasseDeProfundidade(mat: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilar.call(mat, shader, renderer);
    shader.vertexShader = INVARIANTE_DECL + shader.vertexShader;
  };
  const chaveCartao = (): string => mat.customProgramCacheKey();
  const pre = mat.clone();
  pre.name = `${mat.name}-pre`;
  pre.colorWrite = false;
  pre.depthWrite = true;
  pre.depthFunc = THREE.LessEqualDepth;
  pre.defines = { [DEFINE_INVARIANTE]: '' };
  pre.onBeforeCompile = (shader, renderer) => {
    // O vértice é o do cartão, texto por texto; só o `main` do fragmento muda.
    mat.onBeforeCompile.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(/void main\(\) \{[\s\S]*$/, PREPASSE_FRAGMENTO_MAIN);
  };
  pre.customProgramCacheKey = () => `${chaveCartao()}|pre`;
  comEstiloPorInstancia(pre);

  const defines = (mat.defines ??= {}) as Record<string, string>;
  const aplicar = (): void => {
    const quer = OTIM.prepasseCartoes;
    mat.depthFunc = quer ? THREE.EqualDepth : THREE.LessEqualDepth;
    mat.depthWrite = !quer;
    if ((DEFINE_INVARIANTE in defines) === quer) return;
    if (quer) defines[DEFINE_INVARIANTE] = '';
    else delete defines[DEFINE_INVARIANTE];
    mat.needsUpdate = true;
  };
  aplicar();
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    aplicar();
    anterior.apply(this, args);
  };
  return pre;
}

/**
 * L2.2: a gêmea de pré-passe de uma malha de cartão. Mesma geometria (com o
 * `aEstilo` do trecho), o MESMO `InstancedBufferAttribute` (o mesmo buffer na
 * GPU), as mesmas camadas, a mesma caixa (`intersectsFrustum`) e esfera, a
 * mesma `receiveShadow` (o vértice tem de ser o mesmo texto), sem sombra
 * projetada, matriz congelada (C9). Visível só com a malha e com a chave.
 */
function gemeaDePrepasse(malha: THREE.InstancedMesh, mat: THREE.Material): THREE.InstancedMesh {
  const g = new THREE.InstancedMesh(malha.geometry, mat, 0);
  g.instanceMatrix = malha.instanceMatrix;
  g.count = malha.count;
  g.name = `${malha.name}:pre`;
  g.layers = malha.layers;
  g.castShadow = false;
  g.receiveShadow = malha.receiveShadow;
  g.renderOrder = ORDEM_PREPASSE;
  g.matrixAutoUpdate = false;
  g.updateMatrix();
  g.frustumCulled = malha.frustumCulled;
  Object.defineProperty(g, 'boundingSphere', {
    configurable: true,
    get: (): THREE.Sphere | null => malha.boundingSphere,
    set: (): void => {},
  });
  Object.defineProperty(g, 'visible', {
    configurable: true,
    get: (): boolean => OTIM.prepasseCartoes && malha.visible,
    set: (): void => {},
  });
  g.intersectsFrustum = (frustum: THREE.Frustum): boolean => malha.intersectsFrustum(frustum);
  // L3.2: o volume da malha (a gêmea testa o dela, com a matriz dela).
  const volume = volumeDeRecorte(malha);
  if (volume) definirVolumeDeRecorte(g, volume);
  // Morre com a malha (o `dispose` solta o buffer de instância compartilhado:
  // os dois morrem juntos).
  malha.addEventListener('dispose', () => g.dispose());
  return g;
}

/**
 * L2.3: a geometria de UMA malha de cartão/cerda — os MESMOS atributos de
 * forma do sistema (mesmos buffers na GPU) mais o `aEstilo` do trecho dela.
 */
function geometriaComEstilo(base: THREE.BufferGeometry, estilo: Float32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.name = base.name;
  g.setIndex(base.index);
  for (const nome of Object.keys(base.attributes)) g.setAttribute(nome, base.attributes[nome]);
  g.setAttribute('aEstilo', new THREE.InstancedBufferAttribute(estilo, PASSO_ESTILO));
  g.setDrawRange(base.drawRange.start, base.drawRange.count);
  g.boundingBox = base.boundingBox;
  g.boundingSphere = base.boundingSphere;
  return g;
}

/**
 * Solta só o `aEstilo` e o estado de atributos (VAO) da geometria da malha:
 * o `dispose` do three apagaria também os buffers compartilhados de forma.
 */
function soltarGeometriaComEstilo(g: THREE.BufferGeometry): void {
  g.setIndex(null);
  for (const nome of Object.keys(g.attributes)) if (nome !== 'aEstilo') g.deleteAttribute(nome);
  g.dispose();
}

/**
 * Sobe agora os buffers de instância das malhas (sem desenhar nada): um
 * `render` de uma cena com uma cópia de cada malha que aponta para os MESMOS
 * atributos (o cache do three é por atributo), com material invisível,
 * `autoClear` desligado e sem fundo nem luz. A cópia é descartada junto com a
 * malha (o `dispose` dela é o que solta o buffer da GPU se a malha nunca
 * chegou a ser desenhada).
 */
function subirBuffersDaGrama(malhas: readonly THREE.InstancedMesh[]): void {
  const s = subida;
  if (!s || !OTIM.subirGramaNaMontagem || !malhas.length) return;
  for (const malha of malhas) {
    const copia = new THREE.InstancedMesh(malha.geometry, s.mat, 0);
    copia.instanceMatrix = malha.instanceMatrix;
    copia.instanceColor = malha.instanceColor;
    copia.frustumCulled = false;
    copia.matrixAutoUpdate = false;
    s.cena.add(copia);
    malha.addEventListener('dispose', () => copia.dispose());
  }
  const r = s.renderer;
  const limpa = r.autoClear;
  const alvo = r.getRenderTarget();
  r.autoClear = false;
  try {
    if (alvo !== null) r.setRenderTarget(null);
    r.render(s.cena, s.camera);
  } finally {
    if (alvo !== null) r.setRenderTarget(alvo);
    r.autoClear = limpa;
    s.cena.clear();
  }
}

/**
 * Cria o SISTEMA da grama: os três materiais (com os patches de nuvem + grama),
 * os uniforms vivos, as geometrias e a textura do cartão. Uma vez por cena —
 * as janelas do streaming só criam os `InstancedMesh` e a máscara.
 *
 * Compartilhar importa no shift: a janela seguinte já encontra o programa
 * compilado e a textura na GPU; sem isso, cada troca recompilava/reenviava.
 */
export function criarSistemaGrama(
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms
): SistemaGrama {
  const g = lerGrama(cfg);
  const f = lerFlor(cfg);

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por REFERÊNCIA: o splat sobe em `chao.atualizar` e a grama vê.
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(0, 0) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(LARGURA, ALTURA) },
    // Vento: a cena (`mundo_chunks.ts`) troca estes três pelos objetos do vento das árvores.
    uVentoTime: { value: 0 },
    uVentoDir: { value: new THREE.Vector2(1, 0.18).normalize() },
    uVentoForca: { value: 0.38 },
    uVentoAmp: { value: g.vento },
    // O cartão tem 1,05 de largura: a mesma amplitude da cerda, em espaço local,
    // viraria o dobro do balanço. 0,75 × a amplitude das cerdas compensa.
    uCartaoVento: { value: g.vento * 0.75 },
    uGramaAbre: { value: g.abre },
    uGramaEncurta: { value: g.neve_encurta },
    uGramaMolhado: { value: g.molhado_escurece },
    uGramaA: { value: new THREE.Vector3(...g.cores[0][0]) },
    uGramaB: { value: new THREE.Vector3(...g.cores[0][1]) },
    // Flores.
    uFlor: { value: 1 },
    // R11: o botão FLORES NO VENTO (o mesmo objeto da rasteira do cenário vivo).
    uFloresNoVento,
    uFlorVento: { value: Math.max(0.01, f.tamanho * 1.2) },
    uFlorA: { value: new THREE.Vector3(...f.cores[0]) },
    uFlorB: { value: new THREE.Vector3(...(f.cores[1] ?? f.cores[0])) },
    uFlorC: { value: new THREE.Vector3(...(f.cores[2] ?? f.cores[0])) },
    // E5: a lâmina pintada. Os números vêm de `configurarEstilo`.
    uGramaAltura: { value: 1 },
    uGramaLargura: { value: 1 },
    uGramaBaseTom: { value: 1 },
    uGramaPontaTom: { value: 1 },
    uGramaBaseCor: { value: new THREE.Vector3(1, 1, 1) },
    uGramaVariacao: { value: 1 },
    // E8: fração do matiz pintado na estação atual (`grama_matiz_estacao`).
    uGramaMatiz: { value: 1 },
    // N3b: o junco e a ciperácea secam para a palha no outono e no inverno.
    uBeiraSecura: { value: 0 },
    // N3b: a subida da cheia (A7e, `Agua.sobeCheia`): o nenúfar boia com ela.
    uBeiraCheia: { value: 0 },
    // FL1c: 1 tira os cartões da moita da mata (a etapa `sub-bosque-fl1` do TESTE DE GPU).
    uSemMoitaMata: SEM_MOITA_MATA,
    // V1/B16: a passada do animal (`sim/passagem`): o `main.ts` copia
    // `Passagem.dados`, `Passagem.caixa` e `Passagem.grupos` (L1.12c) aqui a
    // cada quadro. Raio < 0: nada.
    uPassagem: { value: new Float32Array(PASSAGEM_AMOSTRAS * 4) },
    uPassagemCaixa: { value: new Float32Array([0, 0, -1]) },
    uPassagemGrupos: { value: gruposDePassagemVazios() },
    // V2: as bandas de rajada do clima (`Vento.bandasDeRajada`), que o
    // `main.ts` copia aqui a cada quadro. Forca 0: nenhuma banda.
    uRajadas: { value: new Float32Array(RAJADAS_MAX * 4) },
    // V2b: as brisas espaçadas (`Vento.brisasPerto`) e a força de fundo do
    // vento SEM a rajada (o `uVentoForca` das árvores tem a rajada dentro).
    uBrisas: { value: new Float32Array(BRISAS_MAX * 4) },
    uVentoBase: { value: 0.2 },
    // B38: o sopro do bote (`sim/sopro`, `dadosDoSopro`): o `main` enche a
    // cada quadro; força 0, nada.
    uSopro: { value: new Float32Array(8) },
    // B50f: os sopros que a ponta soma (`sim/sopro_baixo`, onda e mola), o
    // MESMO objeto da flora e da rasteira; o `main` enche a cada quadro.
    uSoproBaixo: UNIFORME_SOPRO_BAIXO,
  };
  // As manchas e as clareiras são do CHÃO (mesmo objeto): piso e lâmina concordam.
  const estiloReserva = uniformsEstiloChao();
  for (const nome of NOMES_ESTILO_CHAO) uniforms[nome] = chao[nome] ?? estiloReserva[nome];
  let matizEstacao: readonly number[] = [1, 1, 1, 1];
  /** Chave da última mistura de estação escrita (AC10); NaN força reescrever. */
  let chaveEstacao = NaN;
  const configurarEstilo = (c: EstiloChao): void => {
    uniforms.uGramaAltura.value = c.gramaAltura;
    uniforms.uGramaLargura.value = c.gramaLargura;
    uniforms.uGramaBaseTom.value = c.gramaBase;
    uniforms.uGramaPontaTom.value = c.gramaPonta;
    matiz(c.gramaBaseCor, uniforms.uGramaBaseCor.value as THREE.Vector3);
    uniforms.uGramaVariacao.value = c.gramaVariacao;
    matizEstacao = c.gramaMatizEstacao;
    chaveEstacao = NaN;
  };
  configurarEstilo(ESTILO_PADRAO.chao);

  /**
   * O patch comum às três camadas: declara, injeta e a normal para cima.
   *
   * Encadeia DEPOIS do `onBeforeCompile` de antes (o da sombra de nuvem, quando
   * há): o anterior roda primeiro e as âncoras continuam existindo, então as
   * duas injeções convivem — o `color_fragment` da grama roda antes da
   * multiplicação da nuvem, e o `begin_vertex` da grama antes do `vNuvemXZ`.
   */
  const patch = (
    mat: THREE.Material,
    decl: string,
    vert: string,
    fragDecl: string,
    frag: string,
    chave: string
  ): void => {
    const anterior = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      anterior?.call(mat, shader, renderer);
      for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];
      shader.vertexShader = decl + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', vert);
      shader.fragmentShader = fragDecl + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', frag);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', NORMAL_CIMA);
      shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA);
    };
    // A chave do programa carrega a de antes (o `|nuvem`): sem isso os dois
    // materiais disputariam o mesmo programa em cache e um perderia a nuvem.
    const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
    mat.customProgramCacheKey = () => `${chaveAnterior}|${chave}`;
  };

  // CARPETE: material texturizado, com `alphaTest` (sem `transparent`: nada de
  // ordenar 52 mil instâncias por quadro) e normal imposta no fragmento.
  const texCartaoPintada = texturaDoCartao(texturaCartaoPintada());
  const matCartao = new THREE.MeshLambertMaterial({
    map: texCartaoPintada,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  matCartao.name = 'grama-cartao';
  // Sombra de nuvem ANTES do patch da grama (mesmos uniforms do chão/céu):
  // o encadeamento do patch da grama chama este `onBeforeCompile` primeiro.
  if (nuvens) comSombraDeNuvens(matCartao, nuvens);
  patch(
    matCartao,
    CARTAO_VERTICE_DECL,
    CARTAO_VERTICE_CODIGO,
    CARTAO_FRAGMENTO_DECL,
    CARTAO_FRAGMENTO_CODIGO,
    'grama-cartao'
  );
  comEstiloPorInstancia(matCartao);
  // L2.2: o pré-passe de profundidade do carpete (depois de TODOS os patches
  // do cartão: o clone compila pelo mesmo `onBeforeCompile`).
  const matCartaoPre = comPrepasseDeProfundidade(matCartao);
  // AC7: o quadrado ou o contorno, nos dois (`OTIM.cartaoAjustado`).
  comCartaoAjustado(matCartao);
  comCartaoAjustado(matCartaoPre);

  const matGrama = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  matGrama.name = 'grama';
  if (nuvens) comSombraDeNuvens(matGrama, nuvens);
  patch(
    matGrama,
    GRAMA_VERTICE_DECL,
    GRAMA_VERTICE_CODIGO,
    GRAMA_FRAGMENTO_DECL,
    GRAMA_FRAGMENTO_CODIGO,
    'grama'
  );
  comEstiloPorInstancia(matGrama);

  const matFlor = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  matFlor.name = 'flor';
  patch(matFlor, FLOR_VERTICE_DECL, FLOR_VERTICE_CODIGO, FLOR_FRAGMENTO_DECL, FLOR_FRAGMENTO_CODIGO, 'flor');
  // Fora da primavera a flor colapsa num ponto (uFlor = 0) e não pinta nada:
  // o material sai da lista de desenho — mas só depois de compilado uma vez,
  // para a primavera não chegar com um programa novo a montar.
  let florCompilada = false;
  const compilarFlor = matFlor.onBeforeCompile;
  matFlor.onBeforeCompile = (shader, renderer) => {
    florCompilada = true;
    compilarFlor.call(matFlor, shader, renderer);
  };

  // N3b: a beira (junco e ciperácea) — atlas pintado, `alphaTest` como o
  // carpete, sem `transparent`. Recebe sombra, não projeta.
  const texBeiraDados = texturaBeira();
  // R4: o atlas da beira com o mip PINTADO (o junco de longe com menos hastes
  // e mais grossas, `mipsDaBeira`); fixo desde o R19 (o mip do
  // `generateMipmap` de antes saiu com o botão JUNCO DE LONGE).
  const texBeiraLonge = new THREE.DataTexture(texBeiraDados.dados, texBeiraDados.largura, texBeiraDados.altura, THREE.RGBAFormat);
  texBeiraLonge.mipmaps = mipsDaBeira(texBeiraDados).map((n) => ({ data: n.dados, width: n.width, height: n.height })) as unknown as ImageData[];
  texBeiraLonge.flipY = false;
  texBeiraLonge.colorSpace = THREE.SRGBColorSpace;
  texBeiraLonge.wrapS = THREE.ClampToEdgeWrapping;
  texBeiraLonge.wrapT = THREE.ClampToEdgeWrapping;
  texBeiraLonge.magFilter = THREE.LinearFilter;
  texBeiraLonge.minFilter = THREE.LinearMipmapLinearFilter;
  texBeiraLonge.generateMipmaps = false;
  texBeiraLonge.needsUpdate = true;
  const matBeira = new THREE.MeshLambertMaterial({ map: texBeiraLonge, alphaTest: 0.4, side: THREE.DoubleSide });
  matBeira.name = 'grama-beira';
  if (nuvens) comSombraDeNuvens(matBeira, nuvens);
  patch(matBeira, BEIRA_VERTICE_DECL, BEIRA_VERTICE_CODIGO, BEIRA_FRAGMENTO_DECL, BEIRA_FRAGMENTO_CODIGO, 'grama-beira');
  comBoiaSobreALamina(matBeira);
  // AC9: atributos de vértice compactos (f16, int8, uint16), mesmo shader.
  const geoBeira = compactarGeometria(geometriaBeira());
  // B40: a faixa do junco na água (uma malha por chunk com junco na água).
  const matFaixaJunco = materialFaixaJunco();

  // Geometrias fixas: a lâmina/curva não depende da janela, só das matrizes.
  const geoCartoes = compactarGeometria(geometriaCartao());
  const geoTufos = compactarGeometria(geometriaCerdas(g.largura));
  // AC3: a espessura mínima na cerda; a 2ª ponta entra e sai com a chave.
  comLaminaMinima(matGrama, uniforms, (ligada) => trocarPontaDasCerdas(geoTufos, ligada));
  const geoFlores = compactarGeometria(geometriaFlor());
  // AC5: mediump no fragmento, por último na cadeia (o texto de todos os patches já está lá).
  for (const m of [matCartao, matGrama, matFlor, matBeira]) comMediumpNoFragmento(m, MEDIUMP_GRAMA);

  const malhas = (lote: LoteGrama, origemLote: [number, number]): MalhasGrama => {
    const grupo = new THREE.Group();
    grupo.name = 'grama';

    // UMA MALHA POR BALDE (2026-12-03): antes eram três malhas do tamanho da
    // janela com `frustumCulled = false` — as ~140 mil instâncias eram
    // desenhadas em todo quadro, e a câmera ortográfica vê uma fração da janela.
    // Agora cada balde (L2.1: cada trecho do chunk) tem a sua caixa e a sua
    // esfera, e o three descarta os que estão fora da tela.
    // L2.3: o lote do Worker já vem com o estilo por instância. Sem ele (lote
    // da janela, testes) ou feito com outros números, estiliza aqui com os de
    // agora (os uniforms do chão).
    const estiloAgora: ParamsEstiloGrama = {
      manchaEscala: uniforms.uChaoManchaEscala.value as number,
      terraEscala: uniforms.uChaoTerraEscala.value as number,
      terraLimiar: uniforms.uChaoTerraLimiar.value as number,
    };
    if (!lote.estiloCartoes || !lote.estiloTufos || !mesmoEstilo(lote.estiloDe, estiloAgora)) estilizarLote(lote, estiloAgora);
    const { baldes } = lote;
    // L2.1 (2026-12-15, corrigido): o lote do chunk é UM balde de 16 u em
    // trechos contíguos da ordem de antes (`baldes.trechos`, ver
    // `sim/mapa/grama_chunk`): cada trecho é uma malha com a sua caixa, todas
    // com a esfera do chunk — a ordem dos opacos e a das instâncias ficam as
    // de antes (empates de profundidade iguais). A chave `subBaldesGrama`
    // desligada volta a recortar pela caixa do chunk inteiro. No lote da
    // janela (baldes de 16 sem trechos) cada balde é o seu próprio "pai".
    const colunas = baldes.colunas;
    const nBaldes = baldes.cortesCartoes.length - 1;
    const trechos = baldes.trechos;
    const todosCortes = [baldes.cortesCartoes, baldes.cortesTufos, baldes.cortesFlores, baldes.cortesBeira ?? Uint32Array.of(0, 0)];
    const temInstancia = (b: number): boolean => todosCortes.some((c) => b + 1 < c.length && c[b + 1] > c[b]);
    const esfera = (x0: number, z0: number, lado: number, yMin0: number, yMax0: number): THREE.Sphere => {
      const meio = lado / 2;
      const yMin = yMin0;
      const yMax = yMax0 + ALTURA_MAX_INSTANCIA;
      const centro = new THREE.Vector3(x0 + meio, (yMin + yMax) / 2, z0 + meio);
      const horizontal = meio + FOLGA_BALDE;
      const vertical = (yMax - yMin) / 2 + FOLGA_BALDE;
      return new THREE.Sphere(centro, Math.sqrt(2 * horizontal * horizontal + vertical * vertical));
    };
    const caixa = (x0: number, z0: number, x1: number, z1: number, yMin: number, yMax: number): THREE.Box3 =>
      new THREE.Box3(
        new THREE.Vector3(x0 - FOLGA_BALDE, yMin - FOLGA_BALDE, z0 - FOLGA_BALDE),
        new THREE.Vector3(x1 + FOLGA_BALDE, yMax + ALTURA_MAX_INSTANCIA + FOLGA_BALDE, z1 + FOLGA_BALDE)
      );
    /** O balde de 16 u (`colunas` × `linhas`) que contém o balde/trecho `b`. */
    const paiDe = (b: number): number => (trechos ? 0 : b);
    /** A esfera (ordem dos opacos, sempre a do pai) e as caixas de folga fixa do balde `b` e do pai. */
    const formasDoBalde = (b: number): { esferaPai: THREE.Sphere; caixa: THREE.Box3; caixaPai: THREE.Box3 } => {
      const pai = paiDe(b);
      let yMin = Infinity;
      let yMax = -Infinity;
      for (let b2 = 0; b2 < nBaldes; b2++) {
        if (paiDe(b2) !== pai || !temInstancia(b2)) continue;
        yMin = Math.min(yMin, baldes.yMin[b2]);
        yMax = Math.max(yMax, baldes.yMax[b2]);
      }
      const xp = origemLote[0] + (pai % colunas) * baldes.lado;
      const zp = origemLote[1] + Math.floor(pai / colunas) * baldes.lado;
      const caixaPai = caixa(xp, zp, xp + baldes.lado, zp + baldes.lado, yMin, yMax);
      return {
        esferaPai: esfera(xp, zp, baldes.lado, yMin, yMax),
        // O trecho: o retângulo das posições dele (o Worker mede) e os y dele.
        caixa: trechos
          ? caixa(trechos[b * 4], trechos[b * 4 + 1], trechos[b * 4 + 2], trechos[b * 4 + 3], baldes.yMin[b], baldes.yMax[b])
          : caixaPai,
        caixaPai,
      };
    };
    const camada = (
      nome: 'cartoes' | 'tufos' | 'flores' | 'beira',
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrizes: Float32Array,
      cortes: Uint32Array,
      recebeSombra: boolean,
      /** N3b: 3 números por instância para o `instanceColor` (tipo, tom). */
      tons?: Float32Array,
      /** L2.3: o estilo por instância (`PASSO_ESTILO` números) do cartão e da cerda. */
      estilo?: Float32Array,
      /** L2.2: o material do pré-passe (só o cartão): cada malha ganha a gêmea. */
      matPre?: THREE.Material
    ): { grupo: THREE.Group; malhas: THREE.InstancedMesh[] } => {
      const sub = new THREE.Group();
      sub.name = nome;
      // C9: nada da grama se move; a matriz (identidade) é feita uma vez.
      sub.matrixAutoUpdate = false;
      sub.updateMatrix();
      const malhas: THREE.InstancedMesh[] = [];
      const indiceCamada = CAMADAS_GRAMA.indexOf(nome);
      for (let b = 0; b + 1 < cortes.length; b++) {
        const inicio = cortes[b];
        const fim = cortes[b + 1];
        if (fim <= inicio) continue;
        const n = fim - inicio;
        // Nasce com 0: o construtor com n alocaria n matrizes identidade (e as
        // escreveria uma a uma) só para trocá-las pela vista abaixo.
        const geoMalha = estilo
          ? geometriaComEstilo(geo, estilo.subarray(inicio * PASSO_ESTILO, fim * PASSO_ESTILO))
          : geo;
        const malha = new THREE.InstancedMesh(geoMalha, mat, 0);
        if (geoMalha !== geo) malha.addEventListener('dispose', () => soltarGeometriaComEstilo(geoMalha));
        malha.count = n;
        malha.name = `${nome}:${b}`;
        malha.castShadow = false;
        // Cartão e cerda recebem sol/árvore/objeto e a sombra de nuvem; não
        // projetam (custo/alfa). A flor não recebe.
        malha.receiveShadow = recebeSombra;
        // A vista do mesmo buffer (sem cópia): cada malha sobe só o seu trecho.
        malha.instanceMatrix = new THREE.InstancedBufferAttribute(
          matrizes.subarray(inicio * 16, fim * 16),
          16
        );
        if (tons) malha.instanceColor = new THREE.InstancedBufferAttribute(tons.subarray(inicio * 3, fim * 3), 3);
        malha.matrixAutoUpdate = false;
        malha.updateMatrix();
        const formas = formasDoBalde(b);
        // A esfera só ordena os opacos (o recorte é pela caixa): a do balde de
        // 16 u, igual para os trechos do chunk. Empatados na distância, eles
        // são desenhados um atrás do outro pela ordem de criação (`id`), e as
        // instâncias chegam à GPU na ordem de antes.
        malha.boundingSphere = formas.esferaPai;
        malha.frustumCulled = true;
        // Recorte pela CAIXA do balde, não pela esfera (que, num balde chato,
        // sobra ~5 u para os lados e ~13 u para cima e para baixo). C7: a
        // caixa real da camada no balde, com a escala do estilo de agora e a
        // folga do que o shader mexe (`caixaRealDaGrama`).
        const real = baldes.extensao && indiceCamada >= 0
          ? baldes.extensao.subarray((indiceCamada * nBaldes + b) * EXTENSAO_POR_BALDE, (indiceCamada * nBaldes + b + 1) * EXTENSAO_POR_BALDE)
          : null;
        const caixaReal = new THREE.Box3();
        const caixaDoRecorte = (): THREE.Box3 => !OTIM.subBaldesGrama
          ? formas.caixaPai
          : real && OTIM.caixaRealGrama
            ? caixaRealDaGrama(real, nome, uniforms, caixaReal)
            : formas.caixa;
        malha.intersectsFrustum = function (this: THREE.InstancedMesh, frustum: THREE.Frustum): boolean {
          return frustum.intersectsBox(_caixaGrama.copy(caixaDoRecorte()).applyMatrix4(this.matrixWorld));
        };
        // L3.2: a mesma caixa entra na caixa do chunk (`recorte_chunks`).
        definirVolumeDeRecorte(malha, { caixa: caixaDoRecorte, dono: malha });
        // L2.2 [reserva]: a grama antes do chão (o chão vai a `LessDepth`).
        Object.defineProperty(malha, 'renderOrder', {
          configurable: true,
          get: (): number => (OTIM.gramaAntesDoChao ? ORDEM_GRAMA_ANTES_DO_CHAO : 0),
          set: (): void => {},
        });
        sub.add(malha);
        malhas.push(malha);
        // A gêmea mora no mesmo grupo: some junto quando o grupo `grama` é
        // escondido (medidor `?perf=1`). Fora de `camadas`: não é uma malha
        // a mais de grama para quem conta.
        if (matPre) sub.add(gemeaDePrepasse(malha, matPre));
      }
      grupo.add(sub);
      return { grupo: sub, malhas };
    };
    const cartoes = camada(
      'cartoes',
      geoCartoes,
      matCartao,
      lote.matrizesCartoes,
      baldes.cortesCartoes,
      true,
      undefined,
      lote.estiloCartoes,
      matCartaoPre
    );
    const tufos = camada('tufos', geoTufos, matGrama, lote.matrizesTufos, baldes.cortesTufos, true, undefined, lote.estiloTufos);
    const flores = camada(
      'flores',
      geoFlores,
      matFlor,
      lote.matrizesFlores,
      baldes.cortesFlores,
      false
    );
    const beira = camada(
      'beira',
      geoBeira,
      matBeira,
      lote.matrizesBeira ?? new Float32Array(0),
      baldes.cortesBeira ?? Uint32Array.of(0, 0),
      true,
      lote.tonsBeira ?? new Float32Array(0)
    );
    const camadas: CamadasGrama = {
      cartoes: cartoes.malhas,
      tufos: tufos.malhas,
      flores: flores.malhas,
      beira: beira.malhas,
    };
    // B40: a faixa do junco na água do chunk, numa malha só (fora de
    // `camadas`: não é instância de grama para quem conta).
    const geoSombra = geometriaFaixaJunco(lote.faixaJunco);
    if (geoSombra) {
      const sombra = new THREE.Mesh(geoSombra, matFaixaJunco);
      sombra.name = 'sombra-junco';
      sombra.renderOrder = SOMBRA_JUNCO.ordem;
      sombra.castShadow = false;
      sombra.receiveShadow = false;
      sombra.matrixAutoUpdate = false;
      sombra.updateMatrix();
      grupo.add(sombra);
    }
    // C8 [reserva]: os buffers sobem aqui, na etapa de montagem, e não no
    // quadro em que o trecho entra na tela.
    subirBuffersDaGrama([...camadas.cartoes, ...camadas.tufos, ...camadas.flores, ...camadas.beira]);
    return {
      grupo,
      camadas,
      tufos: lote.tufos,
      cartoes: lote.cartoes,
      flores: lote.flores,
      beira: lote.beira ?? 0,
      dispose: (): void => {
        for (const malha of [...camadas.cartoes, ...camadas.tufos, ...camadas.flores, ...camadas.beira]) malha.dispose();
        geoSombra?.dispose();
      },
    };
  };

  const atualizar = (estacao: number, clima: EstadoClima | null): void => {
    // Virada suave (AC10): `estacao` pode ser a posição contínua
    // (`EstadoTempo.posicaoEstacao`); nos primeiros `dias_de_virada` a
    // paleta, o matiz e a secura da beira vão da estação anterior à atual,
    // na mesma rampa das copas. Só uniforms: nada de passe nem textura novos.
    const { de, para, t, atual: est } = misturaDeEstacao(estacao, g.cores.length);
    // Só reescreve quando anda 1/512 da rampa (os uniforms são de todos os baldes).
    const chave = de * 1024 + Math.round(t * 512);
    if (chave !== chaveEstacao) {
      chaveEstacao = chave;
      const [a0, b0] = g.cores[de];
      const [a1, b1] = g.cores[para];
      (uniforms.uGramaA.value as THREE.Vector3).set(a0[0], a0[1], a0[2]).lerp(_corPara.set(a1[0], a1[1], a1[2]), t);
      (uniforms.uGramaB.value as THREE.Vector3).set(b0[0], b0[1], b0[2]).lerp(_corPara.set(b1[0], b1[1], b1[2]), t);
      const m0 = matizEstacao[Math.min(3, de)] ?? 1, m1 = matizEstacao[Math.min(3, para)] ?? 1;
      uniforms.uGramaMatiz.value = m0 + (m1 - m0) * t;
      const s0 = BEIRA_SECURA[Math.min(3, de)] ?? 0, s1 = BEIRA_SECURA[Math.min(3, para)] ?? 0;
      uniforms.uBeiraSecura.value = s0 + (s1 - s0) * t;
    }
    // Flores: só na primavera (estação 0) e nunca com neve no ar — a neve já
    // chega no splat, mas uma flor branca abrindo no meio da nevada seria
    // mentira. Fora disso o `uFlor` zera e o triângulo colapsa.
    const neveAgora = clima && Number.isFinite(clima.neve) ? Math.max(0, clima.neve) : 0;
    uniforms.uFlor.value = est === 0 && neveAgora < 0.15 ? 1 : 0;
    matFlor.visible = uniforms.uFlor.value === 1 || !florCompilada;
  };

  const criar = (campos: CamposGrama, lote: LoteGrama, aplicarNoChao = true): Grama => {
    const mascara = texturaMascara(campos.mascara, campos.largura, campos.altura);

    // O chão compartilha a máscara pelo MESMO objeto de uniform (o `chao_view`
    // já criou um 1×1 preto): trocar aqui o `.value` basta, sem recriar nada.
    if (aplicarNoChao) {
      if (chao.tMascaraGrama) chao.tMascaraGrama.value = mascara;
      else chao.tMascaraGrama = { value: mascara };
    }
    const m = malhas(lote, campos.origem);
    const grupo = m.grupo;
    const camadas = m.camadas;

    // Estado inicial (primavera): a grama já nasce colorida antes do primeiro
    // quadro, igual ao chão, que começa com a tinta da primavera.
    atualizar(0, null);

    const dispose = (): void => {
      // Geometria/materiais/textura são do SISTEMA (a cena inteira); aqui só
      // a máscara e os buffers de instância desta janela morrem.
      mascara.dispose();
      m.dispose();
    };

    return {
      mesh: grupo,
      camadas,
      mascara,
      atualizar,
      uniforms,
      tufos: lote.tufos,
      cartoes: lote.cartoes,
      flores: lote.flores,
      dispose,
    };
  };

  return {
    uniforms,
    criar,
    malhas,
    atualizar,
    mascara: (bytes, largura, altura) => texturaMascara(bytes, largura, altura),
    configurarEstilo,
  };
}

/**
 * A GRAMA DE UMA JANELA, com o sistema já dado: máscara + os três
 * `InstancedMesh` sobre as matrizes prontas. É o que a pré-construção usa.
 */
export function criarGramaDoLote(
  sistema: SistemaGrama,
  campos: CamposGrama,
  lote: LoteGrama,
  aplicarNoChao = false
): Grama {
  return sistema.criar(campos, lote, aplicarNoChao);
}

/**
 * Cria a grama da cena (compatível com a chamada antiga): prepara os campos,
 * semeia, e monta um sistema próprio. O jogo em chunks usa o sistema
 * compartilhado (`criarSistemaGrama` + `criarGramaDoLote`).
 *
 * `celulas` é o mapa de símbolos (`cena.mundo.celulas` / `mundo.celulas`);
 * `chao` são os uniforms VIVOS do `chao_view` (splat, canto e tamanho do mundo
 * entram por referência — nada é copiado) e recebe de volta a máscara em
 * `tMascaraGrama`. `cfg` é o `dados/superficie.json` inteiro (seção `visual`).
 */
export function criarGrama(
  celulas: string[],
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms,
  opcoes: GramaOpcoes = {}
): Grama {
  const g = lerGrama(cfg);
  // O canto do mundo vem do chão: a máscara e o splat têm de cair no mesmo
  // lugar, senão a grama abre caminho no lugar errado.
  const origem = origemDoChao(chao, g.origem);
  const campos = prepararCamposGrama(celulas, {
    origem,
    terrenos: opcoes.terrenos,
    yNivel1: opcoes.yNivel1,
    niveis: opcoes.niveis,
  });
  const lote = instanciarGrama(campos, cfg);
  const sistema = criarSistemaGrama(chao, cfg, nuvens);
  return sistema.criar(campos, lote, true);
}
