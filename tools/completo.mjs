#!/usr/bin/env node
// O completo (`.github/workflows/lentos.yml`): a suíte inteira e os e2e lentos, depois de cada publicação de código.
//   node tools/completo.mjs trava [--conserto]   antes do push em main: pode entrar?
//   node tools/completo.mjs selo <version.json>  só no CI: marca a versão estável (tag e release)
// O completo vermelho do main é aviso: os outros lotes seguem. A trava só recusa (código 1) com a linha
// `**Fila parada:** <motivo>` no §Agora do roadmap do main remoto; consulta que falha é código 2, e não passa por livre.
// `--conserto` é do lote que conserta ou reverte o defeito grave, e dispensa só essa recusa.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

/** Item ou parágrafo que começa por "Fila parada" e pontuação (ou um negrito que acaba em dois-pontos), com qualquer marcador e negrito: o que se escreve às pressas também para. */
const LINHA_PARADA = /^(?:[^\S\n]*(?:[-*+>]|#+|\d+[.)])[^\S\n]+|(?!\s))[^\p{L}\p{N}`"'“«\n]*fila[^\S\n]+parada(?:[^*\n]*:(?=\*\*)|(?:[*_]|[^\S\n])*(?:\([^)\n]*\))?(?:[*_]|[^\S\n])*[:—–.,!-])(.*)$/miu;

/**
 * O motivo da fila parada, ou `null`. Só vale a linha do §Agora: a menção no meio de um texto (ou em linha recuada sem
 * marcador, a continuação de um item), entre crases, em bloco de código ou em comentário, não. Roadmap sem §Agora é falha, não "livre".
 */
export function filaParada(roadmap) {
  const visivel = roadmap.replace(/\r/g, '').replace(/^ *(`{3,}|~{3,})[\s\S]*?^ *\1.*$/gm, '').replace(/(?<!`)<!--[\s\S]*?-->/g, '');
  const agora = visivel.split(/^## /m).slice(1).find((s) => /^Agora *\n/.test(s));
  if (agora === undefined) throw new Error('o roadmap do main não tem a seção Agora');
  const m = agora.match(LINHA_PARADA);
  return m && (m[1].replace(/^[*_\s]+|[*_\s]+$/g, '') || 'sem motivo escrito');
}

/** O roadmap do main de agora, lido do GitHub: o clone pode estar velho. */
async function roadmapDoMain(api) {
  const { encoding, content } = await api('contents/docs/ROADMAP.md?ref=main');
  if (encoding !== 'base64' || !content) throw new Error('a API não devolveu o roadmap do main');
  return Buffer.from(content, 'base64').toString('utf8');
}

/** O que se diz antes de um push em main: `recusa`, e as `linhas` que o `trava`, o `estado.sh` e o `juntar.mjs` mostram. */
export async function trava(api, { conserto = false, rodadas } = {}) {
  const parada = filaParada(await roadmapDoMain(api)), recusa = parada !== null && !conserto;
  const aviso = `FILA PARADA — ${parada}; só entra o conserto (--conserto)`;
  const lidas = rodadas ?? await rodadasDoMain(api).catch((e) => { throw parada === null ? e : new Error(`${aviso}; completo do main: ${e.message}`); });
  const ruim = lidas.find(({ run, jobs }) => vermelho(run, jobs));
  const linhas = [];
  if (ruim) linhas.push(`aviso — completo do main em ${ruim.run.head_sha.slice(0, 7)}: ${situacao(ruim.run, ruim.jobs)}; a dona conserta ou reverte${parada === null ? ', e os outros lotes seguem publicando' : ''}`);
  if (parada !== null) linhas.push(aviso);
  if (!recusa) linhas.push(parada === null ? 'livre' : 'livre para o conserto');
  return { recusa, linhas: linhas.map((l) => `trava: ${l}`) };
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
  const conserto = resto[0] === '--conserto';
  if (modo !== 'trava' || resto.length > Number(conserto)) throw new Error('uso: node tools/completo.mjs trava [--conserto] | selo <version.json>');
  const { recusa, linhas } = await trava(api, { conserto });
  console.log(linhas.join('\n'));
  if (recusa) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Atrás de proxy HTTPS o fetch do Node só passa por ele com esta variável, lida na partida.
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
    const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' } });
    process.exit(r.status ?? 2);
  }
  await principal(process.argv.slice(2)).catch((e) => { console.error(`completo: desconhecido, não passa por livre (${e.message})`); process.exitCode = 2; });
}
