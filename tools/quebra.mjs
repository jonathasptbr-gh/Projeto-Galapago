#!/usr/bin/env node
// Quebra e vê: estraga as linhas que o diff mudou e mostra o que nenhum teste percebeu.
//   node tools/quebra.mjs [--base origin/main] [--max 40] [--vagas 3] [--tempo 60] [--em arquivo:ini-fim]
//   node tools/quebra.mjs --desfaz [--base origin/main]
// `--em` troca o diff por um trecho escolhido. `--desfaz` devolve código e dados à base e diz que teste mudado
// fica vermelho: correção de bug pede ao menos um. Tudo roda em cópias numa pasta temporária; o clone e o git não mudam.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const ts = createRequire(path.join(RAIZ, 'web/package.json'))('typescript');
const K = ts.SyntaxKind;

export const ehTeste = f => /^web\/tests\/.*\.test\.ts$|^tools\/.*\.test\.mjs$/.test(f);
/** O que se estraga e se devolve à base: o jogo, os dados e as ferramentas. */
export const ehCodigo = f => /^web\/src\/.*\.ts$|^dados\/.*\.json$|^tools\/.*\.mjs$/.test(f) && !/\.d\.ts$/.test(f) && !ehTeste(f);

const TROCA = {
  '+': '-', '-': '+', '*': '/', '/': '*', '<': '>=', '<=': '>', '>': '<=', '>=': '<',
  '===': '!==', '!==': '===', '&&': '||', '||': '&&', '??': '&&', '+=': '-=', '-=': '+=', '*=': '/=', '/=': '*=',
};
/** A comparação também quebra na fronteira: `<` vira `<=`. */
const FRONTEIRA = { '<': '<=', '<=': '<', '>': '>=', '>=': '>' };
const outroNumero = t => { const v = Number(t); return v === 0 ? '1' : v === 1 ? '0' : Number.isInteger(v) ? String(v + 1) : String(v * 1.5); };

/**
 * As quebras possíveis nas linhas `ligada(n)` do texto: `{ ini, fim, novo, linha }`, na ordem do arquivo.
 * Cada uma troca um pedaço e deixa o resto igual.
 */
export function quebras(arquivo, texto, ligada) {
  const saida = [];
  const comeco = [0];
  for (let i = 0; i < texto.length; i++) if (texto[i] === '\n') comeco.push(i + 1);
  const linhaDe = pos => { let a = 0, b = comeco.length; while (b - a > 1) { const m = (a + b) >> 1; if (comeco[m] <= pos) a = m; else b = m; } return a + 1; };
  const poe = (ini, fim, novo) => { const linha = linhaDe(ini); if (ligada(linha) && texto.slice(ini, fim) !== novo) saida.push({ ini, fim, novo, linha }); };
  if (arquivo.endsWith('.json')) {
    const semTexto = texto.replace(/"(?:[^"\\]|\\.)*"/g, m => `"${'_'.repeat(m.length - 2)}"`);
    for (const m of semTexto.matchAll(/(?<=[:[,]\s*)(?:-?\d+(?:\.\d+)?|true|false)(?=\s*[,\]}\n])/g)) {
      poe(m.index, m.index + m[0].length, m[0] === 'true' ? 'false' : m[0] === 'false' ? 'true' : outroNumero(m[0]));
    }
    return saida;
  }
  const sf = ts.createSourceFile(arquivo, texto, ts.ScriptTarget.Latest, true);
  const ini = n => n.getStart(sf);
  const ehTexto = n => ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && (ehTexto(n.left) || ehTexto(n.right)));
  /** O GLSL mora em texto: o sinal entre espaços e o número com ponto. */
  const glsl = n => {
    const cru = texto.slice(ini(n) + 1, n.getEnd() - 1), base = ini(n) + 1;
    if (!/\b(vec[234]|float|gl_\w+)\b/.test(cru)) return;
    const semNota = cru.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
    for (const m of semNota.matchAll(/(?<= )[+\-*/<>](?= )|(?<![\w.])\d+\.\d+(?![\w.])/g)) {
      const novo = TROCA[m[0]] ?? { 0: '1.0', 1: '0.0' }[Number(m[0])] ?? (Number(m[0]) * 1.5).toFixed(4);
      poe(base + m.index, base + m.index + m[0].length, novo);
    }
  };
  const visita = n => {
    if (ts.isTypeNode(n) || ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
    if (ts.isBinaryExpression(n)) {
      const o = n.operatorToken, sinal = o.getText(sf);
      if (TROCA[sinal] && !(/^\+=?$/.test(sinal) && ehTexto(n))) {
        poe(ini(o), o.getEnd(), TROCA[sinal]);
        if (FRONTEIRA[sinal]) poe(ini(o), o.getEnd(), FRONTEIRA[sinal]);
      }
    } else if (ts.isNumericLiteral(n) && n.parent.name !== n) poe(ini(n), n.getEnd(), outroNumero(n.text));
    else if (n.kind === K.TrueKeyword) poe(ini(n), n.getEnd(), 'false');
    else if (n.kind === K.FalseKeyword) poe(ini(n), n.getEnd(), 'true');
    else if (ts.isPrefixUnaryExpression(n) && n.operator === K.ExclamationToken) poe(ini(n), n.getEnd(), `!!(${n.operand.getText(sf)})`);
    else if (ts.isExpressionStatement(n) && !ts.isStringLiteral(n.expression)) poe(ini(n), n.getEnd(), ';');
    else if ((ts.isIfStatement(n) || ts.isConditionalExpression(n))) {
      const c = ts.isIfStatement(n) ? n.expression : n.condition;
      for (const v of ['true', 'false']) poe(ini(c), c.getEnd(), v);
    } else if (ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateLiteralToken(n)) glsl(n);
    ts.forEachChild(n, visita);
  };
  visita(sf);
  return saida.sort((a, b) => a.ini - b.ini);
}

