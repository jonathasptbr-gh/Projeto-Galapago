/**
 * Cena 3D de debug do terreno em chunks (F2) — só desenho, nenhuma regra.
 *
 * Uma malha contínua de 81×81 vértices para a janela de 80×80 células, com a
 * altura do canto como média dos níveis das células vizinhas (`0,4` unidade por
 * nível). A cor do bioma vem de uma `DataTexture` de 2 texels por célula, com
 * bilinear + mipmap para a transição não ficar presa à borda da célula.
 *
 * A câmera e a névoa são de cena de debug: o alvo é o centro da janela e a
 * névoa dissolve a borda sem apagar o miolo (ver `FOG`).
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ALTURA_JANELA, LARGURA_JANELA, elevacao, nivelDeJogo } from './sim/mapa/campo';
import { indicePesoJanela, type MapaGerado } from './sim/mapa/janela';
import { gerarVegetacao, type Especie } from './sim/mapa/vegetacao';

export interface CenaTerreno {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  atualizar(mapa: MapaGerado): void;
  render(): void;
  resize(): void;
  dispose(): void;
}

export interface OpcoesCena {
  /** Câmera orbital de inspeção (padrão). Desligue para a câmera do jogo. */
  orbit?: boolean;
}

/** Unidades por nível de jogo (a terra começa em 1 → 0,4). */
const UNIDADE_POR_NIVEL = 0.4;
const ALTURA_MAR = 0.28;
/** níveis 0..8 → 0..3,2 unidades; um vértice por canto. */
const VERTICES = (LARGURA_JANELA + 1) * (ALTURA_JANELA + 1);
const INDICES = LARGURA_JANELA * ALTURA_JANELA * 6;
/** 2 texels por célula em cada eixo. */
const TEXELS = 2;
const LADO_TEXTURA = LARGURA_JANELA * TEXELS;

const COR_OCEANO: readonly [number, number, number] = [0x1d, 0x4e, 0x6b];
/** Mesma ordem dos planos de `MapaGerado.pesos`: praia, montanha, floresta, planície. */
const PALETA: ReadonlyArray<readonly [number, number, number]> = [
  [0xe8, 0xd9, 0xa8],
  [0x8a, 0x8a, 0x92],
  [0x2f, 0x6b, 0x3a],
  [0x7f, 0xb8, 0x4a],
];

const COR_CEU = 0x9fd3e6;
const FOG = new THREE.Fog(COR_CEU, 65, 130);

/** Cores fixas por espécie (uma instância por espécie, sem cor por instância). */
const COR_ESPECIE: Readonly<Record<Especie, number>> = {
  mata: 0x2f6b3a,
  figueira: 0x3f7a45,
  emergente: 0x4f8f4a,
  arvoreta: 0x6fa84a,
  palmeira: 0x4f8f3a,
};
const ESPECIES: readonly Especie[] = ['mata', 'figueira', 'emergente', 'arvoreta', 'palmeira'];

const COR_TRONCO = 0x5a3b22;
const COR_GRAMA = 0x6fa84a;
const COR_POI = 0x8a6040;

/** Cria um InstancedMesh com `quantidade` instâncias (e o buffer já alocado). */
function criarInstanciado(
  geometria: THREE.BufferGeometry,
  material: THREE.Material,
  quantidade: number,
  nome: string,
): THREE.InstancedMesh {
  const malha = new THREE.InstancedMesh(geometria, material, Math.max(1, quantidade));
  malha.count = quantidade;
  malha.visible = quantidade > 0;
  malha.name = nome;
  return malha;
}

/** Nível do chão num ponto de mundo (o POI não carrega `nivel`). */
function nivelDoPonto(mapa: MapaGerado, x: number, z: number): number {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const lx = cx - mapa.origem[0];
  const lz = cz - mapa.origem[1];
  const alturas = mapa.alturas;
  if (alturas && lx >= 0 && lx < LARGURA_JANELA && lz >= 0 && lz < ALTURA_JANELA) {
    return alturas[lz][lx];
  }
  return nivelDeJogo(elevacao(cx, cz, mapa.semente));
}

