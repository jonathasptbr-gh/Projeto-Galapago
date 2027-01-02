/**
 * O PESO SENTIDO (docs/guias/forca.md): o que uma coisa comprida pesa a quem a pega ou empurra num ponto dela, com a outra ponta
 * apoiada no chão. No centro de massa, tudo; para a ponta, cada vez menos, até perto da metade. Lógica pura.
 */
import { clamp } from './rng';

/** `kg` de uma coisa de comprimento `L`, com o centro de massa a `centro` da raiz, pega a `s` da raiz (m). Sem comprimento, pesa inteira. */
export function pesoSentido(kg: number, L: number, centro: number, s: number): number {
  if (!(L > 0)) return kg;
  const c = clamp(centro, L * 0.05, L * 0.95), onde = clamp(s, 0, L);
  return onde >= c ? (kg * c) / onde : (kg * (L - c)) / (L - onde);
}

/** Onde fica o centro de massa de um fuste (m da raiz), pelos pedaços dele: o lugar ao longo do eixo e o raio de cada ponto, reto entre dois. */
export function centroDeMassa(pedacos: readonly (readonly (readonly [x: number, y: number, z: number, raio: number])[])[]): number {
  let massa = 0, momento = 0;
  for (const p of pedacos) for (let i = 1; i < p.length; i++) {
    const [x0, , , r0] = p[i - 1], [x1, , , r1] = p[i], x = (x0 + x1) / 2, r = (r0 + r1) / 2, dx = (x1 - x0) / 6;
    massa += dx * (r0 * r0 + 4 * r * r + r1 * r1);
    momento += dx * (x0 * r0 * r0 + 4 * x * r * r + x1 * r1 * r1);
  }
  return massa > 0 ? momento / massa : 0;
}
