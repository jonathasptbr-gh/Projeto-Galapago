/**
 * O TRONCO CAÍDO QUE SE ARRASTA (docs/guias/golpes.md): quanto pesa, como segue a boca de quem o puxa, onde não passa e como se
 * deita no chão em que fica. Na boca saem do lugar o antigo e a árvore cortada, com a copa; a recente, com raízes, só a força de um
 * corpo move (`empurrao`). Metros de mundo.
 */
import type { ObstaculoAgua } from './agua_fluidez';
import { FORMA_CORTADA, PREFIXO_RECENTE } from './caidos_malha';
import { RAIO_CAIDO, RAIZES_CAIDO, desceEm, eixoDaCaida, pertoDoEixo, type FormaCaida, type ItemCaida } from './caidas';
import { DEITADA, eixoDeitadoEm, formaDaCaida } from './arvore_deitada';
import { TOCO } from './arvore_cortada';
import { pesoDaCortada } from './peso_cortada';
import { pedacosDoTronco } from './agua_corte';
import { centroDeMassa, pesoSentido } from './peso_sentido';
import type { CaidaDoPlano } from './corte';
import type { Solta } from './empurrao';
import type { ColisorMundo } from './contato';
import { difAngulo } from './angulos';
import { clamp, distAoSegmento, smoothstep } from './rng';

/** Quilos por metro cúbico do tronco que já secou no chão, e do que ainda está verde. */
const KG_M3 = 500, KG_M3_VERDE = 900;
/** Quantas vezes o tronco pesa a que caiu com a copa e as raízes, e só a copa. */
const COM_RAIZES = 1.8, COM_COPA = 1.5;
type Caida = Pick<ItemCaida, 'malha' | 'x' | 'z' | 'giro' | 'escala' | 'inclina' | 'copaVista' | 'corte'>;
/** Foi cortada: tem copa, e o pé é o do corte. */
export const foiCortada = (it: Pick<ItemCaida, 'malha'>): boolean => it.malha.startsWith(FORMA_CORTADA);
/** Caiu com a copa e as raízes de pé: não é tronco que se arraste na boca. */
export const temRaizes = (it: Pick<ItemCaida, 'malha'>): boolean => it.malha.startsWith(PREFIXO_RECENTE) && !foiCortada(it);
/** O raio (m) do tronco da cortada no corte. */
const raioNoCorte = ({ corte, malha, escala }: Caida): number => corte ?? RAIO_CAIDO[formaDaCaida(malha)] * escala[0];
export function pesoDoTronco(it: Caida): number {
  if (foiCortada(it)) {
    const { tronco, copa } = pesoDaCortada(it, raioNoCorte(it));
    return tronco + copa;
  }
  const { L, raio } = eixoDaCaida(it), m3 = Math.PI * raio * raio * L;
  return temRaizes(it) ? m3 * KG_M3_VERDE * COM_RAIZES : m3 * KG_M3;
}
/** O meio do peso da copa da que tem raízes, em partes do comprimento; o das raízes fica no pé. */
const MEIO_DA_COPA = 0.75;
const centros = new Map<string, number>();
/** O centro de massa dele (m da raiz): o fuste afina para a ponta, a copa puxa para ela, e as raízes, para o pé. */
export function centroDoTronco(it: Caida): number {
  let c = centros.get(it.malha);
  if (c === undefined) centros.set(it.malha, (c = centroDeMassa(pedacosDoTronco(it.malha))));
  const fuste = c * (Math.abs(it.escala[0]) || 1);
  if (foiCortada(it)) {
    const { tronco, copa, meioDaCopa } = pesoDaCortada(it, raioNoCorte(it));
    return (fuste * tronco + meioDaCopa * copa) / (tronco + copa);
  }
  return temRaizes(it) ? (fuste + (COM_COPA - 1) * MEIO_DA_COPA * eixoDaCaida(it).L) / COM_RAIZES : fuste;
}
/** O que ele pesa na boca que o pega a `s` (m) da raiz: o que tem raízes não sai do lugar, só se puxa. */
export const pesoNaBoca = (it: Caida, s: number): number => (temRaizes(it) ? Infinity : pesoSentido(pesoDoTronco(it), eixoDaCaida(it).L, centroDoTronco(it), s));
/** Da copa da cortada, a parte que barra: a meia largura dos galhos grossos, e até onde eles vão ao longo dela (partes da copa que se vê). Folha e ramo fino cedem. */
const MIOLO = { largo: 0.35, longo: 0.8 } as const;
function mioloDaCopa(it: Caida): Solta['copa'] | null {
  if (!foiCortada(it) || !it.copaVista) return null;
  const [centro, a, b] = it.copaVista, s = Math.abs(it.escala[0]) || 1, raio = MIOLO.largo * b, meia = Math.max(0, MIOLO.longo * a - raio);
  return { x: (centro - meia) * s, L: 2 * meia * s, raio: raio * s };
}
/** Até onde, na copa, a boca acha galho (partes da que se vê), a meia largura (m) da que já não cabe ao lado de quem a leva, e o que há do corpo à boca (m). */
const GALHO = 0.8, LARGA_M = 0.35, ATE_A_BOCA_M = 0.5;
/** O galho da copa à frente de quem está em `x`, `z`, o da beira se ele está fora dela: a quanto da raiz e do eixo, para o lado (m). `null`: dali se pega o tronco, ou a copa é estreita. */
export function galhoPerto(it: Caida, x: number, z: number): { s: number; lado: number } | null {
  if (!foiCortada(it) || !it.copaVista) return null;
  const e = Math.abs(it.escala[0]) || 1, [centro, a, b] = it.copaVista, v = varaDe(it), c = centro * e, ra = a * e * GALHO, rb = b * e * GALHO;
  if (b * e < LARGA_M) return null;
  const s = (x - v.x) * v.dx + (z - v.z) * v.dz, lado = (z - v.z) * v.dx - (x - v.x) * v.dz;
  if (clamp(s, 0, v.L) < c - ra) return null;
  const longe = Math.hypot(s - c, lado) || 1, k = Math.max(0, Math.min(1 / (Math.hypot((s - c) / ra, lado / rb) || 1), 1 - ATE_A_BOCA_M / longe));
  return { s: c + (s - c) * k, lado: lado * k };
}
/** O tronco como o corpo o empurra (`sim/empurrao`), parado onde está. */
export function troncoSolto(it: Caida): Solta {
  const r = RAIZES_CAIDO[formaDaCaida(it.malha)], s = Math.abs(it.escala[0]) || 1, copa = mioloDaCopa(it);
  return { vara: varaDe(it), raio: eixoDaCaida(it).raio, kg: pesoDoTronco(it), centro: centroDoTronco(it), ...(copa ? { copa } : {}), ...(r ? { raizes: { x: r.x * s, meio: r.meio * s, raio: r.raio * s } } : {}), vx: 0, vz: 0, w: 0 };
}

