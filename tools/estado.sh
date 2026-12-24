#!/usr/bin/env bash
# Estado MEDIDO do projeto: o que este script não imprimiu nesta sessão não se
# cita. Uso: tools/estado.sh [--ci] [--metricas] [--resumo]
#   (sem opção)  clone local: HEAD, árvore, distância do origin/main local
#   --ci         CI do SHA do HEAD, com o que segura o site e os e2e lentos em
#                separado; os lentos mais recentes do main; último deploy do Pages e o SHA que o site
#                SERVE (version.json) — publicado só se o site servir o HEAD
#                ou um commit que só difere dele em documentação (so_docs.sh)
#   --metricas   runs recentes concluídos: verdes/vermelhos e duração
#   --resumo     abrevia para abrir sessão: uma linha por assunto
# Sai com 1 se alguma consulta (CI, deploy, site, métricas) falhou: o
# "desconhecido" não passa por publicado. ESTADO_API/ESTADO_SITE trocam os
# endereços (testes).
# Não faz fetch nem escreve nada; para comparar com o remoto atualizado, rode
# `git fetch origin` antes. Credencial só é lida (cofre, depois o arquivo
# reserva) e nunca impressa.
set -uo pipefail
cd "$(dirname "$0")/.."

CI=0; METRICAS=0; RESUMO=0
for arg in "$@"; do
  case "$arg" in
    --ci) CI=1 ;;
    --metricas) METRICAS=1 ;;
    --resumo) RESUMO=1 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "opção desconhecida: $arg (use --help)" >&2; exit 2 ;;
  esac
done

g() { git -c safe.directory='*' "$@"; }

HEAD_SHA=$(g rev-parse HEAD 2>/dev/null || echo '')
ARVORE=$(g status --porcelain 2>/dev/null | wc -l)
DIST=''
if g rev-parse -q --verify origin/main >/dev/null; then
  read -r atras frente < <(g rev-list --left-right --count origin/main...HEAD 2>/dev/null || echo '? ?')
  DIST="origin/main $(g rev-parse --short origin/main) · $frente à frente, $atras atrás (ref local, sem fetch)"
fi

if [ "$RESUMO" -eq 1 ]; then
  echo "▶ $(g log -1 --format='%h %s' 2>/dev/null | cut -c1-64 || echo '(sem commit)')"
  echo "  branch $(g branch --show-current 2>/dev/null || echo '?') · árvore $ARVORE · gate tools/testes.sh${DIST:+ · $DIST}"
else
  echo "== Projeto Galápago (clone local)"
  echo "HEAD: $(g log -1 --format='%h %s' 2>/dev/null || echo '(sem commit)')"
  echo "branch: $(g branch --show-current 2>/dev/null || echo '?')"
  [ -n "$DIST" ] && echo "$DIST"
  echo "árvore: $ARVORE arquivo(s) alterado(s)"
  echo "web: pnpm $(cd web && pnpm --version 2>/dev/null || echo AUSENTE) · gate: tools/testes.sh"
fi

if [ "$CI" -eq 1 ] || [ "$METRICAS" -eq 1 ]; then
  # Atrás de proxy HTTPS (sessão na nuvem) o fetch do Node só passa por ele com
  # NODE_USE_ENV_PROXY=1; fora disso nada muda.
  if [ -n "${HTTPS_PROXY:-${https_proxy:-}}" ] && [ -z "${NODE_USE_ENV_PROXY:-}" ]; then
    export NODE_USE_ENV_PROXY=1 NODE_NO_WARNINGS=1
  fi
  HEAD_SHA="$HEAD_SHA" CI="$CI" METRICAS="$METRICAS" RESUMO="$RESUMO" node --input-type=module - <<'EOF'
