import * as THREE from 'three';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import type { EstadoClima } from './sim/clima';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import { texturaCartao } from './grama_textura';
import {
  alturaEm,
  bloqueioGrama,
  campoAgua,
  campoAltura,
  campoDensidade,
  campoInterior,
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  semearCartoes,
  semearFlores,
  semearTufos,
  type Cartao,
  type Tufo,
} from './sim/vegetacao';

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
 * - **abre o caminho**: a pegada `A` do splat deita a cerda e empurra a ponta
 *   para LONGO do gradiente de `A`. Duas amostras a 0,35 unidade (−x e −z) dão
 *   a direção "para fora do caminho"; a direção nasce no MUNDO e vai para o
 *   espaço local pela rotação da instância (o mesmo truque do vento). Nos
 *   cartões, que são largos e baixos, a pegada só deita e encolhe — o empurrão
 *   é das cerdas, que é o que lê de perto.
 * - **neve encurta e branqueia** (`R`), **umidade escurece** (`G`), **cor por
 *   estação** (`uGramaA`/`uGramaB` pelo hash da posição), **flores na
 *   primavera** (`uFlor`).
 * - **vento**: a mesma direção e força das árvores (`world.wind`), `uv.y^1.5`
 *   na cerda e `uv.y²` no cartão, para a base ficar parada.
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

export interface Grama {
  /** Grupo com os três `InstancedMesh` (cartões, cerdas e flores). */
  mesh: THREE.Object3D;
  /** R8 46×62 (ou o tamanho do mapa), Nearest, `flipY = false`. */
  mascara: THREE.DataTexture;
  /** Liga/desliga flor e troca a paleta da estação. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /**
   * Uniformes vivos. O `world.ts` religa `uVentoTime/uVentoDir/uVentoForca`
   * nos MESMOS objetos do vento das árvores: a grama balança junto com a copa.
   */
  uniforms: Record<string, THREE.IUniform>;
  /** Quantos tufos de cerda foram semeados (orçamento/relatório). */
  tufos: number;
  /** Quantos cartões do carpete foram semeados (orçamento/relatório). */
  cartoes: number;
  /** Quantas flores foram semeadas. */
  flores: number;
}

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

/** Quanto a cerda é empurrada para fora, no máximo (unidade local ≈ mundo). */
const FORCA_FORA = 0.3;

// --- geometria --------------------------------------------------------------

/** Lâminas por tufo de cerda: um leque de 120° fecha a silhueta dos 4 lados. */
const LAMINAS_CERDA = 3;
/** Altura relativa de cada lâmina do leque (a mais alta chega a 1). */
const CERDA_ALTURA = [0.84, 1.0, 0.9];
/** Largura relativa da base de cada lâmina (a ponta afila em todas). */
const CERDA_LARGURA = [1.0, 0.82, 1.12];
/**
 * Ponta de cada lâmina, em unidades de MUNDO: `x`/`z` são a VERGA (a curva).
 * As três apontam para lados diferentes — é o que tira a cara de "estrela de
 * triângulos retos" que o operador recusou.
 */
const CERDA_PONTA: [number, number][] = [
  [0.05, 0.022],
  [-0.03, 0.046],
  [0.01, -0.058],
];
/** Base de cada lâmina dentro do tufo: elas não nascem do mesmo ponto. */
const CERDA_BASE: [number, number][] = [
  [0, 0],
  [0.012, -0.008],
  [-0.009, 0.011],
];
/** Altura relativa da linha do meio (o "joelho" da curva). */
const CERDA_MEIO = 0.48;
/**
 * Quanto da verga o "joelho" já andou, em fração da ponta. `0,23 ≈ 0,48²`: é a
 * curva de uma folha que nasce reta e verga cada vez mais para a ponta. Com a
 * fração LINEAR (0,48) a lâmina sairia reta, só inclinada — era um triângulo
 * reto com outro nome, e é o que o operador recusou.
 */
