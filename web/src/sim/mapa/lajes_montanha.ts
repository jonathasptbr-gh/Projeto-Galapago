/**
 * MA4d: as LAJES — blocos de contorno quebrado assentados no chão, que hoje
 * são os da serra (`bancadas_serra`): o corte e a quebra do contorno, quem está
 * em cima de qual, e as que estão na cena.
 *
 * A baixa não barra nem muda a regra do chão: só levanta o corpo que passa por
 * cima (`alturaDaLajeEm`). O contorno viaja com o lote das pedras do chunk.
 */
import { bancadasNaArea } from './bancadas_serra';
import { TAMANHO_CHUNK } from './campo';
import { clamp01 } from './ruido';

export interface Laje {
  /** O contorno do topo (x, z, x, z, …), anti-horário visto de cima, e o meio dele. */
  borda: number[];
  x: number;
  z: number;
  /** Raio (u) do círculo em volta do meio que a contém. */
  raio: number;
  /** Raio (u) do círculo em volta do meio que cabe nela. */
  livre: number;
  /** O plano do topo: `y = a·x + b·z + c`. */
  a: number;
  b: number;
  c: number;
  /** Quanto (u, ao longo da normal) o corpo desce de cada ponto do contorno: até dentro do chão. */
  fundo: number[];

  /** 0..1: o tom sorteado, e quanto musgo tem. */
  tom: number;
  musgo: number;
  /** Alta demais para subir: barra, e o corpo não anda por cima. */
  barra?: true;
}

/** Meia largura (u) da fresta entre duas lajes. */
export const FRESTA: readonly [number, number] = [0.02, 0.1];

export type Ponto = readonly [number, number];