import fs from 'fs';
import { execFileSync } from 'child_process';
const REPO = 'jonathasptbr-gh/Projeto-Galapago';
const API = process.env.ESTADO_API || 'https://api.github.com';
const SITE = process.env.ESTADO_SITE || 'https://jonathasptbr-gh.github.io/Projeto-Galapago/';
const home = process.env.HOME;
const head = process.env.HEAD_SHA || '';
let T = '';
try {
  const y = fs.readFileSync(home + '/.dsh/.credentials.yaml', 'utf8');
  const m = y.match(/GITHUB_TOKEN:\s*['"]?([^'"\s]+)/); if (m) T = m[1];
} catch {}
if (!T) try { T = fs.readFileSync(home + '/.dsh-github/token', 'utf8').trim(); } catch {}
if (!T) T = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const h = { 'User-Agent': 'estado', Accept: 'application/vnd.github+json' };
if (T) h.Authorization = 'Bearer ' + T;
const api = async (u) => {
  const r = await fetch(`${API}/repos/${REPO}/${u}`, { headers: h });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${j.message ?? ''}`.trim());
  return j;
};
const curto = (s) => (s || '').slice(0, 7);
/** Os jobs do run: os que seguram o site e os e2e lentos (`lentos` ou `lentos / …`). */
const partes = async (run) => {
  const { jobs = [] } = await api(`actions/runs/${run.id}/jobs?per_page=100`);
  const lento = (j) => /^lentos( \/|$)/.test(j.name);
  return { site: jobs.filter((j) => !lento(j)), lentos: jobs.filter(lento) };
};
/** Vermelho vem primeiro, mesmo com o resto ainda correndo. */
const situacao = (jobs) => {
  const ruins = jobs.filter((j) => ['failure', 'timed_out', 'startup_failure'].includes(j.conclusion)).map((j) => j.name);
  const faltam = jobs.filter((j) => j.status !== 'completed').length;
  const resto = faltam ? ` · faltam ${faltam} de ${jobs.length}` : '';
  if (ruins.length) return `VERMELHO (${ruins.join(', ')})${resto}`;
  if (faltam) return `correndo${resto}`;
  if (jobs.some((j) => j.conclusion === 'cancelled')) return 'cancelado (cedeu a vez a um commit mais novo, ou parado à mão)';
  return jobs.some((j) => j.conclusion === 'success') ? 'verde' : 'não rodou';
};
const resumo = process.env.RESUMO === '1';
const capturado = [];
const logOriginal = console.log;
if (resumo) console.log = (...a) => capturado.push(a.join(' '));
// Consulta que falha imprime "desconhecido" e leva o código de saída a 1.
const tenta = async (nome, f) => {
  try { await f(); } catch (e) { console.log(`${nome}: desconhecido (${e.message})`); process.exitCode = 1; }
};
if (!T) console.log('credencial: ausente — consultas à API podem falhar por limite (sem autenticação)');

if (process.env.CI === '1') {
  console.log('== CI e publicação');
  await tenta('CI do HEAD', async () => {
    const { workflow_runs: runs = [] } = await api(`actions/runs?head_sha=${head}&per_page=10`);
    if (!runs.length) { console.log(`CI do HEAD ${curto(head)}: nenhum run (commit fora do remoto ou fora dos gatilhos do workflow)`); return; }
    for (const x of runs) {
      console.log(`CI do HEAD ${curto(head)}: ${x.name} #${x.run_number} ${x.status}/${x.conclusion ?? '-'} (${x.event}) — ${x.html_url}`);
      const { site, lentos } = await partes(x);
      console.log(`CI do HEAD, segura o site: ${situacao(site)}`);
      console.log(`CI do HEAD, e2e lentos: ${situacao(lentos)}`);
    }
  });
  // O HEAD pode ser só documentação, ou os lentos dele terem cedido a vez: vale a última rodada que correu.
  await tenta('e2e lentos no main', async () => {
    const { workflow_runs: runs = [] } = await api('actions/workflows/web.yml/runs?branch=main&event=push&per_page=15');
    for (const x of runs) {
      const { lentos } = await partes(x);
      if (!lentos.some((j) => j.status !== 'completed' || ['success', 'failure', 'timed_out'].includes(j.conclusion))) continue;
      console.log(`e2e lentos no main, a última rodada: ${curto(x.head_sha)} — ${situacao(lentos)}`);
      return;
    }
    console.log('e2e lentos no main: nenhuma rodada nos últimos runs');
  });
  await tenta('deploy do Pages', async () => {
    const deps = await api('deployments?environment=github-pages&per_page=1');
    const d = deps[0];
    if (!d) { console.log('deploy do Pages: nenhum registrado'); return; }
    const st = (await api(`deployments/${d.id}/statuses?per_page=1`))[0];
    console.log(`último deploy do Pages: ${curto(d.sha)} em ${d.created_at} — ${st ? st.state : 'sem status'}`);
  });
  await tenta('site serve', async () => {
    const r = await fetch(SITE + 'version.json?t=' + Date.now(), { cache: 'no-store', headers: { 'User-Agent': 'estado' } });
    if (r.status === 404) { console.log('site serve: sem version.json (deploy anterior ao carimbo da etapa 2) — revisão servida desconhecida'); return; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const v = await r.json();
    const igual = v.sha === head;
    // Push só de documentação não publica: o site segue no último commit de código.
    const mesmoJogo = !igual && execFileSync('tools/so_docs.sh', [v.sha ?? '', head], { encoding: 'utf8' }).trim() === 'true';
    console.log(`site serve: ${v.versao ? "versão " + v.versao + " · " : ""}${curto(v.sha)} (run #${v.run}) — ${igual ? 'É o HEAD local' : mesmoJogo ? `É o jogo do HEAD local (${curto(head)} só difere em documentação)` : 'NÃO é o HEAD local ' + curto(head)}`);
    if (!igual && !mesmoJogo) console.log('  (quem publica é o run do último commit de código, com o e2e rápido verde: push só de documentação não publica; depois, o CDN leva alguns minutos)');
  });
}

