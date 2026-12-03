/** Lâmina temporária da água da simulação (chuva, bola, escorrimento) sobre o
 * relevo do jogo, e o material de borda orgânica que ela divide com os lagos.
 *
 * Correção visual (2026-12-03, operador): a versão da T5 desenhava cada célula
 * molhada como um quadrado HORIZONTAL próprio, na altura média dela. Em encosta
 * as células vizinhas viravam degraus, cada plano atravessava o chão inclinado
 * e era cortado em linha reta — lâminas quadradas deslizando pelo terreno.
 *
 * Agora:
 * - a malha usa a MESMA treliça do terreno (2 vértices por célula, diagonal
 *   NW–SE) e os vértices são compartilhados entre células;
 * - a profundidade e o nível são interpolados entre os CENTROS das células
 *   (bilinear), então a água varia de vértice em vértice, não de célula em
 *   célula;
 * - a altura de cada vértice é `max(chão + película, min(nível, chão +
 *   profundidade))`: a água parada fica plana no nível dela e a que escorre
 *   acompanha a encosta logo acima do chão — nada flutua além da própria
 *   profundidade, nada é cortado em degrau;
 * - a cobertura (0..1) sai da profundidade e o fragmento recorta a borda com
 *   ruído de mundo, em vez do contorno quadrado da célula.
 *
 * O mar continua com a sua malha/textura por chunk.
 */
import * as THREE from 'three';
import type { Agua } from './sim/agua';
import { alturaChao } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';
import { RESOLUCAO_RELEVO } from './sim/mapa/relevo';

/** Profundidade abaixo da qual a célula conta como seca para o desenho. */
export const LIMIAR_POCA = 0.002;
/** Profundidade (unidades) a partir da qual a cobertura é total. */
export const PROF_CHEIA = 0.03;
/** Folga da película acima do chão (evita disputa de profundidade com a malha). */
export const PELICULA = 0.012;

const RASA = new THREE.Color('#4f9bc0');
const FUNDA = new THREE.Color('#245f86');