/** A vara vista de cima: a ponta da raiz, o rumo (unitário) e o comprimento. */
export interface Vara { x: number; z: number; dx: number; dz: number; L: number }
export const varaDe = (it: Parameters<typeof eixoDaCaida>[0]): Vara => {
  const e = eixoDaCaida(it);
  return { x: it.x, z: it.z, dx: e.dx, dz: e.dz, L: e.L };
};

/** Quem puxa não leva o tronco dentro do corpo: ele vai pelo menos isto (rad) ao lado de trás dela. */
const AO_LADO = 0.42;
/**
 * A boca foi a `boca`, segurando a vara em `t` (0, a raiz, a 1): a ponta mais comprida fica para trás e só segue, como a de uma
 * vara arrastada. `rumo`: para onde olha quem puxa. `vira`: quanto (rad), no máximo, ela gira agora.
 */
export function seguirABoca(v: Vara, t: number, boca: { x: number; z: number }, rumo: { x: number; z: number }, vira = Infinity): Vara {
  const praPonta = t < 0.5 ? 1 : -1, fim = praPonta > 0 ? v.L : 0;
  let ang = Math.atan2(v.z + v.dz * fim - boca.z, v.x + v.dx * fim - boca.x);
  const atras = Math.atan2(-rumo.z, -rumo.x), lado = Math.atan2(Math.sin(ang - atras), Math.cos(ang - atras));
  if (Math.abs(lado) < AO_LADO) ang = atras + (lado < 0 ? -AO_LADO : AO_LADO);
  const era = Math.atan2(v.dz * praPonta, v.dx * praPonta), gira = Math.atan2(Math.sin(ang - era), Math.cos(ang - era));
  ang = era + Math.max(-vira, Math.min(vira, gira));
  const dx = Math.cos(ang) * praPonta, dz = Math.sin(ang) * praPonta;
  return { x: boca.x - dx * v.L * t, z: boca.z - dz * v.L * t, dx, dz, L: v.L };
}

