/**
 * R7 — CONTATO E PULO AUTOMÁTICO (conceito fechado em 2026-12-17,
 * `docs/conceito/mundo.md`). Regra pura: sem DOM, `three` nem `Math.random`.
 *
 * O contato ANTIGO bloqueava a CÉLULA inteira da árvore (1 m) e não via pedra
 * nem tronco caído (só desenho). O contato NOVO troca a célula por COLISORES
 * finos, em px locais da `Mundo`:
 *
 * - **árvore em pé:** círculo do tronco; sempre alta e estreita — ela dá a
 *   volta com folga andando ou trotando; na CORRIDA ACELERADA ela esbarra
 *   (o esbarrão do E3c balança a copa e derruba fruto);
 * - **pedra:** círculo com a altura da pedra;
 * - **tronco caído:** cápsula (segmento + raio) com a altura da casca.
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
 */

import { type Vec2, add, distance, dot, length, mul, normalized, sub } from './vec';
import acoesJson from '../data/acoes.json';

export type TipoColisor = 'arvore' | 'pedra' | 'tronco';

/** Um colisor em px locais (a = b: círculo; a ≠ b: cápsula). Altura em m. */
export interface Colisor {
  tipo: TipoColisor;
  a: Vec2;
  b: Vec2;
  raio: number;
  altura: number;
  /** Árvore: a célula dela na `Mundo` (a cratera tira a árvore e o colisor some junto). */
  celula?: Vec2i;
}

type Vec2i = { x: number; y: number };

/** Colisor em coordenadas de MUNDO (m, x/z), como o plano da flora o entrega. */
export interface ColisorMundo {
  tipo: TipoColisor;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  raio: number;
  altura: number;
}

export interface DefsContato {
  /** O contato novo nasce ligado (o botão CONTATO: NOVO/ANTIGO compara). */
  novo_padrao?: boolean;
  /** Raio do corpo do adulto (m). */
  raio_corpo_m?: number;
  passa_por_cima_m?: number;
  pulo_auto_sobe_m?: number;
  pulo_auto_desce_m?: number;
  contorna_meia_largura_m?: number;
  /** Andando/trotando, a folga extra em volta do tronco da árvore (m). */
  folga_arvore_m?: number;
  /** Quanto à frente (m, além do raio do corpo) ela decide pular. */
  olhar_pulo_m?: number;
  /** O pouso fica esta distância (m) além do obstáculo. */
  pouso_margem_m?: number;
  /** O esbarrão na árvore: quanto tempo (s) e a que fração da velocidade. */
  esbarrao_s?: number;
  esbarrao_fator?: number;
  /** Raio do tronco da árvore em pé (m, × o porte da árvore). */
  raio_arvore_m?: number;
}

export const CONTATO_PADRAO: Required<DefsContato> = {
  novo_padrao: true,
  raio_corpo_m: 0.2,
  passa_por_cima_m: 0.12,
  pulo_auto_sobe_m: 0.45,
  pulo_auto_desce_m: 0.9,
  contorna_meia_largura_m: 0.35,
  folga_arvore_m: 0.2,
  olhar_pulo_m: 0.45,
  pouso_margem_m: 0.2,
  esbarrao_s: 0.3,
  esbarrao_fator: 0.35,
  raio_arvore_m: 0.3,
};

/**
 * Os botões de teste (⚙ › TESTES DA VERSÃO): PULO AUTOMÁTICO ON/OFF e
 * CONTATO NOVO/ANTIGO. Nascem do dado; o `main` passa ao corpo a cada quadro.
 */