function nivelDaCelula(mapa: MapaGerado, x: number, z: number): number {
  const alturas = mapa.alturas;
  if (!alturas) throw new Error('mapa sem `alturas`: a malha do terreno precisa dos níveis');
  const lx = Math.max(0, Math.min(LARGURA_JANELA - 1, x));
  const lz = Math.max(0, Math.min(ALTURA_JANELA - 1, z));
  return alturas[lz][lx];
}

/** Altura do canto `(i, j)`: média das células que o tocam, repetindo a borda. */
function alturaDoCanto(mapa: MapaGerado, i: number, j: number): number {
  const soma =
    nivelDaCelula(mapa, i - 1, j - 1) +
    nivelDaCelula(mapa, i, j - 1) +
    nivelDaCelula(mapa, i - 1, j) +
    nivelDaCelula(mapa, i, j);
  return (soma / 4) * UNIDADE_POR_NIVEL;
}

export function construirGeometria(mapa: MapaGerado): THREE.BufferGeometry {
  const posicoes = new Float32Array(VERTICES * 3);
  const uvs = new Float32Array(VERTICES * 2);
  const indices = new Uint16Array(INDICES);

  const lado = LARGURA_JANELA + 1;
  for (let j = 0; j <= ALTURA_JANELA; j++) {
    for (let i = 0; i <= LARGURA_JANELA; i++) {
      const v = j * lado + i;
      posicoes[v * 3] = i - LARGURA_JANELA / 2;
      posicoes[v * 3 + 1] = alturaDoCanto(mapa, i, j);
      posicoes[v * 3 + 2] = j - ALTURA_JANELA / 2;
      uvs[v * 2] = i / LARGURA_JANELA;
      // v = 0 no canto z = -40; a primeira linha da textura é a célula z = 0.
      uvs[v * 2 + 1] = j / ALTURA_JANELA;
    }
  }

  let t = 0;
  for (let j = 0; j < ALTURA_JANELA; j++) {
    for (let i = 0; i < LARGURA_JANELA; i++) {
      const a = j * lado + i;
      const b = a + 1;
      const c = a + lado;
      const d = c + 1;
      // Sentido anti-horário visto de cima: normal +y.
      indices[t++] = a;
      indices[t++] = c;
      indices[t++] = d;
      indices[t++] = a;
      indices[t++] = d;
      indices[t++] = b;
    }
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(posicoes, 3));
  geometria.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometria.setIndex(new THREE.BufferAttribute(indices, 1));
  geometria.computeVertexNormals();
  return geometria;
}

export function construirTextura(mapa: MapaGerado): THREE.DataTexture {
  const dados = new Uint8Array(LADO_TEXTURA * LADO_TEXTURA * 4);
  const pesos = mapa.pesos;

  for (let z = 0; z < ALTURA_JANELA; z++) {
    for (let x = 0; x < LARGURA_JANELA; x++) {
      let r: number;
      let g: number;
      let b: number;
      if (mapa.biomas[z][x] === 'oceano') {
        [r, g, b] = COR_OCEANO;
      } else {
        r = 0;
        g = 0;
        b = 0;
        for (let k = 0; k < PALETA.length; k++) {
          const peso = pesos[indicePesoJanela(x, z, k)];
          r += PALETA[k][0] * peso;
          g += PALETA[k][1] * peso;
          b += PALETA[k][2] * peso;
        }
        r = Math.round(r);
        g = Math.round(g);
        b = Math.round(b);
        if (mapa.biomas[z][x] === 'praia' && vizinhoOceano(mapa, x, z)) {
          // Areia molhada: mais escura e menos saturada que a areia seca.
          r = Math.round(r * 0.82);
          g = Math.round(g * 0.84);
          b = Math.round(b * 0.78);
        }
      }
      // Dois texels por célula: o bilinear mistura células vizinhas dentro do
      // texel e a transição não vira um degrau de uma célula.
      for (let tz = 0; tz < TEXELS; tz++) {
        for (let tx = 0; tx < TEXELS; tx++) {
          const p = ((z * TEXELS + tz) * LADO_TEXTURA + x * TEXELS + tx) * 4;
          dados[p] = r;
          dados[p + 1] = g;
          dados[p + 2] = b;
          dados[p + 3] = 255;
        }
      }
    }
  }

  const textura = new THREE.DataTexture(dados, LADO_TEXTURA, LADO_TEXTURA, THREE.RGBAFormat);
  textura.flipY = false;
  textura.wrapS = THREE.ClampToEdgeWrapping;
  textura.wrapT = THREE.ClampToEdgeWrapping;
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.unpackAlignment = 1;
  textura.needsUpdate = true;
  return textura;
}

