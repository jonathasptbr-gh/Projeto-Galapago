import * as THREE from 'three';
import { smoothstep } from './sim/rng';

/**
 * O que as malhas do cenário vivo dividem (`cenario_vivo_view`, `rasteira_view`, `formas_cena_view`): a malha de instâncias com
 * teto, o brilho por instância, os pontos e os desenhos em código. Só funções; nenhuma guarda estado.
 */

/** Uma malha de `max` instâncias, sem sombra e sem recorte pela esfera, vazia. */
export function instancias(geo: THREE.BufferGeometry, max: number, nome: string, lado: THREE.Side = THREE.FrontSide): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: lado }), max);
  im.name = nome;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  im.frustumCulled = false;
  im.castShadow = false;
  im.receiveShadow = false;
  im.count = 0;
  return im;
}


/** Emissão leve por instância: `brilho` × a própria cor (0 = só a luz da cena). */
function comBrilho(mat: THREE.MeshLambertMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float brilho;\nvarying float vBrilho;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrilho = brilho;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrilho;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBrilho;');
  };
  mat.customProgramCacheKey = () => 'cenario-brilho';
}

/** Liga o brilho por instância na malha e devolve o atributo dele. */
export function comAtributoBrilho(im: THREE.InstancedMesh, max: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
  a.setUsage(THREE.DynamicDrawUsage);
  im.geometry.setAttribute('brilho', a);
  comBrilho(im.material as THREE.MeshLambertMaterial);
  return a;
}

/** Os pontos de uma chamada, com teto: posição e cor por vértice. */
export interface PontosDaCena { pos: Float32Array; cor: Float32Array; geo: THREE.BufferGeometry; obj: THREE.Points }
export function novosPontos(max: number, nome: string, mat: THREE.PointsMaterial): PontosDaCena {
  const pos = new Float32Array(max * 3), cor = new Float32Array(max * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(cor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const obj = new THREE.Points(geo, mat);
  obj.name = nome;
  obj.frustumCulled = false;
  return { pos, cor, geo, obj };
}


/** Textura de dados pequena, com mipmap (de longe o desenho vira a média). */
export function texturaDeDados(px: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * O disco do vagalume: `n`×`n` RGBA, alfa 1 no meio caindo suave a 0 na
 * borda; a cor vai do `miolo` (claro) no centro ao `halo` (saturado) na
 * metade. O pisca vem do vértice (cinza); o modo aditivo soma pelo alfa.
 */
export function pixelsDiscoSuave(n: number, miolo = 0xffffff, halo = 0xffffff): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  // Bytes sRGB direto do hex (a textura é sRGB; `THREE.Color` linearizaria).
  const rgb = (h: number): { r: number; g: number; b: number } => ({ r: ((h >> 16) & 255) / 255, g: ((h >> 8) & 255) / 255, b: (h & 255) / 255 });
  const cm = rgb(miolo), ch = rgb(halo);
  const r = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      const a = 1 - smoothstep(0.2, 1, d);
      const k = smoothstep(0.15, 0.55, d);
      const i = (y * n + x) * 4;
      px[i] = Math.round((cm.r + (ch.r - cm.r) * k) * 255);
      px[i + 1] = Math.round((cm.g + (ch.g - cm.g) * k) * 255);
      px[i + 2] = Math.round((cm.b + (ch.b - cm.b) * k) * 255);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

/**
 * Pinta `n`×`n` canais com 4×4 amostras por pixel (borda sem serrilhado e
 * mipmap justo de longe). `f(u, v)` devolve [r, g, b, a] em 0–1.
 */
function pintarAmostrado(px: Uint8Array, larguraPx: number, x0: number, n: number, f: (u: number, v: number) => [number, number, number, number]): void {
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const s = [0, 0, 0, 0];
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const r = f((x + (i + 0.5) / 4) / n, (y + (j + 0.5) / 4) / n);
          for (let k = 0; k < 4; k++) s[k] += r[k];
        }
      }
      const o = (y * larguraPx + x0 + x) * 4;
      for (let k = 0; k < 4; k++) px[o + k] = Math.round((s[k] / 16) * 255);
    }
  }
}

/**
 * R17 — o atlas das asas, `2n`×`n` RGBA (linha 0 = `v` 0): à esquerda a da
 * borboleta, à direita a da libélula. Na asa, `u` vai de trás (0) à frente
 * (1) do corpo e `v` da ponta (0) à raiz (1). Canais: r = peso da 2ª cor,
 * g = tinta preta, a = recorte (`discard` abaixo de 0,5).
 * - borboleta: asa da frente maior e a de trás arredondada; a de trás na 2ª
 *   cor, a borda larga e uma mancha na da frente em preto;
 * - libélula: comprida e clara, mais estreita na raiz, a nervura da frente e
 *   a manchinha escura perto da ponta (o pterostigma).
 */
export function pixelsAtlasAsas(n: number): Uint8Array {
  const px = new Uint8Array(2 * n * n * 4);
  const elipse = (u: number, t: number, cx: number, cy: number, rx: number, ry: number): number =>
    1 - ((u - cx) / rx) ** 2 - ((t - cy) / ry) ** 2;
  pintarAmostrado(px, 2 * n, 0, n, (u, v) => {
    const t = 1 - v;
    const frente = elipse(u, t, 0.6, 0.5, 0.38, 0.48);
    const tras = elipse(u, t, 0.3, 0.36, 0.29, 0.35);
    const dentro = Math.max(frente, tras);
    if (dentro <= 0) return [0, 0, 0, 0];
    // A borda preta só na parte de fora (perto do corpo a asa fica limpa).
    const borda = dentro < 0.42 && t > 0.3 ? 1 : 0;
    const mancha = Math.hypot(u - 0.66, t - 0.56) < 0.085 ? 1 : 0;
    const segunda = tras > frente ? 1 : 0;
    return [segunda, Math.max(borda, mancha), 0, 1];
  });
  pintarAmostrado(px, 2 * n, n, n, (u, v) => {
    const t = 1 - v;
    const meia = 0.5 * (0.5 + 0.5 * Math.min(1, t * 3));
    if (1 - ((u - 0.5) / meia) ** 2 - ((t - 0.5) / 0.5) ** 2 <= 0) return [0, 0, 0, 0];
    const estigma = t > 0.8 && t < 0.9 && u > 0.55 ? 0.9 : 0;
    const nervura = u > 0.5 + meia * 0.72 ? 0.35 : 0;
    return [0, Math.max(estigma, nervura), 0, 1];
  });
  return px;
}

/**
 * R17 — o cartão da flor de perto, `n`×`n` RGBA: cinco pétalas redondas em
 * volta do miolo. r = peso do miolo, g = sombreado (multiplica a cor: mais
 * escuro entre as pétalas e em volta do miolo), a = recorte. O sombreado
 * segue fora das pétalas: preto ali, o filtro as contornaria.
 */
export function pixelsCartaoFlor(n: number): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  pintarAmostrado(px, n, 0, n, (u, v) => {
    const qx = u * 2 - 1, qy = v * 2 - 1;
    const r = Math.hypot(qx, qy);
    const petala = Math.pow(Math.abs(Math.cos(2.5 * Math.atan2(qy, qx))), 0.6);
    const miolo = 1 - smoothstep(0.24, 0.3, r);
    const sombra = (0.72 + 0.28 * petala) * (0.85 + 0.15 * smoothstep(0.3, 0.5, r));
    return [miolo, miolo > 0.5 ? 1 : sombra, 0, r > 0.6 + 0.38 * petala ? 0 : 1];
  });
  return px;
}

