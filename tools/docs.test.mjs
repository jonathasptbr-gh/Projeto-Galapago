import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verificar, carregar, H2_ROADMAP } from './docs.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Fixtures em memória: nenhum teste altera o clone, lê segredos ou usa rede.
const ROADMAP = '# Roadmap\n\n' + H2_ROADMAP.filter(h => h !== 'Blocos fechados').map(h => `## ${h}\n\n- x\n`).join('\n');
const FERRAMENTAS = ['docs.mjs', 'docs.sh', 'testes.sh', 'patch.mjs', 'reavaliar.mjs'].map(f => `\`tools/${f}\``).join(', ');
function base() {
  const arquivos = new Map([
    ['docs/ROADMAP.md', ROADMAP],
    ['docs/PROTOCOLO-AGENTES.md', `# Protocolo\n\n## Verificar\n\n${FERRAMENTAS}\n`],
    ['docs/CONCEITO.md', '# Conceito\n\n**toque simples** = **TIRO**; **toque duplo** = **PULO**.\n'],
    ['CLAUDE.md', '@AGENTS.md\n\nLeia [AGENTS](AGENTS.md).\n'],
  ]);
  arquivos.set('AGENTS.md', '# Contrato\n\n### Mapa documental\n\n#### Método\n\n- [r](docs/ROADMAP.md), [p](docs/PROTOCOLO-AGENTES.md)\n\n#### Conceito\n\n- [c](docs/CONCEITO.md)\n');
  return { arquivos, caminhos: new Set(arquivos.keys()), opcoes: { legado: new Set(['docs/CONCEITO.md']), codigo: new Map(), tamanhos: new Map() } };
}
function resultados(modificar) {
  const estado = base();
  modificar(estado.arquivos, estado.caminhos, estado.opcoes);
  return verificar(estado.arquivos, estado.caminhos, estado.opcoes);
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
aceita('links Unicode, espaços, subpastas e headings repetidos', (a, c, o) => {
  const nome = 'notas/referência teste.md';
  o.legado.add(nome);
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
aceita('parênteses balanceados no destino', (a, c, o) => {
  const nome = 'notas/guia(teste).md';
  a.set(nome, '# Guia\n'); c.add(nome); o.legado.add(nome);
  a.set('README.md', '[guia](notas/guia(teste).md)');
});
rejeita('mapa de exemplo não conta como seção real', 'MAPA', a => a.set('AGENTS.md', '```md\n' + a.get('AGENTS.md') + '```\n'));
aceita('inventário normaliza caminhos relativos e escapes', (a, c) => {
  trocar(a, 'AGENTS.md', '(docs/CONCEITO.md)', '(./docs/CONCEITO.md)');
  a.set('docs/guias/ação nova.md', '# Ação\n'); c.add('docs/guias/ação nova.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n[ação](docs/guias/a%C3%A7%C3%A3o%20nova.md)\n');
});

test('Git, CLI e gate: não ignorados entram; o pnpm só roda com documentação e ferramentas válidas', t => {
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
  gravar('tools/docs_legado.txt', '# o conceito antigo da fixture\ndocs/CONCEITO.md\n');
  gravar('.gitignore', '*.ignorado.md\n');
  for (const nome of ['docs.mjs', 'docs.sh', 'testes.sh']) {
    gravar(`tools/${nome}`, fs.readFileSync(new URL(`./${nome}`, import.meta.url)), 0o755);
  }
  // O docs.sh roda `node --test tools/docs.test.mjs`: no clone sintético é uma
  // sentinela (copiar este arquivo o faria rodar a si mesmo), como o teste de
  // ferramenta e o pnpm. Cada uma só se anota no registro, para provar o que
  // rodou e a ORDEM do gate.
  const sentinela = (nome, corpo = '') =>
    `import fs from 'node:fs';\nimport { test } from 'node:test';\ntest('${nome}', () => { fs.appendFileSync(process.env.GATE_REGISTRO, '${nome}\\n'); ${corpo} });\n`;
  gravar('tools/docs.test.mjs', sentinela('docs'));
  gravar('tools/exemplo.test.mjs', sentinela('ferramenta'));
  gravar('web/.mantem', '');
  const registro = path.join(raiz, 'gate-chamado.txt');
  gravar('bin/pnpm', '#!/usr/bin/env bash\nprintf \'pnpm %s\\n\' "$*" >> "${GATE_REGISTRO:?}"\n', 0o755);
  const comSentinela = { ...process.env, PATH: `${path.join(raiz, 'bin')}${path.delimiter}${process.env.PATH}`, GATE_REGISTRO: registro };
  // Sem isto o `node --test` de dentro se acha aninhado neste e não roda nada (sai com 0).
  delete comSentinela.NODE_TEST_CONTEXT;
  /** O que rodou desde a última leitura. */
  const chamadas = () => {
    const linhas = fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').trim().split('\n') : [];
    fs.rmSync(registro, { force: true });
    return linhas;
  };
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
  // Documentação e ferramentas válidas: o gate chega ao pnpm, na ordem testes → build.
  const ok = executar('bash', ['tools/testes.sh'], comSentinela);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(chamadas(), ['docs', 'ferramenta', 'pnpm test', 'pnpm build']);
  // Teste de ferramenta vermelho: o gate para ANTES de qualquer pnpm.
  gravar('tools/exemplo.test.mjs', sentinela('ferramenta', "throw new Error('quebrou');"));
  assert.notEqual(executar('bash', ['tools/testes.sh'], comSentinela).status, 0);
  assert.deepEqual(chamadas(), ['docs', 'ferramenta'], 'o pnpm não pode rodar com um teste de ferramenta reprovado');
  gravar('tools/exemplo.test.mjs', sentinela('ferramenta'));
  gravar('README.md', '[não](sumiu.md)');
  const falha = executar(process.execPath, ['tools/docs.mjs']);
  assert.equal(falha.status, 1);
  assert.match(falha.stderr, /README\.md:1: \[LINK\]/);
  // Documentação quebrada: o gate para ANTES de qualquer pnpm.
  const suite = executar('bash', ['tools/testes.sh'], comSentinela);
  assert.equal(suite.status, 1);
  assert.deepEqual(chamadas(), [], 'nada pode rodar com a documentação reprovada');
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

// ---- Regras da revisão completa: um caso que passa e um que falha por regra.
const comMapa = (a, linha) => a.set('AGENTS.md', a.get('AGENTS.md').replace('- [r](docs/ROADMAP.md)', linha));
const estrito = (a, n = 50) => comMapa(a, `- [r](docs/ROADMAP.md) (≤${n})`);

// PONTEIRO
rejeita('CLAUDE.md sem a linha @AGENTS.md reprova', 'PONTEIRO', a => trocar(a, 'CLAUDE.md', '@AGENTS.md\n', ''));

// MAPA por tipo
rejeita('guia fora da subseção Guias reprova', 'MAPA', (a, c) => {
  a.set('docs/guias/x.md', '# X\n'); c.add('docs/guias/x.md');
  comMapa(a, '- [r](docs/ROADMAP.md), [x](docs/guias/x.md)');
});
aceita('guia na subseção Guias passa', (a, c) => {
  a.set('docs/guias/x.md', '# X\n'); c.add('docs/guias/x.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n- [x](docs/guias/x.md)\n');
});

// ORCAMENTO
rejeita('arquivo acima do teto (≤N) reprova', 'ORCAMENTO', a => estrito(a, 3));
aceita('arquivo dentro do teto passa', a => estrito(a, 100));
rejeita('AGENTS.md acima do teto fixo reprova', 'ORCAMENTO', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\n'.repeat(95) + 'fim\n'));

// LINHA (só estritos; conta o texto visível)
rejeita('linha de mais de 300 caracteres num estrito reprova', 'LINHA', a => { estrito(a); a.set('docs/ROADMAP.md', a.get('docs/ROADMAP.md') + 'x'.repeat(301) + '\n'); });
aceita('link longo conta só o texto visível; não estrito fica livre', a => {
  estrito(a);
  a.set('docs/ROADMAP.md', a.get('docs/ROADMAP.md') + `[curto](${'a/'.repeat(200)}x)\n`.replace(/\(.*\)/, '(#agora)'));
  a.set('docs/CONCEITO.md', a.get('docs/CONCEITO.md') + 'y'.repeat(400) + '\n');
});
rejeita('célula de tabela longa reprova', 'LINHA', a => { estrito(a); a.set('docs/ROADMAP.md', a.get('docs/ROADMAP.md') + `| a | ${'z'.repeat(301)} |\n`); });

// DIARIO (estritos, menos o roadmap)
rejeita('data no protocolo estrito reprova', 'DIARIO', a => {
  comMapa(a, '- [r](docs/ROADMAP.md), [p](docs/PROTOCOLO-AGENTES.md) (≤50)');
  a.set('AGENTS.md', a.get('AGENTS.md').replace('- [r](docs/ROADMAP.md), [p](docs/PROTOCOLO-AGENTES.md)\n', '- [r](docs/ROADMAP.md), [p](docs/PROTOCOLO-AGENTES.md) (≤50)\n'));
  a.set('docs/PROTOCOLO-AGENTES.md', a.get('docs/PROTOCOLO-AGENTES.md') + 'Decidido em 2026-12-19.\n');
});
rejeita('versão 0.1.x no contrato reprova', 'DIARIO', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\nVisto na 0.1.213.\n'));
rejeita('frase de diário no contrato reprova', 'DIARIO', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\nNão verificado no aparelho.\n'));
aceita('0.S.P e data só no destino de link passam', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\nA versão 0.S.P; [issue](https://x.invalid/2026-01-01).\n'));

// TITULO (guias estritos)
rejeita('código de lote no título de guia estrito reprova', 'TITULO', (a, c) => {
  a.set('docs/guias/x.md', '# X\n\n## Junco R4\n'); c.add('docs/guias/x.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n- [x](docs/guias/x.md) (≤20)\n');
});
aceita('código de lote entre parênteses passa', (a, c) => {
  a.set('docs/guias/x.md', '# X\n\n## Junco (R4)\n'); c.add('docs/guias/x.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n- [x](docs/guias/x.md) (≤20)\n');
});

// IDENT
rejeita('nome em crase que não existe no código reprova no estrito', 'IDENT', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\nUse `funcaoSumida`.\n'));
rejeita('arquivo em crase que não existe reprova no estrito', 'IDENT', a => a.set('AGENTS.md', a.get('AGENTS.md') + '\nVer `sumido.ts`.\n'));
aceita('nome do código, arquivo existente e externo passam', (a, c, o) => {
  o.codigo.set('web/src/x.ts', 'export function funcaoViva() {}\nconst LIMITE_MAXIMO = 1;\n');
  c.add('web/src/x.ts');
  o.externos = new Set(['version.json']);
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n`funcaoViva`, `LIMITE_MAXIMO`, `x.ts`, `web/src/x.ts`, `version.json`, `tests/<arquivo>.test.ts`.\n');
});
test('IDENT fora do modo estrito é só aviso', () => {
  const { arquivos, caminhos, opcoes } = base();
  arquivos.set('docs/CONCEITO.md', arquivos.get('docs/CONCEITO.md') + '`funcaoSumida`\n');
  const avisos = [];
  assert.deepEqual(verificar(arquivos, caminhos, { ...opcoes, avisos }), []);
  assert.ok(avisos.some(x => x.regra === 'IDENT'));
});

// CODIGO→DOC
rejeita('código que cita doc inexistente reprova', 'CODIGO→DOC', (a, c, o) => o.codigo.set('web/src/x.ts', '// ver docs/guias/sumido.md\n'));
rejeita('código que cita âncora inexistente reprova', 'CODIGO→DOC', (a, c, o) => o.codigo.set('dados/x.json', '{"_leia": "docs/CONCEITO.md#sumida"}\n'));
rejeita('código que cita pasta de estudo inexistente reprova', 'CODIGO→DOC', (a, c, o) => o.codigo.set('web/src/x.ts', '// docs/estudos/sumido\n'));
aceita('citação válida e fixture de teste passam', (a, c, o) => {
  o.codigo.set('web/src/x.ts', '// docs/CONCEITO.md#conceito\n');
  o.codigo.set('tools/x.test.mjs', "a.set('docs/sumido.md')\n");
});

// ESTRUTURA
rejeita('.md solto na raiz de docs reprova', 'ESTRUTURA', (a, c) => {
  a.set('docs/ESTUDO-NOVO.md', '# E\n'); c.add('docs/ESTUDO-NOVO.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n- [e](docs/ESTUDO-NOVO.md)\n');
});
rejeita('.md fora da lista fixa reprova', 'ESTRUTURA', a => a.set('.github/PULL_REQUEST_TEMPLATE.md', '# PR\n'));
rejeita('LEGADO que cita arquivo apagado reprova', 'ESTRUTURA', (a, c, o) => o.legado.add('docs/ESTUDO-APAGADO.md'));

// ESTUDO
const estudo = (a, c, topo) => {
  a.set('docs/estudos/x/README.md', `# Estudo X\n\n${topo}\n`); c.add('docs/estudos/x/README.md'); c.add('docs/estudos/x');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Estudos abertos\n\n- [x](docs/estudos/x/README.md)\n');
};
rejeita('estudo decidido reprova', 'ESTUDO', (a, c) => estudo(a, c, 'Estado: decidido\nDestino: [r](../../ROADMAP.md)'));
rejeita('estudo sem destino reprova', 'ESTUDO', (a, c) => estudo(a, c, 'Estado: aberto'));
aceita('estudo aberto com destino passa', (a, c) => estudo(a, c, 'Estado: aberto\nDestino: [r](../../ROADMAP.md)'));

// CONCEITO
const conceito = (a, c, topo, tabela) => {
  a.set('docs/conceito/x.md', `# X\n\n${topo}\n`); c.add('docs/conceito/x.md');
  a.set('docs/conceito/README.md', `# Conceito\n\n| doc |\n|---|\n${tabela}\n`); c.add('docs/conceito/README.md');
  a.set('AGENTS.md', a.get('AGENTS.md').replace('- [c](docs/CONCEITO.md)', '- [c](docs/CONCEITO.md), [i](docs/conceito/README.md), [x](docs/conceito/x.md)'));
};
rejeita('conceito sem Estado reprova', 'CONCEITO', (a, c) => conceito(a, c, 'Texto.', '| [x](x.md) |'));
rejeita('conceito fora da tabela do índice reprova', 'CONCEITO', (a, c) => conceito(a, c, 'Estado: aberto', '| nada |'));
aceita('conceito com Estado e na tabela passa', (a, c) => conceito(a, c, 'Estado: em revisão', '| [x](x.md) |'));

// ORFAOS
rejeita('anexo que ninguém cita reprova', 'ORFAOS', (a, c, o) => { c.add('docs/guias/img/x.png'); o.tamanhos.set('docs/guias/img/x.png', 10); });
rejeita('anexo grande demais reprova', 'ORFAOS', (a, c, o) => {
  c.add('docs/guias/img/x.png'); o.tamanhos.set('docs/guias/img/x.png', 300 * 1024);
  a.set('README.md', '![x](docs/guias/img/x.png)\n');
});
aceita('anexo citado pelo arquivo, ou pela pasta num doc não estrito, passa', (a, c, o) => {
  for (const f of ['docs/guias/img/x.png', 'docs/estudos/velho/y.jpg']) { c.add(f); o.tamanhos.set(f, 10); }
  c.add('docs/estudos/velho');
  a.set('README.md', '![x](docs/guias/img/x.png) [pasta](docs/estudos/velho/)\n');
});

// FERRAMENTAS
rejeita('ferramenta sem menção no protocolo reprova', 'FERRAMENTAS', (a, c) => c.add('tools/nova.sh'));
aceita('ferramenta citada no §Verificar passa; teste não precisa', (a, c) => {
  c.add('tools/nova.sh'); c.add('tools/nova.test.mjs');
  a.set('docs/PROTOCOLO-AGENTES.md', a.get('docs/PROTOCOLO-AGENTES.md') + '| x | `tools/nova.sh --ci` |\n');
});
aceita('ferramenta citada no guia web passa, mesmo depois de um bloco de código', (a, c) => {
  c.add('tools/nova.sh'); c.add('docs/guias/web.md');
  a.set('docs/guias/web.md', '# Web\n\n```bash\npnpm dev\n```\n\nAbre por `tools/nova.sh`.\n');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n- [w](docs/guias/web.md)\n');
});
rejeita('spec de e2e fora do guia web reprova', 'FERRAMENTAS', (a, c) => c.add('web/e2e/novo.spec.mjs'));
rejeita('job do CI fora do guia web reprova', 'FERRAMENTAS', (a, c, o) => o.codigo.set('.github/workflows/web.yml', 'matrix:\n  include:\n    - nome: novo\n'));
aceita('spec e job em §e2e e CI passam', (a, c, o) => {
  c.add('web/e2e/novo.spec.mjs');
  o.codigo.set('.github/workflows/web.yml', 'matrix:\n  include:\n    - nome: novo\n');
  a.set('docs/guias/web.md', '# Web\n\n## Rodar\n\n### e2e e CI\n\n| `novo` | `novo.spec.mjs` |\n'); c.add('docs/guias/web.md');
  a.set('AGENTS.md', a.get('AGENTS.md') + '\n#### Guias\n\n- [w](docs/guias/web.md)\n');
});

// ESPELHO e DADOS (avisos)
test('ESPELHO avisa sem dono, dono duplo, entrada sem arquivo e glob largo', () => {
  const { arquivos, caminhos, opcoes } = base();
  for (const f of ['web/src/a.ts', 'web/src/b.ts', 'web/src/c.ts']) caminhos.add(f);
  for (let i = 0; i < 16; i++) caminhos.add(`web/src/muitos/m${i}.ts`);
  arquivos.set('docs/guias/x.md', '# X\n\n## Um\n\nArquivos: `a.ts`, `sumido.ts`, `muitos/*.ts`\n\n## Dois\n\nArquivos: `web/src/a.ts`\n');
  caminhos.add('docs/guias/x.md');
  arquivos.set('AGENTS.md', arquivos.get('AGENTS.md') + '\n#### Guias\n\n- [x](docs/guias/x.md)\n');
  const avisos = [];
  assert.deepEqual(verificar(arquivos, caminhos, { ...opcoes, avisos }), []);
  const m = avisos.filter(x => x.regra === 'ESPELHO').map(x => x.mensagem).join('\n');
  assert.match(m, /dono duplo/);
  assert.match(m, /entrada sem arquivo: sumido\.ts/);
  assert.match(m, /glob largo demais/);
  assert.ok(avisos.some(x => x.arquivo === 'b.ts' && /sem seção dona/.test(x.mensagem)));
});
test('DADOS avisa json de topo sem dono; sem guia anotado, nada', () => {
  const { arquivos, caminhos, opcoes } = base();
  caminhos.add('dados/a.json'); caminhos.add('dados/b.json');
  const avisos = [];
  verificar(arquivos, caminhos, { ...opcoes, avisos });
  assert.deepEqual(avisos.filter(x => x.regra === 'DADOS'), []);
  arquivos.set('docs/guias/x.md', '# X\n\n## Um\n\nDados: `dados/a.json`\n'); caminhos.add('docs/guias/x.md');
  arquivos.set('AGENTS.md', arquivos.get('AGENTS.md') + '\n#### Guias\n\n- [x](docs/guias/x.md)\n');
  verificar(arquivos, caminhos, { ...opcoes, avisos });
  assert.ok(avisos.some(x => x.regra === 'DADOS' && x.arquivo === 'b.json'));
});

// ROADMAP
aceita('roadmap da fixture segue a lista fixa', () => {});
rejeita('H2 fora da lista reprova', 'ROADMAP', a => a.set('docs/ROADMAP.md', a.get('docs/ROADMAP.md') + '## Frentes em paralelo\n'));
rejeita('§Agora com mais de 8 linhas reprova', 'ROADMAP', a => trocar(a, 'docs/ROADMAP.md', '## Agora\n\n- x\n', '## Agora\n\n' + '- x\n'.repeat(9)));
rejeita('SHA em crase reprova', 'ROADMAP', a => trocar(a, 'docs/ROADMAP.md', '## Agora\n\n- x\n', '## Agora\n\n- `74b3346`\n'));
rejeita('versão fora de Bugs e Decisões reprova', 'ROADMAP', a => trocar(a, 'docs/ROADMAP.md', '## Agora\n\n- x\n', '## Agora\n\n- na 0.1.213\n'));
aceita('versão em Bugs passa', a => trocar(a, 'docs/ROADMAP.md', '## Bugs\n\n- x\n', '## Bugs\n\n- B1 visto na 0.1.213\n'));
rejeita('item publicado no roadmap reprova', 'ROADMAP', a => trocar(a, 'docs/ROADMAP.md', '## Pele\n\n- x\n', '## Pele\n\n- AC2 publicado\n'));
rejeita('roadmap acima de 15 KB reprova', 'ROADMAP', a => a.set('docs/ROADMAP.md', a.get('docs/ROADMAP.md') + ('x'.repeat(99) + '\n').repeat(160)));
