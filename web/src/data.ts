import type { Cena } from './types';
import { MAP } from './types';

export { MAP };

export async function loadCena(): Promise<Cena> {
  const url = `${import.meta.env.BASE_URL}data/cena.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`falha ao carregar ${url}: ${res.status}`);
  return (await res.json()) as Cena;
}

/** centro local de uma célula da sim (1 célula = 1 unidade) */
export function cellCenter(cx: number, cz: number): [number, number] {
  return [MAP.X0 + cx + 0.5, MAP.Z0 + cz + 0.5];
}

/** funções puras portadas de sim/natureza.gd */
export function rioX(z: number): number {
  return 1.65 * Math.sin(z * 0.19) + 1.05 * Math.sin(z * 0.38 + 0.5) + 0.7;
}

export function larguraRio(z: number): number {
  return 1.18 + 0.22 * Math.sin(z * 0.27 + 0.8);
}

export function trilhaX(z: number): number {
  return rioX(z) - 3.05 - Math.sin(z * 0.24) * 0.55;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function vau(z: number): number {
  let w = 0;
  for (const zv of [-27.5, -9.5, 9.5]) {
    w = Math.max(w, 1 - smoothstep(0.9 * 0.6, 0.9 + 0.3, Math.abs(z - zv)));
  }
  return w;
}

export function startLocal(cena: Cena): [number, number] {
  const [cx, cz] = cena.mundo.inicio;
  return cellCenter(cx, cz);
}

export function adversaryLocal(cena: Cena): [number, number] {
  const adv = cena.mundo.adversarios[0];
  return cellCenter(adv.celula[0], adv.celula[1]);
}