/** De costas: a ponta comprida fica no máximo a isto (rad) da frente de quem puxa, e a curta que passe disto (m), também. */
const NA_FRENTE = (3 * Math.PI) / 4, CURTA_M = 0.35;
/** O ponto da vara a `s` (m) da raiz e a `o` (m) para o lado dela. */
export const naVara = (v: Vara, s: number, o: number): { x: number; z: number } => ({ x: v.x + v.dx * s - v.dz * o, z: v.z + v.dz * s + v.dx * o });
/**
 * Quem puxa anda de costas, com a boca na casca (`s` da raiz, `o` para o lado): a ponta comprida vem atrás da boca, como um
 * reboque, e nenhuma entra no corpo de quem puxa, que está do outro lado de `rumo`. Ela gira agora no máximo `vira` (rad), e a
 * ponta comprida anda no máximo `varre` (m).
 */
export function seguirDeCostas(v: Vara, s: number, o: number, boca: { x: number; z: number }, rumo: { x: number; z: number }, vira: number, varre = Infinity): Vara {
  const pra = s < v.L / 2 ? 1 : -1, fim = pra > 0 ? v.L : 0;
  const frente = Math.atan2(rumo.z, rumo.x), era = Math.atan2(v.dz * pra, v.dx * pra);
  // A boca está na casca, e quem aponta é o eixo.
  let lado = difAngulo(Math.atan2(v.z + v.dz * fim - boca.z + v.dx * o, v.x + v.dx * fim - boca.x - v.dz * o), frente);
  const min = Math.min(s, v.L - s) > CURTA_M ? Math.PI - NA_FRENTE : 0, de = Math.sign(difAngulo(era, frente)) || 1;
  lado = Math.abs(lado) < min ? de * min : Math.max(-NA_FRENTE, Math.min(NA_FRENTE, lado));
  const passo = Math.min(vira, varre / Math.max(s, v.L - s)), ang = era + clamp(difAngulo(frente + lado, era), -passo, passo), dx = Math.cos(ang) * pra, dz = Math.sin(ang) * pra;
  return { x: boca.x - dx * s + dz * o, z: boca.z - dz * s - dx * o, dx, dz, L: v.L };
}

/** O que barra o tronco: uma cápsula no chão (árvore, pedra, outro tronco). */
export type Barreira = Pick<ColisorMundo, 'ax' | 'az' | 'bx' | 'bz' | 'raio'>;
function entre(v: Vara, b: Barreira): number {
  const x1 = v.x + v.dx * v.L, z1 = v.z + v.dz * v.L, ux = b.bx - b.ax, uz = b.bz - b.az;
  const d = v.dx * uz - v.dz * ux;
  if (Math.abs(d) > 1e-9) {
    const s = ((b.ax - v.x) * uz - (b.az - v.z) * ux) / d, u = ((b.ax - v.x) * v.dz - (b.az - v.z) * v.dx) / d;
    if (s >= 0 && s <= v.L && u >= 0 && u <= 1) return 0;
  }
  return Math.min(distAoSegmento(v.x, v.z, b.ax, b.az, b.bx, b.bz), distAoSegmento(x1, z1, b.ax, b.az, b.bx, b.bz),
    distAoSegmento(b.ax, b.az, v.x, v.z, x1, z1), distAoSegmento(b.bx, b.bz, v.x, v.z, x1, z1));
}
/** De `de` a `para` o tronco entra em alguma barreira, mais que `raspa` (m)? Da que já tocava, ele pode sair; da que já o cruzava, por onde for. */
export const bateEm = (de: Vara, para: Vara, raio: number, barreiras: readonly Barreira[], raspa = 0): boolean =>
  barreiras.some((b) => {
    const d = entre(para, b), era = entre(de, b);
    return d < raio + b.raio && d <= era - raspa && era > 0;
  });

/** O miolo da copa cede: ao lado de um tronco, ele ainda raspa isto (m) por vez. */
const RASPA_M = 0.0005;
/** O miolo da copa de uma solta, como vara. */
export const varaDaCopa = (v: Vara, c: NonNullable<Solta['copa']>): Vara => ({ x: v.x + v.dx * c.x, z: v.z + v.dz * c.x, dx: v.dx, dz: v.dz, L: c.L });
/** O mesmo que `bateEm`, com o que ela tem além do tronco: as raízes de pé e o miolo da copa. */
export const bateInteira = (de: Vara, para: Vara, { raio, raizes: r, copa: c }: Pick<Solta, 'raio' | 'raizes' | 'copa'>, barreiras: readonly Barreira[]): boolean =>
  bateEm(de, para, raio, barreiras) || (!!r && bateEm(varaDasRaizes(de, r), varaDasRaizes(para, r), r.raio, barreiras)) || (!!c && bateEm(varaDaCopa(de, c), varaDaCopa(para, c), c.raio, barreiras, RASPA_M));

