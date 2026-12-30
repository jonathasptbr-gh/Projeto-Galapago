import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { abrir, configDoKnip, knip, morto, usoInterno, verificar } from './codigo.mjs';
import { oferta } from './copias.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Fixtures em memória; só o caso do knip escreve, numa pasta temporária.
const HTML = '<button id="b1">REFLEXO NATIVO: ligado</button><summary>TELEPORTE</summary>';
const ZERO = { soTeste: 0, impuro: 0, copia: 0 };
/** Roda as regras de texto sobre arquivos de mentira; devolve só os erros. */
const roda = (arquivos, teto) => verificar(new Map([['web/index.html', HTML], ...Object.entries(arquivos)]), { ...ZERO, ...teto });
const erros = (arquivos, teto) => roda(arquivos, teto).erros;
const passa = (nome, arquivos, teto) => test(nome, () => assert.deepEqual(erros(arquivos, teto), []));
/** Reprova só por aquela regra, no arquivo e na linha certos. */
const reprova = (nome, regra, linha, arquivos, teto) => test(nome, () => {
  const e = erros(arquivos, teto);
  assert.ok(e.length > 0 && e.every(x => x.regra === regra), JSON.stringify(e));
  assert.ok(e.some(x => x.linha === linha), JSON.stringify(e));
});

// COMENTARIO (os casos `CLIM-17` e `DIAG-14` da revisão de 2026-12-22)
passa('comentário colado na declaração e cabeçalho do arquivo passam', {
  'web/src/a.ts': '/** Cabeçalho. */\n\n/** O que f faz. */\nexport function f() { return 1; }\n/* solto simples é nota */\n',
});
passa('`/**` dentro de string não é comentário', { 'web/src/a.ts': "export const g = '/** x */';\nexport const h = `/** a */ /** b */`;\n" });
reprova('dois comentários seguidos: o primeiro perdeu a declaração', 'COMENTARIO', 3, {
  'web/src/a.ts': "import './b';\nexport const z = 1;\n/** Peso do vento. */\n/** Outra coisa. */\nexport const a = 1;\n",
});
reprova('comentário antes de fechar o bloco ou no fim do arquivo reprova', 'COMENTARIO', 3, {
  'web/src/a.ts': 'export interface A {\n  b: number;\n  /** Campo que saiu. */\n}\n',
});

reprova('nota simples no meio não cola o comentário em nada, também em teste', 'COMENTARIO', 1, { 'web/tests/a.test.ts': 'const a = 1; /** Solto. */\n// nota\n/** De b. */\nconst b = 1;\n' });
reprova('comentário no fim do arquivo reprova', 'COMENTARIO', 2, { 'web/src/a.ts': 'export const a = 1;\n/** De quem saiu. */\n' });
passa('`/**/`, moldura e comentário de argumento não são JSDoc', { 'web/src/a.ts': 'try { f(1, 2 /** px */); } catch { /**/ }\n/*** seção ***/\n/** De a. */\nexport const a = 1;\n' });

passa('nota simples entre o comentário e a declaração, com outro comentário mais abaixo', {
  'web/src/a.ts': 'export const z = 1;\n/** De f. */\n/* nota */\nexport function f() { try { z; } catch { /* ignora */ } }\n',
});
test('moldura comprida depois do comentário não trava o gate', { timeout: 5000 }, () => {
  assert.deepEqual(erros({ 'web/src/a.ts': `export const z = 1;\n/** De a. */\n${'/'.repeat(200)}\n${'/* x */ '.repeat(60)}\nexport const a = 1;\n` }), []);
});

