/**
 * R7 — CONTATO E PULO AUTOMÁTICO (operador, 2026-12-17; guia em
 * `docs/guias/criatura.md#contato-e-pulo-automático-r7`). Regra pura: sem DOM, `three` nem `Math.random`.
 *
 * No lugar da CÉLULA inteira da árvore (1 m), o contato usa COLISORES finos,
 * em px locais da `Mundo`, e vê também pedra e tronco caído:
 *
 * - **árvore em pé:** círculo do tronco; sempre alta e estreita — ela dá a
 *   volta com folga andando ou trotando; na CORRIDA ACELERADA ela esbarra
 *   (o esbarrão do E3c balança a copa e derruba fruto); B48: o esbarrão
 *   para o animal e desfaz o caminho, e só aquela árvore balança (a mola do
 *   B41, `sim/sopro` `UNIFORME_BATIDA`), sem vento;
 * - **pedra:** círculo com a altura da pedra;
 * - **tronco caído:** cápsula (segmento + raio) com a altura da casca, que na
 *   recente desce do pé à ponta (`alturaEm`): ela só pula onde é baixo;
 * - **raízes da caída:** cápsula atravessada no pé do tronco, com a altura delas.
 *
 * A DECISÃO diante de um colisor no caminho é pelo PORTE (`porte` = a escala
 * da fase do E5: bola de pelo 0,5, filhote 0,75, adulto 1), em metros × porte:
 *
 * 1. mais baixo que `passa_por_cima_m`: ela passa por cima andando;
 * 2. árvore ou obstáculo ESTREITO (meia-largura vista do caminho até
 *    `contorna_meia_largura_m`): CONTORNA;
 * 3. BAIXO (até `pulo_auto_sobe_m`) e largo: PULO AUTOMÁTICO (sem o bote);
 * 4. ALTO: contorna se der; senão para, e só o bote do jogador passa.
 *
 * O degrau do relevo segue a mesma régua: o pulo automático sobe até
 * `pulo_auto_sobe_m` e desce até `pulo_auto_desce_m`.
 *
 * **Ponte** (B44b, operador 2026-12-17): o tronco caído sobre água ou vala
 * (a ponte do R6, `ponteDeCaidas`) leva `ponte: true` no colisor. Se o traço
 * ADERE a ele (`aderePonte`: segue no sentido do tronco, até
 * `ponte_angulo_graus`, ou corre perto do eixo, até `ponte_dist_m`, por
 * `ponte_trecho_m`), o colisor não barra: ela sobe com o pulinho automático,
 * anda centrada no eixo e desce na ponta ou onde o traço sai. Se o traço
 * cruza o tronco, a régua de cima (contorna ou pula). Tronco em terra firme
 * não muda. A travessia de pedras (PT1, `sim/travessia`) adere pela mesma regra.
 */

import { type Vec2, type Vec2i, add, distance, dot, length, mul, normalized, sub } from './vec';
import acoesJson from '../../../dados/acoes.json';
import { formaDaCaida } from './arvore_deitada';
import { RAIZES_CAIDO, TOPOS_RECENTE, eixoDaCaida } from './caidas';
import { PREFIXO_RECENTE } from './caidos_malha';
import { DA_AGUA, PREFIXO_PEDRA, TOPO_DAGUA } from './pedra_malha';
import { MIUDA_UNICA, TOPO_UNICA, malhaUnica, sementeDoLugar } from './pedra_unica';
import { clamp01 } from './rng';

/** `travessia` (PT1): não barra nem entra na grade; é a ponte de pedras, de margem a margem (`sim/travessia`). */
export type TipoColisor = 'arvore' | 'pedra' | 'tronco' | 'raizes' | 'travessia';

