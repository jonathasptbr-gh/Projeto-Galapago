import type { ObjetoMapa } from './mundo';
import type { Vec2 } from './vec';

/** Alvo que reage ao golpe (criatura, boneco de teste): posição, raio e empurrão. */
export interface AlvoReativo {
  pos: Vec2;
  raio: number;
  alvoVisivel?(): boolean;
  empurrar?(dir: Vec2, forca: number): void;
}

export interface Alvo {
  id: string;
  tipo: string;
  pos: Vec2;
  raio: number;
  travavel: boolean;
  dados: ObjetoMapa | AlvoReativo;
}

export interface MundoCentro {
  centro(c: { x: number; y: number }): Vec2;
}

export function montar(objetos: ObjetoMapa[], reativos: AlvoReativo[], mundo: MundoCentro): Alvo[] {
  const out: Alvo[] = [];
  for (const o of objetos) {
    const c = { x: o.celula[0], y: o.celula[1] };
    const pos = mundo.centro(c);
    out.push({
      id: `${o.tipo}:${c.x},${c.y}`,
      tipo: o.tipo ?? '',
      pos: { x: pos.x, y: pos.y + 6 },
      raio: 14,
      // B34: objeto do mapa (árvore, tronco, ponto de interesse) NÃO é alvo da
      // rota — a árvore é só obstáculo. Antes `o.tipo === 'arvore'` punha uma
      // marca de batida em cada árvore que a rota roçava ("atacava" a árvore).
      travavel: false,
      dados: o,
    });
  }
  reativos.forEach((a, i) => {
    out.push({
      id: `reativo:${i}`,
      tipo: 'reativo',
      pos: { ...a.pos },
      raio: a.raio,
      travavel: visivel(a),
      dados: a,
    });
  });
  return out;
}

function visivel(dados: unknown): boolean {
  if (!dados || typeof dados !== 'object') return false;
  const d = dados as AlvoReativo;
  if (typeof d.alvoVisivel === 'function') return d.alvoVisivel();
  return true;
}

/**
 * O índice por id de cada lista de alvos, montado na primeira busca. A lista é
 * trocada inteira por `montar`; o tamanho confere quem acrescente ou tire no lugar.
 */
const INDICES = new WeakMap<readonly Alvo[], { n: number; ids: Map<string, Alvo> }>();

export function porId(out: readonly Alvo[], id: string): Alvo | null {
  let ix = INDICES.get(out);
  if (ix === undefined || ix.n !== out.length) {
    ix = { n: out.length, ids: new Map() };
    // Id repetido: vale o primeiro.
    for (const a of out) if (!ix.ids.has(a.id)) ix.ids.set(a.id, a);
    INDICES.set(out, ix);
  }
  return ix.ids.get(id) ?? null;
}

export function posDe(out: readonly Alvo[], id: string): Vec2 {
  return porId(out, id)?.pos ?? { x: 0, y: 0 };
}

export function empurrar(out: readonly Alvo[], id: string, dir: Vec2, forca: number): boolean {
  const a = porId(out, id);
  if (!a || !reage(a)) return false;
  const dados = a.dados as AlvoReativo;
  if (typeof dados.empurrar !== 'function') return false;
  dados.empurrar(dir, forca);
  return true;
}

export function reage(a: Alvo): boolean {
  const dados = a.dados as AlvoReativo;
  if (!dados || typeof dados.empurrar !== 'function') return false;
  if (typeof dados.alvoVisivel === 'function') return dados.alvoVisivel();
  return true;
}

/** O que um golpe do corpo pode acertar. */
export type TipoDeAlvo = 'bicho' | 'tronco' | 'cortado' | 'pedra';
/** O alvo vivo do golpe do corpo (`sim/golpes`): quem o lista o põe no lugar de agora. A `pos` é em metros de mundo, e a força, em m/s. */
export interface AlvoDeGolpe {
  readonly id: string;
  readonly tipo: TipoDeAlvo;
  /** O ponto dele mais perto de quem procura. */
  readonly pos: Vec2;
  readonly raio: number;
  /** O que pesa a quem o pega em `pos`: o comprido, menos pela ponta. */
  readonly kg: number;
  /** Quanto está acima do chão (m). */
  readonly alto: number;
  /** A altura em que está no mundo (m), se não é a do chão dali. */
  readonly y?: number;
  /** Dá para segurar na boca? O que não dá é derrubado. */
  readonly segura: boolean;
  /** Pequeno demais para se mirar com outro por perto. */
  readonly miudo: boolean;
  /** Já no chão, ou já soprado, de outro golpe. */
  readonly caido: boolean;
  /** Não tem ponta que arraste atrás: ou sai inteiro do chão, ou se arrasta com a boca nele. Só se pega encostando a boca. */
  readonly inteiro?: boolean;
  /** Não cabe ao lado de quem o leva: por leve que seja, só vai puxado, de costas. */
  readonly soPuxado?: boolean;
  /** `kg`: o peso de quem bate, para o que é de arrastar. */
  empurrar(dir: Vec2, forca: number, zonzoS?: number, kg?: number): void;
  /** `onde`: o ponto da casca em que a boca está (m, mundo); `arrasta`: pesa demais para ir com ela, e só vai puxado. */
  prender(onde?: { readonly x: number; readonly y: number; readonly z: number }, arrasta?: boolean): void;
  /** Para onde, da boca, vai o que está nela com a outra ponta no chão (unitário): quem o leva não passa por cima. `abre`: quanto (rad) ele toma para cada lado dali, se é largo; `pe`: de que lado do meio dele (rad) está a ponta do chão. */
  atras?(): (Vec2 & { readonly abre?: number; readonly pe?: number }) | null;
  /** Onde está agora o ponto da casca em que a boca o pegou, em `saida`. */
  mordido?(saida: { x: number; y: number; z: number }): boolean;
  /** Um quadro na boca, que está em `boca`, a `alto` do chão; `quanto` (0 a 1) do que falta até ela. `false`: escapou, ou não existe mais. */
  levar(boca: { readonly x: number; readonly z: number }, alto: number, quanto: number): boolean;
  /** `de`: onde está quem o solta. */
  soltar(de: { readonly x: number; readonly z: number }): void;
  /** Onde a boca de quem está em `de` pega o que não sai do lugar (m, mundo), em `saida`. Sem isto, a forma dele basta. */
  casca?(de: { readonly x: number; readonly z: number }, saida: { x: number; y: number; z: number }): boolean;
  /** Pesado demais: puxado para `dir` com tanto da força (0 a 1; 0 o deixa voltar), anda quanto (m)? */
  ceder?(dir: Vec2, forca: number): number;
}
/** Chama `visita` para cada um dos tipos pedidos a até `raio` (m) do ponto. O alvo só vale com a `pos` de agora. */
export type CadaAlvo = (x: number, z: number, raio: number, atinge: readonly TipoDeAlvo[], visita: (a: AlvoDeGolpe) => void) => void;
