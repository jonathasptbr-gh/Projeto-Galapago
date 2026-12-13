/**
 * TERRENO CONTÍNUO DO JOGO (T2 do relevo orgânico) — malha, material e mar.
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
 * - **Mar:** por chunk, só onde há chão abaixo do nível do mar. A cor e a
 *   opacidade vêm da PROFUNDIDADE (nível do mar − chão) nos vértices do chunk;
 *   a linha d'água é a interseção do terreno com o plano, orgânica por
 *   construção. Some a distância de costa por BFS de 1 texel por célula.
 *
 * Só desenho: nenhuma regra mora aqui.
 */

import * as THREE from 'three';
import { indiceNivel } from './sim/niveis';
import type { ChunkRelevo } from './sim/mapa/relevo_chunk';
import { MARGEM_MAX } from './sim/agua_margem';
import { CANAIS_VIVA, laminaDoCampo, margemDoCampo, vivaDoCampo, type LaminaAgua } from './sim/mapa/margem_chunk';
import { LARGURA_BANCO } from './sim/mapa/hidrografia';
import { corDoTopo, coresDe } from './world_gen';

/**
 * Distância com sinal à margem da água fixa (`sim/agua_margem`) nos vértices
 * do chunk (`(nx+1) × (nz+1)`), ou `null` sem água por perto. Calculada com
 * halo, então os dois lados da divisa concordam; memorizada por chunk (a
 * lâmina e o chão leem a mesma).
 */
const MARGENS = new WeakMap<ChunkRelevo, Float32Array | null>();
export function margemDoChunk(c: ChunkRelevo): Float32Array | null {
  if (MARGENS.has(c)) return MARGENS.get(c) ?? null;
  // A conta é pura (`sim/mapa/margem_chunk`): o Worker da pré-construção faz a
  // mesma e a cena só a entrega aqui (`semearMargemDoChunk`).
  const res = margemDoCampo(c);
  MARGENS.set(c, res);
  return res;
}

/**
 * Entrega a margem já calculada FORA do quadro (Worker) para o chunk `c`. Só
 * vale se ela veio do mesmo relevo (mesma janela e mesmos selos): quem chama
 * confere isso.
 */
export function semearMargemDoChunk(c: ChunkRelevo, margem: Float32Array | null, viva?: Float32Array | null): void {
  MARGENS.set(c, margem);
  if (viva !== undefined) VIVAS.set(c, viva);
}

/**
 * Margem viva (A8b) nos vértices do chunk: trios (curva, nascente, gramado) de
 * `sim/mapa/margem_chunk.vivaDoCampo`, memorizados como a margem.
 */
