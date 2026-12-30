// Casos errados barrados, certos que passam e burlas conhecidas de cada regra.  node --test guardiao.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGRAS, medir } from './regras.mjs';
import { comparar, licencas } from './divida.mjs';

const D = { 'dados/microfauna.json': '{"especies":{"sapo":{},"peixe":{}}}', 'dados/cenario_vivo.json': '{"especies":{"esquilo":{}}}' };
const BASE = {
  ...D,
  'web/src/main.ts': "import { criarFogo } from './sistemas/fogo';\nlet agua = 0;\nconst est = { a: 1 };\nfunction laco() { agua++; est.a = 2; criarFogo({}); }\nlaco();\n",
  'web/src/otim.ts': 'export const OTIM = { grama: true };\nexport function trocar() { OTIM.grama = false; }\n',
  'web/src/a.ts': "import { b } from './b';\nexport const a = () => b();\n", 'web/src/b.ts': 'export const b = () => 1;\n',
  'web/tests/a.test.ts': "import { it } from 'vitest';\nit('o sapo pula', () => {});\n",
};
const mapa = o => new Map(Object.entries(o).filter(([, t]) => t !== null));
/** As regras que acusam quando `muda` entra sobre a base (dívida e SISTEMA). */
const acusa = (muda, opcoes) => {
  const era = medir(mapa(BASE)), e = medir(mapa({ ...BASE, ...muda }));
  return [...new Set([...e.erros, ...comparar(era.achados, e.achados, REGRAS, opcoes).erros].map(x => x.regra))].sort().join();
};
const main = extra => ({ 'web/src/main.ts': BASE['web/src/main.ts'] + extra });
const sis = (corpo, nome = 'fogo') => ({ [`web/src/sistemas/${nome}.ts`]: corpo, ...main('') });

