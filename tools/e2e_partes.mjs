#!/usr/bin/env node
// Reparte os e2e (e a suíte do Vitest, por web/tests/apoio/partes.ts) entre os jobs do CI pelo tempo de cada um.
//   node tools/e2e_partes.mjs rapidos         a lista dos que seguram a publicação (para `playwright test --test-list`)
//   node tools/e2e_partes.mjs 3/7             a parte 3 de 7 dos outros, os lentos
//   node tools/e2e_partes.mjs --medir [<run>…]  atualiza os dois tempos.json com a média desses runs do CI (do Web e do
//                                             completo); sem dizer quais, os últimos do main que rodaram a suíte
// Teste novo entra sozinho: sem tempo medido, conta TEMPO_NOVO e vai para a parte mais leve.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TEMPOS = fileURLToPath(new URL('../web/e2e/tempos.json', import.meta.url));
const TEMPOS_SUITE = fileURLToPath(new URL('../web/tests/tempos.json', import.meta.url));
/**
 * Os e2e que seguram a publicação: um spec inteiro ou `spec › título`. O jogo abre e desenha, anda pelo toque,
 * troca de janela, traz a versão certa, e o aparelho consegue atualizar. Todo o resto roda depois, no mesmo commit.
 */
export const RAPIDOS = ['rapido.spec.mjs', 'pwa.spec.mjs', 'smoke.spec.mjs › boot da seed 42 com assets e desenho reais'];
/** Segundos de quem ainda não foi medido: como o de um teste que desenha de verdade. */
export const TEMPO_NOVO = 120;
/** Arquivo do grupo rápido que chega a isto (segundos) numa rodada do CI é avisado. */
export const ARQUIVO_PESADO = 10;
/**
 * Na média o corte é antes: quem fica perto do teto passa dele na rodada lenta. Abaixo disto (segundos) o arquivo fica
 * fora do tempos.json, conta como `ARQUIVO_LEVE` e segura a publicação.
 */
const MEDIA_PESADA = 8;
export const ARQUIVO_LEVE = 3;

/** `[chromium] › e2e/x.spec.mjs:5:1 › título` → `[chromium] › x.spec.mjs › título`: a linha do arquivo muda à toa. */
const semLinha = (s) => s.trim().replace(/^(\[[^\]]+\] › )(?:e2e\/)?([^:›]+):\d+:\d+/, '$1$2');

/** Os testes da saída de `playwright test --list`. */
export function lerLista(saida) {
  return saida.split('\n').filter((l) => /^\s*\[[^\]]+\] › /.test(l)).map(semLinha);
}

/**
 * Quantos testes o Playwright diz ter achado. Ele ignora em silêncio a linha da lista que não casa
 * (título com ` › `, espaço duplo ou quebra de linha): sem esta conta o teste não rodaria em parte nenhuma.
 */
export function conferirTotal(saida, esperados, oque) {
  const total = Number(saida.match(/^Total: (\d+) tests? in /m)?.[1] ?? NaN);
  if (total !== esperados) throw new Error(`${oque}: o Playwright acha ${total} testes, e a lista tem ${esperados}; ver títulos com " › ", espaço duplo ou quebra de linha`);
}

/** Separa os rápidos dos lentos. Nome da lista que não acha teste reprova: o teste mudou de título e deixaria de segurar. */
export function separar(testes, rapidos = RAPIDOS) {
  const casa = (t, r) => { const nome = t.replace(/^\[[^\]]+\] › /, ''); return nome === r || nome.startsWith(`${r} › `); };
  const sem = rapidos.filter((r) => !testes.some((t) => casa(t, r)));
  if (sem.length) throw new Error(`e2e rápido que não existe: ${sem.join('; ')}`);
  const eh = (t) => rapidos.some((r) => casa(t, r));
  return { rapidos: testes.filter(eh), lentos: testes.filter((t) => !eh(t)) };
}

/** O mais demorado primeiro, sempre para a parte mais leve. O resultado não depende da ordem de `testes`. */
export function repartir(testes, tempos, n, novo = TEMPO_NOVO) {
  const peso = (t) => tempos[t] ?? novo;
  const partes = Array.from({ length: n }, () => ({ s: 0, testes: [] }));
  for (const t of [...testes].sort((a, b) => peso(b) - peso(a) || (a < b ? -1 : 1))) {
    const leve = partes.reduce((m, p) => (p.s < m.s ? p : m));
    leve.testes.push(t);
    leve.s += peso(t);
  }
  return partes;
}

/** Os tempos do log de um job: `✓  1 [chromium] › e2e/x.spec.mjs:5:1 › título (6.7m)`. */
export function lerTempos(log) {
  return [...log.matchAll(/✓\s+\d+ (\[[^\]]+\] › .+) \(([\d.]+)(ms|s|m)\)\s*$/gm)]
    .map(([, t, v, u]) => [semLinha(t), v * { ms: 0.001, s: 1, m: 60 }[u]]);
}

