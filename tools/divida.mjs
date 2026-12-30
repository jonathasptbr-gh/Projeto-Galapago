// "Só desce" sem número escrito à mão: mede a árvore de agora e a de antes com as MESMAS regras (`tools/padrao.mjs`).
// Usado pelo guardião do código (`tools/codigo.mjs`). Só lê o git; não mexe na árvore de trabalho.
import { execFileSync } from 'node:child_process';

const git = (raiz, args, input) => execFileSync('git', ['-c', 'safe.directory=*', '-c', 'core.quotePath=false', ...args],
  { cwd: raiz, input, maxBuffer: 1 << 29, stdio: ['pipe', 'pipe', 'pipe'] });
const linhaDe = (raiz, ...args) => git(raiz, args).toString().trim();

/** A versão estável mais nova atrás de HEAD: só o `main` com tudo verde a ganha, então push vermelho não vira régua. */
export function ultimaEstavel(raiz) {
  try { return linhaDe(raiz, 'describe', '--tags', '--abbrev=0', '--match', 'estavel-*', 'HEAD'); } catch { /* explica abaixo */ }
  let raso = false;
  try { raso = linhaDe(raiz, 'rev-parse', '--is-shallow-repository') === 'true'; } catch { /* nem é um clone */ }
  throw new Error(`a dívida se compara com a última versão estável (etiqueta \`estavel-…\`), e este clone não a alcança: rode \`git fetch ${raso ? '--unshallow ' : ''}--tags origin\` e repita`);
}

/** O ponto do `main` de onde este lote saiu: pega a dívida que voltou entre duas estáveis. Sem `origin/main`, não há. */
export function raizDoLote(raiz) {
  try { return linhaDe(raiz, 'merge-base', 'HEAD', 'origin/main'); } catch { return null; }
}

/** Os arquivos de um commit: Map caminho → texto. */
export function arvore(raiz, commit, pastas, quero) {
  const lista = git(raiz, ['ls-tree', '-r', '-z', commit, '--', ...pastas]).toString().split('\0').filter(Boolean)
    .map(l => { const [meta, nome] = l.split('\t'); return { nome, sha: meta.split(' ')[2] }; }).filter(x => quero(x.nome));
  const arquivos = new Map();
  if (!lista.length) return arquivos;
  const bruto = git(raiz, ['cat-file', '--batch'], lista.map(x => `${x.sha}\n`).join(''));
  let p = 0;
  for (const { nome } of lista) {
    // `<sha> blob <tamanho>\n<conteúdo>\n`
    const fim = bruto.indexOf(10, p), tamanho = Number(bruto.subarray(p, fim).toString().split(' ')[2]);
    arquivos.set(nome, bruto.subarray(fim + 1, fim + 1 + tamanho).toString('utf8'));
    p = fim + 1 + tamanho + 1;
  }
  return arquivos;
}

export const mensagens = (raiz, desde) => git(raiz, ['log', '--format=%B%x00', `${desde}..HEAD`]).toString().split('\0');

/**
 * O que os commits depois da régua autorizam: `Divida-sobe: DONO 2 motivo` no rodapé dá a folga;
 * um `git revert` devolve o que havia, então ali a dívida só avisa.
 */
export function licencas(textos) {
  const folga = {};
  let reverte = false;
  for (const t of textos) {
    if (/^This reverts commit [0-9a-f]{7,}/m.test(t)) reverte = true;
    for (const [, regra, n] of t.matchAll(/^Divida-sobe: ([A-Z]+) (\d+) \S+(?: \S+){2,}$/gm)) folga[regra] = (folga[regra] ?? 0) + Number(n);
  }
  return { folga, reverte };
}

const agrupa = (xs, chave) => {
  const m = new Map();
  for (const x of xs) m.set(chave(x), [...(m.get(chave(x)) ?? []), x]);
  return m;
};

/** Os achados que não havia: primeiro sem olhar o arquivo, para o que só mudou de lugar não aparecer. */
function novos(antes, agora) {
  const havia = agrupa(antes, x => x.chave), saida = [];
  for (const [chave, xs] of agrupa(agora, x => x.chave)) {
    const eram = havia.get(chave) ?? [], porArquivo = agrupa(eram, x => x.arquivo);
    if (xs.length <= eram.length) continue;
    saida.push(...xs.filter(x => !porArquivo.get(x.arquivo)?.pop()).slice(0, xs.length - eram.length));
  }
  return saida;
}

const MOSTRA = 12;
/**
 * Compara pelo TOTAL de cada regra (mudar de arquivo não é dívida nova). `regras`: nome → o que fazer;
 * `culpada(x)`: num círculo, diz se a importação já existia (as outras do círculo só foram apanhadas por ela).
 */
export function comparar(antes, agora, regras, { folga = {}, reverte = false, culpada = () => true } = {}) {
  const erros = [], avisos = [], placar = [];
  const saida = reverte ? avisos : erros;
  for (const [regra, oQueFazer] of Object.entries(regras)) {
    const a = antes.filter(x => x.regra === regra), b = agora.filter(x => x.regra === regra), sobra = b.length - a.length - (folga[regra] ?? 0);
    placar.push(`${regra} ${b.length}${b.length === a.length ? '' : ` (${b.length > a.length ? '+' : '−'}${Math.abs(b.length - a.length)})`}`);
    if (sobra <= 0) continue;
    const todos = novos(a, b), certos = todos.filter(culpada), mostrar = certos.length ? certos : todos;
    for (const x of mostrar.slice(0, MOSTRA)) saida.push({ ...x, mensagem: `${x.chave}: ${oQueFazer}` });
    const conserte = mostrar.length < todos.length ? 'desfaça o que está apontado acima, que trouxe o resto' : `conserte ${sobra} da mesma regra (${mostrar.length > MOSTRA ? `${MOSTRA} dos ${mostrar.length} novos estão` : 'os novos estão'} acima)`;
    saida.push({ regra, arquivo: 'dívida', linha: 0, mensagem: `subiu de ${a.length} para ${b.length}, e ela só desce: ${conserte}. Subir é decisão do operador, ou conserto de defeito dito no relatório: \`Divida-sobe: ${regra} ${sobra} motivo\` no rodapé do commit` });
  }
  return { erros, avisos, placar };
}