/** Até `max` quebras, espalhadas: uma por linha antes da segunda de qualquer linha; o sorteio é sempre o mesmo. */
export function escolher(todas, max) {
  let s = 20261222;
  const sorteio = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const vistas = new Map();
  return todas.map(q => ({ q, r: sorteio() })).sort((a, b) => a.r - b.r)
    .map(({ q }) => { const k = `${q.arquivo}:${q.linha}`, vez = vistas.get(k) ?? 0; vistas.set(k, vez + 1); return { q, vez }; })
    .sort((a, b) => a.vez - b.vez).slice(0, max).map(x => x.q);
}

/** As linhas novas de cada arquivo num `git diff -U0`: nome → Set. */
export function linhasDoDiff(diff) {
  const mapa = new Map();
  let atual = null;
  for (const l of diff.split('\n')) {
    const f = /^\+\+\+ (?:b\/(.*)|\/dev\/null)$/.exec(l);
    if (f) { atual = f[1] ? new Set() : null; if (atual) mapa.set(f[1], atual); continue; }
    const h = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (h && atual) for (let i = 0; i < Number(h[2] ?? 1); i++) atual.add(Number(h[1]) + i);
  }
  return mapa;
}

/**
 * Que testes chegam a cada arquivo, pelo grafo de importações, em lotes do mais perto ao mais longe:
 * o 1º importa o arquivo ou o lê como texto. `(arquivo) => [diretos, a dois passos, os outros]`.
 */
