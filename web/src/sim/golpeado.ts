/**
 * QUEM LEVOU O GOLPE (docs/guias/golpes.md): o bicho cai, fica zonzo, levanta e só então foge; ou vai na boca de quem o
 * segurou até ser solto. Ninguém morre. Aqui mora o tombo, igual para todos; para onde cada um foge, a espécie diz. Metros de mundo.
 */
import DADOS from '../../../dados/golpes.json';
import type { AlvoDeGolpe } from './alvos';
import { MOLHADO } from './agua_editada';
import type { Vec2 } from './vec';

export interface DefsBicho {
  readonly kg: number;
  readonly raio_m: number;
  /** Ninguém o segura na boca. */
  readonly escorrega?: boolean;
  /** Como sai dali ao levantar. */
  readonly foge: 'voa' | 'nada' | 'agua' | 'toca' | 'arvore';
}
/** Quem não está nos dados é pequeno demais para se ver cair. */
export const defsDoBicho = (esp: string): DefsBicho | null => (DADOS.bichos as unknown as Readonly<Record<string, DefsBicho>>)[esp] ?? null;
const RAIO_MIUDO = 0.2;

export type FaseDoGolpe = 'preso' | 'caindo' | 'zonzo' | 'levanta';
export interface Golpeado {
  fase: FaseDoGolpe;
  /** Há quanto (s) está nesta fase. */
  t: number;
  /** Por onde ele vai (m/s), e quanto está acima do chão (m). */
  vx: number;
  vz: number;
  vy: number;
  alto: number;
  /** Quanto está deitado de lado (0 a 1). */
  tomba: number;
  zonzoS: number;
  /** Acabou de sair da boca de quem estava aqui: dentro de uma parede ou por cima da água, é daqui que ele parte. */
  solto: { x: number; z: number } | null;
  /** `alto` vem da boca que o segura ou o soltou: conta do chão, não de onde ele pousa. */
  daBoca: boolean;
  /** Por onde ele passa enquanto o golpe dura. */
  readonly passa: Passa;
}
/** O que o tombo move. */
export interface Atingido { x: number; z: number; golpe: Golpeado | null }
/** O bicho passa em linha reta de `a` a `b`? */
export type Passa = (ax: number, az: number, bx: number, bz: number) => boolean;
/** Em linha reta, algo barra um bicho do chão (árvore, pedra, tronco caído, parede)? A água não conta. */
export type Barra = Passa;
interface Aguas { prof(x: number, z: number): number; barraNaAgua?(x: number, z: number): boolean }
/** O do chão vai pelo seco, e sai da água em que caiu; o da água, só por ela; o dos dois, por onde não há nada. */
export function passagem(esp: string, m: Aguas, barra: Barra): Passa {
  const foge = defsDoBicho(esp)?.foge;
  if (foge === 'nada') return (_ax, _az, bx, bz) => m.prof(bx, bz) > MOLHADO && !m.barraNaAgua?.(bx, bz);
  return (ax, az, bx, bz) => (foge === 'agua' || m.prof(bx, bz) <= MOLHADO || m.prof(ax, az) > MOLHADO) && !barra(ax, az, bx, bz);
}

const QUEDA_M_S2 = 9.8;
/** Para cima, em partes do empurrão (ele passa por cima do capim, e se vê); o que volta do chão; e em quanto tempo (s) ele para de deslizar (~63 %). */
const JOGA_ALTO = 0.85, QUICA = 0.28, FREIA_S = 0.16;
/** Em quanto tempo (s) ele tomba e se levanta, e o zonzo de quem só foi solto. */
const TOMBA_S = 0.14, LEVANTA_S = 0.28, SOLTO_ZONZO_S = 0.25;

const novo = (fase: FaseDoGolpe, alto: number, passa: Passa): Golpeado => ({ fase, t: 0, vx: 0, vz: 0, vy: 0, alto, tomba: 0, zonzoS: 0, solto: null, daBoca: fase === 'preso', passa });

/** Sai voando no rumo `dir`, a `forca` (m/s), e fica `zonzoS` no chão. */
export function derrubar(b: Atingido, dir: Vec2, forca: number, zonzoS: number, alto: number, passa: Passa): void {
  const g = (b.golpe = { ...novo('caindo', Math.max(alto, 0), passa), tomba: b.golpe?.tomba ?? 0 });
  const l = Math.hypot(dir.x, dir.y) || 1;
  g.vx = (dir.x / l) * forca;
  g.vz = (dir.y / l) * forca;
  g.vy = forca * JOGA_ALTO;
  g.zonzoS = zonzoS;
}
export function prender(b: Atingido, alto: number, passa: Passa): void {
  b.golpe = novo('preso', Math.max(alto, 0), passa);
}
/** Da boca ao chão. `de`: onde está quem o soltou. */
export function soltar(b: Atingido, de: { x: number; z: number }): void {
  if (b.golpe?.fase !== 'preso') return;
  b.golpe = { ...b.golpe, fase: 'caindo', t: 0, vy: 0, zonzoS: SOLTO_ZONZO_S, solto: { x: de.x, z: de.z } };
}

