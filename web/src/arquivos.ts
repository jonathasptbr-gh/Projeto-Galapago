/**
 * URLs dos arquivos de `public/` (dados de flora, modelo) com `?v=<hash>` do
 * conteúdo (C-L4). O build põe o mapa `caminho → hash` em
 * `__GALAPAGO_ARQUIVOS__` (`build/service_worker.ts`); o service worker guarda
 * cada conteúdo pela sua chave, então a página de uma versão nunca recebe o
 * dado de outra, e um arquivo que não mudou não é baixado de novo. No dev e
 * nos testes não há mapa: a URL fica sem `?v`.
 */
declare const __GALAPAGO_ARQUIVOS__: Record<string, string> | undefined;

const MAPA: Readonly<Record<string, string>> =
  typeof __GALAPAGO_ARQUIVOS__ !== 'undefined' && __GALAPAGO_ARQUIVOS__ ? __GALAPAGO_ARQUIVOS__ : {};

declare global {
  interface Window {
    /** A tela de carga (o script do <head> em `index.html`). */
    galapagoCarga?: {
      /** Os últimos erros soltos, para o registro. */
      readonly erros: readonly string[];
      /** Recomeça a espera do aviso de demora. */
      esperar(): void;
      falhou(texto: string): void;
      semRede(): void;
      /** A flora não veio inteira: cumpre se o jogador entrar assim mesmo. */
      semMata(): Promise<void>;
      chegou(): void;
    };
  }
}

/** Um arquivo da abertura não veio, mesmo tentando de novo. */
export class FalhaAoBaixar extends Error {}
/** O servidor respondeu que não tem: tentar de novo não resolve. */
class RespostaRecusada extends Error {}

/** Esperas (ms) entre as tentativas de baixar um arquivo da abertura. */
const ESPERAS_MS = [400, 1200, 3000];

let entrada: Promise<unknown> | null = null;
/** Até `p`, o que se baixa é adiantado: quem gasta as tentativas espera a entrada do jogador e recomeça. */
export function adiantarAte(p: Promise<unknown>): void {
  entrada = p;
  const acabou = (): void => { if (entrada === p) entrada = null; };
  p.then(acabou, acabou);
}

/** Faz `pedir` até dar certo; na última falha lança `FalhaAoBaixar`. */
export async function comTentativas<T>(pedir: () => Promise<T>, esperas: readonly number[] = ESPERAS_MS): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await pedir();
    } catch (erro) {
      if (i >= esperas.length && entrada && !(erro instanceof RespostaRecusada)) {
        await entrada;
        i = -1;
        continue;
      }
      if (i >= esperas.length || erro instanceof RespostaRecusada) {
        throw new FalhaAoBaixar(erro instanceof Error ? erro.message : String(erro), { cause: erro });
      }
      await new Promise((r) => setTimeout(r, esperas[i]));
    }
  }
}

/** Um JSON de `public/`, inteiro: a queda no meio do corpo também tenta de novo. */
export function baixarJson(caminho: string): Promise<unknown> {
  const url = urlDoArquivo(caminho);
  return comTentativas(async () => {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new RespostaRecusada(`HTTP ${resposta.status} em ${url}`);
    return resposta.json() as Promise<unknown>;
  });
}

/** Um arquivo de `public/` gravado em gzip, já aberto (o gzip confere o corpo inteiro). */
export function baixarComprimido(caminho: string): Promise<Uint8Array> {
  const url = urlDoArquivo(caminho);
  return comTentativas(async () => {
    const resposta = await fetch(url);
    if (!resposta.ok) throw new RespostaRecusada(`HTTP ${resposta.status} em ${url}`);
    // O navegador descomprime fora da thread principal; o antigo, sem isso, usa o `fflate` do three.
    if (typeof DecompressionStream === 'undefined') {
      const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
      return gunzipSync(new Uint8Array(await resposta.arrayBuffer()));
    }
    return new Uint8Array(await new Response(resposta.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  });
}

/** `caminho` relativo a `public/` (ex.: `data/flora.json`). */
export function urlDoArquivo(caminho: string, base: string = import.meta.env.BASE_URL, mapa: Readonly<Record<string, string>> = MAPA): string {
  const hash = mapa[caminho];
  return `${base}${caminho}${hash ? `?v=${hash}` : ''}`;
}