/** Um colisor em px locais (a = b: círculo; a ≠ b: cápsula). Altura em m. */
export interface Colisor {
  tipo: TipoColisor;
  a: Vec2;
  b: Vec2;
  raio: number;
  altura: number;
  /** Tronco erguido: a altura do topo (m) em pontos iguais de `a` a `b`. */
  topos?: readonly number[];
  /** Raízes: o pé (`a`) do tronco delas. */
  pe?: Vec2;
  /** Árvore: a célula dela na `Mundo` (a cratera tira a árvore e o colisor some junto). */
  celula?: Vec2i;
  /** B44b: tronco caído sobre água ou vala (a ponte do R6), ou a travessia inteira: ela pode subir e andar nele. */
  ponte?: boolean;
  /** PT1: a pedra é de uma travessia. */
  passo?: boolean;
  /** PT1: na travessia, o centro do topo das pedras (px), de `a` a `b`; o `raio` é o do topo. */
  passos?: Vec2[];
}

/** Colisor em coordenadas de MUNDO (m, x/z), como o plano da flora o entrega. */
export interface ColisorMundo {
  tipo: TipoColisor;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  raio: number;
  altura: number;
  topos?: readonly number[];
  pe?: { x: number; z: number };
  /** B44b: tronco caído sobre água ou vala, ou travessia com todas as pedras (`marcarPontes`). */
  ponte?: boolean;
  passo?: boolean;
  /** PT1: o centro das pedras da travessia e a altura (u) do topo delas. */
  passos?: { x: number; z: number; topo: number }[];
}

export interface DefsContato {
  /** Raio do corpo do adulto (m). */
  raio_corpo_m?: number;
  /** R31: correndo, a meia-largura do corpo contra a árvore em pé (m). */
  raio_corpo_correndo_m?: number;
  passa_por_cima_m?: number;
  pulo_auto_sobe_m?: number;
  pulo_auto_desce_m?: number;
  contorna_meia_largura_m?: number;
  /** Andando/trotando, a folga extra em volta do tronco da árvore (m). */
  folga_arvore_m?: number;
  /** Contornando, a que distância (m, além do contato) ela esquece o lado escolhido. */
  esquece_lado_m?: number;
  /** Contornando este trecho (m) sem avançar no traço, ela passa a seguir a parede do obstáculo. */
  rodeia_m?: number;
  /** Contornando este trecho (m) sem achar a saída, ela procura o caminho até o traço; sem caminho, para, com a rota guardada. */
  desiste_volta_m?: number;
  /** Quanto à frente (m, além do raio do corpo) ela decide pular. */
  olhar_pulo_m?: number;
  /** O pouso fica esta distância (m) além do obstáculo. */
  pouso_margem_m?: number;
  /** O esbarrão na árvore: quanto tempo (s) e a que fração da velocidade. */
  esbarrao_s?: number;
  esbarrao_fator?: number;
  /** Raio do tronco da árvore em pé (m, × o porte da árvore). */
  raio_arvore_m?: number;
  /** B44b — a ponte: o traço adere ao tronco se corre até esta distância (m) do eixo… */
  ponte_dist_m?: number;
  /** …por pelo menos este trecho (m) do caminho à frente… */
  ponte_trecho_m?: number;
  /** …ou se segue no sentido do tronco até este ângulo (graus) e chega perto do eixo. */
  ponte_angulo_graus?: number;
  /** Quanto do caminho à frente (m) ela lê para decidir. */
  ponte_olhar_m?: number;
  /** Em cima, o centro dela fica até esta fração do raio do tronco do eixo. */
  ponte_centro_fracao?: number;
}

export const CONTATO_PADRAO: Required<DefsContato> = {
  raio_corpo_m: 0.2,
  raio_corpo_correndo_m: 0.1,
  passa_por_cima_m: 0.12,
  pulo_auto_sobe_m: 0.45,
  pulo_auto_desce_m: 0.9,
  contorna_meia_largura_m: 0.35,
  folga_arvore_m: 0.2,
  esquece_lado_m: 0.5,
  rodeia_m: 3,
  desiste_volta_m: 14,
  olhar_pulo_m: 0.45,
  pouso_margem_m: 0.2,
  esbarrao_s: 0.3,
  esbarrao_fator: 0.35,
  raio_arvore_m: 0.3,
  ponte_dist_m: 0.5,
  ponte_trecho_m: 1.5,
  ponte_angulo_graus: 35,
  ponte_olhar_m: 3,
  ponte_centro_fracao: 0.6,
};

