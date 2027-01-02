/**
 * QUEM LEVOU O GOLPE (docs/guias/golpes.md): o bicho cai, fica zonzo, levanta e só então foge; ou vai na boca de quem o
 * segurou até ser solto. Ninguém morre. Aqui mora o tombo, igual para todos; para onde cada um foge, a espécie diz. Metros de mundo.
 */
import DADOS from '../../../dados/golpes.json';
import type { AlvoDeGolpe } from './alvos';
import { MOLHADO } from './agua_editada';
import { clamp01 } from './rng';
import { TAU, type Vec2 } from './vec';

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
  /** Quanto virou (rad), em que giro fica no chão e em que giro está de pé outra vez. */
  giro: number;
  deita: number;
  dePe: number;
  /** Jogado, capota no rumo em que vai, em volta deste eixo (unitário, mundo); só solto, deita de lado, em volta do comprimento dele. */
  capota: boolean;
  eixoX: number;
  eixoZ: number;
  /** Com que pressa capota (rad/s). */
  gira: number;
  /** Quanto (m) o capim amassado debaixo dele o sustenta acima do chão. */
  sobre: number;
  /** Com que força (m/s) bateu no chão neste quadro; 0: não bateu. */
  bateu: number;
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
const JOGA_ALTO = 1.05, QUICA = 0.28, FREIA_S = 0.16;
/** O de quem só foi pego ou solto: quanto deita (rad), em quanto tempo (s) deita e se levanta, e o zonzo. */
const DE_LADO = 1.35, TOMBA_S = 0.14, LEVANTA_S = 0.28, SOLTO_ZONZO_S = 0.25;
/** O jogado: dá volta e meia, mais esta parte do tempo do primeiro voo no chão, e para de patas para cima; rola de volta em tanto (s), e de pé cambaleia mais tanto (s) antes de fugir. */
const VOLTA_E_MEIA = 3 * Math.PI, ROLA_NO_CHAO = 1.35, ROLA_DE_VOLTA_S = 0.38, CAMBALEIA_S = 0.6;

const novo = (fase: FaseDoGolpe, alto: number, passa: Passa): Golpeado => ({ fase, t: 0, vx: 0, vz: 0, vy: 0, alto, giro: 0, deita: DE_LADO, dePe: 0, capota: false, eixoX: 1, eixoZ: 0, gira: 0, sobre: 0, bateu: 0, zonzoS: 0, solto: null, daBoca: fase === 'preso', passa });

/** Sai voando no rumo `dir`, a `forca` (m/s), capotando, e fica `zonzoS` de patas para cima. */
export function derrubar(b: Atingido, dir: Vec2, forca: number, zonzoS: number, alto: number, passa: Passa): void {
  const g = (b.golpe = { ...novo('caindo', Math.max(alto, 0), passa), deita: VOLTA_E_MEIA, dePe: VOLTA_E_MEIA + Math.PI, capota: true });
  const l = Math.hypot(dir.x, dir.y) || 1;
  g.eixoX = dir.y / l;
  g.eixoZ = -dir.x / l;
  g.vx = (dir.x / l) * forca;
  g.vz = (dir.y / l) * forca;
  g.vy = forca * JOGA_ALTO;
  g.gira = VOLTA_E_MEIA / (ROLA_NO_CHAO * (2 * g.vy) / QUEDA_M_S2);
  g.zonzoS = zonzoS;
}
/** Quanto ele abre o mato onde está caído (em partes do que abre o lobo), e até que altura (m) ele ainda o toca. */
const CAMA = 2.6, CAMA_ALTO_M = 0.4;
/** A altura (m) do capim comum amassado, a que nem o alto passa, e a pressa (1/s) com que ele sobe e afunda nele. */
const AMASSADO_M = 0.24, AMASSADO_TETO_M = 0.34, AFUNDA = 9;
/** Em que parte do cambaleio ele já pisa firme: o capim se ergue e ele desce ao chão antes de correr. */
const FIRMA = 0.6;
/** De 1, no chão, a 0, firme nas patas outra vez. */
const caido = (g: Golpeado): number => (!g.capota || g.fase === 'preso' ? 0 : g.fase === 'levanta' ? clamp01(1 - (g.t - ROLA_DE_VOLTA_S) / (FIRMA * CAMBALEIA_S)) : 1);
/** Onde está quem um golpe derrubou, quanto abre o mato ali e com que força bateu no chão neste quadro (0: não bateu). */
export type VisitaCaido = (x: number, z: number, largura: number, bateu: number) => void;
/** O mato aberto em volta de quem foi jogado: entra ao chegar ao chão e se fecha quando ele se firma. */
export const camaDe = (g: Golpeado): number => CAMA * Math.max(0, 1 - g.alto / CAMA_ALTO_M) * caido(g);
export function prender(b: Atingido, alto: number, passa: Passa): void {
  const g = b.golpe, n = (b.golpe = novo('preso', Math.max(alto, 0) + (g?.sobre ?? 0), passa));
  // Pego no tombo, vai na boca virado como estava, e dali se levanta pelo lado mais perto; já de pé, como qualquer outro.
  const dePe = g?.capota ? TAU * Math.round(g.giro / TAU) : 0;
  if (g?.capota && g.giro !== dePe) Object.assign(n, { capota: true, giro: g.giro, deita: g.giro, dePe, eixoX: g.eixoX, eixoZ: g.eixoZ });
}
/** Da boca ao chão. `de`: onde está quem o soltou. */
export function soltar(b: Atingido, de: { x: number; z: number }): void {
  if (b.golpe?.fase !== 'preso') return;
  b.golpe = { ...b.golpe, fase: 'caindo', t: 0, vy: 0, zonzoS: SOLTO_ZONZO_S, solto: { x: de.x, z: de.z } };
}

/** Um quadro do tombo. `capim`: quantas vezes o comum é alto o do ponto (0: não há). `true`: está de pé, e foge. */
export function passoDoGolpeado(b: Atingido, dt: number, capim?: (x: number, z: number) => number): boolean {
  const g = b.golpe;
  if (!g) return true;
  const { passa } = g;
  g.t += dt;
  g.bateu = 0;
  const sobre = capim && g.capota ? Math.min(AMASSADO_TETO_M, AMASSADO_M * capim(b.x, b.z)) * caido(g) : 0;
  g.sobre += (sobre - g.sobre) * (1 - Math.exp(-AFUNDA * dt));
  const levanta = g.fase === 'levanta', ate = levanta ? g.dePe : g.deita, ritmo = levanta ? Math.abs(g.dePe - g.deita) / (g.capota ? ROLA_DE_VOLTA_S : LEVANTA_S) : g.capota ? g.gira : DE_LADO / TOMBA_S;
  g.giro += Math.max(-ritmo * dt, Math.min(ritmo * dt, ate - g.giro));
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
    // O que só caiu da boca não levanta nada.
    if (g.gira > 0 && g.vy < -1) g.bateu = -g.vy;
    g.vy = g.vy < -1 ? -g.vy * QUICA : 0;
    if (g.vy > 0 || Math.hypot(g.vx, g.vz) > 0.15) return false;
    g.fase = 'zonzo';
    g.t = 0;
  } else if (g.fase === 'zonzo') {
    if (g.t < g.zonzoS) return false;
    g.fase = 'levanta';
    g.t = 0;
  } else if (g.giro === g.dePe && (!g.capota || g.t >= ROLA_DE_VOLTA_S + CAMBALEIA_S)) {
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
