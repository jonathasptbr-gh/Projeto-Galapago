#!/usr/bin/env node
// tools/reavaliar.mjs — o gatilho de autoavaliação do método, medido no git.
//
// Serve para trocar "feeling" por sinal: quando o estudo/entrega não está
// rendendo, este script diz POR QUÊ, com número. Ele NÃO decide nada e não
// escreve nada: só lê o histórico e imprime um veredito curto.
//
// Uso: tools/reavaliar.mjs [--dias N] [--json]     (padrão: 14 dias)
//      tools/reavaliar.mjs --registro [--desde DATA] [--ate DATA] [--json]   (a divisão do código rende? registro.mjs)
//
// Sinais e limites (mexer aqui é decisão do operador, não do agente):
const LIMITES = {
  entregaDias: { amarelo: 6, vermelho: 11 },   // dias desde o último commit no produto
  docsShare:   { amarelo: 0.55, vermelho: 0.7 }, // fração de commits que mexem em docs
  quenteShare: { amarelo: 0.45, vermelho: 0.6 }, // um só arquivo em ≥45% dos commits = vaivém
  retrabalho:  { amarelo: 0.25, vermelho: 0.33, minimo: 10 }, // fração dos commits do jogo que conserta ou refaz; com menos que o mínimo, não julga
  arvoreSuja:  { amarelo: 6 },                 // arquivos MODIFICADOS sem commit (novo não conta)
};

import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMINHOS_PRODUTO, DOC, PRODUTO, contarCommits, contarRetrabalho, nivelDe } from './reavaliar_contas.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let dias = 14;
let pediuDias = false;
let json = false;
let registro = false;
const periodo = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') json = true;
  else if (a === '--dias') { pediuDias = true; dias = Number(args[++i]); if (!Number.isFinite(dias) || dias < 1) { console.error('reavaliar: --dias precisa de número ≥ 1'); process.exit(2); } }
  else if (a === '--registro') registro = true;
  else if (a === '--desde' || a === '--ate') { const d = new Date(args[++i]); if (Number.isNaN(d.getTime())) { console.error(`reavaliar: ${a} precisa de uma data (2026-12-31)`); process.exit(2); } periodo[a.slice(2)] = d.toISOString(); }
  else if (a === '-h' || a === '--help') { console.log('uso: tools/reavaliar.mjs [--dias N] [--json] | --registro [--desde DATA] [--ate DATA] [--json]'); process.exit(0); }
  else { console.error('reavaliar: opção desconhecida ' + a); process.exit(2); }
}

if (registro) {
  if (pediuDias) { console.error('reavaliar: o --registro usa --desde e --ate, não --dias'); process.exit(2); }
  const saida = (await import('./registro.mjs')).rodar({ ...periodo, json });
  await new Promise((ok) => process.stdout.write('', ok)); // num cano, o exit corta o que ainda não saiu
  process.exit(saida);
}
if (Object.keys(periodo).length) { console.error('reavaliar: --desde e --ate são do --registro'); process.exit(2); }

const git = (cmd) => execSync(`git -c safe.directory='*' ${cmd}`, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitOk = (cmd) => { try { return git(cmd); } catch { return ''; } };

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
  const hit = gitOk(`log -1 --format='%h\t%ad\t%s' --date=short -- ${CAMINHOS_PRODUTO.join(' ')}`);
  if (hit) {
    const [hash, data, ...resto] = hit.split('\t');
    ultimaEntrega = { hash, data, assunto: resto.join(' '), foraDaJanela: true };
  }
}

const diasDesde = (data) => data ? Math.floor((Date.parse(hojeIso) - Date.parse(data + 'T12:00:00Z')) / 86400_000) : null;
const diasEntrega = ultimaEntrega ? diasDesde(ultimaEntrega.data) : null;

// `outros` (só tools/, web/public/, arte/) fica fora da parcela de docs (B26).
const { total, soDocs, produto, misto, outros, docsShare } = contarCommits(commits.map((c) => c.files));

const toques = new Map();
for (const c of commits) for (const f of c.files) toques.set(f, (toques.get(f) || 0) + 1);
const quentes = [...toques].sort((a, b) => b[1] - a[1]).slice(0, 3);
const retrabalho = contarRetrabalho(commits);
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
const pct = (x) => `${Math.round(x * 100)}%`;
const nivelRetrabalho = retrabalho.total < LIMITES.retrabalho.minimo ? null : nivelDe(retrabalho.share, LIMITES.retrabalho);
if (nivelRetrabalho) marcar(nivelRetrabalho, `${retrabalho.casos} de ${retrabalho.total} commits do jogo consertam ou refazem (${pct(retrabalho.share)}; ${nivelRetrabalho} a partir de ${pct(LIMITES.retrabalho[nivelRetrabalho])})`);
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

const dados = { janelaDias: dias, raso, commits: { total, produto, misto, soDocs, outros }, docsShare, diasEntrega, ultimaEntrega, quentes, quenteShare, retrabalho, sujos, novos, nivel, sinais, veredito };
if (json) { console.log(JSON.stringify(dados, null, 2)); process.exit(0); }

console.log(`== Reavaliação — ${dias} dias · ${gitOk('branch --show-current') || '?'}`);
if (raso) console.log('aviso: clone RASO — histórico cortado, veredito pode estar distorcido; rode `git fetch --unshallow origin` e repita');
console.log(ultimaEntrega
  ? `entrega de produto: há ${diasEntrega} dia(s) — ${ultimaEntrega.data} ${ultimaEntrega.assunto.slice(0, 52)}${ultimaEntrega.foraDaJanela ? ' (fora da janela)' : ''}`
  : 'entrega de produto: nenhuma no histórico');
console.log(`commits: ${total} · produto ${produto} · misto ${misto} · só-docs ${soDocs} · outros ${outros} · docs ${Math.round(docsShare * 100)}%`);
if (quentes.length) console.log('quentes: ' + quentes.map(([f, n]) => `${f} ${n}×`).join(' · '));
console.log(`retrabalho: ${retrabalho.casos} de ${retrabalho.total} commits do jogo (${pct(retrabalho.share)})${retrabalho.total < LIMITES.retrabalho.minimo ? ', poucos para julgar' : ''} · árvore: ${sujos} modificado(s) · ${novos} novo(s)`);
console.log(`VEREDITO: ${nivel} — ${veredito}`);
for (const s of sinais) console.log(`  • ${s.texto}`);
if (nivel !== 'VERDE') console.log('gatilho: parar o item atual e decidir — retomar, cortar escopo ou trocar de método.');