if (process.env.METRICAS === '1') {
  console.log('== métricas (medidas agora)');
  await tenta('métricas', async () => {
    const { workflow_runs } = await api('actions/runs?per_page=20');
    const runs = (workflow_runs || []).filter((x) => x.status === 'completed');
    if (!runs.length) { console.log('CI: nenhum run concluído'); return; }
    const verdes = runs.filter((x) => x.conclusion === 'success').length;
    const dur = runs.map((x) => Math.round((new Date(x.updated_at) - new Date(x.run_started_at)) / 1000)).sort((a, b) => a - b);
    console.log(`runs concluídos (últimos ${runs.length}, todos os workflows): ${verdes} verde(s), ${runs.length - verdes} vermelho(s) · mediana ${dur[Math.floor(dur.length / 2)]} s`);
    for (const x of runs.slice(0, 5)) {
      const s = Math.round((new Date(x.updated_at) - new Date(x.run_started_at)) / 1000);
      console.log(`  ${x.name} #${x.run_number} ${x.conclusion === 'success' ? 'ok    ' : 'falhou'} ${String(s).padStart(4)} s · ${curto(x.head_sha)} · ${x.event}`);
    }
  });
}
if (resumo) {
  console.log = logOriginal;
  const assuntos = /^(CI do HEAD|e2e lentos|site serve|(último )?deploy do Pages|credencial|runs concluídos|CI: |métricas)/;
  for (const l of capturado.filter((x) => assuntos.test(x))) logOriginal('  ' + l);
}
EOF
  SAIDA=$?
fi
if [ "$METRICAS" -eq 1 ] && [ -f "$HOME/.dsh-github/uso.mjs" ]; then
  echo "custo de sessão (kit da máquina): node ~/.dsh-github/uso.mjs --preco <novo> <cache> <saída>"
fi
exit "${SAIDA:-0}"