export function defsContato(d: DefsContato | undefined): Required<DefsContato> {
  const out = { ...CONTATO_PADRAO };
  for (const k of Object.keys(out) as (keyof DefsContato)[]) {
    const v = d?.[k];
    if (typeof v === typeof out[k] && (typeof v !== 'number' || Number.isFinite(v))) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** O bloco `contato` de `dados/acoes.json` (com os padrões no que faltar). */
export const CONTATO_DADOS: Required<DefsContato> = defsContato((acoesJson as { contato?: DefsContato }).contato);

/** Os limites do porte em metros (a régua que o relatório e os testes citam). */
export interface Limites {
  raioCorpo: number;
  /** Correndo, contra a árvore em pé. */
  raioCorrendo: number;
  passaPorCima: number;
  sobe: number;
  desce: number;
  contorna: number;
  folgaArvore: number;
}

export function limitesDoPorte(d: Required<DefsContato>, porte: number): Limites {
  const p = Number.isFinite(porte) && porte > 0 ? porte : 1;
  return {
    raioCorpo: d.raio_corpo_m * p,
    raioCorrendo: Math.min(d.raio_corpo_correndo_m, d.raio_corpo_m) * p,
    passaPorCima: d.passa_por_cima_m * p,
    sobe: d.pulo_auto_sobe_m * p,
    desce: d.pulo_auto_desce_m * p,
    contorna: d.contorna_meia_largura_m * p,
    folgaArvore: d.folga_arvore_m * p,
  };
}

export type Decisao = 'passa' | 'contorna' | 'pula' | 'alto';

/** Meia-largura (m) do colisor vista de quem anda na direção `dir` (px → m por `pxPorM`). */
export function meiaLargura(c: Colisor, dir: Vec2, pxPorM: number): number {
  const d = length(dir) > 1e-6 ? normalized(dir) : { x: 1, y: 0 };
  const lado = { x: -d.y, y: d.x };
  const ab = sub(c.b, c.a);
  return (Math.abs(dot(ab, lado)) * 0.5 + c.raio) / pxPorM;
}

/** A altura (m) do colisor no ponto do eixo mais perto de `p`. Na ponte vale a do topo em que ela anda. */
export function alturaEm(c: Colisor, p: Vec2): number {
  if (!c.topos || c.ponte) return c.altura;
  const u = tNoEixo(p, c) * (c.topos.length - 1), k = Math.min(c.topos.length - 2, Math.floor(u));
  return c.topos[k] + (c.topos[k + 1] - c.topos[k]) * (u - k);
}

/** Contorna ou pula? (a régua do cabeçalho), encostando nele em `em`. */
export function decidir(c: Colisor, dir: Vec2, lim: Limites, pxPorM: number, em: Vec2 = c.a): Decisao {
  const altura = alturaEm(c, em);
  if (c.tipo !== 'arvore' && altura <= lim.passaPorCima) return 'passa';
  if (c.tipo === 'arvore') return 'contorna';
  if (meiaLargura(c, dir, pxPorM) <= lim.contorna) return 'contorna';
  if (altura <= lim.sobe) return 'pula';
  return 'alto';
}

/** Distância (px) do ponto ao eixo do colisor. */
export function distanciaAoEixo(p: Vec2, c: Pick<Colisor, 'a' | 'b'>): number {
  const a = c.a;
  const abx = c.b.x - a.x, aby = c.b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-9) return distance(p, a);
  const t = clamp01(((p.x - a.x) * abx + (p.y - a.y) * aby) / l2);
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/** Distância (px) entre os eixos de dois colisores: 0 se cruzam, senão a da ponta mais perto do outro. */
function distanciaEntreEixos(p: Colisor, q: Colisor): number {
  const lado = (a: Vec2, b: Vec2, c: Vec2): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const cruzam = lado(p.a, p.b, q.a) * lado(p.a, p.b, q.b) < 0 && lado(q.a, q.b, p.a) * lado(q.a, q.b, p.b) < 0;
  return cruzam ? 0 : Math.min(distanciaAoEixo(p.a, q), distanciaAoEixo(p.b, q), distanciaAoEixo(q.a, p), distanciaAoEixo(q.b, p));
}

/** Parâmetro (0..1) do ponto mais perto no eixo do colisor. */
export function tNoEixo(p: Vec2, c: Colisor): number {
  const ab = sub(c.b, c.a);
  const l2 = dot(ab, ab);
  if (l2 < 1e-9) return 0;
  return clamp01(dot(sub(p, c.a), ab) / l2);
}

/**
 * B44b — o traço ADERE à ponte? `frente` são os pontos do caminho à frente
 * (px, em ordem, a partir de onde ela está), `tang` o rumo dela agora. Adere
 * se (1) o caminho corre a até `ponte_dist_m` do eixo, dentro do tronco, por
 * `ponte_trecho_m` ou mais; ou (2) o rumo segue o tronco (nos dois sentidos)
 * até `ponte_angulo_graus` e o caminho chega a essa distância do eixo. O
 * traço que CRUZA o tronco passa perto só por ~2 × `ponte_dist_m` e com
 * ângulo grande: não adere (contorna ou pula, a régua do R7).
 */
export function aderePonte(
  c: Colisor, frente: readonly Vec2[], tang: Vec2, d: Required<DefsContato>, pxPorM: number,
): boolean {
  if (!c.ponte || (c.tipo !== 'tronco' && c.tipo !== 'travessia')) return false;
  const eixo = sub(c.b, c.a);
  if (length(eixo) < 1e-6 || frente.length === 0) return false;
  const dist = d.ponte_dist_m * pxPorM;
  let trecho = 0;
  let toca = false;
  for (let i = 0; i < frente.length; i++) {
    const p = frente[i];
    const t = tNoEixo(p, c);
    const perto = distanciaAoEixo(p, c) <= dist && t > 0 && t < 1;
    if (!perto) continue;
    toca = true;
    if (i > 0) {
      const q = frente[i - 1];
      const tq = tNoEixo(q, c);
      if (distanciaAoEixo(q, c) <= dist && tq > 0 && tq < 1) trecho += distance(p, q);
    }
  }
  if (!toca) return false;
  if (trecho >= d.ponte_trecho_m * pxPorM) return true;
  if (length(tang) < 1e-6) return false;
  const cos = Math.abs(dot(normalized(tang), normalized(eixo)));
  return cos >= Math.cos((d.ponte_angulo_graus * Math.PI) / 180);
}

/**
 * B44b: marca `ponte: true` nos troncos caídos que são ponte (a regra do R6,
 * `ponteDeCaidas`, lida por `ehPonte` em pontos do eixo) e nas travessias (PT1)
 * com todas as pedras na lista: a cratera tira a pedra, e o chunk dela pode
 * ainda não ter chegado. Devolve uma lista nova; a original não muda.
 */
export function marcarPontes(lista: readonly ColisorMundo[], ehPonte: (x: number, z: number) => boolean): ColisorMundo[] {
  return lista.map((c) => {
    if (c.tipo === 'travessia') return c.passos!.every((p) => lista.some((k) => k.passo && Math.hypot(k.ax - p.x, k.az - p.z) < 0.01)) ? { ...c, ponte: true } : c;
    if (c.tipo !== 'tronco') return c;
    for (const t of [0.3, 0.5, 0.7]) {
      if (ehPonte(c.ax + (c.bx - c.ax) * t, c.az + (c.bz - c.az) * t)) return { ...c, ponte: true };
    }
    return c;
  });
}

/** A cheia ou a vazante mudou quem é ponte entre as duas marcações da mesma lista? */
export function pontesMudaram(a: readonly ColisorMundo[], b: readonly ColisorMundo[]): boolean {
  return a.length !== b.length || a.some((c, i) => !!c.ponte !== !!b[i].ponte);
}

/** Passo de amostra do corte (px): o mesmo da `Mundo`. */
const PASSO = 2;

/** Raio e última distância de cada colisor no corte: listas reaproveitadas (`cortar` roda dezenas de vezes por passo). */
const RAIOS: number[] = [];
const ANTES: number[] = [];

/**
 * Corta o segmento a→b no primeiro ponto em que ele ENTRA num colisor
 * (inflado por `raioDe(c)`; 0 = ignora). Quem já está dentro pode sair:
 * só conta o passo que chega mais perto. Devolve o ponto e o colisor.
 */
export function cortar(
  a: Vec2,
  b: Vec2,
  cols: readonly Colisor[],
  raioDe: (c: Colisor) => number,
): { p: Vec2; c: Colisor | null } {
  const dist = distance(a, b);
  if (dist < 1e-6 || cols.length === 0) return { p: b, c: null };
  const n = Math.max(1, Math.ceil(dist / PASSO));
  const r = RAIOS, antes = ANTES;
  for (let k = 0; k < cols.length; k++) {
    r[k] = raioDe(cols[k]);
    antes[k] = distanciaAoEixo(a, cols[k]);
  }
  let ultimo = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    for (let k = 0; k < cols.length; k++) {
      if (!(r[k] > 0)) continue;
      const d = distanciaAoEixo(q, cols[k]);
      if (d < r[k] && d < antes[k] - 1e-6) return { p: ultimo, c: cols[k] };
      antes[k] = d;
    }
    ultimo = q;
  }
  return { p: b, c: null };
}

/**
 * Até onde (px, a partir de `a` na direção `dir`) o raio sai do outro lado do
 * colisor inflado por `r`. `null` se o raio não o cruza.
 */
export function saidaDoColisor(a: Vec2, dir: Vec2, c: Colisor, r: number, alcance: number): number | null {
  const d = normalized(dir);
  let dentro = false;
  for (let s = 0; s <= alcance; s += PASSO) {
    const q = add(a, mul(d, s));
    const ok = distanciaAoEixo(q, c) < r;
    if (ok) dentro = true;
    else if (dentro) return s;
  }
  return null;
}

/** Índice espacial dos colisores de uma `Mundo` (grade de células). */
export class Colisores {
  private grupos = new Map<string, Colisor[]>();
  /**
   * As células com colisor: `(y − gy0) × gw + (x − gx0)` → posições em
   * `todos`. A caixa `gx0..gx1`, `gy0..gy1` tem todas (fora dela, nada).
   */
  private grade = new Map<number, number[]>();
  private gx0 = 0;
  private gx1 = -1;
  private gy0 = 0;
  private gy1 = -1;
  private gw = 0;
  /** Os colisores indexados, sem repetição, e a última busca que achou cada um. */
  private todos: Colisor[] = [];
  private vistoEm = new Uint32Array(0);
  private busca = 0;
  private sujo = false;
  /** Sobe a cada `definir`: a lista mudou. */
  versao = 0;
  /** PT1: as travessias da janela: fora da grade, porque não barram. */
  travessias: Colisor[] = [];
  constructor(readonly celulaPx: number) {}

  tem(grupo: string): boolean {
    return this.grupos.has(grupo);
  }

  definir(grupo: string, lista: readonly Colisor[]): void {
    this.grupos.set(grupo, lista.filter((c) => c.tipo !== 'travessia'));
    if (grupo === 'flora') this.travessias = lista.filter((c) => c.tipo === 'travessia');
    this.sujo = true;
    this.versao++;
  }

  /** O colisor desta lista que é o mesmo objeto do mundo que `c` (tipo e lugar, a menos de 1 px). */
  noLugarDe(c: Colisor): Colisor | null {
    return (c.tipo === 'travessia' ? this.travessias : this.perto(c.a, c.a, 1)).find((k) => k.tipo === c.tipo && distance(k.a, c.a) < 1 && distance(k.b, c.b) < 1) ?? null;
  }

  lista(): Colisor[] {
    return [...this.grupos.values()].flat();
  }

  private indexar(): void {
    this.grade.clear();
    const cp = this.celulaPx;
    this.todos = [...new Set(this.lista())];
    this.vistoEm = new Uint32Array(this.todos.length);
    this.busca = 0;
    const caixas = this.todos.map((c) => [
      Math.floor((Math.min(c.a.x, c.b.x) - c.raio) / cp),
      Math.floor((Math.max(c.a.x, c.b.x) + c.raio) / cp),
      Math.floor((Math.min(c.a.y, c.b.y) - c.raio) / cp),
      Math.floor((Math.max(c.a.y, c.b.y) + c.raio) / cp),
    ]);
    this.gx0 = this.gy0 = Infinity;
    this.gx1 = this.gy1 = -Infinity;
    for (const [x0, x1, y0, y1] of caixas) {
      if (!(x0 <= x1 && y0 <= y1)) continue;
      this.gx0 = Math.min(this.gx0, x0);
      this.gx1 = Math.max(this.gx1, x1);
      this.gy0 = Math.min(this.gy0, y0);
      this.gy1 = Math.max(this.gy1, y1);
    }
    this.gw = this.gx1 - this.gx0 + 1;
    caixas.forEach(([x0, x1, y0, y1], i) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const k = (y - this.gy0) * this.gw + (x - this.gx0);
          const l = this.grade.get(k);
          if (l) l.push(i);
          else this.grade.set(k, [i]);
        }
      }
    });
    this.sujo = false;
  }

  /** Colisores cuja caixa toca o retângulo de a→b alargado por `margem` px (lista nova, na ordem das células). */
  perto(a: Vec2, b: Vec2, margem: number): Colisor[] {
    if (this.sujo) this.indexar();
    if (this.grade.size === 0) return [];
    const cp = this.celulaPx;
    const x0 = Math.max(this.gx0, Math.floor((Math.min(a.x, b.x) - margem) / cp));
    const x1 = Math.min(this.gx1, Math.floor((Math.max(a.x, b.x) + margem) / cp));
    const y0 = Math.max(this.gy0, Math.floor((Math.min(a.y, b.y) - margem) / cp));
    const y1 = Math.min(this.gy1, Math.floor((Math.max(a.y, b.y) + margem) / cp));
    const out: Colisor[] = [];
    // Carimbo por busca: o colisor de várias células entra uma vez, na primeira.
    if (this.busca >= 0xffffffff) {
      this.vistoEm.fill(0);
      this.busca = 0;
    }
    const n = ++this.busca;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cel = this.grade.get((y - this.gy0) * this.gw + (x - this.gx0));
        if (cel === undefined) continue;
        for (let k = 0; k < cel.length; k++) {
          const i = cel[k];
          if (this.vistoEm[i] === n) continue;
          this.vistoEm[i] = n;
          out.push(this.todos[i]);
        }
      }
    }
    return out;
  }
}