// BOTAO (os casos `CLIM-N1` e `JOGO-V02`)
passa('botão que existe na tela ou num rótulo do código passa', {
  'web/src/a.ts': "// O botão REFLEXO NATIVO troca; o botão VENTO\n// FORTE também; botão OK é sigla curta.\nexport const r = 'VENTO FORTE: ligado';\n",
});
reprova('botão que não existe reprova, mesmo partido entre linhas', 'BOTAO', 2, {
  'web/src/a.ts': 'export const a = 1;\n// Desligado: o botão VENTO\n// ANTIGO volta ao de antes.\n',
});
reprova('o segundo botão da frase também conta', 'BOTAO', 1, { 'web/src/a.ts': '// botões TELEPORTE e SUMIDO\nexport const a = 1;\n' });
reprova('botão citado no comentário do GLSL', 'BOTAO', 2, { 'web/src/a.ts': 'export const a = `\n// botão SUMIDO\nvoid main() {}`;\n' });
reprova('botão citado no `_leia` do JSON', 'BOTAO', 1, { 'dados/x.json': '{ "_leia": "o botão APAGADO usa isto" }\n' });
for (const frase of ['botões TELEPORTE, SUMIDO e OUTRO', 'botão TELEPORTE ou SUMIDO', 'botão «SUMIDO»', 'botão **SUMIDO**', 'botão novo SUMIDO']) {
  reprova(`${frase} reprova`, 'BOTAO', 1, { 'web/src/a.ts': `// ${frase}\nexport const a = 1;\n` });
}
passa('ênfase, tecla, sigla e botão do mouse não são rótulos', { 'web/src/a.ts': '// o botão NÃO troca; o botão DESLIGA a sombra; botão ESC; botão DIREITO; botão do PWA; o botão TELEPORTE e NUNCA; o botão TELEPORTE NÃO muda; botão HTML\nexport const a = 1;\n' });
test('rótulo só em comentário do HTML não existe na tela', () => {
  const e = verificar(new Map([['web/index.html', '<!-- <b>SUMIDO</b> -->'], ['web/src/a.ts', '// botão SUMIDO\n']]), ZERO).erros;
  assert.deepEqual(e.map(x => x.regra), ['BOTAO']);
});
passa('o mesmo texto num valor do JSON não é comentário', { 'dados/x.json': '{ "fala": "o botão APAGADO" }\n' });

// CHAVE (os casos `MUND-01`, `AGUA-04` e `CLIM-08`)
const otim = campo => `export const OTIM = {\n  ${campo}\n};\n`;
passa('chave trocada pelo jogo passa', { 'web/src/otim.ts': otim('a: true,'), 'web/src/b.ts': 'OTIM.a = false;\n' });
passa('chave trocada por `trocarOtim`, por `Object.assign` ou por ferramenta passa', {
  'web/src/otim.ts': otim('a: true, b: true, c: true,'),
  'web/src/b.ts': 'trocarOtim({ a: false });\nObject.assign(OTIM, { b: false });\n',
  'tools/x.mjs': "await p.evaluate(() => { __GALAPAGO__.otim.c = false; });\n",
});
passa('chave trocada por condicional, por colchete ou pelo nome numa ferramenta passa', {
  'web/src/otim.ts': otim('a: true, b: true, c: true,'),
  'web/src/b.ts': "trocarOtim(x ? { a: false } : {});\nOTIM['b'] = false;\n",
  'tools/x.mjs': "medir('c', p => __GALAPAGO__.otim);\n",
});
passa('troca por índice ou por `import * as` também conta', {
  'web/src/a.ts': 'export const estado = { liga: false };\nestado[k] = v;\n', 'web/src/b.ts': 'export const outro = { liga: false };\n', 'web/src/c.ts': 'B.outro.liga = true;\n',
});
passa('`Object.assign` com variável troca qualquer campo do objeto', { 'web/src/a.ts': 'export const estado = { liga: false };\nObject.assign(estado, novo);\n' });
reprova('mas não vale para o OTIM', 'CHAVE', 2, { 'web/src/otim.ts': otim('a: true,'), 'web/src/b.ts': 'Object.assign(OTIM, novo);\n' });
passa('tabela `as const` não é interruptor', { 'web/src/a.ts': 'export const T = { a: true } as const;\n' });
reprova('chave que ninguém troca reprova', 'CHAVE', 2, { 'web/src/otim.ts': otim('a: true,'), 'web/src/b.ts': 'if (OTIM.a) f(OTIM);\n' });
reprova('interruptor fora do OTIM que ninguém troca também reprova', 'CHAVE', 1, { 'web/src/a.ts': 'export const estado = { liga: false };\n' });
passa('chave que só teste troca, com a marca', { 'web/src/a.ts': 'export const estado = {\n  /** @soTeste confere contra o caminho lento */\n  liga: false,\n};\n' }, { soTeste: 1, impuro: 0 });
reprova('marca em chave que o jogo troca reprova', 'CHAVE', 3, {
  'web/src/a.ts': 'export const estado = {\n  /** @soTeste confere contra o caminho lento */\n  liga: false,\n};\nestado.liga = true;\n',
}, { soTeste: 1, impuro: 0 });
passa('chave desligada com decisão ou reserva passa', {
  'web/src/otim.ts': otim('/** Nova. [decisão:\n   * B12] */ a: false,\n  /** [reserva] Volta. */ b: false,'), 'web/src/b.ts': 'OTIM.a = true; OTIM.b = true;\n',
});
reprova('chave desligada sem dizer o que espera reprova', 'CHAVE', 2, { 'web/src/otim.ts': otim('/** Nova. */ a: false,'), 'web/src/b.ts': 'OTIM.a = true;\n' });

