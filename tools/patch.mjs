#!/usr/bin/env node
// tools/patch.mjs — troca LITERAL de texto num arquivo, com recusa segura.
//
// Existe para o agente nunca mais editar documento com `python3 - <<'PY'` e
// cirurgia de string: aquele caminho corrompe em silêncio (escape, acento,
// regex do `replace`) e não confere unicidade. Aqui:
//   - o texto antigo tem que existir;
//   - tem que aparecer UMA vez (ou pedir "all": true);
//   - nada é gravado se a conferência de QUALQUER edição do lote falhar;
//   - o lote se encadeia em memória: a edição seguinte vê a anterior, também
//     no --check.
//
// Uso:
//   tools/patch.mjs <arquivo> <antigo> <novo>          (curto, mesma linha)
//   tools/patch.mjs - < edits.json                     (um ou vários)
//   tools/patch.mjs --check - < edits.json             (só simula)
//
// edits.json: {"file":"docs/ROADMAP.md","old":"...","new":"...","all":false}
//             ou uma lista desses objetos.
// Caminhos são relativos à raiz do repositório.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function morrer(msg, codigo = 2) {
  console.error('patch: ' + msg);
  process.exit(codigo);
}

const args = process.argv.slice(2);
let conferir = false;
const resto = [];
for (const a of args) {
  if (a === '--check' || a === '-n') conferir = true;
  else resto.push(a);
}

let edits;
if (resto.length === 1 && resto[0] === '-') {
  let bruto = '';
  process.stdin.setEncoding('utf8');
  for await (const pedaco of process.stdin) bruto += pedaco;
  let lido;
  try { lido = JSON.parse(bruto); } catch (e) { morrer('JSON inválido no stdin: ' + e.message); }
  edits = Array.isArray(lido) ? lido : [lido];
} else if (resto.length === 3) {
  edits = [{ file: resto[0], old: resto[1], new: resto[2] }];
} else {
  morrer('uso: tools/patch.mjs <arquivo> <antigo> <novo> | tools/patch.mjs - < edits.json  (--check simula)');
}

if (!edits.length) morrer('nenhuma edição recebida');

// Conta ocorrências SOBREPOSTAS também (B22): "}\n}" em "}\n}\n}" são duas,
// e a troca seria ambígua.
const conta = (texto, agulha) => {
  let n = 0;
  for (let i = texto.indexOf(agulha); i !== -1; i = texto.indexOf(agulha, i + 1)) n++;
  return n;
};
const linhaEm = (texto, indice) => texto.slice(0, indice).split('\n').length;

// Lote atômico (B4): as edições se aplicam em ordem sobre o texto EM MEMÓRIA
// (a segunda vê o resultado da primeira, também no --check) e só no fim, se
// todas passaram, os arquivos são gravados.
const textos = new Map();
const relatorio = [];
for (const e of edits) {
  if (!e || typeof e.file !== 'string' || typeof e.old !== 'string' || typeof e.new !== 'string') {
    morrer('edição inválida: precisa de file, old e new (strings) — recebi ' + JSON.stringify(e).slice(0, 120));
  }
  if (e.old === '' ) morrer(`${e.file}: "old" vazio insere infinito; use um texto-âncora`);
  if (e.old === e.new) morrer(`${e.file}: "old" e "new" são iguais; nada a fazer`);

  const alvo = path.resolve(RAIZ, e.file);
  if (!alvo.startsWith(RAIZ + path.sep)) morrer(`${e.file}: fora do repositório`);
  let texto = textos.get(alvo);
  if (texto === undefined) {
    try { texto = fs.readFileSync(alvo, 'utf8'); } catch (err) { morrer(`${e.file}: não consegui ler (${err.code || err.message})`); }
  }

  const n = conta(texto, e.old);
  if (n === 0) {
    morrer(`${e.file}: texto antigo não encontrado. Começo do que procurei: ${JSON.stringify(e.old.slice(0, 80))}`);
  }
  if (n > 1 && e.all !== true) {
    const linhas = [];
    let i = -1;
    while (linhas.length < 5 && (i = texto.indexOf(e.old, i + 1)) !== -1) linhas.push(linhaEm(texto, i));
    morrer(`${e.file}: o texto antigo aparece ${n}× (linhas ${linhas.join(', ')}). Aumente o contexto ou use "all": true.`);
  }

  const primeira = linhaEm(texto, texto.indexOf(e.old));
  const novoTexto = e.all === true ? texto.split(e.old).join(e.new) : texto.replace(e.old, () => e.new);
  textos.set(alvo, novoTexto);
  const trocas = e.all === true ? texto.split(e.old).length - 1 : 1;
  const mais = e.new.split('\n').length - 1;
  const menos = e.old.split('\n').length - 1;
  relatorio.push(`${conferir ? 'simulado' : 'ok'} ${e.file}:${primeira}${e.all === true ? ` (${trocas}×)` : ''} +${mais} −${menos}`);
}
if (!conferir) {
  for (const [alvo, texto] of textos) fs.writeFileSync(alvo, texto);
}
for (const linha of relatorio) console.log(linha);
console.log(`${relatorio.length} edição(ões) ${conferir ? 'simulada(s)' : 'aplicada(s)'}`);
