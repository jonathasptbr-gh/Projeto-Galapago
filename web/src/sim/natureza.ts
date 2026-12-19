/**
 * Escala e canto do mapa de base (`X0`, `Z0`, `LARGURA`, `ALTURA`, a altura de
 * um nível) e a mata fixa do antigo mapa NATUREZA (`arvores`), que as
 * partículas usam como lista inicial de copas até a janela entregar a dela.
 */

import { Rng } from './rng';
import { type Vec2, type Vec2i, distance } from './vec';
import type { Vec3 } from './vec3';

export const SEMENTE = 20261126;
export const X0 = -23;
export const Z0 = -39;
export const LARGURA = 46;
export const ALTURA = 62;
export const NIVEL_CHAO = 1;
export const ALTURA_NIVEL = 0.4;
export const CLAREIRA: Vec3 = { x: -12, y: 0, z: 6 };
export const RAIO_CLAREIRA = 1.7;
export const INICIO: Vec2 = { x: 0, y: -3.5 };
export const ESPECIES = ['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro'] as const;
export const VARIANTES: Record<string, number> = {
  mata: 2,
  tilia: 2,
  betula: 1,
  arvoreta: 1,
  salgueiro: 1,
};
export const MARGEM_ESPECIE = 5.5;
export const RAIO_ARVORETA = 9.5;
export const FAIXA_TRILHA = 3.6;

export type Especie = (typeof ESPECIES)[number];

export interface Arvore {
  x: number;
  z: number;
  yaw: number;
  escala: number;
  especie?: Especie;
  variante?: number;
  altura?: number;
  largura?: number;
  inclinacao?: number;
  direcao?: number;
  tom?: number;
  matiz?: number;
}

export function rioX(z: number): number {
  return 1.65 * Math.sin(z * 0.19) + 1.05 * Math.sin(z * 0.38 + 0.5) + 0.7;
}

export function larguraRio(z: number): number {
  return 1.18 + 0.22 * Math.sin(z * 0.27 + 0.8);
}

export function trilhaX(z: number): number {
  return rioX(z) - 3.05 - Math.sin(z * 0.24) * 0.55;
}

export function clareira(x: number, z: number): boolean {
  return Math.hypot(x - CLAREIRA.x, z - CLAREIRA.z) < RAIO_CLAREIRA;
}

function celulaLocal(x: number, z: number): Vec2i {
  return { x: Math.floor(x - X0), y: Math.floor(z - Z0) };
}

function naMargemDoRio(x: number, z: number): boolean {
  return Math.abs(x - rioX(z)) - larguraRio(z) < MARGEM_ESPECIE;
}

function pertoDaClareira(x: number, z: number): boolean {
  return Math.hypot(x - CLAREIRA.x, z - CLAREIRA.z) < RAIO_ARVORETA;
}

function naBordaDaTrilha(x: number, z: number): boolean {
  return Math.abs(x - trilhaX(z)) < FAIXA_TRILHA;
}

function inicioLocal(): Vec2 {
  return { x: trilhaX(INICIO.y), y: INICIO.y };
}

function livreParaArvore(x: number, z: number): boolean {
  if (Math.abs(x - rioX(z)) < 3.25 || Math.abs(x - trilhaX(z)) < 1.25) return false;
  const ini = inicioLocal();
  if (clareira(x, z) || distance({ x, y: z }, ini) < 2) return false;
  const c = celulaLocal(x, z);
  return c.x >= 0 && c.y >= 0 && c.x < LARGURA && c.y < ALTURA;
}

export function arvores(semente: number = SEMENTE): Arvore[] {
  const r = new Rng(semente);
  const out: Arvore[] = [];
  for (let iz = 0; iz < 11; iz++) {
    for (let ix = 0; ix < 9; ix++) {
      const x = -21 + ix * 5.1 + r.range(-1.6, 1.6);
      const z = -36 + iz * 5.2 + r.range(-1.8, 1.8);
      const yaw = r.range(0, Math.PI * 2);
      const escala = r.range(0.78, 1.2);
      if (livreParaArvore(x, z)) out.push({ x, z, yaw, escala });
    }
  }
  for (const extra of [
    [-6.2, 4.4, 1.5, 1.06],
    [5.5, -1.5, 2.3, 1.0],
  ]) {
    if (livreParaArvore(extra[0], extra[1])) {
      out.push({ x: extra[0], z: extra[1], yaw: extra[2], escala: extra[3] });
    }
  }
  const r2 = new Rng(semente + 771);
  for (const a of out) {
    let e: Especie = 'mata';
    if (naMargemDoRio(a.x, a.z) && r2.next() < 0.7) e = 'salgueiro';
    else if (pertoDaClareira(a.x, a.z) && r2.next() < 0.55) e = 'arvoreta';
    else if (naBordaDaTrilha(a.x, a.z) && r2.next() < 0.45) e = 'arvoreta';
    else {
      const sorte = r2.next();
      if (sorte < 0.1) e = 'betula';
      else if (sorte < 0.3) e = 'tilia';
    }
    a.especie = e;
    const nv = VARIANTES[e];
    a.variante = nv > 1 ? r2.int(0, nv - 1) : 0;
    a.altura = r2.range(0.85, 1.25);
    a.largura = r2.range(0.88, 1.15);
    a.inclinacao = r2.range(0, 0.09);
    a.direcao = r2.range(0, Math.PI * 2);
    a.tom = r2.range(0.86, 1.14);
    a.matiz = r2.range(-0.04, 0.04);
  }
  return out;
}