/** A altura da raiz e a subida por metro. */
export interface Apoio { y: number; sobe: number }
/** Pego mais perto do centro de massa que isto (partes do comprimento), o tronco equilibra. */
const EQUILIBRA = 0.1;
export const equilibra = (L: number, centro: number, s: number): boolean => Math.abs(s - centro) <= EQUILIBRA * L;
/** Pego a `s` (m) da raiz, a ponta que fica no chão (m da raiz): a do lado do centro de massa. */
export const pontaNoChao = (L: number, centro: number, s: number): number => (s < centro ? L : 0);
/** Pego a `s` (m) da raiz e erguido ali de `ergue` (m): perto do centro de massa ele sobe inteiro; fora dele, a outra ponta fica no chão. */
export function erguido(a: Apoio, L: number, centro: number, s: number, ergue: number): Apoio {
  if (equilibra(L, centro, s)) return { y: a.y + ergue, sobe: a.sobe };
  const longe = pontaNoChao(L, centro, s), sobe = a.sobe + ergue / (s - longe);
  return { y: a.y + (a.sobe - sobe) * longe, sobe };
}
/** Os pontos em que o chão se lê, da raiz à ponta; nenhum no meio. */
const LIDOS = 10, hs = new Float64Array(LIDOS);
/** Mais inclinado que isto (tangente) ele não se deita: é parede. */
const INGREME = 0.75;
/**
 * Como a vara se apoia: a altura da raiz e a subida por metro, na linha que passa por cima de todo o chão (`alto`) e mais baixa no
 * meio. Com o meio sobre um vão, são as duas beiras que a seguram. `null`: íngreme demais.
 */
export function apoiar(v: Vara, alto: (x: number, z: number) => number): Apoio | null {
  for (let k = 0; k < LIDOS; k++) hs[k] = alto(v.x + (v.dx * v.L * k) / (LIDOS - 1), v.z + (v.dz * v.L * k) / (LIDOS - 1));
  const meio = (LIDOS - 1) / 2;
  let y = -Infinity, sobe = 0;
  for (let i = 0; i < meio; i++) for (let j = Math.ceil(meio); j < LIDOS; j++) {
    const s = (hs[j] - hs[i]) / (j - i), m = hs[i] + s * (meio - i);
    if (m > y) { y = m; sobe = s; }
  }
  const passo = v.L / (LIDOS - 1);
  return Math.abs(sobe / passo) > INGREME || !Number.isFinite(y) ? null : { y: y - sobe * meio, sobe: sobe / passo };
}

/** O item do plano, no lugar novo: a raiz fica onde a vara diz. */
export function itemEm<T extends ItemCaida>(it: T, v: Vara, apoio: { y: number; sobe: number }): T {
  const desce = -Math.atan(apoio.sobe);
  return { ...it, x: v.x, y: apoio.y - 0.02, z: v.z, giro: Math.atan2(-v.dz, v.dx), inclina: [desce, v.dx, v.dz], assenta: undefined };
}
/** O apoio que o desenho dele mostra agora. A inclinação dos dados é para o rumo dela, que na encosta não é o do tronco. */
export function apoioDe(it: CaidaDoPlano): Apoio {
  const [desce, x, z] = it.inclina ?? it.assenta ?? [0, 0, 0], { dx, dz } = varaDe(it);
  return { y: it.y + 0.02, sobe: -Math.tan(desce) * (x * dx + z * dz) };
}

