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

/** Dando a volta, o rumo que passa para o lado de onde ele veio só o faz voltar além disto (rad); e a quanto (rad) do fim dela ele chegou. */
const VOLTA_ATRAS = 0.3, CHEGOU = 0.02;
/** Recuando, o rumo se afasta mais que isto (rad) em vez de chegar perto: não rende. */
const NAO_RENDE = 0.2;
/** Com menos que isto (seno) entre o passo e a ponta do chão, a vara mal gira; e o mais (rad) que o passo sai da linha das costas. */
const EM_LINHA = 0.3, TORTO = Math.PI / 4;
/**
 * O que faz quem arrasta de costas quando a vara está entre ele e o rumo. `recua`: vai para onde já está de costas, e ela gira até sair do
 * caminho. `volta`: gira em torno da boca até o outro lado dela. `encostado`: já do lado do rumo, recua rente a ela. As duas primeiras viram
 * para lados opostos: a escolhida vale até acabar ou falhar, senão uma desfaria a outra a cada quadro. Os lados são os rumos das costas (rad),
 * contados da vara, de -PI a PI.
 */
export class Manobra {
  faz: 'recua' | 'volta' | 'encostado' | null = null;
  /** De que lado da vara a volta acaba, onde estava o rumo ao começar, visto de lá, e se, com a vara no caminho, já a deu. */
  private para = 1;
  private era = 0;
  private deu = false;
  /** Recuando, o mais perto da vara (rad) que o rumo do outro lado dela já esteve. */
  private perto = 0;
  /** As costas dele, contadas da vara que vai da boca para `atras`. */
  static lado = (olha: Vec2, atras: Vec2): number => Math.atan2(olha.x * atras.y - olha.y * atras.x, -(olha.x * atras.x + olha.y * atras.y));

  /** Com as costas em `a`, e o rumo em `q`: quanto (rad) lhe falta virar. Ele fica a `folga` ou mais da vara; a mais de `recua` da beira dele, do outro lado, dá a volta. */
  virar(a: number, q: number, folga: number, recua: number, caminho: boolean): number {
    const dele = Math.sign(a) || 1, dentro = Math.abs(q) < folga, cruza = a * q < 0 && Math.abs(q - a) < Math.PI;
    if (this.faz === 'volta') {
      if (q * this.para < this.era - VOLTA_ATRAS) this.faz = null;
      else {
        const fim = this.para * Math.max(folga, q * this.para), falta = dele === this.para ? fim - a : fim - a + dele * 2 * Math.PI;
        if (Math.abs(falta) > CHEGOU) return falta;
        this.faz = dentro ? 'encostado' : null;
        this.perto = Math.PI;
      }
    }
    if (!dentro && !cruza) {
      this.faz = null;
      this.deu = false;
    } else if (!this.faz) {
      if (a * q < 0 && Math.abs(q) > recua - folga) return this.darAVolta(a, q, folga, recua, caminho);
      this.faz = 'recua';
      this.perto = Math.PI;
    }
    if (this.faz === 'recua' || this.faz === 'encostado') {
      const falta = a * q < 0 ? Math.abs(q) : 0;
      // (o caminho que faz a curva leva o rumo embora mais depressa que a vara gira; o comando que gira, não: ele volta a pedir)
      if ((caminho && falta > Math.max(this.perto, NAO_RENDE) + NAO_RENDE) || falta > recua - folga + VOLTA_ATRAS) return this.darAVolta(a, q, folga, recua, caminho);
      this.perto = Math.min(this.perto, falta);
    }
    return this.faz ? dele * folga - a : Math.atan2(Math.sin(q - a), Math.cos(q - a));
  }
  /** Recuando, quanto (rad) o passo entorta para o lado do rumo. `pe`: de que lado do meio da vara está a ponta do chão; puxada em linha com ela, a vara não gira. */
  static torto = (a: number, q: number, pe: number): number => (Math.sin(a - pe) * Math.sign(a) > EM_LINHA ? 0 : clamp(q - a, -TORTO, TORTO));
  /** Recuar não deu: ou o corpo não tem chão, ou a vara não vem (`presa`). Já do lado do rumo, segue encostado, e, se nem assim ela vem, tenta uma vez pelo outro. */
  falhou(a: number, q: number, folga: number, recua: number, caminho: boolean, presa: boolean): number {
    if (!this.deu && (a * q < 0 || (presa && this.faz === 'encostado'))) return this.darAVolta(a, q, folga, recua, caminho);
    this.faz = 'encostado';
    return this.virar(a, q, folga, recua, caminho);
  }
  private darAVolta(a: number, q: number, folga: number, recua: number, caminho: boolean): number {
    this.faz = 'volta';
    this.deu = true;
    this.para = a < 0 ? 1 : -1;
    this.era = Math.min(0, q * this.para);
    return this.virar(a, q, folga, recua, caminho);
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