/** Corta o polígono convexo `p` pelo semiplano `nx·x + nz·z ≤ d`. */
export function cortar(p: Ponto[], nx: number, nz: number, d: number): Ponto[] {
  const out: Ponto[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = nx * a[0] + nz * a[1] - d, fb = nx * b[0] + nz * b[1] - d;
    if (fa <= 0) out.push(a);
    if (fa > 0 !== fb > 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function area(p: readonly Ponto[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/** O contorno quebrado: cantos partidos e uma lasca que falta no meio da aresta comprida. */
export function quebrar(p: readonly Ponto[], h: (q: number) => number): Ponto[] {
  const n = p.length, out: Ponto[] = [];
  for (let i = 0; i < n; i++) {
    const antes = p[(i + n - 1) % n], aqui = p[i], depois = p[(i + 1) % n];
    const l0 = Math.hypot(antes[0] - aqui[0], antes[1] - aqui[1]), l1 = Math.hypot(depois[0] - aqui[0], depois[1] - aqui[1]);
    const corta = Math.min(0.3 * l0, 0.3 * l1, 0.06 + 0.4 * h(i) ** 2);
    const para = (q: Ponto, l: number, c: number): Ponto => [aqui[0] + ((q[0] - aqui[0]) * c) / l, aqui[1] + ((q[1] - aqui[1]) * c) / l];
    if (corta > 0.06) out.push(para(antes, l0, corta * (0.6 + 0.6 * h(i + 20))), para(depois, l1, corta));
    else out.push(aqui);
    if (l1 > 1.5) {
      // Para dentro: a vizinha nunca é tocada.
      const t = 0.35 + 0.3 * h(i + 40), dentro = 0.03 + 0.13 * h(i + 60);
      out.push([aqui[0] + (depois[0] - aqui[0]) * t - ((depois[1] - aqui[1]) / l1) * dentro, aqui[1] + (depois[1] - aqui[1]) * t + ((depois[0] - aqui[0]) / l1) * dentro]);
    }
  }
  return out;
}

/** O ponto está sobre a laje, com `folga` u em volta? */
export function sobreALaje(l: Laje, x: number, z: number, folga = 0): boolean {
  if ((x - l.x) ** 2 + (z - l.z) ** 2 > (l.raio + folga) ** 2) return false;
  // O contorno não é convexo (a lasca que falta): conta os cruzamentos e, com folga, a distância à beira.
  const p = l.borda, n = p.length;
  let dentro = false, d2 = Infinity;
  for (let i = 0; i < n; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], ex = bx - ax, ez = bz - az;
    if (az > z !== bz > z && x < ax + (ex * (z - az)) / ez) dentro = !dentro;
    if (!folga) continue;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1));
    d2 = Math.min(d2, (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
  }
  return folga > 0 ? dentro || d2 <= folga * folga : dentro && d2 >= folga * folga;
}

/** O ponto está sobre algum bloco da serra, com ou sem ele na cena? */
export const naLajeDaMontanha = (x: number, z: number, semente: number): boolean => bancadasNaArea(x - 0.01, z - 0.01, x + 0.01, z + 0.01, semente).some((l) => sobreALaje(l, x, z));

/** As lajes desenhadas, por chunk: a cena as entrega quando monta o chunk (`entregarLajes`) e as tira com ele. */
const naCena = new Map<string, (readonly Laje[])[]>();
let trocas = 0;
/** Sobe a cada chunk de lajes que entra ou sai: quem guarda altura confere por ele. */
export const versaoDasLajes = (): number => trocas;
const daCena = (cx: number, cz: number): string => `${cx},${cz}`;
/** Um círculo do mundo (u). */
export interface Circulo { x: number; z: number; raio: number }
let mudadas: Circulo[] = [];
/** As últimas mudanças, cada uma com a `versaoDasLajes` que ela deu: quem guarda altura relê só ali. */
const historico: { versao: number; circulo: Circulo }[] = [];
const MAX_HISTORICO = 256;
/** A versão da última mudança que já saiu do histórico. */
let esquecida = 0;
/** DS37: onde as lajes mudaram depois da `versao`, sem gastar a lista de `lajesMudadas`; `null`: faz tempo demais, vale reler tudo. */
export function lajesMudadasDesde(versao: number): Circulo[] | null {
  return versao < esquecida ? null : historico.filter((h) => h.versao > versao).map((h) => h.circulo);
}
/** O círculo que contém as lajes de um chunk que dão chão. */
function circuloDas(lajes: readonly Laje[]): Circulo | null {
  const chao = lajes.filter((l) => !l.barra);
  if (!chao.length) return null;
  const x = chao.reduce((s, l) => s + l.x, 0) / chao.length, z = chao.reduce((s, l) => s + l.z, 0) / chao.length;
  return { x, z, raio: Math.max(...chao.map((l) => Math.hypot(l.x - x, l.z - z) + l.raio)) };
}
/** DS20: onde entraram ou saíram lajes da cena desde a chamada anterior: quem guardou a altura dali relê. */
export function lajesMudadas(): Circulo[] {
  const antes = mudadas;
  mudadas = [];
  return antes;
}

/** Põe as lajes do chunk na cena; a função devolvida as tira. Vale a última que entrou e ainda está: a do chunk refeito, e de novo a velha se ele for descartado antes da troca. */
export function entregarLajes(cx: number, cz: number, lajes: readonly Laje[]): () => void {
  const chave = daCena(cx, cz);
  const pilha = naCena.get(chave) ?? [], minha = [...lajes];
  // Muda onde estava a que valia e onde está a que passa a valer.
  const mudou = (outra: readonly Laje[] | undefined): void => {
    trocas++;
    for (const l of [minha, outra]) { const onde = l && circuloDas(l); if (onde) { mudadas.push(onde); historico.push({ versao: trocas, circulo: onde }); } }
    while (historico.length > MAX_HISTORICO) esquecida = historico.shift()!.versao;
  };
  const valia = pilha.at(-1);
  naCena.set(chave, pilha);
  pilha.push(minha);
  mudou(valia);
  return () => {
    const i = pilha.indexOf(minha);
    if (i < 0) return;
    pilha.splice(i, 1);
    if (!pilha.length && naCena.get(chave) === pilha) naCena.delete(chave);
    mudou(pilha.at(-1));
  };
}

/** A altura (u) do topo da laje `l` no ponto. */
const topo = (l: Laje, x: number, z: number): number => l.a * x + l.b * z + l.c;

/** DS23: as lajes que dão chão nos 3×3 chunks da última consulta, na ordem deles: quem pergunta anda pelo mesmo chunk. */
const emVolta: { cx: number; cz: number; versao: number; lajes: Laje[] } = { cx: 0, cz: 0, versao: -1, lajes: [] };
function lajesEmVolta(cx: number, cz: number): readonly Laje[] {
  if (emVolta.cx === cx && emVolta.cz === cz && emVolta.versao === trocas) return emVolta.lajes;
  emVolta.cx = cx;
  emVolta.cz = cz;
  emVolta.versao = trocas;
  emVolta.lajes.length = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const lista = naCena.get(daCena(cx + i, cz + j))?.at(-1);
    if (lista) for (const l of lista) if (!l.barra) emVolta.lajes.push(l);
  }
  return emVolta.lajes;
}

/** A laje mais alta sob o ponto, das que estão na cena. */
export function lajeSob(x: number, z: number): Laje | null {
  if (!naCena.size) return null;
  let qual: Laje | null = null, alto = 0;
  const lajes = lajesEmVolta(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK));
  for (let k = 0; k < lajes.length; k++) {
    const l = lajes[k];
    // O círculo de `sobreALaje`, antes de a chamar: quase toda laje cai aqui.
    if ((x - l.x) ** 2 + (z - l.z) ** 2 > l.raio ** 2 || !sobreALaje(l, x, z)) continue;
    const y = topo(l, x, z);
    if (qual && !(y > alto)) continue;
    qual = l;
    alto = y;
  }
  return qual;
}

/** A altura (u) do topo da laje sob o ponto; `-Infinity` sem nenhuma. */
export function alturaDaLajeEm(x: number, z: number): number {
  const l = lajeSob(x, z);
  return l ? topo(l, x, z) : -Infinity;
}
