// "Só desce" sem número escrito à mão: mede a árvore de agora e a de antes com as MESMAS regras (`tools/padrao.mjs`).
// Usado pelo guardião do código (`tools/codigo.mjs`). Só lê o git; não mexe na árvore de trabalho.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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

/**
 * O ponto do `main` de onde este lote saiu: pega a dívida que voltou entre duas estáveis. No push o `origin/main` do CI
 * já é o HEAD, e o ponto é o que estava lá antes (`before` do evento). Sem nenhum dos dois, não há.
 */
export function raizDoLote(raiz, evento = process.env.GITHUB_EVENT_PATH) {
  const base = ref => { try { return linhaDe(raiz, 'merge-base', 'HEAD', ref); } catch { return null; } };
  const ponto = base('origin/main');
  if (!evento || ponto !== linhaDe(raiz, 'rev-parse', 'HEAD')) return ponto;
  const { before } = JSON.parse(readFileSync(evento, 'utf8'));
  return (before && base(before)) ?? ponto;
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
/** Os `git revert` que valem: desfazem algo de antes da régua (o que nasceu e saiu depois dela já dá zero) e não foram revertidos. */
export function reverts(raiz, desde) {
  const commits = git(raiz, ['log', '--format=%H %B%x00', `${desde}..HEAD`]).toString().split('\0').map(t => t.trim()).filter(Boolean);
  const alvo = t => /^This reverts commit ([0-9a-f]{7,})/m.exec(t)?.[1];
  const deAntes = sha => { try { git(raiz, ['merge-base', '--is-ancestor', sha, desde]); return true; } catch { return false; } };
  return commits.filter(t => alvo(t) && !commits.some(c => alvo(c) && t.startsWith(alvo(c))) && deAntes(alvo(t))).map(t => t.slice(0, t.indexOf(' ')));
}

const VALE = /^Divida-sobe: ([A-Z]+) (\d+) \S+(?: \S+){2,}$/;
/** O que os commits depois da régua autorizam: `Divida-sobe: DONO 2 motivo`, com o motivo em três palavras ou mais. */
export function licencas(textos) {
  const folga = {};
  for (const l of textos.flatMap(t => t.split('\n'))) {
    const [, regra, n] = VALE.exec(l) ?? [];
    if (regra) folga[regra] = (folga[regra] ?? 0) + Number(n);
  }
  return folga;
}

/** As linhas `Divida-sobe` que não valeram: quem as escreveu precisa saber. */
export const tortas = textos => textos.flatMap(t => t.split('\n')).filter(l => /^\W*divida-sobe\b/i.test(l) && !VALE.test(l));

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
export function comparar(antes, agora, regras, { folga = {}, culpada = () => true } = {}) {
  const erros = [], placar = [];
  for (const [regra, oQueFazer] of Object.entries(regras)) {
    const a = antes.filter(x => x.regra === regra), b = agora.filter(x => x.regra === regra), sobra = b.length - a.length - (folga[regra] ?? 0);
    placar.push(`${regra} ${b.length}${b.length === a.length ? '' : ` (${b.length > a.length ? '+' : '−'}${Math.abs(b.length - a.length)})`}`);
    if (sobra <= 0) continue;
    const todos = novos(a, b), certos = todos.filter(culpada), mostrar = certos.length ? certos : todos;
    for (const x of mostrar.slice(0, MOSTRA)) erros.push({ ...x, mensagem: `${x.chave}: ${oQueFazer}` });
    const conserte = mostrar.length < todos.length ? 'desfaça o que está apontado acima, que trouxe o resto' : `conserte ${sobra} da mesma regra (${mostrar.length > MOSTRA ? `${MOSTRA} dos ${mostrar.length} novos estão` : 'os novos estão'} acima)`;
    erros.push({ regra, arquivo: 'dívida', linha: 0, mensagem: `subiu de ${a.length} para ${b.length}, e ela só desce: ${conserte}. Subir é decisão do operador, ou conserto de defeito dito no relatório: \`Divida-sobe: ${regra} ${sobra} motivo\` numa linha do commit, com o motivo em três palavras ou mais` });
  }
  return { erros, placar };
}
