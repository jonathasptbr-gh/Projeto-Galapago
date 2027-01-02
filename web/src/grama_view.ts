import * as THREE from 'three';
import type { ChaoUniforms } from './chao_view';
import { glslHash, glslPontilhado } from './glsl_comum';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { antesDeDesenhar, comGemeaDePrepasse, defineDaChave, encadearRemendo, remendar } from './remendo';
import type { EstadoClima } from './sim/clima';
import { ESTILO_PADRAO, type EstiloChao } from './estilo';
import { GLSL_COR_MEDIA_GRAMA, UNIFORMES_COR_MEDIA, tingirGrama } from './cor_grama';
import { glslFolgaNaSombra } from './luz_folha';
import { GLSL_ESTILO_CHAO, NOMES_ESTILO_CHAO, matiz, uniformsEstiloChao } from './estilo_chao';
import { ALFA_BEIRA, CARTAO_CONTORNO, mipsDaBeira, mipsDoCartao, texturaBeira, texturaCartaoPintada } from './grama_textura';
import { lerFlor, lerGrama } from './sim/vegetacao';
import { misturaDeEstacao } from './sim/tempo';
import { BEIRA_COLUNAS, PAR_ALTURA, PAR_DESLOCA, TOM_MOITA_MATA, TUFO_AFINA } from './sim/mapa/beira_plantas';
import { FAIXA_JUNCO, FLOATS_FAIXA, verticesSemCheia } from './sim/mapa/abrigo_junco';
import { GLSL_PASSAGEM, PASSAGEM_RAIO } from './sim/passagem';
import { HASTE_MACIO } from './sim/fronde';
import { ABRE_TRILHA, DESLOCA_TRILHA, GLSL_TRILHA_BAIXA, PASSO_FORA } from './sim/trilha_baixa';
import { GLSL_QUEIMA, GLSL_QUEIMA_COR, UNIFORMES_QUEIMA } from './queima_grama';
import { GLSL_POCA_GRAMA, UNIFORMES_POCA_GRAMA } from './poca_grama';
import { BOIA_AFUNDA, BOIA_DESLIZA, BOIA_ERGUE, BOIA_GIRA, BOIA_LEVA, BOIA_TOMBA, GLSL_BOIA, criarOndasBoia } from './sim/boia_rastro';
import { GLSL_VENTO_PORTE, PORTES } from './sim/vento_porte';
import { FLOR_ACENO, GLSL_FLOR_VENTO } from './sim/flor_vento';
import { lerVolume } from './sim/relevo';
import { SOPRO_PONTA_TETO, alturaDoSopro } from './sim/sopro';
import { UNIFORMES_FORTE, UNIFORME_SOPRO_BAIXO, criarUniformesPassagem } from './flora_vento';
import { ALTURA, LARGURA } from './sim/natureza';
import { definirVolumeDeRecorte, volumeDeRecorte } from './recorte_chunks';
import { registrarRecorteGrama } from './recorte_grama';
import type { LoteGrama } from './sim/grama_lote';
import { GramaPisada, type Pisada } from './grama_pisada';
import { criarSistemaPedras, type SistemaPedras } from './chao_pedras_view';
import { deUmaVez, type AosPoucos } from './sim/aos_poucos';
import { criarSistemaTerra, type SistemaTerra } from './terra_solta_view';
import { criarSistemaFolhas, type SistemaFolhas } from './folhas_chao_view';
import {
  CARTAO_INCLINA,
  CERDA_ALTURA,
  CERDA_MEIO,
  EXTENSAO_POR_BALDE,
  LAMINAS_CERDA,
  laminaDaCerda,
  pontosBeira,
  pontosCartao,
  pontosCerdas,
  esbeltezDaBeira,
  pontosDaBeira,
  pontosFlor,
} from './sim/grama_caixas';
import { OTIM } from './otim';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import { compactarGeometria } from './atributos_compactos';
import { MEDIUMP_GRAMA, comMediumpNoFragmento } from './fragmento_mediump';
import { CHEIA_MAX, pesoCheia } from './sim/chuva_agua';
import { PASSO_ESTILO, alturaDosFios, cobertoDeFios, coberturaDosFios, gradeDosFios, mesmoEstilo, quenteNaGrade, type ParamsEstiloGrama } from './sim/grama_estilo';
import { estilizarNoLugar } from './sim/mapa/estilo_no_lugar';

/**
 * GRAMA — a metade de desenho.
 *
 * O gramado é CHEIO: o chão não aparece entre as lâminas. Quem planta é
 * `sim/grama_lote`; aqui são **quatro camadas de instâncias** (cartões, cerdas,
 * flores e beira), uma malha por balde (no jogo, por trecho do chunk) em cada
 * uma, mais a faixa do junco na água:
 *
 * 1. **CARPETE** (`cartoes` no JSON): muitos tufos curtos e largos (1,05 × 0,34
 *    unidade) desenhados em cartões TEXTURIZADOS — 2 quadrados cruzados e
 *    inclinados (4 triângulos por instância, 8 vértices). A textura de 128×128
 *    é **gerada em código** (`grama_textura.ts`, LCG, sem asset e sem cache de
 *    URL no `sw.js`) e desenha `CARTAO_PINTADO_LAMINAS` pinceladas curvas,
 *    afiladas e de larguras e alturas diferentes: alfa com `alphaTest` 0,3,
 *    cantos transparentes, silhueta orgânica. É esta camada que FECHA o piso.
 * 2. **CERDAS** (`por_celula`): os tufos de lâminas de GEOMETRIA, curvas (2
 *    segmentos, base larga, ponta fina, verga por lâmina) e em leque de 120°
 *    com giros, inclinações e alturas diferentes. São 9 triângulos por tufo (3
 *    lâminas × 3; 12 com a ponta aberta do AC3) — é a camada que dá leitura 3D
 *    de perto.
 * 3. **FLORES** (`flores`): só na primavera (`uFlor`).
 * 4. **BEIRA** (N3b): junco, ciperácea, arbusto e o que boia, num atlas
 *    próprio.
 *
 * Custos que foram respeitados:
 *
 * - **Vértice manda, não triângulo.** Cada cartão gasta **UMA** amostra de
 *   splat (a base: `A` pegada, `R` neve, `G` umidade) porque são 8 vértices ×
 *   ~52 mil instâncias; as cerdas continuam com **três** (base + 2 do gradiente
 *   de `A`), que é o teto combinado, porque são a camada que abre caminho.
 * - **Nenhum material próprio nas camadas**: cada uma é um
 *   `MeshLambertMaterial` remendado (`remendo.ts`), com o seu programa. O
 *   cartão e a beira somam a textura (`map`) e o `alphaTest` do three — sem
 *   `transparent`, então sem ordenação por quadro.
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
 * garante que cartão e cerda não nascem em água, rocha ou areia.
 *
 * **Sombras de verdade**: cartão, cerda e beira RECEBEM sombra (a flor não),
 * então o sol, as árvores, os objetos e a sombra de nuvem
 * (`comSombraDeNuvens`, encadeado ANTES deste patch) escurecem a grama.
 * Nenhuma projeta: grama fina não paga o passe de sombra (alfa, centenas de
 * milhares de triângulos), e a sombra ENTRE lâminas é a artificial acima.
 */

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
   * Grupo com um subgrupo por camada (`cartoes`, `tufos`, `flores`, `beira`) e,
   * onde há junco na água, a malha da faixa. Cada subgrupo tem um
   * `InstancedMesh` por balde com instâncias (no lote do chunk, por trecho
   * contíguo do balde, L2.1), com a caixa do balde: a câmera descarta o que
   * está fora da tela.
   */
  mesh: THREE.Object3D;
  /** As mesmas malhas do `mesh`, por camada, na ordem dos baldes. */
  camadas: CamadasGrama;
  /** R8, um texel por célula da janela (`texturaMascara`). */
  mascara: THREE.DataTexture;
  /** Liga/desliga flor e troca a paleta da estação. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /**
   * Uniformes vivos. A cena (`mundo_chunks.ts`) religa `uVentoTime/uVentoDir`
   * nos MESMOS objetos do vento das árvores: a grama balança junto com a copa.
   */
  uniforms: Record<string, THREE.IUniform>;
  /** B100: `SistemaGrama.quenteEm`. */
  quenteEm(x: number, z: number): number | undefined;
  /** Há grama na tela neste ponto? Lê o lote carregado, nunca o mundo. */
  coberto(x: number, z: number): boolean;
  /** `SistemaGrama.alturaEm`. */
  alturaEm(x: number, z: number): number;
  /** `SistemaGrama.terraSolta`. */
  terraSolta: SistemaTerra;
  /** `SistemaGrama.pisar`. */
  pisar: SistemaGrama['pisar'];
  /** Quantos tufos de cerda foram semeados (orçamento/relatório). */
  tufos: number;
  /** Quantos cartões do carpete foram semeados (orçamento/relatório). */
  cartoes: number;
  /** Quantas flores foram semeadas. */
  flores: number;
  /** Solta a máscara e os buffers de instância; geometrias, materiais e texturas são do sistema e ficam. */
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
export const ALTURA_MAX_INSTANCIA = 1.8;
const _caixaGrama = new THREE.Box3();
const _corPara = new THREE.Vector3();

// D-L5: a grama lê a sombra do sol com UMA amostra (o `texture` de um
// `sampler2DShadow` já compara 2×2 texels com filtro), não as 5 do disco de
// Vogel do PCF do three. É o material com mais fragmentos por pixel (14–24
// camadas de cartão, todas sombreadas por causa do `discard`); a borda da
// sombra fica 1 texel mais dura, escondida no ruído das lâminas. O chão, os
// troncos e as copas seguem com as 5. Sem a âncora (outra versão do three),
// fica o trecho original. O trecho mora em `sombra_amostras`.

