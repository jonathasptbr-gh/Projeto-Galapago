/** Prévia T1: não é material final do jogo (sem height blend, flora ou regra). */
import * as THREE from 'three';
import type { ChunkRelevo } from './sim/mapa/relevo_chunk';
import { indiceNivel } from './sim/niveis';
import { NIVEL_MAR_RELEVO } from './sim/mapa/relevo';

export type ModoRelevo = 'biomas' | 'altura' | 'inclinacao';
const PALETA = [[232, 217, 168], [138, 138, 146], [47, 107, 58], [127, 184, 74]];

export function corRelevo(c: ChunkRelevo, i: number, modo: ModoRelevo): [number, number, number] {
  const lado = c.campo.largura * c.campo.resolucao + 1;
  const h = c.campo.base[indiceNivel(c.campo, i % lado, Math.floor(i / lado))];
  if (h < NIVEL_MAR_RELEVO) return [29, 78, 107];
  if (modo === 'altura') {
    const t = Math.max(0, Math.min(1, (h - NIVEL_MAR_RELEVO) / (12 - NIVEL_MAR_RELEVO)));
    return [50 + 205 * t, 140 + 60 * t, 70 + 130 * t];
  }
  if (modo === 'inclinacao') {
    const j = i * 3;
    const t = Math.min(1, Math.atan2(Math.hypot(c.normais[j], c.normais[j + 2]), c.normais[j + 1]) * 180 / Math.PI / 45);
    return [50 + 205 * t, 200 - 150 * t, 60];
  }
  const cor: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 4; k++) for (let canal = 0; canal < 3; canal++) cor[canal] += PALETA[k][canal] * c.pesos[i * 4 + k] / 255;
  return cor;
}

/** Triângulos NW–SE exatamente como alturaEm, índices com normal para cima. */
export function geometriaRelevo(c: ChunkRelevo, modo: ModoRelevo = 'biomas'): THREE.BufferGeometry {
  const r = c.campo.resolucao, nx = c.campo.largura * r, nz = c.campo.altura * r, lado = nx + 1;
  const pos = new Float32Array(lado * (nz + 1) * 3), cores = new Float32Array(pos.length);
  const indices = new Uint32Array(nx * nz * 6), cor = new THREE.Color();
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const i = z * lado + x;
    pos.set([x / r, c.campo.base[indiceNivel(c.campo, x, z)], z / r], i * 3);
    const rgb = corRelevo(c, i, modo);
    cor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
    cores.set([cor.r, cor.g, cor.b], i * 3);
    if (x < nx && z < nz) {
      const a = i, b = i + 1, s = i + lado, d = s + 1;
      indices.set([a, d, b, a, s, d], (z * nx + x) * 6);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(c.normais, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  geo.setAttribute('pesosBioma', new THREE.BufferAttribute(c.pesos, 4, true));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}
