#!/usr/bin/env node
// O completo (`.github/workflows/lentos.yml`): a suíte inteira e os e2e lentos, depois de cada publicação de código.
//   node tools/completo.mjs trava [--conserto] [--commit <sha>]   antes do push em main: pode entrar?
//   node tools/completo.mjs selo <version.json>                   só no CI: marca a versão estável (tag e release)
// A trava recusa (código 1) com o completo do main vermelho, e o lote que muda a geração do mundo sem completo
// verde no ramo; consulta que falha é código 2, e não passa por livre. `--conserto` é do lote que conserta ou reverte
// o vermelho: dispensa essa parte e aceita a volta a um mundo do main de antes dele. Lê o origin/main local: rode `git fetch origin` antes.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.JUNTAR_RAIZ ?? fileURLToPath(new URL('..', import.meta.url));
const REPO = process.env.GITHUB_REPOSITORY || 'jonathasptbr-gh/Projeto-Galapago';
export const FLUXO = 'lentos.yml';
const PREFIXO = 'estavel-';
/** Cancelado também é vermelho: é o que o GitHub responde quando o job estoura o tempo. */
export const RUIM = ['failure', 'timed_out', 'startup_failure', 'cancelled'];

/** Cofre do harness, arquivo reserva ou variável do ambiente, nessa ordem; '' sem nenhum. Nunca se imprime. */
export function credencial() {
  const home = process.env.HOME;
  try {
    const m = readFileSync(`${home}/.dsh/.credentials.yaml`, 'utf8').match(/GITHUB_TOKEN:\s*['"]?([^'"\s]+)/);
    if (m) return m[1];
  } catch { /* o próximo */ }
  try { const t = readFileSync(`${home}/.dsh-github/token`, 'utf8').trim(); if (t) return t; } catch { /* o próximo */ }
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
}

/** `api(caminho)` → JSON; erro com `status` quando a resposta não é boa. */
export function abrirApi(token) {
  const base = process.env.ESTADO_API || process.env.GITHUB_API_URL || 'https://api.github.com';
  return async (caminho, corpo) => {
    const r = await fetch(`${base}/repos/${REPO}/${caminho}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'User-Agent': 'galapago', Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${r.status} ${j.message ?? ''}`.trim()), { status: r.status });
    return j;
  };
}

export const ehCompleto = (run) => (run.path ?? '').startsWith(`.github/workflows/${FLUXO}`);
export const jobsDe = async (api, run) => (await api(`actions/runs/${run.id}/jobs?per_page=100`)).jobs ?? [];
const falhos = (jobs) => jobs.filter((j) => RUIM.includes(j.conclusion));
/** A rodada que cedeu a vez, ou de um push só de documentação, sai verde sem ter testado nada. */
const rodou = (jobs) => jobs.some((j) => /^(testes|e2e)/.test(j.name) && j.conclusion !== 'skipped');
const SELO = 'versão estável';
const soFaltouSelo = (run, jobs) => run.status === 'completed' && falhos(jobs).length > 0 && falhos(jobs).every((j) => j.name === SELO);
/** O selo que não saiu não é teste vermelho: a versão seguinte ganha o dela. */
const vermelho = (run, jobs) => !soFaltouSelo(run, jobs) && (falhos(jobs).length > 0 || RUIM.includes(run.conclusion));

/** Vermelho vem primeiro, mesmo com o resto ainda correndo. */
export function situacao(run, jobs) {
  const corre = run.status !== 'completed' ? ' · ainda correndo' : '';
  const nomes = falhos(jobs).map((j) => j.name + (j.conclusion === 'cancelled' ? ': interrompido ou sem tempo' : ''));
  if (vermelho(run, jobs)) return `VERMELHO (${nomes.join(', ') || run.conclusion})${corre}`;
  if (corre) return jobs.some((j) => j.status !== 'queued') ? 'correndo' : 'na fila';
  if (ehCompleto(run) && !rodou(jobs)) return 'não rodou (só documentação, ou cedeu a vez a um commit mais novo)';
  return soFaltouSelo(run, jobs) ? `verde, sem o selo (o job "${SELO}" falhou)` : 'verde';
}

/** Uma página de runs do completo. Resposta sem a lista é falha, não "nenhum". */
async function runsDe(api, filtro) {
  const { workflow_runs: runs } = await api(`actions/workflows/${FLUXO}/runs?${filtro}&per_page=100`);
  if (!Array.isArray(runs)) throw new Error('a API não devolveu os runs do completo');
  return runs;
}

/** Fork abre PR de um ramo que também se chama main, com o workflow que quiser: PR não prova nada. */
const confiavel = (run) => ['push', 'workflow_dispatch'].includes(run.event);

/** As rodadas do main que testaram algo, da mais nova até a última que acabou (o vermelho dela não some atrás da que corre). */
export async function rodadasDoMain(api) {
  const saida = [];
  // Push só de documentação também abre run, que não testa nada: dezenas deles podem vir na frente do vermelho.
  for (let pagina = 1; pagina <= 5; pagina++) {
    const runs = await runsDe(api, `branch=main&event=push&page=${pagina}`);
    for (const run of runs.filter((r) => r.event === 'push')) {
      const jobs = await jobsDe(api, run);
      // Repetir o run não apaga o vermelho: até uma tentativa nova testar tudo, vale a última que testou.
      if (run.status !== 'completed' || !rodou(jobs)) {
        for (let n = (run.run_attempt ?? 1) - 1; n >= 1; n--) {
          const antes = (await api(`actions/runs/${run.id}/attempts/${n}/jobs?per_page=100`)).jobs ?? [];
          if (!rodou(antes) && !falhos(antes).length) continue;
          jobs.push(...falhos(antes).filter((j) => j.name !== SELO));
          break;
        }
      }
      if (run.status === 'completed' && !rodou(jobs) && !vermelho(run, jobs)) continue;
      saida.push({ run, jobs });
      if (run.status === 'completed') return saida;
    }
    if (runs.length < 100) return saida;
  }
  throw new Error('nenhuma rodada do completo nos últimos 500 pushes');
}

const numeros = (v) => v.split('.').map(Number);
/** A maior tag `estavel-0.S.P`: `{ versao, sha }`, ou `null` antes da primeira. */
export async function ultimaEstavel(api) {
  const refs = await api(`git/matching-refs/tags/${PREFIXO}`);
  const tags = refs.map((r) => ({ versao: r.ref.slice(`refs/tags/${PREFIXO}`.length), sha: r.object?.sha }))
    .filter((t) => /^0\.\d+\.\d+$/.test(t.versao));
  tags.sort((a, b) => { const [, s, p] = numeros(a.versao), [, t, q] = numeros(b.versao); return t - s || q - p; });
  return tags[0] ?? null;
}

const git = (...a) => execFileSync('git', ['-c', 'safe.directory=*', ...a], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const certo = (...a) => spawnSync('git', ['-c', 'safe.directory=*', ...a], { cwd: RAIZ, stdio: 'ignore' }).status === 0;
const linhas = (s) => s.split('\n').filter(Boolean);

/** O que gera o mundo num commit: `sim/mapa/` e os dados que ela importa. */
function mundoDe(commit) {
  const r = spawnSync('git', ['-c', 'safe.directory=*', 'grep', '-hoE', 'dados/[A-Za-z0-9_]+\\.json', commit, '--', 'web/src/sim/mapa'], { cwd: RAIZ, encoding: 'utf8' });
  return ['web/src/sim/mapa', ...new Set(linhas(r.stdout))];
}
const mesmoMundo = (a, b) => certo('diff', '--quiet', a, b, '--', ...new Set([...mundoDe(a), ...mundoDe(b)]));

/** Os lotes entre `base` e `ponta` que mudam o mundo: o ramo de cada merge e, dos commits soltos, a própria ponta. */
export function lotesDoMundo(base, ponta) {
  const lotes = [];
  let soltos = false;
  for (const c of linhas(git('rev-list', '--first-parent', `${base}..${ponta}`))) {
    const [pai, lado] = git('show', '-s', '--format=%P', c).split(' ');
    if (!lado) { soltos ||= Boolean(pai) && !mesmoMundo(pai, c); continue; }
    // O main trazido para dentro do ramo já passou pelo dele.
    if (certo('merge-base', '--is-ancestor', lado, base)) continue;
    if (!mesmoMundo(git('merge-base', pai, lado), lado)) lotes.push({ commit: lado, nome: git('show', '-s', '--format=%s', c) });
  }
  if (soltos) lotes.push({ commit: git('rev-parse', ponta), nome: git('show', '-s', '--format=%s', ponta) });
  return lotes;
}

/** Os lotes sem completo verde. Vale o verde de qualquer commit com o mesmo mundo: retoque fora dele, ou rebase sobre um main que não mexeu nele, não pede outro. */
async function semProva(api, lotes) {
  if (!lotes.length) return [];
  const runs = (await Promise.all(['workflow_dispatch', 'push'].map((e) => runsDe(api, `status=success&event=${e}`)))).flat();
  const jobs = new Map();
  const inteiro = async (run) => {
    if (!jobs.has(run.id)) jobs.set(run.id, await jobsDe(api, run));
    const js = jobs.get(run.id);
    return js.some((j) => j.name.startsWith('testes') && j.conclusion === 'success') && !vermelho(run, js);
  };
  const faltam = [];
  for (const lote of lotes) {
    let ok = false;
    for (const run of runs.filter(confiavel)) {
      if (!certo('cat-file', '-e', `${run.head_sha}^{commit}`) || !mesmoMundo(run.head_sha, lote.commit)) continue;
      if (await inteiro(run)) { ok = true; break; }
    }
    if (!ok) faltam.push(lote);
  }
  return faltam;
}

/** Por que `ponta` não pode entrar no main; lista vazia é livre. */
export async function acusacoes(api, { ponta = 'HEAD', base = 'origin/main', conserto = false, rodadas } = {}) {
  const motivos = [];
  const ruim = (rodadas ?? await rodadasDoMain(api)).find(({ run, jobs }) => vermelho(run, jobs));
  if (ruim && !conserto) {
    motivos.push(`completo do main em ${ruim.run.head_sha.slice(0, 7)}: ${situacao(ruim.run, ruim.jobs)}; nada novo entra até o conserto ou o revert ficar verde (o lote que conserta usa --conserto)`);
  }
  let lotes = lotesDoMundo(base, ponta);
  if (ruim && conserto && lotes.length) {
    const jaTeve = linhas(git('rev-list', '--first-parent', '--skip=1', '-n', '30', ruim.run.head_sha));
    lotes = lotes.filter((l) => !jaTeve.some((c) => mesmoMundo(c, l.commit)));
  }
  for (const l of await semProva(api, lotes)) {
    motivos.push(`${l.commit.slice(0, 7)} (${l.nome}) muda a geração do mundo sem completo verde no ramo: gh api -X POST repos/${REPO}/actions/workflows/${FLUXO}/dispatches -f ref=<ramo>`);
  }
  return motivos;
}

/** Marca a versão estável. O completo já passou neste run; falta o Web do mesmo commit, que a pôs no ar. */
async function selo(api, arquivo) {
  const { GITHUB_SHA: SHA, GITHUB_REF: REF, GITHUB_EVENT_NAME: EVENTO, GITHUB_RUN_ID: RUN } = process.env;
  if (REF !== 'refs/heads/main' || EVENTO !== 'push') throw new Error(`o selo só sai do main (veio ${REF}, ${EVENTO})`);
  const { versao, sha } = JSON.parse(readFileSync(arquivo, 'utf8'));
  if (!/^0\.\d+\.\d+$/.test(versao) || sha !== SHA) throw new Error(`build que não é deste commit: ${versao}, ${sha}`);
  const pausa = Number(process.env.SELO_ESPERA_MS ?? 20_000);
  for (let i = 1; ; i++) {
    const { workflow_runs: runs = [] } = await api(`actions/workflows/web.yml/runs?head_sha=${SHA}&branch=main&event=push&per_page=1`);
    if (runs[0]?.conclusion === 'success') {
      // Verde sem o deploy: um commit mais novo já estava no ar, e o selo é dele.
      const passos = (await jobsDe(api, runs[0])).find((j) => j.name === 'publicar')?.steps ?? [];
      if (passos.some((p) => p.name.startsWith('Publicar no GitHub Pages') && p.conclusion === 'success')) break;
      console.log(`::notice::${SHA} não foi ao ar; sem selo`);
      return;
    }
    if (runs[0]?.status === 'completed') throw new Error(`o Web deste commit não está verde (${runs[0].conclusion}): conserte ou repita o Web, e depois este job`);
    // O Web não dispara em todo arquivo (`paths`): sem run, nada foi ao ar.
    if (!runs[0] && i >= 3) { console.log(`::notice::${SHA} não passou pelo Web; sem selo`); return; }
    if (i >= 45) throw new Error('o Web deste commit não acabou em 15 min');
    await new Promise((ok) => setTimeout(ok, pausa));
  }
  const tag = PREFIXO + versao;
  try {
    await api(`git/ref/tags/${tag}`);
    // Commit só de teste ou ferramenta não muda o número: a versão já tem o selo.
    console.log(`${tag} já existe`);
    return;
  } catch (e) { if (e.status !== 404) throw e; }
  await api('releases', {
    tag_name: tag, target_commitish: SHA, name: tag, make_latest: 'true',
    body: `Versão ${versao}: passou na suíte inteira e em todos os e2e ([run](https://github.com/${REPO}/actions/runs/${RUN})).`,
  });
  console.log(`::notice::${tag} marcada em ${SHA}`);
}

async function principal(args) {
  const api = abrirApi(credencial()), [modo, ...resto] = args;
  if (modo === 'selo' && resto.length === 1) return selo(api, resto[0]);
  const c = resto.indexOf('--commit'), ponta = c < 0 ? 'HEAD' : resto.splice(c, 2)[1];
  const conserto = resto[0] === '--conserto';
  if (modo !== 'trava' || !ponta || resto.length > Number(conserto)) throw new Error('uso: node tools/completo.mjs trava [--conserto] [--commit <sha>] | selo <version.json>');
  const motivos = await acusacoes(api, { ponta, conserto });
  if (!motivos.length) return console.log('trava: livre');
  console.log(motivos.map((m) => `trava: FECHADA — ${m}`).join('\n'));
  process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Atrás de proxy HTTPS o fetch do Node só passa por ele com esta variável, lida na partida.
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
    const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' } });
    process.exit(r.status ?? 2);
  }
  await principal(process.argv.slice(2)).catch((e) => { console.error(`completo: desconhecido, não passa por livre (${e.message})`); process.exitCode = 2; });
}