reprova('o exemplo `[decisão: …]` não diz decisão nenhuma', 'CHAVE', 2, { 'web/src/otim.ts': otim('/** Nova. [decisão: …] */ a: false,'), 'web/src/b.ts': 'OTIM.a = true;\n' });
reprova('escolha visual ligada também diz o que espera', 'CHAVE', 2, { 'web/src/otim.ts': otim('/** [escolha] Copa. */ a: true,'), 'web/src/b.ts': 'OTIM.a = false;\n' });

// PURO (nenhum achado da revisão: só previne)
passa('simulação que importa a própria sim e dados passa', {
  'web/src/sim/a.ts': "import { b } from './b';\nimport d from '../../../dados/x.json';\nexport const f = (window: number, o: { self: number }) => b(d) + window + o.self + Math.sin(1);\nexport function g(o: number[]) { const { location } = o; for (const history of o) f(history); return location; }\ninterface Image { w: number }\nclass Worker {}\nexport const h = (i: Image) => [i, new Worker()];\n",
  'web/src/c.ts': 'export const agora = () => performance.now() + Math.random();\n',
});
for (const [nome, linha] of [['tela', 'document.body.append();'], ['relógio', 'Date.now();'], ['data', 'new Date();'], ['sorteio', 'Math.random();'],
  ['pacote', "import * as T from 'three';"], ['desenho', "import { x } from '../render';"], ['importação tardia', "void import('../render');"],
  ['reexportação de fora', "export { x } from '../render';"], ['tipo de pacote', "export type V = import('three').Vector3;"], ['sorteio por colchete', "Math['random']();"],
  ['sorteio desmontado', 'const { random } = Math;'], ['forma curta', 'f({ performance });'], ['data chamada', 'Date();'], ['nome próprio em outra função', 'function h(self: number) { return self; } self.close();']]) {
  reprova(`simulação que usa ${nome} reprova`, 'PURO', 2, { 'web/src/sim/a.ts': `export const a = 1;\n${linha}\n` });
}
passa('`@impuro` aceita o módulo que a mensagem manda escrever', {
  'web/src/sim/a.ts': "/** @impuro ../render: só o tipo do quadro, nada roda */\nexport type { Q } from '../render';\n",
}, { soTeste: 0, impuro: 1 });
passa('`@impuro` com motivo isenta a função', {
  'web/src/sim/a.ts': '/** @impuro performance: mede o tempo e não muda o resultado */\nexport function f() { return performance.now(); }\n',
}, { soTeste: 0, impuro: 1 });
reprova('`@impuro` só libera o que ele nomeia', 'PURO', 2, {
  'web/src/sim/a.ts': '/** @impuro performance: mede o tempo e não muda o resultado */\nexport function f() { return performance.now() + Math.random(); }\n',
}, { soTeste: 0, impuro: 1 });
reprova('`@impuro` sem dizer o que libera reprova', 'EXCECAO', 1, {
  'web/src/sim/a.ts': '/** @impuro mede o tempo e só */\nexport function f() { return 1; }\n',
}, { soTeste: 0, impuro: 1 });
reprova('`@impuro` onde nada é impuro reprova', 'EXCECAO', 1, {
  'web/src/sim/a.ts': '/** @impuro performance: mede o tempo e não muda o resultado */\nexport function f() { return 1; }\n',
}, { soTeste: 0, impuro: 1 });

