// tools/reavaliar_contas.mjs — a classificação dos commits do reavaliar.mjs,
// pura (sem git), para os testes.
export const CAMINHOS_PRODUTO = ['web/src/', 'web/tests/', 'web/e2e/', 'dados/'];
export const PRODUTO = new RegExp(`^(${CAMINHOS_PRODUTO.join('|')})`);
export const DOC = /^(docs\/|AGENTS\.md|README\.md|CLAUDE\.md|SECURITY\.md|LICENSE|\.github\/)/;

/**
 * Cada commit (lista de arquivos) é PRODUTO (toca o jogo, sem ser só docs),
 * SÓ-DOCS, MISTO (docs + outra coisa que não o produto) ou OUTROS (nem docs
 * nem produto: `tools/`, `web/public/`, `arte/`). OUTROS fica fora da parcela
 * de documentação (RV-B B26): regenerar um asset não é escrever doc.
 */
export function classificar(files) {
  const docOnly = files.length > 0 && files.every((f) => DOC.test(f));
  const produto = files.some((f) => PRODUTO.test(f));
  if (docOnly) return 'soDocs';
  if (produto) return 'produto';
  if (files.some((f) => DOC.test(f))) return 'misto';
  return 'outros';
}

export function contarCommits(listas) {
  const n = { total: listas.length, produto: 0, misto: 0, soDocs: 0, outros: 0 };
  for (const files of listas) n[classificar(files)]++;
  const base = n.total - n.outros;
  return { ...n, docsShare: base ? (n.soDocs + n.misto / 2) / base : 0 };
}
