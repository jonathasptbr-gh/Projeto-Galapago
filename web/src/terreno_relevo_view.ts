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
import { aguaComBordaEm, aguaFixaEm, aguaPodeTocarArea, bocasDoRelevo } from './sim/mapa/relevo';
import { fluxoVisual } from './sim/agua_fluidez';
import { alturaChao } from './sim/mapa/altura_jogo';
import { MARGEM_MAX, distanciaMargem, haloMargem } from './sim/agua_margem';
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
  const r = c.campo.resolucao;
  const passo = 1 / r;
  const h = haloMargem(passo);
  const nx = c.campo.largura * r, nz = c.campo.altura * r;
  const [ox, oz] = c.campo.origem;
  let res: Float32Array | null = null;
  if (aguaPodeTocarArea(ox - h * passo, oz - h * passo, c.campo.largura + 2 * h * passo,
    c.campo.altura + 2 * h * passo, c.semente)) {
    const ladoH = nx + 1 + 2 * h, linhasH = nz + 1 + 2 * h;
    const nivel = new Float32Array(ladoH * linhasH).fill(Number.NaN);
    const chao = new Float32Array(ladoH * linhasH);
    const borda = new Float32Array(ladoH * linhasH);
    let algum = false;
    for (let z = 0; z < linhasH; z++) for (let x = 0; x < ladoH; x++) {
      // Coordenada exata da treliça global (mesma conta da lâmina).
      const wx = (ox * r + x - h) / r, wz = (oz * r + z - h) / r;
      const i = z * ladoH + x;
      chao[i] = alturaChao(c.campo, wx, wz, c.semente);
      const { agua: a, borda: b } = aguaComBordaEm(wx, wz, c.semente);
      borda[i] = b;
      if (a) { nivel[i] = a.nivel; algum = true; }
    }
    if (algum) {
      // A5c: o contorno analítico põe a linha d'água entre os vértices onde o
      // chão segue abaixo do nível (sem ele, a margem andava em escada).
      const d = distanciaMargem(nivel, chao, ladoH, linhasH, passo, MARGEM_MAX, borda);
      res = new Float32Array((nx + 1) * (nz + 1));
      for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
        res[z * (nx + 1) + x] = d[(z + h) * ladoH + x + h];
      }
    }
  }
  MARGENS.set(c, res);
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
varying vec4 vPesosBioma;
varying float vBeiraAgua;
`;

const VERTICE_CODIGO = `#include <begin_vertex>
      vPesosBioma = pesosBioma;
      vBeiraAgua = beiraAgua;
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
varying vec4 vPesosBioma;
varying float vBeiraAgua;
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
        pesoBase.y = max(pesoBase.y, rochaEncosta);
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
        float molhadoBeira = 1.0 - smoothstep(0.12, uTerraMolhadaLargura,
          distTerra + (rb1 - 0.5) * 0.55);
        vec3 corMolhada = uTerraMolhada * (0.82 + 0.36 * tomBioma) * luzBioma;
        corMolhada *= mix(1.0, 0.78, 1.0 - smoothstep(0.0, 0.35, distTerra));
        // Além da terra molhada, o chão nu que a grama deixa (ela para pela
        // célula) vira verde úmido escuro em vez do verde saturado de base.
        float umidoVerde = (1.0 - smoothstep(uTerraMolhadaLargura, ${MARGEM_MAX.toFixed(1)} - 0.05,
          distTerra + (rb2 - 0.5) * 0.4)) * step(0.001, vBeiraAgua);
        float cinzaBioma = dot(corBioma, vec3(0.299, 0.587, 0.114));
        corBioma = mix(corBioma, mix(vec3(cinzaBioma), corBioma, 0.7) * 0.72, umidoVerde);
        corBioma = mix(corBioma, corMolhada, molhadoBeira * step(0.001, vBeiraAgua));
        // Leito (água A2): a água cristalina deixa ver o fundo, então sob ela
        // o chão vira cascalho e areia claros com manchas de limo; a cor e o
        // escurecer pela profundidade são da lâmina (absorção), não daqui.
        float dentroAgua = smoothstep(1.02, 1.22, vBeiraAgua + (rb2 - 0.5) * 0.08);
        float seixo = texture2D(tDetalhe, vChaoXZ * 0.37 + vec2(0.29, 0.61)).r;
        float limo = smoothstep(0.55, 0.72, rb1 * 0.6 + texture2D(tDetalhe, vChaoXZ * 0.09).r * 0.4);
        vec3 corLeito = mix(uLeito, uLeitoLimo, limo * 0.35) *
          (0.78 + 0.42 * smoothstep(0.25, 0.75, seixo)) * luzBioma;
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
  if (!aguaPodeTocarArea(c.campo.origem[0], c.campo.origem[1], c.campo.largura, c.campo.altura, c.semente)) return null;
  const r = c.campo.resolucao;
  const nx = c.campo.largura * r, nz = c.campo.altura * r, lado = nx + 1;
  // Nível da água fixa na treliça com 1 vértice de halo (NaN = seco).
  const ladoH = nx + 3;
  const nivelH = new Float32Array(ladoH * (nz + 3)).fill(Number.NaN);
  // A5 (fluidez): direção x/z, velocidade (u/s) e corredeira 0..1 da água fixa.
  const fluxoH = new Float32Array(ladoH * (nz + 3) * 4);
  // A5b: bocas dos rios nos lagos perto do chunk (uma consulta, ordem global).
  const ox = c.campo.origem[0], oz = c.campo.origem[1];
  const bocas = bocasDoRelevo(ox - 8, oz - 8, ox + c.campo.largura + 8, oz + c.campo.altura + 8, c.semente);
  let algum = false;
  for (let z = -1; z <= nz + 1; z++) for (let x = -1; x <= nx + 1; x++) {
    const wx = (c.campo.origem[0] * r + x) / r, wz = (c.campo.origem[1] * r + z) / r;
    const agua = aguaFixaEm(wx, wz, c.semente);
    if (!agua) continue;
    const k = (z + 1) * ladoH + x + 1;
    nivelH[k] = agua.nivel;
    fluxoH.set(fluxoVisual(agua, wx, wz, bocas), k * 4);
    algum = true;
  }
  if (!algum) return null;
  const pos = new Float32Array(lado * (nz + 1) * 3);
  const cores = new Float32Array(lado * (nz + 1) * 4);
  const indices: number[] = [];
  const molhado = new Uint8Array(lado * (nz + 1));
  // Profundidade real da coluna d'água (A2: absorção e cáusticas; a cor do
  // vértice satura em 0,6 u).
  const prof = new Float32Array(lado * (nz + 1));
  const fluxo = new Float32Array(lado * (nz + 1) * 4);
  const cor = new THREE.Color();
  const [rasa, funda] = PALETA_AGUA_INTERIOR;
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const wx = c.campo.origem[0] + x / r, wz = c.campo.origem[1] + z / r;
    const i = z * lado + x;
    const h = c.campo.base[indiceNivel(c.campo, x, z)];
    let fonte = (z + 1) * ladoH + x + 1;
    let nivel = nivelH[fonte];
    if (Number.isNaN(nivel)) {
      // Margem: o maior nível entre os 8 vizinhos (ou seco de vez); o fluxo
      // vem do mesmo vizinho (lido do halo: os chunks da divisa concordam).
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const kv = (z + 1 + dz) * ladoH + x + 1 + dx;
        const v = nivelH[kv];
        if (!Number.isNaN(v) && !(v <= nivel)) {
          nivel = v;
          fonte = kv;
        }
      }
    } else {
      molhado[i] = 1;
    }
    if (Number.isNaN(nivel)) {
      pos.set([wx, h - 0.01, wz], i * 3);
      continue;
    }
    pos.set([wx, nivel + 0.008, wz], i * 3);
    fluxo.set(fluxoH.subarray(fonte * 4, fonte * 4 + 4), i * 4);
    const d = Math.max(0, nivel - h);
    prof[i] = d;
    cor.copy(rasa).lerp(funda, Math.min(1, d / 0.6));
    const visual = solto?.(wx, wz) ?? 0;
    const peso = typeof visual === 'boolean' ? Number(visual) : Math.min(1, Math.max(0, visual));
    // Água A1: cobertura cheia até a beira (a margem é a interseção com o chão
    // e a `margemAgua` desenha a linha d'água); só a faixa solta esmaece.
    cores.set([cor.r, cor.g, cor.b, 1 - peso], i * 4);
  }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = z * lado + x, b = a + 1, s = a + lado, d = s + 1;
    if ((molhado[a] || molhado[d] || molhado[b]) &&
        (cores[a * 4 + 3] + cores[d * 4 + 3] + cores[b * 4 + 3] > 0)) indices.push(a, d, b);
    if ((molhado[a] || molhado[s] || molhado[d]) &&
        (cores[a * 4 + 3] + cores[s * 4 + 3] + cores[d * 4 + 3] > 0)) indices.push(a, s, d);
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 4));
  const margem = margemDoChunk(c) ?? new Float32Array(lado * (nz + 1)).fill(MARGEM_MAX);
  geo.setAttribute('margemAgua', new THREE.BufferAttribute(margem, 1));
  geo.setAttribute('profAgua', new THREE.BufferAttribute(prof, 1));
  geo.setAttribute('fluxoAgua', new THREE.BufferAttribute(fluxo, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