const POR_MUNDO = new WeakMap<object, Colisores>();

/** Os colisores de uma `Mundo` (criados vazios na primeira vez). */
export function colisoresDe(mundo: { celulaPx: number }): Colisores {
  let c = POR_MUNDO.get(mundo);
  if (!c) {
    c = new Colisores(mundo.celulaPx);
    POR_MUNDO.set(mundo, c);
  }
  return c;
}

/** Colisores de MUNDO (m) → px locais de uma janela de origem `origem` (células). */
export function colisoresLocais(lista: readonly ColisorMundo[], origem: { x: number; y: number }, pxPorM: number): Colisor[] {
  return lista.map((c) => ({
    tipo: c.tipo,
    a: { x: (c.ax - origem.x) * pxPorM, y: (c.az - origem.y) * pxPorM },
    b: { x: (c.bx - origem.x) * pxPorM, y: (c.bz - origem.y) * pxPorM },
    raio: c.raio * pxPorM,
    altura: c.altura,
    ...(c.topos ? { topos: c.topos } : {}),
    ...(c.pe ? { pe: { x: (c.pe.x - origem.x) * pxPorM, y: (c.pe.z - origem.y) * pxPorM } } : {}),
    ...(c.ponte ? { ponte: true } : {}),
    ...(c.passo ? { passo: true } : {}),
    ...(c.passos ? { passos: c.passos.map((p) => ({ x: (p.x - origem.x) * pxPorM, y: (p.z - origem.y) * pxPorM })) } : {}),
  }));
}

