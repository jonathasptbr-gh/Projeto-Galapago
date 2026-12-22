import type { Plugin } from 'vite';

/** Os JSON de design: a fonte (`dados/`) e as cópias (`web/src/data/`). */
const DADOS = /\/(?:dados|src\/data)\/[^/?]+\.json$/;

/** O valor sem as chaves que começam com `_` (textos para quem edita), em toda a árvore. */
export function semTextos(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(semTextos);
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).filter(([chave]) => !chave.startsWith('_')).map(([chave, v]) => [chave, semTextos(v)]));
}

/**
 * O `_leia` e os outros textos dos dados não vão nos bundles do jogo e do
 * Worker: nenhum código os lê. Só no build; o dev e os testes leem o arquivo
 * inteiro. O Worker tem plugins próprios: entra também em `worker.plugins`.
 */
export function dadosSemTextos(): Plugin {
  return {
    name: 'galapago-dados-sem-textos',
    apply: 'build',
    // Antes do plugin de JSON do Vite, que recebe o texto já sem as chaves.
    enforce: 'pre',
    transform(codigo, id) {
      if (!DADOS.test(id)) return null;
      return { code: JSON.stringify(semTextos(JSON.parse(codigo))), map: null };
    },
  };
}