function suave(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Material da água rasa (poças e lagos): Lambert com cor por vértice, onde o
 * alfa do vértice é a COBERTURA 0..1. O fragmento soma um ruído de mundo à
 * cobertura e recorta a borda com uma rampa curta: a margem fica irregular e
 * macia, e o miolo fica com a transparência da profundidade.
 */
export function materialAguaRasa(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = 'agua_rasa';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAguaXZ;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vAguaXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vAguaXZ;
float aguaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aguaRuido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aguaHash(i), aguaHash(i + vec2(1.0, 0.0)), u.x),
             mix(aguaHash(i + vec2(0.0, 1.0)), aguaHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    float cobertura = diffuseColor.a;
    float n = aguaRuido(vAguaXZ * 1.1) * 0.7 + aguaRuido(vAguaXZ * 2.9) * 0.3;
    float borda = smoothstep(0.06, 0.36, cobertura + (n - 0.5) * 0.24);
    diffuseColor.a = borda * (0.34 + 0.52 * cobertura);
  }`,
      );
  };
  return material;
}

/**
 * Malha contínua da água da simulação sobre a treliça do relevo. Só entram as
 * células molhadas e o anel em volta delas (onde a borda esmaece). Atributos:
 * posição, normal e cor RGBA (A = cobertura 0..1).
 */
export function geometriaPocas(agua: Agua, mapa: MapaGerado): THREE.BufferGeometry {
  const { largura, altura } = agua;
  const r = RESOLUCAO_RELEVO;
  const [ox, oz] = mapa.origem;
  const molhada = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= largura || z >= altura) return false;
    const i = z * largura + x;
    return !agua.rios.has(i) && agua.agua[i] > LIMIAR_POCA;
  };

  // Células a desenhar: as molhadas e o anel de uma célula em volta.
  const celulas = new Set<number>();
  for (const i of agua.ativos()) {
    const x = i % largura, z = Math.floor(i / largura);
    if (!molhada(x, z)) continue;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
        if (agua.rios.has(nz * largura + nx)) continue;
        celulas.add(nz * largura + nx);
      }
    }
  }

  const pos: number[] = [];
  const cores: number[] = [];
  const cobertura: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  const ladoTrelica = largura * r + 1;
  const cor = new THREE.Color();

  /** Índice do vértice da treliça local `(u, v)` (em passos de 1/r), criado na 1ª vez. */
  const vertice = (u: number, v: number): number => {
    const chave = v * ladoTrelica + u;
    const existente = vertices.get(chave);
    if (existente !== undefined) return existente;
    const lx = u / r, lz = v / r;
    // Bilinear entre os centros das células (centro da célula k = k + 0,5).
    const fx = lx - 0.5, fz = lz - 0.5;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    let prof = 0, nivel = 0, pesoNivel = 0;
    for (const [dx, dz, w] of [
      [0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)],
      [0, 1, (1 - tx) * tz], [1, 1, tx * tz],
    ] as const) {
      if (w <= 0 || !molhada(x0 + dx, z0 + dz)) continue;
      const i = (z0 + dz) * largura + x0 + dx;
      prof += w * agua.agua[i];
      nivel += w * (agua.chao[i] + agua.agua[i]);
      pesoNivel += w;
    }
    const wx = ox + lx, wz = oz + lz;
    const chao = alturaChao(mapa.relevo, wx, wz, mapa.semente);
    // Plana no nível da água parada, mas nunca acima de chão + profundidade
    // interpolada: na beira morro abaixo de uma película, o nível da célula de
    // cima não levanta a lâmina no ar.
    const y = pesoNivel > 0
      ? Math.max(chao + PELICULA, Math.min(nivel / pesoNivel + 0.004, chao + prof + PELICULA))
      : chao + PELICULA;
    const c = suave(LIMIAR_POCA, PROF_CHEIA, prof);
    cor.copy(RASA).lerp(FUNDA, suave(0.02, 0.25, prof));
    const n = pos.length / 3;
    pos.push(wx, y, wz);
    cores.push(cor.r, cor.g, cor.b, c);
    cobertura.push(c);
    vertices.set(chave, n);
    return n;
  };

  for (const i of celulas) {
    const x = i % largura, z = Math.floor(i / largura);
    for (let sv = 0; sv < r; sv++) {
      for (let su = 0; su < r; su++) {
        const u = x * r + su, v = z * r + sv;
        const a = vertice(u, v), b = vertice(u + 1, v);
        const s = vertice(u, v + 1), d = vertice(u + 1, v + 1);
        if (cobertura[a] + cobertura[b] + cobertura[s] + cobertura[d] <= 0) continue;
        // a→d→b e a→s→d: viradas para cima e na diagonal NW–SE do terreno.
        indices.push(a, d, b, a, s, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 4));
  geo.setIndex(indices);
  if (indices.length) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Uma lâmina da janela, reescrita só quando a simulação muda de versão. */
export function criarPocas(grupo: THREE.Object3D): {
  atualizar(agua: Agua, mapa: MapaGerado, dt: number): void;
  dispose(): void;
} {
  const material = materialAguaRasa();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'pocas_relevo';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  grupo.add(mesh);
  let ultimaAgua: Agua | null = null;
  let ultimaVersao = -1;
  let acumulado = 0;
  return {
    atualizar(agua, mapa, dt): void {
      acumulado += Math.max(0, dt);
      if (ultimaAgua === agua && (ultimaVersao === agua.versao || acumulado < 0.1)) return;
      acumulado = 0;
      mesh.geometry.dispose();
      mesh.geometry = geometriaPocas(agua, mapa);
      ultimaAgua = agua;
      ultimaVersao = agua.versao;
    },
    dispose(): void {
      grupo.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
