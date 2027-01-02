/**
 * O REBOQUE (docs/guias/golpes.md): a vara pega fora do centro, com a outra ponta no chão. A ponta do chão só anda pela linha da
 * vara, para a boca ou para longe dela, e nunca de lado; quem a segura é que se acomoda. Lógica pura, em metros.
 */
import { clamp } from './rng';
import type { Vara } from './tronco_levado';
import type { Vec2 } from './vec';

/**
 * A boca, que segura a vara a `s` (m) da raiz e a `o` para o lado do eixo, foi a `boca`. `chao`: onde, da raiz, fica a ponta do chão.
 * `null`: a boca está em cima dela, e não há para onde a vara aponte.
 */
export function rebocar(v: Vara, s: number, o: number, chao: number, boca: { x: number; z: number }): Vara | null {
  const pra = chao > s ? 1 : -1, gx = v.x + v.dx * chao, gz = v.z + v.dz * chao, wx = boca.x - gx, wz = boca.z - gz, x2 = wx * wx + wz * wz - o * o;
  if (x2 < 1e-6) return null;
  // Do chão ao eixo diante da boca: o que passa do comprimento é o que a ponta anda, e só por aí.
  const x = Math.sqrt(x2), lado = -pra * o, d2 = wx * wx + wz * wz, ax = (wx * x + wz * lado) / d2, az = (wz * x - wx * lado) / d2, anda = x - Math.abs(chao - s), dx = -pra * ax, dz = -pra * az;
  return { x: gx + ax * anda - dx * chao, z: gz + az * anda - dz * chao, dx, dz, L: v.L };
}

/** O menor leque (rad) que cobre dois: o de meio `a`, aberto `abreA` para cada lado, e o de meio `b`. */
export function lequeDosDois(a: number, abreA: number, b: number, abreB: number): { meio: number; abre: number } {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)), de = Math.min(-abreA, d - abreB), ate = Math.max(abreA, d + abreB);
  return { meio: a + (de + ate) / 2, abre: (ate - de) / 2 };
}

/**
 * Arrastando, quem olha para `olha` e quer olhar para `quer` tem a vara no caminho? Ou o rumo cai rente a ela (a menos de `folga`), ou, até
 * `passa` da beira em que ele fica, do outro lado dela, aonde só chegaria dando quase a volta toda. Recuando para onde já está de costas, a vara gira e o libera.
 */
export function varaNoCaminho(olha: Vec2, quer: Vec2, atras: Vec2, folga: number, passa: number): boolean {
  const lado = (v: Vec2): number => Math.atan2(v.x * atras.y - v.y * atras.x, -(v.x * atras.x + v.y * atras.y)), a = lado(olha), q = lado(quer);
  return Math.abs(q) < (a * q < 0 ? passa - folga : folga) && Math.abs(q - a) < Math.PI;
}

/**
 * Quem olha para `olha` e quer olhar para `quer` (unitários), virando no máximo `mais` (rad) agora. `atras`: para onde vai da boca a vara
 * que segura; o corpo, que fica atrás da boca, não passa por cima dela: dá a volta pelo outro lado, a `folga` (rad) ou mais dela.
 * `espera`: se o caminho mais curto passa por ela, fica encostado deste lado, até ela se alinhar. De cima dela, sai a até `sai` (rad) por vez.
 */
export function virarSemCruzar(olha: Vec2, quer: Vec2, mais: number, atras: Vec2 | null, folga: number, sai: number, espera = false): Vec2 {
  const era = Math.atan2(olha.y, olha.x), vai = Math.atan2(quer.y, quer.x), volta = 2 * Math.PI, de = (a: number, b: number): number => (((a - b) % volta) + volta) % volta;
  let gira: number, limite = mais;
  if (atras) {
    // Contados do rumo em que o corpo estaria em cima da vara.
    const nela = Math.atan2(-atras.y, -atras.x), a = de(era, nela), q = de(vai, nela), beira = (b: number): number => (b < Math.PI ? folga : volta - folga);
    const cruza = espera && Math.abs(q - a) > Math.PI;
    gira = (cruza ? beira(a) : q < folga || q > volta - folga ? beira(espera ? a : q) : q) - a;
    if (a < folga || a > volta - folga) limite = Math.max(mais, sai);
  } else gira = ((de(vai, era) + Math.PI) % volta) - Math.PI;
  const r = era + clamp(gira, -limite, limite);
  return { x: Math.cos(r), y: Math.sin(r) };
}