/** A copa entra no barranco mais alto que isto (m); de lado, a ladeira que sobe um metro por metro também passa. */
const ENTRA_NO_BARRANCO = 0.6;
/** Indo de um lugar (`de`, lido só se preciso) a outro, a ponta da copa ou um dos lados do miolo dela entra num paredão, ou entra mais nele? */
export function paredeNaCopa({ copa: c }: Pick<Solta, 'copa'>, de: () => readonly [Vara, Apoio | null], para: readonly [Vara, Apoio], alto: (x: number, z: number) => number): boolean {
  if (!c) return false;
  const passa = ([v, a]: readonly [Vara, Apoio | null], s: number, u: number): number => (a ? alto(v.x + v.dx * s - v.dz * u, v.z + v.dz * s + v.dx * u) - a.y - a.sobe * s : Infinity), r = c.raio;
  return [[c.x + c.L + r, 0], [c.x, r], [c.x, -r], [c.x + c.L, r], [c.x + c.L, -r]].some(([s, u]) => {
    const entra = passa(para, s, u);
    return entra > ENTRA_NO_BARRANCO + Math.abs(u) && entra > passa(de(), s, u);
  });
}
/** O meio do tronco acima da linha em que ele se apoia, a `s` (m) da raiz: o da cortada fica erguido nos galhos da copa. */
export function alturaDoEixo(it: Caida & Pick<ItemCaida, 'baixa'>, s: number): number {
  const e = Math.abs(it.escala[0]) || 1;
  return foiCortada(it) ? eixoDeitadoEm(s / e) * e - desceEm(it.baixa ?? 0, s, e) : eixoDaCaida(it).raio;
}
/** Do meio do toco ao tronco, em raios do corte: de onde ele começa a escorregar dele, e onde já está no chão. */
const SAI_DO_TOCO = [1, 2.2] as const;
/** Quanto o pé da cortada que caiu em `toco` desceu (m), com a vara em `v`: em cima dele, nada; fora, a altura dele. */
export function foraDoToco(toco: Caida, v: Vara): number {
  if (!foiCortada(toco)) return 0;
  const meio = (DEITADA.fim * toco.escala[0]) / 2, r = raioNoCorte(toco), d = distAoSegmento(toco.x, toco.z, v.x, v.z, v.x + v.dx * meio, v.z + v.dz * meio);
  return TOCO * toco.escala[0] * smoothstep(SAI_DO_TOCO[0] * r, SAI_DO_TOCO[1] * r, d);
}
/** O item como se desenha: a cortada, com o pé já fora do toco. */
export function comoSeVe<T extends CaidaDoPlano>(it: T): T {
  if (!it.baixa) return it;
  const { y, sobe } = apoioDe(it), e = it.escala[0];
  return itemEm(it, varaDe(it), { y: y - desceEm(it.baixa, 0, e), sobe: sobe + desceEm(it.baixa, 0, e) - desceEm(it.baixa, 1, e) });
}

/** Do apoio de um lugar ao do outro, a `d` (m) dali, o meio dele sobe ou desce mais que isto por metro, e mais que isto (m): é parede. */
const DEGRAU = 1, FOLGA_DEGRAU = 0.06;
export const degrau = (de: Apoio, para: Apoio, L: number, d: number): boolean => Math.abs(para.y - de.y + ((para.sobe - de.sobe) * L) / 2) > FOLGA_DEGRAU + DEGRAU * d;

/** Uma pedra baixa, em cima da qual ele se apoia: o chão sobe até o alto dela. */
export const sobrePedras = (alto: (x: number, z: number) => number, pedras: readonly ColisorMundo[], folga: number) => (x: number, z: number): number => {
  let sobe = 0;
  for (const p of pedras) {
    const d = distAoSegmento(x, z, p.ax, p.az, p.bx, p.bz) / (p.raio + folga);
    if (d < 1) sobe = Math.max(sobe, p.altura * Math.sqrt(1 - d * d));
  }
  return alto(x, z) + sobe;
};

/** As raízes de pé de uma solta, como vara. */
export const varaDasRaizes = (v: Vara, r: NonNullable<Solta['raizes']>): Vara => ({ x: v.x + v.dx * r.x - v.dz * r.meio, z: v.z + v.dz * r.x + v.dx * r.meio, dx: v.dz, dz: -v.dx, L: 2 * r.meio });

/** O lugar de onde um tronco do mapa saiu: dois não nascem no mesmo. */
export const chaveDoTronco = (x: number, z: number): string => `${x.toFixed(3)},${z.toFixed(3)}`;
/** As listas da janela sem os que saíram do lugar. `fora`: as chaves deles. */
export const FICAM = {
  itens: (it: { x: number; z: number }, fora: ReadonlySet<string>): boolean => !fora.has(chaveDoTronco(it.x, it.z)),
  formas: (f: FormaCaida, fora: ReadonlySet<string>): boolean => !fora.has(chaveDoTronco(f.x0, f.z0)),
  colisores: (c: ColisorMundo, fora: ReadonlySet<string>): boolean => !(c.tipo === 'tronco' ? fora.has(chaveDoTronco(c.ax, c.az)) : c.pe && fora.has(chaveDoTronco(c.pe.x, c.pe.z))),
  obstaculos: (o: ObstaculoAgua, fora: ReadonlySet<string>): boolean => !!o.pedra || !fora.has(chaveDoTronco(o.x, o.z)),
};
/** Este ponto fica em cima do tronco que estava ali? */
export const emCimaDe = (f: FormaCaida, x: number, z: number, folga: number): boolean => pertoDoEixo(f, x, z).d <= f.raio + folga;
