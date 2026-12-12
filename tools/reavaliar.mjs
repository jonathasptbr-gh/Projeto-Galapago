#!/usr/bin/env node
// tools/reavaliar.mjs — o gatilho de autoavaliação do método, medido no git.
//
// Serve para trocar "feeling" por sinal: quando o estudo/entrega não está
// rendendo, este script diz POR QUÊ, com número. Ele NÃO decide nada e não
// escreve nada: só lê o histórico e imprime um veredito curto.
//
// Uso: tools/reavaliar.mjs [--dias N] [--json]     (padrão: 14 dias)
//
// Sinais e limites (mexer aqui é decisão do operador, não do agente):
const LIMITES = {
  entregaDias: { amarelo: 6, vermelho: 11 },   // dias desde o último commit no produto
  docsShare:   { amarelo: 0.55, vermelho: 0.7 }, // fração de commits que mexem em docs
  quenteShare: { amarelo: 0.45, vermelho: 0.6 }, // um só arquivo em ≥45% dos commits = vaivém
  retrabalho:  { amarelo: 3, vermelho: 6 },    // commits que assumem refazer/consertar
  arvoreSuja:  { amarelo: 6 },                 // arquivos MODIFICADOS sem commit (novo não conta)
};

import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let dias = 14;
let json = false;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') json = true;
  else if (a === '--dias') { dias = Number(args[++i]); if (!Number.isFinite(dias) || dias < 1) { console.error('reavaliar: --dias precisa de número ≥ 1'); process.exit(2); } }
  else if (a === '-h' || a === '--help') { console.log('uso: tools/reavaliar.mjs [--dias N] [--json]'); process.exit(0); }
  else { console.error('reavaliar: opção desconhecida ' + a); process.exit(2); }
}