/** O sorteio por instância da cor e do AO. */
const HASH_GLSL = glslHash('hashGrama');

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
 *
 * Aqui, quanto a normal acompanha a inclinação da trilha (× o ângulo da ponta, ver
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
 * V1/B16: quanto a ponta abre (u de mundo) quando o animal passa, por porte.
 * O arbusto é firme; o junco, o mais alto, abre mais.
 */
export const ABRE_PASSAGEM = { capim: 0.24, junco: 0.32, ciperacea: 0.28, arbusto: 0.14 } as const;

/** Número para o GLSL, com três casas. */
const f3 = (n: number): string => n.toFixed(3);

/**
 * Funções comuns aos três shaders da grama (cartão, cerda, beira): o vento por
 * porte (`sim/vento_porte`), a passagem do animal (`sim/passagem`) e a volta
 * de um deslocamento de MUNDO para o espaço local da instância. Na encosta as
 * colunas x e z sobem com o chão (`seguirEncosta`): sem descontar a subida, a
 * planta abria e balançava menos quanto mais íngreme. Na instância tombada por
 * giro (o eixo y fora do prumo e a coluna z mais curta no plano) a coluna z é o
 * próprio tombo, e vale inteira; a da borda da beira só tomba o eixo y.
 */
const GLSL_COMUM = `${GLSL_QUEIMA}${GLSL_POCA_GRAMA}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_TRILHA_BAIXA}
vec2 paraLocalXZ(mat3 rot, vec2 w) {
  float lx = dot(rot[0].xz, rot[0].xz), lz = dot(rot[2].xz, rot[2].xz);
  vec3 k = vec3(1.0, step(1e-6 * rot[1].y * rot[1].y, dot(rot[1].xz, rot[1].xz)) * step(1e-3 * lx, abs(lx - lz)), 1.0);
  vec3 a = rot[0] * k, b = rot[2] * k, m = vec3(w.x, 0.0, w.y);
  float aa = max(dot(a, a), 1e-6), bb = max(dot(b, b), 1e-6), ab = dot(a, b), am = dot(a, m), bm = dot(b, m);
  return vec2(am * bb - bm * ab, bm * aa - am * ab) / max(aa * bb - ab * ab, 1e-9);
}
`;

// --- geometria --------------------------------------------------------------

// Os vértices (o leque da cerda, a inclinação do cartão) saem de
// `sim/grama_caixas`: o Worker mede com eles o alcance real de cada balde (C7).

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
  const pos: number[] = [];
  const uvs: number[] = [];
  const lado: number[] = [];
  for (let i = 0; i < LAMINAS_CERDA; i++) {
    const { ux, uz, meia, meiaMeio, pontos } = laminaDaCerda(i, largura);
    // Seis vértices por lâmina, sempre no mesmo bloco: os índices saem de
    // `indiceDasCerdas`. Os 5 pontos e a ponta de novo, no mesmo lugar (AC3:
    // com a espessura mínima as duas se abrem até 1 px na tela; sem ela, só a
    // primeira é usada).
    pos.push(...pontos, ...pontos.slice(-3));
    uvs.push(0, 0, 1, 0, 0, CERDA_MEIO, 1, CERDA_MEIO, 0, 1, 1, 1);
    // AC3: o meio-lado da linha (para a direita), igual nos dois vértices dela.
    // Na ponta, largura ~0 (só dá o lado da lâmina à conta do shader).
    lado.push(meia * ux, 0, meia * uz, meia * ux, 0, meia * uz);
    lado.push(meiaMeio * ux, 0, meiaMeio * uz, meiaMeio * ux, 0, meiaMeio * uz);
    lado.push(PONTA_LADO * ux, 0, PONTA_LADO * uz, PONTA_LADO * ux, 0, PONTA_LADO * uz);
  }
  const idx = indiceDasCerdas(OTIM.laminaMinima);
  const g = geometriaParaCima(pos, uvs);
  g.setAttribute(ATRIBUTO_LADO, new THREE.Float32BufferAttribute(lado, 3));
  g.setIndex(idx);
  return g;
}

/** Posição, `uv` e a normal (0, 1, 0) em todos os vértices. */
function geometriaParaCima(pos: number[], uv: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** O `uv` e o índice de dois quadrados cruzados (4 cantos cada, anti-horário a partir da base). */
const UV_CRUZADO = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
const INDICE_CRUZADO = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];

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
  // Quadrado A: largura em X, o topo verga para −Z; B: largura em Z, o topo verga para +X.
  const pos = pontosCartao();
  const uv = [...UV_CRUZADO];
  const indice = [...INDICE_CRUZADO];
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
  const g = geometriaParaCima(pos, uv);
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
  antesDeDesenhar(mat, (_renderer, _cena, _camera, geo) => {
    if (!geo?.drawRange) return;
    geo.drawRange.start = OTIM.cartaoAjustado ? INDICES_CARTAO : 0;
    geo.drawRange.count = INDICES_CARTAO;
  });
}

/**
 * A flor: o cabinho, a flor de lado e o cartão deitado (`pontosFlor`), com as
 * cinco pétalas e o miolo recortados no fragmento — 6 triângulos. A geometria
 * é medida em "unidades de tamanho" (1 = `tamanho` do JSON), então a matriz da
 * instância carrega só `tamanho · escala`.
 *
 * `vHaste` sai do `position.y` no shader (não de um atributo novo): cabinho
 * verde, pétala com a cor sorteada; `vFlorCartao` também (y ≥ 1,39), e o
 * `uv` só vale no cartão.
 */
export function geometriaFlor(): THREE.BufferGeometry {
  const cantos = pontosFlor();
  const pos: number[] = [];
  const uvs: number[] = [];
  for (let quad = 0; quad < 3; quad++) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const o = (quad * 4 + k) * 3;
      pos.push(cantos[o], cantos[o + 1], cantos[o + 2]);
      if (quad === 2) uvs.push(UV_CRUZADO[k * 2], UV_CRUZADO[k * 2 + 1]);
      else uvs.push(0, 0);
    }
  }
  return geometriaParaCima(pos, uvs);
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
  const g = geometriaParaCima(pontosBeira(), UV_CRUZADO);
  g.setIndex(INDICE_CRUZADO);
  return g;
}

let atlasBeira: THREE.DataTexture | null = null;
/** O atlas da beira na GPU, um só: a grama o desenha e a sombra das moitas recorta por ele. */
export function atlasDaBeira(): THREE.DataTexture {
  if (atlasBeira) return atlasBeira;
  const texBeiraDados = texturaBeira();
  // R4: o atlas da beira com o mip PINTADO (o junco de longe com menos hastes
  // e mais grossas, `mipsDaBeira`); fixo desde o R19, no lugar do
  // mip do `generateMipmap`.
  const tex = new THREE.DataTexture(texBeiraDados.dados, texBeiraDados.largura, texBeiraDados.altura, THREE.RGBAFormat);
  tex.mipmaps = mipsDaBeira(texBeiraDados).map((n) => ({ data: n.dados, width: n.width, height: n.height })) as unknown as ImageData[];
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  atlasBeira = tex;
  return tex;
}

/** FL1c: o uniforme que tira a moita da mata do desenho (só a etapa da GPU o liga). */
export const SEM_MOITA_MATA: { value: number } = { value: 0 };

/** Quanto o junco e a ciperácea secam (mistura para palha) por estação. */
const BEIRA_SECURA = [0, 0.06, 0.4, 0.62];

const BEIRA_VERTICE_DECL = `uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uBeiraCheia;
uniform float uSemMoitaMata;
uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
varying float vBeiraTom;
varying float vBeiraY;
varying float vBeiraLado;
varying float vBeiraJunco;
varying float vBeiraTufo;
varying vec3 vNormalCima;
${GLSL_COMUM}${GLSL_BOIA}`;

/** R62: a altura da moita, em lados do tufo: a do centro do tufo da ponta. */
export const MOITA_ALTURA = 1.4;
/** R62: até quanto (rad) o desenho do tufo gira no plano dele. */
const TUFO_GIRO = 3;
/** R62: quanto a luz do tufo vem do lado da moita em que ele está. */
const TUFO_FORA = 0.75;
/** R62: quanto ela muda de um canto ao outro do cartão; mais que isto, o canto de baixo olharia para o chão. */
const TUFO_REDONDA = 0.45;
/** R62: quanto da `ABRE_PASSAGEM` o tufo anda: ele vai inteiro, e a moita não pode descobrir quem está dentro. */
const TUFO_ABRE = 0.55;
/** R62: quanto (rad) cada passo da pose vira o cartão para o lado: com 7 poses, de −1,14 a 1,14 do rumo que sai da moita. */
const TUFO_VIRA = 0.38;
/** R62: quanto (rad) o cartão olha para cima, no pé da moita e no alto. */
const TUFO_DEITA = [0.1, 1.0] as const;
/** R62: quanto o tom varia de um cartão para o outro. */
const TUFO_VARIA = 0.5;
/** R62: o tom do miolo: escuro, é o fundo da folhagem. */
const MIOLO_TOM = -0.9;
/** R62: a cor no pé da moita e na ponta dela (× a da arte). */
const TUFO_TOM = [0.65, 1.5] as const;
/** R62: quanto acima da neve (u) sai o canto do tufo: o chão desce um pouco do centro ao canto. */
const NEVE_FOLGA = 0.05;

/**
 * O `instanceColor` (que o three liga sozinho com `USE_INSTANCING_COLOR`)
 * carrega o tipo do cartão (a coluna do atlas) e o tom; a coluna desloca o
 * `vMapUv` (o `uv_vertex` já rodou). O vento verga o topo (`uv.y²`) na
 * direção do vento, com um vaivém por instância.
 *
 * TUFOS da moita (tipos 6 e 7, R62): cada quadrado se recolhe ao centro do tufo
 * dele (o segundo, no canal b, como no junco), que anda com o vento e a passagem;
 * `comTufos` o abre depois do `project_vertex`: o miolo de frente para a câmera,
 * os de fora presos no mundo, pela pose do canal b.
 *
 * PLANOS (tipos 2 a 5: nenúfar, agrião e folhas da R6): o mesmo cartão cruzado, deitado — o quadrado em x vira
 * o plano xz (o `uv.y` vai para o z) e o quadrado em z colapsa num ponto
 * (2 triângulos degenerados, que a GPU descarta). Sem vento; sobe com a cheia
 * (`uBeiraCheia` = `Agua.sobeCheia`, a mesma subida de todo rio e lago fixo:
 * a matriz do nenúfar tem altura 1, então a subida é em unidades de mundo) e
 * balança 4 mm, para não ficar sob a lâmina da cheia.
 */