export const CONTATO_TESTE = {
  novo: (acoesJson as { contato?: DefsContato }).contato?.novo_padrao ?? CONTATO_PADRAO.novo_padrao,
  puloAuto: (acoesJson as { pular?: { auto_padrao?: boolean } }).pular?.auto_padrao ?? true,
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

/** Contorna ou pula? (a régua do cabeçalho). */
export function decidir(c: Colisor, dir: Vec2, lim: Limites, pxPorM: number): Decisao {
  if (c.tipo !== 'arvore' && c.altura <= lim.passaPorCima) return 'passa';
  if (c.tipo === 'arvore') return 'contorna';
  if (meiaLargura(c, dir, pxPorM) <= lim.contorna) return 'contorna';
  if (c.altura <= lim.sobe) return 'pula';
  return 'alto';
}

/** Distância (px) do ponto ao eixo do colisor. */
export function distanciaAoEixo(p: Vec2, c: Colisor): number {
  const ab = sub(c.b, c.a);
  const l2 = dot(ab, ab);
  if (l2 < 1e-9) return distance(p, c.a);
  const t = Math.max(0, Math.min(1, dot(sub(p, c.a), ab) / l2));
  return distance(p, add(c.a, mul(ab, t)));
}

/** Passo de amostra do corte (px): o mesmo da `Mundo`. */
const PASSO = 2;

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
  const r = cols.map(raioDe);
  const antes = cols.map((c) => distanciaAoEixo(a, c));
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
  private grade = new Map<string, Colisor[]>();
  private sujo = false;
  constructor(readonly celulaPx: number) {}

  tem(grupo: string): boolean {
    return this.grupos.has(grupo);
  }

  definir(grupo: string, lista: readonly Colisor[]): void {
    this.grupos.set(grupo, lista.slice());
    this.sujo = true;
  }

  lista(): Colisor[] {
    return [...this.grupos.values()].flat();
  }

  private indexar(): void {
    this.grade.clear();
    const cp = this.celulaPx;
    for (const c of this.lista()) {
      const x0 = Math.floor((Math.min(c.a.x, c.b.x) - c.raio) / cp);
      const x1 = Math.floor((Math.max(c.a.x, c.b.x) + c.raio) / cp);
      const y0 = Math.floor((Math.min(c.a.y, c.b.y) - c.raio) / cp);
      const y1 = Math.floor((Math.max(c.a.y, c.b.y) + c.raio) / cp);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const k = `${x},${y}`;
          const l = this.grade.get(k);
          if (l) l.push(c);
          else this.grade.set(k, [c]);
        }
      }
    }
    this.sujo = false;
  }

  /** Colisores cuja caixa toca o retângulo de a→b alargado por `margem` px. */
  perto(a: Vec2, b: Vec2, margem: number): Colisor[] {
    if (this.sujo) this.indexar();
    if (this.grade.size === 0) return [];
    const cp = this.celulaPx;
    const x0 = Math.floor((Math.min(a.x, b.x) - margem) / cp);
    const x1 = Math.floor((Math.max(a.x, b.x) + margem) / cp);
    const y0 = Math.floor((Math.min(a.y, b.y) - margem) / cp);
    const y1 = Math.floor((Math.max(a.y, b.y) + margem) / cp);
    const out = new Set<Colisor>();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) for (const c of this.grade.get(`${x},${y}`) ?? []) out.add(c);
    }
    return [...out];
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
}

/** Medidas da malha na escala 1: pedra (meia-largura, altura); tronco caído (comprimento, raio). */
const PEDRA = { raio: 0.85, altura: 0.78 };
const CAIDO: Readonly<Record<string, { comprimento: number; raio: number }>> = {
  Troncos_caidos: { comprimento: 3.7, raio: 0.28 },
  Troncos_caidos_1: { comprimento: 5.2, raio: 0.15 },
  Troncos_caidos_2: { comprimento: 4.3, raio: 0.13 },
  Troncos_caidos_3: { comprimento: 4.0, raio: 0.12 },
};

/**
 * Pedras e troncos caídos do plano da flora viram colisores de MUNDO. O
 * escombro da cratera (sob a água que a enche) fica de fora.
 */
export function colisoresDaFlora(itens: readonly ItemColisor[]): ColisorMundo[] {
  const out: ColisorMundo[] = [];
  for (const it of itens) {
    if (it.escombro) continue;
    const [sx, sy, sz] = [Math.abs(it.escala[0] ?? 1), Math.abs(it.escala[1] ?? 1), Math.abs(it.escala[2] ?? 1)];
    if (it.tipo === 'rocha') {
      const raio = PEDRA.raio * Math.max(sx, sz);
      if (!(raio > 0.03)) continue;
      out.push({ tipo: 'pedra', ax: it.x, az: it.z, bx: it.x, bz: it.z, raio, altura: PEDRA.altura * sy });
    } else if (it.tipo === 'tronco_caido') {
      const m = CAIDO[it.malha] ?? CAIDO.Troncos_caidos;
      const l = m.comprimento * sx;
      const raio = m.raio * Math.max(sy, sz);
      // +X da malha → (cos giro, −sen giro) no chão (o giro do `Quaternion` em Y).
      const dx = Math.cos(it.giro), dz = -Math.sin(it.giro);
      out.push({ tipo: 'tronco', ax: it.x, az: it.z, bx: it.x + dx * l, bz: it.z + dz * l, raio, altura: 2 * raio });
    }
  }
  return out;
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
    const raio = Math.max(0.2, Math.min(0.6, raioArvoreM * (a.porte ?? 1))) * pxPorM;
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