export function alcance(arquivos) {
  const importa = new Map();
  for (const [f, t] of arquivos) {
    if (!/\.(ts|mjs)$/.test(f)) continue;
    const alvos = new Set();
    for (const m of t.matchAll(/\b(?:import|export)(\s+type)?\b(?:[^;'"]*?\bfrom)?\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[2].split('?')[0]));
      const alvo = [p, `${p}.ts`, p.replace(/\.js$/, '.ts')].find(x => arquivos.has(x));
      if (alvo && !m[1]) alvos.add(alvo);
    }
    importa.set(f, alvos);
  }
  const testes = [...arquivos.keys()].filter(ehTeste);
  const chega = new Map(testes.map(t => {
    // Um `Map` percorrido enquanto cresce é uma busca em largura: o valor é a distância.
    const vistos = new Map([[t, 0]]);
    for (const [x, passos] of vistos) for (const y of importa.get(x) ?? []) if (!vistos.has(y)) vistos.set(y, passos + 1);
    return [t, vistos];
  }));
  return f => {
    // O teste que lê o arquivo como texto (`readFileSync`) cita o nome dele.
    const cita = t => new RegExp(`[/'"\`]${path.posix.basename(f).replace(/\./g, '\\.')}`).test(arquivos.get(t));
    const lotes = [[], [], []];
    for (const t of testes) {
      const passos = cita(t) ? 1 : chega.get(t).get(f);
      if (passos) lotes[Math.min(passos, 3) - 1].push(t);
    }
    return lotes;
  };
}

const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28 });
const vivos = new Set();
let parou = false;
/** O cache de módulos do Vitest mora em `node_modules`, que é o do clone. */
const AMBIENTE = { NODE_TEST_CONTEXT: undefined, NO_COLOR: '1', VITEST_FS_MODULE_CACHE: 'false' };

/** Erro de nome que não existe: o teste nem chegou a conferir. */
const SEM_NOME = /is not a (?:function|constructor)|is not defined|does not provide an export|Cannot find (?:module|package)|Failed to (?:resolve|load)|ENOENT/;

/**
 * Roda os testes na cópia `dir`: `verde`, `vermelho` (com a 1ª falha, o arquivo e os erros dela) ou `tempo`.
 * Para na 1ª falha, salvo com `todos`.
 */
async function rodar(dir, testes, segundos, todos = false) {
  const doVitest = testes.filter(t => t.startsWith('web/')).map(t => t.slice(4)), doNode = testes.filter(t => t.startsWith('tools/'));
  for (const [cwd, args] of [
    [path.join(dir, 'web'), doVitest.length && ['node_modules/vitest/vitest.mjs', 'run', ...(todos ? [] : ['--bail', '1']), '--maxWorkers', '1', '--no-cache', ...doVitest]],
    [dir, doNode.length && ['--test', ...doNode]],
  ]) {
    if (!args) continue;
    const r = await new Promise((pronto, falhou) => {
      if (parou) throw new Error('interrompido');
      let saida = '', estourou = false;
      // Grupo próprio: o Vitest abre processos, e o fim do tempo tem de levar todos.
      const p = spawn(process.execPath, args, { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...AMBIENTE } });
      vivos.add(p);
      const fim = setTimeout(() => { estourou = true; matar(p); }, segundos * 1000);
      for (const s of [p.stdout, p.stderr]) s.on('data', d => { saida += d; });
      p.on('error', falhou);
      p.on('close', (codigo, sinal) => { clearTimeout(fim); vivos.delete(p); pronto({ codigo, sinal, saida, estourou }); });
    });
    if (r.estourou) return { fim: 'tempo' };
    // Morto por fora (falta de memória, por exemplo) não é verde nem vermelho.
    if (r.sinal) throw new Error(`um teste foi morto (${r.sinal}): ${testes.slice(0, 3).join(', ')}`);
    if (r.codigo) {
      const falha = /^ *(?:FAIL|✖) +(.*)/m.exec(r.saida)?.[1] ?? r.saida.trim().split('\n').at(-1);
      const onde = /^ *FAIL +(?:\|.*?\| +)?(tests\/\S+\.test\.ts)/m.exec(r.saida)?.[1], noNode = /^ *test at (tools\/\S+?\.test\.mjs):/m.exec(r.saida)?.[1];
      const arquivo = cwd === dir ? noNode : onde && `web/${onde}`;
      const erros = [...new Set([...r.saida.matchAll(/^\s*((?:\w*Error)\b[^\n]*)/gm)].map(m => m[1].trim().slice(0, 160)))];
      return { fim: 'vermelho', falha: falha.slice(0, 160), quem: testes.includes(arquivo) ? [arquivo] : testes.filter(t => t.startsWith(cwd === dir ? 'tools/' : 'web/')), erros };
    }
  }
  return { fim: 'verde' };
}
const matar = p => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* já saiu */ } };

/** Copia o que o git conhece (e o que ainda não foi adicionado); só `node_modules` é o do clone. */
function copiar(dir) {
  for (const f of git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    if (!fs.existsSync(path.join(RAIZ, f))) continue; // apagado sem commit
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(RAIZ, f), path.join(dir, f));
  }
  fs.symlinkSync(path.join(RAIZ, 'web/node_modules'), path.join(dir, 'web/node_modules'));
}

/** Passa cada item por uma das `n` cópias, uma por vez em cada. */
async function emVagas(itens, dirs, faz) {
  const fila = [...itens];
  await Promise.all(dirs.map(async dir => { while (fila.length) await faz(fila.shift(), dir); }));
}

