import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verificar, carregar } from './docs.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Fixtures em memória: nenhum teste altera o clone, lê segredos ou usa rede.
function base() {
  const arquivos = new Map([
    ['docs/ROADMAP.md', '# Roadmap\n\n## Agora\n'],
    ['docs/CONCEITO.md', '# Conceito\n\n**toque simples** = **TIRO**; **toque duplo** = **PULO**.\n'],
    ['CLAUDE.md', 'Leia [AGENTS](AGENTS.md).\n'],
  ]);
  arquivos.set('AGENTS.md', '# Contrato\n\n### Mapa documental\n\n' + [...arquivos.keys()].filter(f => f.startsWith('docs/')).map(f => `- [${f}](${f})`).join('\n') + '\n');
  return { arquivos, caminhos: new Set(arquivos.keys()) };
}
function resultados(modificar) {
  const estado = base();
  modificar(estado.arquivos, estado.caminhos);
  return verificar(estado.arquivos, estado.caminhos);
}
function trocar(arquivos, arquivo, antes, depois) {
  assert.ok(arquivos.get(arquivo).includes(antes), `fixture mudou: ${arquivo}: ${antes}`);
  arquivos.set(arquivo, arquivos.get(arquivo).replace(antes, depois));
}
const rejeita = (nome, regra, modificar) => test(nome, () => {
  const erros = resultados(modificar);
  assert.ok(erros.some(e => e.regra === regra), JSON.stringify(erros));
});
const aceita = (nome, modificar) => test(nome, () => assert.deepEqual(resultados(modificar), []));

