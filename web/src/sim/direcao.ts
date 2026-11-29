import { type Vec2, length } from './vec';

export const SETORES = [
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
  'north',
  'north-east',
] as const;

export type Setor = (typeof SETORES)[number];

export function setor(olhar: Vec2): Setor {
  if (!Number.isFinite(olhar.x) || !Number.isFinite(olhar.y) || length(olhar) < 0.001) return 'south';
  const graus = ((Math.atan2(olhar.y, olhar.x) * 180) / Math.PI + 360) % 360;
  const i = Math.floor((graus + 22.5) / 45) % 8;
  return SETORES[i];
}

export function indice(direcao: string): number {
  return SETORES.indexOf(direcao as Setor);
}
