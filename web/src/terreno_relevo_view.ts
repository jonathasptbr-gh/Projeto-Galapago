/**
 * TERRENO CONTÍNUO DO JOGO (T2 do relevo orgânico) — a malha do chão, o
 * material dela e a lâmina de água dentro da terra.
 *
 * Substitui o terreno em blocos (topo plano por célula + paredes) por uma
 * malha de altura por chunk: 33×33 vértices (2 segmentos por célula), os
 * triângulos NW–SE que `sim/niveis.alturaEm` consulta, normais suaves do halo
 * (iguais dos dois lados da divisa) e 4 pesos de material por vértice.
 *
 * - **Material:** o MESMO `chaoMat` do `chao_view` (detalhe, splat, neve,
 *   pegada, tinta, sombra de nuvem). Este módulo só acrescenta um patch que
 *   troca a cor de base por célula pela mistura dos 4 materiais (terra, rocha,
 *   chão de mata, campo) no fragmento: o peso interpolado ganha um "relevo" de
 *   ruído (a textura de detalhe, já amostrada pelo chão) e é afiado — a borda
 *   sai recortada e irregular, em dedos, nunca reta nem borrada. As camadas do
 *   `chao_view` continuam por cima, na mesma ordem.
 * - **Margem:** a distância com sinal à água fixa (`margemDoChunk`), o teto do
 *   recuo (`tetoDoChunk`) e a margem viva (`vivaDoChunk`) por vértice, uma vez
 *   por chunk; o chão e a lâmina leem as mesmas.
 * - **Lâmina:** lago, rio e afluente no nível da água de cada chunk
 *   (`geometriaAguaInterior`); a beira é a interseção do plano com o relevo.
 *   O material é o da água (`agua_relevo_view`).
 *
 * Só desenho: nenhuma regra mora aqui.
 */

import * as THREE from 'three';
import { ALFA_CHAO, ALFA_LEITO } from './agua_fundura';
import { limitarGeometria } from './limites_geometria';
import { deUmaVez, type AosPoucos } from './sim/aos_poucos';
import { indiceNivel, normaisDaFileira } from './sim/niveis';
import { TOM_MAXIMO } from './sim/mapa/estilo_no_lugar';
import { GLSL_TERRA_LUGAR } from './terra_view';
import { SOMA_NA_MONTANHA, TIRA_DA_QUEDA, type ChunkRelevo } from './sim/mapa/relevo_chunk';
import { MARGEM_MAX } from './sim/agua_margem';
import { CANAIS_VIVA, CANAL_DO_FUNDO, comOsDoCorte, laminaDoCampo, margemETetoDoCampo, tetoDoRecuo, vivaDoCampo, type LaminaAgua } from './sim/mapa/margem_chunk';
import { LARGURA_BANCO } from './sim/mapa/hidrografia';
import { MONTANHA } from './sim/mapa/montanha';
import { blocosAosPoucos } from './sim/mapa/relevo';

import { ALTO_DA_MONTANHA, COR_LAJE, COR_LAJE_ESCURA, ROCHA_MONTANHA_GLSL, UNIFORMS_ROCHAS, cosGraus } from './rocha_montanha_view';
import { RELEVO_NOVO } from './sim/mapa/relevo_opcao';
import { COBRE_LAJE, LADO_LAJE, lajeDoChao } from './sim/pedra_laje';
import { coresDe } from './world_gen';
import { COR_DA_TRILHA, COR_TERRA_MOLHADA, LAMA_BEIRA_GLSL, NA_SERRA, NO_MONTE, NO_QUADRADO } from './relevo_view';
import { BEIRA_VIVA_GLSL, uniformsBeira } from './beira_viva_view';
import { encadearRemendo, remendar } from './remendo';
import { AVANCO_MAX, RECUO_MAX } from './sim/beira_viva';

/**
 * Distância com sinal à margem da água fixa (`sim/agua_margem`) nos vértices
 * do chunk (`(nx+1) × (nz+1)`), ou `null` sem água por perto. Calculada com
 * halo, então os dois lados da divisa concordam; memorizada por chunk (a
 * lâmina e o chão leem a mesma).
 */
const MARGENS = new WeakMap<ChunkRelevo, Float32Array | null>();
/** B6: o teto do recuo da linha d'água, saído do mesmo array com halo da margem. */
const TETOS = new WeakMap<ChunkRelevo, Float32Array | null>();
/** B93: os vértices que a margem viva calcula (`margemETetoDoCampo().conta`). */
const CONTAS = new WeakMap<ChunkRelevo, Uint8Array>();
export function margemDoChunk(c: ChunkRelevo): Float32Array | null {
  if (MARGENS.has(c)) return MARGENS.get(c) ?? null;
  // A conta é pura (`sim/mapa/margem_chunk`): o Worker da pré-construção faz a
  // mesma e a cena só a entrega aqui (`semearMargemDoChunk`).
  const res = margemETetoDoCampo(c);
  MARGENS.set(c, res?.margem ?? null);
  TETOS.set(c, res?.teto ?? null);
  if (res) CONTAS.set(c, res.conta);
  return res?.margem ?? null;
}

/**
 * B6: teto do recuo da linha d'água nos vértices do chunk (`null`: sem
 * água perto, vale `RECUO_MAX`). Memorizado com a margem.
 */
export function tetoDoChunk(c: ChunkRelevo): Float32Array | null {
  const margem = margemDoChunk(c);
  if (!TETOS.has(c)) {
    // Margem semeada sem teto (dado antigo do Worker): a conta sem halo.
    const lado = c.campo.largura * c.campo.resolucao + 1;
    TETOS.set(c, margem ? tetoDoRecuo(margem, lado, margem.length) : null);
  }
  return TETOS.get(c) ?? null;
}

/**
 * Entrega a margem já calculada FORA do quadro (Worker) para o chunk `c`. Só
 * vale se ela veio do mesmo relevo (mesma janela e mesmos selos): quem chama
 * confere isso.
 */
export function semearMargemDoChunk(
  c: ChunkRelevo,
  margem: Float32Array | null,
  viva?: Float32Array | null,
  teto?: Float32Array | null,
): void {
  MARGENS.set(c, margem);
  if (teto !== undefined) TETOS.set(c, teto);
  else TETOS.delete(c);
  if (viva !== undefined) VIVAS.set(c, viva);
}

/**
 * Margem viva (A8b) nos vértices do chunk: trios (curva, nascente, gramado) de
 * `sim/mapa/margem_chunk.vivaDoCampo`, memorizados como a margem.
 */
const VIVAS = new WeakMap<ChunkRelevo, Float32Array | null>();
export function vivaDoChunk(c: ChunkRelevo): Float32Array | null {
  if (VIVAS.has(c)) return VIVAS.get(c) ?? null;
  const margem = margemDoChunk(c);
  // Margem semeada sem a viva: a conta dos vértices é refeita, para a malha ser a mesma.
  const res = vivaDoCampo(c, margem, margem ? CONTAS.get(c) ?? margemETetoDoCampo(c)?.conta : null);
  VIVAS.set(c, res);
  return res;
}

/**
 * Símbolo de terreno (cores em `terrenos.json`) de cada plano de peso. O plano
 * 0 era a areia da costa; sem mar, é a TERRA (`:`) do leito d'água e do fundo
 * de cratera (2026-12-04).
 */
export const SIMBOLOS_PESO = [':', '^', ',', ','] as const;


/**
 * B93: faixa (u da linha d'água) em que a cor da beira some, e o ruído que
 * recorta o fim dela. Com o ruído ao máximo tudo acaba antes de `MARGEM_MAX`.
 */
export const FIM_DA_BEIRA = [1.15, 1.75] as const;
export const RUIDO_DO_FIM = 0.4;
/** B93: a praia acaba mais longe: a grama só nasce no fim do banco de cascalho (`praia.meioDaPraia`). */
export const FIM_DA_PRAIA = [1.8, 1.98] as const;

/** Parâmetros da borda orgânica (desenho). */
export const BORDA_PADRAO = {
  /** Escalas da textura de detalhe nas duas amostras de ruído da borda. */
  escala: [0.045, 0.11] as [number, number],
  /** Quanto o ruído empurra o peso (0 = borda pelo peso puro). */
  ruido: 0.5,
  /** Largura da mistura depois de afiar (em unidades de peso). */
  faixa: 0.15,
  /**
   * Rocha pela ENCOSTA (T4), em graus: a partir do primeiro a rocha começa a
   * aparecer em qualquer bioma; no segundo ela domina. É o que faz a serra ler
   * como serra e não como gramado inclinado.
   */
  rochaEncosta: [22, 32] as [number, number],
};

/**
 * Geometria do chunk em coordenadas de MUNDO: posição, normal, pesos (`pesosBioma`, RGBA8 normalizado) e
 * índices dos triângulos NW–SE.
 */
export const geometriaTerrenoRelevo = (c: ChunkRelevo): THREE.BufferGeometry => deUmaVez(terrenoAosPoucos(c));

