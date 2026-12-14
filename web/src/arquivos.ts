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

/** `caminho` relativo a `public/` (ex.: `data/flora.json`). */
export function urlDoArquivo(caminho: string, base: string = import.meta.env.BASE_URL, mapa: Readonly<Record<string, string>> = MAPA): string {
  const hash = mapa[caminho];
  return `${base}${caminho}${hash ? `?v=${hash}` : ''}`;
}
