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

/** O rumo a menos disto (rad) da vara não tem lado mais perto: fica o em que o corpo já está. E o escolhido só se troca se o rumo passa isto (rad) para o outro. */
const SEM_LADO = 0.2, TROCA_DE_LADO = 0.5;
/** Recua quando chega a isto (rad) da beira, e volta a só se virar a isto; emperrado por tanto (s), tenta de outro jeito; com o rumo virado mais que isto (rad), tudo de novo. */
const NA_BEIRA = 0.1, LONGE_DA_BEIRA = 0.6, EMPERRA_S = 0.25, OUTRO_RUMO = 0.5;
/**
 * A manobra de quem arrasta e quer ir para onde a própria vara está: o corpo encosta de um lado dela e recua por ali, e a vara gira até o
 * rumo sair de baixo dela. O lado, uma vez escolhido, fica. Emperrado, tenta o outro; depois, o rumo pedido mesmo; e então para quieto.
 */
export class Manobra {
  private lado = 0;
  private recua = false;
  private emperrouS = 0;
  private readonly tentou = new Set<number>();
  private de: Vec2 | null = null;

  parar(): void {
    this.lado = this.emperrouS = 0;
    this.recua = false;
    this.tentou.clear();
    this.de = null;
  }
  /** Para onde olhar, e como ir. `null`: o rumo está livre, e não há o que manobrar. `quer`: para onde olharia se pudesse. */
  passo(olha: Vec2, quer: Vec2, atras: Vec2, folga: number): { readonly olha: Vec2; readonly como: 'vira' | 'recua' | 'rumo' | 'quieto' } | null {
    // Contados do rumo em que o corpo estaria em cima da vara.
    const nela = Math.atan2(-atras.y, -atras.x), de = (v: Vec2): number => Math.atan2(v.y * -atras.x + v.x * atras.y, -(v.x * atras.x + v.y * atras.y)), a = de(olha), q = de(quer);
    if (Math.abs(q) >= folga) {
      this.parar();
      return null;
    }
    if (!this.de || this.de.x * quer.x + this.de.y * quer.y < Math.cos(OUTRO_RUMO)) {
      this.de = quer;
      this.tentou.clear();
    }
    if (!this.lado || q * this.lado < -TROCA_DE_LADO) this.lado = Math.sign(Math.abs(q) > SEM_LADO ? q : a) || 1;
    if (this.tentou.has(this.lado)) this.lado = -this.lado;
    const beira = (lado: number): Vec2 => ({ x: Math.cos(nela + lado * folga), y: Math.sin(nela + lado * folga) });
    if (this.tentou.has(this.lado)) return { olha: beira(Math.sign(a) || 1), como: this.tentou.has(0) ? 'quieto' : 'rumo' };
    const falta = Math.abs(a - this.lado * folga);
    this.recua = a * this.lado > 0 && falta < (this.recua ? LONGE_DA_BEIRA : NA_BEIRA);
    return { olha: beira(this.lado), como: this.recua ? 'recua' : 'vira' };
  }
  /** O passo que ela mandou saiu? */
  saiu(sim: boolean, dt: number): void {
    this.emperrouS = sim ? 0 : this.emperrouS + dt;
    if (this.emperrouS < EMPERRA_S) return;
    this.emperrouS = 0;
    this.recua = false;
    this.tentou.add(this.tentou.has(this.lado) ? 0 : this.lado);
  }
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
