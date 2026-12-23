import { clamp01 } from './rng';
import { type Vec2, distance } from './vec';

/**
 * TOQUE, MARCA E HABILIDADES (E2b, 2026-12-17;
 * docs/guias/criatura.md#toque-marca-e-habilidades-e2b). Regra pura: o que um
 * toque simples faz, dado o que é tocável e o que está marcado.
 *
 * - O toque só vale num ALVO VÁLIDO ("tocável"): marca. Toque em lugar
 *   nenhum não anda (andar é só pelo traço).
 * - A marca é uma TRAVA DE MIRA: com um INIMIGO marcado, cada toque fora de
 *   um tocável ATIRA nele. Sem inimigo marcado e com FOGO, atira para o
 *   destino do traço em curso (R42); sem fogo ou sem traço, nada acontece.
 * - Tocar de novo no alvo marcado desmarca; tocar noutro troca.
 * - O próprio animal é tocável: o toque nele é dele (E3b: dormir/acordar).
 */

/** Tipo do tocável: inimigo (predador, presa) leva tiro; comida só marca. */
export type TipoTocavel = 'inimigo' | 'comida' | 'animal';

export interface Tocavel {
  id: string;
  tipo: TipoTocavel;
  /** Posição na sim (px). */
  pos: Vec2;
  /** Raio do corpo (px). */
  raio: number;
  /** Onde o MEIO do corpo aparece no plano em que o dedo é lido (`pontoVisto`); sem ele, só o pé conta. */
  visto?: Vec2;
}

/**
 * O dedo é lido no plano do chão DELA. Um ponto `alturaM` acima desse plano (o
 * corpo do bicho, ou ele inteiro num barranco) aparece deslocado para longe da
 * câmera: `olhar` é o rumo da câmera (y para baixo é negativo). O deslocamento
 * é em px da sim.
 */
export function pontoVisto(pos: Vec2, alturaM: number, olhar: { x: number; y: number; z: number }, px: number): Vec2 {
  if (!(olhar.y < -1e-3) || !Number.isFinite(alturaM)) return { ...pos };
  const k = (alturaM / -olhar.y) * px;
  return { x: pos.x + olhar.x * k, y: pos.y + olhar.z * k };
}

/** Distância do ponto ao que se vê do tocável: do pé ao meio do corpo. */
function distanciaVista(p: Vec2, t: Tocavel): number {
  if (!t.visto) return distance(p, t.pos);
  const dx = t.visto.x - t.pos.x, dy = t.visto.y - t.pos.y;
  const l2 = dx * dx + dy * dy;
  const k = l2 > 0 ? clamp01(((p.x - t.pos.x) * dx + (p.y - t.pos.y) * dy) / l2) : 0;
  return distance(p, { x: t.pos.x + dx * k, y: t.pos.y + dy * k });
}

export type ResultadoToque =
  | { acao: 'marcar'; id: string; tipo: TipoTocavel }
  | { acao: 'desmarcar'; id: string }
  /** `id` vazio: sem inimigo marcado, no destino do caminho. */
  | { acao: 'tiro'; id: string }
  | { acao: 'animal' }
  | { acao: 'nada'; motivo: string };

/**
 * O tocável sob o dedo: o mais perto do ponto cuja borda (raio + folga) o
 * alcança. A folga é a do dedo (o bicho anda e o dedo é grosso).
 */
export function tocavelEm(ponto: Vec2, tocaveis: readonly Tocavel[], folgaPx: number): Tocavel | null {
  let melhor: Tocavel | null = null;
  let melhorD = Infinity;
  for (const t of tocaveis) {
    const d = distanciaVista(ponto, t) - t.raio;
    if (d <= folgaPx && d < melhorD) {
      melhor = t;
      melhorD = d;
    }
  }
  return melhor;
}

/**
 * Decide o toque. `ponto` é o chão sob o dedo (px da sim) ou `null` quando o
 * dedo não projeta no chão; `marcaId` é o alvo marcado ('' = nenhum);
 * `destino`, o fim do caminho que o jogador fez (`Corpo.destinoDoTraco`);
 * `comFogo`, se há FOGO e fome para ele: sem um dos dois e sem inimigo marcado,
 * o toque no vazio não a para nem gasta nada.
 */
