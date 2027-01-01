/**
 * COMO O JOGO ABRE: um link com `?semente=` (ou `?seed=`) válida entra direto nesse mundo; sem ela, ou com uma que não vale, abre o
 * MENU (`menu.ts`) num mundo sorteado, e com `?menu=` num certo. Toda semente passa por `normalizarSemente`.
 */
import { SEMENTE_MAX, normalizarSemente, origemDaBusca, sementeCruaDaBusca, sementeDaFracao } from './sim/mapa/semente';

/** Parâmetros da URL que dizem o mundo ou o menu. */
const PARAMS_MUNDO = ['semente', 'seed', 'x', 'z', 'menu'];

export interface Abertura {
  readonly semente: number;
  /** O canto da janela; só o link o traz. */
  readonly origem: [number, number] | null;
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
  if (doLink !== null) return { semente: doLink, origem: origemDaBusca(search), menu: null };
  const doMenu = normalizarSemente(new URLSearchParams(search).get('menu') ?? '');
  return { semente: doMenu ?? sementeDaFracao(sorteio), origem: null, menu: { aviso: crua === null ? '' : `Link: ${avisoForaDaFaixa(crua)}` } };
}

function trocarMundo(href: string, por: Readonly<Record<string, number>>): string {
  const url = new URL(href);
  for (const p of PARAMS_MUNDO) url.searchParams.delete(p);
  for (const [p, v] of Object.entries(por)) url.searchParams.set(p, String(v));
  return url.toString();
}
/** O menu num mundo sorteado; o resto da URL fica. */
export const urlSemMundo = (href: string): string => trocarMundo(href, {});
/** O menu neste mundo. */
export const urlDoMenu = (href: string, semente: number): string => trocarMundo(href, { menu: semente });
/** Direto neste mundo; `canto`: o da janela. */
export const urlDoMundo = (href: string, semente: number, canto?: readonly [number, number]): string =>
  trocarMundo(href, { semente, ...(canto && { x: canto[0], z: canto[1] }) });