/** Item do plano da flora (só o que a regra lê). */
export interface ItemColisor {
  tipo: string;
  malha: string;
  x: number;
  z: number;
  giro: number;
  escala: readonly number[];
  escombro?: boolean;
  /** MA1: cascalho e pedra encravada na parede: não barram. */
  solta?: boolean;
  /** MA4: os círculos que barram, quando não são o da própria pedra (os pés do arco). LC2: com a altura (u) da pedra, quando dá para passar por cima. */
  pes?: ReadonlyArray<{ x: number; z: number; raio: number; altura?: number }>;
  /** Tronco do rio: [ângulo, dx, dz] da ponta que desce (o eixo no chão encurta). */
  inclina?: readonly [number, number, number] | number[];
}

/**
 * Medidas da malha na escala 1: pedra (meia-largura, altura). O tronco caído
 * (antigo e recente) não tem tabela aqui: o eixo, o comprimento e o raio vêm
 * de `eixoDaCaida` (`sim/caidas.ts`, B44a) — a mesma forma do abrigo e da ponte.
 */
const PEDRA = { raio: 0.85, altura: 0.78 };
/** Altura (u, × a escala) do pé de uma formação da montanha: não se pula por cima. */
const ALTURA_DO_PE = 3;

/**
 * Pedras e troncos caídos do plano da flora viram colisores de MUNDO. O
 * escombro da cratera (sob a água que a enche) fica de fora.
 */