const VIVAS = new WeakMap<ChunkRelevo, Float32Array | null>();
export function vivaDoChunk(c: ChunkRelevo): Float32Array | null {
  if (VIVAS.has(c)) return VIVAS.get(c) ?? null;
  const res = vivaDoCampo(c, margemDoChunk(c));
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
 * Alfa que o chão grava na cena onde há LEITO sob a água (todo o resto grava 1).
 * A refração da lâmina (`agua_relevo_view`) lê esse alfa da cópia da cena: só
 * desvia o leito; o lobo, troncos e margem, que estão acima da água, ficam onde
 * estão — sem isso a onda puxava pixels deles para a água ao lado (um vulto
 * ondulando no contorno). A lâmina aceita alfa abaixo de 0,5.
 */
export const ALFA_LEITO = 0.25;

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

// Temporárias dos laços (sem lixo por vértice).
const COR = new THREE.Color();
const SOMA = new THREE.Color();

/**
 * Geometria do chunk em coordenadas de MUNDO: posição, normal, cor (a mistura
 * por vértice, reserva do patch), pesos (`pesosBioma`, RGBA8 normalizado) e
 * índices dos triângulos NW–SE.
 */
export function geometriaTerrenoRelevo(c: ChunkRelevo): THREE.BufferGeometry {
  const campo = c.campo;
  const r = campo.resolucao;
  const nx = campo.largura * r;
  const nz = campo.altura * r;
  const lado = nx + 1;
  const total = lado * (nz + 1);
  const pos = new Float32Array(total * 3);
  const cores = new Float32Array(total * 3);
  const indices = new Uint16Array(nx * nz * 6);
  for (let z = 0; z <= nz; z++) {
    for (let x = 0; x <= nx; x++) {
      const i = z * lado + x;
      const wx = campo.origem[0] + x / r;
      const wz = campo.origem[1] + z / r;
      pos[i * 3] = wx;
      pos[i * 3 + 1] = campo.base[indiceNivel(campo, x, z)];
      pos[i * 3 + 2] = wz;
      SOMA.setRGB(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = c.pesos[i * 4 + k] / 255;
        if (w <= 0) continue;
        corDoTopo(SIMBOLOS_PESO[k], wx, wz, COR);
        SOMA.r += COR.r * w;
        SOMA.g += COR.g * w;
        SOMA.b += COR.b * w;
      }
      cores[i * 3] = SOMA.r;
      cores[i * 3 + 1] = SOMA.g;
      cores[i * 3 + 2] = SOMA.b;
      if (x < nx && z < nz) {
        const a = i, b = i + 1, s = i + lado, d = s + 1;
        // a→d→b e a→s→d: viradas para cima (+y) e cortadas na diagonal NW–SE,
        // a mesma de `niveis.alturaEm`.
        indices.set([a, d, b, a, s, d], (z * nx + x) * 6);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(c.normais, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  geo.setAttribute('pesosBioma', new THREE.BufferAttribute(c.pesos, 4, true));
  // Faixa de terra molhada (água A1): 0 a `MARGEM_MAX` unidades em terra, 1 na
  // linha d'água; acima de 1 é o leito (A2), até 2 a `MARGEM_MAX` dentro da
  // água. Zero (o padrão sem atributo) = seco.
  const margem = margemDoChunk(c);
  const beira = new Float32Array(total);
  if (margem) for (let i = 0; i < total; i++) beira[i] = Math.min(2, Math.max(0, 1 + margem[i] / MARGEM_MAX));
  geo.setAttribute('beiraAgua', new THREE.BufferAttribute(beira, 1));
  // Margem viva (A8b): lado da curva (praia/barranco), nascente, gramado (R1)
  // e cascalho (R2) num vec4; a parede do barranco (R2: profundidade abaixo
  // do topo e distância ao longo do rio) e a várzea (R3) num vec3 — o mesmo
  // buffer intercalado, sem cópia.
  const viva = margem ? vivaDoChunk(c) : null;
  const intercalado = new THREE.InterleavedBuffer(viva ?? new Float32Array(total * CANAIS_VIVA), CANAIS_VIVA);
  geo.setAttribute('margemViva', new THREE.InterleavedBufferAttribute(intercalado, 4, 0));
  geo.setAttribute('margemParede', new THREE.InterleavedBufferAttribute(intercalado, 3, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** A malha do terreno de um chunk (o material é o do chão, compartilhado). */
export function malhaTerrenoRelevo(c: ChunkRelevo, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometriaTerrenoRelevo(c), material);
  mesh.name = 'terreno_gerado';
  mesh.receiveShadow = true;
  // D5 (operador, 2026-12-03): o relevo projeta sombra — o morro ganha volume
  // e a encosta do lado oposto ao sol escurece. Custo: o chão entra no passe
  // de sombra (~51 mil triângulos por janela); medir com `?debug=1`.
  mesh.castShadow = true;
  return mesh;
}

// --- material: mistura dos pesos no fragmento --------------------------------

const VERTICE_DECL = `attribute vec4 pesosBioma;
attribute float beiraAgua;
attribute vec4 margemViva;
attribute vec3 margemParede;
varying vec4 vPesosBioma;
varying float vBeiraAgua;
varying vec4 vMargemViva;
varying float vMargemCorte;
varying float vMargemLongo;
varying float vMargemVarzea;
varying float vChaoY;
`;

const VERTICE_CODIGO = `#include <begin_vertex>
      vPesosBioma = pesosBioma;
      vBeiraAgua = beiraAgua;
      vMargemViva = margemViva;
      vMargemCorte = margemParede.x;
      vMargemLongo = margemParede.y;
      vMargemVarzea = margemParede.z;
      vChaoY = (modelMatrix * vec4(transformed, 1.0)).y;
`;

const FRAGMENTO_DECL = `uniform vec3 uBiomaA[4];
uniform vec3 uBiomaB[4];
uniform vec2 uBordaEscala;
uniform float uBordaRuido;
uniform float uBordaFaixa;
uniform vec2 uRochaNormalY;
uniform vec3 uTerraMolhada;
uniform float uTerraMolhadaLargura;
uniform vec3 uLeito;
uniform vec3 uLeitoLimo;
uniform vec3 uPraia;
uniform vec3 uBarranco;
uniform vec3 uMusgo;
uniform vec3 uHumus;
uniform vec3 uCamadas[3];
uniform vec3 uRaiz;
varying vec4 vPesosBioma;
varying float vBeiraAgua;
varying vec4 vMargemViva;
varying float vMargemCorte;
varying float vMargemLongo;
varying float vMargemVarzea;
varying float vChaoY;
`;

/**
 * Entra logo depois do \`map_fragment\`, ANTES do código do \`chao_view\` (que
 * começa por \`cor = diffuseColor.rgb * vCorVertice\`): escreve a cor de base já
 * dividida pela do vértice, então o \`chao_view\` parte exatamente desta cor e
 * o resto do pipeline (detalhe, umidade, neve, pegada, tinta, nuvem) segue igual.
 */
const FRAGMENTO_CODIGO = `#include <map_fragment>
      float leitoMarca = 1.0;
      #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
      {
        vec4 pesoBase = vPesosBioma / max(dot(vPesosBioma, vec4(1.0)), 1e-4);
        // Rocha pela encosta: a normal suave do chão (a do vértice) decide;
        // uRochaNormalY = (cos do ângulo cheio, cos do ângulo de início).
        float rochaEncosta = 1.0 - smoothstep(uRochaNormalY.x, uRochaNormalY.y, normalize(vChaoNormal).y);
        // A8b: o flanco do leito, rente à água, é barranco de terra, não
        // rocha cinza (a grama que some na beira deixava ver a rocha pálida).
        float beiraTerra = step(0.001, vBeiraAgua) *
          (1.0 - smoothstep(1.3, 1.95, (1.0 - min(vBeiraAgua, 1.0)) * ${MARGEM_MAX.toFixed(1)}));
        float encostaBeira = rochaEncosta * beiraTerra;
        pesoBase.y = max(pesoBase.y, rochaEncosta * (1.0 - beiraTerra));
        pesoBase /= max(dot(pesoBase, vec4(1.0)), 1e-4);
        float rb1 = texture2D(tDetalhe, vChaoXZ * uBordaEscala.x).r;
        float rb2 = texture2D(tDetalhe, vChaoXZ * uBordaEscala.y + vec2(0.37, 0.71)).r;
        vec4 relevoPeso = pesoBase + uBordaRuido * (vec4(rb1, rb2, 1.0 - rb1, 1.0 - rb2) - 0.5);
        float topoPeso = max(max(relevoPeso.x, relevoPeso.y), max(relevoPeso.z, relevoPeso.w));
        vec4 pesoFino = clamp((relevoPeso - (topoPeso - uBordaFaixa)) / uBordaFaixa, 0.0, 1.0);
        pesoFino /= max(dot(pesoFino, vec4(1.0)), 1e-4);
        float tomBioma = 0.12 + 0.76 * texture2D(tDetalhe, vChaoXZ * 0.021 + vec2(0.53, 0.19)).r;
        float luzBioma = 0.9 + 0.18 * texture2D(tDetalhe, vChaoXZ * 0.013 + vec2(0.11, 0.83)).r;
        vec3 corBioma = pesoFino.x * mix(uBiomaA[0], uBiomaB[0], tomBioma)
                      + pesoFino.y * mix(uBiomaA[1], uBiomaB[1], tomBioma)
                      + pesoFino.z * mix(uBiomaA[2], uBiomaB[2], tomBioma)
                      + pesoFino.w * mix(uBiomaA[3], uBiomaB[3], tomBioma);
        corBioma *= luzBioma;
        // Terra molhada (água A1): pela distância real à linha d'água, não pela
        // célula — some a franja de chão nu em degraus. Sob a água, leito escuro.
        float distTerra = (1.0 - min(vBeiraAgua, 1.0)) * ${MARGEM_MAX.toFixed(1)};
        float naBeira = step(0.001, vBeiraAgua);
        float seixo = texture2D(tDetalhe, vChaoXZ * 0.37 + vec2(0.29, 0.61)).r;
        // Margem viva (A8b): praia na curva de dentro, barranco na de fora,
        // musgo em volta da nascente (\`sim/mapa/hidrografia.MargemViva\`).
        float praia = smoothstep(0.1, 0.7, vMargemViva.x);
        float barranco = smoothstep(0.1, 0.7, -vMargemViva.x);
        float nascente = smoothstep(0.02, 0.6, vMargemViva.y);
        // Lama em manchas: a largura da terra molhada varia com um ruído largo
        // (0,3 a 1,55 vez a largura de base), estreita no barranco.
        float mancha = texture2D(tDetalhe, vChaoXZ * 0.033 + vec2(0.71, 0.13)).r;
        float largLama = uTerraMolhadaLargura * mix(0.3, 1.55, smoothstep(0.3, 0.7, mancha));
        largLama = max(0.3, largLama * mix(1.0, 0.5, barranco));
        // R1: gramado até a água — sem a faixa de lama (só manchas raras) e
        // quase sem a terra úmida: a grama vai até a beira.
        float gramado = vMargemViva.z;
        // R2: banco de cascalho na curva de dentro forte — seixo lavado, sem lama.
        float cascalho = vMargemViva.w;
        float lamaRara = mix(1.0, smoothstep(0.74, 0.82, mancha), gramado);
        lamaRara = mix(lamaRara, smoothstep(0.82, 0.88, mancha), cascalho);
        // Borda da lama nítida e recortada (a grama que some aos poucos deixa
        // ver o chão: um degradê largo aqui lia como borrão).
        float molhadoBeira = 1.0 - smoothstep(largLama - 0.2, largLama + 0.04,
          distTerra + (rb1 - 0.5) * 0.7 + (seixo - 0.5) * 0.25);
        vec3 corMolhada = uTerraMolhada * (0.82 + 0.36 * tomBioma) * luzBioma;
        corMolhada *= mix(1.0, 0.78, 1.0 - smoothstep(0.0, 0.35, distTerra));
        // Além da terra molhada, o chão nu sob a grama que some vira verde
        // úmido escuro em vez do verde saturado de base.
        float umidoVerde = (1.0 - smoothstep(largLama, ${MARGEM_MAX.toFixed(1)} - 0.05,
          distTerra + (rb2 - 0.5) * 0.4)) * naBeira;
        // A8b (operador): chão verde não é gramado — o gramado são os fios.
        // Onde a grama rareia o chão é terra úmida, e o verde só aparece
        // como limo/musgo em manchas recortadas, mais escuro que a grama.
        vec3 corUmida = uTerraMolhada * 1.18 * (0.82 + 0.36 * tomBioma) * luzBioma;
        float limoChao = smoothstep(0.58, 0.7,
          texture2D(tDetalhe, vChaoXZ * 0.12 + vec2(0.17, 0.43)).r * 0.7 + seixo * 0.3);
        corUmida = mix(corUmida, uMusgo * (0.7 + 0.35 * seixo) * luzBioma, limoChao * 0.75);
        corBioma = mix(corBioma, corUmida, umidoVerde * (1.0 - 0.75 * max(gramado, cascalho)));
        // R3: várzea / brejo — a faixa inteira, entre os dedos e as poças, é
        // terra encharcada e escura com musgo em manchas recortadas, até o fim
        // dela (o desenho lê até 2 u da água mais perto: as poças levam a
        // faixa adiante). A lama da beira continua em volta de cada poça.
        float varzea = vMargemVarzea;
        float brejo = varzea * naBeira * (1.0 - smoothstep(1.2, 1.9, distTerra + (rb1 - 0.5) * 0.6));
        float musgoBrejo = smoothstep(0.5, 0.64, rb2 * 0.55 + seixo * 0.25 + limoChao * 0.3);
        vec3 corBrejo = mix(corUmida * 0.8, uMusgo * (0.62 + 0.4 * seixo) * luzBioma, musgoBrejo * 0.85);
        corBioma = mix(corBioma, corBrejo, brejo);
        corBioma = mix(corBioma, corMolhada, molhadoBeira * lamaRara * naBeira);
        // Praia: cascalho e areia claros, mais escuros (molhados) rente à água.
        // R2: o banco de cascalho alarga a faixa até o fim dele e ganha calhaus
        // (manchas grossas claras com vãos escuros entre elas).
        float largPraia = max(0.4 + 1.5 * praia, 0.55 + ${LARGURA_BANCO.toFixed(2)} * cascalho);
        float praiaPeso = max(praia, cascalho);
        float naPraia = (1.0 - smoothstep(largPraia * mix(0.6, 0.85, cascalho), largPraia, distTerra + (rb2 - 0.5) * 0.5)) * praiaPeso;
        vec3 corPraia = uPraia * (0.8 + 0.34 * smoothstep(0.3, 0.75, seixo)) * luzBioma;
        float calhau = texture2D(tDetalhe, vChaoXZ * 1.7 + vec2(0.41, 0.07)).r;
        corPraia *= mix(1.0, 0.62 + 0.5 * smoothstep(0.32, 0.6, calhau), cascalho);
        corPraia *= mix(0.72, 1.0, smoothstep(0.05, 0.5, distTerra));
        corBioma = mix(corBioma, corPraia, naPraia * naBeira);
        // Barranco: terra exposta e escura, cortada pela correnteza, rente à água.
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
        // Fora do if: amostras de textura e derivadas de tela (fwidth) não
        // ficam em fluxo divergente.
        float ondulaParede = texture2D(tDetalhe, vChaoXZ * 0.21).r;
        float k = vMargemCorte + (rb1 - 0.5) * 0.12 + (ondulaParede - 0.5) * 0.1;
        // Raízes: correm na distância ao longo do rio (vMargemLongo, contínua
        // na margem inteira). Projetar a posição de mundo numa direção que
        // muda de um triângulo ao outro quebrava e serrilhava os fios.
        float fio = vMargemLongo * 2.2 + sin(k * 6.0 + vMargemLongo * 1.1) * 0.12;
        float aaFio = fwidth(fio) + 1e-4;
        if (parede > 0.001) {
          float faixa = max(0.0, k - 0.24) / 0.26;
          float qual = mod(floor(faixa), 3.0);
          vec3 corCamada = qual < 0.5 ? uCamadas[0] : qual < 1.5 ? uCamadas[1] : uCamadas[2];
          corCamada *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.08, fract(faixa)));
          corCamada = mix(uHumus, corCamada, smoothstep(0.18, 0.27, k));
          corCamada *= (0.82 + 0.3 * rb2) * luzBioma;
          // Fios claros a cada ~0,45 u (metade deles), grossos no topo e
          // afinando até o comprimento de cada um (0,45–1,35 u), com a sombra
          // em volta; a borda é suavizada pelo fwidth e o fio some quando
          // ficaria mais fino que uns pixels (de longe, sem serrilhado).
          float qual2 = fract(sin(floor(fio) * 12.9898) * 43758.5453);
          float comprimento = 0.45 + 0.9 * qual2;
          float grossura = 0.2 * sqrt(max(0.0, 1.0 - k / comprimento)) * step(0.4, qual2) * step(0.01, k);
          float lado = abs(fract(fio) - 0.5);
          float aa = aaFio * 0.75;
          float visivel = (1.0 - smoothstep(0.25, 0.5, aaFio)) * step(1e-3, grossura);
          float raiz = (1.0 - smoothstep(grossura - aa, grossura + aa, lado)) * visivel;
          float sombraRaiz = (1.0 - smoothstep(grossura * 1.6 - aa, grossura * 1.6 + aa, lado)) * (1.0 - raiz) * visivel;
          corCamada *= 1.0 - 0.4 * sombraRaiz;
          corCamada = mix(corCamada, uRaiz * (0.8 + 0.4 * qual2) * luzBioma, raiz * 0.95);
          corBarranco = mix(corBarranco, corCamada, parede);
        }
        corBioma = mix(corBioma, corBarranco, max(max(naBarranco, encostaBeira * 0.85), parede) * naBeira);
        // Musgo da nascente: verde fechado sobre a lama em volta do olho d'água.
        float musgo = nascente * smoothstep(0.35, 0.6, rb1 * 0.5 + seixo * 0.5 + 0.15);
        corBioma = mix(corBioma, uMusgo * (0.8 + 0.4 * tomBioma) * luzBioma, musgo * naBeira);
        // Leito (água A2): a água cristalina deixa ver o fundo, então sob ela
        // o chão vira cascalho e areia claros com manchas de limo; a cor e o
        // escurecer pela profundidade são da lâmina (absorção), não daqui.
        float dentroAgua = smoothstep(1.02, 1.22, vBeiraAgua + (rb2 - 0.5) * 0.08);
        float limo = smoothstep(0.55, 0.72, rb1 * 0.6 + texture2D(tDetalhe, vChaoXZ * 0.09).r * 0.4);
        limo = max(limo, nascente * 0.8);
        vec3 corLeito = mix(uLeito, uLeitoLimo, limo * 0.35) *
          (0.78 + 0.42 * smoothstep(0.25, 0.75, seixo)) * luzBioma;
        corLeito = mix(corLeito, uPraia * (0.85 + 0.3 * seixo) * luzBioma, praia * 0.45);
        // R3: sob os dedos e as poças da várzea o fundo é lama escura com limo.
        corLeito = mix(corLeito, mix(uTerraMolhada * (0.5 + 0.3 * seixo), uLeitoLimo * 0.7, limo * 0.6) * luzBioma, varzea * 0.75);
        corBioma = mix(corBioma, corLeito, dentroAgua);
        leitoMarca = mix(1.0, ${ALFA_LEITO.toFixed(2)}, step(0.5, dentroAgua));
        diffuseColor.rgb = corBioma / max(vColor.rgb, vec3(1e-3));
      }
      #endif`;

/**
 * Acrescenta ao material do chão (DEPOIS de `criarChao`) a mistura de
 * materiais por peso. Malha sem o atributo `pesosBioma` não deve usar este
 * material (o atributo valeria zero e o chão sairia terra).
 */
export function comBiomasRelevo(mat: THREE.Material, borda = BORDA_PADRAO): Record<string, THREE.IUniform> {
  const cores = (i: 0 | 1): THREE.Color[] =>
    SIMBOLOS_PESO.map((s) => new THREE.Color(coresDe(s)[i]));
  const uniforms: Record<string, THREE.IUniform> = {
    uBiomaA: { value: cores(0) },
    uBiomaB: { value: cores(1) },
    uBordaEscala: { value: new THREE.Vector2(...borda.escala) },
    uBordaRuido: { value: borda.ruido },
    uBordaFaixa: { value: Math.max(0.01, borda.faixa) },
    uTerraMolhada: { value: new THREE.Color('#5b4733') },
    uTerraMolhadaLargura: { value: 1.35 },
    // Leito sob a água (A2): cascalho claro e limo.
    uLeito: { value: new THREE.Color('#9d9c8e') },
    uLeitoLimo: { value: new THREE.Color('#77784f') },
    // Margem viva (A8b): praia de cascalho, barranco de terra exposta, musgo.
    uPraia: { value: new THREE.Color('#b3a07a') },
    uBarranco: { value: new THREE.Color('#5e3f29') },
    uMusgo: { value: new THREE.Color('#41602a') },
    // R2: parede do barranco — húmus no topo, camadas (argila ocre, terra
    // avermelhada, areia) e raízes claras.
    uHumus: { value: new THREE.Color('#3a2717') },
    uCamadas: { value: [new THREE.Color('#b0703a'), new THREE.Color('#9c4a2c'), new THREE.Color('#c9a774')] },
    uRaiz: { value: new THREE.Color('#a48a63') },
    uRochaNormalY: {
      value: new THREE.Vector2(
        Math.cos((Math.max(...borda.rochaEncosta) * Math.PI) / 180),
        Math.cos((Math.min(...borda.rochaEncosta) * Math.PI) / 180),
      ),
    },
  };
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];
    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);
    shader.fragmentShader = FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', FRAGMENTO_CODIGO);
    // A2: o alfa da cena marca o leito sob a água (a lâmina só desvia o que é leito).
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      gl_FragColor.a = leitoMarca;`,
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|biomas-relevo`;
  return uniforms;
}

/** Extremos históricos do lago: a malha e o remapeamento E6 leem os mesmos. */
export const PALETA_AGUA_INTERIOR = [
  new THREE.Color().setRGB(0.3, 0.58, 0.74, THREE.SRGBColorSpace),
  new THREE.Color().setRGB(0.13, 0.37, 0.55, THREE.SRGBColorSpace),
] as const;

/** Lâmina de lago/afluente no relevo do próprio chunk; seca fora do selo.
 * Todo vértice dos triângulos desenhados fica no NÍVEL da água (o vértice seco
 * da margem herda o maior nível vizinho, lido em coordenada de mundo, então os
 * dois chunks da divisa concordam). Antes o vértice seco descia para baixo do
 * chão e o triângulo virava uma rampa cortada em linha reta; agora a margem é
 * a interseção do plano com o relevo, e a cobertura (alfa = cobertura 0..1,
 * ver `materialAguaRasa`) esmaece com a profundidade até zero na beira.
 * O trecho `solto` (rio interativo) esmaece numa faixa compartilhada com a
 * lâmina da grade (`agua_relevo_view`); ambas mantêm o mesmo nível na divisa.
 */
export function geometriaAguaInterior(
  c: ChunkRelevo,
  /** Peso visual da água editável (0..1); aceita boolean nos testes legados. */
  solto?: (x: number, z: number) => number | boolean,
): THREE.BufferGeometry | null {
  // A conta é pura (`sim/mapa/margem_chunk.laminaDoCampo`): o Worker da
  // pré-construção faz a mesma e a cena só monta a malha (`geometriaDaLamina`).
  const lamina = laminaDoCampo(c, solto);
  return lamina ? geometriaDaLamina(lamina, margemDoChunk(c)) : null;
}

/**
 * Malha da lâmina a partir dos buffers puros (feitos no quadro ou no Worker):
 * a cor rasa→funda por vértice, a margem d'água do chunk (sem ela, "longe da
 * margem"), profundidade, fluxo e os triângulos.
 */
export function geometriaDaLamina(l: LaminaAgua, margemChunk: Float32Array | null): THREE.BufferGeometry {
  const total = l.comNivel.length;
  const cores = new Float32Array(total * 4);
  const cor = new THREE.Color();
  const [rasa, funda] = PALETA_AGUA_INTERIOR;
  for (let i = 0; i < total; i++) {
    if (!l.comNivel[i]) continue;
    cor.copy(rasa).lerp(funda, l.mistura[i]);
    cores.set([cor.r, cor.g, cor.b, l.alfa[i]], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(l.pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 4));
  const margem = margemChunk ?? new Float32Array(total).fill(MARGEM_MAX);
  geo.setAttribute('margemAgua', new THREE.BufferAttribute(margem, 1));
  geo.setAttribute('profAgua', new THREE.BufferAttribute(l.prof, 1));
  geo.setAttribute('fluxoAgua', new THREE.BufferAttribute(l.fluxo, 4));
  geo.setAttribute('turvoAgua', new THREE.BufferAttribute(l.turvo, 1));
  geo.setIndex(new THREE.BufferAttribute(l.indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