/** DS23: `geometriaTerrenoRelevo` fileira a fileira, para a montagem do chunk caber no quadro. */
export function* terrenoAosPoucos(c: ChunkRelevo): AosPoucos<THREE.BufferGeometry> {
  const campo = c.campo;
  const r = campo.resolucao;
  const nx = campo.largura * r;
  const nz = campo.altura * r;
  const lado = nx + 1;
  const total = lado * (nz + 1);
  const pos = new Float32Array(total * 3);
  let indices = new Uint16Array(nx * nz * 6);
  for (let z = 0; z <= nz; z++) {
    for (let x = 0; x <= nx; x++) {
      const i = z * lado + x;
      const wx = campo.origem[0] + x / r;
      const wz = campo.origem[1] + z / r;
      pos[i * 3] = wx;
      pos[i * 3 + 1] = campo.base[indiceNivel(campo, x, z)];
      pos[i * 3 + 2] = wz;
      if (x < nx && z < nz) {
        const a = i, b = i + 1, s = i + lado, d = s + 1;
        // a→d→b e a→s→d: viradas para cima (+y) e cortadas na diagonal NW–SE,
        // a mesma de `niveis.alturaEm`.
        const o = (z * nx + x) * 6;
        indices[o] = a;
        indices[o + 1] = d;
        indices[o + 2] = b;
        indices[o + 3] = a;
        indices[o + 4] = s;
        indices[o + 5] = d;
      }
    }
    yield;
  }
  let normais = c.normais;
  const blocos = c.blocos !== undefined ? c.blocos : yield* blocosAosPoucos(campo, c.semente);
  if (blocos) {
    // O chão que se desenha é o do jogo sem os blocos: eles têm a malha deles.
    const base = new Float32Array(campo.base), semBlocos = { ...campo, base };
    for (let i = 0; i < base.length; i++) base[i] -= blocos[i];
    normais = new Float32Array(total * 3);
    for (let z = 0; z <= nz; z++) {
      normaisDaFileira(semBlocos, z, normais, z * lado * 3);
      for (let x = 0; x <= nx; x++) pos[(z * lado + x) * 3 + 1] = base[indiceNivel(campo, x, z)];
      yield;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normais, 3));
  geo.setAttribute('pesosBioma', new THREE.BufferAttribute(c.pesos, 4, true));
  // LC5: a trilha de bicho da mata; sem o atributo o shader lê 0.
  if (c.trilha) geo.setAttribute('trilhaChao', new THREE.BufferAttribute(c.trilha, 1, true));
  if (c.tom) geo.setAttribute('tomChao', new THREE.BufferAttribute(c.tom, 2, true));
  // Faixa de terra molhada (água A1): 0 a `MARGEM_MAX` unidades em terra, 1 na
  // linha d'água; acima de 1 é o leito (A2), até 2 a `MARGEM_MAX` dentro da
  // água. Zero (o padrão sem atributo) = seco.
  const margem = margemDoChunk(c);
  const beira = new Float32Array(total);
  if (margem) for (let i = 0; i < total; i++) beira[i] = Math.min(2, Math.max(0, 1 + margem[i] / MARGEM_MAX));
  geo.setAttribute('beiraAgua', new THREE.BufferAttribute(beira, 1));
  // Margem viva (A8b): lado da curva (praia/barranco), nascente, gramado (R1)
  // e cascalho (R2) num vec4; a profundidade abaixo do topo da parede do
  // barranco (R2) e a várzea (R3) num float cada — o mesmo buffer
  // intercalado, sem cópia.
  const viva = margem ? vivaDoChunk(c) : null;
  const intercalado = new THREE.InterleavedBuffer(viva ?? new Float32Array(total * CANAIS_VIVA), CANAIS_VIVA);
  geo.setAttribute('margemViva', new THREE.InterleavedBufferAttribute(intercalado, 4, 0));
  geo.setAttribute('margemCorte', new THREE.InterleavedBufferAttribute(intercalado, 1, 4));
  geo.setAttribute('margemVarzea', new THREE.InterleavedBufferAttribute(intercalado, 1, 5));
  // N1: altura do chão acima da água e lama com causa (vec2). Sem margem o
  // buffer é zero, mas aí a `beiraAgua` também é: nada da beira se desenha.
  geo.setAttribute('margemAgua', new THREE.InterleavedBufferAttribute(intercalado, 2, 6));
  // R5: laje de pedra (margem e leito de rocha).
  geo.setAttribute('margemLaje', new THREE.InterleavedBufferAttribute(intercalado, 1, 8));
  // R7: beira viva (inclinação, fator da ondulação, amplitude e grão do micro-relevo).
  geo.setAttribute('beiraViva', new THREE.InterleavedBufferAttribute(intercalado, 4, 9));
  // R7c: ondulação da margem (cos/sen ao longo da corrente e o ritmo).
  geo.setAttribute('beiraOnda', new THREE.InterleavedBufferAttribute(intercalado, 3, 13));
  // O fundo do lago: folhas, plantas, pedra e areia (o lodo vem na várzea).
  geo.setAttribute('fundoLago', new THREE.InterleavedBufferAttribute(intercalado, 4, CANAL_DO_FUNDO + 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  yield;
  limitarGeometria(geo);
  return geo;
}


/**
 * DS25: o chão pinta por último entre os opacos da cena, antes da água (2): é o fragmento mais caro, e lajes, moitas,
 * pedras e troncos (e a casca dele, que fica em 0) o cobrem em boa parte. Com `LessDepth`, no
 * empate de profundidade ganha quem já está no pixel.
 */
export const ORDEM_CHAO = 0.5;

/** A malha do terreno de um chunk (o material é o do chão, compartilhado). */
export function malhaTerrenoRelevo(c: ChunkRelevo, material: THREE.Material, geometria = geometriaTerrenoRelevo(c)): THREE.Mesh {
  const mesh = new THREE.Mesh(geometria, material);
  mesh.name = 'terreno_gerado';
  mesh.renderOrder = ORDEM_CHAO;
  mesh.receiveShadow = true;
  // D5 (operador, 2026-12-03): o relevo projeta sombra — o morro ganha volume
  // e a encosta do lado oposto ao sol escurece. Só o chunk
  // com declive de costas para o sol entra no passe (`sombra_chao`).
  mesh.castShadow = true;
  return mesh;
}

// --- material: mistura dos pesos no fragmento --------------------------------

const VERTICE_DECL = `attribute vec4 pesosBioma;
attribute float trilhaChao;
varying float vTrilhaChao;
attribute vec2 tomChao;
varying vec2 vTomChao;
attribute float beiraAgua;
attribute vec4 margemViva;
attribute float margemCorte;
attribute float margemVarzea;
attribute vec2 margemAgua;
attribute float margemLaje;
attribute vec4 beiraViva;
attribute vec3 beiraOnda;
attribute vec4 fundoLago;
varying vec4 vFundoLago;
varying vec4 vBeiraViva;
varying vec3 vBeiraOnda;
varying vec4 vPesosBioma;
varying float vBeiraAgua;
varying vec4 vMargemViva;
varying float vMargemCorte;
varying float vMargemVarzea;
varying vec2 vMargemAgua;
varying float vMargemLaje;
varying float vChaoY;
`;

const VERTICE_CODIGO = `#include <begin_vertex>
      vPesosBioma = pesosBioma;
      vTrilhaChao = trilhaChao;
      vTomChao = tomChao;
      vBeiraAgua = beiraAgua;
      vMargemViva = margemViva;
      vMargemCorte = margemCorte;
      vMargemVarzea = margemVarzea;
      vMargemAgua = margemAgua;
      vMargemLaje = margemLaje;
      vBeiraViva = beiraViva;
      vBeiraOnda = beiraOnda;
      vFundoLago = fundoLago;
      vChaoY = (modelMatrix * vec4(transformed, 1.0)).y;
`;

const FRAGMENTO_DECL = `${LAMA_BEIRA_GLSL}
${BEIRA_VIVA_GLSL}
varying vec4 vBeiraViva;
varying vec3 vBeiraOnda;
varying vec4 vFundoLago;
uniform vec3 uBiomaA[4];
uniform vec3 uBiomaB[4];
uniform vec2 uBordaEscala;
uniform float uBordaRuido;
uniform float uBordaFaixa;
uniform vec2 uRochaNormalY;
uniform vec3 uTerraMolhada;
uniform vec3 uLeito;
uniform vec3 uLeitoLimo;
uniform vec3 uPraia;
uniform vec3 uBarranco;
uniform vec3 uMusgo;
uniform vec3 uCamada;
uniform vec3 uLaje;
uniform vec3 uLajeEscura;
varying float vTrilhaChao;
varying vec2 vTomChao;
varying vec4 vPesosBioma;
${GLSL_TERRA_LUGAR}varying float vBeiraAgua;
varying vec4 vMargemViva;
varying float vMargemCorte;
varying float vMargemVarzea;
varying vec2 vMargemAgua;
varying float vMargemLaje;
varying float vChaoY;
`;

/** O leito de cada fundo do lago, por cima do cascalho do rio. A laje rachada da pedra e a lama do lodo entram depois, com a laje e a várzea. */
const LEITO_DO_FUNDO = `if (NO_QUADRADO(vFundoLago.x + vFundoLago.y + vFundoLago.z + vFundoLago.w) > 0.0) {
          vec3 leitoFundo = mix(vec3(0.09, 0.06, 0.03), vec3(0.24, 0.17, 0.08), smoothstep(0.3, 0.7, rb1)) * (0.75 + 0.5 * seixo) * vFundoLago.x;
          leitoFundo += mix(vec3(0.42, 0.37, 0.22), vec3(0.16, 0.2, 0.08), smoothstep(0.42, 0.62, rb1)) * (0.85 + 0.25 * seixo) * vFundoLago.y;
          leitoFundo += mix(vec3(0.3, 0.3, 0.26), vec3(0.4, 0.38, 0.3), seixo) * vFundoLago.z;
          // A areia faz ondas miúdas.
          float dunas = sin(vChaoXZ.x * 9.0 + vChaoXZ.y * 14.0 + 5.0 * rb1 + 3.0 * rb2);
          leitoFundo += vec3(0.62, 0.53, 0.34) * (0.9 + 0.1 * smoothstep(-0.4, 0.6, dunas) + 0.12 * (rb1 - 0.5)) * vFundoLago.w;
          corLeito = mix(corLeito, vec3(0.0), min(1.0, vFundoLago.x + vFundoLago.y + vFundoLago.z + vFundoLago.w)) + leitoFundo * luzBioma;
        }`;

/** O alfa do chão na cena, até se saber que ele é leito. */
const MARCA = `float leitoMarca = ${ALFA_CHAO};`;
/**
 * Entra logo depois do \`map_fragment\`, ANTES do código do \`chao_view\` (que
 * começa por \`cor = diffuseColor.rgb\`): escreve a cor de base, de onde partem
 * detalhe, umidade, neve, pegada, tinta e nuvem.
 */
const FRAGMENTO_CODIGO = `#include <map_fragment>
      ${MARCA}
      // Quanto do ponto é chão de gramado: a rocha, a terra, a lama, a areia e o leito descontam.
      float pisoVerde = 1.0;
      // Uma conta só de cada: o chao_view, mais adiante, usa as quatro (JA_LIDOS).
      float quenteChao = estiloQuente(vChaoXZ);
      float rb1 = texture2D(tDetalhe, vChaoXZ * uBordaEscala.x).r;
      vec2 chaoUv = (vChaoXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 sp = texture2D(tSplat, chaoUv);
      float gramaBruta = texture2D(tMascaraGrama, chaoUv).r;
      {
        float rb2 = texture2D(tDetalhe, vChaoXZ * uBordaEscala.y + vec2(0.37, 0.71)).r;
        float luzBioma = 0.9 + 0.18 * texture2D(tDetalhe, vChaoXZ * 0.013 + vec2(0.11, 0.83)).r;
        vec3 corBioma = vec3(0.0);
        // O que a terra da beira e o leito dividem. No chão seco (vBeiraAgua = 0) nada disto pesa.
        bool haBeira = NO_QUADRADO(vBeiraAgua) > 0.001;
        float distTerra = ${MARGEM_MAX.toFixed(1)}, naBeira = 0.0, bvMicro = 0.0, bvMedio = 0.0, dentroAgua = 0.0, noFundo = 0.0;
        float seixo = 0.0, praia = 0.0, barranco = 0.0, nascente = 0.0, varzea = 0.0;
        float laje = 0.0, lajeT1 = 0.5, lajeT2 = 0.5, fenda = 0.0;
        float dAguaBruta = (vBeiraAgua - 1.0) * ${MARGEM_MAX.toFixed(1)};
        if (haBeira) {
        distTerra = (1.0 - min(vBeiraAgua, 1.0)) * ${MARGEM_MAX.toFixed(1)};
        // B93: a cor da beira some aos poucos, recortada pelo ruído, antes dos 2 u
        // em que os canais por vértice acabam: com um corte ali, a terra baixa
        // (encharcada até o fim da faixa) acabava em dentes de triângulo.
        naBeira = step(0.001, vBeiraAgua) *
          (1.0 - smoothstep(${FIM_DA_BEIRA[0].toFixed(2)}, ${FIM_DA_BEIRA[1].toFixed(2)}, distTerra + (rb2 - 0.5) * ${RUIDO_DO_FIM.toFixed(2)}));
        // R7: beira viva — o MESMO campo da lâmina. O micro-relevo desloca a
        // linha média (a faixa molhada, a lama, a praia e o leito seguem as
        // reentrâncias e as pontas) e ergue o chão nas pontas.
        if (vBeiraAgua > 0.001 && vBeiraViva.z > 0.0 && vBeiraAgua < 1.6) {
          bvMicro = vBeiraViva.z * beiraForma(vChaoXZ, vBeiraViva.w);
          bvMedio = beiraAnda(-bvMicro, vBeiraViva.x);
          distTerra = clamp(-(dAguaBruta + bvMedio), 0.0, ${MARGEM_MAX.toFixed(1)});
        }
        dentroAgua = smoothstep(1.02, 1.22, vBeiraAgua + bvMedio / ${MARGEM_MAX.toFixed(1)} + (rb2 - 0.5) * 0.08);
        seixo = texture2D(tDetalhe, vChaoXZ * 0.37 + vec2(0.29, 0.61)).r;
        // O chão da margem segue água adentro e vira o fundo aos poucos: a beira e o fundo são um terreno só.
        noFundo = leitoNoFundo(dAguaBruta + bvMedio, rb1, rb2);
        // Margem viva (A8b): praia na curva de dentro, barranco na de fora,
        // musgo em volta da nascente (\`sim/mapa/hidrografia.MargemViva\`).
        // L6 (B11): a curva vem por vértice e muda devagar ao longo do rio —
        // sem ruído, o começo da praia era um corte reto de través na beira.
        float curvaRec = vMargemViva.x + (rb1 - 0.5) * 0.35 + (seixo - 0.5) * 0.2;
        praia = smoothstep(0.1, 0.7, curvaRec);
        barranco = smoothstep(0.1, 0.7, -curvaRec);
        nascente = smoothstep(0.02, 0.6, vMargemViva.y);
        // R5: a laje de pedra, e as placas e fendas dela: as mesmas na margem e no leito.
        varzea = vMargemVarzea;
        laje = smoothstep(0.15, 0.6, vMargemLaje) * naBeira;
        if (NO_QUADRADO(laje) > 0.0) {
          lajeT1 = texture2D(tDetalhe, vChaoXZ * 0.55 + vec2(0.17, 0.83)).r;
          lajeT2 = texture2D(tDetalhe, vChaoXZ * 1.9 + vec2(0.61, 0.29)).r;
          fenda = 1.0 - smoothstep(0.0, 0.05, abs(lajeT1 - 0.5));
        }
        }
        // DS25: sob a água o leito cobre a cor inteira, e a terra só se calcula onde aparece.
        float terraAqui = 1.0 - noFundo;
        if (NO_QUADRADO(terraAqui) > 0.0) {
        vec4 pesoBase = vPesosBioma / max(dot(vPesosBioma, vec4(1.0)), 1e-4);
        // Rocha pela encosta: a normal suave do chão (a do vértice) decide;
        // uRochaNormalY = (cos do ângulo cheio, cos do ângulo de início).
        float rochaEncosta = 1.0 - smoothstep(uRochaNormalY.x, uRochaNormalY.y, normalize(vChaoNormal).y);
        // A8b: o flanco do leito, rente à água, é barranco de terra, não
        // rocha cinza (a grama que some na beira deixava ver a rocha pálida).
        float beiraTerra = step(0.001, vBeiraAgua) *
          (1.0 - smoothstep(1.3, 1.95, (1.0 - min(vBeiraAgua, 1.0)) * ${MARGEM_MAX.toFixed(1)}));
        float encostaBeira = rochaEncosta * beiraTerra;
        pesoBase.y = max(pesoBase.y, rochaEncosta * (1.0 - beiraTerra) FORA_DA_MONTANHA);
        pesoBase /= max(dot(pesoBase, vec4(1.0)), 1e-4);
        vec4 relevoPeso = pesoBase + uBordaRuido * (vec4(rb1, rb2, 1.0 - rb1, 1.0 - rb2) - 0.5);
        float topoPeso = max(max(relevoPeso.x, relevoPeso.y), max(relevoPeso.z, relevoPeso.w));
        vec4 pesoFino = clamp((relevoPeso - (topoPeso - uBordaFaixa)) / uBordaFaixa, 0.0, 1.0);
        pesoFino /= max(dot(pesoFino, vec4(1.0)), 1e-4);
        float tomBioma = 0.12 + 0.76 * texture2D(tDetalhe, vChaoXZ * 0.021 + vec2(0.53, 0.19)).r;
        corBioma = pesoFino.x * mix(uBiomaA[0], uBiomaB[0], tomBioma)
                      + pesoFino.y * mix(uBiomaA[1], uBiomaB[1], tomBioma)
                      + pesoFino.z * mix(uBiomaA[2], uBiomaB[2], tomBioma)
                      + pesoFino.w * mix(uBiomaA[3], uBiomaB[3], tomBioma);
        // Antes da linha da luz: a montanha entra no lugar dela e desconta daqui.
        pisoVerde = pesoFino.z + pesoFino.w;
        corBioma *= luzBioma;
        // Terra molhada (água A1): pela distância real à linha d'água, não pela
        // célula — some a franja de chão nu em degraus. Sob a água, leito escuro.
        // DO1: no chão seco tudo daqui em diante sai multiplicado por zero.
        if (haBeira) {
        float distBruta = (1.0 - min(vBeiraAgua, 1.0)) * ${MARGEM_MAX.toFixed(1)};
        float praiaNaBeira = step(0.001, vBeiraAgua) *
          (1.0 - smoothstep(${FIM_DA_PRAIA[0].toFixed(2)}, ${FIM_DA_PRAIA[1].toFixed(2)}, distBruta));
        // A ondulação só escurece a faixa de recém-molhado, que seca com atraso
        // (~4 s; na laje, ~1,5 s). Três instantes dela: agora, −1,5 s e −3 s.
        // Fora destas distâncias, com a linha no extremo (AVANCO_MAX, RECUO_MAX), ou nada foi molhado ou tudo está sob a água.
        float bvRecem = 0.0;
        if (vBeiraAgua > 0.001 && vBeiraViva.z > 0.0 && uBeiraOnda > 0.0 && vBeiraViva.y > 0.0 &&
            dAguaBruta > ${(-0.1 - AVANCO_MAX).toFixed(2)} && dAguaBruta < ${(0.02 + RECUO_MAX).toFixed(2)}) {
          vec3 bvPeso, bvFase;
          beiraTrem(vChaoXZ, bvPeso, bvFase);
          float c0 = smoothstep(-0.1, 0.02, dAguaBruta + beiraAnda(beiraOndulacaoT(vBeiraOnda, bvPeso, bvFase, uBeiraTempo, vBeiraViva.y) - bvMicro, vBeiraViva.x));
          float c1 = smoothstep(-0.1, 0.02, dAguaBruta + beiraAnda(beiraOndulacaoT(vBeiraOnda, bvPeso, bvFase, uBeiraTempo - 1.5, vBeiraViva.y) - bvMicro, vBeiraViva.x));
          float c2 = smoothstep(-0.1, 0.02, dAguaBruta + beiraAnda(beiraOndulacaoT(vBeiraOnda, bvPeso, bvFase, uBeiraTempo - 3.0, vBeiraViva.y) - bvMicro, vBeiraViva.x));
          float idade = mix(4.0, 1.5, smoothstep(0.15, 0.6, vMargemLaje));
          bvRecem = max(c1 * max(0.0, 1.0 - 1.5 / idade), c2 * max(0.0, 1.0 - 3.0 / idade)) * (1.0 - c0);
        }
        // N1 (revisão de naturalidade): a beira segue a ALTURA do chão acima da
        // água, não a distância horizontal — no barranco a faixa tem
        // centímetros, no plano é larga e recortada pelo próprio relevo.
        float mancha = texture2D(tDetalhe, vChaoXZ * 0.033 + vec2(0.71, 0.13)).r;
        float hAgua = vMargemAgua.x + bvMicro;
        float hRec = hAgua + (rb1 - 0.5) * 0.06 + (seixo - 0.5) * 0.03;
        // Faixa em que o nível oscila (até a cheia, ~0,15 u acima da água).
        float zonaCheia = 1.0 - smoothstep(0.05, 0.14, hRec);
        // Rente à água, o chão encharcado por capilaridade: poucos centímetros.
        float zonaRente = 1.0 - smoothstep(0.02, 0.07, hRec);
        // R1/R2: gramado e banco de cascalho (a lama deles já vem rara na causa).
        float gramado = vMargemViva.z;
        float cascalho = vMargemViva.w;
        // Lama só com causa (manchas, bordas das poças), e só na faixa da
        // cheia: a beira comum é vegetada até a água. L6 (B11): a borda é a
        // MESMA conta da casca de lama (\`relevo_view.lamaBordaBeira\`), com o
        // ruído fino que tira o corte reto dos triângulos de 0,5 u.
        float lamaBorda = lamaBordaRuido(tDetalhe, vChaoXZ);
        float molhadoBeira = lamaBordaBeira(distTerra, hAgua, vMargemAgua.y, mancha, lamaBorda);
        // Chão da beira (2026-12-13, operador): a lama é de UMA cor, a da
        // terra molhada, só mais escura rente à água; a variação vem da
        // casca de relevo (torrões, grão, poças) e não de manchas de tom.
        vec3 corMolhada = uTerraMolhada * luzBioma;
        corMolhada *= mix(1.0, 0.78, 1.0 - smoothstep(0.0, 0.35, distTerra));
        // Sob a grama da beira o chão é terra úmida neutra, até ~0,35 u
        // acima da água, em vez do verde saturado de base.
        float umidoVerde = (1.0 - smoothstep(0.12, 0.4, hAgua + (rb2 - 0.5) * 0.1)) * naBeira;
        // A8b (operador): chão verde não é gramado — o gramado são os fios. Onde a máscara tem grama, o piso (\`chao_view\`) leva a cor deles por cima desta.
        // Chão da beira: nem limo pintado — onde o chão seria verde, o tapete
        // de cartões cobre a terra (mesmo limiar dos fios, \`sim/grama_lote\`).
        vec3 corUmida = uTerraMolhada * 1.18 * luzBioma;
        // O plano de terra (o leito, \`sim/mapa/relevo_chunk.pesosJogo\`)
        // vaza ~1 u da célula d'água para a terra seca: na beira ele é terra
        // úmida, não a terra fofa laranja (essa fica no fundo de cratera).
        corBioma = mix(corBioma, corUmida, pesoFino.x * naBeira);
        corBioma = mix(corBioma, corUmida, umidoVerde * (1.0 - 0.75 * cascalho));
        // N1: rente à água, sem lama, só o chão mais escuro do encharcado.
        corBioma = mix(corBioma, corUmida * 0.82, zonaRente * naBeira * (1.0 - cascalho) * 0.6);
        pisoVerde *= 1.0 - zonaRente * naBeira;
        // R3: várzea / brejo — a faixa inteira, entre os dedos e as poças, é
        // terra encharcada e escura até perto do fim dela (o desenho lê até 2 u da
        // água mais perto: as poças levam a faixa adiante). A lama da beira
        // continua em volta de cada poça. Sem musgo pintado (chão da beira).
        float brejo = varzea * naBeira * (1.0 - smoothstep(1.2, 1.9, distTerra + (rb1 - 0.5) * 0.6));
        corBioma = mix(corBioma, corUmida * 0.8, brejo);
        pisoVerde *= (1.0 - brejo) * (1.0 - lamaNua(tDetalhe, vChaoXZ, distTerra, hAgua, vMargemAgua.y, mancha, lamaBorda));
        // CB2 (operador: fronteiras sem suavização): na franja da lama a cor
        // começa perto da terra úmida em volta e escurece para o miolo.
        corMolhada *= mix(1.1, 1.0, smoothstep(0.2, 0.7, molhadoBeira));
        corBioma = mix(corBioma, corMolhada, molhadoBeira * naBeira);
        // Praia: cascalho e areia claros, mais escuros (molhados) rente à água.
        // R2: o banco de cascalho alarga a faixa até o fim dele e ganha calhaus
        // (manchas grossas claras com vãos escuros entre elas).
        float largPraia = max(0.4 + 1.5 * praia, 0.55 + ${LARGURA_BANCO.toFixed(2)} * cascalho);
        float praiaPeso = max(praia, cascalho);
        // CB2: a praia entra numa faixa de ao menos ~0,45 u (antes, na praia
        // estreita, ~0,16 u: um degrau do cascalho claro para a terra úmida).
        float naPraia = (1.0 - smoothstep(largPraia * mix(0.45, 0.7, cascalho), largPraia + 0.25, distTerra + (rb2 - 0.5) * 0.5 + lamaBorda * 0.5)) * praiaPeso;
        // Onde há lama a areia cede: a casca de lama acaba no chão da mesma cor.
        float ondePraia = naPraia * praiaNaBeira * (1.0 - areiaCede(distTerra, hAgua, vMargemAgua.y, sp.g, mancha, lamaBorda));
        if (NO_QUADRADO(ondePraia) > 0.0) {
        vec3 corPraia = uPraia * (0.8 + 0.34 * smoothstep(0.3, 0.75, seixo)) * luzBioma;
        // L6 (B11): grão e areia úmida em manchas — a praia lia chapada.
        corPraia *= 0.88 + 0.22 * texture2D(tDetalhe, vChaoXZ * 2.3 + vec2(0.13, 0.47)).r;
        corPraia = mix(corPraia, corUmida, 0.35 * smoothstep(0.45, 0.8, rb2 * 0.6 + (1.0 - seixo) * 0.4));
        float calhau = texture2D(tDetalhe, vChaoXZ * 1.7 + vec2(0.41, 0.07)).r;
        corPraia *= mix(1.0, 0.62 + 0.5 * smoothstep(0.32, 0.6, calhau), cascalho);
        corPraia *= mix(0.72, 1.0, smoothstep(0.05, 0.5, distTerra));
        corBioma = mix(corBioma, corPraia, ondePraia);
        pisoVerde *= 1.0 - ondePraia;
        }
        // Barranco: terra exposta e escura, cortada pela correnteza, rente à
        // água — só no corte (a face inclinada); o pé plano é lama da beira.
        float naBarranco = (1.0 - smoothstep(0.2, 0.65, distTerra + (rb1 - 0.5) * 0.35)) * barranco;
        vec3 corBarranco = uBarranco * (0.75 + 0.4 * rb2) * luzBioma;
        // R2: na parede do barranco, camadas de terra paralelas ao topo (pelo
        // corte: húmus escuro em cima, depois faixas de argila, terra
        // avermelhada e areia, onduladas) e raízes penduradas do gramado.
        // A inclinação é a do triângulo (derivadas de tela), não a normal
        // suave do vértice: esta achata perto do topo, onde ficam as raízes.
        vec3 pParede = vec3(vChaoXZ.x, vChaoY, vChaoXZ.y);
        vec3 nParede = normalize(cross(dFdx(pParede), dFdy(pParede)));
        float parede = (1.0 - smoothstep(0.55, 0.85, abs(nParede.y))) * barranco * naBeira *
          smoothstep(0.0, 0.03, vMargemCorte);
        if (NO_QUADRADO(parede) > 0.001) {
          float ondulaParede = texture2D(tDetalhe, vChaoXZ * 0.21).r;
          // Camadas de terra paralelas ao topo, pela profundidade abaixo dele:
          // variações da própria cor do barranco (a mesma família da lama e do
          // chão em volta), duas faixas largas alternadas com transição macia,
          // e o topo, sob a grama, um pouco mais escuro (húmus). As raízes são
          // objetos à parte (\`sim/raiz_malha\`), não pintura.
          float k = vMargemCorte + (rb1 - 0.5) * 0.12 + (ondulaParede - 0.5) * 0.12;
          float onda = 0.5 + 0.5 * cos(max(0.0, k - 0.2) * 3.14159 / 0.38);
          vec3 corCamada = mix(corBarranco, uCamada * (0.8 + 0.3 * rb2) * luzBioma, smoothstep(0.25, 0.75, onda) * 0.55);
          corCamada = mix(corCamada * 0.84, corCamada, smoothstep(0.08, 0.26, k));
          corBarranco = mix(corBarranco, corCamada, parede);
        }
        float corte = 1.0 - smoothstep(0.8, 0.95, abs(nParede.y));
        float ondeBarranco = max(max(naBarranco * corte, encostaBeira * 0.85), parede) * naBeira;
        corBioma = mix(corBioma, corBarranco, ondeBarranco);
        pisoVerde *= 1.0 - ondeBarranco;
        // R5: laje de pedra — rocha lavada em placas com fendas, na parede
        // (com estratos horizontais) e numa faixa recortada rente à água;
        // mais escura onde a água molha. Toma o lugar da terra e da lama.
        float ingreme = 1.0 - smoothstep(0.55, 0.85, abs(nParede.y));
        if (NO_QUADRADO(laje) > 0.0) {
        float estrato = 0.5 + 0.5 * cos((vChaoY + (lajeT1 - 0.5) * 0.15) * 3.14159 / 0.22);
        vec3 corLaje = mix(uLajeEscura, uLaje, 0.35 + 0.45 * lajeT2 + 0.2 * rb2) * luzBioma;
        corLaje *= (1.0 - 0.45 * fenda) * mix(1.0, 0.82 + 0.18 * estrato, ingreme);
        corLaje *= mix(0.72, 1.0, smoothstep(0.0, 0.12, hAgua));
        float naLaje = max(1.0 - smoothstep(1.0, 1.8, distTerra + (lajeT1 - 0.5) * 0.8), ingreme);
        corBioma = mix(corBioma, corLaje, laje * naLaje);
        pisoVerde *= 1.0 - laje * naLaje;
        }
        // Musgo da nascente: verde fechado só rente às pedras do olho d'água.
        float musgo = nascente * smoothstep(0.35, 0.6, rb1 * 0.5 + seixo * 0.5 + 0.15) *
          (1.0 - smoothstep(0.25, 0.6, distTerra + (rb2 - 0.5) * 0.2));
        corBioma = mix(corBioma, uMusgo * (0.8 + 0.4 * tomBioma) * luzBioma, musgo * naBeira);
        // R7: o recém-molhado — a faixa que a ondulação acabou de descobrir.
        corBioma *= 1.0 - 0.32 * bvRecem;
        pisoVerde *= (1.0 - bvRecem) * (1.0 - musgo * naBeira);
        }
        }
        // Leito (água A2): a água cristalina deixa ver o fundo, então sob ela
        // o chão vira cascalho e areia claros com manchas de limo; a cor e o
        // escurecer pela profundidade são da lâmina (absorção), não daqui.
        if (NO_QUADRADO(noFundo) > 0.0) {
        float limo = smoothstep(0.55, 0.72, rb1 * 0.6 + texture2D(tDetalhe, vChaoXZ * 0.09).r * 0.4);
        limo = max(limo, nascente * 0.8);
        vec3 corLeito = mix(uLeito, uLeitoLimo, limo * 0.35) *
          (0.78 + 0.42 * smoothstep(0.25, 0.75, seixo)) * luzBioma;
        ${LEITO_DO_FUNDO}
        corLeito = mix(corLeito, uPraia * (0.85 + 0.3 * seixo) * luzBioma, praia * 0.45);
        // R3: sob os dedos e as poças da várzea o fundo é lama escura com limo.
        corLeito = mix(corLeito, mix(uTerraMolhada * (0.5 + 0.3 * seixo), uLeitoLimo * 0.7, limo * 0.6) * luzBioma, varzea * 0.75);
        // R5: leito de laje — rocha escura lavada, fendas e limo nas placas.
        vec3 corLajeLeito = mix(uLajeEscura, uLaje, 0.25 + 0.4 * lajeT2) * (1.0 - 0.35 * fenda) * luzBioma;
        corLajeLeito = mix(corLajeLeito, uLeitoLimo * 0.8 * luzBioma, limo * 0.3);
        corLeito = mix(corLeito, corLajeLeito, laje * 0.85);
        corBioma = mix(corBioma, corLeito, noFundo);
        }
        pisoVerde *= 1.0 - dentroAgua;
        leitoMarca = mix(${ALFA_CHAO}, ${ALFA_LEITO.toFixed(2)}, step(0.5, dentroAgua));
        diffuseColor.rgb = corBioma;
      }`;

/** Menos montanha que isto num pixel é sobra da interpolação dos pesos: não chega a meio nível de cor. */
const MONTE_MINIMO = '0.001';

/**
 * Rocha da montanha: na parede, a de
 * `rocha_montanha_view`. O patamar tem terra pedregosa, e no alto é quase só
 * pedra. Some perto da água, onde manda a beira.
 */
const ROCHA_MONTANHA = `corBioma *= luzBioma;
        {
          vec3 mtN = normalize(vChaoNormal);

          float mtSeco = 1.0 - smoothstep(0.0, 0.4, vBeiraAgua);
          float mtRocha = (1.0 - smoothstep(${cosGraus(41)}, ${cosGraus(29)}, mtN.y + (rb2 - 0.5) * 0.1)) * mix(1.0, pesoFino.y, noMonte) * mtSeco;
          // DO1: fora da montanha e da encosta íngreme, nada deste bloco aparece.
          if (NO_QUADRADO(max(noMonte, mtRocha)) > ${MONTE_MINIMO}) {
          float mtParede = 1.0 - smoothstep(${cosGraus(62)}, ${cosGraus(44)}, mtN.y);
          // MA4b: quanto o ponto é rocha à vista em volta da cachoeira.
          mtQueda = smoothstep(0.28, 0.62, clamp(((1.0 - dot(vPesosBioma, vec4(1.0))) * ${(255 / (255 - SOMA_NA_MONTANHA)).toFixed(4)} - 1.0) * ${(1 / ((SOMA_NA_MONTANHA * TIRA_DA_QUEDA) / (255 - SOMA_NA_MONTANHA))).toFixed(4)}, 0.0, 1.0) + (rb2 - 0.5) * 0.35);
          // DO1: o paredão só é lido onde há parede ou queda; no patamar basta saber de que rocha ele é.
          float mtGranito;
          vec3 mtCor = vec3(0.0);
          if (NO_QUADRADO(max(mtRocha, mtQueda)) > 0.0) mtCor = rochaDaMontanha(tDetalhe, vec3(vChaoXZ.x, vChaoY, vChaoXZ.y), mtN, 0.0, rb1, uLajeEscura, uLaje, mtGranito) * luzBioma;
          else mtGranito = granitoEm(vChaoXZ + (rb1 - 0.5) * 12.0, uDivisa, uDivisaFase);
          // MA4b: a rocha à vista em volta da cachoeira. No chão manso ela é lida de cima: placas de granito rachadas ou
          // ressaltos que seguem a curva de nível, com fendas; na parede, o desenho de sempre.
          vec2 mqG = vec2(0.8 * vChaoXZ.x - 0.6 * vChaoXZ.y, 0.6 * vChaoXZ.x + 0.8 * vChaoXZ.y);
          if (NO_QUADRADO(mtQueda) > 0.0) {
            float mqA = texture2D(tDetalhe, mqG * 0.37 + vec2(0.41, 0.07)).r - 0.5, mqB = texture2D(tDetalhe, mqG * 0.9).r - 0.5;
            // Placas: as células de pontos sorteados, tortas pelo ruído; a rocha em camadas as tem compridas e com degraus pela altura.
            vec2 mqP = mqG * mix(vec2(0.42, 0.95), vec2(0.72), mtGranito) + vec2(mqA, mqB) * vec2(0.5, 0.12), mqI = floor(mqP), mqF = mqP - mqI;
            float mqD1 = 9.0, mqD2 = 9.0, mqTom = 0.0;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 mqV = vec2(float(i), float(j)), mqC = mod(mqI + mqV, 289.0);
              vec2 mqS = fract(sin(vec2(dot(mqC, vec2(12.71, 31.17)), dot(mqC, vec2(26.95, 18.33)))) * 437.585);
              float mqD = length(mqV + 0.12 + 0.76 * mqS - mqF);
              if (mqD < mqD1) { mqD2 = mqD1; mqD1 = mqD; mqTom = mqS.x; } else if (mqD < mqD2) mqD2 = mqD;
            }
            float mqRacha = 1.0 - smoothstep(0.03, 0.1, mqD2 - mqD1);
            float mqDegrau = fract((vChaoY + mqA * 0.5) / 0.55);
            mqRacha = max(mqRacha, (1.0 - mtGranito) * (1.0 - smoothstep(0.0, 0.16, mqDegrau)) * 0.8);
            vec3 mqCor = mix(mix(uLajeEscura, uLaje, 0.8), uGranito, mtGranito) * (0.86 + 0.5 * mqTom + 0.35 * mqB) * (1.0 - 0.7 * mqRacha) * luzBioma;
            mtQuedaCor = mix(mqCor, mtCor, mtParede);
          }

          // A tinta quente e fria do gramado (chao_view, mais adiante) não vale na pedra: sai aqui.
          vec3 mtTinta = max(estiloTinta(quenteChao), vec3(0.3));
          mtCor /= mtTinta;
          mtQuedaCor /= mtTinta;
          // O chão manso sem grama: terra parda, que clareia e seca com a altura, e pedra miúda.
          // Duas leituras giradas uma da outra: a repetição da textura não se vê.
          vec2 mtGira = vec2(0.8 * vChaoXZ.x - 0.6 * vChaoXZ.y, 0.6 * vChaoXZ.x + 0.8 * vChaoXZ.y);
          float mtP1 = 0.5 * (texture2D(tDetalhe, vChaoXZ * 0.31 + vec2(0.17, 0.83)).r + texture2D(tDetalhe, mtGira * 0.83).r);
          float mtP2 = 0.5 * (texture2D(tDetalhe, vChaoXZ * 1.37 + vec2(0.61, 0.29)).r + texture2D(tDetalhe, mtGira * 2.3 + vec2(0.23, 0.47)).r);
          mtP1 = clamp((mtP1 - 0.5) * 1.7 + 0.5, 0.0, 1.0);
          mtP2 = clamp((mtP2 - 0.5) * 1.7 + 0.5, 0.0, 1.0);
          float mtNoAlto = smoothstep(30.0, 90.0, vChaoY + (rb1 - 0.5) * 30.0);
          vec3 mtTerra = mix(uTerraMolhada, uCamada, 0.35 + 0.7 * mtP1) * mix(1.1, 1.3, mtNoAlto);
          mtTerra = mix(vec3(dot(mtTerra, vec3(0.3, 0.59, 0.11))) * vec3(1.06, 1.0, 0.9), mtTerra, mix(0.5, 0.25, mtNoAlto));
          // A pedra é um chão firme de placas rentes (sim/pedra_laje), com terra nas fendas; o cascalho solto vem por cima.
          vec4 mtPlaca = texture2D(tLaje, vChaoXZ / ${COBRE_LAJE.toFixed(1)});
          vec3 mtPedra = mix(uLajeEscura, uLaje, 0.1 + 0.55 * mtPlaca.b + 0.35 * mtP2);
          mtPedra = mix(mtPedra, mtPedra * vec3(1.08, 0.98, 0.86), mtP1) * mix(vec3(1.04, 0.98, 0.88), vec3(1.07, 1.05, 1.04), mtGranito);
          mtPedra = mix(mix(mtPedra, mtTerra, 0.5) * 0.62, mtPedra, mtPlaca.a);
          mtRelevo = (mtPlaca.rg * 2.0 - 1.0) * pesoFino.y * noMonte * mtSeco * (1.0 - mtRocha) * (1.0 - mtQueda);
          mtTerra = mix(mtTerra, mtPedra, smoothstep(0.54 - 0.14 * mtNoAlto, 0.66 - 0.1 * mtNoAlto, mtP2 * 0.65 + mtP1 * 0.35) * 0.7);
          mtPedra = mix(mtTerra, mtPedra, smoothstep(0.1, 0.42, mtP2 * 0.65 + mtP1 * 0.35));
          vec3 mtChao = (mtTerra * pesoFino.x + mtPedra * pesoFino.y) / max(pesoFino.x + pesoFino.y, 1e-3) * luzBioma / mtTinta;
          mtVerde = pesoFino.z + pesoFino.w;
          // Entre os fios curtos o chão aparece: o verde dele fica no tom da base do capim.
          corBioma *= 1.0 - 0.38 * mtVerde * noMonte;
          corBioma = mix(corBioma, mtTerra * 0.75 * luzBioma, (0.3 + 0.3 * mtNoAlto) * mtVerde * noMonte);
          // O fio curto e ralo do alto deixa ver a terra; na parede não há gramado.
          pisoVerde *= 1.0 - noMonte * max(max(mtRocha, mtQueda), 0.3 + 0.3 * mtNoAlto);
          mtClareira = mtTerra * luzBioma;
          mtCascalho = mtChao;
          mtLimpa = mtTinta;
          corBioma = mix(mix(corBioma, mtChao, (pesoFino.x + pesoFino.y) * noMonte * mtSeco), mtCor, mtRocha);
          corBioma = mix(corBioma, mtQuedaCor, mtQueda);
          // O pé da parede, entre o gramado e o primeiro bloco, é terra, e não rocha esticada.
          corBioma = mix(corBioma, mtTerra * 0.8 * luzBioma, 0.85 * noMonte * mtRocha * (1.0 - mtQueda) * smoothstep(${cosGraus(56)}, ${cosGraus(47)}, normalize(vChaoNormal).y));
          // O que se vê da parede é o fundo das fendas entre os blocos: escuro.
          corBioma *= 1.0 - 0.55 * noMonte * (1.0 - mtQueda) * (1.0 - smoothstep(${cosGraus(64)}, ${cosGraus(50)}, normalize(vChaoNormal).y));
          // O tom da altitude: só na montanha.
          corBioma = tomDoAltoDaMontanha(corBioma, noMonte * ${ALTO_DA_MONTANHA}vChaoY));
          }
        }`;

/** LC5b: a terra nua tem a cor do lugar. */
const TERRA_DO_LUGAR = ['vec4 terraLugar = vec4(uChaoTerra, 0.5);', 'vec4 terraLugar = terraDoLugar(vPesosBioma, vTomChao);'] as const;
/** LC5: a trilha de bicho da mata é a terra da clareira (`chao_view`), mais batida, com a beira roída pelo grão. */
const TERRA_NA_TRILHA = [
  ['float terraCor = terraFaixas.y;', `float terraCor = max(terraFaixas.y, ${COR_DA_TRILHA('vTrilhaChao')} * faceUp);`],
  [
    'float terraChao = terraFaixas.x;',
    `float terraTrilha = vTrilhaChao > 0.0 ? smoothstep(0.16, 0.42, vTrilhaChao + (grao - 0.5) * 0.3 * smoothstep(0.0, 0.1, vTrilhaChao)) * faceUp : 0.0;
      float terraChao = max(terraTrilha, terraFaixas.x);`,
  ],
  ['float batida = smoothstep(0.10, 0.55, sp.a) * uPegadaForca;', 'float batida = max(0.4 * terraTrilha, smoothstep(0.10, 0.55, sp.a) * uPegadaForca);'],
] as const;
/** O que o código da cor (que vem antes) já calculou: o splat, a máscara de grama, a mancha quente e fria e o ruído largo do detalhe, a leitura de `BORDA_PADRAO.escala[0]`. */
const JA_LIDOS = [
  ['vec2 chaoUv = (vChaoXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));\n      vec4 sp = texture2D(tSplat, chaoUv);\n      float grao', 'float grao'],
  ['float gramaBruta = texture2D(tMascaraGrama, chaoUv).r;\n      float gramaNaBorda', 'float gramaNaBorda'],
  ['float quenteChao = estiloQuente(vChaoXZ);\n      // O ruído da clareira', '// O ruído da clareira'],
  ['float pisoVerde = 1.0;\n      float quenteGrama = quenteChao;', `float quenteGrama = quenteChao * (1.0 + vTomChao.x) + vTomChao.y * ${TOM_MAXIMO.toFixed(1)};`],
  [`texture2D(tDetalhe, vChaoXZ * ${BORDA_PADRAO.escala[0]}).r`, 'rb1'],
] as const;
/** Na serra não há clareira de terra: a marca de rocha do vértice (`relevo_chunk.MARCA_DA_SERRA`) a apaga. */
const CLAREIRA_NA_SERRA = [
  'float pesoTerra = grama * faceUp * uChaoTerraForca;',
  'float pesoTerra = grama * faceUp * uChaoTerraForca * (1.0 - serraMarca);',
] as const;
const MARCA_NO_CHAO = [MARCA, `${MARCA}\n      float serraMarca = ${NA_SERRA('vPesosBioma')};`] as const;
/** A clareira de terra do estilo (`chao_view`) só pinta o gramado da montanha, e com a terra dela; na pedra e na terra ralas ela seria uma nódoa lisa. */
const CLAREIRA_NA_MONTANHA = [
  'cor = mix(cor, terraMiolo, terraPeso);',
  'cor = mix(cor, mix(terraMiolo, mtClareira, noMonte), mix(terraPeso, terraChao * mtVerde, noMonte));\n      terraRota *= 1.0 - noMonte;',
] as const;

/** A pisada na pedra é cascalho revirado, mais escuro; a terra batida é do chão de terra. */
const PISADA_NA_MONTANHA = [
  'cor = mix(cor, corTerra, pisadoChao * (1.0 - grama) * (1.0 - trilhaNeve));',
  'cor = mix(cor, mix(corTerra, mtCascalho * mtLimpa * 0.74, noMonte), pisadoChao * (1.0 - grama) * (1.0 - trilhaNeve));',
] as const;
/** DS25: na montanha a pisada, a clareira e a trilha levam a cor do chão de lá (`mtCascalho`, `mtClareira`), também dentro da água: onde há uma delas, a terra se calcula. */
const PISADA_NO_LEITO = [
  'float terraAqui = 1.0 - noFundo;',
  'float terraAqui = 1.0 - noFundo + noMonte * (step(0.1, sp.a) + gramaBruta + vTrilhaChao);',
] as const;
/** O relevo das placas na luz: a normal inclina, o chão continua plano, e a neve o cobre. */
const NORMAL_DA_LAJE = `#include <normal_fragment_begin>
      normal = normalize(normal + (viewMatrix * vec4(mtRelevo.x, 0.0, mtRelevo.y, 0.0)).xyz * 0.75 * (1.0 - neveChao));`;

/** A margem de pedra: o cascalho da montanha desce até a água, escuro onde ela molha, e a laje e a terra dali perdem a tinta de gramado. */
const MARGEM_NA_MONTANHA = [
  'corBioma *= 1.0 - 0.32 * bvRecem;',
  `corBioma /= mix(vec3(1.0), mtLimpa, noMonte * (1.0 - mtVerde) * smoothstep(0.0, 0.4, vBeiraAgua));
        corBioma = mix(corBioma, mtCascalho * mix(0.62, 1.0, smoothstep(0.05, 0.7, distTerra + (rb2 - 0.5) * 0.4)), pesoFino.y * noMonte * praiaNaBeira * (1.0 - ingreme));
        corBioma = mix(corBioma, mtQuedaCor * mix(0.52, 1.0, smoothstep(0.1, 1.3, distTerra + (rb2 - 0.5) * 0.7)), mtQueda * naBeira);
        corBioma *= 1.0 - 0.32 * bvRecem;`,
] as const;

/** RT8: com o relevo novo, fora da montanha a encosta não vira rocha pela inclinação: a mansa fica com o chão do bioma e a parede é de terra. */
const ROCHA_DA_ENCOSTA = 'pesoBase.y = max(pesoBase.y, rochaEncosta * (1.0 - beiraTerra) FORA_DA_MONTANHA);';
const ANTES_DA_AGUA = '// Terra molhada (água A1): pela distância real à linha';
/**
 * A terra à mostra na parede do barranco e da ravina: as cores do barranco da
 * beira em faixas onduladas pela altura, com torrões. Na serra a parede é de
 * rocha em estratos, e rente à água manda a beira.
 */
const TERRA_NO_BARRANCO = `float btFace = 1.0 - smoothstep(${cosGraus(46)}, ${cosGraus(35)}, normalize(vChaoNormal).y + (rb2 - 0.5) * 0.12);
        float btOnde = btFace FORA_DA_MONTANHA;
        if (NO_QUADRADO(btOnde) > 0.0) {
          float btTorrao = texture2D(tDetalhe, vChaoXZ * 1.3 + vec2(0.23, vChaoY * 0.4)).r;
          float btFaixa = 0.5 + 0.5 * cos((vChaoY + (rb1 - 0.5) * 0.9 + (btTorrao - 0.5) * 0.2) * 3.14159 / 0.55);
          vec3 btTerra = mix(uBarranco * 1.12, uCamada, 0.2 + 0.5 * smoothstep(0.25, 0.75, btFaixa)) * (0.74 + 0.5 * btTorrao) * luzBioma;
          vec3 btRocha = mix(uLajeEscura, uLaje, 0.15 + 0.5 * smoothstep(0.2, 0.8, btFaixa) + 0.5 * (btTorrao - 0.3)) * luzBioma;
          corBioma = mix(corBioma, mix(btTerra, btRocha, pesoFino.y), btOnde);
          pisoVerde *= 1.0 - btOnde;
        }
        `;

/** A tinta quente e fria do gramado quase não pega na pedra da serra. Antes da luz: a parede da montanha, que vem depois, já desconta a tinta dela. */
const SEM_TINTA_NA_SERRA = `corBioma /= mix(vec3(1.0), max(estiloTinta(quenteChao), vec3(0.3)), 0.8 * pesoFino.y FORA_DA_MONTANHA);
        corBioma *= luzBioma;`;

/** O código da cor do chão; na MONTANHA, com a rocha dela e com a encosta decidida pela cobertura (a soma dos pesos diz quanto o ponto é de montanha: `SOMA_NA_MONTANHA`). */
function fragmentoDoChao(): string {
  const base = FRAGMENTO_CODIGO.replace(...MARCA_NO_CHAO).replace('corBioma *= luzBioma;', SEM_TINTA_NA_SERRA);
  const codigo = RELEVO_NOVO.ligada
    ? base.replace(ROCHA_DA_ENCOSTA, '').replace(ANTES_DA_AGUA, TERRA_NO_BARRANCO + ANTES_DA_AGUA) : base;
  if (!MONTANHA.ligada) return codigo.replaceAll(' FORA_DA_MONTANHA', '');
  return codigo.replaceAll('FORA_DA_MONTANHA', '* (1.0 - noMonte)')
    .replace(MARCA, `${MARCA}\n      float noMonte = ${NO_MONTE('vPesosBioma')};
      float mtVerde = 1.0, mtQueda = 0.0;
      vec3 mtQuedaCor = vec3(0.0);
      vec2 mtRelevo = vec2(0.0);
      vec3 mtClareira = vec3(0.0), mtCascalho = vec3(0.0), mtLimpa = vec3(1.0);`)
    .replace(...PISADA_NO_LEITO)
    .replace(MARGEM_NA_MONTANHA[0], MARGEM_NA_MONTANHA[1])
    .replace('corBioma *= luzBioma;', ROCHA_MONTANHA);
}

function texturaDaLaje(): THREE.DataTexture {
  const tex = new THREE.DataTexture(lajeDoChao(), LADO_LAJE, LADO_LAJE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** O chão de pedra da serra, quente e perto da terra: o cinza azulado de sempre, em mancha entre o capim, parecia água, e a tinta fria do gramado o fazia parecer de novo (`SEM_TINTA_NA_SERRA`). */
const COR_DA_SERRA = ['#857f74', '#968c7c'] as const;

/**
 * Acrescenta ao material do chão (DEPOIS de `criarChao`) a mistura de
 * materiais por peso. Malha sem o atributo `pesosBioma` não deve usar este
 * material (o atributo valeria zero e o chão sairia terra).
 */
export function comBiomasRelevo(mat: THREE.Material, borda = BORDA_PADRAO): Record<string, THREE.IUniform> {
  // Pinta depois dos outros opacos (`ORDEM_CHAO`): no empate de profundidade ganha quem já está lá.
  mat.depthFunc = THREE.LessDepth;
  const cores = (i: 0 | 1): THREE.Color[] =>
    SIMBOLOS_PESO.map((s) => new THREE.Color((s === '^' ? COR_DA_SERRA : coresDe(s))[i]));
  const uniforms: Record<string, THREE.IUniform> = {
    uBiomaA: { value: cores(0) },
    uBiomaB: { value: cores(1) },
    uBordaEscala: { value: new THREE.Vector2(...borda.escala) },
    uBordaRuido: { value: borda.ruido },
    uBordaFaixa: { value: Math.max(0.01, borda.faixa) },
    uTerraMolhada: { value: new THREE.Color(COR_TERRA_MOLHADA) },
    // Leito sob a água (A2): cascalho claro e limo.
    uLeito: { value: new THREE.Color('#9d9c8e') },
    uLeitoLimo: { value: new THREE.Color('#77784f') },
    // Margem viva (A8b): praia de cascalho, barranco de terra exposta, musgo.
    uPraia: { value: new THREE.Color('#b3a07a') },
    uBarranco: { value: new THREE.Color('#5e3f29') },
    uMusgo: { value: new THREE.Color('#41602a') },
    // R2: a faixa alternada da parede do barranco — terra um pouco mais
    // clara e quente que o `uBarranco`, da família da lama (`uTerraMolhada`).
    uCamada: { value: new THREE.Color('#7f5f3f') },
    // R5: laje de pedra — rocha cinza-parda lavada e a da fenda/molhada.
    uLaje: { value: new THREE.Color(COR_LAJE) },
    uLajeEscura: { value: new THREE.Color(COR_LAJE_ESCURA) },
    ...(MONTANHA.ligada ? UNIFORMS_ROCHAS : {}),
    // R7: beira viva (os mesmos objetos da lâmina: um relógio só).
    ...uniformsBeira,
    uRochaNormalY: {
      value: new THREE.Vector2(
        Math.cos((Math.max(...borda.rochaEncosta) * Math.PI) / 180),
        Math.cos((Math.min(...borda.rochaEncosta) * Math.PI) / 180),
      ),
    },
  };
  if (MONTANHA.ligada) uniforms.tLaje = { value: texturaDaLaje() };
  encadearRemendo(mat, 'biomas-relevo', (shader) => remendar(shader, {
    uniforms,
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <begin_vertex>', VERTICE_CODIGO]],
    fragmentoDecl: NO_QUADRADO + (MONTANHA.ligada ? `${FRAGMENTO_DECL}\nuniform sampler2D tLaje;\n${ROCHA_MONTANHA_GLSL}` : FRAGMENTO_DECL),
    fragmento: [
      ['#include <map_fragment>', fragmentoDoChao()],
      TERRA_DO_LUGAR, ...TERRA_NA_TRILHA,
      ...JA_LIDOS,
      CLAREIRA_NA_SERRA,
      ...(MONTANHA.ligada ? [CLAREIRA_NA_MONTANHA, PISADA_NA_MONTANHA, ['#include <normal_fragment_begin>', NORMAL_DA_LAJE] as const] : []),
      // A2: o alfa da cena marca o leito sob a água (a lâmina só desvia o que é leito).
      ['#include <opaque_fragment>', '#include <opaque_fragment>\n      gl_FragColor.a = leitoMarca;'],
    ],
  }));
  return uniforms;
}

/** Extremos históricos do lago: a malha e o remapeamento E6 leem os mesmos. */
export const PALETA_AGUA_INTERIOR = [
  new THREE.Color().setRGB(0.3, 0.58, 0.74, THREE.SRGBColorSpace),
  new THREE.Color().setRGB(0.13, 0.37, 0.55, THREE.SRGBColorSpace),
] as const;

/** Lâmina de lago/afluente no relevo do próprio chunk; seca fora do selo.
 * Todo vértice dos triângulos desenhados fica no NÍVEL da água (o vértice seco
 * da margem leva a média dos vizinhos molhados, lida em coordenada de mundo, então os
 * dois chunks da divisa concordam). Antes o vértice seco descia para baixo do
 * chão e o triângulo virava uma rampa cortada em linha reta; agora a margem é
 * a interseção do plano com o relevo, e a cobertura (alfa = cobertura 0..1,
 * ver `materialAguaRasa`) esmaece com a profundidade até zero na beira.
 * O trecho `solto` (rio interativo) esmaece numa faixa compartilhada com a
 * lâmina da grade (`agua_relevo_view`); ambas mantêm o mesmo nível na divisa.
 */
export function geometriaAguaInterior(
  c: ChunkRelevo,
  /** Peso visual da água editável (0..1). */
  solto?: (x: number, z: number) => number,
): THREE.BufferGeometry | null {
  // A conta é pura (`sim/mapa/margem_chunk.laminaDoCampo`): o Worker da
  // pré-construção faz a mesma e a cena só monta a malha (`geometriaDaLamina`).
  const lamina = laminaDoCampo(c, solto);
  return lamina ? geometriaDaLamina(lamina, margemDoChunk(c), vivaDoChunk(c), tetoDoChunk(c)) : null;
}

/**
 * Malha da lâmina a partir dos buffers puros (feitos no quadro ou no Worker):
 * a cor rasa→funda por vértice, a margem d'água do chunk (sem ela, "longe da
 * margem"), profundidade, fluxo e os triângulos.
 */
export function geometriaDaLamina(
  l: LaminaAgua, margemChunk: Float32Array | null, vivaChunk: Float32Array | null = null,
  /** B6: teto do recuo (`tetoDoChunk`); sem ele, a conta sem halo (testes legados). */
  tetoChunk?: Float32Array | null,
): THREE.BufferGeometry {
  const total = l.comNivel.length, trelica = total - (l.corte?.fracao.length ?? 0);
  // R48: na borda da cachoeira a lâmina tem vértices que a treliça do chunk não tem.
  const inteiro = (de: Float32Array, canais = 1): Float32Array => l.corte ? comOsDoCorte(de, canais, l.corte) : de;
  const cores = new Float32Array(total * 4);
  const cor = new THREE.Color();
  const [rasa, funda] = PALETA_AGUA_INTERIOR;
  for (let i = 0; i < total; i++) {
    if (!l.comNivel[i]) continue;
    cor.copy(rasa).lerp(funda, l.mistura[i]);
    cores[i * 4] = cor.r;
    cores[i * 4 + 1] = cor.g;
    cores[i * 4 + 2] = cor.b;
    cores[i * 4 + 3] = l.alfa[i];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(l.pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 4));
  const margem = margemChunk ? inteiro(margemChunk) : new Float32Array(total).fill(MARGEM_MAX);
  // Na borda da cachoeira ela acaba na largura da soleira, sem aba reta no ar.
  const daBorda = l.tetoNaBorda ? margem.map((m, i) => Math.min(m, l.tetoNaBorda![i])) : margem;
  geo.setAttribute('margemAgua', new THREE.BufferAttribute(daBorda, 1));
  geo.setAttribute('profAgua', new THREE.BufferAttribute(l.prof, 1));
  geo.setAttribute('fluxoAgua', new THREE.BufferAttribute(l.fluxo, 4));
  geo.setAttribute('turvoAgua', new THREE.BufferAttribute(l.turvo, 1));
  // R48: sem corredeira no chunk o atributo falta, e o shader lê força 0.
  if (l.corredeira) geo.setAttribute('corredeiraAgua', new THREE.BufferAttribute(l.corredeira, 3));
  // R7: a receita da beira viva (a mesma do chão, sem cópia) e o anel seco.
  const viva = new THREE.InterleavedBuffer(vivaChunk ? inteiro(vivaChunk, CANAIS_VIVA) : new Float32Array(total * CANAIS_VIVA), CANAIS_VIVA);
  geo.setAttribute('beiraViva', new THREE.InterleavedBufferAttribute(viva, 4, 9));
  geo.setAttribute('beiraOnda', new THREE.InterleavedBufferAttribute(viva, 3, 13));
  geo.setAttribute('tintaAgua', new THREE.InterleavedBufferAttribute(viva, 2, CANAL_DO_FUNDO));
  geo.setAttribute('beiraAnel', new THREE.BufferAttribute(l.anel, 1));
  // R7: teto do recuo pela meia largura do fio (o gargalo não se parte).
  const teto = tetoChunk === null ? new Float32Array(total).fill(RECUO_MAX) : inteiro(tetoChunk ?? tetoDoRecuo(margemChunk, l.lado, trelica));
  geo.setAttribute('beiraRecuo', new THREE.BufferAttribute(teto, 1));
  geo.setIndex(new THREE.BufferAttribute(l.indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