export function colisoresDaFlora(itens: readonly ItemColisor[]): ColisorMundo[] {
  const out: ColisorMundo[] = [];
  for (const it of itens) {
    if (it.escombro || it.solta) continue;
    const [sx, sy, sz] = [Math.abs(it.escala[0] ?? 1), Math.abs(it.escala[1] ?? 1), Math.abs(it.escala[2] ?? 1)];
    if (it.pes) {
      for (const p of it.pes) out.push({ tipo: 'pedra', ax: p.x, az: p.z, bx: p.x, bz: p.z, raio: p.raio, altura: p.altura ?? ALTURA_DO_PE * sy });
    } else if (it.malha.startsWith(PREFIXO_PEDRA.solta)) {
      // RC1: a pegada da forma dela, comprida ou redonda.
      const { ux, uz, meia, r } = malhaUnica(sementeDoLugar(it.x, it.z), Number(it.malha.slice(it.malha.lastIndexOf('_') + 1)), Math.max(sx, sz) < MIUDA_UNICA).pegada, c = Math.cos(it.giro), s = Math.sin(it.giro);
      if (!(r * sx > 0.03)) continue;
      const dx = (ux * c + uz * s) * meia * sx, dz = (uz * c - ux * s) * meia * sx;
      out.push({ tipo: 'pedra', ax: it.x - dx, az: it.z - dz, bx: it.x + dx, bz: it.z + dz, raio: r * sx, altura: TOPO_UNICA * sy });
    } else if (it.tipo === 'rocha') {
      const raio = PEDRA.raio * Math.max(sx, sz);
      if (!(raio > 0.03)) continue;
      out.push({ tipo: 'pedra', ax: it.x, az: it.z, bx: it.x, bz: it.z, raio, altura: (DA_AGUA.some((f) => it.malha.startsWith(PREFIXO_PEDRA[f])) ? TOPO_DAGUA : PEDRA.altura) * sy, ...(it.malha.startsWith(PREFIXO_PEDRA.passo) ? { passo: true } : {}) });
    } else if (it.tipo === 'tronco_caido') {
      // B44(a): da ponta da raiz à ponta, com o raio médio da malha — a
      // recente (5,4 u, fina) e as antigas. A copa deitada (`copa_caida`)
      // não colide: o corpo atravessa e as folhas abrem (R6).
      const e = eixoDaCaida(it), forma = formaDaCaida(it.malha), raizes = RAIZES_CAIDO[forma];
      out.push({
        tipo: 'tronco', ax: it.x, az: it.z, bx: e.x1, bz: e.z1, raio: e.raio, altura: 2 * e.raio,
        ...(forma.startsWith(PREFIXO_RECENTE) ? { topos: TOPOS_RECENTE.map((y) => y * sx) } : {}),
      });
      if (raizes) {
        const x = it.x + e.dx * raizes.x * sx, z = it.z + e.dz * raizes.x * sx, m = raizes.meio * sx;
        out.push({
          tipo: 'raizes', ax: x - e.dz * m, az: z + e.dx * m, bx: x + e.dz * m, bz: z - e.dx * m,
          raio: raizes.raio * sx, altura: raizes.altura * sy, pe: { x: it.x, z: it.z },
        });
      }
    }
  }
  return out;
}

