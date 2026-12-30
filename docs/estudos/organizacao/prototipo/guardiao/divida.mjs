// "Só desce" sem número escrito à mão: mede a árvore de agora e a da última versão estável com as MESMAS regras.
// Sem TypeScript de propósito: o `tools/docs.mjs` roda no CI sem `pnpm install` e também usa isto.
import { execFileSync } from 'node:child_process';

const git = (raiz, ...a) => execFileSync('git', ['-c', 'safe.directory=*', '-c', 'core.quotePath=false', ...a], { cwd: raiz, maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] });

/** O ponto do `main` de onde este ramo saiu, quando ainda há o que publicar: fecha a brecha entre duas estáveis. */
export function raizDoLote(raiz) {
  try { const m = git(raiz, 'merge-base', 'HEAD', 'origin/main').toString().trim(); return m === git(raiz, 'rev-parse', 'HEAD').toString().trim() ? null : m; } catch { return null; }
}
/** A versão estável mais nova que está atrás de HEAD: só o `main` com tudo verde a ganha, então um push vermelho não vira régua. */
export function regua(raiz) {
  try { return git(raiz, 'describe', '--tags', '--abbrev=0', '--match', 'estavel-*', 'HEAD').toString().trim(); }
  catch { throw new Error('não achei a última versão estável (etiqueta `estavel-…`): rode `git fetch --unshallow --tags origin` (ou só `--tags`) e repita'); }
}

/** Os arquivos de um commit, sem mexer na árvore de trabalho: Map caminho → texto. */
export function arvore(raiz, commit, pastas, quero) {
  const lista = git(raiz, 'ls-tree', '-r', '-z', commit, '--', ...pastas).toString().split('\0').filter(Boolean)
    .map(l => { const [meta, nome] = l.split('\t'); return { nome, sha: meta.split(' ')[2] }; }).filter(x => quero(x.nome));
  if (!lista.length) return new Map();
  const bruto = execFileSync('git', ['-c', 'safe.directory=*', 'cat-file', '--batch'], { cwd: raiz, input: lista.map(x => x.sha).join('\n') + '\n', maxBuffer: 1 << 29 });
  const saida = new Map();
  let p = 0;
  for (const { nome } of lista) {
    const fim = bruto.indexOf(10, p), tam = +bruto.subarray(p, fim).toString().split(' ')[2];
    saida.set(nome, bruto.subarray(fim + 1, fim + 1 + tam).toString('utf8'));
    p = fim + 1 + tam + 1;
  }
  return saida;
}

/**
 * O que os commits depois da régua autorizam: `Divida-sobe: DONO 2 motivo` no rodapé (decisão do operador) dá a folga;
 * um `git revert` devolve o que havia, então a regra dele vira aviso.
 */
export function licencas(mensagens) {
  const folga = {}, motivos = [];
  let reverte = false;
  for (const m of mensagens) {
    if (/^This reverts commit [0-9a-f]{7,}/m.test(m)) reverte = true;
    for (const [, regra, n, motivo] of m.matchAll(/^Divida-sobe: ([A-Z]+) (\d+) (\S+(?: \S+){2,})$/gm)) { folga[regra] = (folga[regra] ?? 0) + +n; motivos.push(`${regra} +${n}: ${motivo}`); }
  }
  return { folga, reverte, motivos };
}
export const mensagens = (raiz, desde) => git(raiz, 'log', '--format=%B%x00', `${desde}..HEAD`).toString().split('\0');

const conta = (xs, k) => { const m = new Map(); for (const x of xs) m.set(k(x), [...(m.get(k(x)) ?? []), x]); return m; };
/** Compara por TOTAL de cada regra (mudar de arquivo não é dívida nova) e aponta pela diferença (o que não havia). */
export function comparar(antes, agora, regras, { folga = {}, reverte = false, novaLiga = null } = {}) {
  const erros = [], avisos = [], placar = [];
  for (const [regra, oQueFazer] of Object.entries(regras)) {
    const a = antes.filter(x => x.regra === regra), b = agora.filter(x => x.regra === regra), sobra = b.length - a.length - (folga[regra] ?? 0);
    placar.push(`${regra} ${b.length}${b.length === a.length ? '' : ` (${b.length > a.length ? '+' : '−'}${Math.abs(b.length - a.length)})`}`);
    if (sobra <= 0) continue;
    // Primeiro sem olhar o arquivo (o que só mudou de lugar não aparece); o que resta é o novo.
    const havia = conta(a, x => x.chave), novos = [];
    for (const [chave, xs] of conta(b, x => x.chave)) {
      const eram = havia.get(chave) ?? [], onde = conta(eram, x => x.arquivo), excesso = xs.length - eram.length;
      if (excesso > 0) novos.push(...xs.filter(x => { const l = onde.get(x.arquivo); if (!l?.length) return true; l.pop(); return false; }).slice(0, excesso));
    }
    // Num círculo, a culpada é a importação que não existia; as outras já estavam lá.
    const culpadas = regra === 'CICLO' && novaLiga ? novos.filter(novaLiga) : [];
    for (const x of (culpadas.length ? culpadas : novos).slice(0, 12)) (reverte ? avisos : erros).push({ ...x, mensagem: `${x.chave}: ${oQueFazer}` });
    (reverte ? avisos : erros).push({ regra, arquivo: 'dívida', linha: 0, mensagem: `subiu de ${a.length} para ${b.length}; ela só desce. Conserte ${sobra} dos apontados acima, ou outros ${sobra} da mesma regra. Subir é decisão do operador: \`Divida-sobe: ${regra} ${sobra} motivo\` no rodapé do commit` });
  }
  return { erros, avisos, placar };
}