const BEIRA_VERTICE_CODIGO = `#include <begin_vertex>
      float beiraCol = 0.0;
      float beiraPar = 0.0;
      vBeiraTom = 0.5;
      #ifdef USE_INSTANCING_COLOR
        beiraCol = instanceColor.r;
        vBeiraTom = instanceColor.g;
        beiraPar = instanceColor.b;
      #endif
      // FL1c: a moita da mata leva o tom + ${TOM_MOITA_MATA} (beira_plantas.TOM_MOITA_MATA).
      float beiraMata = step(${(TOM_MOITA_MATA - 0.5).toFixed(1)}, vBeiraTom);
      vBeiraTom -= ${TOM_MOITA_MATA.toFixed(1)} * beiraMata;
      vBeiraLado = 1.0;
      vBeiraJunco = beiraCol < 0.5 ? 1.0 : 0.0;
      #ifdef USE_MAP
        vMapUv.x = (vMapUv.x + beiraCol) * ${(1 / BEIRA_COLUNAS).toFixed(6)};
      #endif
      float beiraPlano = step(1.5, beiraCol) * step(beiraCol, 5.5);
      vBeiraY = uv.y;
      vec3 beiraBase = vec3(0.0);
      mat3 beiraRot = mat3(1.0);
      #ifdef USE_INSTANCING
        beiraBase = instanceMatrix[3].xyz;
        beiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      // V1: o vento e a passagem do animal, em unidade de MUNDO, por porte
      // (junco, ciperácea, arbusto: sim/vento_porte e sim/passagem).
      float beiraArbusto = step(5.5, beiraCol);
      // L7 (B15) e R62: o segundo quadrado do junco é outro plano do molho, e o da
      // moita, outro tufo, com o deslocamento, o rumo e a altura decodificados do
      // canal b (beira_plantas.planoDoPar; altura 0: a instância tem um só e o
      // quadrado colapsa num ponto).
      bool beiraSegundo = (beiraCol < 0.5 || beiraArbusto > 0.5) && abs(position.x) < 0.01;
      vec2 parL = vec2(0.0);
      vec2 parRumo = vec2(1.0, 0.0);
      float parAlt = 1.0;
      if (beiraSegundo) {
        // Inteiro exato: somar 0,5 acima de 2²³ cai no par vizinho.
        float parK = beiraPar - 1.0;
        float parX = mod(parK, 32.0); parK = floor(parK / 32.0 + 0.001);
        float parZ = mod(parK, 32.0); parK = floor(parK / 32.0 + 0.001);
        float parA = mod(parK, 64.0) * ${((2 * Math.PI) / 64).toFixed(7)};
        float parH = mod(floor(parK / 64.0 + 0.001), 32.0);
        parL = vec2(parX, parZ) * ${((2 * PAR_DESLOCA) / 31).toFixed(7)} - ${PAR_DESLOCA.toFixed(4)};
        parAlt = parH < 0.5 ? 0.0 : ${PAR_ALTURA[0].toFixed(4)} + (parH - 1.0) * ${((PAR_ALTURA[1] - PAR_ALTURA[0]) / 30).toFixed(7)};
        parRumo = vec2(cos(parA), sin(parA));
      }
      // O pé: o da instância; na moita, o de cada tufo.
      vec3 beiraBaseMundo = (modelMatrix * vec4(beiraBase + beiraRot * vec3(parL.x, 0.0, parL.y) * beiraArbusto, 1.0)).xyz;
      float beiraFase = beiraBase.x * 0.5 + beiraBase.z * 0.37;
      float beiraFlex = beiraCol < 0.5 ? ${f3(PORTES.junco.flexivel)} : mix(${f3(PORTES.ciperacea.flexivel)}, ${f3(PORTES.arbusto.flexivel)}, beiraArbusto);
      float beiraTeto = beiraCol < 0.5 ? ${f3(PORTES.junco.teto)} : mix(${f3(PORTES.ciperacea.teto)}, ${f3(PORTES.arbusto.teto)}, beiraArbusto);
      float beiraRitmo = beiraCol < 0.5 ? ${f3(PORTES.junco.ritmo)} : mix(${f3(PORTES.ciperacea.ritmo)}, ${f3(PORTES.arbusto.ritmo)}, beiraArbusto);
      float beiraAbre = beiraCol < 0.5 ? ${f3(ABRE_PASSAGEM.junco)} : mix(${f3(ABRE_PASSAGEM.ciperacea)}, ${f3(ABRE_PASSAGEM.arbusto * TUFO_ABRE)}, beiraArbusto);
      float beiraAltura = max(length(beiraRot[1]), 0.05);
      float beiraPeso = pow(uv.y, 1.5);
      // O tufo anda inteiro: a moita toda balança no ritmo da altura dela, e o tufo, pela altura do centro dele.
      float tufoLado = length(beiraRot[0].xz);
      float tufoAlto = beiraAltura * parAlt / max(tufoLado, 1e-3);
      if (beiraArbusto > 0.5) {
        beiraAltura = ${f3(MOITA_ALTURA)} * tufoLado;
        beiraPeso = pow(clamp(tufoAlto / ${f3(MOITA_ALTURA)}, 0.0, 1.0), 1.5);
      }
      float beiraVento = clamp(beiraFlex * beiraAltura * ventoPorte(beiraBaseMundo.xz, beiraFase, beiraRitmo / sqrt(beiraAltura), beiraAltura), -beiraTeto, beiraTeto);
      // B38: o sopro do bote (sim/sopro), radial a partir da linha do bote.
      vec2 beiraEmpurra = uVentoDir * beiraVento + soproPonta(beiraBaseMundo.xz, beiraAltura);
      if (beiraPlano > 0.5) {
        transformed = abs(position.x) < 0.01 ? vec3(0.0) : vec3(position.x, 0.0, 0.5 - position.y);
        transformed.y += uBeiraCheia + 0.004 * sin(uVentoTime * 0.8 + beiraBase.x * 0.9 + beiraBase.z * 0.6);
        // R33: presa pelo talo, a folha tomba para o lado do toque, gira e quase não anda; cada ponta sobe com a onda sob ela.
        vec3 boiaPesa = boiaToque(beiraBaseMundo.xz);
        vec3 boiaPonta = (modelMatrix * vec4(beiraBase + beiraRot * transformed, 1.0)).xyz;
        vec2 boiaBraco = boiaPonta.xz - beiraBaseMundo.xz;
        float boiaGiro = ${f3(BOIA_GIRA)} * dot(boiaPesa.xy, vec2(cos(beiraFase * 9.0), sin(beiraFase * 9.0)));
        vec2 boiaVai = boiaPesa.xy * ${f3(BOIA_DESLIZA)} + boiaOnda(beiraBaseMundo.xz).xy * ${f3(BOIA_LEVA)} + boiaGiro * vec2(-boiaBraco.y, boiaBraco.x);
        float boiaSobe = dot(boiaBraco, boiaPesa.xy) * ${f3(BOIA_TOMBA)} - boiaPesa.z * ${f3(BOIA_AFUNDA)} + boiaOnda(boiaPonta.xz).z * ${f3(BOIA_ERGUE)};
        transformed += inverse(beiraRot) * vec3(boiaVai.x, boiaSobe, boiaVai.y);
      } else {
        vec3 beiraNormal = vec3(0.0, 0.0, 1.0);
        if (beiraArbusto > 0.5) transformed = vec3(parL.x, parAlt, parL.y);
        else if (beiraSegundo) {
          transformed = parAlt > 0.0
            ? vec3(parL.x + position.z * parRumo.x, position.y * parAlt, parL.y + position.z * parRumo.y)
            : vec3(0.0);
          beiraNormal = vec3(-parRumo.y, 0.0, parRumo.x);
        }
        // A passagem: cada vértice no próprio ponto (dobra por contato). O
        // junco pende e tem o pé cisalhado: a volta ao local é pela inversa.
        vec3 beiraRepouso = (modelMatrix * vec4(beiraBase + beiraRot * transformed, 1.0)).xyz;
        // O tufo inteiro lê um ponto só: macia, ou ele troca de lado num quadro quando o animal cruza o centro dele.
        beiraEmpurra += (beiraArbusto > 0.5 ? passagemRaio(beiraRepouso.xz, vec2(${f3(PASSAGEM_RAIO[0])}, ${f3(PASSAGEM_RAIO[1])}), ${f3(HASTE_MACIO)}) : passagemEm(beiraRepouso.xz)) * beiraAbre;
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
      // A moita da mata queima com o capim do lugar (o tufo desce ao chão e se fecha); a folha que boia, não.
      float beiraSobra = beiraPlano < 0.5 ? sobraDaQueima(beiraBaseMundo.xz) : 1.0;
      if (beiraArbusto > 0.5) transformed.y *= beiraSobra;
      else transformed *= beiraSobra;
      // FL1c: a etapa da GPU tira a moita da mata (triângulos degenerados: a GPU descarta).
      if (beiraMata * uSemMoitaMata > 0.5) transformed = vec3(0.0);
      ${NORMAL_CIMA_VERTICE}
      // R62: o canto do tufo a partir do centro dele, no mundo (comTufos o abre), girado para o desenho não se repetir.
      // O miolo olha para a câmera; os cartões de fora ficam presos no mundo, cada um virado para um lado.
      vBeiraTufo = 0.0;
      vec3 tufoAbre = vec3(0.0);
      if (beiraArbusto > 0.5) {
        vec2 tufoCanto = uv - 0.5;
        float tufoGiro = ${f3(TUFO_GIRO)} * sin(beiraBase.x * 37.0 + beiraBase.z * 53.0 + parAlt * 19.0);
        tufoCanto = mat2(cos(tufoGiro), sin(tufoGiro), -sin(tufoGiro), cos(tufoGiro)) * tufoCanto;
        vBeiraTufo = 1.0;
        vec2 tufoFora = normalize((mat3(modelMatrix) * (beiraRot * vec3(parRumo.x, 0.0, parRumo.y))).xz + vec2(1e-5, 0.0));
        float tufoPose = floor((beiraPar - 1.0) / 2097152.0);
        if (tufoPose < 0.5) {
          tufoAbre = (vec4(tufoCanto, 0.0, 0.0) * viewMatrix).xyz;
          vBeiraTom = ${f3(MIOLO_TOM)};
        } else {
          float tufoVira = (tufoPose - 4.0) * (beiraSegundo ? -${f3(TUFO_VIRA)} : ${f3(TUFO_VIRA)});
          vec2 tufoRumo = mat2(cos(tufoVira), sin(tufoVira), -sin(tufoVira), cos(tufoVira)) * tufoFora;
          float tufoDeita = mix(${f3(TUFO_DEITA[0])}, ${f3(TUFO_DEITA[1])}, clamp(tufoAlto / ${f3(MOITA_ALTURA)}, 0.0, 1.0)) + 0.25 * sin(tufoPose * 2.4);
          vec3 tufoNormal = vec3(tufoRumo.x * cos(tufoDeita), sin(tufoDeita), tufoRumo.y * cos(tufoDeita));
          vec3 tufoLargo = vec3(-tufoRumo.y, 0.0, tufoRumo.x);
          tufoAbre = tufoLargo * tufoCanto.x + cross(tufoLargo, tufoNormal) * tufoCanto.y;
          // Um pouco mais claro ou escuro que o vizinho: os planos se separam.
          vBeiraTom += ${f3(TUFO_VARIA)} * sin(tufoPose * 1.9 + (beiraSegundo ? 2.0 : 0.0));
          // De perfil o cartão se apaga, como o do junco.
          vec3 tufoOlho = isPerspectiveMatrix(projectionMatrix) ? normalize(cameraPosition - beiraBaseMundo - vec3(0.0, tufoAlto * tufoLado, 0.0)) : vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
          vBeiraLado = abs(dot(tufoNormal, tufoOlho));
        }
        vBeiraY = clamp((tufoAlto + 0.6 * tufoAbre.y) / ${f3(MOITA_ALTURA)}, 0.0, 1.0);
        // A luz é a da moita inteira, redonda, e não a de cada cartão.
        vNormalCima = normalize((viewMatrix * vec4(vec3(tufoFora.x, 0.0, tufoFora.y) * ${f3(TUFO_FORA)} + ${f3(TUFO_REDONDA)} * tufoAbre + vec3(0.0, 0.35 + vBeiraY, 0.0), 0.0)).xyz);
        tufoAbre *= tufoLado * (${f3(TUFO_AFINA[0])} - ${f3(TUFO_AFINA[1])} * tufoAlto) * beiraSobra * (1.0 - beiraMata * uSemMoitaMata);
      }`;