/** Há oceano numa das 4 células vizinhas? (para areia molhada) */
function vizinhoOceano(mapa: MapaGerado, x: number, z: number): boolean {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= LARGURA_JANELA || nz >= ALTURA_JANELA) continue;
    if (mapa.biomas[nz][nx] === 'oceano') return true;
  }
  return false;
}

/**
 * Textura do mar da janela (F4): distância BFS até a terra define água rasa/funda
 * e a espuma na primeira célula de mar encostada na costa. Terra fica
 * transparente (o terreno aparece por cima do plano em y = 0,28).
 */
export function construirTexturaMar(mapa: MapaGerado): THREE.DataTexture {
  const largura = LARGURA_JANELA;
  const altura = ALTURA_JANELA;
  const celulas = largura * altura;
  const distancia = new Int16Array(celulas).fill(-1);
  const fila: number[] = [];
  for (let z = 0; z < altura; z++) {
    for (let x = 0; x < largura; x++) {
      const i = z * largura + x;
      if (mapa.biomas[z][x] !== 'oceano') {
        distancia[i] = 0;
        fila.push(i);
      }
    }
  }
  for (let h = 0; h < fila.length; h++) {
    const i = fila[h];
    const x = i % largura;
    const z = (i - x) / largura;
    const d = distancia[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
      const ni = nz * largura + nx;
      if (mapa.biomas[nz][nx] === 'oceano' && distancia[ni] === -1) {
        distancia[ni] = d + 1;
        fila.push(ni);
      }
    }
  }

  const dados = new Uint8Array(celulas * 4);
  for (let i = 0; i < celulas; i++) {
    const p = i * 4;
    if (mapa.biomas[Math.floor(i / largura)][i % largura] !== 'oceano') {
      dados[p + 3] = 0;
      continue;
    }
    const d = distancia[i] < 0 ? 12 : distancia[i];
    const t = Math.min(1, Math.max(0, (d - 1) / 8));
    let r = Math.round(0x3b + (0x1d - 0x3b) * t);
    let g = Math.round(0x82 + (0x4e - 0x82) * t);
    let b = Math.round(0xb5 + (0x6b - 0xb5) * t);
    let a = 235;
    if (d === 1) {
      // Espuma: primeira célula de mar encostada na terra.
      r = 0xe8;
      g = 0xf4;
      b = 0xf8;
      a = 250;
    }
    dados[p] = r;
    dados[p + 1] = g;
    dados[p + 2] = b;
    dados[p + 3] = a;
  }

  const textura = new THREE.DataTexture(dados, largura, altura, THREE.RGBAFormat);
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.unpackAlignment = 1;
  textura.needsUpdate = true;
  return textura;
}

