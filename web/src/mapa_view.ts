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
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { indicePesoJanela, type MapaGerado } from './sim/mapa/janela';

export interface CenaTerreno {
  atualizar(mapa: MapaGerado): void;
  render(): void;
  resize(): void;
  dispose(): void;
}

/** Unidades por nível de jogo (a terra começa em 1 → 0,4). */
const UNIDADE_POR_NIVEL = 0.4;
const ALTURA_MAR = 0.28;
const COR_MAR = 0x2f6f9f;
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

export function criarCenaTerreno(canvas: HTMLCanvasElement, mapa: MapaGerado): CenaTerreno {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COR_CEU);
  scene.fog = FOG;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  camera.position.set(32, 38, 48);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 15;
  controls.maxDistance = 150;
  controls.maxPolarAngle = 1.45;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.2));
  const sol = new THREE.DirectionalLight(0xfff0cf, 2.0);
  sol.position.set(30, 50, 20);
  scene.add(sol);

  const grupo = new THREE.Group();
  scene.add(grupo);

  let terreno: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null = null;
  let mar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial> | null = null;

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
    const materialMar = new THREE.MeshLambertMaterial({
      color: COR_MAR,
      transparent: true,
      opacity: 0.85,
    });
    mar = new THREE.Mesh(geometriaMar, materialMar);
    mar.position.y = ALTURA_MAR;
    mar.name = 'mar';
    grupo.add(mar);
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
    controls.update();
    renderer.render(scene, camera);
  }

  function dispose(): void {
    descartar();
    controls.dispose();
    renderer.dispose();
  }

  resize();
  atualizar(mapa);

  return { atualizar, render, resize, dispose };
}