/** Um quadro do tombo. `true`: está de pé, e foge. */
export function passoDoGolpeado(b: Atingido, dt: number): boolean {
  const g = b.golpe;
  if (!g) return true;
  const { passa } = g;
  g.t += dt;
  const ate = g.fase === 'levanta' ? 0 : 1;
  g.tomba += Math.max(-dt / LEVANTA_S, Math.min(dt / TOMBA_S, ate - g.tomba));
  if (g.fase === 'preso') return false;
  if (g.solto) {
    if (!passa(g.solto.x, g.solto.z, b.x, b.z)) ({ x: b.x, z: b.z } = g.solto);
    g.solto = null;
  }
  if (g.fase === 'caindo') {
    const x = b.x + g.vx * dt, z = b.z + g.vz * dt;
    if (passa(b.x, b.z, x, z)) {
      b.x = x;
      b.z = z;
    } else g.vx = g.vz = 0;
    g.vy -= QUEDA_M_S2 * dt;
    g.alto += g.vy * dt;
    if (g.alto > 0) return false;
    g.alto = 0;
    const freia = Math.exp(-dt / FREIA_S);
    g.vx *= freia;
    g.vz *= freia;
    g.vy = g.vy < -1 ? -g.vy * QUICA : 0;
    if (g.vy > 0 || Math.hypot(g.vx, g.vz) > 0.15) return false;
    g.fase = 'zonzo';
    g.t = 0;
  } else if (g.fase === 'zonzo') {
    if (g.t < g.zonzoS) return false;
    g.fase = 'levanta';
    g.t = 0;
  } else if (g.tomba <= 0) {
    b.golpe = null;
    return true;
  }
  return false;
}

/** Os rumos da fuga, do contrário do perigo para os lados (rad). */
const RUMOS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI];
/** Para onde correr do perigo `de`, até `longe` (m), sem nada no caminho; cercado, o mais longe a que se chega. */
export function saidaLivre(b: { x: number; z: number }, de: { x: number; z: number }, longe: number, passa: Passa): { x: number; z: number } {
  const base = Math.atan2(b.z - de.z, b.x - de.x);
  let melhor = { x: b.x, z: b.z }, foi = 0;
  for (const r of RUMOS) {
    const c = Math.cos(base + r), s = Math.sin(base + r);
    let d = 0;
    while (d < longe && passa(b.x + c * d, b.z + s * d, b.x + c * (d + 0.5), b.z + s * (d + 0.5))) d += 0.5;
    if (d <= foi) continue;
    foi = d;
    melhor = { x: b.x + c * d, z: b.z + s * d };
    if (d >= longe) break;
  }
  return melhor;
}

/** O caminho reto até `p` é livre, trecho a trecho? */
export function caminhoLivreAte(b: { x: number; z: number }, p: { x: number; z: number }, passa: Passa): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(p.x - b.x, p.z - b.z) / 0.5)), dx = (p.x - b.x) / n, dz = (p.z - b.z) / n;
  for (let k = 0; k < n; k++) if (!passa(b.x + dx * k, b.z + dz * k, b.x + dx * (k + 1), b.z + dz * (k + 1))) return false;
  return true;
}

/** O que muda de uma espécie a outra quando o golpe chega. */
export interface ReacaoDoBicho {
  /** Ele larga o que fazia: daqui em diante é o tombo que o move. */
  largar(): void;
  /** O pequeno demais para cair: o sopro, a partir de `de`. */
  soprar(de: { x: number; z: number }): void;
  /** O sopro ainda o leva? */
  soprado(): boolean;
  /** Ainda está no mundo? O fogo e a janela o tiram. */
  ha(): boolean;
  readonly passa: Passa;
}
/** O bicho como alvo: um por bicho, feito quando um golpe chega perto dele. */
export class AlvoBicho implements AlvoDeGolpe {
  readonly tipo = 'bicho';
  readonly pos: Vec2 = { x: 0, y: 0 };
  readonly kg: number;
  readonly raio: number;
  readonly segura: boolean;
  readonly miudo: boolean;
  alto = 0;
  constructor(readonly id: string, esp: string, private readonly b: Atingido, private readonly reacao: ReacaoDoBicho) {
    const d = defsDoBicho(esp);
    this.kg = d?.kg ?? 0;
    this.raio = d?.raio_m ?? RAIO_MIUDO;
    this.segura = !!d && !d.escorrega;
    this.miudo = !d;
  }
  get caido(): boolean { return this.b.golpe !== null || this.reacao.soprado(); }
  /** Onde ele está agora. */
  aqui(alto: number): this {
    this.pos.x = this.b.x;
    this.pos.y = this.b.z;
    this.alto = alto;
    return this;
  }
  empurrar(dir: Vec2, forca: number, zonzoS = 0): void {
    if (this.miudo) return this.reacao.soprar({ x: this.b.x - dir.x, z: this.b.z - dir.y });
    this.reacao.largar();
    derrubar(this.b, dir, forca, zonzoS, this.alto, this.reacao.passa);
  }
  prender(): void {
    this.reacao.largar();
    prender(this.b, this.alto, this.reacao.passa);
  }
  levar(boca: { x: number; z: number }, alto: number, quanto: number): boolean {
    const g = this.b.golpe;
    if (g?.fase !== 'preso' || !this.reacao.ha()) return false;
    this.b.x += (boca.x - this.b.x) * quanto;
    this.b.z += (boca.z - this.b.z) * quanto;
    g.alto += (alto - g.alto) * quanto;
    return true;
  }
  soltar(de: { x: number; z: number }): void {
    soltar(this.b, de);
  }
}
