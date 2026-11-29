import { Rng, clamp, fbm2, smoothstep } from './rng';

export const WORLD = {
  size: 96,
  half: 48,
  seed: 20261129,
  water: 0,
  start: { x: -3, z: 4 },
} as const;

export type SpotKind = 'pine' | 'round' | 'palm';

export interface Spot {
  x: number;
  z: number;
  scale: number;
  yaw: number;
  tint: number;
  kind?: SpotKind;
}

/** Altura do terreno (unidades). Abaixo de WORLD.water é água. */
export function heightAt(x: number, z: number, seed: number = WORLD.seed): number {
  const r = Math.hypot(x, z) / 46;
  const island = 1 - smoothstep(0.42, 1.0, r);
  const n = fbm2(x * 0.042 + 13.7, z * 0.042 - 7.1, seed, 4);
  const ridge = 1 - Math.abs(n * 2 - 1);
  let h = (0.55 + n * 2.3 + ridge * 0.85) * island - 2.4 * (1 - island);

  // rio serpenteando de norte a sul
  const river = Math.sin(z * 0.095) * 7 + Math.sin(z * 0.032 + 1.7) * 3;
  const dRiver = Math.abs(x - river);
  const riverW = 2.1 + Math.sin(z * 0.21) * 0.35;
  const carve = 1 - smoothstep(riverW * 0.35, riverW, dRiver);
  h = h * (1 - carve) + -0.85 * carve;

  // lagoa no oeste
  const lake = Math.hypot(x + 15, z - 9);
  const lakeMask = 1 - smoothstep(2.5, 8.5, lake);
  h = h * (1 - lakeMask * 0.9) + -1.0 * (lakeMask * 0.9);

  // praia rasa na borda
  h += 0.12 * (1 - island);
  return h;
}

export function isWater(x: number, z: number, seed: number = WORLD.seed): boolean {
  return heightAt(x, z, seed) < WORLD.water;
}

export function slopeAt(x: number, z: number, seed: number = WORLD.seed): number {
  const e = 0.6;
  const dx = heightAt(x + e, z, seed) - heightAt(x - e, z, seed);
  const dz = heightAt(x, z + e, seed) - heightAt(x, z - e, seed);
  return Math.hypot(dx, dz) / (2 * e);
}

/** Posição inicial segura: terra firme perto do centro. */
export function startPoint(seed: number = WORLD.seed): { x: number; z: number } {
  for (let ring = 0; ring < 12; ring++) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = WORLD.start.x + Math.cos(a) * ring * 0.8;
      const z = WORLD.start.z + Math.sin(a) * ring * 0.8;
      if (!isWater(x, z, seed) && heightAt(x, z, seed) > 0.25) return { x, z };
    }
  }
  return { ...WORLD.start };
}

export function treeSpots(seed: number = WORLD.seed): Spot[] {
  const rng = new Rng(seed + 11);
  const out: Spot[] = [];
  const step = 3.5;
  for (let z = -40; z <= 40; z += step) {
    for (let x = -40; x <= 40; x += step) {
      const px = x + rng.range(-1.8, 1.8);
      const pz = z + rng.range(-1.8, 1.8);
      const h = heightAt(px, pz, seed);
      if (h < 0.45 || h > 4.6) continue;
      if (isWater(px, pz, seed)) continue;
      if (slopeAt(px, pz, seed) > 1.05) continue;
      const river = Math.sin(pz * 0.095) * 7 + Math.sin(pz * 0.032 + 1.7) * 3;
      if (Math.abs(px - river) < 3.2) continue;
      const n = fbm2(px * 0.11, pz * 0.11, seed + 5, 3);
      if (n < 0.28) continue;
      const kind: SpotKind = n > 0.72 ? 'pine' : n > 0.45 ? 'round' : 'palm';
      out.push({
        x: px,
        z: pz,
        scale: rng.range(0.7, 1.35),
        yaw: rng.range(0, Math.PI * 2),
        tint: rng.range(0.82, 1.12),
        kind,
      });
    }
  }
  return out;
}

export function rockSpots(seed: number = WORLD.seed): Spot[] {
  const rng = new Rng(seed + 23);
  const out: Spot[] = [];
  for (let i = 0; i < 130; i++) {
    const x = rng.range(-38, 38);
    const z = rng.range(-38, 38);
    const h = heightAt(x, z, seed);
    if (h < 0.15 || isWater(x, z, seed)) continue;
    out.push({ x, z, scale: rng.range(0.25, 0.9), yaw: rng.range(0, Math.PI * 2), tint: rng.range(0.75, 1.05) });
  }
  return out;
}

export function grassSpots(seed: number = WORLD.seed): Spot[] {
  const rng = new Rng(seed + 37);
  const out: Spot[] = [];
  for (let i = 0; i < 900; i++) {
    const x = rng.range(-39, 39);
    const z = rng.range(-39, 39);
    const h = heightAt(x, z, seed);
    if (h < 0.2 || isWater(x, z, seed)) continue;
    if (slopeAt(x, z, seed) > 1.4) continue;
    out.push({ x, z, scale: rng.range(0.5, 1.1), yaw: rng.range(0, Math.PI * 2), tint: rng.range(0.8, 1.15) });
  }
  return out;
}

/** Mantém um ponto fora da água, empurrando para o centro se preciso. */
export function dryPoint(x: number, z: number, seed: number = WORLD.seed): { x: number; z: number } {
  let px = clamp(x, -44, 44);
  let pz = clamp(z, -44, 44);
  for (let i = 0; i < 24 && isWater(px, pz, seed); i++) {
    px *= 0.94;
    pz *= 0.94;
  }
  return { x: px, z: pz };
}
