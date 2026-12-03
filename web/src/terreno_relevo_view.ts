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
 *   troca a cor de base por célula pela mistura dos 4 materiais (areia, rocha,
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
import { Y_MAR_JOGO } from './sim/mapa/altura_jogo';
import { aguaFixaEm, alturaDoPerfil, elevacaoRelevo } from './sim/mapa/relevo';
import { seloPodeTocarArea } from './sim/mapa/agua_selo';
import { corDoTopo, coresDe } from './world_gen';

/** Símbolo de terreno (cores em `terrenos.json`) de cada plano de peso. */
export const SIMBOLOS_PESO = ['.', '^', ',', ','] as const;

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
varying vec4 vPesosBioma;
varying float vRelevoY;
`;

const VERTICE_CODIGO = `#include <begin_vertex>
      vPesosBioma = pesosBioma;
      vRelevoY = (modelMatrix * vec4(transformed, 1.0)).y;`;

const FRAGMENTO_DECL = `uniform vec3 uBiomaA[4];
uniform vec3 uBiomaB[4];
uniform vec2 uBordaEscala;
uniform float uBordaRuido;
uniform float uBordaFaixa;
uniform float uMarY;
uniform vec2 uRochaNormalY;
varying vec4 vPesosBioma;
varying float vRelevoY;
`;

/**
 * Entra logo depois do \`map_fragment\`, ANTES do código do \`chao_view\` (que
 * começa por \`cor = diffuseColor.rgb * vCorVertice\`): escreve a cor de base já
 * dividida pela do vértice, então o \`chao_view\` parte exatamente desta cor e
 * o resto do pipeline (detalhe, umidade, neve, pegada, tinta, nuvem) segue igual.
 */
const FRAGMENTO_CODIGO = `#include <map_fragment>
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
        // Sob o mar o fundo escurece com a profundidade (antes: leito × 0,55).
        corBioma *= mix(1.0, 0.6, smoothstep(0.0, 0.5, uMarY - vRelevoY));
        diffuseColor.rgb = corBioma / max(vColor.rgb, vec3(1e-3));
      }
      #endif`;

/**
 * Acrescenta ao material do chão (DEPOIS de `criarChao`) a mistura de
 * materiais por peso. Malha sem o atributo `pesosBioma` não deve usar este
 * material (o atributo valeria zero e o chão sairia areia).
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
    uMarY: { value: Y_MAR_JOGO },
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
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|biomas-relevo`;
  return uniforms;
}

/** Profundidade (unidades) em que a lâmina do lago fica com cobertura total. */
const PROF_LAGO_CHEIA = 0.18;

/** Lâmina de lago/afluente no relevo do próprio chunk; seca fora do selo.
 * Todo vértice dos triângulos desenhados fica no NÍVEL da água (o vértice seco
 * da margem herda o maior nível vizinho, lido em coordenada de mundo, então os
 * dois chunks da divisa concordam). Antes o vértice seco descia para baixo do
 * chão e o triângulo virava uma rampa cortada em linha reta; agora a margem é
 * a interseção do plano com o relevo, e a cobertura (alfa = cobertura 0..1,
 * ver `materialAguaRasa`) esmaece com a profundidade até zero na beira.
 */
export function geometriaAguaInterior(c: ChunkRelevo): THREE.BufferGeometry | null {
  if (!seloPodeTocarArea(c.campo.origem[0], c.campo.origem[1], c.campo.largura, c.campo.altura, c.semente)) return null;
  const r = c.campo.resolucao;
  const nx = c.campo.largura * r, nz = c.campo.altura * r, lado = nx + 1;
  // Nível da água fixa na treliça com 1 vértice de halo (NaN = seco).
  const ladoH = nx + 3;
  const nivelH = new Float32Array(ladoH * (nz + 3)).fill(Number.NaN);
  let algum = false;
  for (let z = -1; z <= nz + 1; z++) for (let x = -1; x <= nx + 1; x++) {
    const agua = aguaFixaEm((c.campo.origem[0] * r + x) / r, (c.campo.origem[1] * r + z) / r, c.semente);
    if (!agua) continue;
    nivelH[(z + 1) * ladoH + x + 1] = agua.nivel;
    algum = true;
  }
  if (!algum) return null;
  const pos = new Float32Array(lado * (nz + 1) * 3);
  const cores = new Float32Array(lado * (nz + 1) * 4);
  const indices: number[] = [];
  const molhado = new Uint8Array(lado * (nz + 1));
  const cor = new THREE.Color();
  const rasa = new THREE.Color().setRGB(0.3, 0.58, 0.74, THREE.SRGBColorSpace);
  const funda = new THREE.Color().setRGB(0.13, 0.37, 0.55, THREE.SRGBColorSpace);
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const wx = c.campo.origem[0] + x / r, wz = c.campo.origem[1] + z / r;
    const i = z * lado + x;
    const h = c.campo.base[indiceNivel(c.campo, x, z)];
    let nivel = nivelH[(z + 1) * ladoH + x + 1];
    if (Number.isNaN(nivel)) {
      // Margem: o maior nível entre os 8 vizinhos (ou seco de vez).
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const v = nivelH[(z + 1 + dz) * ladoH + x + 1 + dx];
        if (!Number.isNaN(v) && !(v <= nivel)) nivel = v;
      }
    } else {
      molhado[i] = 1;
    }
    if (Number.isNaN(nivel)) {
      pos.set([wx, h - 0.01, wz], i * 3);
      continue;
    }
    pos.set([wx, nivel + 0.008, wz], i * 3);
    const d = Math.max(0, nivel - h);
    cor.copy(rasa).lerp(funda, Math.min(1, d / 0.6));
    const t = Math.min(1, d / PROF_LAGO_CHEIA);
    cores.set([cor.r, cor.g, cor.b, t * t * (3 - 2 * t)], i * 4);
  }
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = z * lado + x, b = a + 1, s = a + lado, d = s + 1;
    if (molhado[a] || molhado[d] || molhado[b]) indices.push(a, d, b);
    if (molhado[a] || molhado[s] || molhado[d]) indices.push(a, s, d);
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// --- mar por chunk -------------------------------------------------------------