/**
 * R62: abre os tufos da moita (`tufoAbre`, no mundo) depois do
 * `project_vertex`: o vento, a passagem e o fogo já andaram o centro. A sombra é
 * lida em cada canto, não só no centro. Na neve (alta `neve` u onde o splat é
 * cheio), o canto que ficaria enterrado vem pelo raio da câmera até sair dela:
 * não muda de lugar na tela, e a neve lisa não corta o tufo numa linha reta.
 */
function comTufos(mat: THREE.Material, neve: number): void {
  encadearRemendo(mat, 'tufos', (shader) => remendar(shader, {
    vertice: [
      ['#include <project_vertex>', `#include <project_vertex>
      if (beiraArbusto > 0.5) {
        mvPosition.xyz += mat3(viewMatrix) * tufoAbre;
        float tufoNeve = texture2D(tSplat, (beiraBaseMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001))).r;
        if (tufoNeve > 0.0) {
          vec3 tufoVista = isPerspectiveMatrix(projectionMatrix) ? -normalize(mvPosition.xyz) : vec3(0.0, 0.0, 1.0);
          float tufoFunda = ${f3(neve + NEVE_FOLGA)} * tufoNeve - tufoAlto * tufoLado * beiraSobra - tufoAbre.y;
          mvPosition.xyz += tufoVista * max(0.0, tufoFunda) * smoothstep(0.0, 0.2, tufoNeve) / max(dot(tufoVista, viewMatrix[1].xyz), 0.3);
        }
        gl_Position = projectionMatrix * mvPosition;
      }`],
      ['#include <worldpos_vertex>', `#include <worldpos_vertex>
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        worldPosition.xyz += tufoAbre;
      #endif`],
    ],
  }));
}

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
 * (`agua_fundura.ALFA_LEITO`): a refração o trata como leito. A tela final
 * não usa o alfa (a composição sai com alfa 1).
 */
export const ALFA_BOIA = 0.25;

/** B2: liga o `BOIA_VIES` nos cartões planos que boiam; B6: marca-os como leito. */
export function comBoiaSobreALamina(mat: THREE.Material): void {
  encadearRemendo(mat, 'boia', (shader) => remendar(shader, {
    verticeDecl: 'varying float vBeiraBoia;\n',
    vertice: [['#include <project_vertex>', `#include <project_vertex>
      vBeiraBoia = beiraPlano;
      if (beiraPlano > 0.5) {
        float boiaDist = length(mvPosition.xyz);
        mvPosition.xyz *= max(0.0, 1.0 - ${BOIA_VIES.toFixed(3)} / max(boiaDist, 0.001));
        gl_Position = projectionMatrix * mvPosition;
      }`]],
    // B6 (lote L3): o que boia grava no alfa da cena a marca do leito: a
    // refração da lâmina o entorta junto com o chão do fundo.
    fragmentoDecl: 'varying float vBeiraBoia;\n',
    fragmento: [['#include <opaque_fragment>', `#include <opaque_fragment>
      if (vBeiraBoia > 0.5) gl_FragColor.a = ${ALFA_BOIA.toFixed(2)};`]],
  }));
}

/**
 * R23: a sombra do sol da moita sai dos próprios tufos, deitados, e o tufo da
 * tela cruza o deitado: sem folga, metade dele escurece num corte reto. A moita lê
 * o mapa esta distância (u) mais perto do sol: a sombra do vizinho, da copa e do
 * lado de trás da moita fica; a do tufo nele mesmo, não.
 */
export const FOLGA_SOMBRA_ARBUSTO = 0.4;

function comFolgaNaSombraDoArbusto(mat: THREE.Material): void {
  encadearRemendo(mat, 'folga-sombra-arbusto', (shader) => remendar(shader, {
    vertice: [['#include <shadowmap_vertex>', `#include <shadowmap_vertex>${glslFolgaNaSombra(`beiraArbusto * ${FOLGA_SOMBRA_ARBUSTO.toFixed(2)}`)}`]],
  }));
}

const BEIRA_FRAGMENTO_DECL = `uniform float uBeiraSecura;
varying float vBeiraTom;
varying float vBeiraY;
varying float vBeiraLado;
varying float vBeiraJunco;
varying float vBeiraTufo;
varying vec3 vNormalCima;
`;

/**
 * B8 (lote L3): o cartão de junco visto de lado (cosseno entre a normal e a
 * vista abaixo de `LADO_ATE`) se apaga num pontilhado de tela até sumir em
 * `LADO_DE`: a risca fina e nítida do cartão de perfil era o que desenhava
 * o X. O cartão de fora da moita (R62) se apaga igual. Sem MSAA não há alpha-to-coverage; o pontilhado faz o papel dele.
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
        float beiraRuido = ${glslPontilhado()};
        if (beiraRuido > smoothstep(${LADO_DE.toFixed(3)}, ${LADO_ATE.toFixed(3)}, vBeiraLado)) discard;
      }
      vec3 beiraCor = diffuseColor.rgb * (0.86 + 0.28 * vBeiraTom);
      // L7: o pé do junco é mais escuro (o molho faz sombra em si mesmo).
      // Com 14 hastes por plano a parte de baixo fecha quase toda; clara, a
      // parte dela sob a água lia como uma mancha pálida sobre o leito escuro.
      beiraCor *= mix(1.0, ${JUNCO_PE_ESCURO.toFixed(3)} + (1.0 - ${JUNCO_PE_ESCURO.toFixed(3)}) * smoothstep(0.0, ${JUNCO_PE_ATE.toFixed(3)}, vBeiraY), vBeiraJunco);
      // R62: a moita clareia do pé à ponta, como as copas.
      beiraCor *= mix(1.0, mix(${f3(TUFO_TOM[0])}, ${f3(TUFO_TOM[1])}, vBeiraY), vBeiraTufo);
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
 * Força e largura são os números fixos de `FAIXA_JUNCO`.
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
  g.setAttribute('aFaixa', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  // B59: na cheia o shader a sobe até isto.
  g.boundingSphere!.radius += CHEIA_MAX;
  return g;
}

/**
 * B59: a malha da faixa. Com o rio no nível normal, só os triângulos de sempre se desenham (os da cheia vêm no fim do buffer), e
 * a malha que só tem os da cheia some.
 */
export function malhaFaixaJunco(dados: Float32Array | undefined, mat: THREE.Material, cheia: { readonly value: number }): THREE.Mesh | null {
  const geo = geometriaFaixaJunco(dados);
  if (!dados || !geo) return null;
  const todos = dados.length / FLOATS_FAIXA, semCheia = verticesSemCheia(dados);
  const conta = (): number => (cheia.value > 0 ? todos : semCheia);
  const malha = new THREE.Mesh(geo, mat);
  geo.setDrawRange(0, conta());
  // O three lê o `drawRange` depois do `onBeforeRender` da malha.
  malha.onBeforeRender = (): void => geo.setDrawRange(0, conta());
  Object.defineProperty(malha, 'visible', { configurable: true, get: (): boolean => conta() > 0, set: (): void => {} });
  return malha;
}

