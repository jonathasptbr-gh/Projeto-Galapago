#!/usr/bin/env node
// Junta os lotes prontos numa atualização só, cada um com os seus commits, e acha o lote que quebrou o conjunto.
//   node tools/juntar.mjs conferir <ramo>…              conflitos de cada lote com o main e entre eles; não grava nada
//   node tools/juntar.mjs juntar <destino> <ramo>…      cria o ramo local <destino>: origin/main e um merge por lote
//   node tools/juntar.mjs culpado <ramo>… -- <comando>  roda o comando em conjuntos menores até achar o lote
// Os ramos se leem de origin/ (rode `git fetch origin` antes); `--base <commit>` troca o origin/main. A árvore de
// trabalho não muda: a junção se faz nos objetos do git, e o `culpado` usa um clone de trabalho temporário.
// Tirar um lote do conjunto publicado: `git revert -m 1 <merge do lote>`.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.JUNTAR_RAIZ ?? fileURLToPath(new URL('..', import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sha = (ref) => git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
/** O commit de um ramo: o de origin/, ou o nome como veio (ramo local, SHA). */
const achar = (ramo) => {
  for (const ref of [`origin/${ramo}`, ramo]) try { return sha(ref); } catch { /* tenta o próximo */ }
  throw new Error(`ramo que não existe: ${ramo}`);
};

/** Junta `b` sobre `a` sem tocar na árvore: `{ commit }`, ou `{ conflitos: [arquivos] }`. */
function unir(a, b, mensagem) {
  const r = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', a, b], { cwd: RAIZ, encoding: 'utf8' });
  const [arvore, ...nomes] = r.stdout.trim().split('\n');
  if (r.status === 1) return { conflitos: [...new Set(nomes.filter(Boolean))] };
  if (r.status !== 0) throw new Error(`git merge-tree: ${r.stderr.trim()}`);
  return { commit: git('commit-tree', arvore, '-p', a, '-p', b, '-m', mensagem) };
}

/** Os lotes em sequência sobre a base; para no primeiro conflito e diz de quem é. */
export function empilhar(base, lotes) {
  let ponta = base;
  const merges = [];
  for (const { ramo, commit } of lotes) {
    const r = unir(ponta, commit, `Lote ${ramo}`);
    if (r.conflitos) return { ramo, conflitos: r.conflitos };
    ponta = r.commit;
    merges.push({ ramo, merge: ponta });
  }
  return { ponta, merges };
}

/** Todos os conflitos de uma vez: de cada lote com a base, e de cada par que sozinho não tem nenhum. */
export function conferir(base, lotes) {
  const linhas = [], limpos = [];
  for (const l of lotes) {
    const r = empilhar(base, [l]);
    if (r.conflitos) linhas.push(`${l.ramo} × main: ${r.conflitos.join(', ')}`);
    else limpos.push(l);
  }
  for (let i = 0; i < limpos.length; i++) for (let j = i + 1; j < limpos.length; j++) {
    const r = empilhar(base, [limpos[i], limpos[j]]);
    if (r.conflitos) linhas.push(`${limpos[i].ramo} × ${limpos[j].ramo}: ${r.conflitos.join(', ')}`);
  }
  return linhas;
}

/**
 * O menor começo da lista que falha, por bisseção: `passa(n)` diz se a base com os `n` primeiros lotes passa.
 * Devolve o índice do lote que o quebrou, -1 se a base já falha, ou `null` se o conjunto inteiro passa.
 */
export function primeiroQueFalha(total, passa) {
  if (passa(total)) return null;
  if (!passa(0)) return -1;
  let bom = 0, ruim = total;
  while (ruim - bom > 1) {
    const meio = (bom + ruim) >> 1;
    if (passa(meio)) bom = meio; else ruim = meio;
  }
  return ruim - 1;
}

function culpado(base, lotes, comando) {
  const pasta = join(mkdtempSync(join(tmpdir(), 'juntar-')), 'clone');
  git('worktree', 'add', '--detach', '--quiet', pasta, base);
  const roda = (quais) => {
    const r = empilhar(base, quais);
    if (r.conflitos) throw new Error(`conflito em ${r.ramo}: ${r.conflitos.join(', ')}`);
    execFileSync('git', ['checkout', '--quiet', '--detach', r.ponta], { cwd: pasta });
    if (existsSync(join(pasta, 'web/pnpm-lock.yaml'))) execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: join(pasta, 'web'), stdio: 'ignore' });
    const ok = spawnSync(comando[0], comando.slice(1), { cwd: pasta, stdio: 'ignore' }).status === 0;
    console.log(`${ok ? 'passa' : 'FALHA'}: main${quais.map((l) => ` + ${l.ramo}`).join('')}`);
    return ok;
  };
  try {
    const i = primeiroQueFalha(lotes.length, (n) => roda(lotes.slice(0, n)));
    if (i === null) return 'o conjunto passa: a falha não se repetiu';
    if (i < 0) return 'o main sozinho já falha';
    if (i > 0 && roda([lotes[i]])) return `${lotes[i].ramo} falha só junto com os que vieram antes dele (${lotes.slice(0, i).map((l) => l.ramo).join(', ')})`;
    return `culpado: ${lotes[i].ramo}`;
  } finally {
    git('worktree', 'remove', '--force', pasta);
    rmSync(join(pasta, '..'), { recursive: true, force: true });
  }
}

function principal(args) {
  const corte = args.indexOf('--'), comando = corte < 0 ? [] : args.slice(corte + 1);
  const resto = corte < 0 ? [...args] : args.slice(0, corte);
  const b = resto.indexOf('--base'), base = sha(b < 0 ? 'origin/main' : resto.splice(b, 2)[1]);
  const [modo, ...nomes] = resto, destino = modo === 'juntar' ? nomes.shift() : null;
  if (!['conferir', 'juntar', 'culpado'].includes(modo) || !nomes.length || (modo === 'culpado') !== comando.length > 0) {
    throw new Error('uso: node tools/juntar.mjs conferir <ramo>… | juntar <destino> <ramo>… | culpado <ramo>… -- <comando>');
  }
  const lotes = nomes.map((ramo) => ({ ramo, commit: achar(ramo) }));
  if (modo === 'culpado') return console.log(culpado(base, lotes, comando));
  const conflitos = conferir(base, lotes);
  if (conflitos.length) throw new Error(`conflito:\n  ${conflitos.join('\n  ')}`);
  const r = empilhar(base, lotes);
  if (r.conflitos) throw new Error(`conflito em ${r.ramo}, com os anteriores juntos: ${r.conflitos.join(', ')}`);
  if (modo === 'conferir') return console.log(`sem conflito: ${nomes.join(', ')}`);
  // Sem força: destino que já existe com outro trabalho é recusado.
  git('branch', destino, r.ponta);
  console.log(`${destino}: ${r.ponta.slice(0, 8)}`);
  for (const m of r.merges) console.log(`  ${m.merge.slice(0, 8)} ${m.ramo}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { principal(process.argv.slice(2)); } catch (e) { console.error(`juntar: ${e.message}`); process.exitCode = 1; }
}