function opcoes(argv) {
  const o = { base: 'origin/main', max: 40, vagas: Math.max(1, os.availableParallelism() - 1), tempo: 60, em: [], desfaz: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !(k in o)) throw new Error(`opção desconhecida: ${argv[i]}`);
    if (k === 'desfaz') { o.desfaz = true; continue; }
    const v = argv[++i];
    if (k === 'em') {
      const m = /^(.+):(\d+)-(\d+)$/.exec(v ?? '');
      if (!m) throw new Error('--em pede arquivo:ini-fim');
      o.em.push({ arquivo: m[1], ini: Number(m[2]), fim: Number(m[3]) });
    } else if (k === 'base') o.base = v;
    else if (!(Number(v) >= 1)) throw new Error(`--${k} pede um número`);
    else o[k] = Number(v);
  }
  return o;
}

/** O que mudou da base (o ponto comum com o HEAD) até o que está no disco, com os arquivos novos. */
export function mudado(base) {
  const de = git('merge-base', base, 'HEAD').trim();
  const linhas = linhasDoDiff(git('diff', '-U0', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', de));
  for (const f of git('ls-files', '-o', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    if (ehCodigo(f) || ehTeste(f)) linhas.set(f, new Set(fs.readFileSync(path.join(RAIZ, f), 'utf8').split('\n').map((_, i) => i + 1)));
  }
  const nomes = new Set([...linhas.keys(), ...git('diff', '--name-only', '--no-renames', '-z', de).split('\0').filter(Boolean)]);
  return { de, linhas, nomes: [...nomes] };
}

/** O código, os testes e as ferramentas que estão no disco: nome → texto, o que o `alcance` lê. */
export const lerTextos = () => new Map(git('ls-files', '-co', '--exclude-standard', '-z').split('\0')
  .filter(f => (ehCodigo(f) || /^(web\/tests|tools)\/.*\.(ts|mjs)$/.test(f)) && fs.existsSync(path.join(RAIZ, f))).map(f => [f, fs.readFileSync(path.join(RAIZ, f), 'utf8')]));

async function quebrar(o, pasta) {
  const linhas = o.em.length ? new Map() : mudado(o.base).linhas;
  for (const e of o.em) { const s = linhas.get(e.arquivo) ?? new Set(); for (let i = e.ini; i <= e.fim; i++) s.add(i); linhas.set(e.arquivo, s); }
  const textos = lerTextos();
  const testesDe = alcance(textos);
  const todas = [...linhas].filter(([f]) => ehCodigo(f) && textos.has(f)).flatMap(([f, s]) => quebras(f, textos.get(f), l => s.has(l)).map(q => ({ arquivo: f, ...q })));
  if (!todas.length) return console.log('quebra: nenhuma linha de código mudada que dê para estragar');
  const plano = escolher(todas, o.max);
  const dirs = Array.from({ length: Math.min(o.vagas, plano.length) }, (_, i) => path.join(pasta, String(i)));
  for (const d of dirs) copiar(d);

  // Sem quebra nenhuma o teste tem de passar: senão o vermelho seria falso. Os diretos se conferem já; os outros, quando acusam.
  const semQuebra = new Map();
  const conferir = (testes, dir) => {
    const chave = testes.join('\n');
    if (!semQuebra.has(chave)) {
      semQuebra.set(chave, rodar(dir, testes, 600).then(r => {
        if (r.fim !== 'verde') throw new Error(`os testes já falham sem quebra (ou precisam do git, que a cópia não tem): ${r.falha ?? 'passaram de 10 min'}`);
        for (const t of testes) semQuebra.set(t, Promise.resolve());
      }));
    }
    return semQuebra.get(chave);
  };
  const usados = [...new Set(plano.flatMap(q => testesDe(q.arquivo)[0]))];
  const partes = dirs.map((_, i) => usados.filter((_, j) => j % dirs.length === i)).filter(p => p.length);
  await emVagas(partes, dirs, (parte, dir) => conferir(parte, dir));

  const DIZ = { verde: 'nenhum teste percebeu', tempo: `os testes mais próximos não acabaram em ${o.tempo} s (laço sem fim, ou teste lento)`, falso: 'só acusou um teste que já falha sem quebra nesta cópia (instável, ou precisa do git)', longe: `os testes de perto não perceberam, e os de longe não acabaram em ${o.tempo} s`, 'sem teste': 'nenhum teste chega ao arquivo' };
  const curto = t => JSON.stringify(t.replace(/\s+/g, ' ').slice(0, 60));
  const contas = { vermelho: 0, verde: 0, tempo: 0, 'sem teste': 0 };
  await emVagas(plano, dirs, async (q, dir) => {
    const alvo = path.join(dir, q.arquivo), certo = textos.get(q.arquivo);
    const ate = Date.now() + o.tempo * 1000;
    let veredito = 'sem teste', quem = [], passou = false;
    fs.writeFileSync(alvo, certo.slice(0, q.ini) + q.novo + certo.slice(q.fim));
    try {
      for (const lote of testesDe(q.arquivo)) {
        if (!lote.length) continue;
        ({ fim: veredito, quem = [] } = await rodar(dir, lote, Math.max(1, (ate - Date.now()) / 1000)));
        if (veredito !== 'verde') break;
        passou = true;
      }
    } finally { fs.writeFileSync(alvo, certo); }
    if (veredito === 'vermelho') {
      try { await conferir(quem, dir); } catch (e) { if (parou) throw e; veredito = 'falso'; }
    }
    contas[veredito === 'falso' ? 'tempo' : veredito]++;
    // Sai na hora: parar no meio não perde o que já se viu.
    if (veredito !== 'vermelho') console.log(`${q.arquivo}:${q.linha}: ${curto(certo.slice(q.ini, q.fim))} virou ${curto(q.novo)}: ${DIZ[veredito === 'tempo' && passou ? 'longe' : veredito]}\n    ${certo.split('\n')[q.linha - 1].trim().slice(0, 140)}`);
  });

  console.log(`quebra: ${plano.length} quebras de ${todas.length} possíveis; percebidas ${contas.vermelho}, não percebidas ${contas.verde}, sem resposta ${contas.tempo}, sem teste ${contas['sem teste']}`);
}

async function desfazer(o, pasta) {
  const { de, nomes } = mudado(o.base);
  const codigo = nomes.filter(ehCodigo), testes = nomes.filter(f => ehTeste(f) && fs.existsSync(path.join(RAIZ, f)));
  if (!codigo.length || !testes.length) throw new Error(`o diff não tem ${codigo.length ? 'teste' : 'código'} mudado: não há correção a provar`);
  const dirs = Array.from({ length: Math.min(o.vagas, testes.length) }, (_, i) => path.join(pasta, String(i)));
  for (const d of dirs) copiar(d);
  const com = new Map(), sem = new Map();
  await emVagas(testes, dirs, async (t, dir) => { com.set(t, await rodar(dir, [t], o.tempo, true)); });
  for (const d of dirs) for (const f of codigo) {
    let antes = null;
    try { antes = execFileSync('git', ['show', `${de}:${f}`], { cwd: RAIZ, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* arquivo novo */ }
    if (antes === null) fs.rmSync(path.join(d, f), { force: true });
    else { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), antes); }
  }
  await emVagas(testes, dirs, async (t, dir) => { sem.set(t, await rodar(dir, [t], o.tempo, true)); });
  let provam = 0;
  for (const t of testes) {
    const a = com.get(t), b = sem.get(t);
    // Vermelho só porque um nome não existia na base: o teste não conferiu a correção.
    const conferiu = b.erros?.find(x => !SEM_NOME.test(x)) ?? (b.erros?.length ? null : b.falha);
    const prova = a.fim === 'verde' && b.fim === 'vermelho' && !!conferiu;
    provam += prova;
    console.log(`${prova ? 'prova    ' : 'NÃO prova'} ${t}: com a mudança ${a.fim}, sem ela ${b.fim}${b.falha ? ` (${conferiu ?? `só por nome que a base não tem: ${b.erros[0]}`})` : ''}`);
  }
  console.log(`desfaz: ${provam} de ${testes.length} testes mudados ficam vermelhos sem o código novo`);
  process.exitCode = provam ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'quebra-'));
  const limpar = () => { parou = true; for (const p of vivos) matar(p); fs.rmSync(pasta, { recursive: true, force: true }); };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { limpar(); process.exit(130); });
  try {
    const o = opcoes(process.argv.slice(2));
    await (o.desfaz ? desfazer : quebrar)(o, pasta);
  } catch (e) {
    console.error(`quebra: ${e.message}`);
    process.exitCode = 2;
  } finally { limpar(); }
}