// COPIA: a conta que já existe em outro lugar
const RNG = 'export function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }\nexport function smoothstep(a: number, b: number, x: number): number { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }\n';
const CFG = "export const finito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);\nexport const ehRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);\n";
const VEC = 'export function chaveInteira(x: number, y: number): number {\n  return (x + 32768) * 65536 + (y + 32768);\n}\n';
const donos = { 'web/src/sim/rng.ts': RNG, 'web/src/sim/cfg.ts': CFG, 'web/src/sim/vec.ts': VEC };
/** Reprova dizendo quem é o dono: a mensagem é o que ensina. */
const copia = (nome, linha, diz, texto) => test(`cópia: ${nome}`, () => {
  const e = erros({ ...donos, 'web/src/a.ts': texto });
  assert.deepEqual(e.map(x => [x.regra, x.arquivo, x.linha]), [['COPIA', 'web/src/a.ts', linha]], JSON.stringify(e));
  assert.ok(e[0].mensagem.includes(diz), e[0].mensagem);
});
passa('os donos das contas não são cópia de si mesmos', donos);
copia('smoothstep no meio de outra conta', 2, 'use `smoothstep(0, 1, t)`, de sim/rng', 'export function f(t: number, g: number): number {\n  return g * t * t * (3 - 2 * t);\n}\n');
copia('smoothstep com os fatores trocados', 1, 'de sim/rng', 'export const f = (t: number): number => (3 - t * 2) * (t * t);\n');
copia('clamp01 com Math', 1, 'use `clamp01(v)`, de sim/rng', 'export const f = (t: number): number => Math.max(0, Math.min(t, 1)) * 5;\n');
copia('clamp01 com dois ternários', 1, 'de sim/rng', 'export const f = (t: number): number => (t > 1 ? 1 : t < 0 ? 0 : t) * 5;\n');
copia('número finito', 1, 'de sim/cfg', "export const f = (o: { a?: unknown }): number => (typeof o.a === 'number' && Number.isFinite(o.a) ? o.a : 3);\n");
copia('número finito depois de outra pergunta', 1, 'de sim/cfg', "export const f = (o: boolean, v: unknown): boolean => o && typeof v === 'number' && Number.isFinite(v);\n");
copia('dicionário', 1, 'de sim/cfg', "export const f = (v: unknown): number => (v && typeof v === 'object' && !Array.isArray(v) ? 1 : 0);\n");
passa('conta parecida que não é a mesma passa', { ...donos, 'web/src/a.ts': `
export const quintica = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
export const outra = (t: number, u: number): number => t * u * (3 - 2 * t);
export const faixa = (t: number): number => Math.min(2, Math.max(0, t));
export const degrau = (t: number, u: number): number => (t < 0 ? 0 : u > 1 ? 1 : t);
export const texto = (v: unknown): boolean => typeof v === 'string' && v.length > 0;
export const qualquerObjeto = (v: unknown): boolean => typeof v === 'object' && v !== null;
` });
// As que a própria limpeza da revisão criou: a mesma conta com outro nome, em dois módulos.
copia('corpo igual com outros nomes, e o dono exportado', 1, 'função chaveGrade repete chaveInteira: use chaveInteira de sim/vec', 'const chaveGrade = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);\nexport const g = chaveGrade(1, 2);\n');
test('cópia sem dono exportado: acusa a segunda e aponta a primeira', () => {
  const f = nome => `function ${nome}(c: string): boolean {\n  const v = c.trim();\n  return v.length > 2 && v !== 'x';\n}\nexport const u = ${nome}('a');\n`;
  const e = erros({ 'web/src/a.ts': f('um'), 'web/src/b.ts': f('dois') });
  assert.deepEqual(e.map(x => [x.regra, x.arquivo]), [['COPIA', 'web/src/b.ts']]);
  assert.match(e[0].mensagem, /dois é igual a um \(web\/src\/a\.ts:1\)/);
});
test('cópia no mesmo arquivo também conta; corpo curto ou de outra ordem, não', () => {
  const dois = (a, b) => ({ 'web/src/a.ts': `export function f(x: number, y: number) { ${a} }\nexport function g(p: number, q: number) { ${b} }\n` });
  assert.equal(erros(dois('return Math.hypot(x * 2, y) + x;', 'return Math.hypot(p * 2, q) + p;')).length, 1);
  assert.equal(erros(dois('return Math.hypot(x * 2, y) + x;', 'return Math.hypot(q * 2, p) + q;')).length, 0);
  assert.equal(erros(dois('return x + y;', 'return p + q;')).length, 0);
});
test('constante: o mesmo nome e valor em dois arquivos reprova; só o valor ou só o nome, não; rascunho `_x` é de cada um', () => {
  const dois = (a, b) => erros({ 'web/src/a.ts': `const ${a};\n`, 'web/src/b.ts': `const ${b};\n` }).length;
  assert.equal(dois('ALCANCE = 5.5', 'ALCANCE = 5.5'), 1);
  assert.equal(dois('ALCANCE = 5.5', 'ALCANCE = 6'), 0);
  assert.equal(dois('TABELA = [1, 2].map((v, i) => v * i)', 'TABELA = [1, 2].map((v, i) => v * i)'), 1);
  assert.equal(dois('ALCANCE = 5.5', 'RAIO = 5.5'), 0);
  assert.equal(dois('_v = [0, 0, 0]', '_v = [0, 0, 0]'), 0);
});
test('função GLSL igual com outros nomes reprova; `main` não', () => {
  const dois = (a, b) => erros({ 'web/src/a.ts': `export const A = \`${a}\`;\n`, 'web/src/b.ts': `export const B = \`${b}\`;\n` });
  const corpo = (f, p) => `float ${f}(vec2 ${p}) { float r = fract(${p}.x * 0.5); return r * ${p}.y; }`;
  assert.deepEqual(dois(corpo('ruidoA', 'p'), corpo('ruidoB', 'q')).map(x => [x.regra, x.arquivo]), [['COPIA', 'web/src/b.ts']]);
  assert.equal(dois(corpo('ruidoA', 'p'), corpo('ruidoB', 'q').replace('.y', '.x')).length, 0);
  assert.equal(dois('void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }', 'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }').length, 0);
});
test('o nome de fora vale pelo que é: constante de outro valor ou função de outro módulo não é a mesma conta', () => {
  const dois = (a, b) => erros({ 'web/src/a.ts': a, 'web/src/b.ts': b }).length;
  const f = nome => `export const ${nome} = (x: number, y: number): number => Math.hypot(x * ESCALA, y) + x;\n`;
  assert.equal(dois(`const ESCALA = 2;\n${f('um')}`, `const ESCALA = 9;\n${f('dois')}`), 0);
  assert.equal(dois(`export const ESCALA = 2;\n${f('um')}`, `import { ESCALA } from './a';\n${f('dois')}`.replace('./a', './c')), 0);
  assert.equal(dois(`import { ESCALA } from './c';\n${f('um')}`, `import { E as ESCALA } from './c';\n${f('dois')}`), 0);
  assert.equal(dois(`import { ESCALA } from './c';\n${f('um')}`, `import { ESCALA } from './c';\n${f('dois')}`), 1);
});
test('função de dentro que lê a de fora não é a mesma conta em outro arquivo', () => {
  const f = (nome, k) => `export function ${nome}(v: number[]) { const k = ${k}; return v.map((x) => Math.hypot(x * k, 1) + x / k); }\n`;
  assert.equal(erros({ 'web/src/a.ts': f('um', 2), 'web/src/b.ts': f('dois', 9) }).length, 0);
});
test('desmontar campos diferentes não é a mesma conta; a função que se chama é', () => {
  const dois = (a, b) => erros({ 'web/src/a.ts': `export ${a}\n`, 'web/src/b.ts': `export ${b}\n` }).length;
  const area = (nome, a, b) => `function ${nome}(p: any) { const { ${a}, ${b} } = p; return ${a} * ${b} + Math.abs(${a}); }`;
  assert.equal(dois(area('f', 'x', 'y'), area('g', 'x', 'y')), 1);
  assert.equal(dois(area('f', 'x', 'y'), area('g', 'larg', 'alt')), 0);
  const noParametro = (nome, a, b) => `function ${nome}({ ${a}, ${b} }: any) { return ${a} * ${b} + Math.abs(${a}); }`;
  assert.equal(dois(noParametro('f', 'x', 'y'), noParametro('g', 'larg', 'alt')), 0);
  const fatorial = nome => `function ${nome}(n: number): number { return n < 2 ? 1 : n * ${nome}(n - 1); }`;
  assert.equal(dois(fatorial('f'), fatorial('g')), 1);
});
test('o que nasce vazio para encher é de cada módulo', () => {
  for (const v of ['new Map<string, number>()', '[] as number[]', '{}']) assert.equal(erros({ 'web/src/a.ts': `const guardados = ${v};\n`, 'web/src/b.ts': `const guardados = ${v};\n` }).length, 0, v);
});
test('GLSL: o tipo conta, o trecho com `${}` também, e o de `glsl_comum` é o dono', () => {
  const texto = (nome, g) => `const ESCALA = '2.0';\nexport const ${nome} = \`${g}\`;\n`;
  const dois = (a, b) => erros({ 'web/src/a.ts': texto('A', a), 'web/src/b.ts': texto('B', b).replace("'2.0'", "'3.0'").replace('ESCALA =', 'OUTRA =') });
  const q = (f, tipo, meio = '0.5') => `float ${f}(${tipo} p) { return fract(p.x * ${meio}) + p.y * p.y; }`;
  assert.equal(dois(q('f', 'vec2'), q('g', 'vec2')).length, 1);
  assert.equal(dois(q('f', 'vec2'), q('g', 'vec3')).length, 0);
  assert.equal(dois(q('f', 'vec2', '${LADO}'), q('g', 'vec2', '${LADO}')).length, 1);
  assert.equal(dois(q('f', 'vec2', '${ESCALA}'), q('g', 'vec2', '${OUTRA}')).length, 0);
  assert.equal(dois(q('f', 'vec2', '${ESCALA.trim()}'), q('g', 'vec2', '${ESCALA.trim()}').replace('ESCALA', 'OUTRA')).length, 0);
  const mesmo = v => `const LADO = ${v};\nexport const S = \`${q('f', 'vec2', '${LADO.toFixed(2)}')}\`;\nconst MEIO = LADO / 2 + 1;\n`;
  assert.equal(erros({ 'web/src/a.ts': mesmo(2), 'web/src/b.ts': mesmo(9).replace('S =', 'T =') }).length, 0);
  assert.equal(erros({ 'web/src/a.ts': mesmo(2), 'web/src/b.ts': mesmo(2).replace('S =', 'T =') }).length, 3);
  const e = erros({ 'web/src/glsl_comum.ts': `export const glslGrao = (nome: string): string => \`${q('${nome}', 'vec2')}\`;\n`, 'web/src/a.ts': `export const A = \`${q('grao', 'vec2')}\`;\n` });
  assert.deepEqual(e.map(x => [x.arquivo, x.mensagem.split('. ')[0]]), [['web/src/a.ts', 'função GLSL grao repete glslGrao: use glslGrao de glsl_comum']]);
});
const hermite = marca => ({ ...donos, 'web/src/a.ts': `${marca}\nexport const f = (t: number): number => 5 * t * t * (3 - 2 * t);\n` });
passa('cópia com motivo passa', hermite('/** @copia smoothstep: a ordem das contas muda o último bit */'), { copia: 1 });
reprova('cópia com motivo acima do teto reprova', 'TETO', 1, hermite('/** @copia smoothstep: a ordem das contas muda o último bit */'));
reprova('cópia sem motivo reprova', 'EXCECAO', 1, hermite('/** @copia smoothstep: porque sim */'), { copia: 1 });
test('duas marcas de texto igual: a que sobrou não se esconde atrás da viva', () => {
  const m = '/** @copia smoothstep: a ordem das contas muda o último bit */\n';
  const e = erros({ ...donos, 'web/src/a.ts': `${m}export const f = (t: number): number => 5 * t * t * (3 - 2 * t);\n${m}export const g = 1;\n` }, { copia: 2 });
  assert.deepEqual(e.map(x => [x.regra, x.linha]), [['EXCECAO', 3]]);
});
test('`@copia` de outro nome não isenta e sobra', () => {
  assert.deepEqual(erros(hermite('/** @copia clamp01: a ordem das contas muda o último bit */'), { copia: 1 }).map(x => x.regra).sort(), ['COPIA', 'EXCECAO']);
});
test('`@copia` sem dizer o nome não isenta', () => {
  assert.ok(erros(hermite('/** @copia a ordem das contas muda o último bit */'), { copia: 1 }).some(x => x.regra === 'COPIA'));
});
test('número de hash repetido só avisa; potência de dois, data e número curto nem isso', () => {
  const r = roda({ 'web/src/a.ts': 'export const f = (x: number) => (x * 73856093) ^ 65536 ^ 20261222 ^ 12.5;\n', 'web/src/b.ts': 'export const g = (y: number) => (y + 73_856_093) ^ 65536 ^ 20261222 ^ 12.5;\n' });
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.repetidos, [{ valor: 73856093, onde: ['web/src/a.ts:1', 'web/src/b.ts:1'] }]);
});
test('`--utilitarios` lista o que cada dono exporta, com a primeira frase do comentário', () => {
  const linhas = oferta([abrir('web/src/sim/rng.ts', '/** Apara entre 0 e 1. O resto não sai. */\nexport function clamp01(v: number) { return v; }\nfunction dentro() {}\nexport const PI2 = 6.28;\n')]);
  assert.deepEqual(linhas, ['sim/rng:', '  clamp01(v) — Apara entre 0 e 1.', '  PI2']);
});
test('a lista dos utilitários e dos números repetidos sai no terminal', () => {
  const r = spawnSync(process.execPath, [new URL('./codigo.mjs', import.meta.url).pathname, '--utilitarios'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^sim\/rng:$[^]*^  clamp01\(v\)[^]*^números compridos em mais de um arquivo/m);
});
test('opção que não existe é recusada, em vez de rodar o guardião inteiro', () => {
  const r = spawnSync(process.execPath, [new URL('./codigo.mjs', import.meta.url).pathname, '--divid', 'DONO'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /não conheço `--divid`/);
});

// EXCECAO e TETO
const marcada = '/** @soTeste mede o que o desenho não mostra */\nexport function f() {}\n';
passa('marca com motivo, dentro do teto', { 'web/src/a.ts': marcada }, { soTeste: 1, impuro: 0 });
reprova('marca sem motivo reprova', 'EXCECAO', 1, { 'web/src/a.ts': '/** @soTeste */\nexport function f() {}\n' }, { soTeste: 1, impuro: 0 });
for (const m of ['public', 'internal', 'beta', 'alias']) reprova(`\`@${m}\` cala o knip por fora e reprova`, 'EXCECAO', 1, { 'web/src/a.ts': `/** @${m} */\nexport function f() {}\n` });
reprova('marca onde ela não isenta nada reprova', 'EXCECAO', 2, { 'web/src/a.ts': 'export class A {\n  /** @soTeste mede o que o desenho não mostra */\n  f() {}\n}\n' }, { soTeste: 1, impuro: 0 });
reprova('`@impuro` fora da simulação reprova', 'EXCECAO', 1, { 'web/src/a.ts': '/** @impuro performance: mede o tempo do quadro */\nexport function f() {}\n' }, { soTeste: 0, impuro: 1 });
reprova('marca acima do teto reprova', 'TETO', 1, { 'web/src/a.ts': marcada });
reprova('teto com folga reprova', 'TETO', 1, { 'web/src/a.ts': marcada }, { soTeste: 2, impuro: 0 });
test('configuração que cala o knip reprova', () => {
  assert.deepEqual(configDoKnip('{"entry":["src/main.ts!","tests/a.test.ts"]}', ['knip.json']), []);
  assert.equal(configDoKnip('{"entry":["src/sim/a.ts!"],"ignoreExportsUsedInFile":true}', []).length, 2);
  assert.equal(configDoKnip('{"ignore":["a.ts"],"tags":["-x"]}', ['knip-suppressions.json']).length, 3);
});

test('chamar a si mesma não é leitor', () => {
  const usa = (texto, nome) => usoInterno(abrir('a.ts', texto), nome);
  assert.equal(usa('export function f(n: number): number { return n ? f(n - 1) : 0; }', 'f'), false);
  assert.equal(usa('export const f = (n: number): number => n ? f(n - 1) : 0;', 'f'), false);
  assert.equal(usa('export const f = 1; g({ f: 2 }, o.f); export { f as h };', 'f'), false);
  assert.equal(usa('export function f(n: number): number { const r = f(n - 1); return r; }', 'f'), false);
  assert.equal(usa('export function f() {} interface X { f: number } class Y { f() {} }', 'f'), false);
  assert.equal(usa('export const f = 1; g({ f });', 'f'), true);
  // Reexportação do que o arquivo importa: o uso é do original.
  assert.equal(usa("import { f } from './b'; f(); export { f };", 'f'), false);
  assert.equal(usa("import type { f } from './b'; export type { f } from './b'; let x: f;", 'f'), false);
  assert.equal(usa('export const f = 1; export const g = f + 1;', 'f'), true);
  assert.equal(usa('export interface F { a: number } export function g(f: F) { return f; }', 'F'), true);
});

// MORTO (as 9 sobras que a própria limpeza criou): o knip de verdade, numa árvore pequena.
test('função sem leitor, só de teste e marcada', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'codigo-'));
  try {
    const grava = (f, t) => { fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true }); fs.writeFileSync(path.join(raiz, f), t); };
    grava('web/package.json', '{"name":"x","type":"module"}');
    grava('web/knip.json', '{"entry":["src/main.ts!","tests/*.test.ts"],"project":["src/**/*.ts!","tests/**/*.ts"]}');
    grava('web/src/main.ts', "import { usada } from './a';\nusada();\n");
    grava('web/src/a.ts', 'export function usada() {}\nexport function morta() {}\nexport function soTeste() {}\n/** @soTeste mede o que o desenho não mostra */\nexport function marcada() {}\nexport function volta(n: number): number { return n ? volta(n - 1) : 0; }\nexport type Tipo = number;\nexport const interna = 1;\nconsole.log(interna);\n');
    grava('web/src/orfao.ts', 'export const x = 1;\n');
    grava('web/tests/a.test.ts', "import { soTeste, marcada } from '../src/a';\nsoTeste(); marcada();\n");
    const [semLeitor, semJogo] = await Promise.all([knip(raiz, false), knip(raiz, true)]);
    const achados = marcas => morto(semLeitor, semJogo, new Map(marcas)).map(e => `${e.arquivo}:${e.linha} ${e.mensagem.split(':')[0]}`).sort();
    assert.deepEqual(achados([['web/src/a.ts:marcada', 5]]), [
      'web/src/a.ts:2 morta não tem leitor, nem em teste',
      'web/src/a.ts:3 nada no jogo usa soTeste, só teste',
      'web/src/a.ts:6 volta não tem leitor, nem em teste',
      'web/src/a.ts:7 Tipo não tem leitor, nem em teste',
      'web/src/orfao.ts:1 ninguém importa este arquivo',
    ]);
    // Sem a marca ela reprova; com a marca numa função que o jogo usa, também.
    assert.equal(achados([]).length, 6);
    assert.ok(achados([['web/src/a.ts:marcada', 5], ['web/src/a.ts:usada', 1]]).some(e => e.includes('usada tem `@soTeste`')));
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});
test('knip que não roda é erro, não gate verde', async () => {
  await assert.rejects(knip(path.join(os.tmpdir(), 'codigo-nao-existe'), false), /o knip falhou/);
});