export function criarCenaTerreno(
  canvas: HTMLCanvasElement,
  mapa: MapaGerado,
  opcoes: OpcoesCena = {},
): CenaTerreno {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COR_CEU);
  scene.fog = FOG;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  camera.position.set(32, 38, 48);

  const usarOrbit = opcoes.orbit ?? true;
  const controls = usarOrbit ? new OrbitControls(camera, canvas) : null;
  if (controls) {
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 15;
    controls.maxDistance = 150;
    controls.maxPolarAngle = 1.45;
    controls.update();
  } else {
    camera.lookAt(0, 0, 0);
  }

  scene.add(new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.2));
  const sol = new THREE.DirectionalLight(0xfff0cf, 2.0);
  sol.position.set(30, 50, 20);
  scene.add(sol);

  const grupo = new THREE.Group();
  scene.add(grupo);
  const vegetacao = new THREE.Group();
  vegetacao.name = 'vegetacao';
  grupo.add(vegetacao);

  let terreno: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null = null;
  let mar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;

  /** Solta geometria/material de cada instância; nada é compartilhado entre elas. */
  function descartarVegetacao(): void {
    for (const filho of [...vegetacao.children]) {
      vegetacao.remove(filho);
      if (!(filho instanceof THREE.InstancedMesh)) continue;
      filho.dispose();
      filho.geometry.dispose();
      const materiais = Array.isArray(filho.material) ? filho.material : [filho.material];
      for (const material of materiais) material.dispose();
    }
  }

  function descartar(): void {
    for (const malha of [terreno, mar]) {
      if (!malha) continue;
      grupo.remove(malha);
      malha.geometry.dispose();
      if (malha.material.map) malha.material.map.dispose();
      malha.material.dispose();
    }
    terreno = null;
    mar = null;
    descartarVegetacao();
  }

  /**
   * Vegetação da janela em 8 draw calls: troncos, 5 copas (uma por espécie),
   * grama e POIs. `yBase = nivel * 0,4`, a mesma escala do terreno.
   */
  function montarVegetacao(mapa: MapaGerado): void {
    const dados = gerarVegetacao(mapa);
    const origemX = mapa.origem[0];
    const origemZ = mapa.origem[1];
    const centroX = LARGURA_JANELA / 2;
    const centroZ = ALTURA_JANELA / 2;
    const matriz = new THREE.Matrix4();
    const posicao = new THREE.Vector3();
    const quaternio = new THREE.Quaternion();
    const escala = new THREE.Vector3();
    const eixoY = new THREE.Vector3(0, 1, 0);

    // Troncos.
    const troncos = criarInstanciado(
      new THREE.CylinderGeometry(0.08, 0.12, 1, 5),
      new THREE.MeshLambertMaterial({ color: COR_TRONCO }),
      dados.arvores.length,
      'troncos',
    );
    for (let i = 0; i < dados.arvores.length; i++) {
      const arvore = dados.arvores[i];
      const yBase = arvore.nivel * UNIDADE_POR_NIVEL;
      posicao.set(arvore.x - origemX - centroX, yBase + arvore.altura / 2, arvore.z - origemZ - centroZ);
      quaternio.identity();
      escala.set(0.8, arvore.altura, 0.8);
      matriz.compose(posicao, quaternio, escala);
      troncos.setMatrixAt(i, matriz);
    }
    troncos.instanceMatrix.needsUpdate = true;
    vegetacao.add(troncos);

    // Copas: uma malha por espécie, para a cor ser fixa sem `setColorAt`.
    const contagem = new Map<Especie, number>();
    for (const arvore of dados.arvores) {
      contagem.set(arvore.especie, (contagem.get(arvore.especie) ?? 0) + 1);
    }
    const copas = new Map<Especie, THREE.InstancedMesh>();
    const indices = new Map<Especie, number>();
    for (const especie of ESPECIES) {
      const malha = criarInstanciado(
        new THREE.IcosahedronGeometry(1, 0),
        new THREE.MeshLambertMaterial({ color: COR_ESPECIE[especie] }),
        contagem.get(especie) ?? 0,
        `copas-${especie}`,
      );
      copas.set(especie, malha);
      indices.set(especie, 0);
      vegetacao.add(malha);
    }
    for (const arvore of dados.arvores) {
      const malha = copas.get(arvore.especie);
      if (!malha) continue;
      const i = indices.get(arvore.especie) ?? 0;
      indices.set(arvore.especie, i + 1);
      const yBase = arvore.nivel * UNIDADE_POR_NIVEL;
      posicao.set(arvore.x - origemX - centroX, yBase + arvore.altura, arvore.z - origemZ - centroZ);
      quaternio.setFromAxisAngle(eixoY, arvore.giro);
      escala.set(arvore.raio, arvore.altura * 0.7, arvore.raio);
      matriz.compose(posicao, quaternio, escala);
      malha.setMatrixAt(i, matriz);
    }
    for (const malha of copas.values()) malha.instanceMatrix.needsUpdate = true;

    // Grama: cone de base no chão da célula.
    const grama = criarInstanciado(
      new THREE.ConeGeometry(0.06, 1, 3),
      new THREE.MeshLambertMaterial({ color: COR_GRAMA }),
      dados.tufos.length,
      'grama',
    );
    for (let i = 0; i < dados.tufos.length; i++) {
      const tufo = dados.tufos[i];
      const yBase = tufo.nivel * UNIDADE_POR_NIVEL;
      posicao.set(tufo.x - origemX - centroX, yBase + tufo.altura / 2, tufo.z - origemZ - centroZ);
      quaternio.setFromAxisAngle(eixoY, tufo.giro);
      escala.set(tufo.raio * 10, tufo.altura, tufo.raio * 10);
      matriz.compose(posicao, quaternio, escala);
      grama.setMatrixAt(i, matriz);
    }
    grama.instanceMatrix.needsUpdate = true;
    vegetacao.add(grama);

    // POIs: disco no chão, levemente acima para não competir com o terreno.
    const geometriaPoi = new THREE.CircleGeometry(1, 12);
    geometriaPoi.rotateX(-Math.PI / 2);
    const pois = criarInstanciado(
      geometriaPoi,
      new THREE.MeshLambertMaterial({ color: COR_POI, transparent: true, opacity: 0.75 }),
      dados.pois.length,
      'pois',
    );
    for (let i = 0; i < dados.pois.length; i++) {
      const poi = dados.pois[i];
      const yBase = nivelDoPonto(mapa, poi.x, poi.z) * UNIDADE_POR_NIVEL;
      posicao.set(poi.x - origemX - centroX, yBase + 0.01, poi.z - origemZ - centroZ);
      quaternio.identity();
      escala.set(poi.raio, poi.raio, poi.raio);
      matriz.compose(posicao, quaternio, escala);
      pois.setMatrixAt(i, matriz);
    }
    pois.instanceMatrix.needsUpdate = true;
    vegetacao.add(pois);
  }

  function atualizar(novo: MapaGerado): void {
    descartar();

    const textura = construirTextura(novo);
    const material = new THREE.MeshLambertMaterial({ map: textura });
    terreno = new THREE.Mesh(construirGeometria(novo), material);
    terreno.name = 'terreno';
    grupo.add(terreno);

    const geometriaMar = new THREE.PlaneGeometry(
      LARGURA_JANELA,
      ALTURA_JANELA,
    );
    geometriaMar.rotateX(-Math.PI / 2);
    const materialMar = new THREE.MeshBasicMaterial({
      map: construirTexturaMar(novo),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    mar = new THREE.Mesh(geometriaMar, materialMar);
    mar.position.y = ALTURA_MAR;
    mar.name = 'mar';
    grupo.add(mar);

    montarVegetacao(novo);
  }

  function resize(): void {
    const largura = Math.max(1, canvas.clientWidth);
    const altura = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(largura, altura, false);
    camera.aspect = largura / altura;
    camera.updateProjectionMatrix();
  }

  function render(): void {
    controls?.update();
    renderer.render(scene, camera);
  }

  function dispose(): void {
    descartar();
    controls?.dispose();
    renderer.dispose();
  }

  resize();
  atualizar(mapa);

  return { scene, camera, atualizar, render, resize, dispose };
}