aceita('documentação coerente passa', () => {});
rejeita('link local ausente reprova', 'LINK', a => a.set('README.md', '[não](sumiu.md)'));
rejeita('seção local ausente reprova', 'ANCORA', a => a.set('README.md', '[não](docs/CONCEITO.md#sumiu)'));
rejeita('URL com escape inválido reprova', 'LINK', a => a.set('README.md', '[não](%ZZ.md)'));
aceita('links externos não exigem rede', a => a.set('README.md', '[web](https://exemplo.invalid/a#b) [email](mailto:x@exemplo.invalid)'));
aceita('cerca de código não cria links nem títulos', a => a.set('README.md', '```md\n[não](sumiu.md)\n# Fantasma\n```\n~~~md\n[não](outro.md)\n~~~\n'));
aceita('links Unicode, espaços, subpastas e headings repetidos', (a, c) => {
  const nome = 'notas/referência teste.md';
  a.set(nome, '# Ação — título\n\n## Igual\n## Igual\n[local](#igual-1)\n[volta](../docs/CONCEITO.md#conceito)\n');
  c.add(nome);
  a.set('README.md', '[ref](<notas/refer%C3%AAncia%20teste.md#a%C3%A7%C3%A3o--t%C3%ADtulo>)');
});
aceita('link a diretório existente passa', (a, c) => { c.add('docs'); a.set('README.md', '[docs](docs/)'); });
test('linha do link continua correta depois de um bloco', () => {
  const erros = resultados(a => a.set('README.md', '```\ntexto longo descartado\n```\n[não](sumiu.md)\n'));
  assert.ok(erros.some(e => e.regra === 'LINK' && e.linha === 4));
});
rejeita('guia novo fora do mapa reprova', 'MAPA', (a, c) => { a.set('docs/NOVO.md', '# Novo\n'); c.add('docs/NOVO.md'); });
rejeita('guia duplicado no mapa reprova', 'MAPA', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\n[Conceito](docs/CONCEITO.md)\n'));
rejeita('mapa ausente reprova', 'MAPA', a => trocar(a, 'AGENTS.md', '### Mapa documental', '### Outro'));
rejeita('ponteiro do Claude removido reprova', 'PONTEIRO', a => a.set('CLAUDE.md', '# Outro\n'));
rejeita('arquivo obrigatório ausente reprova', 'OBRIGATORIO', (a, c) => { a.delete('CLAUDE.md'); c.delete('CLAUDE.md'); });
aceita('exemplo de link em código inline não é navegação', a => a.set('README.md', 'Sintaxe: `[texto](sumiu.md)`.\n'));
aceita('título com link usa só o texto visível na âncora', a => {
  a.set('docs/CONCEITO.md', a.get('docs/CONCEITO.md') + '\n## [Primeiro](#conceito)\n  ## Extra\n');
  a.set('README.md', '[um](docs/CONCEITO.md#primeiro) [dois](docs/CONCEITO.md#extra)');
});
aceita('parênteses balanceados no destino', (a, c) => {
  const nome = 'notas/guia(teste).md';
  a.set(nome, '# Guia\n'); c.add(nome);
  a.set('README.md', '[guia](notas/guia(teste).md)');
});
rejeita('mapa de exemplo não conta como seção real', 'MAPA', a => a.set('AGENTS.md', '```md\n' + a.get('AGENTS.md') + '```\n'));
aceita('inventário normaliza caminhos relativos e escapes', (a, c) => {
  trocar(a, 'AGENTS.md', '(docs/CONCEITO.md)', '(./docs/CONCEITO.md)');
  a.set('docs/ação nova.md', '# Ação\n'); c.add('docs/ação nova.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n[ação](docs/a%C3%A7%C3%A3o%20nova.md)\n');
});

test('Git, CLI e gate: não ignorados entram; o pnpm só roda com documentação válida', t => {
  const pai = path.join(os.homedir(), 'tmp');
  fs.mkdirSync(pai, { recursive: true });
  const raiz = fs.mkdtempSync(path.join(pai, 'galapago-docs-test-'));
  t.after(() => {
    assert.equal(path.dirname(raiz), pai);
    assert.ok(path.basename(raiz).startsWith('galapago-docs-test-'));
    fs.rmSync(raiz, { recursive: true, force: true });
  });
  const gravar = (nome, texto, modo = 0o644) => {
    fs.mkdirSync(path.dirname(path.join(raiz, nome)), { recursive: true });
    fs.writeFileSync(path.join(raiz, nome), texto, { mode: modo });
  };
  for (const [nome, texto] of base().arquivos) gravar(nome, texto);
  gravar('.gitignore', '*.ignorado.md\n');
  for (const nome of ['docs.mjs', 'docs.sh', 'testes.sh', 'patch.mjs', 'reavaliar.mjs', 'patch.test.mjs', 'reavaliar.test.mjs']) {
    const origem = new URL(`./${nome}`, import.meta.url);
    if (!fs.existsSync(origem)) continue; // o clone sintético copia só o que existe aqui
    gravar(`tools/${nome}`, fs.readFileSync(origem), 0o755);
  }
  // O docs.sh roda `node --test tools/docs.test.mjs`: no clone sintético é um
  // stub (copiar este arquivo o faria rodar a si mesmo). O pnpm é uma
  // sentinela que só anota os comandos recebidos, para provar a ORDEM do gate.
  gravar('tools/docs.test.mjs', "import { test } from 'node:test';\ntest('stub', () => {});\n");
  gravar('web/.mantem', '');
  const registro = path.join(raiz, 'pnpm-chamado.txt');
  gravar('bin/pnpm', '#!/usr/bin/env bash\nprintf \'%s\\n\' "$*" >> "${PNPM_REGISTRO:?}"\n', 0o755);
  const comSentinela = { ...process.env, PATH: `${path.join(raiz, 'bin')}${path.delimiter}${process.env.PATH}`, PNPM_REGISTRO: registro };
  const chamadas = () => (fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').trim().split('\n') : []);
  const executar = (comando, args, env = process.env) => {
    const r = spawnSync(comando, args, { cwd: raiz, encoding: 'utf8', env });
    assert.ifError(r.error);
    return r;
  };
  assert.equal(executar('git', ['init', '-q']).status, 0);
  assert.equal(executar('git', ['add', 'docs/CONCEITO.md']).status, 0);
  gravar('rascunho.ignorado.md', '[não](sumiu.md)');
  let carregados = carregar(raiz);
  assert.ok(carregados.arquivos.has('docs/CONCEITO.md')); // rastreado
  assert.ok(carregados.arquivos.has('CLAUDE.md')); // ainda não adicionado
  assert.ok(!carregados.arquivos.has('rascunho.ignorado.md'));
  assert.equal(executar(process.execPath, ['tools/docs.mjs']).status, 0);
  // Documentação válida: o gate chega ao pnpm, na ordem testes → build.
  const ok = executar('bash', ['tools/testes.sh'], comSentinela);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(chamadas(), ['test', 'build']);
  gravar('README.md', '[não](sumiu.md)');
  const falha = executar(process.execPath, ['tools/docs.mjs']);
  assert.equal(falha.status, 1);
  assert.match(falha.stderr, /README\.md:1: \[LINK\]/);
  // Documentação quebrada: o gate para ANTES de qualquer pnpm.
  const suite = executar('bash', ['tools/testes.sh'], comSentinela);
  assert.equal(suite.status, 1);
  assert.deepEqual(chamadas(), ['test', 'build'], 'o pnpm não pode rodar com a documentação reprovada');
});

// RV-B B23: formas de link que o guardião deixava passar.
rejeita('texto do link quebrado em duas linhas reprova (B23)', 'LINK', a => a.set('README.md', 'Veja [a\nb](nao.md).\n'));
rejeita('âncora com texto quebrado reprova (B23)', 'ANCORA', a => a.set('README.md', 'Veja [o\nconceito](docs/CONCEITO.md#sumiu).\n'));
rejeita('colchete aninhado no texto reprova (B23)', 'LINK', a => a.set('README.md', '[o [x] aqui](nao.md)\n'));
rejeita('definição de referência quebrada reprova (B23)', 'LINK', a => a.set('README.md', 'Veja [x][r].\n\n[r]: nao.md\n'));
rejeita('referência sem definição reprova (B23)', 'LINK', a => a.set('README.md', 'Veja [x][sumida].\n'));
rejeita('<a href> local quebrado reprova (B23)', 'LINK', a => a.set('README.md', '<a href="nao.md">x</a>\n'));
aceita('referência, quebra de linha e href válidos passam (B23)', a => a.set('README.md',
  'Veja [o\nconceito](docs/CONCEITO.md#conceito), [x][r], [R][] e <a href="docs/ROADMAP.md">r</a>.\n\n[r]: docs/ROADMAP.md\n[R]: <docs/CONCEITO.md>\n'));
aceita('parágrafo não vira texto de link (B23)', a => a.set('README.md', 'um [solto\n\nfim](x) e nada mais\n'));
