// A trava e o selo do completo, num repositório de mentira e contra uma API de mentira; e o que os workflows prometem.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const FERRAMENTA = path.join(import.meta.dirname, 'completo.mjs');
const FLUXOS = path.join(import.meta.dirname, '../.github/workflows');
const RUNS = 'actions/workflows/lentos.yml/runs', WEB = 'actions/workflows/web.yml/runs';

/** Roda a ferramenta; `rotas`: caminho sem query → JSON, ou função. Devolve a saída, o código e o que foi escrito (POST). */
async function roda(rotas, args, env = {}) {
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
    const filho = spawn(process.execPath, [FERRAMENTA, ...args], {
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

/** Um main com mundo e um `git` que commita `{ arquivo: texto }` e devolve o sha. */
async function comRepo(f) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'completo-'));
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@exemplo.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commit = (arquivos) => {
    for (const [n, t] of Object.entries(arquivos)) { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), t); }
    git('add', '.'); git('commit', '-qm', Object.keys(arquivos)[0]);
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '-q', '-b', 'main');
    const base = commit({ 'web/src/sim/mapa/a.ts': "import r from '../../../../dados/relevo.json';", 'dados/relevo.json': '1', 'dados/audio.json': '1', 'web/src/x.ts': '1' });
    git('update-ref', 'refs/remotes/origin/main', base);
    git('checkout', '-qb', 'lote');
    await f({ git, commit, base, trava: (rotas, ...a) => roda(rotas, ['trava', ...a], { JUNTAR_RAIZ: dir }) });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('a trava fecha com o completo do main vermelho, até um verde mais novo; a rodada que cedeu não conta', async () => {
  await comRepo(async ({ commit, base, trava }) => {
    commit({ 'web/src/x.ts': '2' });
    const main = (...runs) => ({
      [RUNS]: { workflow_runs: runs.map(([id, c, ev]) => run(id, base, c, ev)) },
      'actions/runs/1/jobs': VERDE, 'actions/runs/2/jobs': RUBRO, 'actions/runs/3/jobs': CEDEU, 'actions/runs/4/jobs': { jobs: [job('testes (1)', null)] },
      'actions/runs/5/jobs': { jobs: [job('testes (1)', 'failure'), job('testes (2)', null)] },
    });
    assert.equal((await trava(main([1, 'success'], [2, 'failure']))).status, 0);
    for (const runs of [[[2, 'failure'], [1, 'success']], [[3, 'success'], [2, 'failure']], [[4, null], [2, 'failure']], [[5, null], [1, 'success']]]) {
      const r = await trava(main(...runs));
      assert.equal(r.status, 1, r.saida);
      assert.match(r.saida, /FECHADA — completo do main em .*VERMELHO \(testes \(1\)\)/);
    }
    assert.equal((await trava(main([2, 'failure']), '--conserto')).status, 0);
    const fork = await trava(main([1, 'success', 'pull_request'], [2, 'failure']));
    assert.equal(fork.status, 1, 'o verde de um PR de fork, de ramo também chamado main, não abre');
    assert.equal((await trava({})).status, 2, 'API muda não passa por livre');
    assert.equal((await trava({ [RUNS]: {} })).status, 2, 'resposta sem a lista também não');
    // Uma página inteira de pushes só de documentação na frente do vermelho.
    const docs = Array.from({ length: 100 }, () => run(3, base, 'success'));
    const paginas = { ...main(), [RUNS]: (url) => ({ workflow_runs: url.includes('page=1&') ? docs : [run(2, base, 'failure')] }) };
    assert.equal((await trava(paginas)).status, 1, 'o vermelho na segunda página');
    // Repetir o run vermelho não abre a trava enquanto ele corre.
    const repetido = { ...main(), [RUNS]: { workflow_runs: [{ ...run(4, base, null), run_attempt: 2 }, run(1, base, 'success')] }, 'actions/runs/4/attempts/1/jobs': RUBRO };
    assert.match((await trava(repetido)).saida, /FECHADA .*VERMELHO \(testes \(1\)\) · ainda correndo/);
    const cedeu = { ...main(), [RUNS]: { workflow_runs: [{ ...run(3, base, 'success'), run_attempt: 3 }, run(1, base, 'success')] }, 'actions/runs/3/attempts/2/jobs': { jobs: [] }, 'actions/runs/3/attempts/1/jobs': RUBRO };
    assert.equal((await trava(cedeu)).status, 1, 'a repetição que cedeu a vez, atrás de uma tentativa vazia');
    const semSelo = { ...main([6, 'failure']), 'actions/runs/6/jobs': { jobs: [...VERDE.jobs, job('versão estável', 'failure')] } };
    assert.equal((await trava(semSelo)).status, 0, 'só o selo falhou: os testes estão verdes');
    assert.equal((await trava(main([1, 'success']), '--qualquer')).status, 2);
  });
});

