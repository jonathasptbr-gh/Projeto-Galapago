/**
 * COMO O JOGO ABRE: um link com `?semente=` (ou `?seed=`) válida entra direto nesse mundo; sem ela, ou com uma que não vale, abre o
 * MENU (`menu.ts`) num mundo sorteado, e com `?menu=` num certo. Toda semente passa por `normalizarSemente`.
 */
import { ANIMAIS, type Animal } from './sim/animal';
import { SEMENTE_MAX, normalizarSemente, origemDaBusca, sementeCruaDaBusca, sementeDaFracao } from './sim/mapa/semente';

/** Parâmetros da URL que dizem o mundo ou o menu. */
const PARAMS_MUNDO = ['semente', 'seed', 'x', 'z', 'menu', 'animal'];

export interface Abertura {
  readonly semente: number;
  /** O canto da janela; só o link o traz. */
  readonly origem: [number, number] | null;
  /** Com quem se abre: o do link (sem ele, `null`, o do corpo) ou, no menu, sempre o primeiro. */
  readonly animal: Animal | null;
  /** `null`: direto no jogo. `aviso`: por que o link não serviu. */
  readonly menu: { readonly aviso: string } | null;
}

export function avisoForaDaFaixa(texto: string): string {
  const t = texto.trim();
  return t === ''
    ? 'Digite uma semente.'
    : `Semente "${t.length > 16 ? `${t.slice(0, 16)}…` : t}" recusada: use um número inteiro de 0 a ${SEMENTE_MAX}.`;
}

/** `sorteio`: fração em [0, 1) da semente sorteada. */
export function decidirAbertura(search: string, sorteio: number): Abertura {
  const crua = sementeCruaDaBusca(search), doLink = crua === null ? null : normalizarSemente(crua);
  const busca = new URLSearchParams(search);
  if (doLink !== null) return { semente: doLink, origem: origemDaBusca(search), animal: ANIMAIS.find((a) => a === busca.get('animal')) ?? null, menu: null };
  return { semente: normalizarSemente(busca.get('menu') ?? '') ?? sementeDaFracao(sorteio), origem: null, animal: ANIMAIS[0], menu: { aviso: crua === null ? '' : `Link: ${avisoForaDaFaixa(crua)}` } };
}

function trocarMundo(href: string, por: Readonly<Record<string, number | string>>): string {
  const url = new URL(href);
  for (const p of PARAMS_MUNDO) url.searchParams.delete(p);
  for (const [p, v] of Object.entries(por)) url.searchParams.set(p, String(v));
  return url.toString();
}
/** O menu num mundo sorteado; o resto da URL fica. */
export const urlSemMundo = (href: string): string => trocarMundo(href, {});
/** O menu neste mundo. */
export const urlDoMenu = (href: string, semente: number): string => trocarMundo(href, { menu: semente });
/** Direto neste mundo, com este animal; `canto`: o da janela. */
export const urlDoMundo = (href: string, semente: number, animal: Animal, canto?: readonly [number, number]): string =>
  trocarMundo(href, { semente, animal, ...(canto && { x: canto[0], z: canto[1] }) });
