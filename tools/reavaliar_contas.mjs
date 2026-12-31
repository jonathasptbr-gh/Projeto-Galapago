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

/** O título diz conserto: bug, fix, conserto, correção, corrige, retrabalho, reverte, o código de um bug (`B12`) ou começa por refaz ou desfaz (no meio, é o jogo que refaz a sombra). */
export const CONSERTO = /(?<![\p{L}\p{N}])(?:bugs?|(?:hot)?fix(?:es|ed)?|consert\p{L}*|corre[cç][aãoõ]\p{L}*|corrig\p{L}*|retrabalh\p{L}*|(?<=(?:^|:)\s*)(?:refaz|desfaz)\p{L}*|revert\p{L}*|B\d+\p{L}?)(?![\p{L}\p{N}])/iu;
/** Achado da revisão, consertado antes de publicar, é o método funcionando: o lote dela sai da conta; a correção dela conta como commit comum. */
export const LOTE_DA_REVISAO = /lote \d+ da revis/i, DA_REVISAO = /(?:corre|consert|achad)\p{L}+ da revis|^[^:]*, (?:da )?revis|\([^)]*revis\p{L}+\)/iu;

/** Que parte dos commits que tocam o código do jogo (`{ assunto, files }`) é conserto. Merge não traz arquivo e fica fora. */
export function contarRetrabalho(commits) {
  const doJogo = commits.filter((c) => c.files.some((f) => f.startsWith('web/src/')) && !LOTE_DA_REVISAO.test(c.assunto));
  const casos = doJogo.filter((c) => CONSERTO.test(c.assunto) && !DA_REVISAO.test(c.assunto)).length;
  return { total: doJogo.length, casos, share: doJogo.length ? casos / doJogo.length : 0 };
}

/** `vermelho`, `amarelo` ou `null`, a partir de cada limite. */
export const nivelDe = (valor, { amarelo, vermelho }) => (valor >= vermelho ? 'vermelho' : valor >= amarelo ? 'amarelo' : null);
