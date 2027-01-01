// A trava e o selo do completo, contra uma API de mentira; e o que os workflows prometem.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const FERRAMENTA = path.join(import.meta.dirname, 'completo.mjs');
const FLUXOS = path.join(import.meta.dirname, '../.github/workflows');
const RUNS = 'actions/workflows/lentos.yml/runs', WEB = 'actions/workflows/web.yml/runs', ROADMAP = 'contents/docs/ROADMAP.md';
/** O roadmap que o GitHub serve, só no main: pedido de outro ramo é 404. */
const roadmap = (agora, resto = '## Bugs\n\nnenhum\n') => (url) => (url.includes('ref=main') ? { encoding: 'base64', content: Buffer.from(`# Roadmap\n\n## Agora\n\n- **Ordem:** x.\n${agora}\n\n${resto}`).toString('base64') } : undefined);
const PARADA = '- **Fila parada:** o jogo não abre (B200)';

/** Roda a ferramenta; `rotas`: caminho sem query → JSON, ou função (sem `ROADMAP`, a fila anda). Devolve a saída, o código e o que foi escrito (POST). */
async function roda(pedidas, args, env = {}, ferramenta = FERRAMENTA) {
  const rotas = { [ROADMAP]: roadmap(''), ...pedidas };
  const escritos = [];
  const servidor = http.createServer(async (req, res) => {
    const rota = req.url.split('?')[0].replace('/repos/dono/jogo/', '');
    if (req.method !== 'GET') { let c = ''; for await (const p of req) c += p; escritos.push([rota, JSON.parse(c)]); }
    let corpo = rotas[rota];
    if (typeof corpo === 'function') corpo = corpo(req.url);
    res.writeHead(corpo === undefined ? 404 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(corpo ?? { message: 'Not Found' }));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  try {
    const filho = spawn(process.execPath, [ferramenta, ...args], {
      cwd: path.dirname(ferramenta),
      env: { PATH: process.env.PATH, HOME: '/nonexistent', ESTADO_API: `http://127.0.0.1:${servidor.address().port}`, GITHUB_REPOSITORY: 'dono/jogo', SELO_ESPERA_MS: '1', ...env }, timeout: 30_000,
    });
    let saida = '';
    filho.stdout.on('data', (d) => { saida += d; });
    filho.stderr.on('data', (d) => { saida += d; });
    const status = await new Promise((ok) => filho.on('close', ok));
    return { status, saida, escritos };
  } finally { servidor.close(); }
}

const job = (name, conclusion) => ({ name, conclusion, status: conclusion ? 'completed' : 'in_progress' });
const run = (id, sha, conclusion, event = 'push') => ({ id, head_sha: sha, event, path: '.github/workflows/lentos.yml', conclusion, status: conclusion ? 'completed' : 'in_progress' });
const VERDE = { jobs: [job('vez', 'success'), job('testes (1)', 'success'), job('e2e (1)', 'success')] };
const RUBRO = { jobs: [job('vez', 'success'), job('testes (1)', 'failure'), job('versão estável', 'skipped')] };
const CEDEU = { jobs: [job('vez', 'success'), job('testes', 'skipped'), job('e2e', 'skipped')] };

test('o completo do main vermelho avisa sem recusar, até um verde mais novo; a rodada que cedeu não conta', async () => {
  const base = 'b'.repeat(40), trava = (rotas, ...a) => roda(rotas, ['trava', ...a]);
  const main = (...runs) => ({
    [RUNS]: { workflow_runs: runs.map(([id, c, ev]) => run(id, base, c, ev)) },
    'actions/runs/1/jobs': VERDE, 'actions/runs/2/jobs': RUBRO, 'actions/runs/3/jobs': CEDEU, 'actions/runs/4/jobs': { jobs: [job('testes (1)', null)] },
    'actions/runs/5/jobs': { jobs: [job('testes (1)', 'failure'), job('testes (2)', null)] },
  });
  const livre = (r, porque) => { assert.equal(r.status, 0, r.saida); assert.equal(r.saida, 'trava: livre\n', porque); };
  const avisa = (r, porque) => {
    assert.equal(r.status, 0, r.saida);
    assert.match(r.saida, /^trava: aviso — completo do main em bbbbbbb: VERMELHO \(testes \(1\)\).*\ntrava: livre\n$/, porque);
  };
  livre(await trava(main([1, 'success'], [2, 'failure'])));
  for (const runs of [[[2, 'failure'], [1, 'success']], [[3, 'success'], [2, 'failure']], [[4, null], [2, 'failure']], [[5, null], [1, 'success']]]) {
    avisa(await trava(main(...runs)));
  }
  avisa(await trava(main([2, 'failure']), '--conserto'), 'o --conserto não cala o aviso');
  avisa(await trava(main([1, 'success', 'pull_request'], [2, 'failure'])), 'o verde de um PR de fork, de ramo também chamado main, não conta');
  assert.equal((await trava({})).status, 2, 'API muda não passa por livre');
  assert.equal((await trava({ [RUNS]: {} })).status, 2, 'resposta sem a lista também não');
  // Uma página inteira de pushes só de documentação na frente do vermelho.
  const docs = Array.from({ length: 100 }, () => run(3, base, 'success'));
  const paginas = { ...main(), [RUNS]: (url) => ({ workflow_runs: url.includes('page=1&') ? docs : [run(2, base, 'failure')] }) };
  avisa(await trava(paginas), 'o vermelho na segunda página');
  // Repetir o run vermelho não cala o aviso enquanto ele corre.
  const repetido = { ...main(), [RUNS]: { workflow_runs: [{ ...run(4, base, null), run_attempt: 2 }, run(1, base, 'success')] }, 'actions/runs/4/attempts/1/jobs': RUBRO };
  assert.match((await trava(repetido)).saida, /aviso .*VERMELHO \(testes \(1\)\) · ainda correndo/);
  const cedeu = { ...main(), [RUNS]: { workflow_runs: [{ ...run(3, base, 'success'), run_attempt: 3 }, run(1, base, 'success')] }, 'actions/runs/3/attempts/2/jobs': { jobs: [] }, 'actions/runs/3/attempts/1/jobs': RUBRO };
  avisa(await trava(cedeu), 'a repetição que cedeu a vez, atrás de uma tentativa vazia');
  const semSelo = { ...main([6, 'failure']), 'actions/runs/6/jobs': { jobs: [...VERDE.jobs, job('versão estável', 'failure')] } };
  livre(await trava(semSelo), 'só o selo falhou: os testes estão verdes');
  assert.equal((await trava(main([1, 'success']), '--qualquer')).status, 2);
});

test('a fila parada no §Agora do main recusa, mesmo com o completo verde; o --conserto dispensa só ela', async () => {
  const main = (mapa, jobs = VERDE) => ({ [ROADMAP]: mapa, [RUNS]: { workflow_runs: [run(1, 'b'.repeat(40), jobs === VERDE ? 'success' : 'failure')] }, 'actions/runs/1/jobs': jobs });
  const trava = (rotas, ...a) => roda(rotas, ['trava', ...a]);
  const M = 'o jogo não abre (B200)';
  for (const linha of [PARADA, PARADA.slice(2), `- **Fila parada**: ${M}`, `- **Fila parada (operador):** ${M}`, `- **Fila parada** (operador): ${M}`, `- **Fila parada: ${M}**`,
    `- **Fila parada.** ${M}`, `- **Fila parada**, ${M}`, `- **Fila parada desde 0.2.70:** ${M}`, `- **Fila parada (operador, [B2](#b)):** ${M}`, `- **Fila parada** — ${M}`, `- Fila parada: ${M}`, `  - ⛔ **FILA  PARADA:** ${M}`, `1. __Fila parada:__ ${M}`, `> **Fila parada:** ${M}`, `${PARADA}\r`, `- o marcador \`<!--\` abre\n${PARADA}\n- e \`-->\` fecha`]) {
    const r = await trava(main(roadmap(linha)));
    assert.equal(r.status, 1, r.saida);
    assert.match(r.saida, /^trava: FILA PARADA — o jogo não abre \(B200\);/);
    assert.doesNotMatch(r.saida, /livre/);
  }
  const semMotivo = await trava(main(roadmap('**Fila parada:**')));
  assert.equal(semMotivo.status, 1);
  assert.match(semMotivo.saida, /sem motivo escrito/);
  const ambos = await trava(main(roadmap(PARADA), RUBRO));
  assert.equal(ambos.status, 1);
  assert.match(ambos.saida, /aviso — completo do main em bbbbbbb: VERMELHO[^]*FILA PARADA/);
  assert.doesNotMatch(ambos.saida, /seguem publicando/);
  const semRuns = await trava({ [ROADMAP]: roadmap(PARADA) });
  assert.equal(semRuns.status, 2);
  assert.match(semRuns.saida, /FILA PARADA — o jogo não abre/, 'o motivo já lido não some com a outra consulta');
  const conserto = await trava(main(roadmap(PARADA)), '--conserto');
  assert.equal(conserto.status, 0, conserto.saida);
  assert.match(conserto.saida, /FILA PARADA — o jogo não abre[^]*livre para o conserto/);

  // Falar da linha não para a fila, nem a linha fora do §Agora.
  for (const mapa of [
    roadmap('- **Regra:** defeito grave põe aqui a linha `**Fila parada:** <motivo>`, e **Fila parada:** some com o conserto.\n  `**Fila parada:** x` é o formato.'),
    roadmap('- **Fila parada** só por defeito grave: o formato está no protocolo.'),
    roadmap('- **Regra:** quem acha o defeito escreve\n  **Fila parada:** e o motivo.'),
    roadmap('```md\n**Fila parada:** exemplo\n```\n````md\n```\n**Fila parada:** exemplo\n```\n````\n<!--\n**Fila parada:** exemplo\n-->\n- <!-- **Fila parada:** exemplo -->\n- texto <!--\n**Fila parada:** exemplo\n-->'),
    roadmap('', `## Bugs\n\n${PARADA}\n`),
  ]) {
    const r = await trava(main(mapa));
    assert.equal(r.status, 0, r.saida);
    assert.equal(r.saida, 'trava: livre\n');
  }

  // Roadmap que não se lê não passa por livre, nem para o conserto.
  const semAgora = { encoding: 'base64', content: Buffer.from(`# Roadmap\n\n${PARADA}\n`).toString('base64') };
  for (const mapa of [undefined, {}, { encoding: 'none', content: '' }, semAgora]) for (const a of [[], ['--conserto']]) {
    const r = await trava(main(mapa), ...a);
    assert.equal(r.status, 2, r.saida);
    assert.doesNotMatch(r.saida, /trava: livre/);
  }
});

/** Um clone de mentira com `origin/main`, no HEAD um lote que muda a geração do mundo, e a cópia da ferramenta que o lê. */
async function comLoteDoMundo(f) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'completo-'));
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@exemplo.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const mapa = path.join(dir, 'web/src/sim/mapa/a.ts');
  const commit = (texto) => { fs.writeFileSync(mapa, texto); git('add', '.'); git('commit', '-qm', texto); return git('rev-parse', 'HEAD'); };
  try {
    git('init', '-q', '-b', 'main');
    fs.mkdirSync(path.dirname(mapa), { recursive: true });
    const base = commit('1');
    git('update-ref', 'refs/remotes/origin/main', base);
    commit('2');
    const copia = path.join(dir, 'tools/completo.mjs');
    fs.mkdirSync(path.dirname(copia));
    fs.copyFileSync(FERRAMENTA, copia);
    await f(base, (rotas) => roda(rotas, ['trava'], {}, copia), dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('lote que muda web/src/sim/mapa/ não pede completo no ramo; e a fila se lê do main remoto, não do clone', async () => {
  await comLoteDoMundo(async (base, trava, dir) => {
    const main = (mapa) => ({ [ROADMAP]: mapa, [RUNS]: { workflow_runs: [run(1, base, 'success')] }, 'actions/runs/1/jobs': VERDE });
    const local = (agora) => fs.writeFileSync(path.join(dir, 'docs/ROADMAP.md'), `# Roadmap\n\n## Agora\n\n${agora}\n`);
    fs.mkdirSync(path.join(dir, 'docs'));
    local(PARADA);
    const livre = await trava(main(roadmap('')));
    assert.equal(livre.status, 0, livre.saida);
    local('');
    const parada = await trava(main(roadmap(PARADA)));
    assert.equal(parada.status, 1, parada.saida);
  });
});

test('o selo só sai no main, do build deste commit, com o Web verde, e uma vez por versão', async () => {
  const sha = 'a'.repeat(40), pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'selo-')), arquivo = path.join(pasta, 'version.json');
  const env = { GITHUB_SHA: sha, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'push', GITHUB_RUN_ID: '9' };
  const selo = (rotas, mais = {}) => roda({ releases: {}, ...rotas }, ['selo', arquivo], { ...env, ...mais });
  const web = (conclusion) => ({ [WEB]: { workflow_runs: [{ id: 7, status: conclusion ? 'completed' : 'in_progress', conclusion }] }, 'actions/runs/7/jobs': { jobs: [{ ...job('publicar', 'success'), steps: [{ name: 'Publicar no GitHub Pages', conclusion: 'success' }] }] } });
  try {
    fs.writeFileSync(arquivo, JSON.stringify({ versao: '0.1.9', sha }));
    let n = 0;
    const ok = await selo({ ...web('success'), [WEB]: () => web(++n < 3 ? null : 'success')[WEB] });
    assert.equal(ok.status, 0, ok.saida);
    assert.equal(ok.escritos.length, 1);
    assert.equal(ok.escritos[0][0], 'releases');
    assert.partialDeepStrictEqual(ok.escritos[0][1], { tag_name: 'estavel-0.1.9', name: 'estavel-0.1.9', target_commitish: sha });

    const nada = async (r, status) => { assert.equal(r.status, status, r.saida); assert.deepEqual(r.escritos, []); };
    await nada(await selo({ ...web('success'), 'git/ref/tags/estavel-0.1.9': { ref: 'x' } }), 0);
    await nada(await selo({ [WEB]: { workflow_runs: [] } }), 0);
    await nada(await selo(web('failure')), 2);
    await nada(await selo({ ...web('success'), 'actions/runs/7/jobs': { jobs: [{ ...job('publicar', 'success'), steps: [{ name: 'Publicar no GitHub Pages', conclusion: 'skipped' }] }] } }), 0);
    await nada(await selo(web('success'), { GITHUB_EVENT_NAME: 'workflow_dispatch' }), 2);
    await nada(await selo(web(null)), 2);
    await nada(await selo(web('success'), { GITHUB_REF: 'refs/heads/claude/x' }), 2);
    await nada(await selo(web('success'), { GITHUB_EVENT_NAME: 'pull_request' }), 2);
    await nada(await selo(web('success'), { GITHUB_SHA: 'b'.repeat(40) }), 2);
    fs.writeFileSync(arquivo, JSON.stringify({ versao: '0.1.dev', sha }));
    await nada(await selo(web('success')), 2);
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('os workflows: o completo roda a suíte inteira, e a escrita fica num job só, fora de pull request', () => {
  const ler = (f) => fs.readFileSync(path.join(FLUXOS, f), 'utf8').replace(/^ *#.*\n/gm, '');
  const jobs = (texto) => Object.fromEntries(texto.split(/^jobs:\n/m)[1].split(/^ {2}(?=\S)/m).filter((b) => b.trim()).map((b) => [b.split(':')[0], b]));
  const web = jobs(ler('web.yml')), completo = jobs(ler('lentos.yml'));
  const partes = (j) => { const p = JSON.parse(j.match(/parte: (\[.*\])/)[1]); assert.deepEqual(p, p.map((_, i) => i + 1)); };
  for (const j of [web.testes, completo.testes, completo.e2e]) partes(j);
  assert.match(completo.testes, /tools\/testes\.sh suite --shard=\$\{\{ matrix\.parte \}\}\/\$\{\{ strategy\.job-total \}\}/);
  assert.match(web.testes, /tools\/testes\.sh rapidos --shard=\$\{\{ matrix\.parte \}\}\/\$\{\{ strategy\.job-total \}\}/);
  assert.match(web.publicar, /needs: \[gate, testes, build, rapido\]/);

  const escrita = [];
  for (const f of fs.readdirSync(FLUXOS)) {
    const texto = ler(f);
    assert.doesNotMatch(texto, /pull_request_target|workflow_run|write-all/);
    assert.match(texto, /^permissions:\n {2}contents: read\n\n/m);
    for (const [nome, j] of Object.entries(jobs(texto))) for (const [, p] of j.matchAll(/^ +([a-z-]+): write$/gm)) escrita.push(`${f} ${nome} ${p}`);
  }
  assert.deepEqual(escrita.sort(), ['lentos.yml estavel contents', 'web.yml publicar id-token', 'web.yml publicar pages']);
  assert.match(completo.estavel, /needs: \[build, testes, e2e\]\n {4}if: github\.ref == 'refs\/heads\/main' && github\.event_name == 'push'\n {4}name: versão estável\n/);
  assert.match(web.publicar, /\n {4}if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'\n/);
});