/** O raio (m) do tronco da árvore em pé pelo porte dela (R7; R18c: o esquilo sobe nesta casca). */
export function raioDoTroncoEmPe(porte = 1, raioArvoreM = CONTATO_PADRAO.raio_arvore_m): number {
  return Math.max(0.2, Math.min(0.6, raioArvoreM * porte));
}

/** Árvores da vegetação (células locais da janela) viram colisores px. */
export function colisoresDasArvores(
  arvores: readonly { x: number; z: number; porte?: number }[],
  origem: { x: number; y: number },
  pxPorM: number,
  raioArvoreM: number,
): Colisor[] {
  return arvores.map((a) => {
    const p = { x: (a.x - origem.x) * pxPorM, y: (a.z - origem.y) * pxPorM };
    const raio = raioDoTroncoEmPe(a.porte, raioArvoreM) * pxPorM;
    return {
      tipo: 'arvore' as const,
      a: p,
      b: { ...p },
      raio,
      altura: 99,
      celula: { x: Math.floor(a.x - origem.x), y: Math.floor(a.z - origem.y) },
    };
  });
}

/**
 * B48 (teste: ⚙ › TESTES DA VERSÃO › CORRER CONTRA ÁRVORE): a árvore mais
 * perto de `pos` com um trecho reto e livre de `distM` m até ela. Devolve a
 * largada `de`, a árvore e o fim `ate` (`alemM` m depois dela, na mesma
 * reta), em px locais; `null` sem árvore com corredor livre. `livre` é o
 * teste do terreno (água, falésia) da `Mundo`.
 */