/** Os tempos por arquivo no log de um job da suíte: `✓ tests/x.test.ts (3 tests) 1234ms`. */
export function lerTemposSuite(log) {
  return [...log.replace(/\x1b\[[0-9;]*m/g, '').matchAll(/✓ +tests\/(\S+\.test\.ts) .*?(\d+)ms\s*$/gm)].map(([, f, ms]) => [f, ms / 1000]);
}

/** A média de cada nome, em segundos inteiros e em ordem alfabética. */
export function medias(pares, minimo = 0) {
  const vistos = {};
  for (const [t, s] of pares) (vistos[t] ??= []).push(s);
  return Object.fromEntries(Object.keys(vistos).sort()
    .map((t) => [t, Math.round(vistos[t].reduce((a, b) => a + b) / vistos[t].length)]).filter(([, s]) => s >= minimo));
}

/**
 * Os tempos novos por cima dos velhos: o que esses runs não mediram fica como estava, senão medir só o grupo
 * rápido poria a suíte inteira nele. `existe` tira o arquivo apagado; o que ficou abaixo do mínimo sai.
 */
export function atualizar(velhos, pares, existe, minimo = 0) {
  const medidos = new Set(pares.map(([t]) => t));
  const ficam = Object.entries(velhos).filter(([t]) => !medidos.has(t) && existe(t));
  return medias([...ficam, ...pares.filter(([t]) => existe(t))], minimo);
}

/** Quantas rodadas de cada fluxo entram na média: o mesmo arquivo varia ~1,6× de uma máquina do CI para outra. */
const RODADAS = 3;

/** As últimas rodadas do `main` que correram a suíte, em ordem: as só de documentação e as que cederam a vez não têm tempo. */
export function comSuite(runs, jobsDe, n = RODADAS) {
  const ids = [];
  for (const run of runs) {
    if (ids.length === n) break;
    if (jobsDe(run).some((j) => /^testes/.test(j.name) && j.conclusion === 'success')) ids.push(run);
  }
  return ids;
}

function medir(pedidos) {
  const gh = (caminho, ...resto) => execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${caminho}`, ...resto], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28 });
  const ultimas = (fluxo) => comSuite(
    gh(`workflows/${fluxo}/runs?branch=main&status=completed&per_page=50`, '--jq', '.workflow_runs[].id').split('\n').filter(Boolean),
    (run) => JSON.parse(gh(`runs/${run}/jobs?per_page=100`)).jobs,
  );
  const runs = pedidos.length ? pedidos : ['web.yml', 'lentos.yml'].flatMap(ultimas);
  console.log(`rodadas: ${runs.join(' ')}`);
  const e2e = [], suite = [];
  for (const run of runs) {
    for (const linha of gh(`runs/${run}/jobs?per_page=100`, '--jq', '.jobs[]|[.id,.name]|@tsv').split('\n').filter(Boolean)) {
      const [job, nome] = linha.split('\t');
      if (nome.startsWith('e2e')) e2e.push(...lerTempos(gh(`jobs/${job}/logs`)));
      if (nome.startsWith('testes')) suite.push(...lerTemposSuite(gh(`jobs/${job}/logs`)));
    }
  }
  if (!e2e.length && !suite.length) throw new Error('esses runs não têm tempos dos e2e nem da suíte');
  const ler = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const existe = (pasta) => (t) => existsSync(join(RAIZ, pasta, t.replace(/^\[[^\]]+\] › /, '').split(' › ')[0]));
  for (const [arquivo, tempos] of [
    [TEMPOS, atualizar(ler(TEMPOS), e2e, existe('web/e2e'))],
    [TEMPOS_SUITE, atualizar(ler(TEMPOS_SUITE), suite, existe('web/tests'), MEDIA_PESADA)],
  ]) {
    writeFileSync(arquivo, `${JSON.stringify(tempos, null, 2)}\n`);
    console.log(`${Object.keys(tempos).length} tempos em ${arquivo}`);
  }
}

/** A lista que o pedido (`rapidos` ou `3/7`) roda: os rápidos e as partes dos lentos somam todos os testes. */
export function escolher(pedido, testes, tempos, quais = RAPIDOS) {
  const [, i, n] = pedido.match(/^(\d+)\/(\d+)$/) ?? [];
  const { rapidos, lentos } = separar(testes, quais);
  const partes = pedido === 'rapidos' ? repartir(rapidos, tempos, 1) : repartir(lentos, tempos, +n);
  const minha = pedido === 'rapidos' ? partes[0] : partes[i - 1];
  // Lista vazia faria o Playwright rodar todos, ou nenhum.
  if (!minha.testes.length) throw new Error(`${pedido}: ficou sem teste (${testes.length} testes)`);
  return { minha, partes };
}

function principal(args) {
  if (args[0] === '--medir') return medir(args.slice(1));
  const pedido = args[0] ?? '', [, i, n] = pedido.match(/^(\d+)\/(\d+)$/) ?? [];
  if (pedido !== 'rapidos' && !(+i >= 1 && +i <= +n)) throw new Error('uso: node tools/e2e_partes.mjs rapidos | <parte>/<total> | --medir [<run>…]');
  const listar = (...resto) => execFileSync('pnpm', ['exec', 'playwright', 'test', '--list', ...resto], { cwd: `${RAIZ}/web`, encoding: 'utf8', maxBuffer: 1 << 26 });
  const tudo = listar();
  const testes = lerLista(tudo);
  conferirTotal(tudo, testes.length, 'a lista inteira');
  const { minha, partes } = escolher(pedido, testes, JSON.parse(readFileSync(TEMPOS, 'utf8')));
  const pasta = mkdtempSync(join(tmpdir(), 'e2e-parte-'));
  try {
    const arquivo = join(pasta, 'parte.txt');
    writeFileSync(arquivo, `${minha.testes.join('\n')}\n`);
    conferirTotal(listar('--test-list', arquivo), minha.testes.length, pedido);
  } finally { rmSync(pasta, { recursive: true }); }
  console.error(`${pedido}: ${minha.testes.length} de ${testes.length} testes, ~${Math.round(minha.s)} s (partes: ${partes.map((p) => Math.round(p.s)).join(', ')})`);
  console.log(minha.testes.join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal(process.argv.slice(2));