const CERDA_CURVA = 0.23;
/** Inclinação do cartão do carpete (rad): deita ~18°, cobre melhor de cima. */
const CARTAO_INCLINA = 0.32;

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
  const idx: number[] = [];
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
    // Cinco vértices por lâmina, sempre no mesmo bloco: os índices saem daqui.
    const base = i * 5;
    // Base esquerda, base direita, meio esquerdo, meio direito, ponta.
    const pts: [number, number, number][] = [
      [bx - meia * ux, 0, bz - meia * uz],
      [bx + meia * ux, 0, bz + meia * uz],
      [meioX - meiaMeio * ux, CERDA_MEIO * h, meioZ - meiaMeio * uz],
      [meioX + meiaMeio * ux, CERDA_MEIO * h, meioZ + meiaMeio * uz],
      [bx + px, h, bz + pz],
    ];
    for (const v of pts) {
      pos.push(v[0], v[1], v[2]);
      nor.push(0, 1, 0);
    }
    uvs.push(0, 0, 1, 0, 0, CERDA_MEIO, 1, CERDA_MEIO, 0.5, 1);
    // Quadrado base→meio e o triângulo do meio→ponta.
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3, base + 2, base + 4, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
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
 */
export function geometriaCartao(): THREE.BufferGeometry {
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
  const nor: number[] = [];
  for (let i = 0; i < 8; i++) nor.push(0, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

/**
 * A flor: um cabinho fino (quadrado vertical de y=0 a 0,99) e dois quadrados
 * cruzados na ponta (y=1,02 a 1,5) — 6 triângulos. A geometria é medida em
 * "unidades de tamanho" (1 = `tamanho` do JSON), então a matriz da instância
 * carrega só `tamanho · escala`.
 *
 * `vHaste` sai do `position.y` no shader (não de um atributo novo): cabinho
 * verde, pétala com a cor sorteada.
 */
function geometriaFlor(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number]
  ) => {
    const vs = [a, b, c, a, c, d];
    for (const v of vs) pos.push(v[0], v[1], v[2]);
    for (let k = 0; k < 6; k++) nor.push(n[0], n[1], n[2]);
    for (let k = 0; k < 6; k++) uvs.push(k % 2, 0);
  };
  const haste = 0.012;
  // Cabinho (plano XY).
  quad([-haste, 0, 0], [haste, 0, 0], [haste, 0.99, 0], [-haste, 0.99, 0], [0, 1, 0]);
  // Duas pétalas cruzadas (plano XY e plano ZY), quadradas e pequenas.
  const r = 0.26;
  quad([-r, 1.02, 0], [r, 1.02, 0], [r, 1.5, 0], [-r, 1.5, 0], [0, 1, 0]);
  quad([0, 1.02, -r], [0, 1.02, r], [0, 1.5, r], [0, 1.5, -r], [0, 1, 0]);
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

// --- shader do carpete (cartões) -------------------------------------------

const CARTAO_VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uCartaoVento;
uniform float uGramaAbre;
uniform float uGramaEncurta;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
`;

/**
 * Depois do `begin_vertex` (o `instanceMatrix` só entra no `project_vertex`,
 * então aqui `transformed` ainda é espaço local).
 *
 * **UMA amostra de splat**: o carpete tem 8 vértices por instância e ~52 mil
 * instâncias; o gradiente de `A` (duas amostras a mais) mora nas cerdas, que
 * são 15 vértices e são a camada que abre caminho. Aqui a pegada só DEITA e
 * encolhe o cartão — na grama a pisada amassa, não vira terra.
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

      vec2 cartaoUv = (cartaoMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 cartaoSp = texture2D(tSplat, cartaoUv);
      vNeve = cartaoSp.r;
      vUmido = cartaoSp.g;
      float cartaoPegada = cartaoSp.a;

      // Pegada deita e encolhe; neve encurta.
      transformed.y *= 1.0 - uGramaAbre * 0.8 * cartaoPegada;
      transformed.y *= 1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve);
      transformed.xz *= 1.0 - 0.22 * cartaoPegada;

      // Vento: a MESMA direção e força das árvores; o topo verga mais.
      vec3 cartaoVentoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 cartaoVentoLocal = vec3(dot(cartaoRot[0], cartaoVentoMundo), dot(cartaoRot[1], cartaoVentoMundo), dot(cartaoRot[2], cartaoVentoMundo));
      vec2 cartaoDir = length(cartaoVentoLocal.xz) > 1e-4 ? normalize(cartaoVentoLocal.xz) : vec2(0.0);
      float cartaoForca = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0);
      float cartaoOnda = 0.75 + 0.25 * sin(uVentoTime * 1.0 + cartaoBase.x * 0.45 + cartaoBase.z * 0.33);
      transformed.xz += cartaoDir * (uCartaoVento * cartaoForca * cartaoOnda * uv.y * uv.y);
      ${NORMAL_CIMA_VERTICE}`;

const CARTAO_FRAGMENTO_DECL = `uniform sampler2D tDetalhe;
uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaMolhado;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
${HASH_GLSL}
`;

/**
 * Depois do `color_fragment`. A textura (o `map` do material) já multiplicou o
 * `diffuseColor`; aqui entra o MATIZ da estação (a textura é quase neutra de
 * propósito — verde × verde escureceria tudo), a base mais escura que a ponta,
 * o grão do chão, a umidade e a neve na ponta.
 */
const CARTAO_FRAGMENTO_CODIGO = `#include <color_fragment>
      float cartaoGrao = texture2D(tDetalhe, vBase * 0.45).r;
      float cartaoHash = hashGrama(vBase);
      // AO POR INSTÂNCIA: um hash diferente do da cor (senão a lâmina mais
      // escura seria sempre a da mesma paleta), 0,86–1,0.
      float cartaoAOInst = 0.86 + 0.14 * hashGrama(vBase * 0.73 + vec2(11.3, 5.7));
      // AO vertical (base 0,50 → ponta 1,0) + contato no pé: a textura já tem
      // gradiente, este é o reforço do shader, que também vale para a cerda.
      float cartaoAO = mix(0.50, 1.0, vUvY)
        * cartaoAOInst
        * mix(0.62, 1.0, smoothstep(0.0, 0.12, vUvY));
      vec3 corCartao = mix(uGramaA, uGramaB, cartaoHash) * cartaoAO;
      corCartao *= 0.86 + 0.28 * cartaoGrao;
      corCartao *= 1.0 - uGramaMolhado * vUmido;
      corCartao = mix(
        corCartao,
        vec3(0.93, 0.96, 1.0),
        smoothstep(0.35, 0.9, vUvY) * smoothstep(0.15, 0.5, vNeve) * 0.9
      );
      diffuseColor.rgb *= corCartao;`;

// --- shader da cerda --------------------------------------------------------

const GRAMA_VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uVentoAmp;
uniform float uGramaAbre;
uniform float uGramaEncurta;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
`;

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

      vec2 gramaUv = (gramaMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 gramaSp = texture2D(tSplat, gramaUv);
      float gramaA = gramaSp.a;
      vNeve = gramaSp.r;
      vUmido = gramaSp.g;

      // "Para fora do caminho": a diferença de A entre a base e um passo em −x
      // e outro em −z (DUAS amostras; o gradiente central gastava quatro). A
      // direção é a mesma — aponta para onde A cai, longe do caminho — e o
      // gargalo da grama é o VÉRTICE, não o triângulo. Onde A é 0 a diferença é
      // nula e a cerda fica parada.
      vec2 gramaD = vec2(${PASSO_FORA.toFixed(2)}) / max(uChaoTam, vec2(0.001));
      float gramaAx = texture2D(tSplat, gramaUv - vec2(gramaD.x, 0.0)).a;
      float gramaAz = texture2D(tSplat, gramaUv - vec2(0.0, gramaD.y)).a;
      vec2 gramaFora = normalize(vec2(gramaAx - gramaA, gramaAz - gramaA) + vec2(1e-5));
      // A direção nasce no MUNDO e vai para o local pela rotação da instância.
      vec3 foraMundo = vec3(gramaFora.x, 0.0, gramaFora.y);
      vec3 foraLocal = vec3(dot(gramaRot[0], foraMundo), dot(gramaRot[1], foraMundo), dot(gramaRot[2], foraMundo));
      vec2 foraXZ = length(foraLocal.xz) > 1e-5 ? normalize(foraLocal.xz) : vec2(0.0);

      // Neve encurta; a pegada abre (deita a cerda) e empurra a ponta para fora.
      transformed.y *= 1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve);
      transformed.y *= 1.0 - uGramaAbre * gramaA;
      transformed.xz += foraXZ * (${FORCA_FORA.toFixed(2)} * gramaA * uv.y);

      // Vento: mesma direção e mesma força das árvores; só a ponta anda.
      vec3 ventoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 ventoLocal = vec3(dot(gramaRot[0], ventoMundo), dot(gramaRot[1], ventoMundo), dot(gramaRot[2], ventoMundo));
      vec2 dirVento = length(ventoLocal.xz) > 1e-4 ? normalize(ventoLocal.xz) : vec2(0.0);
      float forcaGrama = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0);
      float ondaGrama = 0.75 + 0.25 * sin(uVentoTime * 1.0 + gramaBase.x * 0.45 + gramaBase.z * 0.33);
      transformed.xz += dirVento * (uVentoAmp * forcaGrama * ondaGrama * pow(uv.y, 1.5));
      ${NORMAL_CIMA_VERTICE}`;

const GRAMA_FRAGMENTO_DECL = `uniform sampler2D tDetalhe;
uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaMolhado;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
varying vec3 vNormalCima;
${HASH_GLSL}
`;

/**
 * Depois do `color_fragment`. A base entra mais escura que a ponta — o
 * gradiente vertical é o que faz a cerda chapada ler como volume. A neve só
 * branqueia a PONTA (`smoothstep(0.45, 0.95, uv.y)`), então o tufo parece
 * enterrado na neve, não pintado de branco.
 */
const GRAMA_FRAGMENTO_CODIGO = `#include <color_fragment>
      // O grão do chão (a MESMA textura de detalhe) quebra a cor chapada.
      float gramaGrao = texture2D(tDetalhe, vBase * 0.45).r;
      float gramaHash = hashGrama(vBase);
      // AO por instância: tufos vizinhos não têm a mesma luz (0,86–1,0).
      float gramaAOInst = 0.86 + 0.14 * hashGrama(vBase * 0.73 + vec2(11.3, 5.7));
      // O gradiente de base (0,6 + 0,4·uv.y) fica e é REFORÇADO pelo AO
      // vertical e pelo contato no pé — é o volume do tufo de perto.
      float gramaAO = (0.6 + 0.4 * vUvY)
        * mix(0.50, 1.0, vUvY)
        * gramaAOInst
        * mix(0.62, 1.0, smoothstep(0.0, 0.12, vUvY));
      vec3 corGrama = mix(uGramaA, uGramaB, gramaHash) * gramaAO;
      corGrama *= 0.86 + 0.28 * gramaGrao;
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
varying float vHaste;
varying vec2 vFlorBase;
varying vec3 vNormalCima;
`;

const FLOR_VERTICE_CODIGO = `#include <begin_vertex>
      // Cabinhi (y < 1) x pétala (y >= 1.02): separa o verde da cor sorteada.
      vHaste = step(position.y, 1.01);
      vec3 florBase = vec3(0.0);
      mat3 florRot = mat3(1.0);
      #ifdef USE_INSTANCING
        florBase = instanceMatrix[3].xyz;
        florRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vFlorBase = (modelMatrix * vec4(florBase, 1.0)).xz;
      // Fora da primavera uFlor é 0 e a flor inteira colapsa na base: os
      // triângulos ficam degenerados e não chegam a rasterizar.
      transformed *= uFlor;
      vec3 ventoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 ventoLocal = vec3(dot(florRot[0], ventoMundo), dot(florRot[1], ventoMundo), dot(florRot[2], ventoMundo));
      vec2 dirVento = length(ventoLocal.xz) > 1e-4 ? normalize(ventoLocal.xz) : vec2(0.0);
      float forcaFlor = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0);
      transformed.xz += dirVento
        * (uFlorVento * uFlor * forcaFlor * pow(max(position.y, 0.0) / 1.5, 1.5));
      ${NORMAL_CIMA_VERTICE}`;

const FLOR_FRAGMENTO_DECL = `uniform vec3 uFlorA;
uniform vec3 uFlorB;
uniform vec3 uFlorC;
varying float vHaste;
varying vec2 vFlorBase;
varying vec3 vNormalCima;
${HASH_GLSL}
`;

const FLOR_FRAGMENTO_CODIGO = `#include <color_fragment>
      float florHash = hashGrama(vFlorBase);
      vec3 corFlor = florHash < 0.34 ? uFlorA : (florHash < 0.67 ? uFlorB : uFlorC);
      corFlor *= 0.9 + 0.1 * (1.0 - vHaste);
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
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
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
function texturaDoCartao(): THREE.DataTexture {
  const t = texturaCartao();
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

/** O que a cena sabe do terreno além das células (2026-11-30). */
export interface GramaOpcoes {
  /** Legenda `terrenos.json`: dá a `altura` (em níveis) de cada símbolo. */
  terrenos?: unknown;
  /** Y do nível 1 (chão andável). A cena detalhada tem 0; a gerada, 0,4. */
  yNivel1?: number;
  /** Clareira de polígonos: o caminho apaga cartões, cerdas e flores. */
  oclusao?: UniformesOclusao;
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
export function criarGrama(
  celulas: string[],
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms,
  opcoes: GramaOpcoes = {}
): Grama {
  const g = lerGrama(cfg);
  const f = lerFlor(cfg);

  const { largura, altura } = medidasDe(celulas);
  const bytes = mascaraGrama(celulas);
  const mascara = texturaMascara(bytes.length ? bytes : new Uint8Array(1), largura, altura);

  // O canto do mundo vem do chão: a máscara e o splat têm de cair no mesmo
  // lugar, senão a grama abre caminho no lugar errado.
  const origem = origemDoChao(chao, g.origem);
  g.origem = origem;
  f.origem = origem;

  // A BORDA (2026-11-30): o campo de densidade a 4×4 amostras por célula troca
  // a linha reta da máscara por uma orla desfiada. O semeio o consulta por
  // `densidadeEm`; a franja pode cair até 0,6 célula fora da grama, mas nunca
  // em água/rocha (`bloqueio`). A ALTURA vem do mesmo tamanho de campo, com a
  // legenda: a grama nasce no piso da célula (rampa/planalto), não em y=0.
  const densidade = campoDensidade(bytes, largura, altura, origem);
  // Profundidade no grupo (0 na fronteira, 1 no miolo): é ela que encolhe o
  // cartão/tufo da orla e dá mais candidatos ali (`ORLA_RAIO` células).
  const interior = campoInterior(bytes, largura, altura, origem);
  // Margem da água: a grama para antes da margem, com uma borda contínua (não
  // um bloqueio de célula).
  const agua = campoAgua(celulas, origem);
  const alturaCampo = campoAltura(celulas, opcoes.terrenos, {
    origem,
    yNivel1: opcoes.yNivel1,
  });
  const bloqueio = bloqueioGrama(celulas);
  /** Y do plantio: o piso do terreno 2 cm abaixo, para a base não flutuar. */
  const plantarEm = (x: number, z: number): number => alturaEm(alturaCampo, x, z) - 0.02;

  const tufos = semearTufos(bytes, largura, altura, g, { densidade, interior, agua, bloqueio });
  const cartoes = semearCartoes(bytes, largura, altura, g, { densidade, interior, agua, bloqueio });
  const flores = semearFlores(bytes, largura, altura, f);

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por REFERÊNCIA: o splat sobe em `chao.atualizar` e a grama vê.
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(origem[0], origem[1]) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(largura, altura) },
    // Vento: o `world.ts` troca estes três pelos objetos do vento das árvores.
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
    uFlorVento: { value: Math.max(0.01, f.tamanho * 1.2) },
    uFlorA: { value: new THREE.Vector3(...f.cores[0]) },
    uFlorB: { value: new THREE.Vector3(...(f.cores[1] ?? f.cores[0])) },
    uFlorC: { value: new THREE.Vector3(...(f.cores[2] ?? f.cores[0])) },
  };

  // O chão compartilha a máscara pelo MESMO objeto de uniform (o `chao_view`
  // já criou um 1×1 preto): trocar aqui o `.value` basta, sem recriar nada.
  if (chao.tMascaraGrama) chao.tMascaraGrama.value = mascara;
  else chao.tMascaraGrama = { value: mascara };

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
    };
    // A chave do programa carrega a de antes (o `|nuvem`): sem isso os dois
    // materiais disputariam o mesmo programa em cache e um perderia a nuvem.
    const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
    mat.customProgramCacheKey = () => `${chaveAnterior}|${chave}`;
  };

  // CARPETE: material texturizado, com `alphaTest` (sem `transparent`: nada de
  // ordenar 52 mil instâncias por quadro) e normal imposta no fragmento.
  const matCartao = new THREE.MeshLambertMaterial({
    map: texturaDoCartao(),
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

  // CLAREIRA: a vegetação baixa também abre caminho. É o que faz o caminho
  // aparecer no chão — sem isso, só copa/tronco sumiam e a grama tapava tudo.
  if (opcoes.oclusao) {
    for (const mat of [matCartao, matGrama, matFlor]) {
      aplicarOclusao(mat, opcoes.oclusao, 'folha');
    }
  }

  const grupo = new THREE.Group();
  grupo.name = 'grama';

  const posicao = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const escala = new THREE.Vector3();
  const matriz = new THREE.Matrix4();
  const eixoY = new THREE.Vector3(0, 1, 0);
  /**
   * Matriz da instância: põe em (x, y, z), gira em Y e escala. O `y` vem do
   * campo de altura do terreno e entra AQUI, na posição — o deslocamento do
   * shader (`transformed`) continua local, então vento, abertura e neve não
   * mudam de escala com a altura do plantio.
   */
  const girar = (x: number, y: number, z: number, giro: number, sX: number, sY: number, sZ: number) => {
    posicao.set(x, y, z);
    quaternion.setFromAxisAngle(eixoY, giro);
    escala.set(sX, sY, sZ);
    matriz.compose(posicao, quaternion, escala);
  };

  // --- carpete (cartões) ---------------------------------------------------
  const larguraCartao = g.cartao_largura * g.escala_cartao;
  const alturaCartao = g.cartao_altura * g.escala_cartao;
  const malhaCartoes = new THREE.InstancedMesh(
    geometriaCartao(),
    matCartao,
    Math.max(1, cartoes.length)
  );
  malhaCartoes.count = cartoes.length;
  malhaCartoes.name = 'cartoes';
  malhaCartoes.castShadow = false;
  // Recebe sol/árvore/objeto e a sombra de nuvem; não projeta (custo/alfa).
  malhaCartoes.receiveShadow = true;
  // As posições são fixas e o conjunto cobre o mapa inteiro: o culling por
  // instância só gastaria CPU e erraria (a matriz não sai do lugar).
  malhaCartoes.frustumCulled = false;
  for (let i = 0; i < cartoes.length; i++) {
    const c: Cartao = cartoes[i];
    // Espelhar a largura em metade dos cartões dobra a variedade da textura
    // (a mesma 128×128 serve sem repetir o padrão no olho).
    const espelho = i % 2 === 0 ? 1 : -1;
    // `orla` < 1 na fronteira do gramado: o painel de 1,05 unidade vira um tufo
    // pequeno e a borda deixa de ler como recorte de billboard.
    const w = Math.max(0.05, larguraCartao * c.escala * c.orla) * espelho;
    const h = Math.max(0.02, alturaCartao * c.altura * c.orla);
    girar(c.x, plantarEm(c.x, c.z), c.z, c.giro, w, h, Math.abs(w));
    malhaCartoes.setMatrixAt(i, matriz);
  }
  malhaCartoes.instanceMatrix.needsUpdate = true;
  grupo.add(malhaCartoes);

  // --- cerdas ---------------------------------------------------------------
  const alturaDe = (t: Tufo): number => {
    // A escala da moita mapeia 0,8..1,25 na altura; fora dessa faixa grampeia
    // (a orla encolhe DEPOIS, em `orla`, para o fio não ficar com altura cheia).
    const u = Math.min(1, Math.max(0, (t.escala - 0.8) / 0.45));
    return (g.altura[0] + (g.altura[1] - g.altura[0]) * u) * t.orla;
  };
  const malhaTufos = new THREE.InstancedMesh(
    geometriaCerdas(g.largura),
    matGrama,
    Math.max(1, tufos.length)
  );
  malhaTufos.count = tufos.length;
  malhaTufos.name = 'tufos';
  malhaTufos.castShadow = false;
  malhaTufos.receiveShadow = true;
  malhaTufos.frustumCulled = false;
  for (let i = 0; i < tufos.length; i++) {
    const t = tufos[i];
    girar(
      t.x,
      plantarEm(t.x, t.z),
      t.z,
      t.giro,
      t.escala * t.orla,
      Math.max(0.02, alturaDe(t)),
      t.escala * t.orla
    );
    malhaTufos.setMatrixAt(i, matriz);
  }
  malhaTufos.instanceMatrix.needsUpdate = true;
  grupo.add(malhaTufos);

  // --- flores ---------------------------------------------------------------
  const malhaFlores = new THREE.InstancedMesh(geometriaFlor(), matFlor, Math.max(1, flores.length));
  malhaFlores.count = flores.length;
  malhaFlores.name = 'flores';
  malhaFlores.castShadow = false;
  malhaFlores.receiveShadow = false;
  malhaFlores.frustumCulled = false;
  for (let i = 0; i < flores.length; i++) {
    const fl = flores[i];
    const s = Math.max(0.02, f.tamanho * fl.escala);
    girar(fl.x, plantarEm(fl.x, fl.z), fl.z, fl.giro, s, s, s);
    malhaFlores.setMatrixAt(i, matriz);
  }
  malhaFlores.instanceMatrix.needsUpdate = true;
  grupo.add(malhaFlores);

  // --- atualização ---------------------------------------------------------

  let estacaoAtual = -1;
  const atualizar = (estacao: number, clima: EstadoClima | null): void => {
    const total = g.cores.length;
    const est = Number.isFinite(estacao) ? Math.min(total - 1, Math.max(0, Math.floor(estacao))) : 0;
    if (est !== estacaoAtual) {
      estacaoAtual = est;
      const [a, b] = g.cores[est];
      (uniforms.uGramaA.value as THREE.Vector3).set(a[0], a[1], a[2]);
      (uniforms.uGramaB.value as THREE.Vector3).set(b[0], b[1], b[2]);
    }
    // Flores: só na primavera (estação 0) e nunca com neve no ar — a neve já
    // chega no splat, mas uma flor branca abrindo no meio da nevada seria
    // mentira. Fora disso o `uFlor` zera e o triângulo colapsa.
    const neveAgora = clima && Number.isFinite(clima.neve) ? Math.max(0, clima.neve) : 0;
    uniforms.uFlor.value = est === 0 && neveAgora < 0.15 ? 1 : 0;
  };

  // Estado inicial (primavera): a grama já nasce colorida antes do primeiro
  // quadro, igual ao chão, que começa com a tinta da primavera.
  atualizar(0, null);

  return {
    mesh: grupo,
    mascara,
    atualizar,
    uniforms,
    tufos: tufos.length,
    cartoes: cartoes.length,
    flores: flores.length,
  };
}