const git = (cmd) => execSync(`git -c safe.directory='*' ${cmd}`, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitOk = (cmd) => { try { return git(cmd); } catch { return ''; } };

const PRODUTO = /^(web\/src\/|web\/tests\/|web\/e2e\/|dados\/)/;
const DOC = /^(docs\/|AGENTS\.md|README\.md|CLAUDE\.md|SECURITY\.md|LICENSE|\.github\/)/;
const RETRABALHO = /\b(reverte|desfaz|refaz|conserta|corrige o que|de novo|retrabalho|revert)\b/i;

const hojeIso = new Date().toISOString();
const desde = new Date(Date.now() - dias * 86400_000).toISOString();

let linhas = [];
let commits = [];
try {
  linhas = git(`log --since='${desde}' --name-only --format='@@%h\t%ad\t%s' --date=short`).split('@@').filter(Boolean);
} catch {
  console.log('reavaliar: sem histórico git utilizável aqui');
  process.exit(0);
}

for (const bloco of linhas) {
  const [cab, ...arquivos] = bloco.trim().split('\n');
  const [hash, data, ...assunto] = cab.split('\t');
  const files = arquivos.map((s) => s.trim()).filter(Boolean);
  commits.push({ hash, data, assunto: assunto.join(' '), files, docOnly: files.length > 0 && files.every((f) => DOC.test(f)), produto: files.some((f) => PRODUTO.test(f)) });
}

let ultimaEntrega = null;
if (commits.length) {
  const comProduto = commits.filter((c) => c.produto);
  if (comProduto.length) ultimaEntrega = comProduto[0];
}
// se a janela não tem entrega, procura no histórico inteiro
if (!ultimaEntrega) {
  const bruto = gitOk(`log --format='@@%h\t%ad\t%s' --date=short`);
  // sem --name-only não dá para saber os arquivos; usa o assunto como pista
  const hit = bruto.split('@@').filter(Boolean).map((b) => b.trim().split('\n')[0]).find((l) => /^(web|feat|fix|sim)\b/i.test(l.split('\t').slice(2).join('\t')));
  if (hit) {
    const [hash, data, ...resto] = hit.split('\t');
    ultimaEntrega = { hash, data, assunto: resto.join(' '), foraDaJanela: true };
  }
}

const diasDesde = (data) => data ? Math.floor((Date.parse(hojeIso) - Date.parse(data + 'T12:00:00Z')) / 86400_000) : null;
const diasEntrega = ultimaEntrega ? diasDesde(ultimaEntrega.data) : null;

const total = commits.length;
const soDocs = commits.filter((c) => c.docOnly).length;
const produto = commits.filter((c) => c.produto && !c.docOnly).length;
const misto = total - soDocs - produto;
const docsShare = total ? (soDocs + misto / 2) / total : 0;

const toques = new Map();
for (const c of commits) for (const f of c.files) toques.set(f, (toques.get(f) || 0) + 1);
const quentes = [...toques].sort((a, b) => b[1] - a[1]).slice(0, 3);
const retrabalho = commits.filter((c) => RETRABALHO.test(c.assunto)).length;
const estadoArvore = (gitOk('status --porcelain') || '').split('\n').filter(Boolean);
const sujos = estadoArvore.filter((l) => !l.startsWith('??')).length;
const novos = estadoArvore.length - sujos;

const sinais = [];
const marcar = (nivel, texto) => sinais.push({ nivel, texto });
if (diasEntrega === null) marcar('vermelho', 'nenhuma entrega de produto no histórico');
else if (diasEntrega >= LIMITES.entregaDias.vermelho) marcar('vermelho', `${diasEntrega} dias sem entrega no produto (limite ${LIMITES.entregaDias.vermelho})`);
else if (diasEntrega >= LIMITES.entregaDias.amarelo) marcar('amarelo', `${diasEntrega} dias sem entrega no produto (atenção a partir de ${LIMITES.entregaDias.amarelo})`);
if (docsShare >= LIMITES.docsShare.vermelho) marcar('vermelho', `${Math.round(docsShare * 100)}% dos commits mexem em documentação (limite ${Math.round(LIMITES.docsShare.vermelho * 100)}%)`);
else if (docsShare >= LIMITES.docsShare.amarelo) marcar('amarelo', `${Math.round(docsShare * 100)}% dos commits mexem em documentação (atenção a partir de ${Math.round(LIMITES.docsShare.amarelo * 100)}%)`);
const pior = quentes[0];
const quenteShare = total && pior ? pior[1] / total : 0;
if (pior && quenteShare >= LIMITES.quenteShare.vermelho) marcar('vermelho', `${pior[0]} em ${pior[1]} de ${total} commits (${Math.round(quenteShare * 100)}%) — vaivém concentrado no mesmo ponto`);
else if (pior && quenteShare >= LIMITES.quenteShare.amarelo) marcar('amarelo', `${pior[0]} em ${pior[1]} de ${total} commits (${Math.round(quenteShare * 100)}%) — olhar se é iteração ou vaivém`);
if (retrabalho >= LIMITES.retrabalho.vermelho) marcar('vermelho', `${retrabalho} commits declaram refazer/consertar (limite ${LIMITES.retrabalho.vermelho})`);
else if (retrabalho >= LIMITES.retrabalho.amarelo) marcar('amarelo', `${retrabalho} commits declaram refazer/consertar`);
if (sujos >= LIMITES.arvoreSuja.amarelo) marcar('amarelo', `${sujos} arquivo(s) modificado(s) sem commit — fechar antes de abrir frente nova`);

const nivel = sinais.some((s) => s.nivel === 'vermelho') ? 'VERMELHO' : sinais.length ? 'AMARELO' : 'VERDE';
const veredito = {
  VERDE: 'sinais dentro do limite: manter o método',
  AMARELO: 'sinal de atenção: revisar escopo/ritmo antes do próximo item',
  VERMELHO: 'revisar o método com o operador antes de continuar',
}[nivel];

// Clone raso (ex.: sessão na nuvem com só os últimos commits): a janela pode
// estar cortada e os números, distorcidos. Só avisa; o script não escreve nada.
const raso = gitOk('rev-parse --is-shallow-repository') === 'true';

const dados = { janelaDias: dias, raso, commits: { total, produto, misto, soDocs }, docsShare, diasEntrega, ultimaEntrega, quentes, quenteShare, retrabalho, sujos, novos, nivel, sinais, veredito };
if (json) { console.log(JSON.stringify(dados, null, 2)); process.exit(0); }

console.log(`== Reavaliação — ${dias} dias · ${gitOk('branch --show-current') || '?'}`);
if (raso) console.log('aviso: clone RASO — histórico cortado, veredito pode estar distorcido; rode `git fetch --unshallow origin` e repita');
console.log(ultimaEntrega
  ? `entrega de produto: há ${diasEntrega} dia(s) — ${ultimaEntrega.data} ${ultimaEntrega.assunto.slice(0, 52)}${ultimaEntrega.foraDaJanela ? ' (fora da janela)' : ''}`
  : 'entrega de produto: nenhuma no histórico');
console.log(`commits: ${total} · produto ${produto} · misto ${misto} · só-docs ${soDocs} · docs ${Math.round(docsShare * 100)}%`);
if (quentes.length) console.log('quentes: ' + quentes.map(([f, n]) => `${f} ${n}×`).join(' · '));
console.log(`retrabalho declarado: ${retrabalho} · árvore: ${sujos} modificado(s) · ${novos} novo(s)`);
console.log(`VEREDITO: ${nivel} — ${veredito}`);
for (const s of sinais) console.log(`  • ${s.texto}`);
if (nivel !== 'VERDE') console.log('gatilho: parar o item atual e decidir — retomar, cortar escopo ou trocar de método (ver protocolo, "Reavaliar").');