export function resolverToque(
  ponto: Vec2 | null,
  tocaveis: readonly Tocavel[],
  marcaId: string,
  folgaPx: number,
  destino: Vec2 | null = null,
  comFogo = false
): ResultadoToque {
  const marcado = marcaId ? tocaveis.find((t) => t.id === marcaId) ?? null : null;
  const sob = ponto ? tocavelEm(ponto, tocaveis, folgaPx) : null;
  if (sob) {
    if (sob.tipo === 'animal') return { acao: 'animal' };
    if (marcado && sob.id === marcado.id) return { acao: 'desmarcar', id: sob.id };
    return { acao: 'marcar', id: sob.id, tipo: sob.tipo };
  }
  if (marcado && marcado.tipo === 'inimigo') return { acao: 'tiro', id: marcado.id };
  if (destino && comFogo) return { acao: 'tiro', id: '' };
  return { acao: 'nada', motivo: marcado ? 'marca sem tiro' : 'sem marca' };
}

/** A marca ainda vale? (o alvo sumiu ou morreu: sai sozinha). */
export function marcaValida(marcaId: string, tocaveis: readonly Tocavel[]): boolean {
  return marcaId !== '' && tocaveis.some((t) => t.id === marcaId && t.tipo !== 'animal');
}

// ------------------------------------------------------------- seletor

/** As quatro habilidades por gesto, cada uma no seletor de ⚙. */
export type Habilidade = 'fogo' | 'cratera' | 'agua' | 'vento';
export const HABILIDADES_GESTO: readonly Habilidade[] = ['fogo', 'cratera', 'agua', 'vento'];

/** Gesto de cada habilidade (rótulo do seletor e do guia). */
export const GESTO_DA_HABILIDADE: Record<Habilidade, string> = {
  fogo: 'TIRO',
  cratera: 'SEGURAR PARADO',
  agua: 'CORRER',
  vento: 'BOTE',
};

export type Seletor = Record<Habilidade, boolean>;

/** R42: quem atira fogo não se queima, em chama nenhuma, mesmo com fome. */
export function imuneAoFogo(s: Pick<Seletor, 'fogo'>): boolean {
  return s.fogo;
}

/** Chave de cada habilidade no `localStorage`. */
export function chaveHabilidade(h: Habilidade): string {
  return `galapago-hab-${h}`;
}

/** Valor salvo → ligado; ausente ou estranho, o padrão (o jogo passa false: todas desligadas). */
export function seletorInicial(ler: (chave: string) => string | null, padrao = true): Seletor {
  const out = {} as Seletor;
  for (const h of HABILIDADES_GESTO) {
    const v = ler(chaveHabilidade(h));
    out[h] = v === '1' ? true : v === '0' ? false : padrao;
  }
  return out;
}

// ------------------------------------------------------------- bote

/**
 * Para onde o BOTE vai: com um alvo marcado a até `miraX` × o comprimento do
 * bote, mira nele e o salto se ajusta para cair no alvo (mais perto encurta,
 * mais longe estica até o teto); senão, andando pela rota (B36), cai em
 * `naRota` — o ponto do caminho no fim do alcance, contado pela rota; senão
 * pula reto na direção `dir`, no comprimento do bote. O comprimento não finito
 * vira 0 (B37: o bote nunca devolve um destino inválido).
 */
export function destinoDoBote(
  de: Vec2,
  dir: Vec2,
  comprimento: number,
  miraX: number,
  alvo: Vec2 | null,
  naRota: Vec2 | null = null
): { ate: Vec2; mirou: boolean } {
  if (alvo && Number.isFinite(alvo.x) && Number.isFinite(alvo.y)) {
    const d = distance(de, alvo);
    if (d <= comprimento * miraX) return { ate: { ...alvo }, mirou: true };
  }
  // B36: andando pela rota, o ponto do caminho no fim do alcance (atalho).
  if (naRota && Number.isFinite(naRota.x) && Number.isFinite(naRota.y)) return { ate: { ...naRota }, mirou: false };
  const l = Math.hypot(dir.x, dir.y);
  const u = l > 1e-6 && Number.isFinite(l) ? { x: dir.x / l, y: dir.y / l } : { x: 1, y: 0 };
  const c = Number.isFinite(comprimento) ? Math.max(comprimento, 0) : 0;
  return { ate: { x: de.x + u.x * c, y: de.y + u.y * c }, mirou: false };
}