/**
 * O material da faixa: multiplica a cor da tela (o alfa da cena fica). B59:
 * sobe com `cheia` (`uBeiraCheia`) e cobre a terra que ela alaga.
 */
export function materialFaixaJunco(cheia: { readonly value: number }): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: 'faixa-junco',
    uniforms: {
      uFaixaForca: { value: FAIXA_JUNCO.forca },
      uFaixaLargura: { value: FAIXA_JUNCO.largura },
      uFaixaSobe: { get value(): number { return cheia.value; } },
      uFaixaPeso: { get value(): number { return pesoCheia(cheia.value); } },
    },
    vertexShader: `attribute vec3 aFaixa;
uniform float uFaixaSobe;
varying vec3 vFaixa;
void main() {
  vFaixa = aFaixa;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, uFaixaSobe, 0.0), 1.0);
}`,
    fragmentShader: `uniform float uFaixaForca;
uniform float uFaixaLargura;
uniform float uFaixaSobe;
uniform float uFaixaPeso;
varying vec3 vFaixa;
void main() {
  float agua = max(clamp(vFaixa.y, 0.0, 1.0), uFaixaPeso * smoothstep(0.0, ${FAIXA_JUNCO.lamina.toFixed(3)}, vFaixa.z + uFaixaSobe));
  float f = (1.0 - smoothstep(0.0, uFaixaLargura, vFaixa.x)) * agua;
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
  // A chave OTIM.sombraJunco (a etapa `grama-sem-sombra-junco` da GPU) liga e desliga sem refazer a malha.
  Object.defineProperty(m, 'visible', { configurable: true, get: (): boolean => OTIM.sombraJunco, set: (): void => {} });
  return m;
}

// --- shader do carpete (cartões) -------------------------------------------

/**
 * L2.3: o estilo estático da instância (`aEstilo` = quente, terra, campo), feito no
 * preparo do lote (`sim/grama_estilo`), no lugar dos hashes por vértice.
 */
const ESTILO_ATRIBUTO_DECL = 'attribute vec3 aEstilo;';

const CARTAO_VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uCartaoVento;
uniform float uGramaAbre;
uniform float uGramaEncurta;
uniform float uGramaAltura;
varying vec2 vQueima;
varying vec3 vCampo;
varying float vNaTerra;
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
 * E5: mancha quente/fria e clareira de terra da BASE da instância (as mesmas
 * funções que pintam o chão); a grama fica com \`uGramaAltura\` da altura e
 * encolhe na clareira. L2.3: o estilo da instância já vem pronto
 * (`sim/grama_estilo`, as mesmas contas em float32), e as instâncias que a
 * clareira apaga (o tufo some com chance = terra: miolo vazio, borda
 * esparsa) nem estão no lote.
 */
const ESTILO_VERTICE = `
      vQuente = aEstilo.x;
      vCampo = corDoCampo(aEstilo.z);
      // Positivo, a clareira, que encurta o fio; negativo, a beira da trilha e a da água, que só pintam o pé (abaixo de −0,5, o do fio solto na lama, mais).
      float estiloTerraInst = max(aEstilo.y, 0.0);
      vNaTerra = smoothstep(0.0, 0.5, abs(aEstilo.y)) + max(0.0, -0.5 - aEstilo.y);
      transformed.y *= uGramaAltura * (1.0 - 0.5 * estiloTerraInst);`;

/**
 * Depois do `begin_vertex` (o `instanceMatrix` só entra no `project_vertex`,
 * então aqui `transformed` ainda é espaço local).
 *
 * **UMA amostra de splat** fora da trilha (com capim queimado ou com poça na janela, mais uma de cada): o carpete tem 8 vértices por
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
      ${ESTILO_VERTICE}

      vec2 cartaoUv = (cartaoMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 cartaoSp = texture2D(tSplat, cartaoUv);
      vNeve = cartaoSp.r;
      vUmido = cartaoSp.g;
      float cartaoPegada = ${ABRE_GLSL}cartaoSp.a);

      // Neve encurta, sem estreitar: o chão não aparece (a A7c amassava até
      // 15% da altura e 60% da largura e abria um corredor de terra). O
      // gradiente de A (duas amostras a mais) só é lido onde há pegada — fora
      // da trilha, que é quase todo o carpete, continua UMA amostra por vértice.
      vec4 cartaoQueima = laminaNaQueima(cartaoMundo.xz, vQueima);
      transformed.xz *= cartaoQueima.x;
      transformed.y *= (1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve)) * sobraNaPoca(cartaoMundo.xz) * cartaoQueima.y;
      transformed.y -= cartaoQueima.z;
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
      transformed.xz += paraLocalXZ(cartaoRot, cartaoEmpurra * cartaoQueima.w) * uv.y;
      vec3 cartaoForaW = vec3(cartaoBaixo.x, 0.0, cartaoBaixo.y) / max(length(cartaoBaixo), 1e-4);
      ${NORMAL_CIMA_VERTICE}
      ${NORMAL_PENTEADA('cartaoForaW', 'cartaoPonta')}`;

const CARTAO_FRAGMENTO_DECL = `varying vec2 vQueima;
varying vec3 vCampo;
varying float vNaTerra;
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
${GLSL_QUEIMA_COR}${HASH_GLSL}
${GLSL_ESTILO_CHAO}
${GLSL_COR_MEDIA_GRAMA}`;

/**
 * Cor PINTADA da lâmina (E5): a cor da estação com menos
 * variação por tufo, tingida pela mancha quente/fria, da base pouco mais escura
 * (\`uGramaBaseTom\` × \`uGramaBaseCor\`) à ponta clara (\`uGramaPontaTom\`).
 * Sem o grão fino: o gramado lê como pincelada, não granulado.
 */
const COR_PINTADA = (hash: string, ao: string): string => `vec3 corPintada = mix(uGramaA, uGramaB, 0.5 + (${hash} - 0.5) * uGramaVariacao);
${tingirGrama('corPintada')}
      corPintada *= mix(uGramaBaseTom * mix(vec3(1.0), uGramaBaseCor, uGramaMatiz), vec3(uGramaPontaTom), smoothstep(0.25, 1.0, vUvY) * (0.35 + 0.65 * ${hash} * ${hash}));
      corPintada *= mix(1.0, ${ao}, uGramaVariacao) * vCampo;
      // Na beira da clareira o pé da lâmina leva a cor da terra: o barro sobe nela em degradê.
      corPintada = mix(corPintada, uChaoTerra * 0.62, vNaTerra * 0.75 * (1.0 - smoothstep(0.05, 0.75, vUvY)));`;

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
      // A beira da lâmina se mistura à cor do gramado: massa, e não recorte.
      corPintada = mix(corMediaDaGrama(vQuente, 0.5, 0.45) * vCampo * 1.08, corPintada, smoothstep(0.3, 0.95, diffuseColor.a));
      vec3 corCartao = capimNaQueima(corPintada, vQueima, vUvY);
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
        vec3 laminaLadoV = laminaMV * (gramaRot * (${ATRIBUTO_LADO} * uGramaLargura * gramaQueima.x));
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
const LAMINA_MINIMA_FRAGMENTO = `#ifdef ${DEFINE_LAMINA_MINIMA}
      vec3 laminaFundo = corMediaDaGrama(vQuente, 0.5, ${LAMINA_FUNDO_ALTURA.toFixed(3)}) * vCampo;
      corPintada = mix(laminaFundo, corPintada, clamp(vLaminaLarg.x / max(vLaminaLarg.y, 1e-4), 0.0, 1.0));
#endif`;

const GRAMA_VERTICE_DECL = `${LAMINA_MINIMA_DECL}uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoAmp;
uniform float uGramaAbre;
uniform float uGramaEncurta;
uniform float uGramaAltura;
uniform float uGramaLargura;
varying vec2 vQueima;
varying vec3 vCampo;
varying float vNaTerra;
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
      ${ESTILO_VERTICE}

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
      vec4 gramaQueima = laminaNaQueima(gramaMundo.xz, vQueima);
      transformed.xz *= gramaQueima.x;
      transformed.y *= (1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve)) * sobraNaPoca(gramaMundo.xz) * gramaQueima.y;
      transformed.y -= gramaQueima.z;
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
      transformed.xz += paraLocalXZ(gramaRot, gramaEmpurra * gramaQueima.w) * pow(uv.y, 1.5);
      ${NORMAL_CIMA_VERTICE}
      vec3 gramaForaW = vec3(gramaBaixo.x, 0.0, gramaBaixo.y) / max(length(gramaBaixo), 1e-4);
      ${NORMAL_PENTEADA('gramaForaW', 'gramaPonta')}`;