test('o lote que muda a geração do mundo pede completo verde no ramo, e só ele', async () => {
  await comRepo(async ({ git, commit, base, trava }) => {
    let verdes = [];
    const rotas = { [RUNS]: (url) => ({ workflow_runs: url.includes('status=success') ? verdes : [] }), 'actions/runs/1/jobs': VERDE, 'actions/runs/3/jobs': CEDEU };
    commit({ 'dados/audio.json': '2', 'web/src/x.ts': '2' });
    assert.equal((await trava(rotas)).status, 0, 'dado que o mapa não importa');
    const mundo = commit({ 'dados/relevo.json': '2' });
    let r = await trava(rotas);
    assert.equal(r.status, 1);
    assert.match(r.saida, new RegExp(`${mundo.slice(0, 7)} .*muda a geração do mundo`));
    assert.equal((await trava(rotas, '--conserto')).status, 1, 'o conserto também');
    // Só vale quem rodou a suíte, num run de confiança, com este mundo.
    for (const v of [run(3, mundo, 'success'), run(1, base, 'success'), run(1, mundo, 'success', 'pull_request'), run(1, 'f'.repeat(40), 'success')]) {
      verdes = [v];
      assert.equal((await trava(rotas)).status, 1, JSON.stringify(v));
    }
    verdes = [run(1, mundo, 'success', 'workflow_dispatch')];
    assert.equal((await trava(rotas)).status, 0);
    commit({ 'web/src/x.ts': '3' });
    assert.equal((await trava(rotas)).status, 0, 'retoque fora do mundo aproveita o verde');

    // Num conjunto, cada lote responde pelo seu, e o main trazido para dentro não conta.
    git('checkout', '-qb', 'outro', 'main');
    const outro = commit({ 'web/src/sim/mapa/b.ts': '1' });
    git('checkout', '-qb', 'conjunto', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Lote lote', 'lote');
    assert.equal((await trava(rotas)).status, 0);
    git('merge', '-q', '--no-ff', '-m', 'Lote outro', 'outro');
    r = await trava(rotas);
    assert.equal(r.status, 1);
    assert.match(r.saida, /Lote outro/);
    assert.doesNotMatch(r.saida, /Lote lote/);
    verdes = [run(1, mundo, 'success'), run(1, outro, 'success')];
    assert.equal((await trava(rotas)).status, 0);

    // Publicado e revertido: o conserto volta a um mundo que o main já teve, sem esperar outro completo.
    verdes = [];
    const conjunto = git('rev-parse', 'conjunto');
    git('update-ref', 'refs/remotes/origin/main', conjunto);
    git('revert', '--no-edit', '-m', '1', 'conjunto');
    assert.equal((await trava(rotas)).status, 1);
    assert.equal((await trava(rotas, '--conserto')).status, 1, 'sem vermelho não há o que consertar');
    const rubro = { ...rotas, [RUNS]: (url) => ({ workflow_runs: url.includes('status=success') ? [] : [run(2, conjunto, 'failure')] }), 'actions/runs/2/jobs': RUBRO };
    assert.equal((await trava(rubro, '--conserto')).status, 0);
    // Desfazer o revert devolveria o mundo que ficou vermelho.
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('revert', '--no-edit', 'HEAD');
    assert.equal((await trava(rubro, '--conserto')).status, 1);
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