const COR_RASA: [number, number, number] = [0x3b, 0x82, 0xb5];
const COR_FUNDA: [number, number, number] = [0x1d, 0x4e, 0x6b];
const COR_ESPUMA: [number, number, number] = [0xe8, 0xf4, 0xf8];

function suave(a: number, b: number, t: number): number {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

/** O chunk tem chão abaixo do nível do mar em algum vértice? */
export function chunkTemMar(c: ChunkRelevo): boolean {
  const r = c.campo.resolucao;
  for (let z = 0; z <= c.campo.altura * r; z++) {
    for (let x = 0; x <= c.campo.largura * r; x++) {
      if (c.campo.base[indiceNivel(c.campo, x, z)] < Y_MAR_JOGO &&
          alturaDoPerfil(elevacaoRelevo(c.campo.origem[0] + x / r, c.campo.origem[1] + z / r, c.semente, 'jogo'), 'jogo') < Y_MAR_JOGO) return true;
    }
  }
  return false;
}

/**
 * Cor e alfa do mar (RGBA8, sRGB) para uma profundidade `d` (nível − chão).
 * Terra (d ≤ 0): cor de espuma e alfa 0, para o filtro linear da borda clarear
 * em vez de escurecer. Espuma numa faixa fina junto à linha d'água; raso
 * translúcido (a areia aparece), fundo opaco.
 */
export function corDoMar(d: number): [number, number, number, number] {
  if (!(d > 0)) return [COR_ESPUMA[0], COR_ESPUMA[1], COR_ESPUMA[2], 0];
  const t = suave(0, 1.6, d);
  const cor = [0, 1, 2].map((k) => COR_RASA[k] + (COR_FUNDA[k] - COR_RASA[k]) * t);
  let alfa = 120 + (235 - 120) * suave(0, 0.9, d);
  const espuma = 1 - suave(0.015, 0.07, d);
  for (let k = 0; k < 3; k++) cor[k] += (COR_ESPUMA[k] - cor[k]) * espuma;
  alfa = Math.max(alfa, 235 * espuma);
  return [Math.round(cor[0]), Math.round(cor[1]), Math.round(cor[2]), Math.round(alfa)];
}

/**
 * Textura do mar de um chunk: UM texel por vértice (33×33), linha `z` do norte
 * para o sul. Texel do vértice da divisa é o mesmo nos dois chunks: o mar não
 * tem costura. Use com `geometriaMarChunk` (UV alinhada aos texels).
 */
export function texturaMarChunk(c: ChunkRelevo): THREE.DataTexture {
  const r = c.campo.resolucao;
  const lado = c.campo.largura * r + 1;
  const dados = new Uint8Array(lado * lado * 4);
  for (let z = 0; z < lado; z++) {
    for (let x = 0; x < lado; x++) {
      const wx = c.campo.origem[0] + x / r, wz = c.campo.origem[1] + z / r;
      const natural = alturaDoPerfil(elevacaoRelevo(wx, wz, c.semente, 'jogo'), 'jogo');
      const d = natural < Y_MAR_JOGO ? Y_MAR_JOGO - c.campo.base[indiceNivel(c.campo, x, z)] : 0;
      dados.set(corDoMar(d), (z * lado + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(dados, lado, lado, THREE.RGBAFormat);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Quadrado de mar do tamanho do chunk, centrado na origem, deitado (+y), com a
 * UV calculada da POSIÇÃO: `u` do oeste para o leste e `v` do norte para o sul,
 * reescaladas para cair nos CENTROS dos texels (texel i = vértice i).
 */
export function geometriaMarChunk(ladoCelulas: number, texels: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(ladoCelulas, ladoCelulas);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const k = (texels - 1) / texels;
  const o = 0.5 / texels;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + ladoCelulas / 2) / ladoCelulas;
    const v = (pos.getZ(i) + ladoCelulas / 2) / ladoCelulas;
    uv.setXY(i, o + u * k, o + v * k);
  }
  uv.needsUpdate = true;
  return geo;
}
