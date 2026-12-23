#!/usr/bin/env node
// Reparte os e2e entre os jobs do CI pelo tempo de cada teste.
//   node tools/e2e_partes.mjs 3/7             a lista da parte 3 de 7 (para `playwright test --test-list`)
//   node tools/e2e_partes.mjs --medir <run>…  regrava web/e2e/tempos.json com a média desses runs do CI
// Teste novo entra sozinho: sem tempo medido, conta TEMPO_NOVO e vai para a parte mais leve.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TEMPOS = fileURLToPath(new URL('../web/e2e/tempos.json', import.meta.url));
/** Segundos de quem ainda não foi medido: como o de um teste que desenha de verdade. */
export const TEMPO_NOVO = 120;

/** `[chromium] › e2e/x.spec.mjs:5:1 › título` → `[chromium] › x.spec.mjs › título`: a linha do arquivo muda à toa. */
const semLinha = (s) => s.trim().replace(/^(\[\w+\] › )(?:e2e\/)?([^:›]+):\d+:\d+/, '$1$2');

/** Os testes da saída de `playwright test --list`. */
export function lerLista(saida) {
  return saida.split('\n').filter((l) => /^\s*\[\w+\] › /.test(l)).map(semLinha);
}

/** O mais demorado primeiro, sempre para a parte mais leve. O resultado não depende da ordem de `testes`. */
export function repartir(testes, tempos, n) {
  const peso = (t) => tempos[t] ?? TEMPO_NOVO;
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
  return [...log.matchAll(/✓\s+\d+ (\[\w+\] › .+) \(([\d.]+)(ms|s|m)\)\s*$/gm)]
    .map(([, t, v, u]) => [semLinha(t), v * { ms: 0.001, s: 1, m: 60 }[u]]);
}

function medir(runs) {
  const gh = (caminho, ...resto) => execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${caminho}`, ...resto], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28 });
  const vistos = {};
  for (const run of runs) {
    const jobs = gh(`runs/${run}/jobs?per_page=100`, '--jq', '.jobs[]|select(.name|startswith("e2e"))|.id').split('\n').filter(Boolean);
    for (const job of jobs) for (const [t, s] of lerTempos(gh(`jobs/${job}/logs`))) (vistos[t] ??= []).push(s);
  }
  const medias = Object.keys(vistos).sort().map((t) => [t, Math.round(vistos[t].reduce((a, b) => a + b) / vistos[t].length)]);
  if (!medias.length) throw new Error('nenhum tempo de e2e nesses runs');
  writeFileSync(TEMPOS, `${JSON.stringify(Object.fromEntries(medias), null, 2)}\n`);
  console.log(`${medias.length} testes em web/e2e/tempos.json`);
}

function principal(args) {
  if (args[0] === '--medir' && args.length > 1) return medir(args.slice(1));
  const [, i, n] = (args[0] ?? '').match(/^(\d+)\/(\d+)$/) ?? [];
  if (!(+i >= 1 && +i <= +n)) throw new Error('uso: node tools/e2e_partes.mjs <parte>/<total> | --medir <run>…');
  const testes = lerLista(execFileSync('pnpm', ['exec', 'playwright', 'test', '--list'], { cwd: `${RAIZ}/web`, encoding: 'utf8', maxBuffer: 1 << 26 }));
  const partes = repartir(testes, JSON.parse(readFileSync(TEMPOS, 'utf8')), +n);
  const minha = partes[i - 1];
  // Lista vazia faria o Playwright rodar todos, ou nenhum.
  if (!minha.testes.length) throw new Error(`a parte ${i}/${n} ficou sem teste (${testes.length} testes)`);
  console.error(`parte ${i}/${n}: ${minha.testes.length} de ${testes.length} testes, ~${Math.round(minha.s)} s (partes: ${partes.map((p) => Math.round(p.s)).join(', ')})`);
  console.log(minha.testes.join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal(process.argv.slice(2));