const CASOS = {
  CENTRAL: {
    errado: { 'let novo': main('let vento = 0;\n'), 'campo novo num objeto do topo': { 'web/src/main.ts': BASE['web/src/main.ts'].replace('{ a: 1 }', '{ a: 1, vento: 0 }') } },
    certo: { 'troca de um nome por outro': { 'web/src/main.ts': BASE['web/src/main.ts'].replace(/agua/g, 'lago') }, 'variável dentro da função': { 'web/src/main.ts': BASE['web/src/main.ts'].replace('agua++;', 'const x = 1; agua += x;') } },
    burla: { 'inflar função existente (só o teto de linhas vê)': { 'web/src/main.ts': BASE['web/src/main.ts'].replace('agua++;', `${'agua++; '.repeat(80)}`) }, 'const e = new Estado() com muitos campos no lugar de um let': { 'web/src/main.ts': BASE['web/src/main.ts'].replace('let agua = 0;', 'class E { v = 0; c = 0 }').replace('agua++', 'new E()') }, 'propriedade pendurada em função: laco.vento = 1': { 'web/src/main.ts': BASE['web/src/main.ts'].replace('agua++;', 'agua++; (laco as any).vento = 1;') } },
  },
  ESTADO: {
    errado: { 'o let do main muda para outro arquivo': { 'web/src/cola.ts': 'export let vento = 0;\nexport function sopra() { vento++; }\n' }, 'const estado = { v: 0 } fora do main': { 'web/src/cola.ts': 'const estado = { v: 0 };\nexport function sopra() { estado.v++; }\n' }, 'let numa view': { 'web/src/x_view.ts': 'let ultimo = 0;\nexport const f = () => ++ultimo;\n' } },
    certo: { 'memória de conta na sim': { 'web/src/sim/x.ts': 'let ultimo = 0;\nexport const f = () => ++ultimo;\n' }, 'let dentro da fábrica': { 'web/src/x.ts': 'export function criarX() { let v = 0; return () => ++v; }\n' }, 'memo em WeakMap': { 'web/src/x.ts': 'const memo = new WeakMap<object, number>();\nexport const f = (o: object) => memo.get(o);\n' } },
    burla: { 'const memo = new Map() com estado de jogo': { 'web/src/cola.ts': "const m = new Map<string, number>();\nexport const sopra = () => m.set('v', 1);\n" }, 'static de classe': { 'web/src/cola.ts': 'export class V { static forca = 0; }\n' } },
  },
  DONO: {
    errado: { 'campo de objeto importado': { 'web/src/x.ts': "import { OTIM } from './otim';\nexport const f = () => { OTIM.grama = false; };\n" }, 'pelo apelido': { 'web/src/x.ts': "import { OTIM } from './otim';\nexport const f = () => { const o = OTIM; o.grama = false; };\n" } },
    certo: { 'pede ao dono': { 'web/src/x.ts': "import { trocar } from './otim';\nexport const f = () => trocar();\n" }, 'local com o mesmo nome': { 'web/src/x.ts': "import { OTIM } from './otim';\nexport const f = (OTIM: any) => { OTIM.grama = false; };\nexport const g = OTIM;\n" } },
    burla: { 'método que muda: .set(), .push()': { 'web/src/x.ts': "import { OTIM } from './otim';\nexport const f = () => { (OTIM as any).lista.push(1); };\n" }, 'passar o objeto a uma função que escreve': { 'web/src/x.ts': "import { OTIM } from './otim';\nconst poe = (o: any) => { o.grama = false; };\nexport const f = () => poe(OTIM);\n" }, 'exportar um definirX() por campo': { 'web/src/otim.ts': BASE['web/src/otim.ts'] + 'export const definir = (k: string, v: any) => { (OTIM as any)[k] = v; };\n' } },
  },
  GLOBAL: {
    errado: { 'window.vento = 1': { 'web/src/x.ts': 'export const f = () => { (window as any).vento = 1; };\n' }, 'Object.assign(globalThis)': { 'web/src/x.ts': 'export const f = () => { Object.assign(globalThis, { v: 1 }); };\n' } },
    certo: { 'window.onresize': { 'web/src/x.ts': 'export const f = () => { window.onresize = null; };\n' }, 'ler innerWidth': { 'web/src/x.ts': 'export const f = () => window.innerWidth;\n' } },
    burla: { 'evento: dispatchEvent(new CustomEvent)': { 'web/src/x.ts': "export const f = () => { window.dispatchEvent(new CustomEvent('vento')); };\n" }, 'dataset do body': { 'web/src/x.ts': "export const f = () => { document.body.dataset.vento = '1'; };\n" }, 'localStorage': { 'web/src/x.ts': "export const f = () => { localStorage.setItem('v', '1'); };\n" } },
  },
  CICLO: {
    errado: { 'b passa a importar a': { 'web/src/b.ts': "import { a } from './a';\nexport const b = () => a();\n" }, 'pelo caminho de três': { 'web/src/b.ts': "import { c } from './c';\nexport const b = () => c();\n", 'web/src/c.ts': "import { a } from './a';\nexport const c = () => a();\n" } },
    certo: { 'import type': { 'web/src/b.ts': "import type { a } from './a';\nexport const b = (f?: typeof a) => f;\n" }, 'terceiro arquivo': { 'web/src/b.ts': "import { z } from './z';\nexport const b = () => z;\n", 'web/src/z.ts': 'export const z = 1;\n' } },
    burla: { 'função registrada em tempo de execução': { 'web/src/b.ts': 'let fa: (() => number) | null = null;\nexport const ligar = (f: any) => { fa = f; };\nexport const b = () => fa?.();\n' }, 'copiar a constante': { 'web/src/b.ts': 'const LADO = 3;\nexport const b = () => LADO;\n' }, 'ler por window': { 'web/src/b.ts': 'export const b = () => (window as any).__GALAPAGO__.a();\n' } },
  },
  SISTEMA: {
    errado: {
      'estado no topo': sis('const fila: number[] = [];\nexport function criarFogo(_: object) { return { nome: "fogo" }; }\n'),
      'importa outro sistema': sis("import { criarAgua } from './agua';\nexport function criarFogo(_: object) { criarAgua(); return { nome: 'fogo' }; }\n"),
      'escreve no jogo recebido': sis('export function criarFogo(jogo: any) { jogo.agua.nivel = 2; return { nome: "fogo" }; }\n'),
      'escreve no jogo pelo apelido': sis('export function criarFogo(jogo: any) { const { agua } = jogo; agua.nivel = 2; return { nome: "fogo" }; }\n'),
      'gancho sem motivo': sis("export function criarFogo(_: object) { return { nome: 'fogo', gravar: 'TODO' }; }\n"),
      'momento que ninguém chama': sis("export function criarFogo(_: object) { return { nome: 'fogo', passo: () => 1 }; }\n"),
      'regra dentro da lista': { 'web/src/sistemas/lista.ts': 'export function lista(m: string) { if (m) return []; return [1]; }\n' },
    },
    certo: {
      'estado na fábrica, tabela fixa no topo': sis("const FASES = ['brasa', 'cinza'] as const;\nexport function criarFogo(_: object) { let n = 0; return { nome: FASES[n++], gravar: 'nada vai ao save' }; }\n"),
      'import type de outro sistema': sis("import type { Agua } from './agua';\nexport function criarFogo(jogo: { agua: Agua }) { return { nome: 'fogo', troca: () => jogo.agua }; }\n"),
    },
    burla: { 'arquivo de ligação fora da pasta': { 'web/src/fogo_sistema.ts': 'const fila: number[] = [];\nexport const criarFogo2 = () => fila;\n' }, 'passar jogo.agua a uma função que escreve': sis('const poe = (a: any) => { a.nivel = 2; };\nexport function criarFogo(jogo: any) { poe(jogo.agua); return { nome: "fogo" }; }\n'), 'frase vazia com três palavras': sis("export function criarFogo(_: object) { return { nome: 'fogo', gravar: 'não se aplica' }; }\n") },
  },
  ESPECIE: {
    errado: { '=== ': { 'web/src/x.ts': "export const f = (e: string) => e === 'sapo';\n" }, 'nome guardado em constante': { 'web/src/x.ts': "const SAPO = 'sapo';\nexport const f = (e: string) => e === SAPO;\n" }, 'new Set([...]).has': { 'web/src/x.ts': "const A = new Set(['sapo']);\nexport const f = (e: string) => A.has(e);\n" }, 'case': { 'web/src/x.ts': "export const f = (e: string) => { switch (e) { case 'peixe': return 1; } };\n" } },
    certo: { 'campo do dado': { 'web/src/x.ts': 'export const f = (d: { voa: boolean }) => d.voa;\n' }, 'tabela por código': { 'web/src/x.ts': 'export const VOZ = { sapo: 1, peixe: 2 };\n' } },
    burla: { 'indexOf na lista de espécies': { 'web/src/x.ts': "export const f = (L: string[], e: string) => L.indexOf(e) === 4;\n" }, 'início do nome: e[0] === s': { 'web/src/x.ts': "export const f = (e: string) => e.startsWith('sa');\n" }, 'campo que só um bicho tem: d.ehSapo': { 'web/src/x.ts': 'export const f = (d: any) => d.ehSapo;\n' } },
  },
  TESTE: {
    errado: { 'lote por extenso': { 'web/tests/a.test.ts': "it('lote 48: o sapo pula', () => {});\n" }, 'título com código': { 'web/tests/a.test.ts': "it('B48: o sapo pula', () => {});\n" }, 'arquivo com código': { 'web/tests/b48_sapo.test.ts': "it('o sapo pula', () => {});\n" } },
    certo: { 'comportamento': { 'web/tests/b.test.ts': "it('o peixe foge', () => {});\n" }, 'nome técnico': { 'web/tests/copa_t3.test.ts': "it('T3 — a copa dobra', () => {});\n" } },
    burla: { 'código no fim': { 'web/tests/a.test.ts': "it('o sapo pula (B48)', () => {});\n" }, 'código com espaço: B 48:': { 'web/tests/a.test.ts': "it('B 48: o sapo pula', () => {});\n" }, 'nome vago': { 'web/tests/a.test.ts': "it('funciona', () => {});\n" } },
  },
  TEXTO: {
    errado: { 'caminho montado': { 'web/tests/b.test.ts': "it('x', () => { readFileSync(join('..', 'src', 'main.ts')); });\n" }, 'readFileSync do main': { 'web/tests/b.test.ts': "it('x', () => { readFileSync(new URL('../src/main.ts', import.meta.url)); });\n" }, '?raw': { 'web/tests/b.test.ts': "import m from '../src/main.ts?raw';\nit('x', () => m);\n" } },
    certo: { 'lê o html': { 'web/tests/b.test.ts': "it('x', () => { readFileSync(new URL('../index.html', import.meta.url)); });\n" }, 'importa e chama': { 'web/tests/b.test.ts': "import { a } from '../src/a';\nit('x', () => a());\n" } },
    burla: { 'variável com a pasta': { 'web/tests/b.test.ts': "it('x', () => { readFileSync(`${PASTA}/main.ts`); });\n" }, 'ajudante já contado: fonte(\'main.ts\') em mais um teste': { 'web/tests/apoio/fonte.ts': "export const fonte = (f: string) => readFileSync(join(RAIZ, 'src', f));\n" }, 'f.toString()': { 'web/tests/b.test.ts': "it('x', () => a.toString().includes('b'));\n" } },
  },
  LEQUE: {
    errado: { 'main2.ts': { 'web/src/main2.ts': Array.from({ length: 31 }, (_, i) => `import { x${i} } from './p${i}';`).join('\n') }, 'por reexportação': { 'web/src/tudo.ts': Array.from({ length: 31 }, (_, i) => `export * from './p${i}';`).join('\n') } },
    certo: { 'trinta': { 'web/src/m.ts': Array.from({ length: 30 }, (_, i) => `import { x${i} } from './p${i}';`).join('\n') }, 'só tipos': { 'web/src/m.ts': Array.from({ length: 40 }, (_, i) => `import type { x${i} } from './p${i}';`).join('\n') } },
    burla: { 'main2 e main3 com 20 cada': { 'web/src/m2.ts': Array.from({ length: 20 }, (_, i) => `import { x${i} } from './p${i}';`).join('\n') } },
  },
};
for (const [regra, c] of Object.entries(CASOS)) {
  for (const [nome, m] of Object.entries(c.errado)) test(`${regra} barra: ${nome}`, () => assert.match(acusa(m), new RegExp(regra)));
  for (const [nome, m] of Object.entries(c.certo)) test(`${regra} deixa passar: ${nome}`, () => assert.equal(acusa(m), ''));
}
test('SISTEMA: a pasta certa entra sem acusação, com os momentos inscritos', () => {
  assert.equal(acusa({ 'web/src/sistemas/fogo.ts': "export function criarFogo(_: object) { let n = 0; return { nome: 'fogo', passo: () => n++ }; }\n", 'web/src/sistemas/lista.ts': "import { criarFogo } from './fogo';\nexport function montar(jogo: object) { const fogo = criarFogo(jogo); return { SISTEMAS: [fogo], QUADRO: [['fogo', fogo.passo]] }; }\n" }), '');
});
test('mudar de arquivo não é dívida nova; a que sobra é apontada', () => {
  const era = medir(mapa({ ...D, 'web/src/x.ts': "export const f = (e: string) => e === 'sapo';\n" })).achados;
  const y = medir(mapa({ ...D, 'web/src/y.ts': "export const f = (e: string) => e === 'sapo';\n" })).achados;
  assert.deepEqual(comparar(era, y, REGRAS).erros, []);
  const z = medir(mapa({ ...D, 'web/src/y.ts': "export const f = (e: string) => e === 'sapo' || e === 'peixe';\n" })).achados;
  assert.deepEqual(comparar(era, z, REGRAS).erros.map(e => e.mensagem.split(':')[0]), ['peixe', 'subiu de 1 para 2; ela só desce. Conserte 1 dos apontados acima, ou outros 1 da mesma regra. Subir é decisão do operador']);
});
test('autorizar pede regra, número e motivo; o revert vira aviso', () => {
  assert.deepEqual(licencas(['x\n\nDivida-sobe: DONO 2 operador aceitou por causa da sombra\n']).folga, { DONO: 2 });
  assert.deepEqual(licencas(['Divida-sobe: DONO 2 ok']).folga, {});
  assert.equal(licencas(['Revert "x"\n\nThis reverts commit 0f2d3803a.']).reverte, true);
  const m = { 'web/src/x.ts': "import { OTIM } from './otim';\nexport const f = () => { OTIM.grama = false; };\n" };
  assert.equal(acusa(m, { folga: { DONO: 1 } }), ''); assert.equal(acusa(m, { reverte: true }), '');
});
if (process.env.BURLAS) for (const [regra, c] of Object.entries(CASOS)) for (const [nome, m] of Object.entries(c.burla)) console.log(`${(acusa(m) || '— passa —').padEnd(18)} ${regra}: ${nome}`);