export function corridaContraArvore(
  cols: readonly Colisor[],
  pos: Vec2,
  pxPorM: number,
  livre: (a: Vec2, b: Vec2) => boolean,
  distM = 7,
  alemM = 3,
): { de: Vec2; ate: Vec2; arvore: Colisor } | null {
  const arvores = cols.filter((c) => c.tipo === 'arvore').sort((p, q) => distance(p.a, pos) - distance(q.a, pos));
  const folga = 0.8 * pxPorM;
  for (const arv of arvores.slice(0, 16)) {
    // começa pelo lado de onde ela está
    const ang0 = Math.atan2(pos.y - arv.a.y, pos.x - arv.a.x);
    for (let k = 0; k < 12; k++) {
      const ang = ang0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const u = { x: Math.cos(ang), y: Math.sin(ang) };
      const de = add(arv.a, mul(u, distM * pxPorM));
      const ate = sub(arv.a, mul(u, alemM * pxPorM));
      const antes = add(arv.a, mul(u, arv.raio + 0.6 * pxPorM));
      const trecho: Colisor = { tipo: 'pedra', a: de, b: antes, raio: 0, altura: 0 };
      // B54: o tronco comprido corta o corredor com as duas pontas longe dele
      const barra = cols.some((c) => c !== arv && distanciaEntreEixos(c, trecho) < c.raio + folga);
      if (barra || !livre(de, antes)) continue;
      return { de, ate, arvore: arv };
    }
  }
  return null;
}