const GRAMA_FRAGMENTO_DECL = `#ifdef ${DEFINE_LAMINA_MINIMA}
varying vec2 vLaminaLarg;
#endif
varying vec2 vQueima;
varying vec3 vCampo;
varying float vNaTerra;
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
${GLSL_QUEIMA_COR}${HASH_GLSL}
${GLSL_ESTILO_CHAO}
${GLSL_COR_MEDIA_GRAMA}`;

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
      vec3 corGrama = capimNaQueima(corPintada, vQueima, vUvY);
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
uniform float uFlor;
varying float vHaste;
varying float vFlorCartao;
varying vec2 vFlorUv;
varying vec2 vFlorBase;
varying vec3 vNormalCima;
${GLSL_QUEIMA}${GLSL_POCA_GRAMA}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_FLOR_VENTO}`;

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
      transformed *= uFlor * sobraNaPoca(florMundo) * florNaQueima(florMundo);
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
      // B38: o sopro do bote (do mundo ao local). R11: pela mola rápida do
      // B41 (curva com um tempinho e volta, sem salto).
      // FL1: e o aceno quando a criatura passa; a ponta desce o que a
      // inclinação pede, para o cabinho não esticar.
      vec2 florAcena = florAceno(florMundo, florH);
      float florK = min(length(florAcena) / max(florH, 1e-3), 0.95);
      transformed.y *= sqrt(max(1.0 - florK * florK, 0.0));
      vec2 florSopro = soproFlor(florMundo, florH);
      florSopro += florAcena;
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

/** A máscara de grama: R8, 1 byte por célula, filtrada (`Linear`). */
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
  // Com Nearest a sombra de contato e a pisada na grama desenhariam o quadrado
  // de cada célula no chão. O chão ainda empurra a borda com ruído
  // (`chao_view`), então ela sai orgânica.
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  // Linha cuja largura não é múltipla de 4: com o alinhamento padrão o WebGL a
  // completaria e a máscara sairia deslocada.
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * A textura do cartão como `DataTexture`: RGBA 128×128 gerada em código,
 * `flipY = false` (a linha 0 dos bytes é a BASE do cartão, casando com
 * `uv.y = 0`), `ClampToEdge` (as lâminas já nascem longe das bordas) e os
 * mips de `mipsDoCartao` — o carpete se afasta da câmera o tempo todo: sem
 * mipmap ele cintilaria, e com o do `generateMipmap` ralearia de longe.
 */
function texturaDoCartao(t: { dados: Uint8Array; lado: number }): THREE.DataTexture {
  const tex = new THREE.DataTexture(t.dados, t.lado, t.lado, THREE.RGBAFormat);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.mipmaps = mipsDoCartao(t).map((n) => ({ data: n.dados, width: n.width, height: n.height })) as unknown as ImageData[];
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** As malhas de um lote (uma por balde e camada), sem máscara. */
export interface MalhasGrama {
  /** Grupo `grama`: um subgrupo por camada e, onde há, a faixa do junco. */
  grupo: THREE.Group;
  /** MA3b: o chão de pedras do chunk, à parte do grupo da grama. */
  pedras: THREE.Group | null;
  camadas: CamadasGrama;
  tufos: number;
  cartoes: number;
  flores: number;
  /** N3b: cartões da beira (junco e ciperácea). */
  beira: number;
  /** Solta os buffers de instância e a faixa do junco (geometria e material das camadas são do sistema). */
  dispose(): void;
}

/** O sistema compartilhado: um material/geometria por cena, N janelas. */
export interface SistemaGrama {
  readonly uniforms: Record<string, THREE.IUniform>;
  /** O fio com o pé num destes lugares (m, mundo) some, agora e no chunk que ainda vem. Não volta. */
  arrancar(pes: readonly { x: number; z: number }[]): void;
  /** O capim em volta destas pisadas encolhe, e volta quando elas saem. */
  readonly pisar: (pisadas: readonly Pisada[]) => void;
  /**
   * Só as malhas de um lote, com a esfera de cada balde a partir de `origem`
   * (canto de mundo do lote). É o que o CHUNK usa (2026-12-03): a máscara do
   * chão é da janela, a grama é de cada chunk.
   */
  malhas(lote: LoteGrama, origem: [number, number]): MalhasGrama;
  /** DS23: `malhas` um balde por vez. Largada no meio (`return`), solta o que já fez. */
  malhasAosPoucos(lote: LoteGrama, origem: [number, number]): AosPoucos<MalhasGrama>;
  /** B100: a mancha (`aEstilo.x`) do fio carregado em (x, z), ou do mais perto a até 2 u. */
  quenteEm(x: number, z: number): number | undefined;
  coberto(x: number, z: number): boolean;
  /** A altura média (m) dos fios da célula do ponto, no lote carregado; 0 sem fio. */
  alturaEm(x: number, z: number): number;
  /** MA3b: uma instância degenerada de cada material do chão de pedras, para compilar no boot. */
  pedrasDeAquecer(): { grupo: THREE.Group; soltar(): void };
  /** R32: um cartão degenerado das folhas no chão, para compilar no boot. */
  folhasDeAquecer: SistemaFolhas['aquecer'];
  /** LC5b: o que está solto na terra. */
  terraSolta: SistemaTerra;
  /** R32: a malha das folhas no ar, que a cena recebe uma vez. */
  folhasNoAr: SistemaFolhas['noAr'];
  /** Paleta da estação e flores: os uniforms são do sistema inteiro. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /** A textura R8 da máscara de grama (o chão a lê em `tMascaraGrama`). */
  mascara(bytes: Uint8Array, largura: number, altura: number): THREE.DataTexture;
  /** Números da lâmina pintada (`dados/estilo.json` → `chao`). */
  configurarEstilo(c: EstiloChao): void;
}

// --- L2.1: caixa real dos trechos (C7) --------------------------------------

/** Ordem das camadas na `BaldesGrama.extensao` (`sim/grama_caixas`). */
const CAMADAS_GRAMA = ['cartoes', 'tufos', 'flores', 'beira'] as const;
/** A flor mais alta (u): `tamanho` × a maior escala do semeio (1,2) × 1,5 de `pontosFlor`. */
const FLOR_ALTURA_TETO = 0.2;
/** Sobra para a conta em float32 da GPU e o arredondamento das matrizes. */
const FOLGA_CONTA = 0.05;
/**
 * O que o shader soma DEPOIS da forma em repouso, em u de mundo (teto de cada
 * termo, em todos os eixos: o fio deitado da beira leva parte do empurrão
 * para o y). Cartão e cerda: vento (teto do capim), passagem
 * (`ABRE_PASSAGEM.capim` × |passada| ≤ 1) e trilha (`DESLOCA_TRILHA`, que
 * `empurraBaixo` não passa); na encosta sobe no máximo o que anda (`ENCOSTA_MAX` = 1). Beira: vento e passagem do maior porte e o
 * `BOIA_VIES` (o vértice anda no raio da câmera). Flor: o vento e o aceno. O sopro do
 * pulo depende da altura da planta e entra à parte (`folgaDoSopro`).
 */
export const FOLGA_DINAMICA: Record<(typeof CAMADAS_GRAMA)[number], number> = {
  cartoes: PORTES.capim.teto + ABRE_PASSAGEM.capim + DESLOCA_TRILHA + FOLGA_CONTA,
  tufos: PORTES.capim.teto + ABRE_PASSAGEM.capim + DESLOCA_TRILHA + FOLGA_CONTA,
  flores: PORTES.capim.teto + FLOR_ACENO * FLOR_ALTURA_TETO + FOLGA_CONTA,
  beira:
    Math.max(PORTES.junco.teto, PORTES.ciperacea.teto, PORTES.arbusto.teto) +
    Math.max(ABRE_PASSAGEM.junco, ABRE_PASSAGEM.ciperacea, ABRE_PASSAGEM.arbusto) +
    BOIA_VIES +
    FOLGA_CONTA,
};
/** A beira deitada sobe com a cheia (`uBeiraCheia` ≤ `CHEIA_MAX`) e balança 4 mm. */
export const SOBE_BEIRA = CHEIA_MAX + 0.004;

/** Altura do ponto mais alto da forma em repouso sobre a altura que o shader dá à `soproPonta`. */
const TOPO_SOBRE_ALTURA: Record<(typeof CAMADAS_GRAMA)[number], number> = {
  cartoes: Math.cos(CARTAO_INCLINA),
  tufos: Math.max(...CERDA_ALTURA),
  flores: 1.4 / 1.5,
  beira: 1,
};

/**
 * B38/B50f: o teto do sopro do pulo na ponta (`soproPonta`: `SOPRO_PONTA_TETO` ×
 * a altura efetiva) da planta mais alta do balde. A altura sai da parte y da
 * extensão, sem passar por baixo: a planta pendida soma os três eixos. O tufo
 * da moita leva a altura da moita com o peso da dele, e nunca anda mais que a própria. Só com
 * um sopro vivo (`soprando`): sem ele a caixa não carrega essa folga, que
 * poria 6 a 9 % a mais de grama fora da tela no desenho de todo quadro.
 */
function folgaDoSopro(ext: ArrayLike<number>, camada: (typeof CAMADAS_GRAMA)[number], alto: number): number {
  let h2 = 0;
  for (let a = 0; a < 3; a++) h2 += Math.max(-ext[a * 6 + 4], ext[a * 6 + 5]) ** 2;
  const h = Math.max((alto * Math.sqrt(h2)) / TOPO_SOBRE_ALTURA[camada], 0.05);
  return SOPRO_PONTA_TETO * alturaDoSopro(h);
}

/** Há sopro vivo nas plantas baixas? (`uSoproBaixo`: os vivos vêm primeiro, a força é o 6º número.) */
const soprando = (uniforms: Record<string, THREE.IUniform>): boolean => (uniforms.uSoproBaixo.value as Float32Array)[5] > 0;

/** O que o shader anda com o vértice agora, por eixo (u): a `FOLGA_DINAMICA` e, com sopro vivo, a `folgaDoSopro`. */
function folgaAgora(ext: ArrayLike<number>, camada: (typeof CAMADAS_GRAMA)[number], uniforms: Record<string, THREE.IUniform>, alto: number): number {
  return FOLGA_DINAMICA[camada] + (soprando(uniforms) ? folgaDoSopro(ext, camada, alto) : 0);
}

/** A escala do estilo que a forma em repouso da camada leva: na altura e na largura. */
const altoDaCamada = (camada: (typeof CAMADAS_GRAMA)[number], uniforms: Record<string, THREE.IUniform>): number =>
  camada === 'cartoes' || camada === 'tufos' ? Math.max(0, uniforms.uGramaAltura.value as number) : 1;
const largoDaCamada = (camada: (typeof CAMADAS_GRAMA)[number], uniforms: Record<string, THREE.IUniform>): number =>
  camada === 'tufos' ? Math.max(0, uniforms.uGramaLargura.value as number) : 1;

/** Rascunho de `caixaRealDaGrama`. */
const _caixaLo = new Float64Array(3);
const _caixaHi = new Float64Array(3);

/**
 * A caixa real (C7) de uma camada num balde: a extensão do Worker com a escala
 * do estilo de agora (a cerda alarga com `uGramaLargura`; cartão e cerda
 * crescem com `uGramaAltura`), a `FOLGA_DINAMICA` e, com um sopro do pulo vivo,
 * a `folgaDoSopro`. Escreve em `alvo`.
 */
export function caixaRealDaGrama(
  ext: ArrayLike<number>,
  camada: (typeof CAMADAS_GRAMA)[number],
  uniforms: Record<string, THREE.IUniform>,
  alvo: THREE.Box3,
): THREE.Box3 {
  const alto = altoDaCamada(camada, uniforms);
  const largo = largoDaCamada(camada, uniforms);
  const folga = folgaAgora(ext, camada, uniforms, alto);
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

const TELA_PX = new THREE.Vector2();

/**
 * AC3: a espessura mínima da lâmina na cerda (`OTIM.laminaMinima`). O trecho
 * entra depois do `project_vertex` (todos os patches de antes já rodaram) e
 * vale só com o define, que segue a chave (`defines` na chave do programa).
 * `uTelaPx` é o tamanho do alvo de agora (o buffer da tela ou o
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
  encadearRemendo(mat, 'lamina-minima', (shader) => remendar(shader, {
    uniforms: { uTelaPx: uniforms.uTelaPx, uLaminaMinPx: uniforms.uLaminaMinPx },
    vertice: [['#include <project_vertex>', LAMINA_MINIMA_VERTICE]],
  }));
  defineDaChave(mat, DEFINE_LAMINA_MINIMA, () => OTIM.laminaMinima, { aoTrocar });
  antesDeDesenhar(mat, (renderer: THREE.WebGLRenderer | null) => {
    if (!renderer) return;
    const alvo = renderer.getRenderTarget();
    if (alvo) TELA_PX.set(alvo.width, alvo.height);
    else renderer.getDrawingBufferSize(TELA_PX);
    (uniforms.uTelaPx.value as THREE.Vector2).set(Math.max(1, TELA_PX.x), Math.max(1, TELA_PX.y));
  });
}

/** L2.2: o define que põe `invariant gl_Position` no vértice do cartão. */
export const DEFINE_INVARIANTE = 'GRAMA_INVARIANTE';
/** `renderOrder` das gêmeas do pré-passe: antes da grama (0) e do chão (`ORDEM_CHAO`). */
export const ORDEM_PREPASSE = -2;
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
  return comGemeaDePrepasse(mat, DEFINE_INVARIANTE, () => OTIM.prepasseCartoes, (f) => f.replace(/void main\(\) \{[\s\S]*$/, PREPASSE_FRAGMENTO_MAIN));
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
 * Cria o SISTEMA da grama: os materiais (com os patches de nuvem + grama),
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
  const ondasBoia = criarOndasBoia();

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por REFERÊNCIA: o splat sobe em `chao.atualizar` e a grama vê.
    tSplat: chao.tSplat ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(0, 0) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(LARGURA, ALTURA) },
    // Vento: a cena (`mundo_chunks.ts`) troca estes dois pelos objetos do vento das árvores.
    uVentoTime: { value: 0 },
    uVentoDir: { value: new THREE.Vector2(1, 0.18).normalize() },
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
    // FL1c: 1 tira os cartões da moita da mata (a etapa `sub-bosque-fl1` da GPU).
    uSemMoitaMata: SEM_MOITA_MATA,
    // A passada do animal (V1), as rajadas, as brisas e o vento de fundo (V2) e
    // o sopro do bote (B38): os objetos que o `main.ts` (a passada) e o sistema
    // do vento enchem a cada quadro e a flora lê por referência.
    ...criarUniformesPassagem(),
    // B50f: os sopros que a ponta soma (`sim/sopro_baixo`, onda e mola), o
    // MESMO objeto da flora e da rasteira; o sistema do vento o enche a cada quadro.
    uSoproBaixo: UNIFORME_SOPRO_BAIXO,
    ...UNIFORMES_FORTE,
    // O capim queimado some (`queima_grama`): o `fogo_view` pinta a textura.
    ...UNIFORMES_QUEIMA,
    // DS10: a grama encurta na poça de chuva (`poca_grama`).
    ...UNIFORMES_POCA_GRAMA,
    // R33: as ondas que mexem o que boia (`sim/boia_rastro`).
    uBoiaOndas: { value: ondasBoia.dados },
    uBoiaCaixa: { value: ondasBoia.caixa },
    uBoiaToques: { value: ondasBoia.toques },
  };
  // As manchas e as clareiras são do CHÃO (mesmo objeto): piso e lâmina concordam.
  const estiloReserva = uniformsEstiloChao();
  for (const nome of NOMES_ESTILO_CHAO) uniforms[nome] = chao[nome] ?? estiloReserva[nome];
  // E a cor da lâmina é a do piso dela: o chão lê os mesmos uniforms.
  for (const nome of UNIFORMES_COR_MEDIA) (chao as Record<string, THREE.IUniform>)[nome] = uniforms[nome];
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
   * O patch comum às quatro camadas: declara, injeta e a normal para cima.
   * Encadeia DEPOIS da sombra de nuvem, quando há, e as duas injeções convivem:
   * o `color_fragment` da grama roda antes da multiplicação da nuvem, e o
   * `begin_vertex` da grama antes do `vNuvemXZ`.
   */
  const patch = (
    mat: THREE.Material,
    decl: string,
    vert: string,
    fragDecl: string,
    frag: string,
    chave: string
  ): void => {
    encadearRemendo(mat, chave, (shader) => remendar(shader, {
      uniforms,
      verticeDecl: decl,
      vertice: [['#include <begin_vertex>', vert]],
      fragmentoDecl: fragDecl,
      fragmento: [
        ['#include <color_fragment>', frag],
        ['#include <normal_fragment_begin>', NORMAL_CIMA],
        ['#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA],
      ],
    }));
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
  // carpete, sem `transparent`. Recebe sombra e não projeta: a da moita é
  // malha à parte (`mancha_contato_view`, `sombra-moita-beira`).
  const matBeira = new THREE.MeshLambertMaterial({ map: atlasDaBeira(), alphaTest: ALFA_BEIRA, side: THREE.DoubleSide });
  matBeira.name = 'grama-beira';
  if (nuvens) comSombraDeNuvens(matBeira, nuvens);
  patch(matBeira, BEIRA_VERTICE_DECL, BEIRA_VERTICE_CODIGO, BEIRA_FRAGMENTO_DECL, BEIRA_FRAGMENTO_CODIGO, 'grama-beira');
  comBoiaSobreALamina(matBeira);
  comTufos(matBeira, lerVolume((cfg as { visual?: { volume?: unknown } } | null)?.visual?.volume).neve_altura);
  comFolgaNaSombraDoArbusto(matBeira);
  // AC9: atributos de vértice compactos (f16, int8, uint16), mesmo shader.
  const geoBeira = compactarGeometria(geometriaBeira());
  // B40: a faixa do junco na água (uma malha por chunk com junco na água).
  const matFaixaJunco = materialFaixaJunco(uniforms.uBeiraCheia as { value: number });

  // Geometrias fixas: a lâmina/curva não depende da janela, só das matrizes.
  const geoCartoes = compactarGeometria(geometriaCartao());
  const geoTufos = compactarGeometria(geometriaCerdas(g.largura));
  // AC3: a espessura mínima na cerda; a 2ª ponta entra e sai com a chave.
  comLaminaMinima(matGrama, uniforms, (ligada) => trocarPontaDasCerdas(geoTufos, ligada));
  const geoFlores = compactarGeometria(geometriaFlor());
  const pontosFixos = { cartoes: pontosCartao(), tufos: pontosCerdas(g.largura), flores: pontosFlor() };
  // AC5: mediump no fragmento, por último na cadeia (o texto de todos os patches já está lá).
  for (const m of [matCartao, matGrama, matFlor, matBeira]) comMediumpNoFragmento(m, MEDIUMP_GRAMA);

  // MA3b: só nasce com o primeiro lote que tem pedra.
  let sistemaPedras: SistemaPedras | null = null;
  const pedrasDaCena = (): SistemaPedras => (sistemaPedras ??= criarSistemaPedras(uniforms, nuvens, chao as Record<string, THREE.IUniform>));
  // R32: as folhas no chão leem os mesmos uniforms.
  const sistemaFolhas = criarSistemaFolhas(uniforms, nuvens), sistemaTerra = criarSistemaTerra(uniforms, nuvens);

  // B100: os lotes na cena, com o canto deles, para `quenteEm`; a grade de
  // cada um nasce na primeira consulta.
  const carregados = new Set<{ x: number; z: number; lado: number; lote: LoteGrama; malhas: readonly THREE.InstancedMesh[]; grade?: Float32Array; cobre?: Uint8Array; alturas?: Float32Array }>();
  const pisada = new GramaPisada();
  const quenteEm = (x: number, z: number): number | undefined => {
    for (const c of carregados) {
      if (x < c.x || z < c.z || x >= c.x + c.lado || z >= c.z + c.lado) continue;
      c.grade ??= gradeDosFios(c.lote, c.x, c.z, c.lado);
      const q = quenteNaGrade(c.grade, c.x, c.z, c.lado, x, z);
      if (q !== undefined) return q;
    }
    return undefined;
  };

  const alturaEm = (x: number, z: number): number => {
    for (const c of carregados) {
      if (x < c.x || z < c.z || x >= c.x + c.lado || z >= c.z + c.lado) continue;
      const h = (c.alturas ??= alturaDosFios(c.lote, c.x, c.z, c.lado))[Math.floor(z - c.z) * c.lado + Math.floor(x - c.x)];
      if (h > 0) return h;
    }
    return 0;
  };

  const coberto = (x: number, z: number): boolean => {
    for (const c of carregados) {
      if (x < c.x || z < c.z || x >= c.x + c.lado || z >= c.z + c.lado) continue;
      if (cobertoDeFios((c.cobre ??= coberturaDosFios(c.lote, c.x, c.z, c.lado)), c.x, c.z, c.lado, x, z)) return true;
    }
    return false;
  };

  const malhasAosPoucos = function* (lote: LoteGrama, origem: [number, number]): AosPoucos<MalhasGrama> {
    const soltar: Array<() => void> = [];
    let inteira = false;
    try {
      const r = yield* montarMalhas(lote, origem, soltar);
      inteira = true;
      return r;
    } finally {
      // Largada no meio: o que já nasceu sai dos registros (do recorte, das lajes).
      if (!inteira) for (const f of soltar) f();
    }
  };
  const montarMalhas = function* (lote: LoteGrama, origemLote: [number, number], soltar: Array<() => void>): AosPoucos<MalhasGrama> {
    const grupo = new THREE.Group();
    grupo.name = 'grama';

    // UMA MALHA POR BALDE (L2.1: por trecho do chunk), com a sua caixa e a sua
    // esfera: a câmera ortográfica vê uma fração da janela, e o three descarta
    // os baldes fora da tela.
    // L2.3: o lote do Worker já vem com o estilo por instância. Sem ele (lote
    // da janela, testes) ou feito com outros números de mancha e clareira,
    // estiliza aqui com os de agora (os uniforms do chão).
    const estiloAgora: ParamsEstiloGrama = {
      manchaEscala: uniforms.uChaoManchaEscala.value as number,
      terraEscala: uniforms.uChaoTerraEscala.value as number,
      terraLimiar: uniforms.uChaoTerraLimiar.value as number,
    };
    if (!lote.estiloCartoes || !lote.estiloTufos || !mesmoEstilo(lote.estiloDe, estiloAgora)) estilizarNoLugar(lote, estiloAgora);
    const { baldes } = lote;
    // L2.1 (2026-12-15, corrigido): o lote do chunk é UM balde de 16 u em
    // trechos contíguos da ordem de antes (`baldes.trechos`, ver
    // `sim/mapa/repartir_grama`): cada trecho é uma malha com a sua caixa, todas
    // com a esfera do chunk — a ordem dos opacos e a das instâncias ficam as
    // de antes (empates de profundidade iguais). No lote da janela (baldes
    // de 16 sem trechos) cada balde é o seu próprio "pai".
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
    /** A esfera (ordem dos opacos, sempre a do pai) e a caixa de folga fixa do balde `b`. */
    const formasDoBalde = (b: number): { esferaPai: THREE.Sphere; caixa: THREE.Box3 } => {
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
      return {
        esferaPai: esfera(xp, zp, baldes.lado, yMin, yMax),
        // O trecho: o retângulo das posições dele (o Worker mede) e os y dele.
        caixa: trechos
          ? caixa(trechos[b * 4], trechos[b * 4 + 1], trechos[b * 4 + 2], trechos[b * 4 + 3], baldes.yMin[b], baldes.yMax[b])
          : caixa(xp, zp, xp + baldes.lado, zp + baldes.lado, yMin, yMax),
      };
    };
    const camada = function* (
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
    ): AosPoucos<{ grupo: THREE.Group; malhas: THREE.InstancedMesh[] }> {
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
        // A caixa vale enquanto a altura, a largura do estilo e haver sopro (o
        // que ela lê) forem os com que foi feita: o recorte a pede a cada quadro.
        let altoFeito = Number.NaN;
        let largoFeito = Number.NaN;
        let sopraFeito = false;
        let folgaFeita = 0;
        const caixaDoRecorte = (): THREE.Box3 => {
          if (!real) return formas.caixa;
          const alto = uniforms.uGramaAltura.value as number;
          const largo = uniforms.uGramaLargura.value as number;
          const sopra = soprando(uniforms);
          if (alto !== altoFeito || largo !== largoFeito || sopra !== sopraFeito) {
            sopraFeito = sopra;
            altoFeito = alto;
            largoFeito = largo;
            caixaRealDaGrama(real, nome, uniforms, caixaReal);
            folgaFeita = folgaAgora(real, nome, uniforms, altoDaCamada(nome, uniforms));
          }
          return caixaReal;
        };
        malha.intersectsFrustum = function (this: THREE.InstancedMesh, frustum: THREE.Frustum): boolean {
          return frustum.intersectsBox(_caixaGrama.copy(caixaDoRecorte()).applyMatrix4(this.matrixWorld));
        };
        // L3.2: a mesma caixa entra na caixa do chunk (`recorte_chunks`).
        definirVolumeDeRecorte(malha, { caixa: caixaDoRecorte, dono: malha });
        sub.add(malha);
        malhas.push(malha);
        soltar.push(() => malha.dispose());
        // A gêmea mora no mesmo grupo: some junto quando o grupo `grama` é
        // escondido. Fora de `camadas`: não é uma malha
        // a mais de grama para quem conta.
        const gemea = matPre ? gemeaDePrepasse(malha, matPre) : null;
        if (gemea) sub.add(gemea);
        // P3: na tela, só as instâncias que tocam a vista, iguais nas duas.
        if (real) {
          registrarRecorteGrama(malha, {
            gemea,
            caixa: caixaDoRecorte,
            // A caixa vem antes (`RegraDaGrama`): a folga é a de quando ela foi feita.
            folga: () => folgaFeita,
            sobe: nome === 'beira' ? SOBE_BEIRA : 0,
            alto: () => altoDaCamada(nome, uniforms),
            largo: () => largoDaCamada(nome, uniforms),
            pontos: (i, out) => {
              // O tom vem da malha, não do lote: uma etapa de medição pode reordenar as instâncias.
              if (nome === 'beira') return pontosDaBeira(malha.instanceColor!.getX(i), malha.instanceColor!.getZ(i), esbeltezDaBeira(malha.instanceMatrix.array, i), out);
              const p = pontosFixos[nome];
              out.set(p);
              return p.length / 3;
            },
          });
        }
        yield;
      }
      grupo.add(sub);
      return { grupo: sub, malhas };
    };
    const cartoes = yield* camada(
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
    const tufos = yield* camada('tufos', geoTufos, matGrama, lote.matrizesTufos, baldes.cortesTufos, true, undefined, lote.estiloTufos);
    const flores = yield* camada(
      'flores',
      geoFlores,
      matFlor,
      lote.matrizesFlores,
      baldes.cortesFlores,
      false
    );
    const beira = yield* camada(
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
    const sombra = malhaFaixaJunco(lote.faixaJunco, matFaixaJunco, uniforms.uBeiraCheia as { value: number });
    if (sombra) {
      sombra.name = 'sombra-junco';
      sombra.renderOrder = SOMBRA_JUNCO.ordem;
      sombra.castShadow = false;
      sombra.receiveShadow = false;
      sombra.matrixAutoUpdate = false;
      sombra.updateMatrix();
      grupo.add(sombra);
    }
    yield;
    // MA3b: a pedra solta do chão da montanha.
    const pedras = lote.pedras ? pedrasDaCena().malhas(lote.pedras, origemLote) : null;
    if (pedras) {
      soltar.push(pedras.soltar);
      yield;
    }
    const folhas = lote.folhas ? sistemaFolhas.malhas(lote.folhas, origemLote) : null;
    if (folhas) grupo.add(folhas.grupo);
    const terra = lote.terra ? sistemaTerra.malhas(lote.terra, origemLote) : null;
    if (terra) grupo.add(terra.malha);
    const carregado = { x: origemLote[0], z: origemLote[1], lado: baldes.colunas * baldes.lado, lote, malhas: [...camadas.cartoes, ...camadas.tufos] };
    arrancarDo(carregado, arrancados);
    carregados.add(carregado);
    pisada.entra(carregado);
    return {
      grupo,
      pedras: pedras?.grupo ?? null,
      camadas,
      tufos: lote.tufos,
      cartoes: lote.cartoes,
      flores: lote.flores,
      beira: lote.beira ?? 0,
      dispose: (): void => {
        carregados.delete(carregado);
        pisada.sai(carregado);
        for (const malha of [...camadas.cartoes, ...camadas.tufos, ...camadas.flores, ...camadas.beira]) malha.dispose();
        sombra?.geometry.dispose();
        pedras?.soltar();
        folhas?.soltar();
        terra?.soltar();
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

  /** Os pés que saíram do lugar com o torrão de uma caída. */
  let arrancados: readonly { x: number; z: number }[] = [];
  /** O fio de cada um destes pés fica sem tamanho, nas malhas deste chunk. */
  function arrancarDo({ x, z, lado, malhas }: { x: number; z: number; lado: number; malhas: readonly THREE.InstancedMesh[] }, pes: typeof arrancados): void {
    const aqui = pes.filter((p) => p.x > x - 1 && p.z > z - 1 && p.x < x + lado + 1 && p.z < z + lado + 1);
    if (!aqui.length) return;
    const x0 = Math.min(...aqui.map((p) => p.x)) - 0.01, x1 = Math.max(...aqui.map((p) => p.x)) + 0.01;
    for (const { instanceMatrix: m } of malhas) {
      const a = m.array;
      for (let i = 0; i < a.length; i += 16) {
        if (a[i + 12] < x0 || a[i + 12] > x1 || !aqui.some((p) => Math.abs(p.x - a[i + 12]) + Math.abs(p.z - a[i + 14]) < 1e-3)) continue;
        a.fill(0, i, i + 12);
        // Só o trecho: o capim pisado também sobe os dele, e quem limpasse a lista do outro o deixaria velho na tela.
        m.addUpdateRange(i, 12);
        m.needsUpdate = true;
      }
    }
  }

  return {
    uniforms,
    arrancar(pes) {
      const novos = pes.filter((p) => !arrancados.some((a) => a.x === p.x && a.z === p.z));
      arrancados = pes;
      if (novos.length) for (const c of carregados) arrancarDo(c, novos);
    },
    pisar: (pisadas) => pisada.ver(pisadas),
    malhas: (lote, origem) => deUmaVez(malhasAosPoucos(lote, origem)),
    malhasAosPoucos,
    quenteEm,
    coberto,
    alturaEm,
    pedrasDeAquecer: () => pedrasDaCena().aquecer(),
    folhasDeAquecer: sistemaFolhas.aquecer,
    terraSolta: sistemaTerra,
    folhasNoAr: sistemaFolhas.noAr,
    atualizar,
    mascara: (bytes, largura, altura) => texturaMascara(bytes, largura, altura),
    configurarEstilo,
  };
}
